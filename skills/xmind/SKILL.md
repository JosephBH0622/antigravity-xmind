---
name: xmind
description: Create, read, visualize in the built-in Xmind Viewer side pane, incrementally edit, analyze, export, translate, and convert .xmind mind maps (EN/中文) using the xmind_mcp MCP server. Use whenever the user asks to view/open an .xmind file, generate or modify a mind map, analyze mind map hierarchy, export .xmind to Markdown/Mermaid, or convert Markdown, TXT, HTML, Word (.docx), Excel (.xlsx), or CSV/TSV files into .xmind format.
---

# Xmind Mind Map & Side Pane Viewer Skill (`xmind_mcp`)

Use the `xmind_mcp` MCP server tools (via `call_mcp_tool` with `ServerName: "xmind_mcp"`) to create, surgically update, convert, export, analyze, translate, and display `.xmind` mind maps in Antigravity's built-in **Xmind Viewer** side pane.

## Core Workflow & Mandatory Side Pane Link

1. **Always use absolute filesystem paths** for all input/output file arguments. When an active workspace is open and the user has not specified another directory, save new `.xmind` files inside the active workspace.
2. **Prefer `update_mind_map` for existing mind maps**: When adding branches, renaming topics, or updating notes/labels in an existing `.xmind` file, use `update_mind_map` rather than rewriting the entire file with `create_mind_map` — this is faster, avoids token truncation on large maps, and preserves Xmind desktop themes, markers, hyperlinks, and embedded attachments.
3. **Always emit the one-click Side Pane viewer pill**: After creating, updating, converting, translating, reading, or opening any `.xmind` file, include this clickable link in your chat response:

   ```markdown
   [🧠 <filename.xmind>](sidecar://xmind/xmind_viewer/ui.html)
   ```

4. **Bilingual support (English & 中文)**: Respond and author mind map content in the language the user is using (unless cross-language output or translation is requested). Pass `lang: "en"` or `lang: "zh"` (or `"auto"`) to `analyze_mind_map` as appropriate.

## MCP Tool Reference (`xmind_mcp`)

| Tool | Required Args | Optional Args | Purpose |
| :--- | :--- | :--- | :--- |
| `open_xmind_viewer` | *(none)* | `file_path`, `active_sheet` | Activates an `.xmind` file in the built-in **Xmind Viewer** side pane (and full-page global view). |
| `create_mind_map` | `title` | `topics_json`, `output_path`, `sheet_title`, `sheets_json` | Creates a new single-sheet or multi-sheet `.xmind` file (compatible with Xmind Zen/2020+ and Xmind 8). |
| `read_xmind_file` | `file_path` | `sheet_index` | Reads all sheets, topic IDs, titles, notes, labels, and node statistics from an `.xmind` file. |
| `update_mind_map` | `file_path`, `operations_json` | `output_path`, `sheet_index` | Surgically applies `add_child`, `add_sibling`, `rename`, `set_notes`, `set_labels`, or `delete` operations by `target_id` or `target_path`. |
| `analyze_mind_map` | `file_path` | `lang` (`"auto"`, `"en"`, `"zh"`) | Computes node/leaf counts, depth distribution, branch balance, dense-node alerts, and bilingual recommendations. |
| `convert_to_xmind` | `source_filepath` | `output_filepath` | Converts `.md`, `.txt`, `.html`, `.docx`, `.xlsx`, `.csv`, or `.tsv` directly into `.xmind`. |
| `export_xmind` | `file_path` | `format` (`"markdown"`, `"mermaid"`, `"json"`), `output_filepath` | Exports an `.xmind` file into structured Markdown outline, Mermaid `mindmap` syntax, or clean JSON. |
| `list_xmind_files` | *(none)* | `directory`, `recursive`, `pattern`, `max_depth` | Lists `.xmind` files in a directory sorted by modification time. |
| `translate_xmind_titles` | `source_filepath` | `output_filepath`, `target_lang`, `overwrite` | Translates all topic titles to `target_lang` (e.g., `"en"`, `"zh-CN"`, `"ja"`) and writes a new `.xmind` file. |

## Schema Examples

### Creating a Mind Map (`create_mind_map`)

```json
{
  "title": "Product Launch Plan",
  "output_path": "/absolute/workspace/Product_Launch_Plan.xmind",
  "topics_json": "[{\"title\":\"Research\",\"labels\":[\"Phase 1\"],\"notes\":\"Complete user interviews by Friday\",\"children\":[{\"title\":\"User Interviews\"},{\"title\":\"Competitor Matrix\"}]},{\"title\":\"Execution\",\"children\":[{\"title\":\"Beta Release\"},{\"title\":\"GA Rollout\"}]}]"
}
```

### Surgical Incremental Editing (`update_mind_map`)

`operations_json` is a JSON-encoded array of operation objects. Target a node either by exact `target_id` (from `read_xmind_file`) or slash/`>`-delimited `target_path`:

```json
{
  "file_path": "/absolute/workspace/Product_Launch_Plan.xmind",
  "operations_json": "[{\"action\":\"add_child\",\"target_path\":\"Execution > Beta Release\",\"topics\":[{\"title\":\"Telemetry Checklist\"},{\"title\":\"Rollback Plan\"}]},{\"action\":\"set_notes\",\"target_path\":\"Research\",\"notes\":\"Updated scope approved.\"},{\"action\":\"rename\",\"target_path\":\"Execution > GA Rollout\",\"title\":\"Global Launch\"}]"
}
```
