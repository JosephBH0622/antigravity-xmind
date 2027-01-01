import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createMap, readMap, updateMap } from '../lib/commands.mjs';
import { fileVersion, lockPathFor } from '../lib/files.mjs';
import { readXmindFile, readZipEntries } from '../lib/xmind_codec.mjs';
import { SharedViewerState } from '../lib/state_store.mjs';
import { ViewerService } from '../lib/viewer.mjs';

const rename = title => JSON.stringify([{ action: 'rename', target_path: '/', title }]);
const titleOf = file => readXmindFile(file).sheets[0].rootTopic.title;
const clean = dir => assert.deepEqual(readdirSync(dir).filter(f => /[.](lock|reap|tmp)$/.test(f)), []);
const fault = new URL('./save_faults.mjs', import.meta.url).href;
export function runCli(cli, cwd, args, mode, code = 0) {
  const child = spawnSync(process.execPath, [...(mode ? ['--import', fault] : []), cli, ...args], {
    cwd, windowsHide: true, timeout: 30000, encoding: 'utf8', env: { ...process.env, XMIND_TEST_FAULT: mode ?? '' },
  });
  assert.equal(child.status, code, child.stderr || child.stdout);
  if (code > 1) return;
  return JSON.parse(code ? child.stderr : child.stdout);
}
const updateArgs = (file, version, title) =>
  ['update', '--file', file, '--expected-version', version, '--ops-json', rename(title)];

export function interrupt(cli, file, title = '待恢复 · Draft') {
  const version = fileVersion(file);
  runCli(cli, dirname(file), updateArgs(file, version, title), 'interrupt', 79);
  assert.equal(fileVersion(file), version);
  assert.ok(existsSync(lockPathFor(file)));
  return version;
}

async function call(rpc, name, args) {
  const { result, error } = await rpc('tools/call', { name, arguments: args });
  assert.ifError(error);
  const body = JSON.parse(result.content[0].text);
  return result.structuredContent ?? body.data ?? body;
}

export async function checkSaveRecovery({ test, tmpDir, cli, png, withMcp }) {
  const dir = join(tmpDir, 'save-recovery');
  mkdirSync(dir);
  const image = join(dir, 'image.png');
  writeFileSync(image, png);
  const make = name => createMap({
    title: 'Initial', output_path: join(dir, name + '.xmind'),
    topics_json: [{ title: 'Picture', image_path: image, notes: 'Line one\n第二行' }],
  }, dir).file_path;
  const intact = file => {
    const images = [...readZipEntries(readFileSync(file))].filter(([name]) => name.startsWith('resources/'));
    assert.equal(images.length, 1);
    assert.deepEqual(images[0][1], png);
    assert.equal(readXmindFile(file).sheets[0].rootTopic.children[0].notes, 'Line one\n第二行');
  };

  await test('Recovery: four independent MCP writers reclaim one old lock with one confirmed result', async () => {
    const file = make('shared'), lock = lockPathFor(file);
    const writers = [];
    const nest = async i => {
      if (i < 4) return withMcp(async rpc => {
        writers.push(rpc);
        return nest(i + 1);
      }, { workDir: dir, dataDir: join(dir, 'client-' + i) });
      for (let round = 0; round < 40; round++) {
        const version = fileVersion(file);
        writeFileSync(lock, '99999999\n' + Date.now(), { flag: 'wx' });
        if (!round) writeFileSync(lock + '.reap', '99999999\n' + Date.now(), { flag: 'wx' });
        const titles = writers.map((_, j) => `Round ${round} · writer ${j}`);
        const results = await Promise.all(writers.map((rpc, j) => call(rpc, 'update_mind_map', {
          file_path: file, expected_version: version, operations_json: rename(titles[j]),
        })));
        const ok = results.filter(t => t.file_version);
        assert.equal(ok.length, 1, JSON.stringify(results).slice(0, 900));
        assert.equal(ok[0].file_version, fileVersion(file));
        assert.equal(titleOf(file), titles[results.indexOf(ok[0])]);
        for (const other of results.filter(t => t !== ok[0])) assert.ok(['LOCK_BUSY', 'VERSION_CONFLICT'].includes(other.code), other.message);
        clean(dir);
        intact(file);
      }
    };
    await nest(0);
  });

  await test('Recovery: an interrupted packaged CLI write can be inspected and recovered without replacing the source', async () => {
    const file = make('recover'), version = interrupt(cli, file);
    const before = readdirSync(dir);
    const { interrupted_draft: draft } = runCli(cli, dir, ['read', '--file', file]);
    assert.ok(draft?.id);
    assert.equal(draft.file_version, fileVersion(draft.file_path));
    assert.deepEqual(readdirSync(dir), before);
    const args = { file_path: file, expected_version: version, recover_draft: draft.id, operations_json: '[]' };
    for (const bad of [{ recover_draft: 'obsolete' }, { expected_version: 'stale' }, { dry_run: true },
      { operations_json: rename('do not save') }, { overwrite: true }]) {
      assert.throws(() => updateMap({ ...args, ...bad }, dir));
    }
    assert.deepEqual(readdirSync(dir), before);
    const proposal = join(dir, 'Recovered-' + draft.id + '.xmind');
    writeFileSync(proposal, 'unrelated user file');
    const recovered = runCli(cli, dir, ['update', '--file', file, '--expected-version', version,
      '--recover-draft', draft.id, '--ops-json', '[]']);
    assert.equal(readFileSync(proposal, 'utf8'), 'unrelated user file');
    assert.equal(recovered.file_version, draft.file_version);
    assert.equal(fileVersion(file), version);
    assert.equal(titleOf(recovered.file_path), '待恢复 · Draft');
    intact(recovered.file_path);
    assert.equal(readMap({ file_path: file }).interrupted_draft, undefined);
    assert.throws(() => updateMap(args, dir), { code: 'VERSION_CONFLICT' });
    clean(dir);
  });

  await test('Recovery: plugin and app copy routes preserve embedded bytes and reject stale IDs', async () => {
    await withMcp(async rpc => {
      for (const app of [false, true]) {
        const file = make('mcp-' + app), version = interrupt(cli, file);
        const loaded = await call(rpc, app ? 'app_load_xmind' : 'read_xmind_file', { file_path: file });
        const args = { file_path: file, expected_version: version, recover_draft: loaded.interrupted_draft.id,
          ...(app ? { sheets_json: '[]' } : { operations_json: '[]' }) };
        const result = await call(rpc, app ? 'app_save_xmind' : 'update_mind_map', args);
        assert.equal(result.file_version, fileVersion(result.file_path));
        assert.equal(titleOf(result.file_path), '待恢复 · Draft');
        assert.equal(fileVersion(file), version);
        intact(result.file_path);
        clean(dir);
      }
    }, { workDir: dir, dataDir: join(dir, 'mcp-recovery') });
  });

  await test('Recovery: an ordinary viewer save rescues only the interrupted draft for that target', () => {
    const file = make('resave'), version = interrupt(cli, file);
    const other = join(dir, '.xmind-keep-my-other.tmp');
    writeFileSync(other, 'unrelated');
    const viewer = new ViewerService(new SharedViewerState({ dataDir: join(dir, 'settings'), defaultOutputDir: dir }));
    const book = viewer.load({ file });
    assert.ok(book.interrupted_draft);
    book.sheets[0].rootTopic.title = 'Final';
    const outcome = viewer.save({ file_path: file, sheets: book.sheets, expected_version: version });
    assert.equal(titleOf(file), 'Final');
    assert.equal(titleOf(outcome.recovery.file_path), '待恢复 · Draft');
    assert.equal(outcome.recovery.file_version, book.interrupted_draft.file_version);
    intact(outcome.recovery.file_path);
    intact(file);
    assert.equal(readFileSync(other, 'utf8'), 'unrelated');
    unlinkSync(other);
    clean(dir);
  });

  await test('Recovery: a crash after hard-link publication cannot strand the next write', () => {
    const file = join(dir, 'published.xmind');
    const result = runCli(cli, dir, ['create', '--output', file, '--title', 'First'], 'after-link', 78);
    assert.equal(result, undefined);
    assert.equal(titleOf(file), 'First');
    const published = fileVersion(file);
    assert.ok(existsSync(lockPathFor(file)));
    const next = updateMap({ file_path: file, expected_version: published, operations_json: rename('Second') }, dir);
    assert.equal(next.file_version, fileVersion(file));
    assert.equal(next.recovery, undefined);
    assert.equal(titleOf(file), 'Second');
    clean(dir);
  });

  await test('Recovery: a truncated write is kept separately without being offered as a complete map', () => {
    const file = make('partial'), version = interrupt(cli, file);
    const draft = readMap({ file_path: file }).interrupted_draft;
    const partial = readFileSync(draft.file_path).subarray(0, 48);
    writeFileSync(draft.file_path, partial);
    assert.equal(readMap({ file_path: file }).interrupted_draft, undefined);
    assert.throws(() => updateMap({ file_path: file, expected_version: version, operations_json: '[]',
      recover_draft: draft.id }, dir), { code: 'VERSION_CONFLICT' });
    const result = updateMap({ file_path: file, expected_version: version, operations_json: rename('Preserved') }, dir);
    assert.equal(result.recovery.complete, false);
    assert.match(result.recovery.file_path, /[.]partial$/);
    assert.deepEqual(readFileSync(result.recovery.file_path), partial);
    assert.equal(titleOf(file), 'Preserved');
    intact(file);
    clean(dir);
  });

  await test('Windows sharing: transient permission errors retry, access denials and failed flushes preserve the original', () => {
    const file = make('permissions'), version = fileVersion(file);
    const args = updateArgs(file, version, 'Committed');
    for (const [mode, code] of [['denied', 'EACCES'], ['disk-full', 'ENOSPC']]) {
      const err = runCli(cli, dir, args, mode, 1);
      assert.equal(err.code, code);
      assert.equal(fileVersion(file), version);
      assert.ok(!existsSync(lockPathFor(file)));
      clean(dir);
    }
    const result = runCli(cli, dir, args, 'temporary');
    assert.equal(result.file_version, fileVersion(file));
    assert.equal(titleOf(file), 'Committed');
    intact(file);
  });
}
