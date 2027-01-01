---
name: xmind-mindmap
description: Create, inspect, update, compare, translate and search Xmind workbooks offline. Embed and extract images, convert ten input types, and export thirteen formats including Markdown, OPML, FreeMind, JSON Canvas, Excel and QA suites. Requires Node.js. Supports English and Chinese.
license: MIT
metadata:
  version: "2.4.4"
  author: "Joseph_OY"
---

# Xmind Mind Map Toolkit (`xmind-mindmap` v2.4.4)

Use this skill for local `.xmind` workbooks. Run the CLI with Node.js 22.2 or later, or Node.js 20.15 and newer on the 20.x line. The CLI uses Node's built-in ZIP and file APIs. It works offline and needs no package installation.

The distributed folder includes `PRIVACY.md` and `SECURITY.md` in English and Chinese. Keep the host’s access limited to the files needed for this task. Check before sharing CLI output, especially notes, paths and image data.

## Start with the workbook

Set `SKILL_DIR` to the absolute directory containing this file. Use absolute file paths. On error the CLI writes JSON to stderr and exits with a nonzero status.

```bash
node "$SKILL_DIR/scripts/xmind_cli.mjs" --help
node "$SKILL_DIR/scripts/xmind_cli.mjs" read --file "/work/plan.xmind" --max-depth 2
node "$SKILL_DIR/scripts/xmind_cli.mjs" search --file "/work/plan.xmind" --has-image --limit 100
```

- A full read covers every sheet. Use `--include-notes false` to omit notes. Update and subtree selections default to sheet 0. Sheet indices start at zero. An operation's `sheet_index` selects the sheet for that operation.
- Prefer `target_id` from a read or `topic_id` from a search result. `target_path` must be exact and unique. Use `["Team","A/B"]` for literal components or `"/"` for the root. Ambiguity errors include candidate IDs and paths.
- `search` and `list` return pages of 100 items by default. Use `--limit` (1–500) and `--offset` to continue. Inspect `errors`, `files_truncated` and `truncated`. Directory depth defaults to 4. Use `--scan-depth` for searches or `--max-depth` for listings.
- For an existing map, update the source or choose a separate `--output`. Use `--expected-version` with the latest `file_version` to detect concurrent edits. If it changes, reread the file before editing. Generated names receive a suffix when occupied. Replace an existing named output only when the user intends it and passes `--overwrite`. Exports and visual diffs must never target an input file.
- `translate` requires a JSON dictionary of existing strings to replacement strings. Include `--include-notes` to translate notes. Preserve the source by writing to a separate path. The standalone CLI has no viewer or remote translation service. Partial dictionaries leave unmatched text unchanged. A missing or invalid dictionary stops the operation. Successful translations report `translation_mode: "dictionary"` and `include_notes`.

## Create or replace a workbook

Supply a nonblank `--title` or use `--sheets-file` or `--sheets-json` with at least one named root topic. A missing title without valid sheets stops the command. Use `update` for an incremental change. Creation replaces all contents of an existing destination only with explicit `--overwrite`. To guard a replacement, also give `--output` and `--expected-version` with the destination’s last `file_version`. If it changed, read it again before deciding how to proceed.

```bash
node "$SKILL_DIR/scripts/xmind_cli.mjs" create --title "Project plan" --output "/work/plan.xmind"
node "$SKILL_DIR/scripts/xmind_cli.mjs" create --sheets-file "/work/sheets.json" --output "/work/workbook.xmind"
```

## Edit a map

When `read` reports `interrupted_draft`, offer to preserve it separately. Use `update --file FILE --recover-draft ID --expected-version VERSION --ops-json '[]'` with the reported draft ID and current original version. Recovery cannot be combined with edits or overwrite. The next guarded write also keeps a separate `Recovered-….xmind` copy or `.partial` for incomplete bytes. Report the returned `recovery.file_path`. Do not remove other temporary files. If `LOCK_BUSY` is returned, wait for the other writer. For `VERSION_CONFLICT` reread the original before editing.

For ordinary edits provide a non-empty JSON array via `--ops-file` or `--ops-json`. In a batch, specify a filter or a scope. Only use `"filter":{"all":true}` when every topic is intended. Add `"all_sheets":true` for all sheets. Preview changes and inspect the count before applying a large edit.

```json
[
  {"action":"rename","sheet_index":0,"target_id":"task42","title":"Review"},
  {"action":"batch_update","filter":{"has_image":true},"add_labels":["Illustrated"]}
]
```

```bash
node "$SKILL_DIR/scripts/xmind_cli.mjs" update --file "/work/plan.xmind" --ops-file "/work/edits.json" --dry-run
node "$SKILL_DIR/scripts/xmind_cli.mjs" update --file "/work/plan.xmind" --ops-file "/work/edits.json" --expected-version "VERSION_FROM_READ" --output "/work/review.xmind"
```

A topic can include `title`, `children`, `notes`, `markers`, `labels`, `href`, `code_file` with `code_line`, `structure_class`, `image_path`, `callouts`, `summaries` and `boundaries`. Use `--sheets-file` for multiple sheets with `id`, `title`, `rootTopic` and optional `relationships`. Keep all IDs unique and group ranges contiguous. The root is depth 0 and the maximum depth is 100. New maps can use `classic`, `business`, `dark`, `morandi` or `rainbow`.

### Update operations

   <!-- BEGIN actions -->
   - Supported actions include `add_child`, `add_sibling`, `rename`, `set_notes`, `set_labels`, `set_markers`, `set_href`, `attach_image`, `remove_image`, `set_structure`, `set_theme`, `add_callout`, `remove_callout`, `clear_callouts`, `add_detached`, `move`, `reorder`, `add_relationship`, `remove_relationship`, `add_boundary`, `clear_boundaries`, `add_summary`, `clear_summaries`, `search_and_replace`, `batch_update`, `add_sheet`, `rename_sheet`, `delete_sheet`, `duplicate_sheet`, `delete`.
   - Aliases include `move_topic` for `move`, `add_floating` for `add_detached`, `set_image` for `attach_image`, `clear_image` for `remove_image`, `set_structure_class` for `set_structure`.
   <!-- END actions -->

## Files and exports

- Embed a PNG, JPEG, GIF or WebP up to 15 MiB by setting `image_path`. Use `width`, `height` and `align` when required. `attach_image` and `remove_image` edit an existing topic. Repair missing references before saving. Copies and translations carry resources from the source. A visual diff uses the target map.
- `extract-images --output-dir` writes original images. By default it skips unreferenced resources. `--include-unreferenced` is for deliberate inspection. `--cleanup-unreferenced` on update explicitly removes otherwise unreferenced image files. Inline images have an 18 MiB total budget.
- `convert` accepts `.md`, `.txt`, `.html`, `.docx`, `.xlsx`, `.csv`, `.tsv`, `.opml`, `.mm` and `.canvas`. Keep the original document for formulas, styles and unsupported fields. A Markdown checkbox becomes a task marker.
- `export --dry-run` returns the output path and field limits. Text formats return `content` unless a path is needed for downstream use. Excel presets create a new workbook. Keep the original `.xmind` for embedded images, styles, callouts, summaries and third-party data. Software that strips custom attributes or comments can prevent recovery of sheet boundaries and metadata.
- For QA, group ordered action children under `操作步骤` and expected result children under `预期结果`. Numbered lists separated by newlines or semicolons are also recognized. Match each step to its expected result.
- Only use the `sidecar://xmind/xmind_viewer/ui.html` link inside Antigravity when an installed plugin has activated the workbook. For this standalone CLI, return the resulting local file path.

<!-- BEGIN CLI reference -->
### Export formats

| Format | File | Retained fields and limits |
| --- | --- | --- |
| `markdown` | `.md` | Outline, checkboxes and per-topic metadata in comments. Preserve the comments to recover sheets, markers, labels, notes and links. |
| `mermaid` | `.mmd` | Display-only hierarchy. Punctuation may be escaped for Mermaid. |
| `json` | `.json` | Array of sheets with tree fields, themes and relationships. Resource references only. No JSON import. |
| `opml` | `.opml` | Outline and notes. Toolkit attributes preserve sheet boundaries, markers, labels and links. No relationship edges. |
| `mm` | `.mm` | Outline, links, notes, relationship arrows and toolkit metadata for sheet boundaries, markers and labels. |
| `canvas` | `.canvas` | Cards, groups and edges with generated positions. Preserve xmindSheets and card metadata to recover multiple sheets. |
| `tasks_md` | `.md` | Checklist of actionable topics. |
| `xlsx` | `.xlsx` | Keep hierarchy ID and parent columns for duplicate titles, parent notes, markers, labels and links. Formulas and original styling are not exported. |
| `testcase_xlsx` | `.xlsx` | QA projection of modules, cases, steps, expected results and supported platform fields. |
| `metersphere_xlsx` | `.xlsx` | QA projection of modules, cases, steps, expected results and supported platform fields. |
| `tapd_xlsx` | `.xlsx` | QA projection of modules, cases, steps, expected results and supported platform fields. |
| `zentao_csv` | `.csv` | QA projection of modules, cases, steps, expected results and supported platform fields. |
| `testlink_xml` | `.xml` | QA projection of modules, cases, steps, expected results and supported platform fields. |

## Command reference

- `create --title <value> --sheet-title <value> --output <value> --structure <value> --structure-class <value> --theme <value> --topics-json <value> --topics-file <value> --relationships-json <value> --relationships-file <value> --sheets-json <value> --sheets-file <value> --overwrite [true|false] --expected-version <value>`
- `read --file <value> --sheet-index <n> --max-depth <n> --subtree-id <value> --subtree-path <value> --include-notes [true|false]`
- `extract-images --file <value> --output-dir <value> --output <value> --include-unreferenced [true|false] --include-base64 [true|false]`
- `update --file <value> --output <value> --sheet-index <n> --ops-json <value> --ops-file <value> --overwrite [true|false] --dry-run [true|false] --expected-version <value> --cleanup-unreferenced [true|false] --recover-draft <value>`
- `diff --base <value> --target <value> --git-ref <value> --output-diff <value> --lang <value> --overwrite [true|false]`
- `search --file <value> --dir <value> --query <value> --regex [true|false] --use-regex [true|false] --case-sensitive [true|false] --search-in <value> --todo-only [true|false] --marker <value> --markers <value> --label <value> --labels <value> --has-image [true|false] --has-code-link [true|false] --min-depth <n> --max-depth <n> --sheet-index <n> --leaf-only [true|false] --title-contains <value> --limit <n> --offset <n> --scan-depth <n>`
- `analyze --file <value> --lang <value>`
- `convert --source <value> --output <value> --overwrite [true|false]`
- `export --file <value> --format <value> --output <value> --lang <value> --overwrite [true|false] --dry-run [true|false] --sheet-index <n>`
- `translate --source <value> --output <value> --translations-json <value> --translations-file <value> --include-notes [true|false] --overwrite [true|false]`
- `list --dir <value> --pattern <value> --recursive [true|false] --max-depth <n> --limit <n> --offset <n>`
<!-- END CLI reference -->
