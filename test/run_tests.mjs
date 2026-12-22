#!/usr/bin/env node
/**
 * @fileoverview Comprehensive zero-dependency regression & portability test suite for Antigravity Xmind Plugin v2.0.1.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';

import { analyzeSheetsStructure, applyTopicOperations } from '../lib/analyzer.mjs';
import { convertFileToSheets, exportSheets, parseMarkdownToTopic } from '../lib/converters.mjs';
import { scanDirForXmind, SharedViewerState } from '../lib/state_store.mjs';
import {
  buildZipBuffer,
  escapeXml,
  normalizeTopicInput,
  readXmindFile,
  readZipEntries,
  sanitizeHref,
  stripInternalTopicMeta,
  unescapeXml,
  writeXmindFile,
} from '../lib/xmind_codec.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolvePath(__dirname, '..');
const tmpDir = mkdtempSync(join(tmpdir(), 'xmind-plugin-test-'));

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

try {
  console.log('Running Antigravity Xmind Plugin v2.0.1 Regression Test Suite...\n');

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
              </children></topics>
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

    // Match via `>` when child contains `/`
    applyTopicOperations(sheets, [
      { action: 'add_child', target_path: '核心逻辑 > 女性角色的拆解（捐卵者/代孕者/委托者）', topics: [{ title: '三重身份张力' }] },
      // Match via `/` greedy segment re-joining even when child contains `/`!
      { action: 'set_notes', target_path: '核心逻辑/女性角色的拆解（捐卵者/代孕者/委托者）', notes: '关键备注' },
      // Match via direct exact title containing `→`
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

    // Conv A opens fileA in UI
    store.recordUiSelection(fileA, { conversationId: 'conv-A' });
    const revBefore = store.loadRaw().mcp_revision;
    // Conv B manually switches to fileB in UI
    store.recordUiSelection(fileB, { conversationId: 'conv-B' });
    assert.equal(store.loadRaw().mcp_revision, revBefore, 'UI file click in conv-B must not bump global mcp_revision');
    assert.equal(store.resolveTargetFile({ conversationId: 'conv-A' }), fileA, 'conv-A must keep fileA without hijacking');
    assert.equal(store.resolveTargetFile({ conversationId: 'conv-B' }), fileB, 'conv-B must see fileB');
  });

  await test('7. End-to-end MCP STDIO server integration (double-root guard & max_depth filtering)', async () => {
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
      assert.equal(init.result.serverInfo.version, '2.0.2');
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

      // LLM double-root mistake guard test
      const mapOut = join(tmpDir, 'mcp_e2e.xmind');
      const createRes = await rpc('tools/call', {
        name: 'create_mind_map',
        arguments: {
          title: 'MCP Root',
          topics_json: JSON.stringify({ title: 'MCP Root', children: [{ title: 'Branch 1', children: [{ title: 'Leaf' }] }] }),
          output_path: mapOut,
        },
      });
      assert.equal(createRes.result.isError, false);
      const createData = JSON.parse(createRes.result.content[0].text);
      assert.equal(createData.data.total_nodes, 3, 'Duplicate root wrapper in topics_json must be unwrapped');

      // Fire 5 concurrent back-to-back mutations in a single burst to verify serialized RPC queue prevents lost updates
      const burstPromises = Array.from({ length: 5 }, (_, idx) =>
        rpc('tools/call', {
          name: 'update_mind_map',
          arguments: {
            file_path: mapOut,
            operations_json: JSON.stringify([{ action: 'add_child', target_path: 'Branch 1', topics: [{ title: `Concurrent ${idx}` }] }]),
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
      assert.equal(readData.data.structure.children[0].truncated_children_count, 6, '1 original leaf + 5 concurrent children must all survive');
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

  await test('9. Adversarial security: XSS href blocking, href deletion persistence, XML entity overflow & prototype pollution', () => {
    // Scheme allowlist
    assert.equal(sanitizeHref('javascript:alert(1)'), '');
    assert.equal(sanitizeHref('DATA:text/html,<script>alert(1)</script>'), '');
    assert.equal(sanitizeHref('file:///etc/passwd'), '');
    assert.equal(sanitizeHref('https://antigravity.google/docs'), 'https://antigravity.google/docs');
    assert.equal(sanitizeHref('xmind:#topic_abc_123'), 'xmind:#topic_abc_123');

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
    delete wire.href; // User cleared URL in Inspector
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

  console.log(`\nAll ${passed} regression & adversarial test suites passed!`);
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}
