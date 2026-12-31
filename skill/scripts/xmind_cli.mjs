#!/usr/bin/env node
/** Standalone, offline xmind-mindmap CLI. MIT licensed. */
import { readFileSync } from 'node:fs';
import {
  analyzeMap, convertMap, createMap, diffMaps, exportMap, listMaps, readMap,
  searchMaps, translateMap, updateMap, userPath,
} from './commands.mjs';
import { CLI_OPTIONS, cliHelp, invalidArgument, toolError } from './interface.mjs';
import { extractXmindImages } from './xmind_codec.mjs';

const keys = {
  file: 'file_path', source: 'source_filepath', dir: 'directory', structure: 'structure_class',
  base: 'base_file_path', target: 'target_file_path', output_diff: 'output_diff_path',
  marker: 'markers', label: 'labels', regex: 'use_regex', ops_json: 'operations_json',
};
function parse(command, argv) {
  if (!Object.hasOwn(CLI_OPTIONS, command)) throw new Error(`Unknown command: ${command}`);
  const allowed = new Map(CLI_OPTIONS[command].split(' ').map(token => [token.replace(/[?#]$/, ''), token.at(-1)]));
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i].match(/^--([^=]+)(?:=([\s\S]*))?$/);
    if (!token || !allowed.has(token[1])) throw new Error(`Unsupported argument for ${command}: ${argv[i]}`);
    const [, key, inline] = token;
    const type = allowed.get(key);
    const next = argv[i+1];
    let value;
    if (inline !== undefined) {
      value = inline;
    } else if (type === '?') {
      value = next !== undefined && !next.startsWith('--') ? argv[++i] : undefined;
    } else {
      const nextFlag = next?.match(/^--([^=]+)(?:=[\s\S]*)?$/)?.[1];
      const isKnownOption = next === '--help' || (nextFlag !== undefined && allowed.has(nextFlag));
      value = next !== undefined && !isKnownOption ? argv[++i] : undefined;
    }
    let parsed = value;
    if (type === '?') {
      if (value !== undefined && !['true', 'false'].includes(value)) throw new Error(`--${key} expects true or false.`);
      parsed = value !== 'false';
    } else if (value === undefined || !value.trim()) {
      throw invalidArgument(`--${key} needs a value.`);
    } else if (type === '#') {
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) throw new Error(`Invalid --${key}: ${value}`);
      parsed = Number(value);
    }
    let name = key.replaceAll('-', '_');
    if (name.endsWith('_file')) {
      name = name.slice(0, -5) + '_json';
      parsed = readFileSync(userPath(value), 'utf8').replace(/^\uFEFF/, '');
    }
    if (name === 'output') {
      if (command === 'extract-images') name = 'output_dir';
      else name = ['create','update'].includes(command) ? 'output_path' : 'output_filepath';
    }
    name = keys[name] ?? name;
    if (Object.hasOwn(args, name)) throw new Error(`Duplicate argument: --${key}`);
    args[name] = parsed;
  }
  if (args.lang && !['auto', 'en', 'zh'].includes(args.lang)) throw new Error('Use --lang auto, en or zh.');
  return args;
}

async function run([command, ...flags]) {
  if (['--help', '-h', 'help', undefined].includes(command) || flags.includes('--help')) return cliHelp();
  if (command === 'extract_images') command = 'extract-images';
  const args = parse(command, flags);
  const commands = {
    analyze: analyzeMap, convert: convertMap, create: createMap, diff: diffMaps,
    export: exportMap, list: listMaps, read: readMap, search: searchMaps, update: updateMap,
    translate: translateMap,
    'extract-images': a => extractXmindImages(userPath(a.file_path), {
      outputDir: a.output_dir, includeUnreferenced: a.include_unreferenced, includeBase64: a.include_base64,
    }),
  };
  return { status: 'success', ...await commands[command](args) };
}

try {
  process.stdout.write(JSON.stringify(await run(process.argv.slice(2)), null, 2) + '\n');
} catch (err) {
  process.stderr.write(JSON.stringify(toolError(err)) + '\n');
  process.exitCode = 1;
}
