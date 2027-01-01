/** Shared by the plugin, help output, tests and standalone skill builder. */
export const VERSION = '2.4.4';
export function invalidArgument(message) {
  return Object.assign(new Error(message), { code: 'INVALID_ARGUMENT' });
}

// Keep the same error fields across stdio, the side pane and the offline CLI.
// Do not expose stack traces, nested exceptions or raw malformed JSON.
export function toolError(err) {
  const syntax = err instanceof SyntaxError;
  const message = syntax ? 'Invalid JSON. Check the input and try again.'
    : err instanceof Error ? err.message : String(err);
  const code = err?.code || (syntax ? 'INVALID_JSON' : 'TOOL_EXECUTION_FAILED');
  return { status: 'error', code, message, ...(err?.candidates ? { candidates: err.candidates } : {}),
    ...(err?.recovery ? { recovery: err.recovery } : {}) };
}

export const ACTIONS = [
  'add_child', 'add_sibling', 'rename', 'set_notes', 'set_labels', 'set_markers',
  'set_href', 'attach_image', 'remove_image', 'set_structure', 'set_theme',
  'add_callout', 'remove_callout', 'clear_callouts', 'add_detached', 'move',
  'reorder', 'add_relationship', 'remove_relationship', 'add_boundary', 'clear_boundaries',
  'add_summary', 'clear_summaries', 'search_and_replace', 'batch_update',
  'add_sheet', 'rename_sheet', 'delete_sheet', 'duplicate_sheet', 'delete',
];
export const ACTION_ALIASES = {
  move_topic: 'move', add_floating: 'add_detached', set_image: 'attach_image',
  clear_image: 'remove_image', set_structure_class: 'set_structure',
};

const qa = 'QA projection of modules, cases, steps, expected results and supported platform fields.';
export const FORMATS = {
  markdown: ['.md', 'Outline, checkboxes and per-topic metadata in comments. Preserve the comments to recover sheets, markers, labels, notes and links.'],
  mermaid: ['.mmd', 'Display-only hierarchy. Punctuation may be escaped for Mermaid.'],
  json: ['.json', 'Array of sheets with tree fields, themes and relationships. Resource references only. No JSON import.'],
  opml: ['.opml', 'Outline and notes. Toolkit attributes preserve sheet boundaries, markers, labels and links. No relationship edges.'],
  mm: ['.mm', 'Outline, links, notes, relationship arrows and toolkit metadata for sheet boundaries, markers and labels.'],
  canvas: ['.canvas', 'Cards, groups and edges with generated positions. Preserve xmindSheets and card metadata to recover multiple sheets.'],
  tasks_md: ['.md', 'Checklist of actionable topics.'],
  xlsx: ['.xlsx', 'Keep hierarchy ID and parent columns for duplicate titles, parent notes, markers, labels and links. Formulas and original styling are not exported.', 'hierarchy', '_export'],
  testcase_xlsx: ['.xlsx', qa, 'testcase', '_testcases'],
  metersphere_xlsx: ['.xlsx', qa, 'metersphere', '_metersphere'],
  tapd_xlsx: ['.xlsx', qa, 'tapd', '_tapd'],
  zentao_csv: ['.csv', qa],
  testlink_xml: ['.xml', qa],
};
export const FORMAT_ALIASES = {
  md: 'markdown', mmd: 'mermaid', jsoncanvas: 'canvas', freemind: 'mm', tasks: 'tasks_md', testlink: 'testlink_xml',
};
export const FORMAT_WARNING = 'Keep the original .xmind for editing. Exports omit embedded image bytes and may omit desktop styles, extensions, grouping, relationships and other fields outside the selected format.';

// A trailing ? marks a switch that accepts true or false. Numeric switches
// are checked as decimal integers before any file is opened.
export const CLI_OPTIONS = {
  create: 'title sheet-title output structure structure-class theme topics-json topics-file relationships-json relationships-file sheets-json sheets-file overwrite? expected-version',
  read: 'file sheet-index# max-depth# subtree-id subtree-path include-notes?',
  'extract-images': 'file output-dir output include-unreferenced? include-base64?',
  update: 'file output sheet-index# ops-json ops-file overwrite? dry-run? expected-version cleanup-unreferenced? recover-draft',
  diff: 'base target git-ref output-diff lang overwrite?',
  search: 'file dir query regex? use-regex? case-sensitive? search-in todo-only? marker markers label labels has-image? has-code-link? min-depth# max-depth# sheet-index# leaf-only? title-contains limit# offset# scan-depth#',
  analyze: 'file lang',
  convert: 'source output overwrite?',
  export: 'file format output lang overwrite? dry-run? sheet-index#',
  translate: 'source output translations-json translations-file include-notes? overwrite?',
  list: 'dir pattern recursive? max-depth# limit# offset#',
};
export function cliHelp() {
  const commands = Object.fromEntries(Object.entries(CLI_OPTIONS).map(([cmd, flags]) => [
    cmd, flags.split(' ').map(token => '--' + token.replace(/\?$/, ' [true|false]').replace(/#$/, ' <n>') +
      (/[?#]$/.test(token) ? '' : ' <value>')).join(' '),
  ]));
  return {
    skill: 'xmind-mindmap', version: VERSION, commands, actions: ACTIONS, aliases: ACTION_ALIASES,
    defaults: {
      sheet_index: '0 for updates and subtree reads, all for full reads and searches',
      read_include_notes: true, translate_include_notes: false, overwrite: false,
      search_limit: 100, list_limit: 100, directory_depth: 4, offset: 0, lang: 'auto', format: 'markdown',
    },
    usage: [
      'Create requires a nonblank --title or valid --sheets-json / --sheets-file input with named root topics.',
      'For a guarded replacement, use --output, --overwrite and --expected-version from the current destination.',
      'Use --file for an existing workbook. Use --source for convert and translate.',
      'Recover an interrupted draft to a separate file with update --recover-draft ID --expected-version VERSION --ops-json "[]".',
      'Pass JSON inline or in a file. Update requires an operations array. Use --dry-run to preview.',
      'Update edits in place unless --output is given. Other outputs require explicit --overwrite to replace an existing file.',
      'Diff requires --base and either --target or --git-ref. Translate requires a local translations dictionary.',
      'Numeric sheet indices are zero-based. A literal "/" selects the root. An array path matches exact components.',
    ],
    export_formats: FORMATS, export_warning: FORMAT_WARNING,
  };
}
