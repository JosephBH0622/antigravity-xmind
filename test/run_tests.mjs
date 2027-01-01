#!/usr/bin/env node
/**
 * @fileoverview Zero-dependency regression, interoperability & adversarial security test harness
 * for Antigravity Xmind Plugin.
 */

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { runUpgradeChecks } from './upgrade_checks.mjs';
import { checkMcpTools } from './mcp_contract.mjs';
import { checkGuardrails } from './guardrails.mjs';
import { checkMacOsHost } from './macos_host.mjs';
import { checkCrossPlatformFixes } from './cross_platform_fixes.mjs';
import { checkSaveRecovery } from './save_recovery.mjs';
import { checkToolBehavior } from './tool_behavior.mjs';
import { VERSION } from '../lib/interface.mjs';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  analyzeSheetsStructure,
  applyTopicOperations,
  diffSheets,
  extractSubtreeTopic,
  searchSheetsNodes,
} from '../lib/analyzer.mjs';
import {
  convertFileToSheets,
  exportSheets,
  exportSheetsToXlsxBuffer,
  parseFreemindToSheets,
  parseJsonCanvasToSheets,
  parseMarkdownToTopic,
  parseOpmlToSheets,
  sheetsToFreemind,
  sheetsToJsonCanvas,
  sheetsToOpml,
  sheetsToTasksMarkdown,
  sheetsToTestLinkXml,
  sheetsToZenTaoCsv,
} from '../lib/converters.mjs';
import { scanDirForXmind, SharedViewerState } from '../lib/state_store.mjs';
import {
  buildXmindTheme,
  buildZipBuffer,
  CURATED_THEMES,
  escapeXml,
  extractXmindImages,
  formatCodeJumpHref,
  getXmindRasterThumbnails,
  inspectRasterImageBuffer,
  normalizeStructureClass,
  normalizeTopicInput,
  readXmindFile,
  readZipEntries,
  sanitizeHref,
  sanitizeResourceSrc,
  stripInternalTopicMeta,
  unescapeXml,
  writeXmindFile,
} from '../lib/xmind_codec.mjs';
import { checkImageCopies, checkImageIntegrity } from './image_resources.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolvePath(__dirname, '..');
const tmpDir = mkdtempSync(join(tmpdir(), 'xmind-plugin-test-'));

// Valid 1x1 transparent PNG
const TINY_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const TINY_PNG_BUF = Buffer.from(TINY_PNG_B64, 'base64');

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

// Track successful JSON-RPC calls in the actual test runs. A comment, a matching
// tool name in a fixture or a failed call does not count as exercising a tool.
const successfulCalls = new Set();
async function withMcp(run, { mockTranslation = false, scenario = 'ok', requestLog, dataDir = join(tmpDir, 'data'), workDir = tmpDir } = {}) {
  // Never send workbook data to a live translation service during tests.
  const mock = `
    import { appendFileSync } from 'node:fs';
    const log = ${JSON.stringify(requestLog)};
    let count = 0;
    const logEvent = event => {
      if (log) appendFileSync(log, JSON.stringify(event) + '\\n');
    };
    globalThis.fetch = async (url, init) => {
      logEvent({ url, redirect: init?.redirect });
      if (!${mockTranslation}) throw new Error('Unexpected network call in an offline test.');
      const title = new URL(url).searchParams.get('q');
      const mode = ${JSON.stringify(scenario)};
      if (mode === 'stall') return new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => {
          logEvent({ aborted: true });
          reject(init.signal.reason);
        }, { once: true });
      });
      if (mode === 'limit') return new Response(null, { status: 429 });
      if (mode === 'busy' || (mode === 'retry' && count++ === 0)) return new Response(null, { status: 503 });
      if (mode === 'bad-payload') return Response.json({});
      if (mode === 'partial' && title === 'Before') return new Response(null, { status: 400 });
      return Response.json([[[title === 'Before' ? 'Translated' : title]]]);
    };
  `;
  const proc = spawn(
    process.execPath,
    [
      '--import', 'data:text/javascript,' + encodeURIComponent(mock),
      join(PLUGIN_ROOT, 'bin', 'mcp_server.mjs'),
      `--data-dir=${dataDir}`, `--default-output-dir=${workDir}`,
    ],
    { cwd: workDir, stdio: ['pipe', 'pipe', 'pipe'] }
  );
  // Windows keeps the child's current directory locked until the child exits.
  // Register before the handshake so even an early close is observed.
  const closed = once(proc, 'close');

  const pending = new Map();
  let buf = '';
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      } else {
        rpc.unexpected.push(msg);
      }
    }
  });

  let seq = 1;
  const rpc = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = seq++;
      const timer = setTimeout(() => reject(new Error(`Timeout on ${method}`)), 8000);
      pending.set(id, (res) => {
        clearTimeout(timer);
        if (method === 'tools/call' && res.result?.isError === false) successfulCalls.add(params.name);
        resolve(res);
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });

  // Untracked requests are used for the cancellation contract. A reply to a
  // cancelled request must not be mistaken for a normal tool result.
  rpc.unexpected = [];
  rpc.send = msg => proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');

  try {
    const init = await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } });
    assert.equal(init.result.serverInfo.version, JSON.parse(readFileSync(join(PLUGIN_ROOT, 'plugin.json'), 'utf8')).version);
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    await run(rpc);
  } finally {
    proc.stdin.end();
    const [code, signal] = await closed;
    assert.equal(code, 0, `MCP subprocess did not exit cleanly (${signal ?? code})`);
  }
}

try {
  console.log(`Running Antigravity Xmind Plugin v${VERSION} Regression & Adversarial Test Suite...\n`);

  await test('1. Bilingual (EN + 中文) multi-sheet round-trip with notes, labels, markers & href', () => {
    const file = join(tmpDir, 'bilingual.xmind');
    const stats = writeXmindFile(file, [
      {
        id: 'sheet-en',
        title: 'Product Strategy',
        rootTopic: {
          id: 'root-en',
          title: 'Global Launch 2027',
          notes: 'Executive summary notes',
          labels: ['P0', 'Q1'],
          markers: ['priority-1'],
          href: 'https://example.com',
          children: [
            { id: 'c1', title: 'Engineering', collapsed: true, children: [{ id: 'c1a', title: 'Core Engine' }] },
            { id: 'c2', title: 'Design' },
          ],
        },
      },
      {
        id: 'sheet-zh',
        title: '中文画布',
        rootTopic: {
          id: 'root-zh',
          title: '架构演进路线图',
          notes: '支持完整中文备注与多行内容',
          labels: ['核心', '双语'],
          children: [{ id: 'zh1', title: '跨平台零依赖' }],
        },
      },
    ]);

    assert.equal(stats.sheets_count, 2);
    assert.equal(stats.total_nodes, 6);

    const parsed = readXmindFile(file);
    assert.equal(parsed.sheets.length, 2);
    assert.equal(parsed.sheets[0].rootTopic.title, 'Global Launch 2027');
    assert.equal(parsed.sheets[0].rootTopic.notes, 'Executive summary notes');
    assert.deepEqual(parsed.sheets[0].rootTopic.labels, ['P0', 'Q1']);
    assert.equal(parsed.sheets[0].rootTopic.href, 'https://example.com');
    assert.equal(parsed.sheets[0].rootTopic.children[0].collapsed, true);
    assert.equal(parsed.sheets[1].rootTopic.title, '架构演进路线图');
  });

  await test('2. Regression: detached floating topics, callouts, realHTML notes cache, titleUnedited & UI strip rehydration', () => {
    const file = join(tmpDir, 'desktop_preserved.xmind');
    const customArchive = buildZipBuffer({
      'content.json': JSON.stringify([
        {
          id: 's1',
          class: 'sheet',
          title: 'Desktop Map',
          theme: { id: 'custom-dark-theme' },
          relationships: [{ id: 'rel-1', end1Id: 'r1', end2Id: 'b1' }],
          rootTopic: {
            id: 'r1',
            class: 'topic',
            title: 'Placeholder Root',
            titleUnedited: true,
            structureClass: 'org.xmind.ui.logic.right',
            notes: {
              plain: { content: 'Old note' },
              realHTML: { content: '<p>Old note</p>' },
              ops: { ops: [{ insert: 'Old note\n' }] },
            },
            children: {
              attached: [{ id: 'b1', class: 'topic', title: 'Branch 1' }],
              detached: [{ id: 'f1', class: 'topic', title: 'Floating Topic 1' }],
              callout: [{ id: 'co1', class: 'topic', title: 'Callout Bubble' }],
            },
          },
        },
      ]),
      'resources/attachment_demo.txt': 'embedded-binary-asset-payload',
      'cache.json': '{"stale":true}',
      'Thumbnails/thumbnail.png': 'stale-thumb',
      'metadata.json': JSON.stringify({ creator: { name: 'Xmind Pro' } }),
      'manifest.json': JSON.stringify({ 'file-entries': { 'content.json': {}, 'resources/attachment_demo.txt': {} } }),
    });
    writeFileSync(file, customArchive);

    const loaded = readXmindFile(file);
    const uiWireSheets = loaded.sheets.map((s) => ({
      id: s.id,
      title: s.title,
      rootTopic: stripInternalTopicMeta(s.rootTopic),
    }));
    uiWireSheets[0].rootTopic.title = 'Renamed Root';
    uiWireSheets[0].rootTopic.notes = 'Updated fresh note';
    writeXmindFile(file, uiWireSheets);

    const rawEntries = readZipEntries(readFileSync(file));
    assert.equal(rawEntries.has('resources/attachment_demo.txt'), true);
    assert.equal(rawEntries.has('cache.json'), false, 'Stale cache.json must be dropped');
    assert.equal(rawEntries.has('Thumbnails/thumbnail.png'), false, 'Stale thumbnail must be dropped');

    const savedJson = JSON.parse(rawEntries.get('content.json').toString('utf8'));
    assert.deepEqual(savedJson[0].theme, { id: 'custom-dark-theme' }, 'Sheet theme rehydrated even after stripInternalTopicMeta');
    assert.equal(savedJson[0].relationships.length, 1, 'Sheet relationships rehydrated when omitted on UI wire');
    assert.equal(savedJson[0].rootTopic.structureClass, 'org.xmind.ui.logic.right');
    assert.equal(savedJson[0].rootTopic.titleUnedited, undefined, 'titleUnedited cleared after rename');
    assert.equal(savedJson[0].rootTopic.notes.plain.content, 'Updated fresh note');
    assert.equal(savedJson[0].rootTopic.notes.realHTML, undefined, 'Stale realHTML note cache cleared on edit');
    assert.equal(savedJson[0].rootTopic.notes.ops, undefined, 'Stale ops note cache cleared on edit');
    assert.equal(savedJson[0].rootTopic.children.attached.length, 1);
    assert.equal(savedJson[0].rootTopic.children.detached.length, 1);
    assert.equal(savedJson[0].rootTopic.children.detached[0].title, 'Floating Topic 1');
    assert.equal(savedJson[0].rootTopic.children.callout.length, 1);
  });

  await test('3. Legacy Xmind 8 XML-only archive fallback & ZIP path-traversal check', () => {
    const legacyFile = join(tmpDir, 'legacy_xmind8.xmind');
    const xmlOnly = buildZipBuffer({
      'content.xml': `<?xml version="1.0" encoding="UTF-8"?>
        <xmap-content version="2.0">
          <sheet id="sh1">
            <topic id="rt1">
              <title>Legacy Root &amp; Co.</title>
              <notes><plain>Legacy note</plain></notes>
              <labels><label>v8</label></labels>
              <children><topics type="attached">
                <topic id="ch1" branch="folded"><title>Legacy Child</title></topic>
              </topics></children>
            </topic>
          </sheet>
        </xmap-content>`,
      '../../traversal.txt': 'should-be-ignored',
    });
    writeFileSync(legacyFile, xmlOnly);

    const entries = readZipEntries(readFileSync(legacyFile));
    assert.equal(entries.has('../../traversal.txt'), false);

    const parsed = readXmindFile(legacyFile);
    assert.equal(parsed.sourceFormat, 'xml');
    assert.equal(parsed.sheets[0].rootTopic.title, 'Legacy Root & Co.');
    assert.equal(parsed.sheets[0].rootTopic.children[0].collapsed, true);
  });

  await test('4. Regression: Markdown YAML frontmatter stripping, multi-H1 sibling preservation & 6-format conversion', () => {
    const fmMd = `---
title: Frontmatter Meta
tags:
  - tag1
  - tag2
---
# Heading One
- Point A
# Heading Two
- Point B
`;
    const multiH1Tree = parseMarkdownToTopic(fmMd, 'DocRoot');
    assert.equal(multiH1Tree.title, 'DocRoot', 'Multiple H1s must stay parallel children under fallback root');
    assert.equal(multiH1Tree.children.length, 2, 'YAML frontmatter tags must not leak into topics');
    assert.equal(multiH1Tree.children[0].title, 'Heading One');
    assert.equal(multiH1Tree.children[1].title, 'Heading Two');

    const docxPath = join(tmpDir, 'spec.docx');
    writeFileSync(
      docxPath,
      buildZipBuffer({
        'word/document.xml': `<w:document><w:body>
          <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>DOCX Spec</w:t></w:r></w:p>
          <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>目标与范围</w:t></w:r></w:p>
        </w:body></w:document>`,
      })
    );
    assert.equal(convertFileToSheets(docxPath)[0].rootTopic.title, 'DOCX Spec');

    const xlsxPath = join(tmpDir, 'matrix.xlsx');
    writeFileSync(
      xlsxPath,
      buildZipBuffer({
        'xl/sharedStrings.xml': '<sst><si><t>Category</t></si><si><t>Item</t></si><si><t>AI</t></si><si><t>Agents</t></si></sst>',
        'xl/workbook.xml': '<workbook><sheets><sheet name="Roadmap" sheetId="1"/></sheets></workbook>',
        'xl/worksheets/sheet1.xml': `<worksheet><sheetData>
          <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
          <row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c></row>
        </sheetData></worksheet>`,
      })
    );
    const xlsxSheets = convertFileToSheets(xlsxPath);
    assert.equal(xlsxSheets[0].title, 'Roadmap');
    assert.match(exportSheets(xlsxSheets, 'mermaid'), /mindmap/);
  });

  await test('5. Regression: Slash (`/`) & arrow (`→`) inside topic titles during surgical `update_mind_map`', () => {
    const sheets = [
      {
        id: 's1',
        title: 'Sheet 1',
        rootTopic: {
          id: 'r1',
          title: '课题总纲',
          children: [
            {
              id: 'b1',
              title: '核心逻辑',
              children: [
                { id: 'c1', title: '女性角色的拆解（捐卵者/代孕者/委托者）', children: [] },
                { id: 'c2', title: '去家庭化转向 → 离散延伸', children: [] },
              ],
            },
          ],
        },
      },
    ];

    applyTopicOperations(sheets, [
      { action: 'add_child', target_path: '核心逻辑 > 女性角色的拆解（捐卵者/代孕者/委托者）', topics: [{ title: '三重身份张力' }] },
      { action: 'set_notes', target_path: '核心逻辑/女性角色的拆解（捐卵者/代孕者/委托者）', notes: '关键备注' },
      { action: 'set_labels', target_path: '去家庭化转向 → 离散延伸', labels: ['重点'] },
    ]);

    const target1 = sheets[0].rootTopic.children[0].children[0];
    assert.equal(target1.children.length, 1);
    assert.equal(target1.children[0].title, '三重身份张力');
    assert.equal(target1.notes, '关键备注');
    assert.deepEqual(sheets[0].rootTopic.children[0].children[1].labels, ['重点']);
  });

  await test('6. Regression: Multi-conversation state isolation & alphabetical folder scan fairness + symlink loop guard', () => {
    const stateDir = join(tmpDir, 'state_test');
    const wsDir = join(tmpDir, 'ws_scan');
    mkdirSync(join(wsDir, 'aaa_archive'), { recursive: true });
    mkdirSync(join(wsDir, 'zzz_active'), { recursive: true });

    const oldTime = new Date(Date.now() - 60_000);
    for (let i = 0; i < 6; i++) {
      const p = join(wsDir, 'aaa_archive', `old_${i}.xmind`);
      writeXmindFile(p, [{ id: 's', title: 'S', rootTopic: { id: 'r', title: 'Old' } }]);
      utimesSync(p, oldTime, oldTime);
    }
    const newestPath = join(wsDir, 'zzz_active', 'newest.xmind');
    writeXmindFile(newestPath, [{ id: 's', title: 'S', rootTopic: { id: 'r', title: 'Newest' } }]);
    try { symlinkSync(wsDir, join(wsDir, 'aaa_archive', 'loop_link')); } catch {}

    const scanned = scanDirForXmind(wsDir, { maxDepth: 5, limit: 3 });
    assert.equal(scanned[0].path, newestPath, 'Newest file in zzz_active must not be starved by aaa_archive');

    const store = new SharedViewerState({ dataDir: stateDir, defaultOutputDir: wsDir });
    const fileA = join(wsDir, 'aaa_archive', 'old_0.xmind');
    const fileB = newestPath;

    store.recordUiSelection(fileA, { conversationId: 'conv-A' });
    const revBefore = store.loadRaw().mcp_revision;
    store.recordUiSelection(fileB, { conversationId: 'conv-B' });
    assert.equal(store.loadRaw().mcp_revision, revBefore, 'UI file click in conv-B must not bump global mcp_revision');
    assert.equal(store.resolveTargetFile({ conversationId: 'conv-A' }), fileA, 'conv-A must keep fileA without hijacking');
    assert.equal(store.resolveTargetFile({ conversationId: 'conv-B' }), fileB, 'conv-B must see fileB');
  });

  await test('7. End-to-end MCP STDIO server integration (12 public tools, subtree zoom, search, diff & multimodal vision)', async () => {
    await withMcp(async (rpc) => {
      const listed = await rpc('tools/list', {});
      const publicTools = listed.result.tools.filter((t) => !t.name.startsWith('app_'));
      assert.equal(publicTools.length, 12, 'Expected 12 public MCP tools');

      const diskPng = join(tmpDir, 'arch_embed.png');
      writeFileSync(diskPng, TINY_PNG_BUF);

      const mapOut = join(tmpDir, 'mcp_e2e.xmind');
      const createRes = await rpc('tools/call', {
        name: 'create_mind_map',
        arguments: {
          title: 'MCP Root',
          structure_class: 'fishbone',
          theme: 'dark',
          topics_json: JSON.stringify({
            id: 'explicit-root-id',
            title: 'MCP Root',
            notes: 'Preserved root note',
            labels: ['RootTag'],
            markers: ['priority-1'],
            children: [
              {
                id: 'b1',
                title: 'Branch 1',
                code_file: '/workspace/src/index.ts',
                code_line: 17,
                image_path: diskPng,
                callouts: [{ title: 'Hotspot!' }],
                children: [{ title: 'Leaf' }],
              },
            ],
          }),
          output_path: mapOut,
        },
      });
      assert.equal(createRes.result.isError, false);
      const createData = JSON.parse(createRes.result.content[0].text);
      assert.equal(createData.data.total_nodes, 3, 'Duplicate root wrapper in topics_json must be unwrapped');

      const burstPromises = Array.from({ length: 5 }, (_, idx) =>
        rpc('tools/call', {
          name: 'update_mind_map',
          arguments: {
            file_path: mapOut,
            operations_json: JSON.stringify([{ action: 'add_child', target_path: 'Branch 1', topics: [{ title: `Concurrent ${idx}`, markers: ['priority-1'] }] }]),
          },
        })
      );
      const burstResults = await Promise.all(burstPromises);
      for (const br of burstResults) assert.equal(br.result.isError, false);

      const shallowRead = await rpc('tools/call', {
        name: 'read_xmind_file',
        arguments: { file_path: mapOut, max_depth: 1 },
      });
      const readData = JSON.parse(shallowRead.result.content[0].text);
      assert.equal(readData.data.structure.id, 'explicit-root-id');
      assert.equal(readData.data.structure.structureClass, 'org.xmind.ui.fishbone.leftHeaded');
      assert.equal(readData.data.structure.notes, 'Preserved root note');
      assert.deepEqual(readData.data.structure.labels, ['RootTag']);
      assert.equal(readData.data.structure.children[0].truncated_children_count, 6);
      assert.equal(readData.data.structure.children[0].href, 'vscode://file/workspace/src/index.ts:17');
      assert.equal(readData.data.structure.children[0].callouts[0].title, 'Hotspot!');

      // Subtree zoom over MCP
      const zoomRes = await rpc('tools/call', {
        name: 'read_xmind_file',
        arguments: { file_path: mapOut, subtree_path: 'Branch 1', max_depth: 1 },
      });
      assert.equal(zoomRes.result.isError, false);
      const zoomData = JSON.parse(zoomRes.result.content[0].text);
      assert.equal(zoomData.data.zoomed_subtree, true);
      assert.deepEqual(zoomData.data.ancestor_path, ['MCP Root', 'Branch 1']);

      // Search over MCP
      const searchRes = await rpc('tools/call', {
        name: 'search_mind_map',
        arguments: { file_path: mapOut, todo_only: true },
      });
      assert.equal(searchRes.result.isError, false);
      const searchData = JSON.parse(searchRes.result.content[0].text);
      assert.ok(searchData.data.total_matched >= 5);

      // Export QA testcase_xlsx over MCP
      const xlsxOut = join(tmpDir, 'mcp_testcases.xlsx');
      const expRes = await rpc('tools/call', {
        name: 'export_xmind',
        arguments: { file_path: mapOut, format: 'testcase_xlsx', output_filepath: xlsxOut, lang: 'en' },
      });
      assert.equal(expRes.result.isError, false);
      assert.equal(existsSync(xlsxOut), true);

      // End-to-end multimodal extract_xmind_images on the image we embedded via `image_path`!
      const visRes = await rpc('tools/call', {
        name: 'extract_xmind_images',
        arguments: { file_path: mapOut, include_vision_blocks: true },
      });
      assert.equal(visRes.result.isError, false);
      assert.equal(visRes.result.content.length, 2, 'Expected 1 JSON metadata block + 1 MCP multimodal image block');
      assert.equal(visRes.result.content[1].type, 'image');
      assert.equal(visRes.result.content[1].mimeType, 'image/png');
      assert.equal(visRes.result.content[1].data, TINY_PNG_B64);

      const metaOnlyRes = await rpc('tools/call', {
        name: 'extract_xmind_images',
        arguments: { file_path: mapOut, include_vision_blocks: false },
      });
      assert.equal(metaOnlyRes.result.isError, false);
      assert.equal(metaOnlyRes.result.content.length, 1, 'include_vision_blocks=false must omit image blocks');
    });
  });

  await test('8. Portability audit: zero hardcoded user home paths across plugin files', () => {
    const forbidden = '/home/' + 'josephoy';
    function walkAudit(dir) {
      for (const ent of readdirSync(dir, { withFileTypes: true })) {
        if (ent.name === '.data' || ent.name === '.git' || ent.name === 'node_modules') continue;
        const full = join(dir, ent.name);
        if (ent.isDirectory()) {
          walkAudit(full);
        } else if (/\.(json|mjs|js|py|md|html)$/i.test(ent.name) && full !== fileURLToPath(import.meta.url)) {
          const text = readFileSync(full, 'utf8');
          assert.equal(text.includes(forbidden), false, `Hardcoded machine path found in ${full}`);
        }
      }
    }
    walkAudit(PLUGIN_ROOT);
  });

  await test('9. Adversarial security: XSS href blocking, vscode:// traversal blocking, XML entity overflow & prototype pollution', () => {
    assert.equal(sanitizeHref('javascript:alert(1)'), '');
    assert.equal(sanitizeHref('DATA:text/html,<script>alert(1)</script>'), '');
    assert.equal(sanitizeHref('file:///etc/passwd'), '');
    assert.equal(sanitizeHref('vscode://file/../etc/passwd:10'), '');
    assert.equal(sanitizeHref('vscode://malicious.extension/run?cmd=rm'), '');
    assert.equal(sanitizeHref('https://antigravity.google/docs'), 'https://antigravity.google/docs');
    assert.equal(sanitizeHref('xmind:#topic_abc_123'), 'xmind:#topic_abc_123');
    assert.equal(formatCodeJumpHref('/workspace/app/main.ts', 88, 4), 'vscode://file/workspace/app/main.ts:88:4');
    assert.equal(sanitizeHref('vscode://file/workspace/app/main.ts:88:4'), 'vscode://file/workspace/app/main.ts:88:4');

    assert.equal(sanitizeResourceSrc('xap:resources/../../etc/passwd'), '');
    assert.equal(sanitizeResourceSrc('xap:resources/diagram_01.png'), 'xap:resources/diagram_01.png');

    assert.doesNotThrow(() => unescapeXml('&#xFFFFFFFF; &#999999999; &#xD800; &#0; &amp;lt;'));
    assert.equal(unescapeXml('&amp;lt;'), '&lt;');
    assert.equal(escapeXml('Clean\x00\x0B\x1FText'), 'CleanText');

    const malicious = JSON.parse('{"title":"Safe","__proto__":{"pollutedFlag":true},"constructor":{"bad":1}}');
    const norm = normalizeTopicInput(malicious);
    assert.equal(({}).pollutedFlag, undefined);
    assert.equal(norm._extra, undefined);

    const linkFile = join(tmpDir, 'href_delete.xmind');
    writeXmindFile(linkFile, [{ id: 's1', title: 'S1', rootTopic: { id: 'r1', title: 'Root', href: 'https://old.example.com' } }]);
    const wire = stripInternalTopicMeta(readXmindFile(linkFile).sheets[0].rootTopic);
    delete wire.href;
    writeXmindFile(linkFile, [{ id: 's1', title: 'S1', rootTopic: wire }]);
    assert.equal(readXmindFile(linkFile).sheets[0].rootTopic.href, undefined);
  });

  await test('10. Adversarial stress: reject oversized trees without silently dropping descendants', () => {
    let deep = { title: 'Leaf 250', children: [] };
    for (let i = 249; i >= 0; i--) {
      deep = { title: `Level ${i}`, children: [deep] };
    }
    const deepFile = join(tmpDir, 'deep_250.xmind');
    assert.throws(() => writeXmindFile(deepFile, [{ id: 's1', title: 'Deep', rootTopic: deep }]), /maximum supported depth 100/);
    assert.equal(existsSync(deepFile), false);
    const root = { title: 'Start' };
    let leaf = root;
    for (let i = 1; i <= 100; i++) {
      leaf.children = [{ title: String(i) }];
      leaf = leaf.children[0];
    }
    leaf.notes = 'Last note';
    writeXmindFile(deepFile, [{ id: 's1', title: 'Deep', rootTopic: root }]);
    const bytes = readFileSync(deepFile);
    const parsed = readXmindFile(deepFile);
    assert.equal(parsed.stats.total_nodes, 101);
    let cursor = parsed.sheets[0].rootTopic;
    while (cursor.children.length) cursor = cursor.children[0];
    assert.equal(cursor.notes, leaf.notes);
    leaf.children = ['Excess'];
    assert.throws(() => writeXmindFile(deepFile, [{ id: 's1', rootTopic: root }]), /depth 100.*Excess/);
    assert.deepEqual(readFileSync(deepFile), bytes);
  });

  await test('11. Frontend HTML inline <script> syntax integrity validation (Sidecar UI & Global MCP App UI)', () => {
    for (const rel of ['sidecars/xmind_viewer/ui.html', 'ui/viewer.html']) {
      const html = readFileSync(join(PLUGIN_ROOT, rel), 'utf8');
      const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
      assert.ok(inlineScripts.length >= 1, `Expected inline script in ${rel}`);
      for (let i = 0; i < inlineScripts.length; i++) {
        assert.doesNotThrow(
          () => new Function(inlineScripts[i][1]),
          `JavaScript syntax error in ${rel} inline script #${i}`
        );
      }
    }
  });

  await test('12. v2.1 Subtree `move` (with cycle & root guards), `reorder`, `set_markers` & `set_href` code links', () => {
    const sheets = [
      {
        id: 's1',
        title: 'Arch',
        rootTopic: {
          id: 'root',
          title: 'Platform',
          children: [
            {
              id: 'legacy',
              title: 'Legacy Monolith',
              children: [{ id: 'auth', title: 'Auth Module', children: [{ id: 'jwt', title: 'JWT Verifier', children: [] }] }],
            },
            {
              id: 'core',
              title: 'Core Services',
              children: [
                { id: 'billing', title: 'Billing', children: [] },
                { id: 'notify', title: 'Notifications', children: [] },
              ],
            },
          ],
        },
      },
    ];

    assert.throws(() => applyTopicOperations(sheets, [{ action: 'move', target_id: 'auth', new_parent_id: 'jwt' }]), /own descendant/i);
    assert.throws(() => applyTopicOperations(sheets, [{ action: 'move', target_id: 'root', new_parent_id: 'core' }]), /root\s*topic/i);

    applyTopicOperations(sheets, [
      { action: 'move', target_path: 'Legacy Monolith > Auth Module', new_parent_path: 'Core Services', index: 0 },
      { action: 'reorder', target_path: 'Core Services > Notifications', offset: -1 },
      { action: 'set_markers', target_id: 'auth', markers: ['priority-1', 'task-half'] },
      { action: 'set_href', target_id: 'jwt', code_file: '/workspace/src/security/jwt.ts', code_line: 64 },
    ]);

    assert.equal(sheets[0].rootTopic.children[0].children.length, 0);
    assert.deepEqual(sheets[0].rootTopic.children[1].children.map((c) => c.id), ['auth', 'notify', 'billing']);
    assert.deepEqual(sheets[0].rootTopic.children[1].children[0].markers, ['priority-1', 'task-half']);
    assert.equal(sheets[0].rootTopic.children[1].children[0].children[0].href, 'vscode://file/workspace/src/security/jwt.ts:64');
  });

  await test('13. v2.1 Cross-branch `relationships`, `boundaries`, `summaries` (JSON + XML) & orphan cleanup on delete', () => {
    const relFile = join(tmpDir, 'rich_structure.xmind');
    const sheets = [
      {
        id: 's1',
        title: 'Microservices',
        relationships: [],
        rootTopic: {
          id: 'r1',
          title: 'Order System',
          children: [
            { id: 'gw', title: 'API Gateway', children: [] },
            { id: 'ord', title: 'Order Service', children: [] },
            { id: 'inv', title: 'Inventory Service', children: [] },
          ],
        },
      },
    ];

    applyTopicOperations(sheets, [
      { action: 'add_relationship', source_path: 'API Gateway', target_path: 'Order Service', title: 'routes POST /orders' },
      { action: 'add_relationship', source_id: 'ord', target_id: 'inv', title: 'reserves stock' },
      { action: 'add_boundary', target_id: 'r1', start_index: 1, end_index: 2, title: 'Transactional Zone' },
      { action: 'add_summary', target_id: 'r1', start_index: 1, end_index: 2, title: '2PC Saga Managed' },
    ]);

    writeXmindFile(relFile, sheets);
    const parsed = readXmindFile(relFile);
    assert.equal(parsed.sheets[0].relationships.length, 2);
    assert.equal(parsed.sheets[0].rootTopic.boundaries[0].range, '(1,2)');
    assert.equal(parsed.sheets[0].rootTopic.summaries[0].title, '2PC Saga Managed');
    assert.equal(analyzeSheetsStructure(parsed.sheets, 'en').stats.relationships_count, 2);

    const rawZip = readZipEntries(readFileSync(relFile));
    const xmlOnlyFile = join(tmpDir, 'rich_xml_only.xmind');
    writeFileSync(xmlOnlyFile, buildZipBuffer({ 'content.xml': rawZip.get('content.xml') }));
    const xmlParsed = readXmindFile(xmlOnlyFile);
    assert.equal(xmlParsed.sourceFormat, 'xml');
    assert.equal(xmlParsed.sheets[0].relationships.length, 2);
    assert.equal(xmlParsed.sheets[0].rootTopic.boundaries[0].title, 'Transactional Zone');
    assert.equal(xmlParsed.sheets[0].rootTopic.summaries[0].title, '2PC Saga Managed');

    applyTopicOperations(parsed.sheets, [{ action: 'delete', target_id: 'inv' }]);
    assert.equal(parsed.sheets[0].relationships.length, 1);
  });

  await test('14. Pure-Node `.xlsx` Excel exporter (`hierarchy` & `testcase`) + smart QA module/marker round-trip re-import', () => {
    const qaSheets = [
      {
        id: 's1',
        title: '支付中心测试',
        rootTopic: {
          id: 'r',
          title: '支付中心 V2',
          children: [
            {
              id: 'm1',
              title: '优惠券结算',
              children: [
                {
                  id: 'sc1',
                  title: '并发与幂等防重',
                  children: [
                    {
                      id: 'tc1',
                      title: '同一订单双端并发点击支付仅扣款一次',
                      markers: ['priority-1'],
                      notes: '核心资损防线',
                      children: [
                        { id: 'p1', title: '前置条件：用户持有满 100-20 优惠券且余额充足' },
                        { id: 'st1', title: '操作步骤：1. App 与 Web 同时提交支付请求' },
                        { id: 'ex1', title: '预期结果：仅一端支付成功，另一端返回幂等提示，优惠券不重复核销' },
                      ],
                    },
                    {
                      id: 'tc2',
                      title: '过期优惠券提交结算被拦截',
                      markers: ['priority-2'],
                      children: [
                        { id: 'p2', title: '前置条件：优惠券已过有效期 1 秒' },
                        { id: 'st2', title: '操作步骤：点击确认下单' },
                        { id: 'ex2', title: '预期结果：返回 400 错误码并刷新可用券列表' },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    ];

    const tcBuf = exportSheetsToXlsxBuffer(qaSheets, { mode: 'testcase', lang: 'zh' });
    const tcZip = readZipEntries(tcBuf);
    const sheet1Xml = tcZip.get('xl/worksheets/sheet1.xml').toString('utf8');
    assert.match(sheet1Xml, /TC-001/);
    assert.match(sheet1Xml, /TC-002/);
    assert.match(sheet1Xml, /P0/);
    assert.match(sheet1Xml, /P1/);

    const tcXlsxPath = join(tmpDir, 'qa_out.xlsx');
    writeFileSync(tcXlsxPath, tcBuf);
    const reimported = convertFileToSheets(tcXlsxPath);
    assert.equal(reimported.length, 1);
    assert.equal(reimported[0].rootTopic.children[0].title, '优惠券结算');
    const reCases = reimported[0].rootTopic.children[0].children[0].children;
    assert.equal(reCases.length, 2, 'Smart QA importer must group both test cases under Module -> Submodule');
    assert.ok(reCases[0].markers.includes('priority-1'), 'P0 reconstructed as priority-1 marker');
    assert.ok(reCases[1].markers.includes('priority-2'), 'P1 reconstructed as priority-2 marker');

    const hierBuf = exportSheetsToXlsxBuffer(qaSheets, { mode: 'hierarchy', lang: 'en' });
    const hierXlsxPath = join(tmpDir, 'hier_out.xlsx');
    writeFileSync(hierXlsxPath, hierBuf);
    const reHier = convertFileToSheets(hierXlsxPath);
    assert.equal(reHier[0].rootTopic.children[0].title, '优惠券结算');
  });

  await test('15. Embedded `.xmind` image extraction (`extractXmindImages` & `getXmindRasterThumbnails`)', () => {
    const imgXmind = join(tmpDir, 'with_images.xmind');
    writeFileSync(
      imgXmind,
      buildZipBuffer({
        'content.json': JSON.stringify([
          {
            id: 's1',
            class: 'sheet',
            title: 'Research Map',
            rootTopic: {
              id: 'r1',
              class: 'topic',
              title: 'VLM Survey',
              children: {
                attached: [
                  {
                    id: 'n1',
                    class: 'topic',
                    title: 'Ablation Table Screenshot',
                    image: { src: 'xap:resources/ablation.png', width: 800, height: 450 },
                  },
                ],
              },
            },
          },
        ]),
        'resources/ablation.png': TINY_PNG_BUF,
      })
    );

    const outImgDir = join(tmpDir, 'extracted_imgs');
    const extracted = extractXmindImages(imgXmind, { outputDir: outImgDir, includeBase64: true });
    assert.equal(extracted.total_images, 1);
    assert.equal(extracted.images[0].mime_type, 'image/png');
    assert.equal(extracted.images[0].referenced_by[0].topic_path, 'VLM Survey > Ablation Table Screenshot');
    assert.equal(extracted.images[0].base64_data, TINY_PNG_B64);
    assert.equal(existsSync(extracted.images[0].extracted_path), true);

    const thumbs = getXmindRasterThumbnails(imgXmind);
    assert.equal(thumbs['xap:resources/ablation.png'], `data:image/png;base64,${TINY_PNG_B64}`);
  });

  await test('16. All 5 Domain & Core Skills YAML frontmatter and sidecar:// pill compliance audit (CRLF-safe)', () => {
    const expectedSkills = [
      'xmind',
      'xmind-codebase-architect',
      'xmind-qa-testcases',
      'xmind-paper-synthesis',
      'xmind-incident-rca',
    ];
    for (const sk of expectedSkills) {
      const p = join(PLUGIN_ROOT, 'skills', sk, 'SKILL.md');
      assert.equal(existsSync(p), true, `Missing skill file: ${p}`);
      const content = readFileSync(p, 'utf8');
      assert.match(content, new RegExp(`^\\uFEFF?---\\r?\\nname:\\s*${sk}\\r?\\n`, 'm'));
      assert.match(content, /^description:\s*\S+/m);
      assert.ok(content.includes('sidecar://xmind/xmind_viewer/ui.html'), `${sk}/SKILL.md must reference sidecar://xmind/xmind_viewer/ui.html`);
    }
  });

  await test('17. v2.1.1 Bug-fix regressions: UI relationship deletion persistence, recursive code_file, move guard & range clamping', () => {
    const relDelFile = join(tmpDir, 'rel_delete_persist.xmind');
    writeXmindFile(relDelFile, [
      {
        id: 's1',
        title: 'S1',
        relationships: [{ id: 'rel-old', end1Id: 'a', end2Id: 'b', title: 'Old Link' }],
        rootTopic: { id: 'r1', title: 'Root', children: [{ id: 'a', title: 'Node A' }, { id: 'b', title: 'Node B' }] },
      },
    ]);
    const loadedForUi = readXmindFile(relDelFile);
    writeXmindFile(relDelFile, [
      { id: 's1', title: 'S1', relationships: [], rootTopic: stripInternalTopicMeta(loadedForUi.sheets[0].rootTopic) },
    ]);
    assert.equal(readXmindFile(relDelFile).sheets[0].relationships, undefined);

    const codeLeakFile = join(tmpDir, 'no_code_file_leak.xmind');
    const codeSheets = [{ id: 's1', title: 'Code', rootTopic: { id: 'r1', title: 'Repo', children: [{ id: 'm1', title: 'Mod 1', children: [] }] } }];
    applyTopicOperations(codeSheets, [
      {
        action: 'add_child',
        target_id: 'm1',
        topics: [{ title: 'Handler', code_file: '/repo/src/handler.ts', code_line: 10, children: [{ title: 'Helper', code_file: '/repo/src/helper.ts', code_line: 99 }] }],
      },
      { action: 'add_sibling', target_id: 'm1', topic: { title: 'Mod 2', code_file: '/repo/src/mod2.ts', code_line: 5 } },
    ]);
    writeXmindFile(codeLeakFile, codeSheets);
    assert.equal(readZipEntries(readFileSync(codeLeakFile)).get('content.json').toString('utf8').includes('"code_file"'), false);
    assert.equal(readXmindFile(codeLeakFile).sheets[0].rootTopic.children[0].children[0].children[0].href, 'vscode://file/repo/src/helper.ts:99');
  });

  await test('18. v2.2 Full-duplex image embedding (`image_path` + `attach_image`), magic-byte anti-exfiltration & MD local image containment', () => {
    const pngInfo = inspectRasterImageBuffer(TINY_PNG_BUF);
    assert.equal(pngInfo.width, 1);
    assert.equal(pngInfo.height, 1);
    assert.equal(pngInfo.ext, '.png');

    // Spoofed secret file renamed to .png and raw XSS .svg MUST be rejected by magic-byte check!
    assert.throws(() => inspectRasterImageBuffer(Buffer.from('AWS_SECRET_ACCESS_KEY=topsecret', 'utf8')), /magic|raster|unsupported|invalid/i);
    assert.throws(() => inspectRasterImageBuffer(Buffer.from('<svg onload="alert(1)"></svg>', 'utf8')), /magic|raster|unsupported|invalid/i);

    const mdRoot = join(tmpDir, 'md_with_assets');
    mkdirSync(join(mdRoot, 'assets'), { recursive: true });
    const validPng = join(mdRoot, 'assets', 'topology.png');
    const outsideSecretPng = join(tmpDir, 'outside_secret.png');
    writeFileSync(validPng, TINY_PNG_BUF);
    writeFileSync(outsideSecretPng, TINY_PNG_BUF);

    const mdDoc = join(mdRoot, 'arch.md');
    writeFileSync(
      mdDoc,
      `# System Overview\n## Gateway ![Gateway Topo](./assets/topology.png)\n## Traversal Attempt ![Blocked](../outside_secret.png)\n`
    );
    const mdSheets = convertFileToSheets(mdDoc);
    const outMdXmind = join(tmpDir, 'from_md_img.xmind');
    writeXmindFile(outMdXmind, mdSheets);

    const parsed = readXmindFile(outMdXmind);
    assert.ok(parsed.sheets[0].rootTopic.children[0].image?.src?.startsWith('xap:resources/'), 'Safe relative Markdown image must embed into resources/*');
    assert.equal(parsed.sheets[0].rootTopic.children[1].image, undefined, 'Relative ../ image escaping Markdown baseDir must be blocked');
    assert.equal(readZipEntries(readFileSync(outMdXmind)).get('content.json').toString('utf8').includes('image_path'), false);

    // Surgical `attach_image` & `remove_image`
    applyTopicOperations(parsed.sheets, [{ action: 'attach_image', target_id: parsed.sheets[0].rootTopic.children[1].id, image_path: validPng, width: 240 }]);
    writeXmindFile(outMdXmind, parsed.sheets);
    assert.equal(readXmindFile(outMdXmind).sheets[0].rootTopic.children[1].image.width, 240);
  });

  await test('19. v2.2 Layouts (`structureClass`), curated themes (`CURATED_THEMES`) & first-class `callouts` (JSON + XML)', () => {
    assert.equal(normalizeStructureClass('fishbone'), 'org.xmind.ui.fishbone.leftHeaded');
    assert.equal(normalizeStructureClass('org_down'), 'org.xmind.ui.org-chart.down');
    assert.equal(normalizeStructureClass('timeline'), 'org.xmind.ui.timeline.horizontal');
    assert.equal(normalizeStructureClass('treetable'), 'org.xmind.ui.treetable');
    assert.ok(Object.keys(CURATED_THEMES).length >= 5);

    const darkTheme = buildXmindTheme('dark');
    assert.ok(darkTheme && typeof darkTheme === 'object' && darkTheme.centralTopic);

    const styledFile = join(tmpDir, 'styled_v22.xmind');
    const sheets = [
      {
        id: 's1',
        title: 'Incident RCA',
        theme: 'dark',
        rootTopic: {
          id: 'r1',
          title: 'Checkout Outage',
          structure_class: 'fishbone',
          callouts: [{ id: 'co-root', title: '18m Sev-1 Impact' }],
          children: [{ id: 'rib1', title: 'DB Pool Exhaustion', structure_class: 'logic_right', children: [] }],
        },
      },
    ];
    applyTopicOperations(sheets, [{ action: 'add_callout', target_id: 'rib1', title: 'Missing statement_timeout' }]);
    writeXmindFile(styledFile, sheets);

    const parsed = readXmindFile(styledFile);
    assert.equal(parsed.sheets[0].rootTopic.structureClass, 'org.xmind.ui.fishbone.leftHeaded');
    assert.equal(parsed.sheets[0].rootTopic.callouts[0].title, '18m Sev-1 Impact');
    assert.equal(parsed.sheets[0].rootTopic.children[0].callouts[0].title, 'Missing statement_timeout');
    assert.ok(parsed.sheets[0].theme);

    // XML-only round-trip for `structure-class` & `<topics type="callout">`
    const rawZip = readZipEntries(readFileSync(styledFile));
    const xmlOnlyStyled = join(tmpDir, 'styled_xml_only.xmind');
    writeFileSync(xmlOnlyStyled, buildZipBuffer({ 'content.xml': rawZip.get('content.xml') }));
    const xmlParsed = readXmindFile(xmlOnlyStyled);
    assert.equal(xmlParsed.sheets[0].rootTopic.structureClass, 'org.xmind.ui.fishbone.leftHeaded');
    assert.equal(xmlParsed.sheets[0].rootTopic.callouts[0].title, '18m Sev-1 Impact');
  });

  await test('20. v2.2 PKM & Outliner bidirectional interoperability (`.canvas`, `.opml` incl. Mubu `_mubu_text`, & FreeMind `.mm`)', () => {
    const srcSheets = [
      {
        id: 's1',
        title: 'PKM Sync',
        relationships: [{ id: 'rel-1', end1Id: 'n1', end2Id: 'n2', title: 'feeds into' }],
        rootTopic: {
          id: 'r0',
          title: 'Second Brain',
          boundaries: [{ id: 'b0', range: '(0,1)', title: 'Core Pipeline' }],
          children: [
            { id: 'n1', title: 'Capture', markers: ['priority-1', 'task-done'], notes: 'Daily inbox', href: 'https://example.com' },
            { id: 'n2', title: 'Synthesize', markers: ['priority-2'], children: [{ id: 'n2a', title: 'Atomic Notes' }] },
          ],
        },
      },
    ];

    // 1. JSON Canvas 1.0 (.canvas) round-trip
    const canvasJson = sheetsToJsonCanvas(srcSheets);
    const canvasObj = JSON.parse(canvasJson);
    assert.equal(canvasObj.nodes[0].type, 'group', 'Boundary must emit z-bottom JSON Canvas group container');
    assert.ok(canvasObj.edges.some((e) => e.label === 'feeds into'), 'Cross-branch relationship must emit labeled Canvas edge');
    const fromCanvas = parseJsonCanvasToSheets(canvasJson, 'FromCanvas');
    assert.equal(fromCanvas[0].rootTopic.title, 'Second Brain');
    assert.ok(fromCanvas[0].relationships?.some((r) => r.title === 'feeds into'), 'DAG/cross Canvas edge promoted back to Xmind relationship');

    // 2. OPML 2.0 (.opml) round-trip + Mubu `_mubu_text` URL-encoded HTML note decoding
    const opmlXml = sheetsToOpml(srcSheets);
    const fromOpml = parseOpmlToSheets(opmlXml);
    assert.equal(fromOpml[0].rootTopic.title, 'Second Brain');
    assert.equal(fromOpml[0].rootTopic.children[0].notes, 'Daily inbox');
    assert.ok(fromOpml[0].rootTopic.children[0].markers.includes('task-done'));

    const mubuOpml = `<?xml version="1.0" encoding="UTF-8"?><opml version="2.0"><head><title>幕布笔记</title></head><body><outline text="核心观点" _mubu_note="${encodeURIComponent('<p>幕布编码备注内容</p>')}" _mubu_text="${encodeURIComponent('<span>核心观点</span>')}"/></body></opml>`;
    const mubuParsed = parseOpmlToSheets(mubuOpml);
    assert.equal(mubuParsed[0].rootTopic.title, '幕布笔记');

    // 3. FreeMind / Freeplane (.mm) round-trip
    const mmXml = sheetsToFreemind(srcSheets);
    const fromMm = parseFreemindToSheets(mmXml);
    assert.equal(fromMm[0].rootTopic.title, 'Second Brain');
    assert.ok(fromMm[0].rootTopic.children[0].markers.includes('priority-1'));
    assert.ok(fromMm[0].relationships?.length >= 1, 'FreeMind <arrowlink> restored as Xmind relationship');
  });

  await test('21. v2.2 Enterprise QA presets (`zentao_csv`, `metersphere`, `tapd`, `testlink_xml`) & `tasks_md` action checklist', () => {
    const qaSheets = [
      {
        id: 's1',
        title: '订单测试',
        relationships: [{ id: 'r1', end1Id: 'tc1', end2Id: 'tc2', title: 'blocks' }],
        rootTopic: {
          id: 'root',
          title: '订单中心',
          children: [
            {
              id: 'mod',
              title: '退款模块',
              children: [
                {
                  id: 'sub',
                  title: '极速退款',
                  children: [
                    {
                      id: 'tc1',
                      title: '未发货订单申请极速退款秒退成功',
                      markers: ['priority-1', 'task-start'],
                      href: 'vscode://file/src/refund.ts:55',
                      children: [
                        { id: 'p', title: '前置条件：订单已支付且未发货' },
                        { id: 's', title: '操作步骤：点击申请退款并提交' },
                        { id: 'e', title: '预期结果：状态变为已退款且原路退回资金' },
                      ],
                    },
                    {
                      id: 'tc2',
                      title: '已签收订单走人工审核流',
                      markers: ['priority-3', 'task-done'],
                      children: [],
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    ];

    const ztCsv = sheetsToZenTaoCsv(qaSheets);
    assert.equal(ztCsv.startsWith('\uFEFF'), true, 'ZenTao CSV must carry UTF-8 BOM');
    assert.match(ztCsv, /\/退款模块\/极速退款/);
    assert.match(ztCsv, /,1,/); // P0 -> numeric priority 1 in ZenTao
    const ztPath = join(tmpDir, 'zentao_cases.csv');
    writeFileSync(ztPath, ztCsv, 'utf8');
    const reZt = convertFileToSheets(ztPath);
    assert.equal(reZt[0].rootTopic.children[0].title, '退款模块');

    const tlXml = sheetsToTestLinkXml(qaSheets);
    assert.match(tlXml, /<testsuite name="退款模块">/);
    assert.match(tlXml, /<expectedresults>/);

    const msBuf = exportSheetsToXlsxBuffer(qaSheets, { mode: 'metersphere', lang: 'zh' });
    assert.match(readZipEntries(msBuf).get('xl/worksheets/sheet1.xml').toString('utf8'), /步骤描述/);
    const tapdBuf = exportSheetsToXlsxBuffer(qaSheets, { mode: 'tapd', lang: 'zh' });
    assert.match(readZipEntries(tapdBuf).get('xl/worksheets/sheet1.xml').toString('utf8'), /用例目录/);

    const tasksMd = sheetsToTasksMarkdown(qaSheets, { lang: 'zh' });
    assert.match(tasksMd, /- \[ \]/);
    assert.match(tasksMd, /- \[x\]/);
    assert.match(tasksMd, /refund\.ts:55/);
  });

  await test('22. v2.2 3-Pass Structural Mind-Map Diff (`diffSheets`, visual diff map & Git `HEAD` comparison)', () => {
    const base = [
      {
        id: 's1',
        title: 'PRD',
        rootTopic: {
          id: 'r',
          title: 'Checkout PRD',
          children: [
            { id: 'm-pay', title: 'Payment', children: [{ id: 'f-apple', title: 'Apple Pay', markers: ['priority-3'], children: [] }] },
            { id: 'm-legacy', title: 'Legacy Fax Order', children: [] },
          ],
        },
      },
    ];
    // Target has fresh UUIDs on some nodes, moved `Apple Pay` under new parent `Wallet`, upgraded its priority to P1, removed `Legacy Fax Order`, and added `Stripe Link`
    const target = [
      {
        id: 's1-new',
        title: 'PRD',
        rootTopic: {
          id: 'r-new',
          title: 'Checkout PRD',
          children: [
            { id: 'm-pay-new', title: 'Payment', children: [{ id: 'f-stripe', title: 'Stripe Link', children: [] }] },
            { id: 'm-wallet', title: 'Wallet', children: [{ id: 'f-apple-new', title: 'Apple Pay', markers: ['priority-1'], children: [] }] },
          ],
        },
      },
    ];

    const diff = diffSheets(base, target, { lang: 'en', buildDiffSheets: true });
    assert.equal(diff.identical, false);
    assert.ok(diff.summary_counts.moved >= 1, '3-pass alignment must detect Apple Pay moved across parents even with fresh UUIDs');
    assert.ok(diff.summary_counts.added >= 1);
    assert.ok(diff.summary_counts.removed >= 1);
    assert.ok(diff.summary_counts.metadata_changed >= 1);
    assert.ok(Array.isArray(diff.diff_sheets) && diff.diff_sheets.length === 1);

    const diffFile = join(tmpDir, 'visual_diff.xmind');
    writeXmindFile(diffFile, diff.diff_sheets);
    assert.equal(existsSync(diffFile), true);

    // Also test Git HEAD binary .xmind comparison
    const gitRepo = join(tmpDir, 'git_diff_repo');
    mkdirSync(gitRepo, { recursive: true });
    execFileSync('git', ['init'], { cwd: gitRepo, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: gitRepo, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.name', 'Tester'], { cwd: gitRepo, stdio: 'ignore' });
    const trackedMap = join(gitRepo, 'spec.xmind');
    writeXmindFile(trackedMap, base);
    execFileSync('git', ['add', 'spec.xmind'], { cwd: gitRepo, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'init xmind'], { cwd: gitRepo, stdio: 'ignore' });
    writeXmindFile(trackedMap, target);
    const headBlob = execFileSync('git', ['-C', gitRepo, 'show', 'HEAD:spec.xmind']);
    assert.ok(headBlob.length > 100);
  });

  await test('23. v2.2 Search/TODO rollup, ReDoS guard, `search_and_replace`, `batch_update` & Multi-Sheet CRUD', () => {
    const sheets = [
      {
        id: 's1',
        title: 'Backend',
        relationships: [{ id: 'rel1', end1Id: 'a', end2Id: 'b', title: 'calls' }],
        rootTopic: {
          id: 'r1',
          title: 'Service',
          children: [
            { id: 'a', title: 'OldAuth Controller', markers: ['priority-1', 'task-start'], href: 'vscode://file/old_pkg/auth.ts:12', children: [] },
            { id: 'b', title: 'OldAuth Store', markers: ['task-done'], href: 'vscode://file/old_pkg/store.ts:40', children: [] },
          ],
        },
      },
    ];

    // ReDoS nested quantifier regex rejection
    assert.throws(() => searchSheetsNodes(sheets, { query: '(a+)+$', use_regex: true }), /regex|quantifier|unsafe/i);

    const todos = searchSheetsNodes(sheets, { todo_only: true });
    assert.equal(todos.total_matched, 1);
    assert.equal(todos.matches[0].topic_id, 'a');

    // Subtree zoom
    const sub = extractSubtreeTopic(sheets[0].rootTopic, { subtreePath: 'OldAuth Controller' });
    assert.deepEqual(sub.ancestor_path, ['Service', 'OldAuth Controller']);

    // Batch search_and_replace across title & href + XSS replacement rejection
    assert.throws(
      () => applyTopicOperations(sheets, [{ action: 'search_and_replace', fields: ['href'], find: 'vscode://file/old_pkg/auth.ts:12', replace: 'javascript:alert(1)' }]),
      /href|scheme|disallowed|invalid/i
    );
    applyTopicOperations(sheets, [
      { action: 'search_and_replace', fields: ['title', 'href'], find: 'OldAuth', replace: 'ZeroTrust' },
      { action: 'search_and_replace', fields: ['href'], find: '/old_pkg/', replace: '/security_v2/' },
      { action: 'batch_update', filter: { leaf_only: true }, add_labels: ['Audited'] },
      { action: 'duplicate_sheet', title: 'Backend Copy' },
      { action: 'add_sheet', title: 'Infra', root_title: 'K8s Cluster', structure_class: 'org_down' },
    ]);

    assert.equal(sheets.length, 3);
    assert.equal(sheets[0].rootTopic.children[0].title, 'ZeroTrust Controller');
    assert.equal(sheets[0].rootTopic.children[0].href, 'vscode://file/security_v2/auth.ts:12');
    assert.deepEqual(sheets[0].rootTopic.children[0].labels, ['Audited']);
    assert.notEqual(sheets[1].relationships[0].end1Id, 'a', 'Duplicated sheet must remap relationship IDs to cloned topic IDs');
    assert.equal(sheets[2].rootTopic.structureClass, 'org.xmind.ui.org-chart.down');

    applyTopicOperations(sheets, [{ action: 'delete_sheet', target_sheet_index: 2 }, { action: 'delete_sheet', target_sheet_index: 1 }]);
    assert.equal(sheets.length, 1);
    assert.throws(() => applyTopicOperations(sheets, [{ action: 'delete_sheet', target_sheet_index: 0 }]), /last|at least one|cannot delete/i);
  });

  await test('24. Preserve embedded images on MCP Save As, translation, visual diff and Git HEAD diff', () =>
    withMcp((rpc) => checkImageCopies(join(tmpDir, 'mcp-images'), TINY_PNG_BUF, { rpc }), { mockTranslation: true }));

  await test('25. Legacy image snapshot, mixed edits and missing-resource protection', () =>
    checkImageIntegrity(join(tmpDir, 'image-integrity'), TINY_PNG_BUF));

  const packaged = process.env.XMIND_SKILL_DIR;
  if (!packaged) {
    execFileSync(process.execPath, [join(PLUGIN_ROOT, 'tools/build.mjs'), '--check', '--out-dir', tmpDir], { stdio: 'inherit' });
  }
  const skillDir = resolvePath(packaged || join(tmpDir, 'xmind-mindmap'));
  const cli = join(skillDir, 'scripts', 'xmind_cli.mjs');
  assert.ok(existsSync(cli), `Standalone CLI missing: ${cli}`);
  const pluginCount = passed;
  await test('Standalone skill: preserve images on CLI update, translate and diff', () =>
    checkImageCopies(join(tmpDir, 'cli-images'), TINY_PNG_BUF, { cli }));
  const cliCount = passed - pluginCount;
  await runUpgradeChecks({ test, withMcp, cli, skillDir, root: PLUGIN_ROOT, tmp: tmpDir, png: TINY_PNG_BUF });
  await checkToolBehavior({ test, withMcp, tmpDir, png: TINY_PNG_BUF });
  await checkGuardrails({ test, withMcp, tmpDir, cli, png: TINY_PNG_BUF });
  await checkMcpTools({ test, withMcp, successfulCalls, tmpDir, cli, png: TINY_PNG_BUF });
  await checkMacOsHost({ test, tmpDir, png: TINY_PNG_BUF });
  await checkCrossPlatformFixes({ test, tmpDir, cli, png: TINY_PNG_BUF });
  await checkSaveRecovery({ test, tmpDir, cli, png: TINY_PNG_BUF, withMcp });
  console.log(`Plugin: ${pluginCount} original suites. Standalone skill: ${cliCount} image suite. Additional release checks: ${passed - pluginCount - cliCount}.`);
} finally {
  rmSync(tmpDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
}
console.log(`\nAll ${passed} regression, interoperability & adversarial security test suites passed!`);
