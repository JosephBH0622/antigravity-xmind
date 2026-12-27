/** Release contracts for invalid input, file integrity and bounded network use. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { createMap } from '../lib/commands.mjs';
import { fileVersion } from '../lib/files.mjs';
import { handleToolCall, TOOLS } from '../lib/mcp_tools.mjs';
import { readXmindFile, readZipEntries } from '../lib/xmind_codec.mjs';

async function invoke(rpc, name, args, expected) {
  const response = await rpc('tools/call', { name, arguments: args });
  assert.ifError(response.error);
  const { result } = response;
  const obj = JSON.parse(result.content[0].text);
  const where = name + ': ' + JSON.stringify(obj).slice(0, 180);
  assert.equal(result.isError, !!expected, where);
  assert.equal(obj.status, expected ? 'error' : 'success', where);
  if (!expected) return result.structuredContent ?? obj.data ?? obj;
  assert.ok(obj.message && obj.code, where);
  if (expected instanceof RegExp) assert.match(obj.message, expected, where);
  else assert.equal(obj.code, expected, where);
  if (result.structuredContent) assert.equal(result.structuredContent.status, 'error');
  return obj;
}

function cliCreate(cli, cwd, args, expected) {
  const r = spawnSync(process.execPath, [cli, 'create', ...args], { cwd, encoding: 'utf8', timeout: 15000 });
  assert.ifError(r.error);
  assert.equal(r.status, expected ? 1 : 0, r.stderr || r.stdout);
  assert.equal(expected ? r.stdout : r.stderr, '');
  const obj = JSON.parse(expected ? r.stderr : r.stdout);
  if (expected) assert.equal(obj.code, expected, obj.message);
  return obj;
}

// Each case reaches the named tool or its input validator. These are operational
// failures. Unknown tool names and bad request envelopes are tested separately.
function failures(dir) {
  const missing = join(dir, 'missing.xmind');
  const file = { file_path: missing };
  return {
    open_xmind_viewer: [file, /not found/],
    create_mind_map: [{ title: 'Empty', topics_json: '[' }, 'INVALID_ARGUMENT'],
    read_xmind_file: [file, /not found/],
    update_mind_map: [{ ...file, operations_json: '[]' }, /not found/],
    analyze_mind_map: [file, /not found/],
    diff_mind_maps: [{ base_file_path: missing, target_file_path: join(dir, 'other.xmind') }, /not found/],
    search_mind_map: [{ ...file, directory: dir }, /file or a directory/],
    convert_to_xmind: [{ source_filepath: join(dir, 'missing.md') }, /not found/],
    export_xmind: [{ ...file, format: 'xlsx' }, /not found/],
    extract_xmind_images: [file, /not found/],
    list_xmind_files: [{ directory: dir, limit: 0 }, /limit/],
    translate_xmind_titles: [{ source_filepath: missing, allow_network: false }, 'LOCAL_DICTIONARY_REQUIRED'],
    app_get_initial_state: [{ poll: true, file: join(dir, 'invalid.txt') }, /Only .xmind/],
    app_load_xmind: [file, /not found/],
    app_save_xmind: [{ ...file, sheets_json: '[' }, 'INVALID_JSON'],
    app_set_lang: [{ lang: 'fr' }, 'INVALID_ARGUMENT'],
    app_export_xlsx: [{ sheets_json: '[]' }, /empty workbook/],
  };
}

export async function checkGuardrails({ test, withMcp, tmpDir, cli, png }) {
  const root = join(tmpDir, 'guardrails');
  mkdirSync(root);
  const isolated = name => {
    const workDir = join(root, name);
    mkdirSync(workDir);
    return { workDir, dataDir: join(workDir, 'preferences') };
  };

  await test('Invalid envelopes and unknown tools return JSON-RPC errors without executing a handler', async () => {
    const ctx = isolated('protocol');
    await withMcp(async rpc => {
      const malformed = [null, false, true, '', 'bad', 0, 1, [], ['item']];
      for (const params of [null, [], {}, { name: null }, { name: 4 }, { name: '' }, { name: 'missing_tool' },
        ...malformed.map(value => ({ name: 'create_mind_map', arguments: value })),
        ...malformed.map(value => ({ name: 'list_xmind_files', arguments: value }))]) {
        const { error, result } = await rpc('tools/call', params);
        assert.equal(error?.code, -32602, JSON.stringify(params));
        assert.equal(result, undefined);
      }
      assert.equal((await rpc('unknown/method')).error.code, -32601);
      assert.equal((await invoke(rpc, 'list_xmind_files')).count, 0);
      await invoke(rpc, 'create_mind_map', undefined, 'INVALID_ARGUMENT');
      await invoke(rpc, 'convert_to_xmind', {}, 'INVALID_ARGUMENT');
      for (const t of TOOLS) {
        assert.ok(!['oneOf', 'anyOf', 'allOf'].some(key => key in t.inputSchema), t.name);
      }
      await invoke(rpc, 'app_set_lang', {}, 'INVALID_ARGUMENT');
      await invoke(rpc, 'search_mind_map', { search_in: [42] }, 'INVALID_ARGUMENT');
      for (const t of TOOLS.filter(t => t.inputSchema.required?.length)) {
        await invoke(rpc, t.name, {}, 'INVALID_ARGUMENT');
      }
      assert.deepEqual((await rpc('ping')).result, {});
      assert.deepEqual(readdirSync(ctx.workDir), []);
    }, ctx);
  });

  await test('Every registered tool reports a structured failure, responds to ping and recovers', async () => {
    const ctx = isolated('errors');
    await withMcp(async rpc => {
      const before = (await rpc('tools/list')).result;
      const cases = failures(ctx.workDir);
      assert.deepEqual(Object.keys(cases).sort(), before.tools.map(t => t.name).sort());
      for (const [name, [args, error]] of Object.entries(cases)) {
        await invoke(rpc, name, args, error);
        assert.deepEqual((await rpc('ping')).result, {});
      }
      assert.equal((await invoke(rpc, 'list_xmind_files', {})).count, 0);
      assert.deepEqual((await rpc('tools/list')).result, before);
      assert.deepEqual(readdirSync(ctx.workDir), []);
      console.log(`    Structured errors and recovery verified for ${Object.keys(cases).length}/${before.tools.length} tools.`);
    }, ctx);
    const injected = await handleToolCall('app_set_lang', { lang: 'zh' }, {
      store: { setUiLanguage() { throw new Error('Injected store failure'); } },
    });
    assert.equal(injected.isError, true);
    assert.equal(JSON.parse(injected.content[0].text).message, 'Injected store failure');
  });

  const img = join(root, 'icon.png');
  writeFileSync(img, png);
  const sheets = [
    { title: 'Work', rootTopic: { title: 'Launch', children: [{ title: 'Route', image_path: img }] } },
    { title: '团队', rootTopic: { title: '人员' } },
    { title: 'Timeline', children: ['Step 1', 'Step 2'] },
  ];
  const create = (dir, filename) => createMap({ sheets_json: sheets, output_path: join(dir, filename) }, dir).file_path;

  await test('Malformed JSON and legacy byte framing recover without running bad requests', () => {
    const { workDir, dataDir } = isolated('framing');
    const server = fileURLToPath(new URL('../bin/mcp_server.mjs', import.meta.url));
    const messages = [
      '{',
      JSON.stringify({ id: 'bad', jsonrpc: '1.0', method: 'tools/call', params: { name: 'create_mind_map', arguments: { title: 'Never' } } }),
      JSON.stringify({ id: '测试', jsonrpc: '2.0', method: 'tools/call', params: { name: 'unknown' } }),
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 'n/a' } }),
      JSON.stringify({ id: 0, jsonrpc: '2.0', method: 'ping' }),
    ];
    for (const legacy of [false, true]) {
      const input = messages.map(s => legacy ? `Content-Length: ${Buffer.byteLength(s)}\r\n\r\n${s}` : s + '\n').join('');
      const child = spawnSync(process.execPath, [server, '--data-dir=' + dataDir, '--default-output-dir=' + workDir],
        { input, cwd: workDir, timeout: 10000 });
      assert.equal(child.status, 0, child.stderr.toString());
      let buf = child.stdout;
      const replies = new Map();
      while (buf.length) {
        let frame;
        if (legacy) {
          const sep = buf.indexOf('\r\n\r\n');
          assert.ok(sep > 0);
          const n = Number(buf.subarray(0, sep).toString().match(/^Content-Length: (\d+)$/)[1]);
          frame = buf.subarray(sep + 4, sep + 4 + n);
          buf = buf.subarray(sep + 4 + n);
        } else {
          const sep = buf.indexOf('\n');
          assert.ok(sep > 0);
          frame = buf.subarray(0, sep);
          buf = buf.subarray(sep + 1);
        }
        const message = JSON.parse(frame.toString());
        assert.equal(replies.has(message.id), false);
        replies.set(message.id, message);
      }
      assert.equal(replies.size, 4);
      assert.equal(replies.get(null).error.code, -32700);
      assert.equal(replies.get('bad').error.code, -32600);
      assert.equal(replies.get('测试').error.code, -32602);
      assert.deepEqual(replies.get(0).result, {});
      assert.deepEqual(readdirSync(workDir), []);
    }
  });

  await test('The side pane registers its real routes and propagates failed preference writes', async () => {
    // The SDK stub captures registration only. All six endpoints run the shipped code.
    const { workDir, dataDir } = isolated('sidecar');
    const repo = fileURLToPath(new URL('..', import.meta.url));
    const sdk = join(workDir, 'node_modules', 'sidecar_sdk');
    mkdirSync(sdk, { recursive: true });
    writeFileSync(join(sdk, 'package.json'), JSON.stringify({ type: 'module', main: 'index.js' }));
    writeFileSync(join(sdk, 'index.js'), `
      export const routes = new Map();
      export class SidecarApp {
        page(path, render) { routes.set(path, render); }
        api(path, handler, method) { routes.set(method + ' ' + path, handler); }
        run() {}
      }
    `);
    for (const folder of ['lib', 'sidecars']) cpSync(join(repo, folder), join(workDir, folder), { recursive: true });
    const maps = join(workDir, 'maps');
    mkdirSync(maps);
    writeFileSync(dataDir, 'blocked');
    const savedEnv = { XMIND_PLUGIN_DATA: process.env.XMIND_PLUGIN_DATA, XMIND_MCP_DEFAULT_OUTPUT_DIR: process.env.XMIND_MCP_DEFAULT_OUTPUT_DIR };
    try {
      process.env.XMIND_PLUGIN_DATA = dataDir;
      process.env.XMIND_MCP_DEFAULT_OUTPUT_DIR = maps;
      await import(pathToFileURL(join(workDir, 'sidecars', 'xmind_viewer', 'main.mjs')));
    } finally {
      for (const [key, value] of Object.entries(savedEnv)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
    const { routes } = await import(pathToFileURL(join(sdk, 'index.js')));
    assert.equal(routes.get('/')(), routes.get('/ui.html')());
    const post = (route, data) => routes.get('POST /api/' + route)(data);
    const poll = () => routes.get('GET /api/poll')({ rev: 0 });
    assert.equal(post('lang', { lang: 'zh' }).code, 'PREFERENCE_WRITE_FAILED');
    assert.equal(poll().ui_lang, null);
    assert.equal(readFileSync(dataDir, 'utf8'), 'blocked');
    unlinkSync(dataDir);
    assert.equal(post('lang', { lang: 'en' }).status, 'success');
    assert.equal(post('lang', {}).status, 'error');
    assert.equal(poll().ui_lang, 'en');
    const file = create(maps, 'view.xmind');
    const req = { file_path: file, active_sheet: 1, workspaceUris: [pathToFileURL(maps).href], conversationId: 'qa' };
    const opened = post('load', req);
    assert.equal(opened.active_sheet, 1);
    assert.equal(post('state', { ...req, file }).file_path, file);
    const before = fileVersion(file);
    const denied = post('save', { ...req, active_sheet: 0, create_new: true, overwrite: true,
      expected_version: before, sheets: [{ rootTopic: { title: '  ' } }] });
    assert.equal(denied.code, 'INVALID_ARGUMENT');
    assert.equal(fileVersion(file), before);
    opened.sheets[1].rootTopic.title = 'Updated';
    const saved = post('save', { ...req, expected_version: before, sheets: opened.sheets });
    assert.equal(saved.status, 'success');
    assert.equal(readXmindFile(file).sheets[1].rootTopic.title, 'Updated');
    const preview = post('export-xlsx', { ...req, sheets: opened.sheets, mode: 'hierarchy', dry_run: true });
    assert.equal(preview.status, 'success');
    assert.ok(!existsSync(preview.output_filepath));
  });

  await test('Invalid creates never replace a three-sheet workbook, its image or viewer history', async () => {
    const ctx = isolated('preserve');
    const file = create(ctx.workDir, 'keep.xmind');
    const original = readFileSync(file);
    const prefs = join(ctx.dataDir, 'viewer_state.json');
    assert.deepEqual(readXmindFile(file).sheets.map(s => s.rootTopic.title), ['Launch', '人员', 'Timeline']);
    assert.ok([...readZipEntries(original).values()].some(r => r.equals(png)));
    const invalidSheets = [[], [{}], [null], [[]], [false], [sheets[0], {}], [{ rootTopic: null }],
      [{ rootTopic: { title: '  ' } }], [{ title: 'x', rootTopic: {} }], [{ title: 'ok', children: [null] }]];
    await withMcp(async rpc => {
      await invoke(rpc, 'open_xmind_viewer', { file_path: file, active_sheet: 2 });
      const old = readFileSync(prefs);
      const files = readdirSync(ctx.workDir);
      const verify = () => {
        assert.deepEqual(readFileSync(file), original);
        assert.deepEqual(readFileSync(prefs), old);
        assert.deepEqual(readdirSync(ctx.workDir), files);
      };
      for (const args of [{}, { title: '  ' }, { title: null }, { title: false }, { title: 5 }, { title: '' },
        { topics_json: '["untitled"]' }, { sheets_json: null }, { sheets_json: 'null' }, { sheets_json: '[' },
        { title: 'Good', topics_json: '[null]' }, { title: 'Good', topics_json: 'null' },
        { title: 'Good', sheets_json: '[{}]' }, ...invalidSheets.map(s => ({ sheets_json: JSON.stringify(s) }))]) {
        await invoke(rpc, 'create_mind_map', { ...args, overwrite: true, output_path: file }, 'INVALID_ARGUMENT');
        verify();
      }
      const viewerCreate = { create_new: true, file_path: file, overwrite: true, expected_version: fileVersion(file) };
      for (const rootTopic of [null, {}, { title: '   ' }, { title: 'x', children: [null] }]) {
        await invoke(rpc, 'app_save_xmind', { ...viewerCreate,
          sheets_json: JSON.stringify([{ title: 'Sheet', rootTopic }]) }, 'INVALID_ARGUMENT');
        verify();
      }
      const deleted = join(ctx.workDir, 'deleted.xmind');
      await invoke(rpc, 'app_save_xmind', { ...viewerCreate, file_path: deleted,
        sheets_json: JSON.stringify(sheets) }, 'VERSION_CONFLICT');
      verify();
      await invoke(rpc, 'create_mind_map', { title: 'New', output_path: file }, 'OUTPUT_EXISTS');
      verify();
      for (const args of [[], ['--title', '   '], ['--sheets-json', 'null'], ['--title', 'Good', '--topics-json', '[null]'],
        ...invalidSheets.map(s => ['--sheets-json', JSON.stringify(s)])]) {
        cliCreate(cli, ctx.workDir, [...args, '--output', file, '--overwrite'], 'INVALID_ARGUMENT');
        verify();
      }
      cliCreate(cli, ctx.workDir, [], 'INVALID_ARGUMENT');
      cliCreate(cli, ctx.workDir, ['--title', 'New', '--output', file], 'OUTPUT_EXISTS');
      verify();
    }, ctx);
  });

  await test('Create accepts named sheets without a global title and guards explicit replacements by version', async () => {
    const ctx = isolated('versions');
    const spec = join(root, 'valid.json');
    writeFileSync(spec, JSON.stringify(sheets));
    const check = target => {
      const book = readXmindFile(target);
      assert.deepEqual(book.sheets.map(s => s.rootTopic.title), ['Launch', '人员', 'Timeline']);
      assert.ok([...readZipEntries(readFileSync(target)).values()].some(data => data.equals(png)));
      return book.fileVersion;
    };
    await withMcp(async rpc => {
      const fromMcp = await invoke(rpc, 'create_mind_map', { sheets_json: JSON.stringify(sheets) });
      const fromCli = cliCreate(cli, ctx.workDir, ['--sheets-file', spec]);
      assert.equal(fromMcp.title, 'Launch');
      assert.equal(fromCli.title, 'Launch');
      assert.equal(check(fromMcp.file_path), fromMcp.file_version);
      assert.equal(check(fromCli.file_path), fromCli.file_version);
      const target = fromMcp.file_path;
      const stale = fromMcp.file_version;
      const newer = await invoke(rpc, 'create_mind_map', { title: 'New', output_path: target, overwrite: true, expected_version: stale });
      assert.notEqual(newer.file_version, stale);
      const old = readFileSync(target);
      await invoke(rpc, 'create_mind_map', { title: 'Stale', output_path: target, overwrite: true, expected_version: stale }, 'VERSION_CONFLICT');
      cliCreate(cli, ctx.workDir, ['--title', 'Stale', '--output', target, '--overwrite', '--expected-version', stale], 'VERSION_CONFLICT');
      assert.deepEqual(readFileSync(target), old);
      const guarded = cliCreate(cli, ctx.workDir, ['--sheets-file', spec, '--output', target, '--overwrite', '--expected-version', newer.file_version]);
      assert.equal(check(target), guarded.file_version);
      const absent = join(ctx.workDir, 'missing.xmind');
      await invoke(rpc, 'create_mind_map', { title: 'New', output_path: absent, overwrite: true, expected_version: stale }, 'VERSION_CONFLICT');
      await invoke(rpc, 'create_mind_map', { title: 'New', overwrite: true, expected_version: stale }, 'INVALID_ARGUMENT');
      assert.ok(!existsSync(absent));
    }, ctx);
  });

  const source = createMap({ title: 'Before', topics_json: ['Second', ' Second ', 'Third', 'Second'] }, root).file_path;
  const original = readFileSync(source);
  const translate = (rpc, options, error) => invoke(rpc, 'translate_xmind_titles',
    { source_filepath: source, target_lang: 'de', ...options }, error);
  const network = (name, scenario, callback) => {
    const ctx = isolated(name);
    const requestLog = join(ctx.workDir, 'calls.jsonl');
    const events = () => existsSync(requestLog)
      ? readFileSync(requestLog, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
    const target = join(ctx.workDir, 'target.xmind');
    return withMcp(rpc => callback({ rpc, events, target, ctx }), { ...ctx, scenario, mockTranslation: true, requestLog });
  };

  await test('Online translation reserves a budget before contacting Google and leaves the CLI offline', () =>
    network('budget', 'ok', async ({ rpc, events, target }) => {
      for (const max_requests of [0, 1001, 2.5]) {
        await translate(rpc, { output_filepath: target, max_requests }, 'INVALID_ARGUMENT');
      }
      await translate(rpc, { output_filepath: target, max_retries: 2 }, 'INVALID_ARGUMENT');
      await translate(rpc, { output_filepath: target, max_requests: 2 }, 'TRANSLATION_BUDGET_EXCEEDED');
      const big = createMap({ title: 'Top', topics_json: Array.from({ length: 200 }, (_, n) => 'item ' + n) }, root);
      await translate(rpc, { source_filepath: big.file_path, output_filepath: target }, 'TRANSLATION_BUDGET_EXCEEDED');
      assert.ok(!existsSync(target));
      const local = await translate(rpc, { translations_json: '{}', max_requests: 1, output_filepath: target });
      assert.equal(local.network_requests, 0);
      assert.equal(local.retry_count, 0);
      assert.deepEqual(events(), []);
      const online = await translate(rpc, { max_requests: 3, output_filepath: target, overwrite: true });
      assert.equal(online.network_requests, 3);
      assert.equal(online.retry_count, 0);
      assert.deepEqual(events().map(e => new URL(e.url).searchParams.get('q')).sort(), ['Before', 'Second', 'Third']);
      const offline = spawnSync(process.execPath, [cli, 'translate', '--source', source,
        '--translations-json', '{}', '--output', join(root, 'offline.xmind')], { encoding: 'utf8', timeout: 12000 });
      assert.equal(offline.status, 0, offline.stderr);
      const data = JSON.parse(offline.stdout);
      assert.equal(data.translation_mode, 'dictionary');
      assert.equal(data.network_requests, 0);
      assert.equal(data.retry_count, 0);
    }));

  await test('Retries share the request limit, respect opt-out and stop on rate limiting', async () => {
    await network('retry-once', 'retry', async ({ rpc, events, target }) => {
      const r = await translate(rpc, { output_filepath: target, max_requests: 4 });
      assert.equal(r.network_requests, 4);
      assert.equal(r.retry_count, 1);
      assert.equal(r.failed_titles, 0);
      assert.equal(events().length, 4);
    });
    for (const [name, mode, max_requests, max_retries, count, code] of [
      ['retry-limited', 'busy', 4, 1, 4, 'TRANSLATION_FAILED'],
      ['retry-disabled', 'busy', 9, 0, 3, 'TRANSLATION_FAILED'],
      ['retry-bound', 'busy', 20, 1, 6, 'TRANSLATION_FAILED'],
      ['bad-response', 'bad-payload', 3, 0, 3, 'TRANSLATION_FAILED'],
      ['rate-limited', 'limit', 100, 1, 3, 'TRANSLATION_RATE_LIMITED'],
    ]) {
      await network(name, mode, async ({ rpc, events, target }) => {
        await translate(rpc, { output_filepath: target, max_requests, max_retries }, code);
        assert.equal(events().length, count, name);
        assert.ok(!existsSync(target));
        assert.deepEqual((await rpc('ping')).result, {});
      });
    }
  });

  await test('Partial translations preserve both the source and any existing destination', () =>
    network('partial', 'partial', async ({ rpc, events, target }) => {
      const result = await translate(rpc, { output_filepath: target });
      assert.equal(result.failed_titles, 1);
      assert.equal(result.retry_count, 0);
      assert.equal(events().length, 3);
      assert.equal(readXmindFile(target).sheets[0].rootTopic.title, 'Before');
      writeFileSync(target, 'Do not replace');
      for (const path of [target, source]) {
        await translate(rpc, { output_filepath: path, overwrite: true }, 'TRANSLATION_INCOMPLETE');
      }
      assert.equal(readFileSync(target, 'utf8'), 'Do not replace');
      assert.deepEqual(readFileSync(source), original);
    }));

  await test('Cancellation interrupts active fetches and removes queued writes without a late response', () =>
    network('cancel', 'stall', async ({ rpc, events, target, ctx }) => {
      const notify = requestId => rpc.send({ method: 'notifications/cancelled', params: { requestId } });
      const queued = join(ctx.workDir, 'queued.xmind');
      rpc.send({ id: 'online', method: 'tools/call', params: { name: 'translate_xmind_titles',
        arguments: { source_filepath: source, output_filepath: target } } });
      const until = Date.now() + 5000;
      while ((!existsSync(join(ctx.workDir, 'calls.jsonl')) || events().length < 3) && Date.now() < until) await delay(15);
      assert.equal(events().length, 3);
      rpc.send({ id: 0, method: 'tools/call', params: { name: 'create_mind_map',
        arguments: { title: 'Queued', output_path: queued } } });
      notify(0);
      notify('unrelated');
      notify('online');
      assert.deepEqual((await rpc('ping')).result, {});
      notify('online');
      assert.equal(events().filter(e => e.aborted).length, 3);
      assert.ok(!existsSync(target) && !existsSync(queued) && !existsSync(ctx.dataDir));
      assert.deepEqual(readFileSync(source), original);
      assert.equal((await invoke(rpc, 'list_xmind_files', { directory: ctx.workDir })).count, 0);
      assert.deepEqual(rpc.unexpected, []);
    }));
}
