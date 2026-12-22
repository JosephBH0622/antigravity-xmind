#!/usr/bin/env node
/**
 * @fileoverview Portable, zero-dependency Node.js MCP Server for Antigravity Xmind Plugin (v2.2.1).
 *
 * Implements MCP JSON-RPC 2.0 over STDIO (compatible with protocol revisions 2024-11-05 through 2026-07-28),
 * exposing 12 model tools, 5 MCP-App-only UI tools, and the `ui://xmind/viewer.html` MCP App resource.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  analyzeSheetsStructure,
  applyTopicOperations,
  diffSheets,
  extractSubtreeTopic,
  searchSheetsNodes,
} from '../lib/analyzer.mjs';
import { convertFileToSheets, exportSheets, exportSheetsToXlsxBuffer } from '../lib/converters.mjs';
import { resolveDefaultOutputDir, scanDirForXmind, SharedViewerState } from '../lib/state_store.mjs';
import {
  atomicWriteFileSync,
  buildXmindTheme,
  expandUserPath,
  extractXmindImages,
  formatCodeJumpHref,
  getXmindRasterThumbnails,
  newId,
  normalizeRelationships,
  normalizeStructureClass,
  normalizeTopicInput,
  readXmindFile,
  stripInternalTopicMeta,
  writeXmindFile,
} from '../lib/xmind_codec.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolvePath(__dirname, '..');
const PLUGIN_VERSION = '2.2.1';
const APP_URI = 'ui://xmind/viewer.html';
const MAX_STDIO_FRAME_BYTES = 32 * 1024 * 1024;
const WIN_RESERVED_NAMES = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;

function parseCliArgs(argv) {
  let dataDir = '';
  let defaultOutputDir = '';
  let uiHtmlPath = join(PLUGIN_ROOT, 'ui', 'viewer.html');

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--data-dir=')) dataDir = arg.slice('--data-dir='.length);
    else if (arg === '--data-dir' && argv[i + 1]) dataDir = argv[++i];
    else if (arg.startsWith('--default-output-dir=')) defaultOutputDir = arg.slice('--default-output-dir='.length);
    else if (arg === '--default-output-dir' && argv[i + 1]) defaultOutputDir = argv[++i];
    else if (arg.startsWith('--ui-html=')) uiHtmlPath = arg.slice('--ui-html='.length);
    else if (arg === '--ui-html' && argv[i + 1]) uiHtmlPath = argv[++i];
  }
  return { dataDir, defaultOutputDir, uiHtmlPath };
}

const cliOpts = parseCliArgs(process.argv.slice(2));
const defaultOutDir = cliOpts.defaultOutputDir
  ? resolvePath(cliOpts.defaultOutputDir)
  : resolveDefaultOutputDir();
const store = new SharedViewerState({
  dataDir: cliOpts.dataDir,
  defaultOutputDir: defaultOutDir,
});

function sanitizeFilename(title) {
  let clean = String(title || 'mindmap')
    .trim()
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/[. ]+$/g, '')
    .slice(0, 96);
  if (!clean) clean = 'mindmap';
  if (WIN_RESERVED_NAMES.test(clean)) clean = `_${clean}`;
  return clean;
}

function resolveUserFilePath(rawPath) {
  const expanded = expandUserPath(rawPath);
  if (!expanded) throw new Error('File path cannot be empty.');
  return resolvePath(expanded);
}

function resolveOutputXmindPath(rawPath, fallbackTitle = 'mindmap') {
  if (rawPath && String(rawPath).trim()) {
    let p = expandUserPath(String(rawPath).trim());
    if (!isAbsolute(p)) p = join(defaultOutDir, p);
    if (extname(p).toLowerCase() !== '.xmind') p += '.xmind';
    return resolvePath(p);
  }
  return resolvePath(join(defaultOutDir, `${sanitizeFilename(fallbackTitle)}.xmind`));
}

function buildViewerStatePayload(targetFile = null, activeSheet = 0) {
  const { recentEntries, discovered } = store.collectFiles([process.cwd()]);
  const baseUi = {
    default_output_dir: defaultOutDir,
    recent_files: recentEntries,
    discovered_files: discovered,
    ui_lang: store.loadRaw().ui_lang || null,
  };

  const chosen = targetFile ? resolvePath(targetFile) : store.resolveTargetFile({ workspacePaths: [process.cwd()] });
  if (!chosen || !existsSync(chosen)) {
    const summary = {
      status: 'success',
      mode: 'welcome',
      message: 'Xmind Viewer ready (welcome view).',
      sidecar_link: 'sidecar://xmind/xmind_viewer/ui.html',
      recent_count: recentEntries.length,
    };
    return { summary, uiPayload: { ...baseUi, status: 'success', mode: 'welcome', sheets: [] } };
  }

  const { sheets, stats } = readXmindFile(chosen);
  const sheetIdx = Math.max(0, Math.min(Number(activeSheet) || 0, sheets.length - 1));
  store.recordFile(chosen, { activeSheet: sheetIdx });
  const refreshed = store.collectFiles([process.cwd()]);

  const summary = {
    status: 'success',
    mode: 'map',
    message: `Loaded "${basename(chosen)}" in Xmind Viewer.`,
    file_path: chosen,
    filename: basename(chosen),
    root_title: sheets[sheetIdx].rootTopic.title,
    stats,
    sidecar_link: 'sidecar://xmind/xmind_viewer/ui.html',
  };
  const uiPayload = {
    ...baseUi,
    recent_files: refreshed.recentEntries,
    status: 'success',
    mode: 'map',
    file_path: chosen,
    filename: basename(chosen),
    sheets: sheets.map((s) => ({
      id: s.id,
      title: s.title,
      rootTopic: stripInternalTopicMeta(s.rootTopic),
      ...(s.theme ? { theme: s.theme } : {}),
      ...(s.relationships?.length ? { relationships: s.relationships } : {}),
    })),
    thumbnails: getXmindRasterThumbnails(chosen),
    active_sheet: sheetIdx,
    stats,
  };
  return { summary, uiPayload };
}

async function translateSingleText(text, targetLang) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return { ok: true, value: text };
  const url =
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(trimmed)}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (Array.isArray(data?.[0])) {
        return { ok: true, value: data[0].map((seg) => seg?.[0] || '').join('') || text };
      }
      return { ok: true, value: text };
    } catch (err) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
      } else {
        return { ok: false, value: text, error: err instanceof Error ? err.message : String(err) };
      }
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, value: text };
}

async function translateSheetsConcurrently(sheets, targetLang, concurrency = 6) {
  const uniqueSet = new Set();
  const collect = (node) => {
    if (node?.title && String(node.title).trim()) uniqueSet.add(node.title);
    for (const ch of node?.children || []) collect(ch);
  };
  for (const s of sheets) if (s?.rootTopic) collect(s.rootTopic);

  const uniqueTitles = [...uniqueSet];
  const cache = new Map();
  let successCount = 0;
  let failCount = 0;
  let lastErr = '';
  let cursor = 0;

  async function worker() {
    while (cursor < uniqueTitles.length) {
      const idx = cursor++;
      const orig = uniqueTitles[idx];
      const res = await translateSingleText(orig, targetLang);
      cache.set(orig, res.value);
      if (res.ok) successCount++;
      else {
        failCount++;
        lastErr = res.error || 'network failure';
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, uniqueTitles.length) }, () => worker()));

  if (uniqueTitles.length > 0 && successCount === 0) {
    throw new Error(`Translation service unreachable (${lastErr}).`);
  }

  const applyTree = (node) => {
    if (cache.has(node.title)) node.title = cache.get(node.title);
    for (const ch of node.children || []) applyTree(ch);
  };
  for (const s of sheets) if (s?.rootTopic) applyTree(s.rootTopic);

  return { uniqueCount: uniqueTitles.length, successCount, failCount };
}

const PANE_META = {
  ui: {
    resourceUri: APP_URI,
    visibility: ['model', 'app'],
  },
  'com.google.antigravity/ui': {
    entrypoints: [{ type: 'global', title: 'Xmind Viewer' }],
  },
};

const APP_ONLY_META = {
  ui: {
    visibility: ['app'],
  },
};

const TOOLS = [
  {
    name: 'open_xmind_viewer',
    title: 'Xmind Viewer',
    description:
      'Open or activate an .xmind mind map in Antigravity’s built-in Xmind Viewer side pane (and full-page workspace). Always emit `[🧠 <filename.xmind>](sidecar://xmind/xmind_viewer/ui.html)` in your reply afterwards.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: {
          type: 'string',
          description: 'Optional absolute path to the .xmind file to display. Omit to open the most recent mind map.',
        },
        active_sheet: {
          type: 'integer',
          default: 0,
          description: 'Zero-based sheet index to display first.',
        },
      },
    },
    _meta: PANE_META,
  },
  {
    name: 'create_mind_map',
    title: 'Create Xmind Mind Map',
    description:
      'Create a standard .xmind mind map from a central `title` and `topics_json` (supporting `title`, `children`, `notes`, `labels`, `markers` like `priority-1`..`priority-4` / `task-done`, `href` or `code_file`+`code_line`, `image_path` to embed local PNG/JPEG/GIF/WebP images, `structure_class`, `callouts`, `boundaries`, `summaries`), optional `structure_class`, `theme`, `relationships_json`, or multi-sheet `sheets_json`. Automatically activates the file in Xmind Viewer.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Central root topic title.' },
        topics_json: {
          type: 'string',
          description:
            'JSON-encoded array of child topic objects: `[{"title":"Branch","notes":"...","labels":["Core"],"markers":["priority-1"],"code_file":"/abs/path.ts","code_line":42,"image_path":"/abs/diagram.png","callouts":[{"title":"Key!"}],"children":[...]}]`.',
        },
        structure_class: {
          type: 'string',
          description:
            'Optional root layout structure (`balanced`, `logic_right`, `org_down`, `fishbone`, `timeline`, `treetable`, or official `org.xmind.ui.*`).',
        },
        theme: {
          type: 'string',
          description: 'Optional visual theme preset (`classic`, `business`, `dark`, `morandi`, `rainbow`).',
        },
        relationships_json: {
          type: 'string',
          description:
            'Optional JSON array of cross-branch relationships on the sheet: `[{"end1Id":"id1","end2Id":"id2","title":"Depends on"}]`.',
        },
        output_path: {
          type: 'string',
          description: 'Recommended absolute output `.xmind` path (e.g., inside the active workspace).',
        },
        sheet_title: {
          type: 'string',
          description: 'Optional sheet tab name (defaults to "Sheet 1" / "画布 1").',
        },
        sheets_json: {
          type: 'string',
          description:
            'Optional JSON-encoded array of multi-sheet objects `[{"title":"Sheet 1","theme":"dark","rootTopic":{"title":"Root","structure_class":"fishbone","children":[...]},"relationships":[...]}]`.',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'read_xmind_file',
    title: 'Read Xmind File',
    description:
      'Read an .xmind file (modern Xmind Zen/2020+ or legacy Xmind 8) and return sheets, topic IDs, hierarchy, notes, labels, markers, images, callouts, layouts, relationships, and node statistics. Supports `max_depth` and `subtree_id` / `subtree_path` zoom for huge maps.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'Absolute path to the .xmind file.' },
        sheet_index: {
          type: 'integer',
          description: 'Optional zero-based sheet index if only one sheet should be returned.',
        },
        max_depth: {
          type: 'integer',
          description: 'Optional maximum depth to expand (useful for previewing 1,000+ node files).',
        },
        subtree_id: {
          type: 'string',
          description: 'Optional topic ID to zoom directly into a single subtree branch.',
        },
        subtree_path: {
          type: 'string',
          description: 'Optional `>` or `/` topic title path to zoom directly into a single subtree branch.',
        },
        include_notes: {
          type: 'boolean',
          default: true,
          description: 'Whether to include topic notes in the returned tree.',
        },
      },
      required: ['file_path'],
    },
  },
  {
    name: 'update_mind_map',
    title: 'Update Xmind Mind Map Incrementally',
    description:
      'Surgically or batch-modify topics & sheets in an existing .xmind file. Actions: `add_child`, `add_sibling`, `rename`, `set_notes`, `set_labels`, `set_markers`, `set_href` (or `code_file`+`code_line`), `attach_image`/`remove_image` (`image_path`), `set_structure` (`balanced`/`logic_right`/`org_down`/`fishbone`/`timeline`/`treetable`), `set_theme` (`classic`/`business`/`dark`/`morandi`/`rainbow`), `add_callout`/`remove_callout`/`clear_callouts`, `add_detached`, `move`, `reorder`, `add_relationship`/`remove_relationship`, `add_boundary`/`clear_boundaries`, `add_summary`/`clear_summaries`, `search_and_replace`, `batch_update`, `add_sheet`/`rename_sheet`/`delete_sheet`/`duplicate_sheet`, `delete`.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'Absolute path to the .xmind file to modify.' },
        output_path: {
          type: 'string',
          description: 'Optional output path if saving as a new copy; defaults to updating `file_path` in place.',
        },
        sheet_index: { type: 'integer', default: 0, description: 'Zero-based sheet index to edit.' },
        operations_json: {
          type: 'string',
          description:
            'JSON array of operations, e.g. `[{"action":"move","target_path":"Backlog > Auth","new_parent_path":"Sprint 1","index":0},{"action":"set_markers","target_path":"Sprint 1 > Auth","markers":["priority-1","task-done"]},{"action":"add_relationship","end1_path":"Sprint 1 > Auth","end2_path":"API > Gateway","title":"Validates JWT"}]`.',
        },
      },
      required: ['file_path', 'operations_json'],
    },
  },
  {
    name: 'analyze_mind_map',
    title: 'Analyze Xmind Structure',
    description:
      'Analyze node counts, depth distribution, branch balance, dense nodes (>9 direct children), and generate bilingual (`en` or `zh`) structural optimization recommendations.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'Absolute path to the .xmind file.' },
        lang: {
          type: 'string',
          enum: ['auto', 'en', 'zh'],
          default: 'auto',
          description: 'Language for structural suggestions (`auto`, `en`, or `zh`).',
        },
      },
      required: ['file_path'],
    },
  },
  {
    name: 'diff_mind_maps',
    title: 'Diff Two Xmind Mind Maps or Compare Against Git HEAD',
    description:
      'Structurally compare two .xmind versions (`base_file_path` vs `target_file_path`) or compare a tracked .xmind file against a Git revision (`git_ref`, e.g. `"HEAD"`). Detects Added, Removed, Moved, Renamed, and Metadata-Changed topics & relationships without noisy line-diff false positives, and optionally writes an annotated visual review .xmind (`output_diff_path`) activated in Xmind Viewer.',
    inputSchema: {
      type: 'object',
      properties: {
        base_file_path: {
          type: 'string',
          description: 'Absolute path to the baseline/older .xmind file (or the tracked .xmind file when using `git_ref`).',
        },
        target_file_path: {
          type: 'string',
          description: 'Absolute path to the newer/updated .xmind file (optional when `git_ref` is provided).',
        },
        git_ref: {
          type: 'string',
          description: 'Optional Git revision (e.g. `"HEAD"` or `"HEAD~1"`) to load the baseline .xmind from Git history.',
        },
        output_diff_path: {
          type: 'string',
          description: 'Optional output .xmind path to generate a visually annotated `[+新增]/[~修改]/[-已删]/[⇄迁移]` review mind map.',
        },
        lang: {
          type: 'string',
          enum: ['auto', 'en', 'zh'],
          default: 'auto',
        },
      },
      required: ['base_file_path'],
    },
  },
  {
    name: 'search_mind_map',
    title: 'Search Topics & Roll Up TODOs Across Xmind Mind Maps',
    description:
      'Search and filter nodes across a single .xmind file or an entire directory of .xmind files by keyword/regex (`title`, `notes`, `labels`, `href`, `callouts`), priority/task `markers`, `labels`, `todo_only` (unfinished actionable items), `has_code_link`, or `has_image`.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'Optional absolute path to a single .xmind file to search.' },
        directory: { type: 'string', description: 'Optional directory path to search across multiple .xmind files.' },
        query: { type: 'string', description: 'Optional keyword or regex pattern.' },
        use_regex: { type: 'boolean', default: false },
        case_sensitive: { type: 'boolean', default: false },
        markers: {
          type: 'array',
          items: { type: 'string' },
          description: 'Match topics carrying any of these marker IDs (e.g. `["priority-1", "flag-red"]`).',
        },
        labels: {
          type: 'array',
          items: { type: 'string' },
          description: 'Match topics carrying any of these labels.',
        },
        todo_only: {
          type: 'boolean',
          default: false,
          description: 'When true, returns unfinished actionable TODO/priority items.',
        },
        has_code_link: { type: 'boolean', description: 'Filter for nodes with `vscode://file/...` source links.' },
        has_image: { type: 'boolean', description: 'Filter for nodes with embedded images.' },
        min_depth: { type: 'integer' },
        max_depth: { type: 'integer' },
        limit: { type: 'integer', default: 100 },
      },
    },
  },
  {
    name: 'convert_to_xmind',
    title: 'Convert Document / PKM / QA Table to Xmind',
    description:
      'Convert 10 formats — Markdown (.md with local relative images), Plain Text (.txt), HTML (.html), Word (.docx), Excel (.xlsx) & CSV/TSV (.csv/.tsv with smart QA test-case & hierarchy header reconstruction), OPML 2.0 (.opml incl. Mubu notes), FreeMind/Freeplane (.mm), or Obsidian JSON Canvas (.canvas) — into an .xmind mind map and activate it in Xmind Viewer.',
    inputSchema: {
      type: 'object',
      properties: {
        source_filepath: { type: 'string', description: 'Absolute path to the source file.' },
        output_filepath: { type: 'string', description: 'Optional absolute path for the output .xmind file.' },
        source_file: { type: 'string', description: 'Legacy alias for source_filepath.' },
        output_file: { type: 'string', description: 'Legacy alias for output_filepath.' },
      },
    },
  },
  {
    name: 'export_xmind',
    title: 'Export Xmind to Markdown / Mermaid / PKM (.canvas/.opml/.mm) / Tasks / Excel & QA Suites',
    description:
      'Export an .xmind mind map to `markdown`, `mermaid`, `json`, `opml` (OPML 2.0), `mm` (FreeMind 1.0.1), `canvas` (Obsidian JSON Canvas 1.0), `tasks_md` (Action-Item Checklist), `xlsx` (Hierarchy Excel), `testcase_xlsx` (Generic QA Excel), `metersphere_xlsx` (MeterSphere QA Excel), `tapd_xlsx` (Tencent TAPD QA Excel), `zentao_csv` (ZenTao UTF-8 BOM CSV), or `testlink_xml` (TestLink XML).',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'Absolute path to the source .xmind file.' },
        format: {
          type: 'string',
          enum: [
            'markdown',
            'mermaid',
            'json',
            'opml',
            'mm',
            'canvas',
            'tasks_md',
            'xlsx',
            'testcase_xlsx',
            'metersphere_xlsx',
            'tapd_xlsx',
            'zentao_csv',
            'testlink_xml',
          ],
          default: 'markdown',
          description: 'Target export format or QA platform preset.',
        },
        output_filepath: {
          type: 'string',
          description: 'Optional absolute output path (auto-generated next to `file_path` for `.xlsx` formats if omitted).',
        },
        lang: {
          type: 'string',
          enum: ['auto', 'en', 'zh'],
          default: 'auto',
          description: 'Output column/report language (`auto`, `en`, or `zh`).',
        },
      },
      required: ['file_path'],
    },
  },
  {
    name: 'extract_xmind_images',
    title: 'Extract Embedded Xmind Images for Multimodal Vision',
    description:
      'Extract embedded `resources/*` images (screenshots, architecture diagrams, handwritten notes) from an .xmind file, map each image to its topic path, optionally save files to `output_dir`, and return inline multimodal image blocks so the model can visually inspect them directly without OCR.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'Absolute path to the .xmind file.' },
        output_dir: {
          type: 'string',
          description: 'Optional directory to save extracted image files on disk.',
        },
        return_multimodal_images: {
          type: 'boolean',
          default: true,
          description: 'When true, attaches raster images directly as MCP `image` content blocks for multimodal inspection.',
        },
        include_vision_blocks: {
          type: 'boolean',
          default: true,
          description: 'Alias for `return_multimodal_images`. Set false to return JSON metadata only.',
        },
        max_images: {
          type: 'integer',
          default: 12,
          description: 'Maximum number of inline multimodal image blocks to attach (0–30, default 12).',
        },
      },
      required: ['file_path'],
    },
  },
  {
    name: 'list_xmind_files',
    title: 'List Xmind Files',
    description: 'Discover .xmind files in a directory with optional recursion, substring pattern, and depth limit.',
    inputSchema: {
      type: 'object',
      properties: {
        directory: { type: 'string', description: 'Absolute directory path (defaults to Xmind output directory).' },
        recursive: { type: 'boolean', default: true },
        pattern: { type: 'string', description: 'Case-insensitive filename substring filter.' },
        max_depth: { type: 'integer', default: 3 },
      },
    },
  },
  {
    name: 'translate_xmind_titles',
    title: 'Translate Xmind Topic Titles',
    description:
      'Translate all topic titles in an .xmind file to `target_lang` (e.g., `en`, `zh-CN`, `ja`, `fr`, `de`) and write a new .xmind file.',
    inputSchema: {
      type: 'object',
      properties: {
        source_filepath: { type: 'string', description: 'Absolute path to the source .xmind file.' },
        output_filepath: { type: 'string', description: 'Optional absolute output .xmind path.' },
        target_lang: { type: 'string', default: 'en', description: 'Target language code (e.g. `en`, `zh-CN`).' },
        overwrite: { type: 'boolean', default: false },
      },
      required: ['source_filepath'],
    },
  },
  // App-only tools for the Global full-screen MCP App view
  {
    name: 'app_get_initial_state',
    description: 'Fetch initial Xmind Viewer state for the MCP App UI.',
    inputSchema: { type: 'object', properties: {} },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_load_xmind',
    description: 'Load an .xmind file from disk into the MCP App UI.',
    inputSchema: {
      type: 'object',
      properties: { file_path: { type: 'string' } },
      required: ['file_path'],
    },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_save_xmind',
    description: 'Save edited sheets from the MCP App UI back to an .xmind file.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: { type: 'string' },
        sheets_json: { type: 'string' },
      },
      required: ['file_path', 'sheets_json'],
    },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_set_lang',
    description: 'Persist UI language preference (`en` or `zh`).',
    inputSchema: {
      type: 'object',
      properties: { lang: { type: 'string', enum: ['en', 'zh'] } },
      required: ['lang'],
    },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_export_xlsx',
    description: 'Export current mind map sheets from the MCP App UI to an .xlsx file.',
    inputSchema: {
      type: 'object',
      properties: {
        file_path: { type: 'string' },
        sheets_json: { type: 'string' },
        mode: { type: 'string', enum: ['hierarchy', 'testcase', 'metersphere', 'tapd'] },
        platform: { type: 'string', enum: ['generic', 'metersphere', 'tapd'] },
        lang: { type: 'string', enum: ['auto', 'en', 'zh'] },
      },
      required: ['sheets_json'],
    },
    _meta: APP_ONLY_META,
  },
];

function textToolResult(obj, { structuredContent, isError = false } = {}) {
  const res = {
    content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }],
    isError,
  };
  if (structuredContent !== undefined) {
    res.structuredContent = structuredContent;
  }
  return res;
}

async function handleToolCall(name, args = {}) {
  try {
    if (name === 'open_xmind_viewer') {
      const { summary, uiPayload } = buildViewerStatePayload(args.file_path || null, args.active_sheet || 0);
      return textToolResult(summary, { structuredContent: uiPayload });
    }

    if (name === 'app_get_initial_state') {
      const { summary, uiPayload } = buildViewerStatePayload(null, 0);
      return textToolResult(summary, { structuredContent: uiPayload });
    }

    if (name === 'app_load_xmind') {
      const { summary, uiPayload } = buildViewerStatePayload(String(args.file_path || ''), 0);
      return textToolResult(summary, { structuredContent: uiPayload });
    }

    if (name === 'app_set_lang') {
      const lang = args.lang === 'en' ? 'en' : 'zh';
      store.setUiLanguage(lang);
      const payload = { status: 'success', ui_lang: lang };
      return textToolResult(payload, { structuredContent: payload });
    }

    if (name === 'app_save_xmind') {
      const outPath = resolveOutputXmindPath(args.file_path, 'mindmap');
      const sheets = typeof args.sheets_json === 'string' ? JSON.parse(args.sheets_json) : args.sheets_json;
      const stats = writeXmindFile(outPath, sheets);
      store.recordFile(outPath);
      const payload = {
        status: 'success',
        message: `Saved ${basename(outPath)}`,
        file_path: outPath,
        filename: basename(outPath),
        stats,
        recent_files: store.collectFiles([process.cwd()]).recentEntries,
      };
      return textToolResult(payload, { structuredContent: payload });
    }

    if (name === 'app_export_xlsx') {
      const sheets = typeof args.sheets_json === 'string' ? JSON.parse(args.sheets_json) : args.sheets_json;
      const rawPlat = String(args.platform || '').toLowerCase();
      const rawMode = String(args.mode || 'hierarchy').toLowerCase();
      const mode = ['metersphere', 'tapd'].includes(rawPlat)
        ? rawPlat
        : (['testcase', 'metersphere', 'tapd'].includes(rawMode) ? rawMode : 'hierarchy');
      const stem = args.file_path ? basename(args.file_path, extname(args.file_path)) : 'mindmap';
      const baseDir = args.file_path ? dirname(resolveUserFilePath(args.file_path)) : defaultOutDir;
      const suffixMap = {
        hierarchy: '.xlsx',
        testcase: '_testcases.xlsx',
        metersphere: '_metersphere.xlsx',
        tapd: '_tapd.xlsx',
      };
      const suffix = suffixMap[mode] || '.xlsx';
      const outXlsx = join(baseDir, `${sanitizeFilename(stem)}${suffix}`);
      const buf = exportSheetsToXlsxBuffer(sheets, { mode, platform: mode, lang: args.lang || 'auto' });
      atomicWriteFileSync(outXlsx, buf);
      const payload = { status: 'success', mode, output_filepath: outXlsx, filename: basename(outXlsx), file_size: buf.length };
      return textToolResult(payload, { structuredContent: payload });
    }

    if (name === 'create_mind_map') {
      const title = String(args.title || 'Central Topic').trim();
      const topStruct = args.structure_class ? normalizeStructureClass(args.structure_class) : '';
      const topTheme = args.theme ? buildXmindTheme(args.theme) : null;
      let sheets = [];
      if (args.sheets_json) {
        const parsedSheets = typeof args.sheets_json === 'string' ? JSON.parse(args.sheets_json) : args.sheets_json;
        if (!Array.isArray(parsedSheets) || parsedSheets.length === 0) {
          throw new Error('sheets_json must decode to a non-empty array of sheet objects.');
        }
        sheets = parsedSheets.map((s, idx) => {
          const normRoot = normalizeTopicInput(s.rootTopic || s, title);
          if (!normRoot.structureClass && (s.structure_class || topStruct)) {
            const sc = normalizeStructureClass(s.structure_class || topStruct);
            if (sc) normRoot.structureClass = sc;
          }
          const sheetTheme = s.theme ? buildXmindTheme(s.theme) : topTheme;
          return {
            id: String(s.id || newId()),
            title: String(s.title || `Sheet ${idx + 1}`),
            rootTopic: normRoot,
            ...(sheetTheme ? { theme: sheetTheme } : {}),
            ...(Array.isArray(s.relationships) ? { relationships: normalizeRelationships(s.relationships) } : {}),
          };
        });
      } else {
        let unwrappedRoot = null;
        let rawTopics = [];
        if (args.topics_json !== undefined && args.topics_json !== null && String(args.topics_json).trim() !== '') {
          const parsed = typeof args.topics_json === 'string' ? JSON.parse(args.topics_json) : args.topics_json;
          if (Array.isArray(parsed)) {
            rawTopics = parsed;
          } else if (parsed && typeof parsed === 'object') {
            const childArr = parsed.children || parsed.topics || parsed.subtopics || parsed.nodes || parsed.items;
            if (Array.isArray(childArr) && String(parsed.title || '').trim() === title) {
              unwrappedRoot = normalizeTopicInput(parsed, title);
            } else {
              rawTopics = [parsed];
            }
          }
        }
        let rels = [];
        if (args.relationships_json) {
          const parsedRels = typeof args.relationships_json === 'string' ? JSON.parse(args.relationships_json) : args.relationships_json;
          rels = normalizeRelationships(parsedRels);
        }
        const rootTopic = unwrappedRoot || {
          id: newId(),
          title,
          children: rawTopics.map((t) => normalizeTopicInput(t)),
        };
        if (topStruct && !rootTopic.structureClass) {
          rootTopic.structureClass = topStruct;
        }
        const defaultSheetTitle = /[\u4e00-\u9fff]/.test(title) ? '画布 1' : 'Sheet 1';
        sheets = [
          {
            id: newId(),
            title: String(args.sheet_title || defaultSheetTitle),
            rootTopic,
            ...(topTheme ? { theme: topTheme } : {}),
            ...(rels.length ? { relationships: rels } : {}),
          },
        ];
      }

      const outPath = resolveOutputXmindPath(args.output_path, title);
      const stats = writeXmindFile(outPath, sheets);
      store.recordFile(outPath);
      return textToolResult({
        status: 'success',
        message: 'Mind map created successfully.',
        data: {
          filename: basename(outPath),
          title,
          absolute_path: outPath,
          file_size: stats.file_size,
          sheets_count: stats.sheets_count,
          total_nodes: stats.total_nodes,
          max_depth: stats.max_depth,
          sidecar_link: 'sidecar://xmind/xmind_viewer/ui.html',
        },
      });
    }

    if (name === 'read_xmind_file') {
      const resolved = resolveUserFilePath(args.file_path);
      const { sourceFormat, fileSize, sheets, stats } = readXmindFile(resolved);
      store.recordFile(resolved);
      const maxD = Number.isInteger(args.max_depth) && args.max_depth >= 0 ? args.max_depth : Infinity;
      const withNotes = args.include_notes !== false;
      const filterTopic = (node, d = 0) => {
        const clean = stripInternalTopicMeta(node);
        if (!withNotes) delete clean.notes;
        if (d >= maxD && clean.children?.length) {
          clean.truncated_children_count = clean.children.length;
          clean.children = [];
        } else {
          clean.children = (clean.children || []).map((c) => filterTopic(c, d + 1));
        }
        return clean;
      };
      const hasExplicitSheet = Number.isInteger(args.sheet_index);
      const selectedIdx = hasExplicitSheet
        ? Math.max(0, Math.min(args.sheet_index, sheets.length - 1))
        : 0;

      if (args.subtree_id || args.subtree_path) {
        const targetSheet = sheets[selectedIdx];
        const zoomed = extractSubtreeTopic(targetSheet.rootTopic, {
          subtreeId: args.subtree_id,
          subtreePath: args.subtree_path,
        });
        const zoomedClean = filterTopic(zoomed.node, 0);
        return textToolResult({
          status: 'success',
          message: `Read zoomed subtree "${zoomed.node.title}" from ${basename(resolved)}.`,
          data: {
            format: 'xmind',
            source_format: sourceFormat,
            file_path: resolved,
            filename: basename(resolved),
            file_size: fileSize,
            zoomed_subtree: true,
            sheet_index: selectedIdx,
            sheet_title: targetSheet.title,
            ancestor_path: zoomed.ancestor_path,
            parent_id: zoomed.parent_id,
            structure: zoomedClean,
            sidecar_link: 'sidecar://xmind/xmind_viewer/ui.html',
          },
          stats,
        });
      }

      const cleanSheets = sheets.map((s) => ({
        id: s.id,
        title: s.title,
        rootTopic: filterTopic(s.rootTopic, 0),
        ...(s.theme ? { theme: s.theme } : {}),
        ...(s.relationships?.length ? { relationships: s.relationships } : {}),
      }));
      const returnedSheets = hasExplicitSheet ? [cleanSheets[selectedIdx]] : cleanSheets;
      return textToolResult({
        status: 'success',
        message: 'Read .xmind file successfully.',
        data: {
          format: 'xmind',
          source_format: sourceFormat,
          file_path: resolved,
          filename: basename(resolved),
          file_size: fileSize,
          sheet_summaries: sheets.map((s, idx) => ({ index: idx, id: s.id, title: s.title })),
          ...(returnedSheets.length === 1 ? { structure: returnedSheets[0].rootTopic } : {}),
          sheets: returnedSheets,
          sidecar_link: 'sidecar://xmind/xmind_viewer/ui.html',
        },
        stats,
      });
    }

    if (name === 'update_mind_map') {
      const srcPath = resolveUserFilePath(args.file_path);
      const outPath = args.output_path ? resolveOutputXmindPath(args.output_path) : srcPath;
      const ops = typeof args.operations_json === 'string' ? JSON.parse(args.operations_json) : args.operations_json;
      const { sheets, archiveEntries } = readXmindFile(srcPath, { retainArchive: true });
      const applied = applyTopicOperations(sheets, ops, Number(args.sheet_index) || 0);
      const stats = writeXmindFile(outPath, sheets, { archiveEntries });
      store.recordFile(outPath);
      return textToolResult({
        status: 'success',
        message: `Applied ${applied.length} operation(s) to ${basename(outPath)}.`,
        data: {
          absolute_path: outPath,
          filename: basename(outPath),
          applied_operations: applied,
          stats,
          sidecar_link: 'sidecar://xmind/xmind_viewer/ui.html',
        },
      });
    }

    if (name === 'analyze_mind_map') {
      const resolved = resolveUserFilePath(args.file_path);
      const { sheets } = readXmindFile(resolved);
      store.recordFile(resolved);
      const report = analyzeSheetsStructure(sheets, args.lang || 'auto');
      return textToolResult({
        status: 'success',
        data: {
          file_path: resolved,
          filename: basename(resolved),
          ...report,
          sidecar_link: 'sidecar://xmind/xmind_viewer/ui.html',
        },
      });
    }

    if (name === 'convert_to_xmind') {
      const rawSrc = args.source_filepath || args.source_file;
      if (!rawSrc) throw new Error('source_filepath is required.');
      const srcPath = resolveUserFilePath(rawSrc);
      const sheets = convertFileToSheets(srcPath);
      const fallbackName = basename(srcPath, extname(srcPath));
      const outPath = resolveOutputXmindPath(args.output_filepath || args.output_file, fallbackName);
      const stats = writeXmindFile(outPath, sheets);
      store.recordFile(outPath);
      return textToolResult({
        status: 'success',
        message: `Converted ${basename(srcPath)} to ${basename(outPath)}.`,
        data: {
          source_filepath: srcPath,
          absolute_path: outPath,
          filename: basename(outPath),
          ...stats,
          sidecar_link: 'sidecar://xmind/xmind_viewer/ui.html',
        },
      });
    }

    if (name === 'diff_mind_maps') {
      let baseSheets;
      let baseLabel;
      if (!args.git_ref && !args.target_file_path) {
        throw new Error('diff_mind_maps requires either `target_file_path` or `git_ref`.');
      }
      const targetPath = resolveUserFilePath(args.target_file_path || args.base_file_path);

      if (args.git_ref) {
        const gitRef = String(args.git_ref).trim();
        if (!/^[A-Za-z0-9._/~^-]+$/.test(gitRef) || gitRef.startsWith('-')) {
          throw new Error(`Invalid git_ref "${gitRef}".`);
        }
        // Let Git resolve the worktree prefix. An OS path alias or short name
        // can otherwise make the file look as if it were outside the repository.
        const workDir = dirname(targetPath);
        const prefix = execFileSync('git', ['-C', workDir, 'rev-parse', '--show-prefix'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        }).replace(/\r?\n$/, '');
        const relPosix = prefix + basename(targetPath);
        const gitBuf = execFileSync('git', ['-C', workDir, 'show', `${gitRef}:${relPosix}`], {
          maxBuffer: 100 * 1024 * 1024,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const tmpGitDir = mkdtempSync(join(tmpdir(), 'xmind-git-diff-'));
        const tmpGitFile = join(tmpGitDir, basename(targetPath));
        try {
          writeFileSync(tmpGitFile, gitBuf);
          baseSheets = readXmindFile(tmpGitFile).sheets;
        } finally {
          rmSync(tmpGitDir, { recursive: true, force: true });
        }
        baseLabel = `${gitRef}:${relPosix}`;
      } else {
        baseLabel = resolveUserFilePath(args.base_file_path);
        baseSheets = readXmindFile(baseLabel).sheets;
      }

      const wantVisualFile = Boolean(args.output_diff_path && String(args.output_diff_path).trim());
      // Visual reviews annotate the target, including the working copy for Git diffs.
      const target = readXmindFile(targetPath, { retainArchive: wantVisualFile });
      const diffReport = diffSheets(baseSheets, target.sheets, {
        lang: args.lang || 'auto',
        buildDiffSheets: wantVisualFile,
      });

      let savedDiffPath = null;
      if (wantVisualFile && Array.isArray(diffReport.diff_sheets)) {
        savedDiffPath = resolveOutputXmindPath(args.output_diff_path, 'diff_review');
        writeXmindFile(savedDiffPath, diffReport.diff_sheets, { archiveEntries: target.archiveEntries });
        store.recordFile(savedDiffPath);
      }

      const { diff_sheets, ...cleanReport } = diffReport;
      return textToolResult({
        status: 'success',
        data: {
          base: baseLabel,
          target: targetPath,
          ...cleanReport,
          ...(savedDiffPath
            ? {
                output_diff_path: savedDiffPath,
                filename: basename(savedDiffPath),
                sidecar_link: 'sidecar://xmind/xmind_viewer/ui.html',
              }
            : {}),
        },
      });
    }

    if (name === 'search_mind_map') {
      const limit = Number.isInteger(args.limit) ? Math.max(1, Math.min(500, args.limit)) : 100;
      let targetFiles = [];
      if (args.file_path && String(args.file_path).trim()) {
        targetFiles = [resolveUserFilePath(args.file_path)];
      } else {
        const searchDir = args.directory ? resolveUserFilePath(args.directory) : (existsSync(process.cwd()) ? process.cwd() : defaultOutDir);
        if (existsSync(searchDir)) {
          const st = statSync(searchDir);
          if (st.isFile()) targetFiles = [searchDir];
          else targetFiles = scanDirForXmind(searchDir, { maxDepth: 4, limit: 50 }).map((f) => f.path);
        }
      }

      const allMatches = [];
      let totalMatched = 0;
      let truncated = false;
      for (const fp of targetFiles) {
        try {
          const { sheets } = readXmindFile(fp);
          const res = searchSheetsNodes(
            sheets,
            {
              query: args.query,
              use_regex: args.use_regex,
              case_sensitive: args.case_sensitive,
              markers: args.markers,
              labels: args.labels,
              todo_only: args.todo_only,
              has_code_link: args.has_code_link,
              has_image: args.has_image,
              min_depth: args.min_depth,
              max_depth: args.max_depth,
              limit: Math.max(1, limit - allMatches.length),
            },
            { file_path: fp, filename: basename(fp) }
          );
          totalMatched += res.total_matched;
          for (const m of res.matches) {
            if (allMatches.length < limit) allMatches.push(m);
            else truncated = true;
          }
          if (res.truncated || allMatches.length >= limit) truncated = true;
        } catch {
          // Skip unreadable archive during multi-file directory sweep
        }
      }

      return textToolResult({
        status: 'success',
        data: {
          files_searched: targetFiles.length,
          total_matched: totalMatched,
          returned_count: allMatches.length,
          truncated,
          matches: allMatches,
        },
      });
    }

    if (name === 'export_xmind') {
      const srcPath = resolveUserFilePath(args.file_path);
      const { sheets, stats } = readXmindFile(srcPath);
      const fmt = String(args.format || 'markdown').toLowerCase();

      const xlsxModes = {
        xlsx: { mode: 'hierarchy', suffix: '.xlsx' },
        testcase_xlsx: { mode: 'testcase', suffix: '_testcases.xlsx' },
        metersphere_xlsx: { mode: 'metersphere', suffix: '_metersphere.xlsx' },
        tapd_xlsx: { mode: 'tapd', suffix: '_tapd.xlsx' },
      };

      if (xlsxModes[fmt]) {
        const { mode, suffix } = xlsxModes[fmt];
        const stem = basename(srcPath, extname(srcPath));
        const defaultXlsxPath = join(dirname(srcPath), `${stem}${suffix}`);
        let outXlsx = args.output_filepath ? resolveUserFilePath(args.output_filepath) : defaultXlsxPath;
        if (extname(outXlsx).toLowerCase() !== '.xlsx') outXlsx += '.xlsx';
        const xlsxBuf = exportSheetsToXlsxBuffer(sheets, { mode, platform: mode, lang: args.lang || 'auto' });
        atomicWriteFileSync(outXlsx, xlsxBuf);
        return textToolResult({
          status: 'success',
          message: `Exported ${basename(srcPath)} to ${basename(outXlsx)} (${mode} mode).`,
          data: {
            source_filepath: srcPath,
            format: fmt,
            mode,
            output_filepath: outXlsx,
            filename: basename(outXlsx),
            file_size: xlsxBuf.length,
            stats,
          },
        });
      }

      const content = exportSheets(sheets, fmt, { lang: args.lang || 'auto' });
      let writtenTo = null;
      if (args.output_filepath) {
        writtenTo = resolveUserFilePath(args.output_filepath);
        atomicWriteFileSync(writtenTo, content, 'utf8');
      }
      return textToolResult({
        status: 'success',
        data: {
          source_filepath: srcPath,
          format: fmt,
          output_filepath: writtenTo,
          stats,
          content,
        },
      });
    }

    if (name === 'extract_xmind_images') {
      const srcPath = resolveUserFilePath(args.file_path);
      const returnMultimodal = args.return_multimodal_images !== false && args.include_vision_blocks !== false;
      const maxImages = Number.isInteger(args.max_images) ? Math.max(0, Math.min(30, args.max_images)) : 12;
      const extracted = extractXmindImages(srcPath, {
        outputDir: args.output_dir || null,
        includeBase64: returnMultimodal && maxImages > 0,
      });

      const metaImages = extracted.images.map(({ base64_data, ...rest }) => rest);
      const contentBlocks = [
        {
          type: 'text',
          text: JSON.stringify(
            {
              status: 'success',
              file_path: extracted.file_path,
              total_images: extracted.total_images,
              output_dir: extracted.output_dir,
              images: metaImages,
            },
            null,
            2
          ),
        },
      ];

      if (returnMultimodal && maxImages > 0) {
        for (const img of extracted.images.slice(0, maxImages)) {
          if (img.base64_data) {
            contentBlocks.push({
              type: 'image',
              data: img.base64_data,
              mimeType: img.mime_type,
            });
          }
        }
      }
      return { content: contentBlocks, isError: false };
    }

    if (name === 'list_xmind_files') {
      const dir = args.directory ? resolveUserFilePath(args.directory) : defaultOutDir;
      const recursive = args.recursive !== false;
      const maxDepth = recursive ? (Number.isInteger(args.max_depth) ? args.max_depth : 4) : 0;
      const files = existsSync(dir)
        ? scanDirForXmind(dir, { maxDepth, limit: 100, pattern: args.pattern || '' })
        : [];
      return textToolResult({
        status: 'success',
        data: {
          directory: dir,
          count: files.length,
          files,
        },
      });
    }

    if (name === 'translate_xmind_titles') {
      const srcPath = resolveUserFilePath(args.source_filepath);
      const targetLang = String(args.target_lang || 'en').trim();
      const stem = basename(srcPath, extname(srcPath));
      const outPath = args.output_filepath
        ? resolveOutputXmindPath(args.output_filepath)
        : join(dirname(srcPath), `${stem}_${targetLang}.xmind`);
      if (existsSync(outPath) && !args.overwrite) {
        throw new Error(`Target file already exists: ${outPath}. Pass overwrite=true to replace it.`);
      }
      const { sheets, archiveEntries } = readXmindFile(srcPath, { retainArchive: true });
      const trStats = await translateSheetsConcurrently(sheets, targetLang, 6);
      const stats = writeXmindFile(outPath, sheets, { archiveEntries });
      store.recordFile(outPath);
      return textToolResult({
        status: 'success',
        message: `Translated ${trStats.successCount}/${trStats.uniqueCount} unique topic title(s) to ${targetLang}.`,
        data: {
          source_filepath: srcPath,
          absolute_path: outPath,
          filename: basename(outPath),
          target_lang: targetLang,
          translated_unique_titles: trStats.successCount,
          failed_titles: trStats.failCount,
          ...stats,
          sidecar_link: 'sidecar://xmind/xmind_viewer/ui.html',
        },
      });
    }

    return textToolResult({ status: 'error', message: `Unknown tool: ${name}` }, { isError: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return textToolResult({ status: 'error', message: msg }, { isError: true });
  }
}

// JSON-RPC 2.0 STDIO Server (supports both newline-delimited JSON and Content-Length framing)
let useContentLengthFraming = false;

function sendJsonRpc(msg) {
  const payload = JSON.stringify(msg);
  if (useContentLengthFraming) {
    const byteLen = Buffer.byteLength(payload, 'utf8');
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${payload}`);
  } else {
    process.stdout.write(`${payload}\n`);
  }
}

async function dispatchRpc(req) {
  if (!req || typeof req !== 'object') return;
  const { id, method, params } = req;

  // Notifications have no `id`
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === 'initialize') {
      const clientProto = params?.protocolVersion || '2024-11-05';
      sendJsonRpc({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: clientProto,
          capabilities: {
            tools: { listChanged: false },
            resources: { listChanged: false, subscribe: false },
          },
          serverInfo: {
            name: 'xmind-mcp',
            version: PLUGIN_VERSION,
          },
        },
      });
      return;
    }

    if (method === 'ping') {
      sendJsonRpc({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      sendJsonRpc({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};
      const result = await handleToolCall(toolName, toolArgs);
      sendJsonRpc({ jsonrpc: '2.0', id, result });
      return;
    }

    if (method === 'resources/list') {
      sendJsonRpc({
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            {
              uri: APP_URI,
              name: 'Xmind Viewer',
              title: 'Xmind Viewer',
              description: 'Interactive bilingual (EN/中文) Xmind mind map viewer and editor',
              mimeType: 'text/html;profile=mcp-app',
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        },
      });
      return;
    }

    if (method === 'resources/read') {
      const uri = params?.uri;
      if (uri !== APP_URI) {
        sendJsonRpc({
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Resource not found: ${uri}` },
        });
        return;
      }
      const html = existsSync(cliOpts.uiHtmlPath)
        ? readFileSync(cliOpts.uiHtmlPath, 'utf8')
        : '<!DOCTYPE html><html><body>Xmind Viewer UI missing</body></html>';
      sendJsonRpc({
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            {
              uri: APP_URI,
              mimeType: 'text/html;profile=mcp-app',
              text: html,
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        },
      });
      return;
    }

    sendJsonRpc({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    sendJsonRpc({
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
    });
  }
}

let rxBuf = Buffer.alloc(0);
let rpcQueue = Promise.resolve();

function enqueueRpc(req) {
  rpcQueue = rpcQueue.then(() => dispatchRpc(req)).catch(() => {});
}

function drainBuffer() {
  if (rxBuf.length > MAX_STDIO_FRAME_BYTES) {
    rxBuf = Buffer.alloc(0);
    return;
  }
  while (rxBuf.length > 0) {
    const headerPeek = rxBuf.subarray(0, Math.min(rxBuf.length, 64)).toString('ascii');
    if (/^Content-Length:/i.test(headerPeek)) {
      useContentLengthFraming = true;
      const sepIdx = rxBuf.indexOf('\r\n\r\n');
      if (sepIdx < 0) return;
      const headerStr = rxBuf.subarray(0, sepIdx).toString('ascii');
      const m = headerStr.match(/Content-Length:\s*(\d+)/i);
      if (!m) {
        rxBuf = rxBuf.subarray(sepIdx + 4);
        continue;
      }
      const bodyLen = parseInt(m[1], 10);
      if (bodyLen > MAX_STDIO_FRAME_BYTES) {
        rxBuf = Buffer.alloc(0);
        return;
      }
      const totalFrame = sepIdx + 4 + bodyLen;
      if (rxBuf.length < totalFrame) return;
      const jsonStr = rxBuf.subarray(sepIdx + 4, totalFrame).toString('utf8');
      rxBuf = rxBuf.subarray(totalFrame);
      try {
        enqueueRpc(JSON.parse(jsonStr));
      } catch {}
      continue;
    }

    const nlIdx = rxBuf.indexOf(0x0a);
    if (nlIdx < 0) return;
    const lineStr = rxBuf.subarray(0, nlIdx).toString('utf8').trim();
    rxBuf = rxBuf.subarray(nlIdx + 1);
    if (!lineStr) continue;
    try {
      enqueueRpc(JSON.parse(lineStr));
    } catch {}
  }
}

if (process.argv.includes('--version')) {
  process.stdout.write(`xmind-mcp ${PLUGIN_VERSION}\n`);
  process.exit(0);
}

process.stdin.on('data', (chunk) => {
  rxBuf = Buffer.concat([rxBuf, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
  drainBuffer();
});

process.stdin.on('end', () => process.exit(0));
process.stdin.on('close', () => process.exit(0));
