/**
 * macOS Antigravity Host & APFS Environment Regression Suite (cross-platform CI safe).
 *
 * Covers:
 * 1. `mcp_config.json` `agy-node` startup in a stripped macOS launchd GUI PATH (no global `node`).
 * 2. Dual `aux_pane` + `global` MCP App entrypoints on `open_xmind_viewer` for Antigravity IDE & App.
 * 3. `resolvePluginDataDir` convergence across `PLUGIN_DATA` and `ANTIGRAVITY_EXECUTABLE_DATA_DIR`.
 * 4. Plugin-root `cwd` fixture isolation and macOS `$HOME` (`~/Library`, `.app`, `.photoslibrary`) TCC protection.
 * 5. macOS `/var` <-> `/private/var` directory symlink/junction aliases on in-place update, translation and recents.
 * 6. macOS APFS NFD <-> NFC Unicode filename normalization across `list_xmind_files`, Markdown image import and Git `HEAD` diff.
 * 7. Non-hardlink filesystem (`ENOTSUP` / ExFAT / SMB / CloudStorage) atomic file creation fallback.
 * 8. Missing macOS Xcode Command Line Tools (`xcode-select`) `GIT_UNAVAILABLE` guidance and MCP App `toggle-aux-pane` bridge.
 */

import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  chmodSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  convertMap, createMap, diffMaps, listMaps, searchMaps, translateMap, updateMap,
} from '../lib/commands.mjs';
import { TOOLS } from '../lib/mcp_tools.mjs';
import { PLUGIN_ROOT, resolvePluginDataDir, SharedViewerState } from '../lib/state_store.mjs';
import { ViewerService } from '../lib/viewer.mjs';
import { extractXmindImages, readXmindFile } from '../lib/xmind_codec.mjs';

function createAgyNodeShim(binDir) {
  mkdirSync(binDir, { recursive: true });
  if (process.platform === 'win32') {
    const cmdPath = join(binDir, 'agy-node.cmd');
    writeFileSync(cmdPath, `@echo off\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${process.execPath}" %*\r\n`, 'utf8');
    return cmdPath;
  }
  const shPath = join(binDir, 'agy-node');
  writeFileSync(shPath, `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec "${process.execPath}" "$@"\n`, { mode: 0o755 });
  return shPath;
}

async function verifyMcpOverGuiPath({ command, args, env, cwd, outFile }) {
  return new Promise((resolvePromise, rejectPromise) => {
    const proc = spawn(command, args, {
      env,
      cwd,
      shell: process.platform === 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stderr = '';
    let buf = '';
    const replies = new Map();
    const timer = setTimeout(() => {
      try { proc.kill('SIGTERM'); } catch {}
      rejectPromise(new Error(`Timed out waiting for agy-node MCP handshake. stderr=${stderr}`));
    }, 10000);

    proc.on('error', (err) => {
      clearTimeout(timer);
      rejectPromise(err);
    });
    proc.stdin.on('error', () => {});
    proc.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    proc.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        if (msg.id !== undefined) replies.set(msg.id, msg);
      }
      if (replies.has(1) && replies.has(2) && replies.has(3)) {
        clearTimeout(timer);
        try { proc.kill('SIGTERM'); } catch {}
        resolvePromise({ replies, stderr });
      }
    });

    const requests = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'mac-sim', version: '2.42.0' } } },
      { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'create_mind_map', arguments: { title: 'Mac GUI Smoke', output_path: outFile } } },
    ];
    for (const req of requests) proc.stdin.write(JSON.stringify(req) + '\n');
  });
}

export async function checkMacOsHost({ test, tmpDir, png }) {
  const macRoot = join(tmpDir, 'macos-host');
  mkdirSync(macRoot, { recursive: true });

  await test('macOS Host 1: mcp_config.json launches cleanly via agy-node without global node in GUI PATH and exposes aux_pane + global entrypoints', async () => {
    const mcpConfig = JSON.parse(readFileSync(join(PLUGIN_ROOT, 'mcp_config.json'), 'utf8'));
    const serverCfg = mcpConfig.mcpServers.mcp;
    assert.equal(serverCfg.command, 'agy-node', 'mcp_config.json must use Antigravity bundled agy-node runtime');

    const openViewer = TOOLS.find((t) => t.name === 'open_xmind_viewer');
    const entrypoints = openViewer?._meta?.['com.google.antigravity/ui']?.entrypoints || [];
    assert.ok(entrypoints.some((e) => e.type === 'aux_pane' && e.title === 'Xmind Viewer'), 'open_xmind_viewer must expose aux_pane for Antigravity IDE');
    assert.ok(entrypoints.some((e) => e.type === 'global' && e.title === 'Xmind Viewer'), 'open_xmind_viewer must expose global entrypoint');

    const fakeHome = join(macRoot, 'Users', 'macuser');
    const agyBin = join(fakeHome, 'Library', 'Application Support', 'Antigravity', 'bin');
    const sysBin = join(macRoot, 'minimal-bin');
    const pluginData = join(fakeHome, '.gemini', 'antigravity', 'plugin_data', 'xmind');
    const outDir = join(fakeHome, 'Projects', 'App');
    mkdirSync(sysBin, { recursive: true });
    mkdirSync(pluginData, { recursive: true });
    mkdirSync(outDir, { recursive: true });
    if (process.platform !== 'win32') {
      for (const shCandidate of ['/bin/sh', '/usr/bin/sh']) {
        if (existsSync(shCandidate)) {
          symlinkSync(shCandidate, join(sysBin, 'sh'));
          break;
        }
      }
    }
    createAgyNodeShim(agyBin);

    const expand = (v) => v.replace(/\$\{PLUGIN_ROOT\}/g, PLUGIN_ROOT).replace(/\$\{PLUGIN_DATA\}/g, pluginData);
    const args = serverCfg.args.map(expand);
    const outFile = join(outDir, 'gui_created.xmind');
    const guiEnv = {
      ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot, COMSPEC: process.env.COMSPEC, PATHEXT: process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD' } : {}),
      HOME: fakeHome,
      USERPROFILE: fakeHome,
      PATH: [agyBin, sysBin].join(delimiter),
      PLUGIN_ROOT,
      PLUGIN_DATA: pluginData,
      XMIND_PLUGIN_DATA: pluginData,
      XMIND_MCP_DEFAULT_OUTPUT_DIR: outDir,
    };

    const { replies } = await verifyMcpOverGuiPath({
      command: serverCfg.command,
      args,
      env: guiEnv,
      cwd: PLUGIN_ROOT,
      outFile,
    });
    assert.equal(replies.get(1)?.result?.serverInfo?.name, 'xmind-mcp');
    assert.equal(replies.get(2)?.result?.tools?.length, 17);
    assert.equal(replies.get(3)?.result?.isError, false);
    assert.equal(existsSync(outFile), true);
  });

  await test('macOS Host 2: Sidecar & MCP converge on viewer_state.json, skip PLUGIN_ROOT fixtures, and guard macOS $HOME TCC & bundle folders', () => {
    const fakeHome = join(macRoot, 'tcc-home');
    const expectedPluginData = join(fakeHome, '.gemini', 'antigravity', 'plugin_data', 'xmind');
    const sidecarExecDir = join(fakeHome, '.gemini', 'antigravity', 'sidecar_data', 'xmind', 'xmind_viewer', 'data');

    assert.equal(
      resolvePluginDataDir('', { HOME: fakeHome, PLUGIN_DATA: expectedPluginData, ANTIGRAVITY_EXECUTABLE_DATA_DIR: sidecarExecDir }),
      expectedPluginData,
      'Sidecar must honor host PLUGIN_DATA directly'
    );
    assert.equal(
      resolvePluginDataDir('', { HOME: fakeHome, ANTIGRAVITY_EXECUTABLE_DATA_DIR: sidecarExecDir }),
      expectedPluginData,
      'Sidecar must strip sidecar_data/<plugin>/<sidecar>/data before appending plugin_data/xmind'
    );

    // When MCP cwd is PLUGIN_ROOT, default listing and viewer discovery must NOT expose internal test/docs .xmind fixtures
    const emptyDefaultOut = join(fakeHome, 'Documents', 'XmindOutput');
    const prevDefaultOut = process.env.XMIND_MCP_DEFAULT_OUTPUT_DIR;
    const prevHome = process.env.HOME;
    process.env.XMIND_MCP_DEFAULT_OUTPUT_DIR = emptyDefaultOut;
    process.env.HOME = fakeHome;
    try {
      const listedFromPluginRoot = listMaps({}, PLUGIN_ROOT);
      assert.equal(listedFromPluginRoot.total_files, 0, 'Must never list internal plugin test fixtures when cwd is PLUGIN_ROOT');

      const store = new SharedViewerState({ dataDir: expectedPluginData, defaultOutputDir: emptyDefaultOut });
      const viewer = new ViewerService(store);
      const welcome = viewer.load({ workspacePaths: [PLUGIN_ROOT] });
      assert.equal(welcome.mode, 'welcome');
      assert.equal(welcome.discovered_files.length, 0);

      // Populate macOS $HOME with TCC-sensitive folders & bundles + one legitimate user project map
      const tccMail = join(fakeHome, 'Library', 'Mail', 'V10');
      const tccPhotos = join(fakeHome, 'Pictures', 'Photos Library.photoslibrary', 'originals');
      const appBundle = join(fakeHome, 'Applications', 'Demo.app', 'Contents');
      const userProj = join(fakeHome, 'Projects', 'Notes');
      for (const d of [tccMail, tccPhotos, appBundle, userProj]) mkdirSync(d, { recursive: true });

      createMap({ title: 'Mail Trap', output_path: join(tccMail, 'trap1.xmind') }, tccMail);
      createMap({ title: 'Photos Trap', output_path: join(tccPhotos, 'trap2.xmind') }, tccPhotos);
      createMap({ title: 'Bundle Trap', output_path: join(appBundle, 'trap3.xmind') }, appBundle);
      const legitMap = createMap({ title: 'User Project Map', output_path: join(userProj, 'legit.xmind') }, userProj).file_path;

      if (process.platform !== 'win32') {
        chmodSync(tccMail, 0o000);
        chmodSync(tccPhotos, 0o000);
      }
      try {
        const homeList = listMaps({ directory: fakeHome });
        assert.equal(homeList.total_files, 1);
        assert.equal(homeList.files[0].path, legitMap);
        assert.equal(homeList.errors.length, 0, 'TCC-protected macOS folders must be skipped without permission errors');
        const homeSearch = searchMaps({ directory: fakeHome, query: 'User Project' });
        assert.equal(homeSearch.total_matched, 1);
      } finally {
        if (process.platform !== 'win32') {
          chmodSync(tccMail, 0o755);
          chmodSync(tccPhotos, 0o755);
        }
      }
    } finally {
      if (prevDefaultOut === undefined) delete process.env.XMIND_MCP_DEFAULT_OUTPUT_DIR;
      else process.env.XMIND_MCP_DEFAULT_OUTPUT_DIR = prevDefaultOut;
      if (prevHome === undefined) delete process.env.HOME;
      else process.env.HOME = prevHome;
    }
  });

  await test('macOS Host 3: /var <-> /private/var symlink aliases, APFS NFD <-> NFC filenames, and ExFAT linkSync fallback', async () => {
    const privateVar = join(macRoot, 'private', 'var', 'folders', 'zz', 'T');
    mkdirSync(privateVar, { recursive: true });
    const varAliasRoot = join(macRoot, 'var');
    symlinkSync(join(macRoot, 'private', 'var'), varAliasRoot, process.platform === 'win32' ? 'junction' : 'dir');

    const realFile = join(privateVar, 'alias_map.xmind');
    const symlinkFile = join(varAliasRoot, 'folders', 'zz', 'T', 'alias_map.xmind');
    createMap({ title: 'Before Alias Edit', output_path: realFile }, privateVar);

    const updated = updateMap({
      file_path: symlinkFile,
      output_path: realFile,
      operations_json: [{ action: 'add_child', target_path: '/', title: 'Via Private Var' }],
    });
    assert.equal(readXmindFile(updated.file_path).sheets[0].rootTopic.children[0].title, 'Via Private Var');

    const translated = await translateMap({
      source_filepath: symlinkFile,
      output_filepath: realFile,
      translations_json: { 'Before Alias Edit': '原地别名翻译' },
      overwrite: true,
    });
    assert.equal(readXmindFile(translated.file_path).sheets[0].rootTopic.title, '原地别名翻译');

    const store = new SharedViewerState({ dataDir: join(macRoot, 'alias-state'), defaultOutputDir: privateVar });
    store.recordFile(symlinkFile);
    const st = store.recordFile(realFile);
    assert.equal(st.recent.length, 1, 'Symlinked /var and /private/var paths must deduplicate in recent files');

    // APFS NFD <-> NFC search, Markdown image import, and Git HEAD diff
    const apfsDir = join(macRoot, 'apfs-nfd');
    mkdirSync(apfsDir, { recursive: true });
    const nfdMapName = 'Café_デザイン_架构'.normalize('NFD') + '.xmind';
    createMap({ title: 'Unicode Root', output_path: join(apfsDir, nfdMapName) }, apfsDir);
    const foundByNfc = listMaps({ directory: apfsDir, pattern: 'Café_デザイン'.normalize('NFC') });
    assert.equal(foundByNfc.total_files, 1, 'NFC pattern must match APFS NFD filename');

    const nfdImgName = 'Café_配图'.normalize('NFD') + '.png';
    writeFileSync(join(apfsDir, nfdImgName), png);
    const mdPath = join(apfsDir, 'doc.md');
    writeFileSync(mdPath, `# Spec\n- ![Diagram](${'Café_配图'.normalize('NFC')}.png)\n`, 'utf8');
    const converted = convertMap({ source_filepath: mdPath, output_filepath: join(apfsDir, 'imported.xmind') }, apfsDir);
    assert.equal(extractXmindImages(converted.file_path).images.length, 1, 'NFC Markdown image link must embed APFS NFD image file');

    // Git HEAD diff when Git stores NFC and caller passes NFD (when filesystem permits or in Git lookup)
    const gitDir = join(macRoot, 'git-unicode');
    mkdirSync(gitDir, { recursive: true });
    execFileSync('git', ['init'], { cwd: gitDir, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.email', 'mac@example.com'], { cwd: gitDir });
    execFileSync('git', ['config', 'user.name', 'Mac Tester'], { cwd: gitDir });
    const nfcTracked = join(gitDir, 'Café_Spec.xmind'.normalize('NFC'));
    createMap({ title: 'V1', output_path: nfcTracked }, gitDir);
    execFileSync('git', ['add', '.'], { cwd: gitDir });
    execFileSync('git', ['commit', '-m', 'v1'], { cwd: gitDir, stdio: 'ignore' });
    updateMap({ file_path: nfcTracked, operations_json: [{ action: 'add_child', target_path: '/', title: 'V2 Feature' }] });
    const gitDiff = diffMaps({ base_file_path: nfcTracked, git_ref: 'HEAD' }, gitDir);
    assert.equal(gitDiff.identical, false);
    assert.equal(gitDiff.summary_counts.added, 1);

    // ExFAT / SMB / CloudStorage mount without hardlink (linkSync -> ENOTSUP)
    const noLinkHook = `
      import fs from 'node:fs';
      import { syncBuiltinESMExports } from 'node:module';
      fs.linkSync = () => { const e = new Error('ENOTSUP'); e.code = 'ENOTSUP'; throw e; };
      syncBuiltinESMExports();
    `;
    const exfatFile = join(macRoot, 'exfat_drive.xmind');
    const exfatRes = spawnSync(
      process.execPath,
      [
        '--import', 'data:text/javascript,' + encodeURIComponent(noLinkHook),
        '-e',
        `import(${JSON.stringify(pathToFileURL(join(PLUGIN_ROOT, 'lib/commands.mjs')).href)}).then(m => {
          m.createMap({ title: 'ExFAT OK', output_path: ${JSON.stringify(exfatFile)} }, ${JSON.stringify(macRoot)});
        });`,
      ],
      { encoding: 'utf8' }
    );
    assert.equal(exfatRes.status, 0, exfatRes.stderr);
    assert.equal(readXmindFile(exfatFile).sheets[0].rootTopic.title, 'ExFAT OK');

    // Missing Xcode CLT stub check (POSIX) + MCP App viewer bridge audit
    if (process.platform !== 'win32') {
      const stubBin = join(macRoot, 'xcode-stub');
      mkdirSync(stubBin, { recursive: true });
      writeFileSync(
        join(stubBin, 'git'),
        '#!/bin/sh\necho "xcode-select: note: no developer tools were found at \'/Applications/Xcode.app\', requesting install." >&2\nexit 1\n',
        { mode: 0o755 }
      );
      const stubRun = spawnSync(
        process.execPath,
        [
          '-e',
          `import(${JSON.stringify(pathToFileURL(join(PLUGIN_ROOT, 'lib/commands.mjs')).href)}).then(m => {
            try { m.diffMaps({ base_file_path: ${JSON.stringify(nfcTracked)}, git_ref: 'HEAD' }); process.exit(1); }
            catch (e) { console.log(JSON.stringify({ code: e.code, message: e.message })); }
          });`,
        ],
        { env: { ...process.env, PATH: stubBin }, encoding: 'utf8' }
      );
      assert.equal(stubRun.status, 0, stubRun.stderr);
      const parsed = JSON.parse(stubRun.stdout.trim());
      assert.equal(parsed.code, 'GIT_UNAVAILABLE');
      assert.match(parsed.message, /xcode-select --install/);
    }

    const viewerHtml = readFileSync(join(PLUGIN_ROOT, 'ui', 'viewer.html'), 'utf8');
    assert.ok(viewerHtml.includes('com.google.antigravity/toggle-aux-pane'), 'MCP App viewer must route vscode://file/ links through toggle-aux-pane');
    assert.ok(viewerHtml.includes('downloadResource'), 'MCP App viewer must wire ui/download-file bridge when host supports downloadFile');
  });
}
