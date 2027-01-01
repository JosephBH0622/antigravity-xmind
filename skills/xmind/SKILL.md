---
name: xmind
description: Create, read (with subtree zoom & multimodal embedded images), embed local images/diagrams into nodes, visualize in the 6-layout Xmind Viewer side pane (Map/Logic/Org/Fishbone/Timeline/Outline), structurally diff two .xmind versions or Git HEAD, search/rollup TODOs across maps, surgically edit/move/batch-refactor, link to source code lines, export (Markdown, Mermaid, JSON, OPML, FreeMind .mm, Obsidian .canvas, Action Tasks .md, Hierarchy .xlsx, and ZenTao/MeterSphere/TAPD/TestLink QA suites), translate, and convert 10 formats into .xmind (EN/中文).
---

# Xmind Mind Map & Side Pane Viewer Skill (`xmind_mcp` v2.4.4)

Use the `xmind_mcp` MCP server tools (via `call_mcp_tool` with `ServerName: "xmind_mcp"`) to create, surgically update, embed/extract images, structurally diff, search across files, convert, export, analyze, translate, and display `.xmind` mind maps in Antigravity's built-in **Xmind Viewer** side pane.

See [privacy and offline controls](../../PRIVACY.md) and [safe file handling](../../SECURITY.md). Use `return_multimodal_images: false` when only image metadata is needed.

> **Specialized Domain Skills**: Read the matching domain skill when working on:
> - **Codebase architecture & refactoring blast radius**: `xmind-codebase-architect`
> - **PRD/API QA test-case design & ZenTao/MeterSphere/TAPD/TestLink suites**: `xmind-qa-testcases`
> - **Academic paper & multi-paper literature synthesis**: `xmind-paper-synthesis`
> - **Bug debugging, Fishbone root-cause analysis (RCA) & incident timelines**: `xmind-incident-rca`

## Core Workflow & Mandatory Side Pane Link

1. **Always use absolute filesystem paths** for all file arguments. Save new `.xmind` files inside the active workspace unless another directory is requested.
2. **Use windowed reads & surgical/batch updates on large maps**: On 200+ node maps, pass `max_depth: 2` or `subtree_id` / `subtree_path` to `read_xmind_file` (or query with `search_mind_map`), and apply targeted or batch edits via `update_mind_map` (`search_and_replace`, `batch_update`, `move`, etc.) instead of regenerating the file.
3. **Full-duplex multimodal images**:
   - **Reading**: When `read_xmind_file` reports `images_count > 0`, call `extract_xmind_images` to inspect embedded diagrams/screenshots via native MCP vision blocks.
   - **Writing**: Embed local PNG/JPEG/GIF/WebP diagrams or screenshots directly into `.xmind` nodes via `"image_path": "/abs/path/chart.png"` in `create_mind_map` or `{"action": "attach_image", "target_path": "...", "image_path": "..."}` in `update_mind_map`.
4. **Always emit the one-click Side Pane viewer pill** after creating, updating, diffing (with `output_diff_path`), converting, translating, reading, or opening any `.xmind` file:

   ```markdown
   [🧠 <filename.xmind>](sidecar://xmind/xmind_viewer/ui.html)
   ```

5. **Bilingual support (`EN / 中文`)**: Match the user's language in topic titles and structural reports (`lang: "auto" | "en" | "zh"`).

## Safe editing and interchange

- Create with a nonblank `title` or a nonempty `sheets_json` array with named roots. Never create over a workbook to edit only one branch. For an authorized replacement supply `output_path`, `overwrite: true` and the latest destination `file_version` as `expected_version`.
- For online translation, `max_requests` includes retries (200 by default, 1–1,000) and `max_retries` is 0 or 1 (default 1). Check `failed_titles` before sharing output. Cancel through the MCP request ID. Partial translations can only write to new files.
- Unknown tools and malformed argument containers are protocol errors. For execution failures read the result’s error code and message before retrying. See [tested tool behavior](../../TOOL_BEHAVIOR.md).

- When `interrupted_draft` is present, offer `update_mind_map` with the original `file_path`, `expected_version`, `recover_draft` set to its ID and `operations_json` set to `"[]"`. Report the recovery copy's location. Do not replace the original with a recovered copy or delete unrelated temporary files. For `LOCK_BUSY` wait for the other writer.
- Read the current `file_version` before an update. Pass it back as `expected_version`. If the file changed, reread and reapply the requested operations. Use `dry_run: true` before bulk updates or to preview an export.
- A full read covers all sheets. An update or subtree read defaults to sheet 0. An operation may supply its own zero-based `sheet_index`. Use `target_id` or an exact, unique `target_path`. An array such as `["Team","A/B"]` preserves literal separators. `"/"` selects the root. Inspect candidate IDs when a title is ambiguous.
- Batch filters must be specific. For a deliberate whole-sheet edit use `"filter":{"all":true}`. Apply `all_sheets: true` only when intended. A missing or invalid selector should be corrected before retrying.
- A normal update saves in place. Automatic output names avoid existing files. Only set `overwrite: true` when replacing an explicitly named output is intended. Never export or write a visual diff over its inputs.
- Search and listing return 100 results per page by default. Use `limit` (1–500) and `offset` for more. Check `errors`, `files_truncated` and `truncated` separately. Use `scan_depth` for directory search and `max_depth` for directory listing. Both default to 4.
- For local-only translation, pass `translations_json` and `allow_network: false`. Unmatched text stays unchanged. With no dictionary the plugin sends distinct, nonblank topic titles and the target language to Google Translate at `translate.googleapis.com` over HTTPS. Mention this before an online translation. Include note text only if the user intends it by setting `include_notes: true`. The workbook archive and image bytes stay local.
- Search and listing only read. Open, read and analyze also update recent files and notify the viewer. Review output paths and overwrite flags on file-writing tools. Repeating a call that picks a new filename can create multiple files.
- Keep the original workbook. The export formats omit embedded images and may omit extension fields, styles, grouping or relationships. The viewer’s PNG and SVG exports are separate from these document formats. Inspect `warnings` and Diff’s `comparison_scope`.

<!-- BEGIN MCP reference -->
## Public MCP tools (12 in `xmind_mcp`)

| Tool | Required arguments | Optional arguments |
| --- | --- | --- |
| `open_xmind_viewer` | — | `file_path`, `active_sheet` |
| `create_mind_map` | `title` or `sheets_json` | `topics_json`, `structure_class`, `theme`, `relationships_json`, `output_path`, `sheet_title`, `overwrite`, `expected_version` |
| `read_xmind_file` | `file_path` | `sheet_index`, `max_depth`, `subtree_id`, `subtree_path`, `include_notes` |
| `update_mind_map` | `file_path`, `operations_json` | `output_path`, `sheet_index`, `overwrite`, `dry_run`, `expected_version`, `recover_draft`, `cleanup_unreferenced` |
| `analyze_mind_map` | `file_path` | `lang` |
| `diff_mind_maps` | `base_file_path` | `target_file_path`, `git_ref`, `output_diff_path`, `lang`, `overwrite` |
| `search_mind_map` | — | `file_path`, `directory`, `query`, `use_regex`, `case_sensitive`, `markers`, `labels`, `todo_only`, `has_code_link`, `has_image`, `min_depth`, `max_depth`, `limit`, `offset`, `leaf_only`, `title_contains`, `sheet_index`, `search_in`, `scan_depth` |
| `convert_to_xmind` | `source_filepath` or `source_file` | `output_filepath`, `output_file`, `overwrite` |
| `export_xmind` | `file_path` | `format`, `output_filepath`, `lang`, `overwrite`, `dry_run`, `sheet_index` |
| `extract_xmind_images` | `file_path` | `output_dir`, `return_multimodal_images`, `include_vision_blocks`, `max_images`, `include_unreferenced` |
| `list_xmind_files` | — | `directory`, `recursive`, `pattern`, `max_depth`, `limit`, `offset` |
| `translate_xmind_titles` | `source_filepath` | `output_filepath`, `target_lang`, `max_requests`, `max_retries`, `allow_network`, `include_notes`, `translations_json`, `overwrite` |

Create requires a nonblank title or named sheets. Supply `source_filepath` (or legacy `source_file`) for conversion. For a diff, supply a target file or a Git reference. Search accepts one file or one directory and defaults to the working directory.

### Update actions

<!-- BEGIN actions -->
- Supported actions include `add_child`, `add_sibling`, `rename`, `set_notes`, `set_labels`, `set_markers`, `set_href`, `attach_image`, `remove_image`, `set_structure`, `set_theme`, `add_callout`, `remove_callout`, `clear_callouts`, `add_detached`, `move`, `reorder`, `add_relationship`, `remove_relationship`, `add_boundary`, `clear_boundaries`, `add_summary`, `clear_summaries`, `search_and_replace`, `batch_update`, `add_sheet`, `rename_sheet`, `delete_sheet`, `duplicate_sheet`, `delete`.
- Aliases include `move_topic` for `move`, `add_floating` for `add_detached`, `set_image` for `attach_image`, `clear_image` for `remove_image`, `set_structure_class` for `set_structure`.
<!-- END actions -->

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
<!-- END MCP reference -->

## Layouts (`structure_class`), Themes (`theme`) & Rich Node Fields

- **`structure_class`** supports `balanced`, `logic_right`, `logic_left`, `org_down`, `org_up`, `fishbone_left`, `fishbone_right`, `timeline_horizontal`, `timeline_vertical`, `treetable`, `tree_left` and `tree_right`. `fishbone` and `timeline` default to left-headed and horizontal. Official `org.xmind.ui.*` identifiers are also accepted. The viewer previews these structures with five graphical layouts and an outline. It keeps the original structure until you explicitly change the graphical layout.
- **`theme`** (sheet-level preset): `"classic"`, `"business"`, `"dark"`, `"morandi"`, `"rainbow"`.
- **Topic fields**: `title`, `notes`, `labels`, `markers` (`priority-1..4`, `task-start`, `task-half`, `task-done`, `star-orange`, `flag-red`), `href` or `code_file` + `code_line` (`vscode://file/<abs_path>:<line>`), `image_path` (local `.png`/`.jpg`/`.gif`/`.webp`), `structure_class`, `callouts` (`[{"title": "Important!"}]`), `boundaries`, `summaries`.
