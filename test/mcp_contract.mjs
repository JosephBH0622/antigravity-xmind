/** Public protocol contracts, including the five app-only methods. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TOOLS } from '../lib/mcp_tools.mjs';
import { createMap } from '../lib/commands.mjs';
import { readXmindFile, readZipEntries } from '../lib/xmind_codec.mjs';
import { SharedViewerState } from '../lib/state_store.mjs';

// Assert both the public text result and, when present, the app's structured
// response. The app consumes the latter and the model may see only the former.
async function call(rpc, name, args, expectedError) {
  const { result, error } = await rpc('tools/call', { name, arguments: args });
  assert.ifError(error);
  const text = JSON.parse(result.content[0].text);
  assert.equal(result.isError, !!expectedError, name + ' ' + JSON.stringify(text).slice(0, 260));
  assert.equal(text.status, expectedError ? 'error' : 'success', name);
  if (expectedError) {
    assert.match(text.message, expectedError, name);
    return text;
  }
  if (name.startsWith('app_') || name === 'open_xmind_viewer') {
    assert.equal(result.structuredContent?.status, 'success', name);
    return result.structuredContent;
  }
  return text.data ?? text;
}

export async function checkMcpTools({ test, withMcp, successfulCalls, tmpDir, cli, png }) {
  const workDir = join(tmpDir, 'protocol');
  const dataDir = join(tmpDir, 'preferences');
  const requestLog = join(tmpDir, 'translation-requests.jsonl');
  const store = new SharedViewerState({ dataDir, defaultOutputDir: workDir });
  const run = fn => withMcp(fn, { workDir, dataDir, requestLog, mockTranslation: true });
  const path = name => join(workDir, name);
  mkdirSync(workDir);
  const image = path('asset.png');
  writeFileSync(image, png);
  const file = path('working.xmind');
  const sheets = [
    { id: 'one', title: 'Internal sheet name', rootTopic: {
      id: 'r', title: 'Before', children: [
        { id: 'a', title: 'Branch', notes: 'Only on request', labels: ['Internal tag'], image_path: image },
        { id: 'b', title: 'Branch', href: 'https://example.org/private-link' },
      ],
    } },
    { id: 'two', title: 'Second sheet', rootTopic: { id: 'r2', title: '第二页', children: [] } },
  ];
  createMap({ output_path: file, sheets_json: sheets }, workDir);
  const original = readFileSync(file);
  const publicReads = new Set(['search_mind_map', 'list_xmind_files']);
  const uiPreferences = new Set(['app_get_initial_state', 'app_load_xmind', 'app_set_lang']);
  const canReplace = new Set(['create_mind_map', 'update_mind_map', 'convert_to_xmind', 'diff_mind_maps',
    'export_xmind', 'translate_xmind_titles', 'app_save_xmind']);
  let registered;
  await test('MCP annotations match the handlers and keep private viewer tools app-only', () => run(async rpc => {
    const { tools } = (await rpc('tools/list')).result;
    registered = new Set(tools.map(t => t.name));
    assert.equal(tools.length, 17);
    assert.equal(registered.size, tools.length);
    for (const { name, annotations, _meta } of tools) {
      assert.deepEqual(annotations, {
        readOnlyHint: publicReads.has(name),
        destructiveHint: canReplace.has(name),
        idempotentHint: publicReads.has(name) || uiPreferences.has(name),
        openWorldHint: name === 'translate_xmind_titles',
      }, name);
      if (name.startsWith('app_')) assert.deepEqual(_meta.ui.visibility, ['app']);
    }
    const translation = tools.find(t => t.name === 'translate_xmind_titles');
    assert.match(translation.description, /translate\.googleapis\.com/);
    assert.match(translation.description, /allow_network=false/);
    assert.match(translation.inputSchema.properties.include_notes.description, /Google Translate/);
    assert.equal(translation.inputSchema.properties.include_notes.default, false);
    assert.equal(translation.inputSchema.properties.allow_network.default, true);
  }));

  await test('Literal registrations, executable dispatch and wire descriptors stay in sync', () => run(async rpc => {
    const code = readFileSync(new URL('../lib/mcp_tools.mjs', import.meta.url), 'utf8');
    // Keep literal names discoverable without running the server or the build.
    const names = [...code.matchAll(/^\s*server\.registerTool\(\s*['"](\w+)['"]\s*,\s*\{/gm)].map(m => m[1]);
    assert.deepEqual(names, [...registered]);
    const { tools } = (await rpc('tools/list')).result;
    assert.deepEqual(tools, TOOLS);
    for (const tool of tools) {
      assert.equal(Object.hasOwn(tool, 'handler'), false);
      assert.equal(typeof tool.description, 'string');
      assert.equal(tool.inputSchema.type, 'object');
    }
    for (const name of ['missing_tool', 'constructor', 'toString', '__proto__']) {
      const { result, error } = await rpc('tools/call', { name, arguments: {} });
      assert.equal(result, undefined);
      assert.equal(error.code, -32602);
      assert.match(error.message, /Unknown tool/);
    }
    assert.deepEqual((await rpc('tools/list')).result.tools, tools);
  }));

  await test('Open the selected sheet, restore it and preserve the revision on app-only loads', () => run(async rpc => {
    const first = await call(rpc, 'open_xmind_viewer', { file_path: file, active_sheet: 1 });
    assert.equal(first.active_sheet, 1);
    assert.equal(first.sheets[1].rootTopic.title, '第二页');
    assert.equal(first.recent_files[0].path, file);
    const second = await call(rpc, 'open_xmind_viewer', {});
    assert.equal(second.file_path, file);
    assert.equal(second.active_sheet, 1);
    assert.equal(second.revision, first.revision + 1);
    const load = await call(rpc, 'app_load_xmind', { file_path: file, active_sheet: 0 });
    assert.equal(load.revision, second.revision);
    const restored = await call(rpc, 'app_get_initial_state', {});
    assert.equal(restored.active_sheet, 0);
    assert.equal(restored.file_version, first.file_version);
    const state = store.loadRaw();
    await call(rpc, 'open_xmind_viewer', { file_path: file, active_sheet: 20 }, /out of range/i);
    await call(rpc, 'app_load_xmind', {}, /file_path/);
    assert.deepEqual(store.loadRaw(), state);
    assert.deepEqual(readFileSync(file), original);
  }));

  await test('Analyze both sheets in two languages, without rewriting their contents', () => run(async rpc => {
    const before = store.loadRaw().mcp_revision;
    const zh = await call(rpc, 'analyze_mind_map', { file_path: file, lang: 'zh' });
    const en = await call(rpc, 'analyze_mind_map', { file_path: file, lang: 'en' });
    assert.deepEqual(zh.stats, en.stats);
    assert.equal(en.stats.sheets_count, 2);
    assert.equal(en.stats.total_nodes, 4);
    assert.equal(en.stats.images_count, 1);
    assert.equal(en.stats.notes_count, 1);
    assert.deepEqual(en.depth_distribution, { 0: 2, 1: 2 });
    assert.match(zh.suggestions[0], /[\u4e00-\u9fff]/);
    assert.match(en.suggestions[0], /[a-z]/i);
    await call(rpc, 'analyze_mind_map', { file_path: file, lang: 'bad' }, /invalid lang/i);
    assert.equal(store.loadRaw().mcp_revision, before + 2);
    await call(rpc, 'read_xmind_file', { file_path: file });
    assert.equal(store.loadRaw().mcp_revision, before + 3);
    assert.deepEqual(readFileSync(file), original);
  }));

  await test('Convert Markdown via MCP and keep occupied destinations and rejected inputs intact', () => run(async rpc => {
    const source = path('计划.md'), target = path('converted.xmind');
    const md = '# Plan\n\n- [ ] Finish draft\n- [x] Review\n';
    writeFileSync(source, md);
    const result = await call(rpc, 'convert_to_xmind', { source_filepath: source, output_filepath: target });
    assert.equal(result.file_path, target);
    const root = readXmindFile(target).sheets[0].rootTopic;
    assert.equal(root.title, 'Plan');
    assert.deepEqual(root.children.map(n => n.title), ['Finish draft', 'Review']);
    assert.ok(root.children[1].markers.includes('task-done'));
    const bytes = readFileSync(target);
    const exists = await call(rpc, 'convert_to_xmind', { source_file: source, output_file: target }, /exists/i);
    assert.equal(exists.code, 'OUTPUT_EXISTS');
    const unsupported = path('reject.xyz');
    writeFileSync(unsupported, md);
    await call(rpc, 'convert_to_xmind', { source_filepath: unsupported, output_filepath: path('never.xmind') }, /unsupported/i);
    assert.ok(!existsSync(path('never.xmind')));
    assert.deepEqual(readFileSync(target), bytes);
    assert.equal(readFileSync(source, 'utf8'), md);
  }));

  await test('List and search files with depth, paging, filtering and no viewer state changes', () => run(async rpc => {
    const directory = path('inventory');
    const sub = join(directory, 'child');
    mkdirSync(sub, { recursive: true });
    for (const n of ['Beta.xmind', 'beta2.xmind', 'other.xmind']) copyFileSync(file, join(directory, n));
    copyFileSync(file, join(sub, 'Beta3.xmind'));
    const before = store.loadRaw();
    const flat = await call(rpc, 'list_xmind_files', { directory, recursive: false, pattern: 'beta' });
    assert.equal(flat.total_files, 2);
    assert.equal(flat.files_truncated, true);
    const page = { directory, pattern: 'Beta', max_depth: 1, limit: 2 };
    const a = await call(rpc, 'list_xmind_files', page);
    const b = await call(rpc, 'list_xmind_files', { ...page, offset: 2 });
    assert.equal(a.total_files, 3);
    assert.equal(a.truncated, true);
    assert.equal(b.count, 1);
    assert.deepEqual([...a.files, ...b.files].map(f => f.name).sort(), ['Beta.xmind', 'Beta3.xmind', 'beta2.xmind']);
    await call(rpc, 'list_xmind_files', { directory: file }, /not a directory/i);
    await call(rpc, 'list_xmind_files', { directory, limit: 0 }, /limit/);
    const matches = await call(rpc, 'search_mind_map', { directory, query: 'Branch' });
    assert.equal(matches.total_matched, 8);
    assert.deepEqual(store.loadRaw(), before);
  }));

  await test('App save checks versions, recovers the original draft and preserves images', () => run(async rpc => {
    const target = path('editing.xmind');
    copyFileSync(file, target);
    const current = await call(rpc, 'app_load_xmind', { file_path: target });
    const args = () => ({
      file_path: target, active_sheet: 1, sheets_json: JSON.stringify(current.sheets),
      expected_version: current.file_version,
    });
    current.sheets[0].rootTopic.title = 'First edit';
    const saved = await call(rpc, 'app_save_xmind', args());
    assert.equal(saved.file_path, target);
    assert.notEqual(saved.file_version, current.file_version);
    assert.equal(readXmindFile(target).activeSheetIndex, 1);
    const bytes = readFileSync(target);
    current.sheets[0].rootTopic.title = 'Recovered';
    const error = await call(rpc, 'app_save_xmind', args(), /changed on disk/i);
    assert.equal(error.code, 'VERSION_CONFLICT');
    const copy = await call(rpc, 'app_save_xmind', { ...args(), save_copy: true });
    assert.notEqual(copy.file_path, target);
    assert.equal(readXmindFile(copy.file_path).sheets[0].rootTopic.title, 'Recovered');
    assert.ok([...readZipEntries(readFileSync(copy.file_path)).values()].some(buffer => buffer.equals(png)));
    await call(rpc, 'app_save_xmind', { ...args(), create_new: true }, /exists/i);
    assert.deepEqual(readFileSync(target), bytes);
  }));

  await test('App locale survives a restart and invalid requests cannot change preferences', async () => {
    await run(async rpc => {
      assert.equal((await call(rpc, 'app_set_lang', { lang: 'en' })).ui_lang, 'en');
      const before = store.loadRaw();
      await call(rpc, 'app_set_lang', { lang: 'en' });
      assert.deepEqual(store.loadRaw(), before);
      await call(rpc, 'app_set_lang', { lang: 'other' }, /lang/);
      await call(rpc, 'app_set_lang', {}, /lang/);
      assert.deepEqual(store.loadRaw(), before);
    });
    await run(async rpc => {
      assert.equal((await call(rpc, 'app_get_initial_state', { poll: true })).ui_lang, 'en');
      assert.equal((await call(rpc, 'app_set_lang', { lang: 'zh' })).ui_lang, 'zh');
      assert.equal((await call(rpc, 'app_get_initial_state', {})).ui_lang, 'zh');
    });
  });

  await test('Preference write errors are visible and recent-file failures do not block reading', async () => {
    // A regular file in place of the state directory fails consistently even as root.
    const blocked = path('settings-not-a-directory');
    writeFileSync(blocked, 'preserve');
    await withMcp(async rpc => {
      const error = await call(rpc, 'app_set_lang', { lang: 'en' }, /viewer_state/);
      assert.equal(error.code, 'PREFERENCE_WRITE_FAILED');
      assert.equal((await call(rpc, 'app_get_initial_state', { poll: true })).ui_lang, null);
      const opened = await call(rpc, 'app_load_xmind', { file_path: file });
      assert.equal(opened.file_path, file);
      assert.equal(readFileSync(blocked, 'utf8'), 'preserve');
    }, { dataDir: blocked, workDir });
  });

  await test('App Excel preview, four workbook modes and collisions never replace existing exports', () => run(async rpc => {
    const doc = await call(rpc, 'app_load_xmind', { file_path: file });
    const outputs = new Set();
    for (const mode of ['hierarchy', 'testcase', 'metersphere', 'tapd']) {
      const args = { file_path: file, mode, sheets_json: JSON.stringify(doc.sheets), lang: 'en' };
      const preview = await call(rpc, 'app_export_xlsx', { ...args, dry_run: true });
      const target = preview.output_filepath;
      assert.equal(preview.dry_run, true);
      assert.ok(!existsSync(target));
      const actual = await call(rpc, 'app_export_xlsx', { ...args, output_filepath: target });
      assert.equal(actual.output_filepath, target);
      assert.equal(actual.mode, mode);
      const contents = readFileSync(target);
      const entries = readZipEntries(contents);
      assert.ok(entries.has('xl/workbook.xml') && entries.has('xl/worksheets/sheet2.xml'));
      const again = await call(rpc, 'app_export_xlsx', args);
      assert.notEqual(target, again.output_filepath);
      assert.ok(existsSync(again.output_filepath));
      await call(rpc, 'app_export_xlsx', { ...args, output_filepath: target }, /exists/i);
      await call(rpc, 'app_export_xlsx', { ...args, output_filepath: target, overwrite: true }, /unsupported argument/i);
      assert.deepEqual(readFileSync(target), contents);
      outputs.add(target);
      outputs.add(again.output_filepath);
    }
    assert.equal(outputs.size, 8);
    assert.deepEqual(readFileSync(file), original);
  }));

  const requests = () => existsSync(requestLog)
    ? readFileSync(requestLog, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [];
  await test('Excel namespaces and relationship types are XML identifiers, with no outbound fetch', () => run(async rpc => {
    const before = requests();
    const target = path('namespaces.xlsx');
    const out = await call(rpc, 'export_xmind', { file_path: file, format: 'xlsx', output_filepath: target });
    assert.equal(out.output_filepath, target);
    const entries = readZipEntries(readFileSync(target));
    const namespace = 'http://schemas.openxmlformats.org/';
    assert.ok(entries.get('xl/workbook.xml').toString().includes(`xmlns="${namespace}spreadsheetml/2006/main"`));
    assert.ok(entries.get('_rels/.rels').toString().includes(`Type="${namespace}officeDocument/2006/relationships/officeDocument"`));
    assert.deepEqual(requests(), before);
  }));

  await test('No network fallback for partial or invalid dictionaries, offline policy, or the CLI', () => run(async rpc => {
    const blocked = path('blocked.xmind');
    const source = { source_filepath: file, output_filepath: blocked };
    const refusal = await call(rpc, 'translate_xmind_titles', { ...source, allow_network: false }, /disabled/);
    assert.equal(refusal.code, 'LOCAL_DICTIONARY_REQUIRED');
    await call(rpc, 'translate_xmind_titles', { ...source, allow_network: 'false' }, /allow_network must be true or false/);
    await call(rpc, 'translate_xmind_titles', { ...source, translations_json: '[]' }, /dictionary/);
    assert.ok(!existsSync(blocked));
    const dict = JSON.stringify({ Before: '之前', 'Only on request': '备注' });
    const local = await call(rpc, 'translate_xmind_titles', {
      ...source, translations_json: dict, allow_network: false, include_notes: true,
    });
    assert.equal(local.translation_mode, 'dictionary');
    const root = readXmindFile(local.file_path).sheets[0].rootTopic;
    assert.equal(root.title, '之前');
    assert.equal(root.children[0].title, 'Branch');
    assert.equal(root.children[0].notes, '备注');
    await call(rpc, 'translate_xmind_titles', { source_filepath: file, translations_json: '{}' });
    const offline = spawnSync(process.execPath, [cli, 'translate', '--source', file, '--output', path('unused.xmind')],
      { encoding: 'utf8' });
    assert.notEqual(offline.status, 0);
    assert.match(offline.stderr, /dictionary/);
    assert.ok(!existsSync(path('unused.xmind')));
    assert.deepEqual(requests(), []);
    assert.deepEqual(readFileSync(file), original);
  }));

  await test('Google Translate mock receives unique titles and only explicitly requested notes', () => run(async rpc => {
    for (const includeNotes of [false, true]) {
      const start = requests().length;
      const result = await call(rpc, 'translate_xmind_titles', {
        source_filepath: file, target_lang: 'de', ...(includeNotes ? { include_notes: true, allow_network: true } : {}),
      });
      assert.equal(result.translation_mode, 'google_translate');
      assert.equal(result.include_notes, includeNotes);
      assert.equal(readXmindFile(result.file_path).sheets[0].rootTopic.title, 'Translated');
      const sent = requests().slice(start).map(({ url, redirect }) => {
        const address = new URL(url);
        assert.equal(address.origin + address.pathname, 'https://translate.googleapis.com/translate_a/single');
        assert.equal(address.searchParams.get('tl'), 'de');
        assert.deepEqual([...address.searchParams.keys()].sort(), ['client', 'dt', 'q', 'sl', 'tl']);
        assert.equal(redirect, 'error');
        return address.searchParams.get('q');
      });
      const expected = ['Before', 'Branch', '第二页'];
      if (includeNotes) expected.push('Only on request');
      assert.deepEqual(sent.sort(), expected.sort());
    }
    assert.deepEqual(readFileSync(file), original);
  }));

  await test('All registered tools have successful tools/call responses', () => {
    assert.deepEqual([...successfulCalls].sort(), [...registered].sort());
    console.log(`    MCP calls passed for ${successfulCalls.size}/${registered.size} tools, with all four annotations verified.`);
  });
}
