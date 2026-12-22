---
name: xmind
description: Create, read (with subtree zoom & multimodal embedded images), embed local images/diagrams into nodes, visualize in the 6-layout Xmind Viewer side pane (Map/Logic/Org/Fishbone/Timeline/Outline), structurally diff two .xmind versions or Git HEAD, search/rollup TODOs across maps, surgically edit/move/batch-refactor, link to source code lines, export (Markdown, Mermaid, JSON, OPML, FreeMind .mm, Obsidian .canvas, Action Tasks .md, Hierarchy .xlsx, and ZenTao/MeterSphere/TAPD/TestLink QA suites), translate, and convert 10 formats into .xmind (EN/中文).
---

# Xmind Mind Map & Side Pane Viewer Skill (`xmind_mcp` v2.2)

Use the `xmind_mcp` MCP server tools (via `call_mcp_tool` with `ServerName: "xmind_mcp"`) to create, surgically update, embed/extract images, structurally diff, search across files, convert, export, analyze, translate, and display `.xmind` mind maps in Antigravity's built-in **Xmind Viewer** side pane.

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

## MCP Tool Reference (12 Tools in `xmind_mcp`)

| Tool | Required Args | Optional Args | Purpose |
| :--- | :--- | :--- | :--- |
| `open_xmind_viewer` | *(none)* | `file_path`, `active_sheet` | Activates an `.xmind` file in the built-in **Xmind Viewer** side pane and full-page view. |
| `create_mind_map` | `title` | `topics_json`, `output_path`, `sheet_title`, `structure_class`, `theme`, `relationships_json`, `sheets_json` | Creates a single- or multi-sheet `.xmind` file supporting `image_path` embeds, `structure_class` layouts, `theme` presets, `callouts`, `markers`, `code_file`+`code_line`, `boundaries`, `summaries`, and `relationships`. |
| `read_xmind_file` | `file_path` | `sheet_index`, `max_depth`, `subtree_id`, `subtree_path`, `include_notes` | Reads sheets, topic IDs, metadata, layouts, callouts, relationships, and stats; zoom into a single branch on huge maps via `subtree_id` / `subtree_path`. |
| `extract_xmind_images` | `file_path` | `output_dir`, `max_images`, `include_vision_blocks` | Extracts embedded `resources/*` images with `topic_path` provenance and returns native MCP multimodal `image` blocks. |
| `update_mind_map` | `file_path`, `operations_json` | `output_path`, `sheet_index` | Surgical & batch mutations: topic CRUD, `move`, `reorder`, `attach_image`/`remove_image`, `set_structure`, `set_theme`, `add_callout`/`remove_callout`, `add_detached`, `add_relationship`, `add_boundary`, `add_summary`, `search_and_replace`, `batch_update`, and multi-sheet `add_sheet`/`rename_sheet`/`delete_sheet`/`duplicate_sheet`. |
| `diff_mind_maps` | `base_file_path` | `target_file_path`, `git_ref` (e.g. `"HEAD"`), `output_diff_path`, `lang` | 3-tier structural diff (`ID` → `path` → `similarity`) detecting Added, Removed, Moved, Renamed, and Metadata-Changed topics/relationships; optionally writes an annotated visual review `.xmind` to `output_diff_path`. |
| `search_mind_map` | *(file or dir)* | `file_path`, `directory`, `query`, `use_regex`, `markers`, `labels`, `todo_only`, `has_code_link`, `has_image`, `limit` | Multi-criteria node search and unfinished `P1–P4` / `task-*` TODO rollup across a single `.xmind` or an entire workspace folder. |
| `analyze_mind_map` | `file_path` | `lang` (`"auto"`, `"en"`, `"zh"`) | Computes depth histograms, branch balance, dense-node alerts, marker/image/callout/code-link/relationship counts, and bilingual recommendations. |
| `convert_to_xmind` | `source_filepath` | `output_filepath` | Converts **10 formats** (`.md` with local images, `.txt`, `.html`, `.docx`, `.xlsx` & `.csv`/`.tsv` with smart QA/hierarchy header re-hydration, `.opml` incl. Mubu notes, FreeMind `.mm`, and Obsidian JSON Canvas `.canvas`) into `.xmind`. |
| `export_xmind` | `file_path` | `format`, `output_filepath`, `lang` | Exports `.xmind` to `markdown`, `mermaid`, `json`, `opml`, `mm` (FreeMind), `canvas` (Obsidian JSON Canvas), `tasks_md` (Action Checklist), `xlsx` (Hierarchy), `testcase_xlsx` (Generic QA), `metersphere_xlsx`, `tapd_xlsx`, `zentao_csv` (UTF-8 BOM), or `testlink_xml`. |
| `list_xmind_files` | *(none)* | `directory`, `recursive`, `pattern`, `max_depth` | Discovers `.xmind` files sorted by modification time. |
| `translate_xmind_titles` | `source_filepath` | `output_filepath`, `target_lang`, `overwrite` | Concurrently translates all topic titles across sheets to `target_lang` while preserving all styles, images, and metadata. |

## Layouts (`structure_class`), Themes (`theme`) & Rich Node Fields

- **`structure_class`** (on root or any sub-branch for mixed layouts!):
  `"balanced"` (`org.xmind.ui.map.unbalanced`), `"logic_right"` (`org.xmind.ui.logic.right`), `"org_down"` (`org.xmind.ui.org-chart.down`), `"fishbone"` (`org.xmind.ui.fishbone.leftHeaded`), `"timeline"` (`org.xmind.ui.timeline.horizontal`), `"treetable"` (`org.xmind.ui.treetable`).
- **`theme`** (sheet-level preset): `"classic"`, `"business"`, `"dark"`, `"morandi"`, `"rainbow"`.
- **Topic fields**: `title`, `notes`, `labels`, `markers` (`priority-1..4`, `task-start`, `task-half`, `task-done`, `star-orange`, `flag-red`), `href` or `code_file` + `code_line` (`vscode://file/<abs_path>:<line>`), `image_path` (local `.png`/`.jpg`/`.gif`/`.webp`), `structure_class`, `callouts` (`[{"title": "Important!"}]`), `boundaries`, `summaries`.
