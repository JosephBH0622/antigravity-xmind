/** Each tool has one schema and one executable handler. No server starts on import. */
import { basename, dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  analyzeMap, convertMap, createMap, diffMaps, exportMap,
  listMaps, readMap, searchMaps, translateMap, updateMap, userPath,
} from './commands.mjs';
import { isUnsafeDefaultScanDir, PLUGIN_ROOT } from './state_store.mjs';
import { extractXmindImages } from './xmind_codec.mjs';
import { viewerResult } from './viewer.mjs';
import { ACTIONS, ACTION_ALIASES, FORMAT_WARNING, FORMATS, invalidArgument, toolError } from './interface.mjs';

export const APP_URI = 'ui://xmind/viewer.html';
export function resolveSidecarViewLink(env = process.env) {
  const root = env?.PLUGIN_ROOT && !String(env.PLUGIN_ROOT).includes('${')
    ? String(env.PLUGIN_ROOT).trim().replace(/[\\/]+$/, '')
    : PLUGIN_ROOT;
  const dirId = basename(dirname(root)) === 'plugins' ? basename(root) : 'xmind';
  return `sidecar://${dirId}/xmind_viewer/ui.html`;
}
export const SIDECAR_VIEW_LINK = resolveSidecarViewLink();
const safeWorkspacePaths = () => (isUnsafeDefaultScanDir(process.cwd()) ? [] : [process.cwd()]);

const PANE_META = {
  ui: {
    resourceUri: APP_URI,
    visibility: ['model', 'app'],
  },
  'com.google.antigravity/ui': {
    entrypoints: [
      { type: 'aux_pane', title: 'Xmind Viewer', hideFloatingComposer: true },
      { type: 'global', title: 'Xmind Viewer' },
    ],
  },
};

const APP_ONLY_META = {
  ui: {
    visibility: ['app'],
  },
};

// The stdio transport and the documentation builder use this same registry.
// Only descriptors go on the wire. Viewer state belongs to the calling host.
class ToolRegistry {
  #entries = new Map();

  registerTool(name, config, handler) {
    if (this.#entries.has(name)) throw new Error(`Duplicate tool: ${name}`);
    if (typeof handler !== 'function') throw new Error(`Missing handler: ${name}`);
    this.#entries.set(name, { definition: { name, ...config }, handler });
  }

  listTools() {
    return Array.from(this.#entries.values(), entry => entry.definition);
  }

  async callTool(name, args, context) {
    try {
      const entry = this.#entries.get(name);
      if (!entry) throw new Error(`Unknown tool: ${name}`);
      validateOptions(entry.definition, args);
      return await entry.handler(args, context);
    } catch (err) {
      return textToolResult(toolError(err), { isError: true });
    }
  }
}

// Some clients reject top-level schema combinators. Keep a plain object on
// the wire and enforce the documented alternatives before dispatch.
export const REQUIRED_ALTERNATIVES = {
  create_mind_map: ['title', 'sheets_json'],
  convert_to_xmind: ['source_filepath', 'source_file'],
};

function validateOptions({ name, inputSchema }, args) {
  const { properties, required = [] } = inputSchema;
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw invalidArgument('Arguments must be an object.');
  for (const key of required) {
    if (!Object.hasOwn(args, key)) throw invalidArgument(`Missing required argument for ${name}: ${key}`);
  }
  const alternatives = REQUIRED_ALTERNATIVES[name];
  if (alternatives && !alternatives.some(key => Object.hasOwn(args, key))) {
    throw invalidArgument(`${name} requires ${alternatives.join(' or ')}.`);
  }
  for (const [key, value] of Object.entries(args)) {
    if (!Object.hasOwn(properties, key)) throw invalidArgument(`Unsupported argument for ${name}: ${key}`);
    const { type, enum: choices, minimum, maximum } = properties[key];
    if (type === 'array' && (!Array.isArray(value) || value.some(v => typeof v !== 'string'))) {
      throw invalidArgument(`${key} must be an array of strings.`);
    }
    if (choices && key !== 'format' && !choices.includes(value)) throw invalidArgument(`Invalid ${key}: ${value}`);
    // *_json fields also accept direct structured payloads from local callers.
    if (type === 'string' && !key.endsWith('_json') && typeof value !== 'string') throw invalidArgument(`${key} must be text.`);
    if (type === 'number' && !Number.isFinite(value)) throw invalidArgument(`${key} must be numeric.`);
    if (type === 'boolean' && typeof value !== 'boolean') throw invalidArgument(`${key} must be true or false.`);
    if (type === 'integer' && (!Number.isSafeInteger(value) ||
        value < (minimum ?? (key === 'rev' ? -Infinity : 0)) || value > (maximum ?? Infinity))) {
      throw invalidArgument(`Invalid integer: ${key}`);
    }
  }
}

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

function commandResult(data, args, store, includeStats = false) {
  const viewed = data.output_diff_path || data.file_path;
  if (viewed && !data.dry_run) {
    store.recordFile(viewed, { activeSheet: args.sheet_index ?? data.active_sheet });
    data.sidecar_link = SIDECAR_VIEW_LINK;
  }
  return textToolResult({ status: 'success', data, ...(includeStats ? { stats: data.stats } : {}) });
}

function appResult(action) {
  const payload = viewerResult(action);
  const summary = payload.sheets ? {
    status: payload.status, mode: payload.mode, file_path: payload.file_path, filename: payload.filename,
    root_title: payload.sheets[payload.active_sheet]?.rootTopic.title, active_sheet: payload.active_sheet,
    stats: payload.stats, sidecar_link: SIDECAR_VIEW_LINK,
  } : payload;
  return textToolResult(summary, { structuredContent: payload, isError: payload.status === 'error' });
}

const bool = { type: 'boolean' };
const integer = { type: 'integer', minimum: 0 };
const string = { type: 'string' };
const overwrite = { ...bool, default: false, description: 'Permit replacement of an explicit existing output. Default names are unique.' };
const dry_run = { ...bool, default: false, description: 'Preview affected topics or export path and field limitations without writing.' };

const server = new ToolRegistry();

// Hints describe the full operation, including optional overwrites and remote
// translation. Open, read and analyze publish a new viewer revision. App-only
// loads update recents without publishing revisions. Hints are advisory.
server.registerTool('open_xmind_viewer', {
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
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
        description: 'Zero-based sheet index. Defaults to the last active sheet.',
      },
    },
  },
  _meta: PANE_META,
}, (args, { viewer }) => {
  return appResult(() => viewer.load({
    file: args.file_path, activeSheet: args.active_sheet,
    workspacePaths: safeWorkspacePaths(), broadcast: true,
  }));
});

server.registerTool('create_mind_map', {
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  title: 'Create Xmind Mind Map',
  description:
    'Supply a nonblank title or sheets_json with named root topics. Create a standard .xmind mind map from a central `title` and `topics_json` (supporting `title`, `children`, `notes`, `labels`, `markers` like `priority-1`..`priority-4` / `task-done`, `href` or `code_file`+`code_line`, `image_path` to embed local PNG/JPEG/GIF/WebP images, `structure_class`, `callouts`, `boundaries`, `summaries`), optional `structure_class`, `theme`, `relationships_json`, or multi-sheet `sheets_json`. Automatically activates the file in Xmind Viewer.',
  inputSchema: {
    type: 'object',
    properties: {
      title: { type: 'string', pattern: '\\S', description: 'Nonblank central title. May be omitted for valid sheets_json.' },
      topics_json: {
        type: 'string',
        description:
          'JSON-encoded array of child topic objects: `[{"title":"Branch","notes":"...","labels":["Core"],"markers":["priority-1"],"code_file":"/abs/path.ts","code_line":42,"image_path":"/abs/diagram.png","callouts":[{"title":"Key!"}],"children":[...]}]`.',
      },
      structure_class: {
        type: 'string',
        description:
          'Root layout alias (`balanced`, `logic_right`, `logic_left`, `org_down`, `org_up`, `fishbone_left`, `fishbone_right`, `timeline_horizontal`, `timeline_vertical`, `treetable`, `tree_left`, `tree_right`) or official `org.xmind.ui.*` identifier.',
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
          'Alternative to title. JSON-encoded nonempty array of sheets with named roots, e.g. `[{"title":"Sheet 1","theme":"dark","rootTopic":{"title":"Root","structure_class":"fishbone","children":[...]},"relationships":[...]}]`.',
      },
      overwrite,
      expected_version: { type: 'string', description: 'For an explicit overwrite, compare the destination with the file_version returned by read_xmind_file.' },
    },
  },
}, (args, { store, defaultOutDir }) => {
  const data = createMap(args, defaultOutDir);
  return commandResult(data, args, store);
});

server.registerTool('read_xmind_file', {
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  title: 'Read Xmind File',
  description:
    'Read an .xmind file (modern Xmind Zen/2020+ or legacy Xmind 8) and return sheets, topic IDs, hierarchy, notes, labels, markers, images, callouts, layouts, relationships, and node statistics. Supports `max_depth` and `subtree_id` / `subtree_path` zoom for huge maps. Leaves the workbook intact, updates recent files and activates the viewer.',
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
}, (args, { store }) => {
  const data = readMap(args);
  return commandResult(data, args, store, true);
});

server.registerTool('update_mind_map', {
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  title: 'Update Xmind Mind Map Incrementally',
  description:
    'Edit topics and sheets atomically. Select by ID or exact unique path. Use dry_run for previews, expected_version to detect stale files, and filter: { "all": true } for an intentional full-sheet batch.' +
    ' Actions include ' + ACTIONS.join(', ') + '. Aliases include ' + Object.keys(ACTION_ALIASES).join(', ') + '.',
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
      overwrite, dry_run, expected_version: string,
      recover_draft: { type: 'string', description: 'Copy an interrupted draft to a separate file. Use interrupted_draft.id from read, expected_version and operations_json "[]".' },
      cleanup_unreferenced: { ...bool, description: 'Explicitly prune unreferenced raster/image files. Other attachments are kept.' },
    },
    required: ['file_path', 'operations_json'],
  },
}, (args, { store, defaultOutDir }) => {
  const data = updateMap(args, defaultOutDir);
  return commandResult(data, args, store);
});

server.registerTool('analyze_mind_map', {
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  title: 'Analyze Xmind Structure',
  description:
    'Analyze node counts, depth distribution, branch balance, dense nodes (>9 direct children), and generate bilingual (`en` or `zh`) structural optimization recommendations. Leaves the workbook intact, updates recent files and activates the viewer.',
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
}, (args, { store }) => {
  const data = analyzeMap(args);
  return commandResult(data, args, store);
});

server.registerTool('diff_mind_maps', {
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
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
      overwrite,
    },
    required: ['base_file_path'],
  },
}, (args, { store, defaultOutDir }) => {
  const data = diffMaps(args, defaultOutDir);
  return commandResult(data, args, store);
});

server.registerTool('search_mind_map', {
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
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
      offset: integer, leaf_only: bool, title_contains: string, sheet_index: integer,
      search_in: { type: 'array', items: string }, scan_depth: { ...integer, default: 4 },
    },
  },
}, (args, { store, defaultOutDir }) => {
  const data = searchMaps(args, defaultOutDir);
  return commandResult(data, args, store);
});

server.registerTool('convert_to_xmind', {
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  title: 'Convert Document / PKM / QA Table to Xmind',
  description:
    'Supply source_filepath or the legacy source_file. Convert 10 formats — Markdown (.md with local relative images), Plain Text (.txt), HTML (.html), Word (.docx), Excel (.xlsx) & CSV/TSV (.csv/.tsv with smart QA test-case & hierarchy header reconstruction), OPML 2.0 (.opml incl. Mubu notes), FreeMind/Freeplane (.mm), or Obsidian JSON Canvas (.canvas) — into an .xmind mind map and activate it in Xmind Viewer.',
  inputSchema: {
    type: 'object',
    properties: {
      source_filepath: { type: 'string', description: 'Absolute path to the source file.' },
      output_filepath: { type: 'string', description: 'Optional absolute path for the output .xmind file.' },
      source_file: { type: 'string', description: 'Legacy alias for source_filepath.' },
      output_file: { type: 'string', description: 'Legacy alias for output_filepath.' },
      overwrite,
    },
  },
}, (args, { store, defaultOutDir }) => {
  const data = convertMap(args, defaultOutDir);
  return commandResult(data, args, store);
});

server.registerTool('export_xmind', {
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  title: 'Export Xmind to Markdown / Mermaid / PKM (.canvas/.opml/.mm) / Tasks / Excel & QA Suites',
  description:
    'Export an .xmind mind map to `markdown`, `mermaid`, `json`, `opml` (OPML 2.0), `mm` (FreeMind 1.0.1), `canvas` (Obsidian JSON Canvas 1.0), `tasks_md` (Action-Item Checklist), `xlsx` (Hierarchy Excel), `testcase_xlsx` (Generic QA Excel), `metersphere_xlsx` (MeterSphere QA Excel), `tapd_xlsx` (Tencent TAPD QA Excel), `zentao_csv` (ZenTao UTF-8 BOM CSV), or `testlink_xml` (TestLink XML).' +
    ' ' + FORMAT_WARNING + ' Use dry_run to check the format before saving.',
  inputSchema: {
    type: 'object',
    properties: {
      file_path: { type: 'string', description: 'Absolute path to the source .xmind file.' },
      format: {
        type: 'string',
        enum: Object.keys(FORMATS),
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
      overwrite, dry_run, sheet_index: integer,
    },
    required: ['file_path'],
  },
}, (args, { store }) => {
  const data = exportMap(args);
  return commandResult(data, args, store);
});

server.registerTool('extract_xmind_images', {
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  title: 'Extract Embedded Xmind Images for Multimodal Vision',
  description:
    'Extract embedded `resources/*` images (screenshots, architecture diagrams, handwritten notes) from an .xmind file, map each image to its topic path, optionally save files to `output_dir`, and return inline multimodal image blocks so the model can visually inspect them directly without OCR.',
  inputSchema: {
    type: 'object',
    properties: {
      file_path: { type: 'string', description: 'Absolute path to the .xmind file.' },
      output_dir: {
        type: 'string',
        description: 'Optional directory for new image files. Existing files are kept and repeated extractions use unused filenames.',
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
        description: 'Maximum number of inline multimodal image blocks to consider within the byte budget (0–30, default 12).',
      },
      include_unreferenced: bool,
    },
    required: ['file_path'],
  },
}, (args) => {
  const srcPath = userPath(args.file_path);
  const returnMultimodal = args.return_multimodal_images !== false && args.include_vision_blocks !== false;
  const maxImages = Number.isInteger(args.max_images) ? Math.max(0, Math.min(30, args.max_images)) : 12;
  const extracted = extractXmindImages(srcPath, {
    outputDir: args.output_dir || null,
    includeBase64: returnMultimodal && maxImages > 0,
    includeUnreferenced: args.include_unreferenced,
  });

  const metaImages = extracted.images.map(({ base64_data, ...rest }, i) => ({
    ...rest, ...(base64_data && i >= maxImages ? { inline_status: 'count_limit' } : {}),
  }));
  const contentBlocks = [
    {
      type: 'text',
      text: JSON.stringify(
        {
          status: 'success',
          ...extracted,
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
});

server.registerTool('list_xmind_files', {
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  title: 'List Xmind Files',
  description: 'Discover .xmind files in a directory with optional recursion, substring pattern, and depth limit.',
  inputSchema: {
    type: 'object',
    properties: {
      directory: { type: 'string', description: 'Absolute directory path (defaults to Xmind output directory).' },
      recursive: { type: 'boolean', default: true },
      pattern: { type: 'string', description: 'Case-insensitive filename substring filter.' },
      max_depth: { type: 'integer', default: 4 },
      limit: { ...integer, default: 100 }, offset: integer,
    },
  },
}, (args, { store, defaultOutDir }) => {
  const data = listMaps(args, defaultOutDir);
  return commandResult(data, args, store);
});

// This is the plugin's only remote provider. The offline CLI never imports it.
const REQUEST_LIMIT = { type: 'integer', minimum: 1, maximum: 1000, default: 200 };
const RETRY_LIMIT = { type: 'integer', minimum: 0, maximum: 1, default: 1 };
const REQUEST_TIMEOUT_MS = 7000;
const TRANSLATION_WORKERS = 6;

async function fetchTranslation(text, lang, signal) {
  const url = new URL('https://translate.googleapis.com/translate_a/single');
  url.search = new URLSearchParams({ client: 'gtx', sl: 'auto', tl: lang, dt: 't', q: text });
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url.href, {
      signal: AbortSignal.any([signal, timeout.signal]), redirect: 'error',
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return { status: response.status };
    }
    const data = await response.json();
    const parts = data?.[0];
    const value = Array.isArray(parts) && parts.every(seg => typeof seg?.[0] === 'string')
      ? parts.map(seg => seg[0]).join('') : '';
    return value.trim() ? { value } : { status: 502 };
  } catch {
    // Do not include the source text, provider URL or proxy error in a reply.
    signal.throwIfAborted();
    return { status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

async function translateTexts(originals, lang, { signal: clientSignal, maxRequests = REQUEST_LIMIT.default,
  maxRetries = RETRY_LIMIT.default } = {}) {
  const jobs = [...new Set(originals.map(s => s.trim()).filter(Boolean))];
  if (jobs.length > maxRequests) {
    throw Object.assign(new Error(`Translation needs ${jobs.length} requests before retries, over max_requests=${maxRequests}. Supply a local dictionary or adjust the budget.`),
      { code: 'TRANSLATION_BUDGET_EXCEEDED' });
  }
  const stop = new AbortController();
  const signal = clientSignal ? AbortSignal.any([clientSignal, stop.signal]) : stop.signal;
  signal.throwIfAborted();
  const translated = new Map();
  let cursor = 0, retries = 0;
  // Reserve the first request for every distinct string. A concurrent retry
  // can only consume the remaining budget, even when several workers fail.
  async function worker() {
    while (cursor < jobs.length) {
      signal.throwIfAborted();
      const text = jobs[cursor++];
      for (let attempt = 0; ; attempt++) {
        const result = await fetchTranslation(text, lang, signal);
        signal.throwIfAborted();
        if (result.value) {
          translated.set(text, result.value);
          break;
        }
        const { status } = result;
        if (status === 429) {
          stop.abort(Object.assign(new Error('Translation rate limited. Try later or use a local dictionary.'),
            { code: 'TRANSLATION_RATE_LIMITED' }));
          signal.throwIfAborted();
        }
        const transient = status === 0 || status === 408 || status >= 500;
        if (!transient || attempt >= maxRetries || jobs.length + retries >= maxRequests) break;
        retries++;
        await delay(350, undefined, { signal });
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(TRANSLATION_WORKERS, jobs.length) }, worker));
  } catch (err) {
    stop.abort(err);
    throw signal.reason;
  }
  if (jobs.length && !translated.size) {
    throw Object.assign(new Error('Translation failed. Try later or supply a local dictionary.'), { code: 'TRANSLATION_FAILED' });
  }
  const cache = new Map();
  let failCount = 0;
  for (const original of originals) {
    const key = original.trim();
    if (!key) continue;
    if (translated.has(key)) cache.set(original, translated.get(key));
    else failCount++;
  }
  return { cache, failCount, requests: jobs.length + retries, retries };
}

server.registerTool('translate_xmind_titles', {
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  title: 'Translate Xmind Topic Titles',
  description:
    'Translate a workbook with a local translations_json dictionary or Google Translate. Without a dictionary, the plugin sends topic titles and target_lang to translate.googleapis.com over HTTPS. Notes are sent only with include_notes=true. Set allow_network=false to require offline translation. max_requests includes retries. A cancelled call does not write an output. Writes a new file by default.',
  inputSchema: {
    type: 'object',
    properties: {
      source_filepath: { type: 'string', description: 'Absolute path to the source .xmind file.' },
      output_filepath: { type: 'string', description: 'Optional absolute output .xmind path.' },
      target_lang: { type: 'string', default: 'en', description: 'Target language code sent with each Google Translate request (e.g. en or zh-CN).' },
      max_requests: {
        ...REQUEST_LIMIT, description: 'Online requests including retries (default 200, maximum 1000). Reject over-budget work before contacting Google.',
      },
      max_retries: {
        ...RETRY_LIMIT, description: 'Retries per distinct string on transient failures (0 or 1). HTTP 429 stops the entire call.',
      },
      allow_network: {
        type: 'boolean', default: true,
        description: 'Set false to require a local dictionary. Without one, fail before sending text or writing any file.',
      },
      include_notes: {
        type: 'boolean', default: false,
        description: 'Translate topic notes as well as titles. In online mode this sends note text to Google Translate.',
      },
      translations_json: {
        type: 'string',
        description: 'Local JSON object mapping original text to replacements. Unmatched text is preserved. Never falls back to a network request.',
      },
      overwrite: { type: 'boolean', default: false },
    },
    required: ['source_filepath'],
  },
}, async (args, { store, defaultOutDir, signal }) => {
  const data = await translateMap(args, translateTexts, defaultOutDir, signal);
  return commandResult(data, args, store);
});

// App-only tools for the full-screen MCP App.
server.registerTool('app_get_initial_state', {
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  description: 'Load the initial sheet and update viewer recents, or poll for changes without changing the selection.',
  inputSchema: { type: 'object', properties: { poll: bool, rev: { type: 'integer' }, file: string, mtime: { type: 'number' }, version: string } },
  _meta: APP_ONLY_META,
}, (args, { viewer }) => {
  return appResult(() => args.poll ? viewer.poll(args) : viewer.load({ workspacePaths: safeWorkspacePaths() }));
});

server.registerTool('app_load_xmind', {
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  description: 'Load an .xmind file into the MCP App UI and remember the active sheet and recent file.',
  inputSchema: {
    type: 'object',
    properties: { file_path: { type: 'string' }, active_sheet: integer },
    required: ['file_path'],
  },
  _meta: APP_ONLY_META,
}, (args, { viewer }) => {
  return appResult(() => viewer.load({
    file: args.file_path, activeSheet: args.active_sheet,
    workspacePaths: safeWorkspacePaths(), broadcast: false,
  }));
});

server.registerTool('app_save_xmind', {
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  description: 'Save edited sheets from the MCP App UI back to an .xmind file.',
  inputSchema: {
    type: 'object',
    properties: {
      file_path: { type: 'string' },
      sheets_json: { type: 'string' },
      active_sheet: integer, expected_version: string, overwrite, create_new: bool, save_copy: bool, recover_draft: string,
    },
    required: ['file_path', 'sheets_json'],
  },
  _meta: APP_ONLY_META,
}, (args, { viewer }) => {
  return appResult(() => viewer.save(args, { workspacePaths: safeWorkspacePaths() }));
});

server.registerTool('app_set_lang', {
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  description: 'Persist UI language preference (`en` or `zh`).',
  inputSchema: {
    type: 'object',
    properties: { lang: { type: 'string', enum: ['en', 'zh'] } },
    required: ['lang'],
  },
  _meta: APP_ONLY_META,
}, (args, { store }) => {
  store.setUiLanguage(args.lang);
  const payload = { status: 'success', ui_lang: args.lang };
  return textToolResult(payload, { structuredContent: payload });
});

server.registerTool('app_export_xlsx', {
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  description: 'Preview an Excel output path or export the current viewer sheets to a new .xlsx file without replacing any existing file.',
  inputSchema: {
    type: 'object',
    properties: {
      file_path: { type: 'string' },
      sheets_json: { type: 'string' },
      mode: { type: 'string', enum: ['hierarchy', 'testcase', 'metersphere', 'tapd'] },
      platform: { type: 'string', enum: ['generic', 'metersphere', 'tapd'] },
      lang: { type: 'string', enum: ['auto', 'en', 'zh'] },
      dry_run, output_filepath: string,
    },
    required: ['sheets_json'],
  },
  _meta: APP_ONLY_META,
}, (args, { viewer }) => {
  return appResult(() => viewer.exportExcel(args, safeWorkspacePaths()));
});

export const TOOLS = server.listTools();

export function handleToolCall(name, args = {}, context) {
  return server.callTool(name, args, context);
}
