/** Regressions shared by the editor, MCP tools and the packaged command line. */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, linkSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyTopicOperations, diffSheets } from '../lib/analyzer.mjs';
import {
  createMap, convertMap, diffMaps, exportMap, listMaps, readMap, searchMaps, translateMap, updateMap,
} from '../lib/commands.mjs';
import { fileVersion } from '../lib/files.mjs';
import { ACTIONS, ACTION_ALIASES, FORMATS, VERSION } from '../lib/interface.mjs';
import { SharedViewerState } from '../lib/state_store.mjs';
import { measureTextBlock, placeLabel } from '../lib/text_layout.mjs';
import { ViewerService, viewerResult } from '../lib/viewer.mjs';
import { buildZipBuffer, extractXmindImages, readXmindFile, readZipEntries, viewerImages } from '../lib/xmind_codec.mjs';

const text = path => readFileSync(path, 'utf8');
const json = JSON.stringify;
const asZip = path => readZipEntries(readFileSync(path));
const rawSheets = path => JSON.parse(asZip(path).get('content.json'));
const flat = topic => [topic, ...(topic.children || []).flatMap(flat)];
const topics = path => readXmindFile(path).sheets.flatMap(s => flat(s.rootTopic));
const update = (file_path, operations_json, extra) => updateMap({ file_path, operations_json, ...extra });
const op = (action, target_id, fields = {}) => ({ action, ...(target_id ? { target_id } : {}), ...fields });
const imageFields = image_path => ({ image_path, width: 117, height: 83, align: 'left' });
const node = (id, title, fields) => ({ id, title, ...fields });
const initial = image => [
  {
    id: 'one', title: 'One', theme: 'business',
    rootTopic: node('r', 'API', { children: [
      node('a', 'Plan', { children: [
        node('x', 'Review', { notes: 'Check\nagain', markers: ['task-start'], ...imageFields(image) }),
        node('y', 'Review', { href: 'xmind:#x', callouts: [{ id: 'c0', title: 'One' }, { id: 'c1', title: 'Two' }] }),
      ] }),
      node('b', 'Build', { code_file: '/tmp/test file.ts', code_line: 22 }),
      node('c', 'Ship', { markers: ['task-done'], labels: ['Release'] }),
    ] }),
    relationships: [{ id: 'edge', end1Id: 'b', end2Id: 'c', title: 'before' }],
  },
  { id: 'two', title: 'Two', rootTopic: node('rr', 'Other', { children: [node('z', 'Plan', imageFields(image))] }) },
];

function actionCases(image) {
  return {
    add_child: op('add_child', 'a', { topic: node('child', 'Child') }),
    add_sibling: op('add_sibling', 'x', { topic: node('sibling', 'Sibling') }),
    rename: op('rename', 'a', { title: 'New title' }),
    set_notes: op('set_notes', 'b', { notes: 'One\nTwo' }),
    set_labels: op('set_labels', 'a', { labels: ['alpha', 'beta'] }),
    set_markers: op('set_markers', 'a', { markers: ['priority-1', 'task-done'] }),
    set_href: op('set_href', 'a', { code_file: '/tmp/test file.ts', code_line: 7 }),
    attach_image: op('attach_image', 'b', imageFields(image)),
    remove_image: op('remove_image', 'x'),
    set_structure: op('set_structure', 'r', { structure_class: 'timeline_vertical' }),
    set_theme: op('set_theme', null, { theme: 'morandi' }),
    add_callout: op('add_callout', 'a', { title: 'Tip', id: 'c3' }),
    remove_callout: op('remove_callout', 'y', { callout_id: 'c1' }),
    clear_callouts: op('clear_callouts', 'y'),
    add_detached: op('add_detached', null, { topic: node('free', 'Free') }),
    move: op('move', 'x', { new_parent_id: 'c', index: 0 }),
    reorder: op('reorder', 'b', { offset: -1 }),
    add_relationship: op('add_relationship', null, { id: 'pair', end1_id: 'x', end2_id: 'y', title: 'Pair' }),
    remove_relationship: op('remove_relationship', null, { relationship_id: 'edge' }),
    add_boundary: op('add_boundary', 'r', { start_index: 1, end_index: 2, title: 'Group' }),
    clear_boundaries: op('clear_boundaries', 'r'),
    add_summary: op('add_summary', 'r', { start_index: 1, end_index: 2, title: 'Summary' }),
    clear_summaries: op('clear_summaries', 'r'),
    search_and_replace: op('search_and_replace', null, { find: 'API', replace: 'SDK', all_sheets: true }),
    batch_update: op('batch_update', null, { filter: { has_image: true }, add_labels: ['image'], all_sheets: true }),
    add_sheet: op('add_sheet', null, { title: 'Plus', root_title: 'New root' }),
    rename_sheet: op('rename_sheet', null, { sheet_index: 1, new_title: 'New sheet' }),
    delete_sheet: op('delete_sheet', null, { sheet_index: 1 }),
    duplicate_sheet: op('duplicate_sheet', null, { sheet_index: 0, new_title: 'Copy' }),
    delete: op('delete', 'a'),
  };
}

// Generated IDs differ between independent writes. Canonicalize references
// alongside their targets so that a broken or cross-sheet link still fails.
function canonical(path) {
  const sheets = readMap({ file_path: path }).sheets;
  const ids = new Map();
  const visit = (n, key) => {
    ids.set(n.id, key);
    n.children.forEach((c, i) => visit(c, key + '.' + i));
  };
  sheets.forEach((s, i) => visit(s.rootTopic, String(i)));
  return JSON.parse(json(sheets, (key, value) => {
    if (['id','topicId'].includes(key)) return undefined;
    if (['end1Id','end2Id'].includes(key)) return ids.get(value) || value;
    if (key === 'href' && value.startsWith('xmind:#')) return ids.get(value.slice(7)) || value;
    return value;
  }));
}

function invoke(cli, ...flags) {
  const p = spawnSync(process.execPath, [cli, ...flags], { encoding: 'utf8', timeout: 30000, maxBuffer: 8 * 1024 ** 2 });
  if (p.error) throw p.error;
  if (p.status !== 0) throw new Error(p.stderr);
  return JSON.parse(p.stdout);
}
async function call(rpc, name, args, failed = false) {
  const { result } = await rpc('tools/call', { name, arguments: args });
  const body = JSON.parse(result.content[0].text);
  assert.equal(!!result.isError, failed, name + ' ' + JSON.stringify(body).slice(0, 350));
  return result.structuredContent || body.data || body;
}

export async function runUpgradeChecks({ test, withMcp, cli, skillDir, root, tmp, png }) {
  const dir = join(tmp, 'release');
  mkdirSync(dir);
  const path = name => join(dir, name);
  const image = path('file with spaces.png');
  writeFileSync(image, png);
  const base = path('base.xmind');
  const make = (name, sheets = initial(image)) =>
    createMap({ sheets_json: sheets, output_path: path(name + '.xmind') }, dir).file_path;
  make('base');
  const commands = actionCases(image);

  await test('Both editions ship matching bilingual privacy and security guidance', () => {
    const manifest = JSON.parse(text(join(root, 'plugin.json')));
    const skill = text(join(skillDir, 'SKILL.md'));
    assert.equal(manifest.homepage, 'https://josephbh0622.github.io/antigravity-xmind/');
    assert.ok(skill.includes(`author: "${manifest.author.name}"`));
    for (const file of ['PRIVACY.md', 'SECURITY.md']) {
      const doc = text(join(root, file));
      assert.equal(text(join(skillDir, file)), doc);
      assert.ok(skill.includes(file));
      assert.ok(doc.includes('## English') && doc.includes('## 简体中文'));
      assert.ok(doc.includes('/antigravity-xmind/security/advisories/new'));
      for (const readme of ['README.md', 'README.zh-CN.md']) {
        const content = text(join(root, readme));
        assert.ok(content.includes('./' + file));
        assert.ok(content.includes(manifest.homepage));
      }
    }
    const policy = text(join(skillDir, 'PRIVACY.md'));
    for (const term of ['viewer_state.json', 'translate.googleapis.com', 'translations_json', 'allow_network: false',
      'include_notes: true', 'return_multimodal_images: false', '--translations-file']) assert.ok(policy.includes(term), term);
  });

  await test('All six Pages documents work under the repository subpath and reference local assets', () => {
    const { homepage, author } = JSON.parse(text(join(root, 'plugin.json')));
    const docs = join(root, 'docs');
    const sitemap = text(join(docs, 'sitemap.xml'));
    assert.equal((sitemap.match(/<loc>/g) || []).length, 6);
    assert.ok(existsSync(join(docs, '.nojekyll')));
    for (const lang of ['', 'zh/']) {
      for (const route of ['', 'privacy/', 'security/']) {
        const path = lang + route;
        const url = homepage + path;
        const html = text(join(docs, path, 'index.html'));
        assert.ok(sitemap.includes(`<loc>${url}</loc>`));
        assert.ok(html.includes(`rel="canonical" href="${url}"`));
        assert.ok(html.includes(`lang="${lang ? 'zh-CN' : 'en'}"`));
        assert.ok(html.includes(author.url) && html.includes(author.name));
        const locale = html.match(/class="locale"[^>]*href="([^"]+)"/);
        assert.equal(new URL(locale[1], url).href, homepage + (lang ? '' : 'zh/') + route);
        for (const [, attr, link] of html.matchAll(/\b(href|src)="([^"]+)"/g)) {
          const target = new URL(link, url);
          assert.equal(target.protocol, 'https:', link);
          if (attr === 'src') assert.ok(target.href.startsWith(homepage), link);
          if (target.origin !== new URL(homepage).origin) continue;
          assert.ok(target.href.startsWith(homepage), link);
          const rel = target.pathname.slice(new URL(homepage).pathname.length);
          const file = join(docs, rel, rel && !rel.endsWith('/') ? '' : 'index.html');
          assert.ok(existsSync(file), file);
          if (target.hash) assert.ok(text(file).includes(`id="${target.hash.slice(1)}"`), link);
        }
        if (route) assert.ok(html.includes('/security/advisories/new'));
        else {
          assert.ok(html.includes('www.agensi.io/skills/xmind-mind-map-toolkit'));
          assert.ok(html.includes('/releases/tag/v' + VERSION));
          assert.ok(html.includes('allow_network: false'));
        }
      }
    }
  });

  await test('Both site downloads are complete three-sheet workbooks for the plugin and offline CLI', () => {
    for (const lang of ['en', 'zh']) {
      const file = join(root, 'docs', 'media', 'atlas-' + lang + '.xmind');
      const { sheets } = readXmindFile(file);
      assert.equal(sheets.length, 3);
      assert.equal(sheets[0].rootTopic.title, lang === 'en' ? 'Atlas 1.0' : '星图 1.0');
      assert.ok(sheets.every(sheet => sheet.rootTopic.children.length > 1));
      const cliSheets = invoke(cli, 'read', '--file', file).sheets;
      assert.deepEqual(cliSheets.map(s => s.rootTopic.title), sheets.map(s => s.rootTopic.title));
    }
  });

  await test('G01–03. ZIP contents, MCP registration, generated UI and CLI reference agree', async () => {
    const help = invoke(cli, '--help');
    assert.equal(help.version, VERSION);
    assert.deepEqual(help.actions, ACTIONS);
    assert.deepEqual(help.aliases, ACTION_ALIASES);
    assert.deepEqual(Object.keys(commands).sort(), [...ACTIONS].sort());
    const skill = text(join(skillDir, 'SKILL.md'));
    for (const name of [...ACTIONS, ...Object.keys(ACTION_ALIASES)]) assert.ok(skill.includes('`' + name + '`'), name);
    for (const [cmd, flags] of Object.entries(help.commands)) assert.ok(skill.includes(cmd + ' ' + flags), cmd);
    for (const mod of ['commands','interface','files','analyzer','converters','state_store','workbook','xmind_codec']) {
      assert.equal(text(join(skillDir, 'scripts', mod + '.mjs')), text(join(root, 'lib', mod + '.mjs')));
    }
    assert.equal(skill, text(join(root, 'skill', 'SKILL.md')));
    assert.equal(text(cli), text(join(root, 'skill', 'scripts', 'xmind_cli.mjs')));
    const reference = text(join(root, 'skills', 'xmind', 'SKILL.md'));
    for (const doc of [skill, reference]) {
      assert.ok(doc.includes('v' + VERSION));
      for (const format of Object.keys(FORMATS)) assert.ok(doc.includes('| `' + format + '` |'), format);
      for (const action of [...ACTIONS, ...Object.keys(ACTION_ALIASES)]) assert.ok(doc.includes('`' + action + '`'), action);
    }
    const viewer = text(join(root, 'ui', 'viewer.html'));
    const side = text(join(root, 'sidecars', 'xmind_viewer', 'ui.html'));
    assert.ok(viewer.includes('name:"Xmind Viewer",version:"' + VERSION + '"'));
    assert.equal(viewer.replace(/<script>[\s\S]*?<\/script>/, '<script src="/preload.js"></script>'), side);
    await withMcp(async rpc => {
      const { tools } = (await rpc('tools/list')).result;
      const publicTools = tools.filter(t => !t.name.startsWith('app_'));
      assert.equal(publicTools.length, 12);
      for (const { name, inputSchema } of publicTools) {
        const row = reference.split('\n').find(line => line.startsWith('| `' + name + '` |'));
        assert.ok(row, name);
        const keys = [...row.matchAll(/`(\w+)`/g)].slice(1).map(m => m[1]);
        assert.deepEqual(keys.sort(), Object.keys(inputSchema.properties).sort(), name);
      }
      for (const path of ['README.md', 'README.zh-CN.md', 'plugin.json']) {
        assert.match(text(join(root, path)), new RegExp('\\b' + publicTools.length + ' (?:项公开 |public )?MCP'), path);
      }
      for (const tone of ['dark', 'light']) {
        for (const key of ['preview','hero-zh','hero-en']) {
          const svg = text(join(root, 'assets', key + '-' + tone + '.svg'));
          assert.ok(svg.includes('v' + VERSION), key);
          assert.ok(svg.includes(publicTools.length + ' ') && svg.includes('MCP'), key);
        }
      }
      assert.equal(tools.filter(t => t.name.startsWith('app_')).length, 5);
      const loaded = await call(rpc, 'app_load_xmind', { file_path: base, active_sheet: 1 });
      assert.equal(loaded.version, VERSION);
      assert.equal(loaded.active_sheet, 1);
      const poll = await call(rpc, 'app_get_initial_state', { poll: true, rev: loaded.revision, file: base, version: loaded.file_version });
      assert.equal(poll.unchanged, true);
    });
  });

  await test('G03. Every documented update action and alias through MCP and the extracted CLI', () =>
    withMcp(async rpc => {
      for (const [alias, name] of [...ACTIONS.map(name => [name, name]), ...Object.entries(ACTION_ALIASES)]) {
        let input = base;
        if (name === 'clear_boundaries' || name === 'clear_summaries') {
          input = path(name + '_input.xmind');
          update(base, [name === 'clear_boundaries' ? commands.add_boundary : commands.add_summary], { output_path: input });
        }
        const ops = json([{ ...commands[name], action: alias }]);
        const out = path(alias + '_plugin.xmind'), copy = path(alias + '_skill.xmind');
        const before = fileVersion(input);
        await call(rpc, 'update_mind_map', { file_path: input, output_path: out, operations_json: ops });
        invoke(cli, 'update', '--file', input, '--ops-json', ops, '--output', copy);
        assert.equal(fileVersion(input), before, alias);
        assert.deepEqual(canonical(copy), canonical(out), alias);
        assert.notDeepEqual(canonical(input), canonical(out), 'No effect: ' + alias);
        if (alias.startsWith('clear_')) {
          const item = rawSheets(copy)[0].rootTopic;
          if (alias === 'clear_callouts') assert.ok(!item.children.attached[0].children.attached[1].children?.callout);
          if (alias === 'clear_boundaries') assert.ok(!item.boundaries);
          if (alias === 'clear_summaries') assert.ok(!item.summaries && !item.children.summary);
        }
      }
      console.log(`    MCP and skill each executed ${ACTIONS.length} actions and ${Object.keys(ACTION_ALIASES).length} aliases.`);
    }));


  await test('D01, D05, E06, E09, I01. Stale writes, sibling copies and confirmed replacements', () => {
    const target = make('concurrent');
    const store = new SharedViewerState({ dataDir: path('ui-state'), defaultOutputDir: dir });
    const a = new ViewerService(store), b = new ViewerService(store);
    const collect = store.collectFiles.bind(store);
    let scans = 0;
    store.collectFiles = paths => { scans++; return collect(paths); };
    const first = a.load({ file: target, activeSheet: 1 });
    assert.equal(scans, 1, 'opening a file should scan the workspace once');
    assert.equal(first.recent_files[0].path, target);
    assert.ok(first.discovered_files.some(f => f.path === target));
    store.collectFiles = collect;
    const other = b.load({ file: target, activeSheet: 1 });
    const payload = doc => ({ file_path: target, sheets: doc.sheets, expected_version: doc.file_version, active_sheet: 1 });
    first.sheets[1].rootTopic.title = 'First';
    const saved = a.save(payload(first));
    assert.equal(readXmindFile(target).activeSheetIndex, 1);
    assert.equal(b.poll({ file: target, version: other.file_version }).file_changed_on_disk, true);
    other.sheets[1].rootTopic.title = 'Later';
    assert.equal(viewerResult(() => b.save(payload(other))).code, 'VERSION_CONFLICT');
    assert.equal(fileVersion(target), saved.file_version);
    const copy = b.save({ ...payload(other), save_copy: true });
    assert.notEqual(copy.file_path, target);
    assert.equal(readMap({ file_path: copy.file_path }).sheets[1].rootTopic.title, 'Later');
    assert.equal(readMap({ file_path: target }).sheets[1].rootTopic.title, 'First');
    assert.ok(extractXmindImages(copy.file_path).images.length >= 1);
    const fresh = { file_path: target, create_new: true, sheets: [{ id: 'new', title: 'New', rootTopic: node('r', 'Blank') }] };
    const blocked = viewerResult(() => b.save(fresh));
    assert.equal(blocked.code, 'OUTPUT_EXISTS');
    assert.equal(fileVersion(target), saved.file_version);
    assert.throws(() => b.save({ ...fresh, overwrite: true }));
    update(target, [commands.rename]);
    assert.throws(() => b.save({ ...fresh, overwrite: true, expected_version: blocked.existing_version }));
    b.save({ ...fresh, overwrite: true, expected_version: fileVersion(target) });
    assert.equal(extractXmindImages(target, { includeUnreferenced: true }).total_images, 0);
    assert.equal(topics(target)[0].title, 'Blank');
  });

  await test('D02, D09, S04, X06. No accidental overwrite via export, Diff or translation', async () => {
    const source = make('case'), other = make('comparison');
    const versions = [source, other].map(fileVersion);
    const alias = path('case-copy.xlsx');
    linkSync(source, alias);
    for (const target of [source, alias]) {
      assert.throws(() => exportMap({ file_path: source, format: 'xlsx', output_filepath: target, overwrite: true }));
    }
    for (const target of [source, other]) {
      assert.throws(() => diffMaps({ base_file_path: source, target_file_path: other, output_diff_path: target, overwrite: true }));
      await assert.rejects(translateMap({ source_filepath: source, output_filepath: target, translations_json: {} }));
      assert.throws(() => invoke(cli, 'translate', '--source', source, '--output', target, '--translations-json', '{}'));
    }
    assert.deepEqual([source, other].map(fileVersion), versions);
    const original = path('case.xlsx');
    writeFileSync(original, 'input workbook');
    const a = exportMap({ file_path: source, format: 'xlsx' });
    const b = invoke(cli, 'export', '--file', source, '--format', 'xlsx');
    assert.notEqual(a.output_filepath, b.output_filepath);
    assert.ok(asZip(b.output_filepath).has('xl/workbook.xml'));
    assert.equal(text(original), 'input workbook');
    for (const format of ['wrong', 'constructor', 'toString']) {
      assert.throws(() => exportMap({ file_path: source, format, output_filepath: path('never.md') }));
    }
    assert.equal(existsSync(path('never.md')), false);
    const translated = await translateMap({ source_filepath: source, translations_json: { Plan: '计划' } });
    const again = invoke(cli, 'translate', '--source', source, '--translations-json', '{}');
    assert.notEqual(again.file_path, translated.file_path);
    assert.equal(topics(translated.file_path)[1].title, '计划');
    const explicit = invoke(cli, 'translate', '--source', source, '--output', other,
      '--translations-json', json({ Plan: '允许' }), '--overwrite');
    assert.equal(topics(explicit.file_path)[1].title, '允许');
  });

  await test('D06–08, M05–06. Refuse ambiguous targets and invalid batches before writing any changes', () => {
    const before = fileVersion(base);
    const search = target_path => op('delete', null, { target_path });
    assert.throws(() => update(base, [search('Review')]), e => e.candidates?.length === 2);
    assert.throws(() => update(base, [search('Rev')]));
    const unsafe = [
      op('add_child', 'a', { topic: node('x', 'Old ID') }),
      op('set_theme', null, { theme: 'unknown' }),
      op('set_structure', 'r', { structure_class: 'unknown' }),
      op('add_summary', 'r', { range: '(0,3)' }),
      op('add_boundary', 'r', { range: '(2,1)' }),
      op('set_href', 'c', { href: 'xmind:#unknown' }),
      op('batch_update', null, { query: 'Ship', filter: { all: true }, set_markers: [] }),
      op('batch_update', null, { filter: { scope_id: null }, set_labels: ['x'] }),
      op('batch_update', null, { filter: { scope_path: [] }, set_labels: ['x'] }),
      op('batch_update', null, { filter: { has_image: true }, set_labels: {} }),
      op('search_and_replace', null, { find: 'e', replace: 'X', scope_id: '' }),
      op('search_and_replace', null, { find: 'e', replace: 'X', filter: { query: 'Ship' } }),
      op('search_and_replace', null, { find: 'e', replace: 'X', scope_path: 99 }),
      op('search_and_replace', null, { find: 'e', replace: 'X', fields: [] }),
      ...[{}, { todo_only: false }, { query: ' ' }, { has_image: 'false' }, { missing: true },
        { min_depth: 2, max_depth: 0 }, { has_imaeg: true }, { all: true, query: 'Plan' },
      ].map(filter => op('batch_update', null, { filter, add_labels: ['wrong'] })),
    ];
    for (const action of unsafe) {
      for (const dry_run of [true, false]) {
        assert.throws(() => update(base, [commands.set_notes, action], { dry_run }), json(action));
      }
    }
    for (const value of [-1, 2, 1.2, '', null, '2a', false]) {
      assert.throws(() => update(base, [op('delete_sheet')], { sheet_index: value }));
      assert.throws(() => update(base, [op('delete_sheet', null, { sheet_index: value })]));
    }
    const a = readXmindFile(base).sheets;
    const initialState = json(a);
    assert.throws(() => applyTopicOperations(a, [commands.rename, search('Review')]));
    assert.equal(json(a), initialState);
    const renamed = update(base, [op('rename', null, { sheet_index: 1, target_path: 'Plan', title: 'Later' })],
      { output_path: path('second.xmind') });
    const titles = topics(renamed.file_path).map(t => t.title);
    assert.ok(titles.includes('Plan') && titles.includes('Later'));
    const batch = update(base, [op('batch_update', null, { filter: { query: 'no match' }, add_labels: ['x'] })], { dry_run: true });
    assert.equal(batch.applied_operations[0].matched_count, 0);
    const withoutOne = update(base, [op('delete', 'y')], { output_path: path('without-one.xmind') });
    assert.equal(topics(withoutOne.file_path).filter(t => t.title === 'Review').length, 1);
    assert.equal(fileVersion(base), before);
  });

  await test('M01–02. Internal links on duplication and identity-based group membership', () => {
    const input = initial(image);
    input[0].rootTopic.children[2].href = 'xmind:#z';
    const source = make('grouped', input);
    update(source, [commands.add_boundary, commands.add_summary]);
    const version = fileVersion(source);
    assert.throws(() => update(source, [op('reorder', 'a', { index: 1 })]), /split/);
    assert.equal(fileVersion(source), version);
    update(source, [op('add_child', 'r', { index: 0, topic: node('inserted', 'New') })]);
    for (const field of ['boundaries', 'summaries']) assert.equal(rawSheets(source)[0].rootTopic[field][0].range, '(2,3)');
    update(source, [op('delete', 'inserted'), commands.duplicate_sheet, op('delete_sheet', null, { sheet_index: 0 })]);
    const duplicate = readXmindFile(source).sheets[1];
    const [a, b, c] = duplicate.rootTopic.children;
    assert.notEqual(a.id, 'a');
    assert.equal(a.children[1].href, 'xmind:#' + a.children[0].id);
    assert.equal(c.href, 'xmind:#z');
    assert.equal(duplicate.relationships[0].end1Id, b.id);
    update(source, [op('delete', b.id, { sheet_index: 1 })]);
    for (const field of ['boundaries', 'summaries']) {
      assert.equal(rawSheets(source)[1].rootTopic[field][0].range, '(1,1)');
    }
  });


  await test('M03–04. Preserve rich subtrees on UI saves and report individual sheet and image changes', () => {
    const source = make('extended');
    update(source, [commands.add_boundary, commands.add_summary]);
    const entries = Object.fromEntries(asZip(source));
    const raw = JSON.parse(entries['content.json']);
    const r = raw[0].rootTopic;
    // Vana 10.3 emits child topics without a redundant class field.
    delete r.children.attached[0].class;
    r.children.attached[0].extensions = [{ provider: 'editor', content: { version: '1' } }];
    r.boundaries[0].style = { type: 'boundary', properties: { color: '#234567' } };
    r.children.summary[0].children = { attached: [node('inside-summary', 'Nested summary topic')] };
    r.children.summary[0].extensions = [{ provider: 'test', content: { nested: 1 } }];
    const tip = r.children.attached[0].children.attached[1].children.callout[0];
    tip.href = 'https://example.org/help';
    tip.children = { attached: [node('inside-callout', 'Nested callout topic')] };
    const before = structuredClone(raw);
    entries['content.json'] = json(raw);
    writeFileSync(source, buildZipBuffer(entries));
    const service = new ViewerService(new SharedViewerState({ dataDir: path('metadata-ui'), defaultOutputDir: dir }));
    const doc = service.load({ file: source });
    doc.sheets[0].rootTopic.children[2].title = 'Updated';
    service.save({ file_path: source, expected_version: doc.file_version, sheets_json: json(doc.sheets) });
    const after = rawSheets(source)[0].rootTopic;
    assert.deepEqual(after.children.attached[0], before[0].rootTopic.children.attached[0]);
    assert.deepEqual(after.boundaries, before[0].rootTopic.boundaries);
    assert.deepEqual(after.children.summary, before[0].rootTopic.children.summary);
    assert.deepEqual(after.children.attached[0].children.attached[1].children.callout[0], tip);
    const baseline = readXmindFile(base).sheets;
    for (const change of [
      s => { s[0].title = 'Renamed'; },
      s => { s[0].theme = 'business-updated'; },
      s => s.reverse(),
      s => { s[0].rootTopic.children[0].collapsed = true; },
      s => { s[0].rootTopic.style = { type: 'topic', properties: { shape: 'circle' } }; },
    ]) {
      const a = structuredClone(baseline), b = structuredClone(baseline);
      change(b);
      assert.equal(diffSheets(a, b).identical, false);
    }
    const copy = Object.fromEntries(asZip(base));
    const key = Object.keys(copy).find(k => k.startsWith('resources/'));
    copy[key] = Buffer.concat([copy[key], Buffer.from('changed')]);
    writeFileSync(path('new-bytes.xmind'), buildZipBuffer(copy));
    const diff = diffMaps({ base_file_path: base, target_file_path: path('new-bytes.xmind') });
    assert.equal(diff.identical, false);
    assert.match(json(diff), /image_content/);
  });

  await test('I01–03. Image dimensions, preview budgets and last-reference cleanup', () => {
    const p = make('photos');
    const size = obj => [obj.width, obj.height, obj.align];
    const imageAt = id => topics(p).find(t => t.id === id).image;
    update(p, [op('add_child', 'b', { title: 'New', ...imageFields(image) }), commands.attach_image]);
    for (const img of [imageAt('x'), imageAt('b'), topics(p).find(n => n.title === 'New').image]) {
      assert.deepEqual(size(img), [117, 83, 'left']);
    }
    assert.equal(Object.values(viewerImages(p, undefined, 1).image_issues)[0], 'too_large');
    const budget = extractXmindImages(p, { includeBase64: true, maxTotalBytes: 1 });
    assert.ok(budget.images.every(i => i.inline_status === 'total_limit'));
    const saved = Object.fromEntries(asZip(p));
    saved['resources/keep.bin'] = Buffer.from('other attachment');
    writeFileSync(p, buildZipBuffer(saved));
    update(p, [commands.remove_image]);
    assert.ok(extractXmindImages(p).images.length >= 1);
    const remove = readXmindFile(p).sheets.flatMap((s, sheet_index) => flat(s.rootTopic)
      .filter(t => t.image).map(t => op('remove_image', t.id, { sheet_index })));
    update(p, remove);
    assert.equal(extractXmindImages(p, { includeUnreferenced: true }).total_images, 0);
    assert.equal(asZip(p).get('resources/keep.bin').toString(), 'other attachment');
    const big = path('preview.png');
    writeFileSync(big, Buffer.concat([png, Buffer.alloc(6 * 1024 * 1024)]));
    const map = make('preview', [{ id: 's', title: 'Preview', rootTopic: node('t', 'Photo', imageFields(big)) }]);
    assert.equal(Object.keys(viewerImages(map).image_data).length, 1);
    assert.equal(Object.keys(viewerImages(map).image_issues).length, 0);
  });

  await test('S01–03. Search failures, result counts, paging and matching CLI/MCP filters', () =>
    withMcp(async rpc => {
      const dir = path('search');
      mkdirSync(dir);
      for (let i = 0; i < 103; i++) copyFileSync(base, join(dir, String(i).padStart(3, '0') + '.xmind'));
      const last = listMaps({ directory: dir, offset: 100, limit: 3 });
      assert.equal(last.total_files, 103);
      assert.equal(last.count, 3);
      assert.equal(last.truncated, false);
      const result = searchMaps({ directory: dir, query: 'Ship', offset: 100, limit: 3 });
      assert.equal(result.total_matched, 103);
      assert.equal(result.returned_count, 3);
      assert.equal(result.truncated, false);
      writeFileSync(join(dir, 'broken.xmind'), 'corrupt');
      const mixed = searchMaps({ directory: dir, query: 'no match' });
      assert.equal(mixed.total_matched, 0);
      assert.equal(mixed.errors.length, 1);
      assert.equal(mixed.files_skipped, 1);
      assert.throws(() => searchMaps({ file_path: join(dir, 'broken.xmind') }));
      assert.throws(() => searchMaps({ file_path: base, use_regex: true, query: '(' }));
      assert.throws(() => invoke(cli, 'search', '--file', base, '--wrong-filter'));
      assert.throws(() => invoke(cli, 'search', '--file', base, '--has-image', 'maybe'));
      const pairs = [
        [{ has_image: true }, ['--has-image'], ['x','z']],
        [{ has_code_link: true }, ['--has-code-link'], ['b']],
        [{ max_depth: 0 }, ['--max-depth','0'], ['r','rr']],
        [{ min_depth: 2 }, ['--min-depth','2'], ['x','y']],
        [{ query: 'plan', case_sensitive: true }, ['--query','plan','--case-sensitive'], []],
        [{ query: 'Plan', sheet_index: 1 }, ['--query','Plan','--sheet-index','1'], ['z']],
        [{ markers: ['task-*'] }, ['--marker','task-*'], ['x','c']],
        [{ labels: ['release'] }, ['--labels','release'], ['c']],
        [{ todo_only: true }, ['--todo-only'], ['x']],
        [{ query: 'again', search_in: ['notes'] }, ['--query','again','--search-in','notes'], ['x']],
      ];
      for (const [args, flags, expected] of pairs) {
        const a = await call(rpc, 'search_mind_map', { file_path: base, ...args });
        const b = invoke(cli, 'search', '--file', base, ...flags);
        for (const res of [a,b]) assert.deepEqual(res.matches.map(m => m.topic_id), expected);
      }
      const withoutNotes = invoke(cli, 'read', '--file', base, '--include-notes', 'false');
      assert.equal(flat(withoutNotes.sheets[0].rootTopic).some(n => n.notes), false);
    }));


  await test('X01–02, X05–07. Signatures, previews, data retained in 5 round trips and Canvas height', () => {
    const data = initial(image);
    const parent = data[0].rootTopic.children[0];
    parent.markers = ['priority-1', 'task-half'];
    parent.labels = ['group', 'QA'];
    parent.notes = 'Parent\nnotes';
    parent.href = 'https://example.com/plan';
    parent.children[1].notes = 'Second';
    const src = make('formats', data);
    const before = fileVersion(src);
    for (const [format, [ext]] of Object.entries(FORMATS)) {
      const output = path('output-' + format + ext);
      const args = { file_path: src, format, output_filepath: output };
      const preview = exportMap({ ...args, dry_run: true });
      assert.ok(preview.warnings.length >= 2);
      assert.ok(!existsSync(output));
      const result = exportMap(args);
      assert.equal(result.output_filepath, output);
      assert.ok(result.file_size > 0);
      if (ext === '.xlsx') assert.ok(asZip(output).has('xl/worksheets/sheet1.xml'));
      else if (ext === '.opml') assert.match(text(output), /<opml\b/);
      else if (ext === '.mm') assert.match(text(output), /<map\b/);
      else if (ext === '.xml') assert.match(text(output), /<testsuite\b/);
      else if (ext === '.mmd') assert.match(text(output), /mindmap/);
      else if (ext === '.json') assert.ok(JSON.parse(text(output))[0].theme);
      else if (ext === '.canvas') assert.equal(JSON.parse(text(output)).xmindSheets.length, 2);
      if (!['markdown','mm','opml','xlsx','canvas'].includes(format)) continue;
      const map = convertMap({ source_filepath: output, output_filepath: output + '.xmind' });
      const sheets = readMap({ file_path: map.file_path }).sheets;
      assert.deepEqual(sheets.map(s => s.title), ['One','Two'], format);
      const rebuilt = sheets[0].rootTopic.children[0];
      assert.deepEqual(rebuilt.children.map(n => n.title), ['Review','Review'], format);
      assert.deepEqual(rebuilt.children.map(n => n.notes), ['Check\nagain','Second'], format);
      for (const field of ['title','markers','labels','notes','href']) assert.deepEqual(rebuilt[field], parent[field], format + ': ' + field);
      if (['mm','canvas'].includes(format)) assert.equal(sheets[0].relationships.length, 1);
    }
    assert.equal(fileVersion(src), before);
    const long = make('long', [{ id: 's', title: 'Long', rootTopic: node('r', 'Root', { children: [
      node('tiny', 'Tiny'), node('chinese', '具体要求'.repeat(100)),
      node('english', 'WORD '.repeat(130)), node('notes', 'Notes', { notes: 'Step\n'.repeat(30) }),
      node('uppercase', 'DOCUMENT '.repeat(60)), node('upper-mix', 'DECISIONS PLANNING '.repeat(20)),
    ] }) }]);
    const { nodes } = JSON.parse(exportMap({ file_path: long, format: 'canvas' }).content);
    const cards = nodes.filter(c => c.id !== 'r').sort((a,b) => a.y - b.y);
    assert.equal(cards.length, 6);
    // Measurements from the default 16 px Obsidian renderer at 300 px card width.
    assert.ok(cards.find(card => card.id === 'uppercase').height >= 1717);
    assert.ok(cards.find(card => card.id === 'upper-mix').height >= 1156);
    for (let i = 1; i < cards.length; i++) {
      assert.ok(cards[i].height > cards[0].height * 3);
      assert.ok(cards[i].y >= cards[i - 1].y + cards[i - 1].height);
    }
  });

  await test('X03. Four two-step input styles produce the same steps and results in QA exports', () => {
    const items = ['打开详情','点击提交'], expected = ['显示详情','收到通知'];
    let seq = 0;
    const makeNode = (title, children = []) => node('t' + seq++, title, { children });
    const records = ['；','\n',':',''].map((sep,i) => {
      function group(label, lines) {
        if (i < 2) return makeNode(label + '：' + lines.map((s,k) => (k + 1) + '. ' + s).join(sep));
        return makeNode(label + sep, lines.map(t => makeNode(t)));
      }
      return makeNode('Case ' + i, [makeNode('前置条件：已支付'), group('操作步骤', items), group('预期结果', expected)]);
    });
    const src = make('qa', [{ id: 's', title: 'Cases', rootTopic: makeNode('产品', [makeNode('退款', records)]) }]);
    const run = format => exportMap({ file_path: src, format, lang: 'zh' });
    const xml = run('testlink_xml').content;
    const cases = [...xml.matchAll(/<testcase\b[\s\S]*?<\/testcase>/g)];
    assert.equal(cases.length, 4);
    for (const [tc] of cases) {
      const steps = [...tc.matchAll(/<step>[\s\S]*?<\/step>/g)];
      assert.equal(steps.length, 2);
      for (const [i, [step]] of steps.entries()) {
        assert.match(step, new RegExp('<actions>.*' + items[i]));
        assert.match(step, new RegExp('<expectedresults>.*' + expected[i]));
      }
    }
    for (const format of ['testcase_xlsx','metersphere_xlsx','tapd_xlsx','zentao_csv']) {
      const out = run(format);
      const payload = out.content || asZip(out.output_filepath).get('xl/worksheets/sheet1.xml').toString();
      for (const phrase of [...items, ...expected]) assert.equal(payload.split(phrase).length - 1, 4, format + ' ' + phrase);
    }
  });

  await test('X04. Import checklist state, HTML body text and outline links', () => {
    const parse = (ext, body) => {
      const src = path('incoming.' + ext);
      writeFileSync(src, body);
      return convertMap({ source_filepath: src, output_filepath: src + '.xmind' }).file_path;
    };
    const md = parse('md', '# Tasks\n- [ ] Waiting\n- [x] Finished\n');
    assert.deepEqual(searchMaps({ file_path: md, todo_only: true }).matches.map(n => n.title), ['Waiting']);
    assert.deepEqual(topics(md).slice(1).map(n => n.markers), [['task-start'],['task-done']]);
    const html = parse('html', '<h1>Title</h1><p>Expected</p><ul><li><a href="https://example.org">Feedback</a></li></ul>');
    assert.ok(topics(html).some(t => t.title === 'Expected'));
    assert.ok(topics(html).some(t => t.href === 'https://example.org'));
    const opml = parse('opml', '<opml><body><outline text="Title"><outline text="Child" _url="https://example.org"/></outline></body></opml>');
    assert.ok(topics(opml).some(t => t.href === 'https://example.org'));
  });

  await test('Viewer sizing uses CSS-size advances even when the optical font changes at larger sizes', () => {
    const ctx = { measureText(text) {
      const px = parseFloat(this.font.split(' ')[1]);
      const width = text.length * (px === 14 ? 10 : 8 * px / 14);
      return { width, actualBoundingBoxRight: width, actualBoundingBoxLeft: 0,
        actualBoundingBoxAscent: px * .8, actualBoundingBoxDescent: px * .2 };
    } };
    const block = measureTextBlock(ctx, 'abcdefghij', 14, 600, 85);
    assert.deepEqual(block.lines, ['abcdefgh', 'ij']);
    assert.equal(block.width, 80);
    assert.equal(block.rows[0].advance, 80);
    assert.equal(block.rows[0].dx, -40);
  });

  await test('V01–05, V07. Grapheme wrapping, measured ink centers and collision-free labels', () => {
    // Use a font with deliberately asymmetric ink instead of assuming a baseline.
    const ctx = { measureText(str) {
      const ratio = parseInt(this.font.split(' ')[1], 10) / 14;
      const width = [...str].length * 9 * ratio;
      return { width, actualBoundingBoxLeft: ratio, actualBoundingBoxRight: width - 2 * ratio,
        actualBoundingBoxAscent: 11 * ratio, actualBoundingBoxDescent: 3 * ratio };
    } };
    const block = str => measureTextBlock(ctx, str, 14, 600, 85);
    const b = block('中').rows[0];
    assert.equal((b.dx - 1 + b.dx + 7) / 2, 0);
    assert.equal((b.y - 11 + b.y + 3) / 2, 0);
    assert.ok(block('WITH MULTIPLE SPACES').lines.includes('MULTIPLE '));
    const almost = 'Y'.repeat(10);
    const wide = measureTextBlock(ctx, almost, 14, 600, 85, 14);
    assert.deepEqual(wide.lines, [almost]);
    assert.ok(wide.width > 85);
    assert.equal(block(almost).lines.length, 2, 'Labels keep the original wrap limit');
    assert.equal(measureTextBlock(ctx, almost + 'YY', 14, 600, 85, 14).lines.length, 2);
    assert.deepEqual(block('a\n\nb').lines, ['a','','b']);
    for (const glyph of ['🇵🇹','👩🏽‍💻','👨‍👩‍👧‍👦','e\u0301','2026']) {
      const str = '一二三四五六七八' + glyph + '下一行';
      const wrapped = block(str);
      assert.equal(wrapped.lines.join(''), str);
      assert.ok(wrapped.lines.some(l => l.includes(glyph)));
    }
    for (const unit of ['2026-12-22', 'YYYY-MM-DD', 'Ctrl+S', 'Q4/2026']) {
      const str = '一二三四五六七八 ' + unit;
      const lines = measureTextBlock(ctx, str, 14, 600, 116).lines;
      assert.equal(lines.join(''), str);
      assert.ok(lines.includes(unit), unit);
    }
    assert.ok(!block('一二三四五六七八九。').lines.some(line => line.startsWith('。')));
    const used = [{ x: -40, y: -30, w: 80, h: 60 }];
    for (let i = 0; i < 20; i++) {
      const a = placeLabel(0, 0, 80, 25, used);
      for (const r of used.slice(0,-1)) assert.ok(a.x >= r.x + r.w || a.y >= r.y + r.h || a.x + a.w <= r.x || a.y + a.h <= r.y);
    }
  });


  await test('M05. Depth limit is inclusive, truncation is explicit and excessive edits are atomic', () => {
    const chain = count => {
      let topic = node('end', 'Bottom', { notes: 'Still here' });
      for (let level = count - 1; level > 0; level--) topic = node('n' + level, 'Level ' + level, { children: [topic] });
      return [{id:'chain',title:'Chain',rootTopic:topic}];
    };
    for (const length of [100, 101]) {
      const p = make('depth' + length, chain(length));
      assert.equal(topics(p).length, length);
      assert.equal(topics(p).at(-1).notes, 'Still here');
      const short = readMap({ file_path:p, max_depth:0 }).structure;
      assert.equal(short.truncated_children_count, 1);
      if (length === 101) {
        const before = fileVersion(p);
        const ops = [op('add_child', 'end', { title: 'Too far' })];
        assert.throws(() => update(p, ops), /depth/i);
        assert.throws(() => invoke(cli,'update','--file',p,'--ops-json',json(ops)), /depth/i);
        assert.equal(fileVersion(p), before);
      }
    }
    for (const length of [102, 110]) {
      assert.throws(() => make('depth' + length, chain(length)), /depth/i);
      assert.ok(!existsSync(path('depth' + length + '.xmind')));
    }
    const wide = make('wide', [{id:'sheet',title:'Wide',rootTopic:node('root','Wide',{
      children: Array.from({length:2040},(_,i)=>node('id' + i,'Item ' + i)),
    })}]);
    assert.equal(topics(wide).length,2041);
    assert.equal(searchMaps({file_path:wide,query:'Item 2039'}).matches[0].topic_id,'id2039');
  });

  await test('D01, D05. Competing CLI writes publish exactly one consistent version', async () => {
    const run = (args) => new Promise((resolve,reject) => {
      const proc = spawn(process.execPath, [cli,...args], {timeout:30000});
      let stderr = '';
      proc.stdout.resume();
      proc.stderr.setEncoding('utf8');
      proc.stderr.on('data', text => { stderr += text; });
      proc.once('error',reject);
      proc.once('close',code=>resolve({code,stderr}));
    });
    const race = async (args) => {
      const results = await Promise.all(['Left','Right'].map(name=>run(args(name))));
      const failed = results.filter(r => r.code !== 0);
      assert.equal(failed.length,1, json(results));
      assert.match(failed[0].stderr, /OUTPUT_EXISTS|VERSION_CONFLICT|save is in progress/);
    };
    const p = path('race.xmind');
    await race(name=>['create','--title',name,'--output',p]);
    const original = topics(p)[0];
    assert.ok(['Left','Right'].includes(original.title));
    const v = fileVersion(p);
    await race(name=>['update','--file',p,'--expected-version',v,
      '--ops-json',json([op('rename', original.id, {title: 'Winner ' + name})])]);
    assert.match(topics(p)[0].title, /^Winner (Left|Right)$/);
    assert.notEqual(fileVersion(p), v);
    assert.equal(topics(p).length,1);
  });

  await test('E01–03, E10, V07. Whitespace, long Unicode file names and offline translation', async () => {
    const notes = '\n\n  code\n\n    next line\n';
    const title = '\n标题\n\n第二段\n';
    const name = '测'.repeat(64) + '👩🏽‍💻'.repeat(8);
    const src = createMap({ title: name },dir).file_path;
    assert.ok(!src.includes('�'));
    assert.ok(src.endsWith('👩🏽‍💻.xmind'));
    const id = topics(src)[0].id;
    const ops = [op('rename', id, {title}), op('set_notes', id, {notes})];
    const opsFile = path('ops with space.json');
    writeFileSync(opsFile,json(ops));
    const before = fileVersion(src);
    assert.ok(invoke(cli,'update','--file',src,'--ops-file',opsFile,'--dry-run').dry_run);
    assert.equal(fileVersion(src),before);
    invoke(cli,'update','--file',src,'--ops-file',opsFile,'--expected-version',before);
    const nd = readMap({file_path:src}).structure;
    assert.equal(nd.title,title);
    assert.equal(nd.notes,notes);
    const translated = invoke(cli,'translate','--source',src,'--include-notes',
      '--translations-json',json({ [title]:'Translated', [notes]:'Notes' }));
    const out = readMap({file_path:translated.file_path}).structure;
    assert.equal(out.title,'Translated');
    assert.equal(out.notes,'Notes');
    assert.equal(readMap({file_path:src}).structure.notes,notes);
  });

}
