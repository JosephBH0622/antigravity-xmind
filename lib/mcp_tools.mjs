/** Public tool descriptions and private app bridge schemas, also used by the documentation builder. */
import { ACTIONS, ACTION_ALIASES, FORMAT_WARNING, FORMATS } from './interface.mjs';

export const APP_URI = 'ui://xmind/viewer.html';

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

// Hints describe the full operation, including optional overwrites and remote
// translation. Open, read and analyze publish a new viewer revision. App-only
// loads update recents without publishing revisions. Hints are advisory.
export const TOOLS = [
  {
    name: 'open_xmind_viewer',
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
  },
  {
    name: 'create_mind_map',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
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
            'Optional JSON-encoded array of multi-sheet objects `[{"title":"Sheet 1","theme":"dark","rootTopic":{"title":"Root","structure_class":"fishbone","children":[...]},"relationships":[...]}]`.',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'read_xmind_file',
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
  },
  {
    name: 'update_mind_map',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    title: 'Update Xmind Mind Map Incrementally',
    description:
      'Edit topics and sheets atomically. Select by ID or exact unique path. Use dry_run for previews, expected_version to detect stale files, and filter: { "all": true } for an intentional full-sheet batch.',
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
  },
  {
    name: 'diff_mind_maps',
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
      },
      required: ['base_file_path'],
    },
  },
  {
    name: 'search_mind_map',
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
      },
    },
  },
  {
    name: 'convert_to_xmind',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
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
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    title: 'Export Xmind to Markdown / Mermaid / PKM (.canvas/.opml/.mm) / Tasks / Excel & QA Suites',
    description:
      'Export an .xmind mind map to `markdown`, `mermaid`, `json`, `opml` (OPML 2.0), `mm` (FreeMind 1.0.1), `canvas` (Obsidian JSON Canvas 1.0), `tasks_md` (Action-Item Checklist), `xlsx` (Hierarchy Excel), `testcase_xlsx` (Generic QA Excel), `metersphere_xlsx` (MeterSphere QA Excel), `tapd_xlsx` (Tencent TAPD QA Excel), `zentao_csv` (ZenTao UTF-8 BOM CSV), or `testlink_xml` (TestLink XML).',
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
      },
      required: ['file_path'],
    },
  },
  {
    name: 'extract_xmind_images',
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
      },
      required: ['file_path'],
    },
  },
  {
    name: 'list_xmind_files',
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
      },
    },
  },
  {
    name: 'translate_xmind_titles',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    title: 'Translate Xmind Topic Titles',
    description:
      'Translate a workbook with a local translations_json dictionary or Google Translate. Without a dictionary, the plugin sends topic titles and target_lang to translate.googleapis.com over HTTPS. Notes are sent only with include_notes=true. Set allow_network=false to require offline translation. Writes a new file by default.',
    inputSchema: {
      type: 'object',
      properties: {
        source_filepath: { type: 'string', description: 'Absolute path to the source .xmind file.' },
        output_filepath: { type: 'string', description: 'Optional absolute output .xmind path.' },
        target_lang: { type: 'string', default: 'en', description: 'Target language code sent with each Google Translate request (e.g. en or zh-CN).' },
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
  },
  // App-only tools for the Global full-screen MCP App view
  {
    name: 'app_get_initial_state',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: 'Load the initial sheet and update viewer recents, or poll for changes without changing the selection.',
    inputSchema: { type: 'object', properties: {} },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_load_xmind',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: 'Load an .xmind file into the MCP App UI and remember the active sheet and recent file.',
    inputSchema: {
      type: 'object',
      properties: { file_path: { type: 'string' } },
      required: ['file_path'],
    },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_save_xmind',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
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
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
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
      },
      required: ['sheets_json'],
    },
    _meta: APP_ONLY_META,
  },
];

const bool = { type: 'boolean' };
const integer = { type: 'integer', minimum: 0 };
const string = { type: 'string' };
const overwrite = { ...bool, default: false, description: 'Permit replacement of an explicit existing output. Default names are unique.' };
const dry_run = { ...bool, default: false, description: 'Preview affected topics or export path and field limitations without writing.' };
const additionalOptions = {
  app_get_initial_state: { poll: bool, rev: { type: 'integer' }, file: string, mtime: { type: 'number' }, version: string },
  app_load_xmind: { active_sheet: integer },
  app_save_xmind: { active_sheet: integer, expected_version: string, overwrite, create_new: bool, save_copy: bool },
  app_export_xlsx: { dry_run, output_filepath: string },
  create_mind_map: { overwrite },
  update_mind_map: { overwrite, dry_run, expected_version: string,
    cleanup_unreferenced: { ...bool, description: 'Explicitly prune unreferenced raster/image files. Other attachments are kept.' } },
  convert_to_xmind: { overwrite },
  diff_mind_maps: { overwrite },
  export_xmind: { overwrite, dry_run, sheet_index: integer },
  extract_xmind_images: { include_unreferenced: bool },
  search_mind_map: {
    offset: integer, leaf_only: bool, title_contains: string, sheet_index: integer,
    search_in: { type: 'array', items: string }, scan_depth: { ...integer, default: 4 },
  },
  list_xmind_files: { limit: { ...integer, default: 100 }, offset: integer },
};
for (const tool of TOOLS) {
  Object.assign(tool.inputSchema.properties, additionalOptions[tool.name] || {});
  if (tool.name === 'export_xmind') tool.description += ' ' + FORMAT_WARNING + ' Use dry_run to check the format before saving.';
  if (tool.name === 'update_mind_map') tool.description += ' Actions include ' + ACTIONS.join(', ') + '. Aliases include ' + Object.keys(ACTION_ALIASES).join(', ') + '.';
}
