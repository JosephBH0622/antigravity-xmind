---
name: xmind
description: Create, read (including multimodal embedded images), visualize in the built-in Xmind Viewer side pane, surgically edit/move/reorder, link to source code lines, analyze, export (Markdown, Mermaid, JSON, Hierarchy Excel .xlsx, and QA Test-Case Excel .xlsx), translate, and convert .xmind mind maps (EN/中文) using the xmind_mcp MCP server. Use whenever the user asks to view/open an .xmind file, generate or modify a mind map, extract embedded Xmind images, export .xmind to Excel/Markdown/Mermaid, or convert Markdown, TXT, HTML, Word (.docx), Excel (.xlsx), or CSV/TSV files into .xmind format.
---

# Xmind Mind Map & Side Pane Viewer Skill (`xmind_mcp` v2.1)

Use the `xmind_mcp` MCP server tools (via `call_mcp_tool` with `ServerName: "xmind_mcp"`) to create, surgically update, inspect embedded images, convert, export, analyze, translate, and display `.xmind` mind maps in Antigravity's built-in **Xmind Viewer** side pane.

> **Specialized Domain Skills**: When the task specifically involves **codebase architecture mapping** (`xmind-codebase-architect`), **QA test-case design & Excel test suites** (`xmind-qa-testcases`), or **academic paper / multi-paper literature synthesis** (`xmind-paper-synthesis`), also read the corresponding domain skill for structured methodology.

## Core Workflow & Mandatory Side Pane Link

1. **Always use absolute filesystem paths** for all input/output file arguments. When an active workspace is open and the user has not specified another directory, save new `.xmind` files inside the active workspace.
2. **Prefer `update_mind_map` for existing mind maps**: When adding, moving, reordering, renaming, linking source files, adding relationships/boundaries/summaries, or updating markers/notes/labels in an existing `.xmind` file, use `update_mind_map` rather than rewriting the file with `create_mind_map` — this avoids token truncation and preserves Xmind desktop themes, floating topics, callouts, and embedded attachments.
3. **Inspect embedded images when reading user `.xmind` files**: If `read_xmind_file` reports `images_count > 0` (or topics carry `image.src`), call `extract_xmind_images` so you can visually inspect the embedded diagrams/screenshots via native MCP multimodal image blocks.
4. **Always emit the one-click Side Pane viewer pill**: After creating, updating, converting, translating, reading, or opening any `.xmind` file, include this clickable link in your chat response:

   ```markdown
   [🧠 <filename.xmind>](sidecar://xmind/xmind_viewer/ui.html)
   ```

5. **Bilingual support (English & 中文)**: Respond and author mind map content in the language the user is using (unless cross-language output or translation is requested). Pass `lang: "en"` or `lang: "zh"` (or `"auto"`) to `analyze_mind_map` and `export_xmind` as appropriate.

## MCP Tool Reference (10 Tools in `xmind_mcp`)

| Tool | Required Args | Optional Args | Purpose |
| :--- | :--- | :--- | :--- |
| `open_xmind_viewer` | *(none)* | `file_path`, `active_sheet` | Activates an `.xmind` file in the built-in **Xmind Viewer** side pane and full-page global view. |
| `create_mind_map` | `title` | `topics_json`, `output_path`, `sheet_title`, `relationships_json`, `sheets_json` | Creates a new single-sheet or multi-sheet `.xmind` file (supporting markers, notes, labels, `vscode://file/...` code links, relationships, boundaries, and summaries). |
| `read_xmind_file` | `file_path` | `sheet_index`, `max_depth` | Reads sheets, topic IDs, titles, notes, labels, markers, hyperlinks/code links, image refs, boundaries, summaries, cross-branch relationships, and node statistics. Use `max_depth` (e.g., `2`) first on large maps. |
| `extract_xmind_images` | `file_path` | `output_dir`, `max_images`, `include_vision_blocks` | Extracts embedded images (`resources/*`) from an `.xmind` archive, maps each image to its exact `topic_path`, optionally saves image files to disk, and returns native MCP multimodal `image` blocks for AI vision. |
| `update_mind_map` | `file_path`, `operations_json` | `output_path`, `sheet_index` | Surgically edits topics (`add_child`, `add_sibling`, `rename`, `set_notes`, `set_labels`, `set_markers`, `set_href`, `move`, `reorder`, `delete`) and cross-branch metadata (`add_relationship`, `remove_relationship`, `add_boundary`, `clear_boundaries`, `add_summary`, `clear_summaries`). |
| `analyze_mind_map` | `file_path` | `lang` (`"auto"`, `"en"`, `"zh"`) | Computes node/leaf counts, depth distribution, branch balance, dense-node alerts, marker/image/code-link/relationship counts, and bilingual structural recommendations. |
| `convert_to_xmind` | `source_filepath` | `output_filepath` | Converts `.md`, `.txt`, `.html`, `.docx`, `.xlsx`, `.csv`, or `.tsv` directly into `.xmind`. |
| `export_xmind` | `file_path` | `format` (`"markdown"`, `"mermaid"`, `"json"`, `"xlsx"`, `"testcase_xlsx"`), `output_filepath`, `lang` | Exports `.xmind` to Markdown outline, Mermaid `mindmap`, clean JSON, multi-level Hierarchy Excel (`.xlsx`), or smart QA Test-Case Excel (`.xlsx`). |
| `list_xmind_files` | *(none)* | `directory`, `recursive`, `pattern`, `max_depth` | Lists `.xmind` files in a directory sorted by modification time. |
| `translate_xmind_titles` | `source_filepath` | `output_filepath`, `target_lang`, `overwrite` | Translates all topic titles to `target_lang` (e.g., `"en"`, `"zh-CN"`, `"ja"`) while preserving structure and metadata. |

## Topic Rich Metadata & Visual Markers

Each topic object in `topics_json`, `sheets_json`, or `add_child`/`add_sibling` supports:
- `title` (string): Topic title.
- `notes` (string): Detailed plain-text notes/context.
- `labels` (string[]): Tag pills.
- `markers` (string[]): Xmind marker IDs rendered directly on Canvas & Outline:
  - Priority: `"priority-1"` (`P1`), `"priority-2"` (`P2`), `"priority-3"` (`P3`), `"priority-4"` (`P4`)
  - Task progress: `"task-start"` (`○`), `"task-oct"` / `"task-quarter"`, `"task-half"` (`◐`), `"task-3oct"`, `"task-done"` (`✓`)
  - Flags & stars: `"star-orange"` (`★`), `"flag-red"` (`⚑`)
- `href` (string) or `code_file` (absolute path) + `code_line` (1-based integer):
  - Web/internal links: `"https://..."`, `"mailto:..."`, `"xmind:#<topicId>"`
  - IDE source-code jump links: pass `"code_file": "/abs/workspace/src/auth.ts", "code_line": 42` (or `"href": "vscode://file/abs/workspace/src/auth.ts:42"`), which renders a clickable `</>` badge on the node!
- `boundaries` (`[{ "range": "(0, 2)", "title": "Core Layer" }]`): Dashed boundary box around child index range `start..end` (inclusive).
- `summaries` (`[{ "range": "(0, 1)", "title": "Shared SLA" }]`): Summary bracket & summary topic spanning child index range `start..end` (inclusive).

## Surgical `update_mind_map` Action Reference

Target nodes via exact `target_id` (from `read_xmind_file`) or `>` / `/`-delimited `target_path`:

```json
{
  "file_path": "/abs/workspace/Architecture_Plan.xmind",
  "operations_json": "[{\"action\":\"move\",\"target_path\":\"Legacy > Auth Helper\",\"new_parent_path\":\"Core Security\",\"index\":0},{\"action\":\"reorder\",\"target_path\":\"Core Security > Token Service\",\"offset\":-1},{\"action\":\"set_markers\",\"target_path\":\"Core Security > Auth Helper\",\"markers\":[\"priority-1\",\"task-half\"]},{\"action\":\"set_href\",\"target_path\":\"Core Security > Auth Helper\",\"code_file\":\"/abs/workspace/src/security/auth.ts\",\"code_line\":88},{\"action\":\"add_relationship\",\"source_path\":\"API Gateway\",\"target_path\":\"Core Security > Auth Helper\",\"title\":\"verifies JWT\"},{\"action\":\"add_boundary\",\"target_path\":\"Core Security\",\"start_index\":0,\"end_index\":1,\"title\":\"Zero-Trust Zone\"},{\"action\":\"add_summary\",\"target_path\":\"Core Security\",\"start_index\":0,\"end_index\":1,\"title\":\"Audited before GA\"}]"
}
```
