/** Shared, UI-independent command implementations. Paths are resolved once. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, resolve, join } from 'node:path';
import { analyzeSheetsStructure, applyTopicOperations, diffSheets, extractSubtreeTopic, searchSheetsNodes } from './analyzer.mjs';
import { convertFileToSheets, exportSheets, exportSheetsToXlsxBuffer } from './converters.mjs';
import { atomicWriteFileSync, canonicalPath, checkVersion, expandUserPath, interruptedDraft, planOutput, recoverInterruptedDraft, sameFile, samePathAlias } from './files.mjs';
import { FORMATS, FORMAT_ALIASES, FORMAT_WARNING, invalidArgument } from './interface.mjs';
import { isUnsafeDefaultScanDir, resolveDefaultOutputDir, scanDirForXmind } from './state_store.mjs';
import { checkedIndex } from './workbook.mjs';
import {
  buildXmindTheme, newId, normalizeRelationships, normalizeStructureClass, normalizeTopicInput,
  readXmindFile, stripInternalTopicMeta, writeXmindFile,
} from './xmind_codec.mjs';

export function userPath(raw) {
  const value = expandUserPath(raw);
  if (!value || typeof raw !== 'string') throw new Error('A file path is required.');
  return resolve(value);
}

export function safeName(title) {
  const cleaned = String(title || '').trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_');
  // Leave room for extensions, counter suffixes and the longest export preset
  // on filesystems with a 255-byte component limit. Keep emoji clusters intact.
  let name = '';
  for (const { segment } of new Intl.Segmenter('en').segment(cleaned)) {
    if (name.length + segment.length > 96 || Buffer.byteLength(name + segment) > 210) break;
    name += segment;
  }
  name = name.replace(/[. ]+$/g, '');
  if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name)) name = '_' + name;
  return name || 'mindmap';
}

export function mapPath(raw, title, dir = process.cwd()) {
  if (raw === undefined || raw === null) return join(dir, safeName(title) + '.xmind');
  if (!expandUserPath(raw)) throw new Error('The output path is empty.');
  const candidate = resolve(dir, expandUserPath(raw));
  return extname(candidate).toLowerCase() === '.xmind' ? candidate : candidate + '.xmind';
}

const stem = path => basename(path, extname(path));
const decode = json => typeof json === 'string' ? JSON.parse(json.replace(/^\uFEFF/, '')) : json;
function fileInfo(path, stats) {
  return { file_path: path, absolute_path: path, filename: basename(path), ...stats, stats };
}

function structure(raw) {
  const value = normalizeStructureClass(raw);
  if (raw && !value) throw new Error(`Unknown structure: ${raw}`);
  return value;
}

function creationTitle(value, field) {
  if (typeof value !== 'string' || !value.trim()) {
    throw invalidArgument(`${field} must be nonblank text. Provide a title or named sheets.`);
  }
  return value.trim();
}

function creationData(raw, field) {
  try { return decode(raw); }
  catch { throw invalidArgument(`Invalid JSON in ${field}.`); }
}

// Archive readers tolerate incomplete legacy topics. Creation is stricter:
// never silently turn a malformed member into an unnamed replacement topic.
function checkTopics(topics) {
  const pending = [...topics];
  while (pending.length) {
    const node = pending.pop();
    if (typeof node === 'string' && node.trim() || Number.isFinite(node)) continue;
    if (!node || typeof node !== 'object' || Array.isArray(node) || !Object.keys(node).length) {
      throw invalidArgument('Invalid topic. Provide text or a topic object.');
    }
    for (const key of ['children', 'topics', 'subtopics', 'nodes', 'items']) {
      if (!Object.hasOwn(node, key)) continue;
      const children = node[key];
      if (key === 'children' && children && typeof children === 'object' && !Array.isArray(children)) {
        for (const group of ['attached', 'detached']) {
          if (!Object.hasOwn(children, group)) continue;
          if (!Array.isArray(children[group])) throw invalidArgument(`children.${group} must be an array.`);
          for (const child of children[group]) pending.push(child);
        }
      } else {
        if (!Array.isArray(children)) throw invalidArgument(`${key} must be an array.`);
        for (const child of children) pending.push(child);
      }
    }
  }
}

export function validateNewSheet(sheet, index) {
  if (!sheet || typeof sheet !== 'object' || Array.isArray(sheet)) throw invalidArgument(`Invalid sheet ${index}.`);
  const hasRoot = Object.hasOwn(sheet, 'rootTopic');
  const raw = hasRoot ? sheet.rootTopic : sheet;
  const name = typeof raw === 'string' ? raw : raw?.title ?? raw?.name ?? raw?.text;
  const title = creationTitle(name, `sheets_json[${index}].rootTopic.title`);
  checkTopics([raw]);
  const sheetTitle = sheet.title === undefined ? `Sheet ${index + 1}` : creationTitle(sheet.title, `sheets_json[${index}].title`);
  return { raw, hasRoot, rootTitle: title, sheetTitle };
}

function creationRelationships(raw) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw invalidArgument('relationships_json requires an array.');
  const relationships = normalizeRelationships(raw);
  if (relationships.length !== raw.length) throw invalidArgument('Each relationship requires two topic IDs.');
  return relationships;
}

export function createMap(args, dir) {
  const multi = args.sheets_json !== undefined;
  let title = args.title === undefined && multi ? undefined : creationTitle(args.title, 'title');
  const layout = structure(args.structure_class);
  let sheets;
  if (multi) {
    if (args.topics_json !== undefined || args.relationships_json !== undefined) {
      throw invalidArgument('Supply sheets_json or topics_json with optional relationships_json.');
    }
    const input = creationData(args.sheets_json, 'sheets_json');
    if (!Array.isArray(input) || !input.length) throw invalidArgument('sheets_json requires a non-empty array.');
    sheets = input.map((s, i) => {
      const { raw, hasRoot, rootTitle, sheetTitle } = validateNewSheet(s, i);
      const rootTopic = normalizeTopicInput(raw, rootTitle);
      if (!hasRoot) rootTopic.id = newId();
      const sc = structure(s.structure_class || layout);
      if (!rootTopic.structureClass && sc) rootTopic.structureClass = sc;
      return {
        id: String(s.id || newId()),
        title: sheetTitle,
        rootTopic,
        theme: buildXmindTheme(s.theme === undefined ? args.theme : s.theme),
        relationships: creationRelationships(s.relationships),
      };
    });
    title ??= sheets[0].rootTopic.title.trim();
  } else {
    const parsed = args.topics_json === undefined ? [] : creationData(args.topics_json, 'topics_json');
    if (!parsed || typeof parsed !== 'object') throw invalidArgument('topics_json requires a topic object or array.');
    const children = Array.isArray(parsed) ? parsed : [parsed];
    checkTopics(children);
    const root = !Array.isArray(parsed) && String(parsed.title || '').trim() === title &&
      ['children','topics','subtopics','nodes','items'].some(key => parsed[key] != null);
    const rootTopic = normalizeTopicInput(root ? parsed : { title, children }, title);
    if (!rootTopic.structureClass && layout) rootTopic.structureClass = layout;
    const relationships = creationRelationships(creationData(args.relationships_json, 'relationships_json'));
    sheets = [{
      id: newId(), title: String(args.sheet_title || (/[\u4e00-\u9fff]/.test(title) ? '画布 1' : 'Sheet 1')),
      rootTopic, theme: buildXmindTheme(args.theme), relationships,
    }];
  }

  // Validate all sheets before checking or allocating the destination. Version
  // matching supplements overwrite consent. The writer checks again at commit.
  if (args.expected_version !== undefined && (!args.output_path || args.overwrite !== true || !args.expected_version)) {
    throw invalidArgument('expected_version requires an explicit output path, overwrite and a nonempty file version.');
  }
  const plan = planOutput(mapPath(args.output_path, title, dir), { automatic: !args.output_path, overwrite: args.overwrite });
  if (args.expected_version !== undefined) checkVersion(plan.path, args.expected_version, plan.expectedVersion);
  const stats = writeXmindFile(plan.path, sheets, { ...plan, archiveEntries: new Map() });
  return { ...fileInfo(plan.path, stats), title };
}

export function convertMap(args, dir) {
  const source = userPath(args.source_filepath ?? args.source_file);
  const output = args.output_filepath ?? args.output_file;
  const plan = planOutput(mapPath(output, stem(source), dir ?? dirname(source)), {
    automatic: !output, inputs: [source], overwrite: args.overwrite,
  });
  const sheets = convertFileToSheets(source);
  const stats = writeXmindFile(plan.path, sheets, { ...plan, archiveEntries: new Map() });
  return { ...fileInfo(plan.path, stats), source_filepath: source,
    warnings: ['Imports preserve supported document fields only. Keep the source for formulas, formatting, attachments and unsupported metadata.'] };
}

export function publicSheet(sheet, { include_notes = true, max_depth = Infinity } = {}) {
  function visit(node, depth) {
    if (!include_notes) {
      delete node.notes;
      for (const c of node.callouts || []) delete c.notes;
    }
    if (depth >= max_depth && node.children.length) {
      node.truncated_children_count = node.children.length;
      node.children = [];
    } else for (const child of node.children) visit(child, depth + 1);
    return node;
  }
  return {
    id: sheet.id, title: sheet.title, rootTopic: visit(stripInternalTopicMeta(sheet.rootTopic), 0),
    ...(sheet.theme ? { theme: sheet.theme } : {}),
    ...(sheet.relationships?.length ? { relationships: sheet.relationships.map(({ _extra, ...r }) => r) } : {}),
  };
}

export function readMap(args) {
  const path = userPath(args.file_path);
  const book = readXmindFile(path);
  const { sourceFormat, fileSize, sheets, stats, activeSheetIndex } = book;
  if (args.max_depth !== undefined) checkedIndex(args.max_depth, Number.MAX_SAFE_INTEGER, 'max_depth');
  const index = args.sheet_index === undefined ? 0 : checkedIndex(args.sheet_index, sheets.length);
  const draft = interruptedDraft(path);
  const common = {
    ...(draft ? { interrupted_draft: draft } : {}),
    format: 'xmind', source_format: sourceFormat, file_path: path, filename: basename(path), file_size: fileSize,
    file_version: book.fileVersion, active_sheet: activeSheetIndex, stats,
    sheet_summaries: sheets.map((s, i) => ({ index: i, id: s.id, title: s.title })),
  };
  if (args.subtree_id || args.subtree_path) {
    const selected = sheets[index];
    const zoom = extractSubtreeTopic(selected.rootTopic, { subtreeId: args.subtree_id, subtreePath: args.subtree_path });
    return { ...common, zoomed_subtree: true, sheet_index: index, sheet_title: selected.title,
      ancestor_path: zoom.ancestor_path, parent_id: zoom.parent_id,
      structure: publicSheet({ rootTopic: zoom.node }, args).rootTopic };
  }
  const selected = (args.sheet_index === undefined ? sheets : [sheets[index]]).map(s => publicSheet(s, args));
  return { ...common, ...(selected.length === 1 ? { structure: selected[0].rootTopic } : {}), sheets: selected };
}

export function recoverMap(args) {
  const source = userPath(args.file_path);
  if (!args.expected_version || !args.recover_draft || args.overwrite || args.output_path || args.cleanup_unreferenced ||
      args.dry_run || args.save_copy || args.create_new || extname(source).toLowerCase() !== '.xmind') {
    throw invalidArgument('Recover a draft separately with its ID, original file and current expected_version.');
  }
  checkVersion(source, args.expected_version);
  const recovery = recoverInterruptedDraft(source, args.recover_draft);
  return { ...recovery, filename: basename(recovery.file_path), recovery, source_filepath: source };
}

export function updateMap(args, dir) {
  if (args.recover_draft !== undefined) {
    const ops = decode(args.operations_json);
    if (!Array.isArray(ops) || ops.length) throw invalidArgument('Draft recovery needs an empty operations array.');
    return recoverMap(args);
  }
  const source = userPath(args.file_path);
  const { sheets, archiveEntries, fileVersion } = readXmindFile(source, { retainArchive: true });
  if (args.expected_version !== undefined) checkVersion(source, args.expected_version, fileVersion);
  const output = args.output_path == null ? source : mapPath(args.output_path, '', dir);
  const plan = samePathAlias(output, source) ? { path: source, expectedVersion: fileVersion }
    : planOutput(output, { inputs: [source], overwrite: args.overwrite });
  const applied_operations = applyTopicOperations(sheets, decode(args.operations_json), args.sheet_index);
  const stats = writeXmindFile(plan.path, sheets, {
    ...plan, archiveEntries, cleanupUnreferenced: args.cleanup_unreferenced, dryRun: args.dry_run,
  });
  if (args.dry_run) return { dry_run: true, file_path: source, file_version: fileVersion, stats, applied_operations };
  return { ...fileInfo(plan.path, stats), applied_operations };
}

export function analyzeMap(args) {
  const path = userPath(args.file_path);
  return { file_path: path, filename: basename(path), ...analyzeSheetsStructure(readXmindFile(path).sheets, args.lang) };
}

function gitBase(rawPath, revision) {
  if (!/^[A-Za-z0-9._/~^-]+$/.test(revision) || revision.startsWith('-')) throw new Error('Invalid git_ref.');
  const path = canonicalPath(rawPath);
  const cwd = dirname(path);
  const git = (...argv) => {
    try {
      return execFileSync('git', ['-C', cwd, ...argv], {
        stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 100 * 1024 * 1024,
      });
    } catch (err) {
      const stderr = err?.stderr ? err.stderr.toString('utf8') : '';
      if (err?.code === 'ENOENT' || /xcode-select:\s*note:\s*no developer tools|xcrun:\s*error:\s*invalid active developer path/i.test(stderr)) {
        throw Object.assign(
          new Error('Git is unavailable (on macOS run `xcode-select --install`, or compare two .xmind files with `target_file_path`).'),
          { code: 'GIT_UNAVAILABLE' }
        );
      }
      throw err;
    }
  };
  const prefix = git('rev-parse', '--show-prefix').toString('utf8').replace(/\r?\n$/, '');
  const relPath = prefix + basename(path);
  let label = `${revision}:${relPath}`;
  let bytes;
  try {
    bytes = git('show', label);
  } catch (err) {
    for (const form of ['NFC', 'NFD']) {
      const candidate = `${revision}:${relPath.normalize(form)}`;
      if (candidate === label) continue;
      try { bytes = git('show', candidate); label = candidate; break; } catch {}
    }
    if (!bytes) {
      try {
        const treeArgs = ['ls-tree', '--name-only', revision, ...(prefix ? [prefix] : [])];
        const names = git(...treeArgs).toString('utf8').split(/\r?\n/).filter(Boolean);
        const want = relPath.normalize('NFC').toLowerCase();
        const hit = names.find(n => n.normalize('NFC').toLowerCase() === want);
        if (hit) {
          bytes = git('show', `${revision}:${hit}`);
          label = `${revision}:${hit}`;
        }
      } catch {}
    }
    if (!bytes) throw err;
  }
  const tmp = mkdtempSync(join(tmpdir(), 'xmind-git-diff-'));
  try {
    const snapshot = join(tmp, 'revision.xmind');
    writeFileSync(snapshot, bytes);
    return { label, sheets: readXmindFile(snapshot).sheets };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

export function diffMaps(args, dir) {
  const base = userPath(args.base_file_path);
  if (!args.git_ref && !args.target_file_path) throw new Error('A target file or git_ref is required.');
  const path = userPath(args.target_file_path ?? base);
  const plan = args.output_diff_path ? planOutput(mapPath(args.output_diff_path, 'diff_review', dir), {
    inputs: [base, path], overwrite: args.overwrite,
  }) : null;
  const before = args.git_ref ? gitBase(base, args.git_ref) : { label: base, sheets: readXmindFile(base).sheets };
  const target = readXmindFile(path, { retainArchive: !!plan });
  const { diff_sheets, ...report } = diffSheets(before.sheets, target.sheets, {
    lang: args.lang || 'auto', buildDiffSheets: !!plan,
  });
  if (plan) {
    const { recovery } = writeXmindFile(plan.path, diff_sheets, { ...plan, archiveEntries: target.archiveEntries });
    if (recovery) report.recovery = recovery;
  }
  return { base: before.label, target: path, ...report,
    ...(plan ? { output_diff_path: plan.path, filename: basename(plan.path) } : {}) };
}

function inventory(raw, depth = 4, pattern = '') {
  const directory = userPath(raw);
  if (!statSync(directory).isDirectory()) throw new Error(`Not a directory: ${directory}`);
  const errors = [], skipped = [];
  const maxDepth = checkedIndex(depth, 101, 'Directory depth');
  const files = scanDirForXmind(directory, { maxDepth, pattern, limit: Infinity, errors, skipped });
  return { directory, files, errors, skipped_directories: skipped.length, files_truncated: skipped.length > 0, scan_depth: maxDepth };
}

function defaultInventory(explicitDir, fallbackDir, depth = 4, pattern = '') {
  if (explicitDir != null) return inventory(explicitDir, depth, pattern);
  if (!isUnsafeDefaultScanDir(fallbackDir)) return inventory(fallbackDir, depth, pattern);
  const safeDefault = resolveDefaultOutputDir();
  const maxDepth = checkedIndex(depth, 101, 'Directory depth');
  if (!existsSync(safeDefault)) {
    return { directory: safeDefault, files: [], errors: [], skipped_directories: 0, files_truncated: false, scan_depth: maxDepth };
  }
  return inventory(safeDefault, depth, pattern);
}

function page(args) {
  const limit = checkedIndex(args.limit ?? 100, 501, 'limit');
  if (!limit) throw new Error('limit must be between 1 and 500.');
  return { limit, offset: checkedIndex(args.offset ?? 0, Number.MAX_SAFE_INTEGER, 'offset') };
}

export function listMaps(args, dir = process.cwd()) {
  const { files: all, ...info } = defaultInventory(args.directory, dir, args.recursive === false ? 0 : args.max_depth, args.pattern);
  const { limit, offset } = page(args);
  const files = all.slice(offset, offset + limit).map(file => ({ ...file, mtime_ms: file.mtimeMs }));
  return { ...info, total_files: all.length, count: files.length, files, limit, offset, truncated: all.length > offset + files.length };
}

export function searchMaps(args, dir = process.cwd()) {
  const { file_path, directory, scan_depth, sheet_index, ...filter } = args;
  if (file_path && directory) throw new Error('Choose a file or a directory for search.');
  const { limit, offset } = page(args);
  // Compile the regex before scanning. An empty directory cannot turn bad input into a success.
  searchSheetsNodes([], filter);
  if (sheet_index !== undefined) checkedIndex(sheet_index, Number.MAX_SAFE_INTEGER);
  const { files, ...info } = file_path
    ? { files: [{ path: userPath(file_path) }], errors: [], files_truncated: false }
    : defaultInventory(directory, dir, scan_depth);
  const matches = [];
  let total = 0, scanned = 0;
  for (const { path } of files) {
    try {
      const result = searchSheetsNodes(readXmindFile(path).sheets, {
        ...filter, sheet_index, limit: Math.max(1, limit - matches.length), offset: Math.max(0, offset - total),
      }, { file_path: path, filename: basename(path) });
      if (matches.length < limit) matches.push(...result.matches);
      total += result.total_matched;
      scanned++;
    } catch (err) {
      if (file_path) throw err;
      info.errors.push({ file_path: path, message: err.message });
    }
  }
  return { ...info, files_searched: scanned, files_skipped: files.length - scanned, total_files: files.length,
    total_matched: total, returned_count: matches.length, truncated: total > offset + matches.length, limit, offset, matches };
}

export function exportMap(args, uiSheets = null) {
  const source = userPath(args.file_path);
  const raw = String(args.format ?? 'markdown').trim().toLowerCase();
  const format = Object.hasOwn(FORMAT_ALIASES, raw) ? FORMAT_ALIASES[raw] : raw;
  if (!Object.hasOwn(FORMATS, format)) throw new Error(`Unsupported export format: ${raw}`);
  const [extension, description, mode, suffix] = FORMATS[format];
  const { sheets, stats } = uiSheets ? { sheets: uiSheets } : readXmindFile(source);
  const selected = args.sheet_index === undefined ? sheets : [sheets[checkedIndex(args.sheet_index, sheets.length)]];
  let plan;
  if (args.output_filepath != null || mode) {
    const automatic = args.output_filepath == null;
    let path = automatic ? join(dirname(source), safeName(stem(source)) + suffix + extension) : userPath(args.output_filepath);
    if (sameFile(path, source)) throw new Error('Cannot export over the source workbook.');
    if (!extname(path)) path += extension;
    const ext = extname(path).toLowerCase();
    if (ext !== extension && !(format === 'mermaid' && ext === '.mermaid') && !(format === 'markdown' && ext === '.markdown')) {
      throw new Error(`Expected a ${extension} file for ${format}.`);
    }
    plan = planOutput(path, { automatic, inputs: [source], overwrite: args.overwrite });
  }
  const info = {
    source_filepath: source, format, mode, output_filepath: plan?.path || null, stats,
    warnings: [description, FORMAT_WARNING],
  };
  if (args.dry_run) return { ...info, dry_run: true };
  const lang = args.lang ?? 'auto';
  const payload = mode ? exportSheetsToXlsxBuffer(selected, { mode, platform: mode, lang }) : exportSheets(selected, format, { lang });
  if (plan) atomicWriteFileSync(plan.path, payload, 'utf8', plan);
  return { ...info, ...(plan ? { filename: basename(plan.path) } : {}), file_size: Buffer.byteLength(payload),
    ...(!mode ? { content: payload } : {}) };
}

export function exportViewerSheet(args, sheets) {
  const type = ['metersphere', 'tapd'].includes(args.platform) ? args.platform : args.mode ?? 'hierarchy';
  const format = Object.keys(FORMATS).find(key => FORMATS[key][2] === type);
  if (!format) throw new Error(`Unknown Excel mode: ${type}`);
  return exportMap({ ...args, format, overwrite: false }, sheets);
}

export async function translateMap(args, remote = null, dir = undefined, signal) {
  signal?.throwIfAborted();
  const source = userPath(args.source_filepath);
  const lang = String(args.target_lang || 'en').trim();
  if (!/^[a-z0-9-]{1,30}$/i.test(lang)) throw new Error('Invalid target language code.');
  const local = args.translations_json !== undefined;
  if (!local && args.allow_network === false) {
    throw Object.assign(new Error('Network translation is disabled. Supply translations_json to translate locally.'),
      { code: 'LOCAL_DICTIONARY_REQUIRED' });
  }
  const title = `${stem(source)}_${local ? 'translated' : lang}`;
  const plan = planOutput(mapPath(args.output_filepath, title, args.output_filepath ? dir : dirname(source)),
    { automatic: !args.output_filepath, overwrite: args.overwrite });
  const { sheets, archiveEntries, fileVersion } = readXmindFile(source, { retainArchive: true });
  if (sameFile(plan.path, source)) {
    if (!samePathAlias(plan.path, source)) throw new Error('Specify the source path directly for in-place translation.');
    checkVersion(source, plan.expectedVersion, fileVersion);
  }
  const fields = [];
  const visit = node => {
    if (node.title) fields.push([node, 'title']);
    if (args.include_notes && node.notes) fields.push([node, 'notes']);
    (node.children || []).forEach(visit);
  };
  for (const s of sheets) {
    if (local && s.title) fields.push([s, 'title']);
    visit(s.rootTopic);
  }
  const unique = new Set(fields.map(([obj, key]) => obj[key]));
  let dict, failed_titles = 0, network_requests = 0, retry_count = 0;
  if (local) {
    dict = decode(args.translations_json);
    if (!dict || typeof dict !== 'object' || Array.isArray(dict) || Object.values(dict).some(v => typeof v !== 'string')) {
      throw new Error('Provide a JSON dictionary mapping old text to new text.');
    }
  } else {
    if (!remote) throw new Error('A translations dictionary is required.');
    const result = await remote([...unique], lang, {
      signal, maxRequests: args.max_requests, maxRetries: args.max_retries,
    });
    signal?.throwIfAborted();
    dict = Object.fromEntries(result.cache);
    failed_titles = result.failCount;
    network_requests = result.requests;
    retry_count = result.retries;
    if (failed_titles && plan.expectedVersion !== null) {
      throw Object.assign(new Error('Incomplete translation. The existing output was preserved. Retry or use a new file.'),
        { code: 'TRANSLATION_INCOMPLETE' });
    }
  }
  let replaced_topics = 0;
  for (const [obj, key] of fields) {
    if (!Object.hasOwn(dict, obj[key])) continue;
    if (key === 'title' && obj[key] !== dict[obj[key]] && obj.rootTopic === undefined) replaced_topics++;
    obj[key] = dict[obj[key]];
  }
  const stats = writeXmindFile(plan.path, sheets, { ...plan, archiveEntries });
  return { ...fileInfo(plan.path, stats), source_filepath: source, target_lang: local ? undefined : lang, replaced_topics,
    translation_mode: local ? 'dictionary' : 'google_translate', include_notes: args.include_notes === true,
    network_requests, retry_count, failed_titles,
    translated_unique_titles: [...unique].filter(t => Object.hasOwn(dict, t)).length };
}
