#!/usr/bin/env node
/** node tools/build.mjs [--check] [--out-dir <directory>] */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIONS, ACTION_ALIASES, VERSION, cliHelp } from '../lib/interface.mjs';
import { buildSite } from './site.mjs';
import { TOOLS, REQUIRED_ALTERNATIVES } from '../lib/mcp_tools.mjs';
import { examples } from '../test/tool_behavior.mjs';
import { buildZipBuffer, readZipEntries } from '../lib/xmind_codec.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const check = process.argv.includes('--check');
const arg = process.argv.indexOf('--out-dir');
const out = arg >= 0 ? resolve(process.argv[arg + 1]) : join(root, 'dist');
const source = path => readFileSync(join(root, path), 'utf8');
const sync = (file, data) => {
  if (existsSync(join(root, file)) && source(file) === data) return;
  if (check) throw new Error(`${file} is out of sync. Run node tools/build.mjs.`);
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), data);
};

const manifest = JSON.parse(source('plugin.json'));
assert.equal(manifest.version, VERSION);
// Keep a conventional Node project manifest for tooling. This directory is
// installed from the Git repository, never published to a package registry.
sync('package.json', JSON.stringify({
  name: 'antigravity-xmind', version: VERSION, private: true,
  description: manifest.description, homepage: manifest.homepage, author: manifest.author,
  repository: manifest.repository, license: 'MIT', engines: { node: '^20.15.0 || >=22.2.0' },
  scripts: { build: 'node tools/build.mjs', test: 'node test/run_tests.mjs' },
}, null, 2) + '\n');
const side = 'sidecars/xmind_viewer/ui.html', global = 'ui/viewer.html';
const thai = readFileSync(join(root, 'assets/fonts/NotoSansThai.woff2')).toString('base64');
const fontCss = `@font-face{font-family:"Xmind Thai";font-style:normal;font-weight:100 900;unicode-range:U+0E01-0E5B;src:url(data:font/woff2;base64,${thai}) format("woff2")}`;
const shared = [
  ...['workbook', 'text_layout'].map(name => source('lib/' + name + '.mjs').trimEnd()),
  `const THAI_FONT_CSS = ${JSON.stringify(fontCss)};`,
  `const THAI_FONT_LICENSE = ${JSON.stringify(source('assets/fonts/OFL.txt'))};`,
].join('\n\n').replace(/^export /gm, '')
  .split('\n').map(line => line ? '  ' + line : '').join('\n');
const html = source(side).replace(/(  \/\/ BEGIN shared workbook helpers\n)[\s\S]*?(  \/\/ END shared workbook helpers)/,
  (_, start, end) => start + shared + '\n' + end);
assert.ok(html.includes(shared));
sync(side, html);
// The existing global app contains its own bundled MCP SDK and transport.
// Everything outside that script is generated from the side pane.
const bridge = source(global).match(/<script>[\s\S]*?<\/script>/)?.[0]
  .replace(/name:"Xmind Viewer",version:"[^"]+"/, `name:"Xmind Viewer",version:"${VERSION}"`);
assert.ok(bridge?.includes('app_save_xmind') && bridge.includes(`version:"${VERSION}"`));
sync(global, html.replace('<script src="/preload.js"></script>', () => bridge));

const code = str => '`' + str + '`';
const actions = [
  '   <!-- BEGIN actions -->',
  '   - Supported actions include ' + ACTIONS.map(code).join(', ') + '.',
  '   - Aliases include ' + Object.entries(ACTION_ALIASES).map(([a, b]) => code(a) + ' for ' + code(b)).join(', ') + '.',
  '   <!-- END actions -->',
].join('\n');
let skill = source('skill/SKILL.md').replace(/   <!-- BEGIN actions -->[\s\S]*?   <!-- END actions -->/, () => actions);
skill = skill.replace(/version: "[^"]+"/, `version: "${VERSION}"`).replace(/v\d+\.\d+\.\d+/, 'v' + VERSION);
const reference = cliHelp();
const formats = Object.entries(reference.export_formats)
  .map(([name, [ext, detail]]) => `| ${code(name)} | ${code(ext)} | ${detail} |`).join('\n');
const help = '### Export formats\n\n| Format | File | Retained fields and limits |\n| --- | --- | --- |\n' +
  formats + '\n\n## Command reference\n\n' + Object.entries(reference.commands)
  .map(([name, flags]) => '- ' + code(name + ' ' + flags)).join('\n');
skill = skill.split('<!-- BEGIN CLI reference -->')[0].trimEnd() + '\n\n<!-- BEGIN CLI reference -->\n' + help + '\n<!-- END CLI reference -->\n';
assert.ok(skill.includes(actions));
sync('skill/SKILL.md', skill);

// The plugin skill's argument table comes from the schema returned by tools/list.
const publicTools = TOOLS.filter(t => !t.name.startsWith('app_'));
const pluginDoc = [
  '## Public MCP tools (' + publicTools.length + ' in ' + code('xmind_mcp') + ')',
  '',
  '| Tool | Required arguments | Optional arguments |',
  '| --- | --- | --- |',
  ...publicTools.map(({name, inputSchema: { properties, required = [] }}) => {
    const alternatives = REQUIRED_ALTERNATIVES[name] || [];
    const needed = [...required.map(code), alternatives.map(code).join(' or ')].filter(Boolean);
    const optional = Object.keys(properties).filter(key => !required.includes(key) && !alternatives.includes(key));
    return `| ${code(name)} | ${needed.join(', ') || '—'} | ${optional.map(code).join(', ') || '—'} |`;
  }),
  '',
  'Create requires a nonblank title or named sheets. Supply ' + code('source_filepath') + ' (or legacy ' + code('source_file') + ') for conversion. For a diff, supply a target file or a Git reference. Search accepts one file or one directory and defaults to the working directory.',
  '',
  '### Update actions', '',
  actions.replace(/^   /gm, ''),
  '',
  '### Export formats', '',
  '| Format | File | Retained fields and limits |', '| --- | --- | --- |', formats,
].join('\n');
const pluginSkill = 'skills/xmind/SKILL.md';
const pluginText = source(pluginSkill)
  .replace(/v\d+\.\d+\.\d+/, 'v' + VERSION)
  .replace(/<!-- BEGIN MCP reference -->[\s\S]*?<!-- END MCP reference -->/,
    () => '<!-- BEGIN MCP reference -->\n' + pluginDoc + '\n<!-- END MCP reference -->');
assert.ok(pluginText.includes(pluginDoc));
sync(pluginSkill, pluginText);
for (const tone of ['light', 'dark']) {
  for (const asset of ['hero-en', 'hero-zh', 'preview']) {
    const file = `assets/${asset}-${tone}.svg`;
    const svg = source(file).replace(/\bv\d+\.\d+(?:\.\d+)?(?= · 双语引擎|<\/text>)/g, 'v' + VERSION);
    assert.ok(svg.includes('v' + VERSION), file);
    sync(file, svg);
  }
}

// Build a reviewable index from the same examples exercised over stdio. Source
// links move with the actual registration and regression lines on every build.
const registrationSource = source('lib/mcp_tools.mjs');
const testSource = source('test/tool_behavior.mjs');
const failureSource = source('test/guardrails.mjs');
const lineOf = (text, fragment) => {
  const at = text.indexOf(fragment);
  assert.ok(at >= 0, 'Missing source reference ' + fragment);
  return text.slice(0, at).split('\n').length;
};
assert.deepEqual(Object.keys(examples), TOOLS.map(t => t.name));
const behavior = [
  '# MCP tool behavior · 工具行为',
  '',
  `Antigravity Xmind v${VERSION} · [English guide](README.md) · [中文指南](README.zh-CN.md) · [Privacy](PRIVACY.md)`,
  '',
  'Each row describes one tested call. The tool name links to its complete schema and handler. The two test links show the successful call and an error case. The suite compares workspace bytes before and after each successful call and records fetch destinations with a local stub.',
  '',
  '每行对应一次实测。点击工具名可查看完整参数与处理函数，测试链接分别指向成功和失败用例。测试核对工作区的文件内容变化，并用本地模拟服务记录请求目标。',
  '',
  '## Side effects · 文件与网络',
  '',
  '| Tool · 工具 | Example parameters · 示例参数 | Operation · 操作 | Files created or changed · 文件变化 | Remote host · 远程域名 | Tests · 测试 |',
  '| --- | --- | --- | --- | --- | --- |',
  ...TOOLS.map(({name}) => {
    const { args, en, zh, writes, host } = examples[name];
    const sourceLink = './lib/mcp_tools.mjs#L' + lineOf(registrationSource, `server.registerTool('${name}'`);
    const success = './test/tool_behavior.mjs#L' + lineOf(testSource, `  ${name}: example(`);
    const failure = './test/guardrails.mjs#L' + lineOf(failureSource, `    ${name}: [`);
    return `| [${code(name)}](${sourceLink}) | ${Object.keys(args).map(code).join(', ')} | ${en} · ${zh} | ${writes.map(code).join(', ') || '—'} | ${host ? code(host) : '—'} | [OK](${success}) · [Error](${failure}) |`;
  }),
  '',
  '## Other modes · 其他模式',
  '',
  '- ' + code('state/viewer_state.json') + ' uses the test data directory. Reading or analyzing a map may update history. ' + code('app_get_initial_state') + ' can also load a map. Polling alone leaves history unchanged.',
  '- These examples use copies. An update can edit in place. Creating a replacement requires explicit overwrite permission. An export may return text without writing. Image extraction can save files when given an output directory.',
  '- Only plugin translation without a dictionary can contact Google directly. A supplied dictionary never falls back to the network. Git comparisons use a local Git process and its configuration. The Agensi URL is a [website link](./tools/site.mjs#L' + lineOf(source('tools/site.mjs'), 'href="${toolkit}"') + ').',
  '',
  '- 测试目录中的 ' + code('state/viewer_state.json') + ' 保存查看器偏好和历史。读取或分析导图可更新历史，单独轮询不会。加载初始导图时可以更新历史。',
  '- 更新可以原地保存。创建时替换已有文件需明确授权。导出可以只返回文本，提取图片时指定输出目录可以写入文件。',
  '- 插件未提供翻译词典时才可能直接请求 Google。独立技能始终使用离线词典。Git 对比依赖本机 Git 及其配置。Agensi 地址是项目网页上的链接。',
  '',
  '## Reproduce · 复验',
  '',
  '```sh',
  'node tools/build.mjs --check',
  'node test/run_tests.mjs',
  '```',
  '',
].join('\n');
sync('TOOL_BEHAVIOR.md', behavior);

buildSite(source, sync);

const name = 'xmind-mindmap';
const files = {
  [name + '/LICENSE']: source('LICENSE'),
  [name + '/PRIVACY.md']: source('PRIVACY.md'),
  [name + '/SECURITY.md']: source('SECURITY.md'),
  [name + '/SKILL.md']: skill,
  [name + '/scripts/xmind_cli.mjs']: source('skill/scripts/xmind_cli.mjs'),
};
for (const module of ['analyzer', 'commands', 'converters', 'files', 'interface', 'state_store', 'workbook', 'xmind_codec']) {
  files[`${name}/scripts/${module}.mjs`] = source(`lib/${module}.mjs`);
}
const bytes = buildZipBuffer(files, { modifiedAt: new Date(2000, 0, 1) });
mkdirSync(out, { recursive: true });
const archive = join(out, name + '.zip');
writeFileSync(archive, bytes);
const unpacked = readZipEntries(readFileSync(archive));
assert.equal(unpacked.size, Object.keys(files).length);
for (const [key, value] of unpacked) {
  assert.deepEqual(value, Buffer.from(files[key]));
  const path = join(out, key);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value, { mode: key.endsWith('/xmind_cli.mjs') ? 0o755 : 0o644 });
}
console.log(`Built and verified ${name} v${VERSION} · ${unpacked.size} files · ${bytes.length} bytes`);
