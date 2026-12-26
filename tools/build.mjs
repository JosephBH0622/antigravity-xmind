#!/usr/bin/env node
/** node tools/build.mjs [--check] [--out-dir <directory>] */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIONS, ACTION_ALIASES, VERSION, cliHelp } from '../lib/interface.mjs';
import { buildSite } from './site.mjs';
import { TOOLS } from '../lib/mcp_tools.mjs';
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

assert.equal(JSON.parse(source('plugin.json')).version, VERSION);
const side = 'sidecars/xmind_viewer/ui.html', global = 'ui/viewer.html';
const shared = ['workbook', 'text_layout'].map(name => source('lib/' + name + '.mjs').trimEnd()).join('\n\n').replace(/^export /gm, '')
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
    const optional = Object.keys(properties).filter(key => !required.includes(key));
    return `| ${code(name)} | ${required.map(code).join(', ') || '—'} | ${optional.map(code).join(', ') || '—'} |`;
  }),
  '',
  'Supply ' + code('source_filepath') + ' (or legacy ' + code('source_file') + ') for conversion. For a diff, supply a target file or a Git reference. Search accepts one file or one directory and defaults to the working directory.',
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
