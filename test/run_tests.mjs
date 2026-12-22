#!/usr/bin/env node
/**
 * @fileoverview Comprehensive zero-dependency regression & portability test suite for Antigravity Xmind Plugin v2.1.0.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';

import { analyzeSheetsStructure, applyTopicOperations } from '../lib/analyzer.mjs';
import { convertFileToSheets, exportSheets, exportSheetsToXlsxBuffer, parseMarkdownToTopic } from '../lib/converters.mjs';
import { scanDirForXmind, SharedViewerState } from '../lib/state_store.mjs';
import {
  buildZipBuffer,
  escapeXml,
  extractXmindImages,
  formatCodeJumpHref,
  getXmindRasterThumbnails,
  normalizeTopicInput,
  readXmindFile,
  readZipEntries,
  sanitizeHref,
  sanitizeResourceSrc,
  stripInternalTopicMeta,
  unescapeXml,
  writeXmindFile,
} from '../lib/xmind_codec.mjs';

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

try {
  console.log('Running Antigravity Xmind Plugin v2.1.0 Regression & Adversarial Test Suite...\n');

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

    // Simulate UI wire flow: read -> stripInternalTopicMeta -> edit title & notes -> writeXmindFile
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

  await test('7. End-to-end MCP STDIO server v2.1.0 integration (10 tools, multimodal vision & xlsx export)', async () => {
    const proc = spawn(
      process.execPath,
      [join(PLUGIN_ROOT, 'bin', 'mcp_server.mjs'), `--data-dir=${join(tmpDir, 'data')}`, `--default-output-dir=${tmpDir}`],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    );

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
          resolve(res);
        });
        proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      });

    try {
      const init = await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } });
      assert.equal(init.result.serverInfo.version, '2.1.1');
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

      const listed = await rpc('tools/list', {});
      const publicTools = listed.result.tools.filter((t) => !t.name.startsWith('app_'));
      assert.equal(publicTools.length, 10, 'Expected 10 public MCP tools in v2.1.1');

      // LLM double-root mistake guard test + root metadata preservation + code_file normalization
      const mapOut = join(tmpDir, 'mcp_e2e.xmind');
      const createRes = await rpc('tools/call', {
        name: 'create_mind_map',
        arguments: {
          title: 'MCP Root',
          topics_json: JSON.stringify({
            id: 'explicit-root-id',
            title: 'MCP Root',
            notes: 'Preserved root note',
            labels: ['RootTag'],
            markers: ['priority-1'],
            children: [
              { id: 'b1', title: 'Branch 1', code_file: '/workspace/src/index.ts', code_line: 17, children: [{ title: 'Leaf' }] },
            ],
          }),
          output_path: mapOut,
        },
      });
      assert.equal(createRes.result.isError, false);
      const createData = JSON.parse(createRes.result.content[0].text);
      assert.equal(createData.data.total_nodes, 3, 'Duplicate root wrapper in topics_json must be unwrapped');

      // Fire 5 concurrent back-to-back mutations in a single burst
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
      assert.equal(readData.data.structure.id, 'explicit-root-id', 'Unwrapped duplicate root must keep its ID & metadata');
      assert.equal(readData.data.structure.notes, 'Preserved root note');
      assert.deepEqual(readData.data.structure.labels, ['RootTag']);
      assert.equal(readData.data.structure.children[0].truncated_children_count, 6);
      assert.equal(readData.data.structure.children[0].href, 'vscode://file/workspace/src/index.ts:17');

      // Export QA testcase_xlsx over MCP
      const xlsxOut = join(tmpDir, 'mcp_testcases.xlsx');
      const expRes = await rpc('tools/call', {
        name: 'export_xmind',
        arguments: { file_path: mapOut, format: 'testcase_xlsx', output_filepath: xlsxOut, lang: 'en' },
      });
      assert.equal(expRes.result.isError, false);
      assert.equal(existsSync(xlsxOut), true);

      // End-to-end multimodal extract_xmind_images over MCP
      const imgMapPath = join(tmpDir, 'mcp_vision.xmind');
      writeFileSync(
        imgMapPath,
        buildZipBuffer({
          'content.json': JSON.stringify([
            {
              id: 's1',
              class: 'sheet',
              title: 'Paper Notes',
              rootTopic: {
                id: 'r1',
                class: 'topic',
                title: 'Transformer Paper',
                children: {
                  attached: [
                    {
                      id: 'fig1',
                      class: 'topic',
                      title: 'Figure 1 Architecture',
                      image: { src: 'xap:resources/fig1.png', width: 420, height: 300 },
                    },
                  ],
                },
              },
            },
          ]),
          'resources/fig1.png': TINY_PNG_BUF,
        })
      );
      const visRes = await rpc('tools/call', {
        name: 'extract_xmind_images',
        arguments: { file_path: imgMapPath, include_vision_blocks: true },
      });
      assert.equal(visRes.result.isError, false);
      assert.equal(visRes.result.content.length, 2, 'Expected 1 JSON metadata block + 1 MCP multimodal image block');
      assert.equal(visRes.result.content[1].type, 'image');
      assert.equal(visRes.result.content[1].mimeType, 'image/png');
      assert.equal(visRes.result.content[1].data, TINY_PNG_B64);

      // Verify include_vision_blocks: false suppresses multimodal image blocks cleanly
      const metaOnlyRes = await rpc('tools/call', {
        name: 'extract_xmind_images',
        arguments: { file_path: imgMapPath, include_vision_blocks: false },
      });
      assert.equal(metaOnlyRes.result.isError, false);
      assert.equal(metaOnlyRes.result.content.length, 1, 'include_vision_blocks=false must omit image blocks');
    } finally {
      proc.stdin.end();
    }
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
    // Scheme allowlist
    assert.equal(sanitizeHref('javascript:alert(1)'), '');
    assert.equal(sanitizeHref('DATA:text/html,<script>alert(1)</script>'), '');
    assert.equal(sanitizeHref('file:///etc/passwd'), '');
    assert.equal(sanitizeHref('vscode://file/../etc/passwd:10'), '', 'vscode://file path traversal must be blocked');
    assert.equal(sanitizeHref('vscode://malicious.extension/run?cmd=rm'), '', 'Non-file vscode:// authority must be blocked');
    assert.equal(sanitizeHref('https://antigravity.google/docs'), 'https://antigravity.google/docs');
    assert.equal(sanitizeHref('xmind:#topic_abc_123'), 'xmind:#topic_abc_123');
    assert.equal(formatCodeJumpHref('/workspace/app/main.ts', 88, 4), 'vscode://file/workspace/app/main.ts:88:4');
    assert.equal(sanitizeHref('vscode://file/workspace/app/main.ts:88:4'), 'vscode://file/workspace/app/main.ts:88:4');

    // Resource path traversal blocking
    assert.equal(sanitizeResourceSrc('xap:resources/../../etc/passwd'), '');
    assert.equal(sanitizeResourceSrc('xap:resources/diagram_01.png'), 'xap:resources/diagram_01.png');

    // Out-of-range & surrogate numeric XML entities must never throw RangeError
    assert.doesNotThrow(() => unescapeXml('&#xFFFFFFFF; &#999999999; &#xD800; &#0; &amp;lt;'));
    assert.equal(unescapeXml('&amp;lt;'), '&lt;', 'No double-unescaping of &amp;lt;');
    assert.equal(escapeXml('Clean\x00\x0B\x1FText'), 'CleanText', 'Illegal XML 1.0 control chars stripped');

    // Prototype pollution defense
    const malicious = JSON.parse('{"title":"Safe","__proto__":{"pollutedFlag":true},"constructor":{"bad":1}}');
    const norm = normalizeTopicInput(malicious);
    assert.equal(({}).pollutedFlag, undefined);
    assert.equal(norm._extra, undefined);

    // User clearing an existing href in UI must persist as deleted on save
    const linkFile = join(tmpDir, 'href_delete.xmind');
    writeXmindFile(linkFile, [{ id: 's1', title: 'S1', rootTopic: { id: 'r1', title: 'Root', href: 'https://old.example.com' } }]);
    const wire = stripInternalTopicMeta(readXmindFile(linkFile).sheets[0].rootTopic);
    delete wire.href;
    writeXmindFile(linkFile, [{ id: 's1', title: 'S1', rootTopic: wire }]);
    assert.equal(readXmindFile(linkFile).sheets[0].rootTopic.href, undefined, 'Deleted href must not resurrect');
  });

  await test('10. Adversarial stress: 250-level extreme deep tree clamping without call-stack overflow', () => {
    let deep = { title: 'Leaf 250', children: [] };
    for (let i = 249; i >= 0; i--) {
      deep = { title: `Level ${i}`, children: [deep] };
    }
    const deepFile = join(tmpDir, 'deep_250.xmind');
    assert.doesNotThrow(() => {
      writeXmindFile(deepFile, [{ id: 's1', title: 'Deep', rootTopic: deep }]);
    });
    const parsed = readXmindFile(deepFile);
    assert.ok(parsed.stats.max_depth <= 101, `Expected depth clamped <= 101, got ${parsed.stats.max_depth}`);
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
              children: [
                { id: 'auth', title: 'Auth Module', children: [{ id: 'jwt', title: 'JWT Verifier', children: [] }] },
              ],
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

    // Cycle guard: moving `auth` into its own child `jwt` must throw
    assert.throws(
      () => applyTopicOperations(sheets, [{ action: 'move', target_id: 'auth', new_parent_id: 'jwt' }]),
      /own descendant/i
    );
    // Root guard: moving `root` must throw
    assert.throws(
      () => applyTopicOperations(sheets, [{ action: 'move', target_id: 'root', new_parent_id: 'core' }]),
      /root\s*topic/i
    );

    // Move `auth` subtree into `Core Services` at index 0, then reorder `notify` ahead of `billing`, set markers & code link
    applyTopicOperations(sheets, [
      { action: 'move', target_path: 'Legacy Monolith > Auth Module', new_parent_path: 'Core Services', index: 0 },
      { action: 'reorder', target_path: 'Core Services > Notifications', offset: -1 },
      { action: 'set_markers', target_id: 'auth', markers: ['priority-1', 'task-half'] },
      { action: 'set_href', target_id: 'jwt', code_file: '/workspace/src/security/jwt.ts', code_line: 64 },
    ]);

    assert.equal(sheets[0].rootTopic.children[0].children.length, 0, 'Auth moved out of Legacy Monolith');
    assert.deepEqual(
      sheets[0].rootTopic.children[1].children.map((c) => c.id),
      ['auth', 'notify', 'billing'],
      'Auth inserted at index 0 and Notifications reordered before Billing'
    );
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
    assert.equal(parsed.sheets[0].relationships[0].title, 'routes POST /orders');
    assert.equal(parsed.sheets[0].rootTopic.boundaries[0].title, 'Transactional Zone');
    assert.equal(parsed.sheets[0].rootTopic.boundaries[0].range, '(1,2)');
    assert.equal(parsed.sheets[0].rootTopic.summaries[0].title, '2PC Saga Managed');

    const analysis = analyzeSheetsStructure(parsed.sheets, 'en');
    assert.equal(analysis.stats.relationships_count, 2);

    // Also verify XML-only fallback parses <relationships>, <boundaries>, and <summaries>
    const rawZip = readZipEntries(readFileSync(relFile));
    const xmlOnlyFile = join(tmpDir, 'rich_xml_only.xmind');
    writeFileSync(xmlOnlyFile, buildZipBuffer({ 'content.xml': rawZip.get('content.xml') }));
    const xmlParsed = readXmindFile(xmlOnlyFile);
    assert.equal(xmlParsed.sourceFormat, 'xml');
    assert.equal(xmlParsed.sheets[0].relationships.length, 2);
    assert.equal(xmlParsed.sheets[0].rootTopic.boundaries[0].title, 'Transactional Zone');
    assert.equal(xmlParsed.sheets[0].rootTopic.summaries[0].title, '2PC Saga Managed');

    // Deleting `Inventory Service` must automatically clean up dangling `ord -> inv` relationship
    applyTopicOperations(parsed.sheets, [{ action: 'delete', target_id: 'inv' }]);
    assert.equal(parsed.sheets[0].relationships.length, 1);
    assert.equal(parsed.sheets[0].relationships[0].end2Id, 'ord');
  });

  await test('14. v2.1 Pure-Node `.xlsx` Excel exporter (`hierarchy` & smart `testcase` QA modes)', () => {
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
    assert.equal(tcZip.has('[Content_Types].xml'), true);
    assert.equal(tcZip.has('xl/styles.xml'), true);
    const sheet1Xml = tcZip.get('xl/worksheets/sheet1.xml').toString('utf8');
    assert.match(sheet1Xml, /TC-001/);
    assert.match(sheet1Xml, /TC-002/);
    assert.match(sheet1Xml, /P0/);
    assert.match(sheet1Xml, /P1/);
    assert.match(sheet1Xml, /仅一端支付成功/);

    const tcXlsxPath = join(tmpDir, 'qa_out.xlsx');
    writeFileSync(tcXlsxPath, tcBuf);
    const reimported = convertFileToSheets(tcXlsxPath);
    assert.equal(reimported.length, 1);
    assert.ok(reimported[0].rootTopic.children.length >= 2);

    const hierBuf = exportSheetsToXlsxBuffer(qaSheets, { mode: 'hierarchy', lang: 'en' });
    const hierSheet1 = readZipEntries(hierBuf).get('xl/worksheets/sheet1.xml').toString('utf8');
    assert.match(hierSheet1, /Level 1/);
    assert.match(hierSheet1, /Markers|Priority/i);
  });

  await test('15. v2.1 Embedded `.xmind` image extraction (`extractXmindImages` & `getXmindRasterThumbnails`)', () => {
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
    assert.equal(extracted.images[0].referenced_by[0].width, 800);
    assert.equal(extracted.images[0].base64_data, TINY_PNG_B64);
    assert.equal(existsSync(extracted.images[0].extracted_path), true);

    const thumbs = getXmindRasterThumbnails(imgXmind);
    assert.equal(thumbs['xap:resources/ablation.png'], `data:image/png;base64,${TINY_PNG_B64}`);
  });

  await test('16. Domain Skills & Core Skill YAML frontmatter and sidecar:// pill compliance audit (CRLF-safe)', () => {
    const expectedSkills = ['xmind', 'xmind-codebase-architect', 'xmind-qa-testcases', 'xmind-paper-synthesis'];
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
    // 17a. UI clearing the last relationship (`relationships: []`) must NOT resurrect old disk relationships on save
    const relDelFile = join(tmpDir, 'rel_delete_persist.xmind');
    writeXmindFile(relDelFile, [
      {
        id: 's1',
        title: 'S1',
        relationships: [{ id: 'rel-old', end1Id: 'a', end2Id: 'b', title: 'Old Link' }],
        rootTopic: {
          id: 'r1',
          title: 'Root',
          children: [
            { id: 'a', title: 'Node A', children: [] },
            { id: 'b', title: 'Node B', children: [] },
          ],
        },
      },
    ]);
    const loadedForUi = readXmindFile(relDelFile);
    writeXmindFile(relDelFile, [
      {
        id: 's1',
        title: 'S1',
        relationships: [], // User deleted last relationship in Inspector
        rootTopic: stripInternalTopicMeta(loadedForUi.sheets[0].rootTopic),
      },
    ]);
    assert.equal(readXmindFile(relDelFile).sheets[0].relationships, undefined, 'Deleted UI relationship must not resurrect from disk');

    // 17b. Recursive `code_file` + `code_line` in nested `add_child` & `add_sibling` without leaking `code_file` into content.json
    const codeLeakFile = join(tmpDir, 'no_code_file_leak.xmind');
    const codeSheets = [{ id: 's1', title: 'Code', rootTopic: { id: 'r1', title: 'Repo', children: [{ id: 'm1', title: 'Mod 1', children: [] }] } }];
    applyTopicOperations(codeSheets, [
      {
        action: 'add_child',
        target_id: 'm1',
        topics: [
          {
            title: 'Parent Handler',
            code_file: '/repo/src/handler.ts',
            code_line: 10,
            children: [{ title: 'Nested Helper', code_file: '/repo/src/helper.ts', code_line: 99 }],
          },
        ],
      },
      {
        action: 'add_sibling',
        target_id: 'm1',
        topic: { title: 'Mod 2', code_file: '/repo/src/mod2.ts', code_line: 5 },
      },
    ]);
    writeXmindFile(codeLeakFile, codeSheets);
    const rawContentJson = readZipEntries(readFileSync(codeLeakFile)).get('content.json').toString('utf8');
    assert.equal(rawContentJson.includes('"code_file"'), false, 'Transient code_file must never leak into content.json');
    const reparsedCode = readXmindFile(codeLeakFile);
    assert.equal(
      reparsedCode.sheets[0].rootTopic.children[0].children[0].children[0].href,
      'vscode://file/repo/src/helper.ts:99',
      'Nested child code_file must convert to vscode://file/...'
    );
    assert.equal(
      reparsedCode.sheets[0].rootTopic.children[1].href,
      'vscode://file/repo/src/mod2.ts:5',
      'add_sibling topic.code_file must convert to vscode://file/...'
    );

    // 17c. `move` without destination must throw; `move` / `delete` clamps or clears parent boundary/summary ranges
    const rangeSheets = [
      {
        id: 's1',
        title: 'Ranges',
        rootTopic: {
          id: 'r',
          title: 'Root',
          children: [
            {
              id: 'p1',
              title: 'Group 1',
              boundaries: [{ id: 'b1', range: '(0,2)', title: 'Span 3' }],
              summaries: [{ id: 'sm1', range: '(1,2)', topicId: 'st1', title: 'Tail Summary' }],
              children: [
                { id: 'c0', title: 'C0', children: [] },
                { id: 'c1', title: 'C1', children: [] },
                { id: 'c2', title: 'C2', children: [] },
              ],
            },
          ],
        },
      },
    ];
    assert.throws(
      () => applyTopicOperations(rangeSheets, [{ action: 'move', target_id: 'c2' }]),
      /new_parent_id or new_parent_path/i
    );
    applyTopicOperations(rangeSheets, [{ action: 'move', target_id: 'c2', new_parent_path: '/' }]);
    assert.equal(rangeSheets[0].rootTopic.children[0].boundaries[0].range, '(0,1)', 'Boundary range clamped after child move');
    assert.equal(rangeSheets[0].rootTopic.children[0].summaries[0].range, '(1,1)', 'Summary range clamped after child move');

    // 17d. Legacy XML `<topics type="detached">` preserves `_detached: true`
    const xmlDetachedFile = join(tmpDir, 'xml_detached.xmind');
    writeFileSync(
      xmlDetachedFile,
      buildZipBuffer({
        'content.xml': `<?xml version="1.0" encoding="UTF-8"?>
          <xmap-content version="2.0">
            <sheet id="s1"><title>XML Sheet</title>
              <topic id="r1"><title>Root</title>
                <children>
                  <topics type="attached"><topic id="a1"><title>Attached</title></topic></topics>
                  <topics type="detached"><topic id="f1"><title>Floating</title></topic></topics>
                </children>
              </topic>
            </sheet>
          </xmap-content>`,
      })
    );
    const xmlDetParsed = readXmindFile(xmlDetachedFile);
    assert.equal(xmlDetParsed.sheets[0].rootTopic.children[0]._detached, undefined);
    assert.equal(xmlDetParsed.sheets[0].rootTopic.children[1]._detached, true, 'XML detached topic must retain _detached=true');
  });

  console.log(`\nAll ${passed} regression & adversarial test suites passed!`);
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}
