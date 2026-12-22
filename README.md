<a id="top"></a>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/hero-en-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/hero-en-light.svg" />
    <img alt="Antigravity Xmind — Native Side Pane Mind Map Canvas & Zero-Dependency MCP Server" src="./assets/hero-en-light.svg" width="100%" />
  </picture>
</p>

<div align="center">

[![Release](https://img.shields.io/github/v/release/JosephBH0622/antigravity-xmind?style=flat-square&logo=github&logoColor=white&label=Release&labelColor=1e293b&color=ff5f38)](https://github.com/JosephBH0622/antigravity-xmind/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/JosephBH0622/antigravity-xmind/ci.yml?branch=main&style=flat-square&logo=githubactions&logoColor=white&label=CI&labelColor=1e293b&color=10b981)](https://github.com/JosephBH0622/antigravity-xmind/actions/workflows/ci.yml)
[![Zero Deps](https://img.shields.io/badge/Deps-Zero-2563eb?style=flat-square&logo=nodedotjs&logoColor=white&labelColor=1e293b)](#architecture)
[![Platform](https://img.shields.io/badge/OS-macOS_%7C_Linux_%7C_Win-475569?style=flat-square&labelColor=1e293b)](#quick-start)
[![Bilingual](https://img.shields.io/badge/i18n-EN_%7C_%E4%B8%AD%E6%96%87-7c3aed?style=flat-square&labelColor=1e293b)](#highlights)
[![License: MIT](https://img.shields.io/badge/License-MIT-0d9488?style=flat-square&labelColor=1e293b)](./LICENSE)

**English** · [简体中文](./README.zh-CN.md)

[Highlights](#highlights) · [Quick Start](#quick-start) · [Architecture](#architecture) · [Format Matrix](#formats) · [MCP Tools](#mcp-tools) · [Domain Skills](#domain-skills) · [Shortcuts](#shortcuts) · [Security & CI](#testing)

</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/preview-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/preview-light.svg" />
    <img alt="Antigravity Xmind Side Pane Viewer & Chat Integration Showcase" src="./assets/preview-light.svg" width="100%" />
  </picture>
</p>

---

<a id="highlights"></a>

## ✨ Why Antigravity Xmind?

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/features-en-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/features-en-light.svg" />
    <img alt="Side pane and full-screen editor, images, diff, 12 public MCP tools and 5 built-in skills" src="./assets/features-en-light.svg" width="100%" />
  </picture>
</p>

---

<a id="quick-start"></a>

## 🚀 Quick Start

Clone the repository into the Antigravity plugin directory. Use Node.js 22.2 or newer, or 20.15 and newer on the 20.x line. The plugin runs without a build step or additional runtime packages.

**macOS / Linux**

```bash
git clone https://github.com/JosephBH0622/antigravity-xmind.git ~/.gemini/config/plugins/xmind
```

**Windows (PowerShell)**

```powershell
git clone https://github.com/JosephBH0622/antigravity-xmind.git "$env:USERPROFILE\.gemini\config\plugins\xmind"
```

The plugin includes **12 public MCP tools**, 5 internal viewer calls and 5 built-in skills. The side pane and full-screen editor share file handling, English and Chinese controls, 5 themes, 5 graphical views and an outline. Save any open drafts before reloading the plugin after an upgrade.

### Standalone skill

Run `node tools/build.mjs` to produce `dist/xmind-mindmap.zip` and its verified extraction. Install the extracted directory and follow [SKILL.md](./skill/SKILL.md) for the 11 offline CLI commands. Both editions share 30 update actions and 5 aliases. The plugin provides the viewer, chat controls, MCP image blocks and an optional online translator. The CLI uses a local dictionary.

### Editing and saving

- **Output files**. Automatic names avoid existing files. Replacing an explicit destination requires confirmation or `overwrite: true` (`--overwrite` in the CLI). Exports and visual diffs cannot replace their inputs. Hierarchy workbooks use `*_export.xlsx`, then `*_export_2.xlsx` and so on.
- **Concurrent changes**. The viewer checks the version before saving. If another editor has written to disk, save a separate copy of the draft and reopen the original. CLI and MCP updates edit in place by default. Return the last read's `file_version` as `expected_version` to catch intervening edits. Preview large changes with `dry_run` or `--dry-run`.
- **Exact targets**. Index sheets from zero. An operation can supply its own `sheet_index`. Prefer `target_id`, or use an unambiguous exact title, path or component array such as `["Design","A/B"]`. Use `"/"` for the root. Ambiguity errors include candidates. Empty or unknown filters fail. Use `"filter":{"all":true}` only when deliberately editing the entire sheet.
- **Layouts**. Layout and fold changes can be undone. The viewer previews some structures, such as left logic, tree table and vertical timeline, with a related view. Saving without a layout change leaves the original structure intact. The maximum topic depth is 100 with the root at zero. Excess depth stops a write.
- **Search and comparison**. Search and list use `limit` and `offset`. The default page size is 100, with a maximum of 500 and a default directory depth of 4. Check `errors`, `files_truncated` and `truncated` separately. Diff results list compared fields and exclusions in `comparison_scope`. Exclusions include unrelated attachments, rich-text formatting and unknown extensions.

### Try It in Chat

| Workflow | Example Prompt |
| :--- | :--- |
| **Codebase → Code-Linked Map** | `"Reverse-engineer this repository into a multi-sheet Xmind architecture map (Org Chart + Logic) with clickable </> source line links and dark theme."` |
| **PRD Diff → QA Suites** | `"Diff PRD_v1.xmind vs PRD_v2.xmind, update Checkout_QA.xmind with P0–P3 cases, and export ZenTao CSV + MeterSphere .xlsx + TestLink XML."` |
| **Incident Fishbone RCA** | `"Analyze this stack trace and outage log into a Fishbone root-cause + Timeline postmortem Xmind map and export a tasks_md action checklist."` |
| **PKM & Multimodal Sync** | `"Convert ./vault/system-design.canvas (or notes.opml / map.mm) into .xmind and embed ./diagrams/flow.png onto the Gateway node."` |

---

<a id="architecture"></a>

## 🏗️ Architecture & Data Flow

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/architecture-en-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/architecture-en-light.svg" />
    <img alt="Antigravity Xmind Zero-Dependency End-to-End Architecture Diagram" src="./assets/architecture-en-light.svg" width="100%" />
  </picture>
</p>

<details>
<summary><b>📂 Repository Directory Layout</b></summary>

<br />

```text
xmind/
├── plugin.json                        # Antigravity plugin manifest (v2.3.0) & suggested prompts
├── mcp_config.json                    # Zero-dependency Node STDIO MCP configuration
├── assets/                            # Theme-adaptive vector mark, hero & UI diagrams
│   ├── logo.svg
│   ├── hero-{en,zh}-{light,dark}.svg
│   ├── preview-{light,dark}.svg
│   ├── features-{en,zh}-{light,dark}.svg
│   └── architecture-{en,zh}-{light,dark}.svg
├── bin/
│   └── mcp_server.mjs                 # 12-tool JSON-RPC 2.0 MCP server + MCP App UI bridge
├── lib/
│   ├── commands.mjs / interface.mjs / mcp_tools.mjs   # Shared commands, options and formats
│   ├── files.mjs / workbook.mjs       # Version checks, output paths and groups
│   ├── viewer.mjs / text_layout.mjs   # Viewer file service and text layout
│   ├── xmind_codec.mjs                # Hardened ZIP + JSON/XML codec, themes, layouts & image read/write
│   ├── converters.mjs                 # 10-format importer (.canvas/.opml/.mm/QA) + 13-format exporter
│   ├── analyzer.mjs                   # 3-pass structural diff, cross-file search & batch mutator
│   └── state_store.mjs                # Atomic per-conversation & live file-watch state store
├── sidecars/xmind_viewer/
│   ├── sidecar.json                   # Side Pane & Global Full-Page UI registration
│   ├── main.mjs                       # Sidecar backend (RPC, multi-platform XLSX export, live sync)
│   └── ui.html                        # 6-layout canvas (focus breadcrumbs, minimap, themes, lightbox)
├── ui/
│   └── viewer.html                    # Bundled MCP App viewer entrypoint
├── rules/
│   └── AGENTS.md                      # Always-on sidecar:// pill & bilingual matching rule
├── skills/
│   ├── xmind/SKILL.md                 # Core 12-tool orchestration & schema guide
│   ├── xmind-codebase-architect/SKILL.md  # Codebase reverse-engineering & vscode://file links
│   ├── xmind-qa-testcases/SKILL.md    # 6-dimension MECE QA design & ZenTao/MeterSphere/TAPD/TestLink
│   ├── xmind-paper-synthesis/SKILL.md # Academic literature synthesis & full-duplex figure embedding
│   └── xmind-incident-rca/SKILL.md    # 5-Whys Fishbone root-cause analysis & incident timelines
├── skill/                            # Standalone skill and CLI entry point
├── tools/build.mjs                    # Viewer sync and standalone build
└── test/
    ├── run_tests.mjs                  # Plugin and packaged CLI regressions
    ├── image_resources.mjs            # Image and attachment preservation
    ├── upgrade_checks.mjs             # File safety and interoperability
    └── browser/                       # Optional editor and layout tests
```

</details>

---

<a id="formats"></a>

## 🔄 Import and export

There are 10 input types and 13 command export formats. Keep the editable `.xmind`. Preview destinations and field limits with `dry_run: true` on `export_xmind` or `export --dry-run` in the CLI. Command exports omit embedded image bytes.

| Direction | Format | Fields and limits |
| --- | --- | --- |
| Both | Markdown `.md` (`markdown`) | Headings, lists, task checkboxes and notes. Import accepts relative local images. Comments carry sheet and topic metadata. |
| Both | OPML `.opml` and FreeMind `.mm` | Outlines, notes, links and toolkit metadata. FreeMind also carries relationship arrows. OPML reads `_url` and Mubu notes. |
| Both | JSON Canvas `.canvas` | Cards, groups, links and edges. Card height estimates wrapped lines. Actual layout depends on client and font. |
| Both | Hierarchy Excel `.xlsx` (`xlsx`) | One row per topic. Keep ID and parent columns to distinguish duplicate names and preserve parent notes, labels, markers and links. Worksheet names follow Excel restrictions. Formulas and styling stay in the original workbook. |
| Import | `.docx`, `.txt`, `.html`, `.csv`, `.tsv` | Reads applicable headings, paragraphs, lists, links or table structure. Recognized QA headers can rebuild cases. |
| Export | `json`, `mermaid`, `tasks_md` | An array of sheets with themes, relationships and image references, a display hierarchy, or an actionable checklist. |
| QA export | `testcase_xlsx`, `metersphere_xlsx`, `tapd_xlsx`, `zentao_csv`, `testlink_xml` | Projects cases, priority, ordered steps and corresponding results. Import accepts supported spreadsheet headers. TestLink XML is export-only. |
| Viewer export | PNG and SVG | Exports the visible graphical view. PNG defaults to 2× with an 8192-pixel longest edge. Missing or over-budget images prompt a warning. |

Reimporting the toolkit's own `markdown`, `opml`, `mm`, `canvas` and hierarchy `xlsx` can retain multiple sheets, duplicate titles, notes, markers, labels and links. Third-party apps may remove comments and custom properties. Use the source workbook for complete styles, summaries, callouts and attachments.

---

<a id="mcp-tools"></a>

## 🛠️ MCP Tool Suite (12 Tools in `xmind_mcp`)

| Tool | Purpose | Key Capabilities |
| :--- | :--- | :--- |
| `open_xmind_viewer` | Open in Side Pane | Registers an `.xmind` path as the active map for the current conversation and wakes the Side Pane viewer. |
| `create_mind_map` | Author New `.xmind` | Builds single- or multi-sheet `.xmind` archives with `image_path` embeds, `structure_class` layouts, `theme` presets, `callouts`, markers, `code_file`+`code_line`, relationships, boundaries, and summaries. |
| `read_xmind_file` | Parse & Subtree Zoom | Reads modern and legacy `.xmind` files with `max_depth` slicing and `subtree_id` / `subtree_path` branch zoom for 1,000+ node maps. |
| `extract_xmind_images` | Multimodal Vision | Extracts embedded `resources/*` images with `topic_path` provenance and emits native MCP multimodal `image` blocks. |
| `update_mind_map` | Surgical & Batch Mutator | Topic CRUD, `move`, `reorder`, `attach_image`/`remove_image`, `set_structure`, `set_theme`, `add_callout`, `add_detached`, `add_relationship`, `add_boundary`, `add_summary`, `search_and_replace`, `batch_update`, and multi-sheet CRUD. |
| `diff_mind_maps` | 3-Pass Structural Diff | Compares two `.xmind` versions or a tracked `.xmind` vs `git_ref` (`"HEAD"`), detecting Added, Removed, Moved, Renamed, & Metadata-Changed nodes and optionally writing a visual review `.xmind`. |
| `search_mind_map` | Cross-File Search & TODOs | Searches one `.xmind` or an entire folder by keyword/regex, markers, labels, `todo_only` unfinished items, `has_code_link`, or `has_image`. |
| `analyze_mind_map` | Structural Diagnostics | Computes depth histograms, branch balance ratios, dense nodes, marker/image/callout/code-link/relationship counts, and bilingual (`en` / `zh` / `auto`) recommendations. |
| `convert_to_xmind` | 10-Format Importer | Converts `.md` (with local images), `.txt`, `.html`, `.docx`, `.xlsx`/`.csv`/`.tsv` (smart QA & hierarchy re-hydration), `.opml`, `.mm`, and `.canvas` into `.xmind`. |
| `export_xmind` | 13-Format Exporter | Exports `.xmind` to `markdown`, `mermaid`, `json`, `opml`, `mm`, `canvas`, `tasks_md`, `xlsx`, `testcase_xlsx`, `metersphere_xlsx`, `tapd_xlsx`, `zentao_csv`, or `testlink_xml`. |
| `list_xmind_files` | Workspace Discovery | Symlink-loop-safe, depth-bounded `.xmind` scanner with substring pattern filtering across workspace folders. |
| `translate_xmind_titles` | Translation | Pass `translations_json` to use a local dictionary. Without it, the plugin sends text to Google Translate. Notes are excluded by default. |

New PNG, JPEG, GIF and WebP images are limited to 15 MiB each. Inline previews have an 18 MiB combined budget. Use `extract_xmind_images` or `extract-images --output-dir` to extract the original bytes. Extraction defaults to referenced images. Removing the final reference cleans up the corresponding image and retains shared images and other attachments.

Copies and translations retain embedded images from the source map. Visual diffs use the target map, or the working copy for Git comparisons. If an image is already missing, saving stops before overwriting the output. Use `attach_image` to supply the original file or `remove_image` to clear the broken reference.

<details>
<summary><b>🧪 Example: Surgical <code>update_mind_map</code> Move, Code-Link, Marker & Relationship Patch</b></summary>

<br />

```json
{
  "file_path": "/path/to/workspace/System_Architecture.xmind",
  "operations_json": "[{\"action\":\"move\",\"target_path\":\"Legacy > Auth Helper\",\"new_parent_path\":\"Core Security\",\"index\":0},{\"action\":\"set_markers\",\"target_path\":\"Core Security > Auth Helper\",\"markers\":[\"priority-1\",\"task-half\"]},{\"action\":\"set_href\",\"target_path\":\"Core Security > Auth Helper\",\"code_file\":\"/path/to/workspace/src/security/auth.ts\",\"code_line\":88},{\"action\":\"add_relationship\",\"source_path\":\"API Gateway\",\"target_path\":\"Core Security > Auth Helper\",\"title\":\"verifies JWT\"},{\"action\":\"add_summary\",\"target_path\":\"Core Security\",\"start_index\":0,\"end_index\":1,\"title\":\"Zero-Trust Audited\"}]"
}
```

</details>

---

<a id="domain-skills"></a>

## 🧠 Built-in Domain Workflow Skills

| Skill | Trigger & Domain Methodology |
| :--- | :--- |
| **`xmind`** | Core 12-tool orchestration, `update_mind_map` surgical patching, multimodal image extraction, and `sidecar://` Side Pane synchronization. |
| **`xmind-codebase-architect`** | Reverse-engineers real repositories into multi-sheet topology, execution-flow, and refactoring blast-radius `.xmind` maps with clickable `</>` (`vscode://file/...`) line links and cross-branch dependency arrows. |
| **`xmind-qa-testcases`** | Organizes six dimensions of QA coverage and exports paired steps and outcomes to spreadsheets, ZenTao CSV or TestLink XML. |
| **`xmind-paper-synthesis`** | Synthesizes single papers or multi-paper literature matrices (using paradigm taxonomies, `summaries`, and lineage `relationships`), embeds extracted PDF figures via `image_path`, and invokes `extract_xmind_images` for multimodal reading. |
| **`xmind-incident-rca`** | Conducts 5-Whys Ishikawa **Fishbone (`fishbone`)** root-cause analyses, chronological **Incident Timelines (`timeline`)**, and CAPA remediation checklists (`tasks_md`) with clickable `</>` fault-line links and blast-radius `callouts`. |

---

<a id="shortcuts"></a>

## ⌨️ Canvas Controls & Keyboard Shortcuts

| Shortcut / Gesture | Action |
| :--- | :--- |
| <kbd>F6</kbd> / `🎯 Focus` | **Subtree Hoisting (Drill-Down)**: focus canvas on any branch with a clickable breadcrumb bar (<kbd>Esc</kbd> / <kbd>Shift+F6</kbd> to exit) |
| <kbd>M</kbd> / <kbd>?</kbd> | Toggle interactive bottom-right **Bird's-Eye Minimap** (<kbd>M</kbd>) or bilingual **Keyboard Shortcuts Cheat-Sheet** (<kbd>?</kbd>) |
| `Map · Logic · Org · Fishbone · Timeline · Outline` & `🎨` | Switch across **6 layouts** and **5 curated theme palettes** (`Classic`, `Business`, `Dark`, `Morandi`, `Rainbow`) |
| `Drag Node → Target Node` | Interactive subtree reparenting directly on canvas with live emerald drop-target halo and cycle protection |
| <kbd>Alt</kbd> + <kbd>↑</kbd> / <kbd>↓</kbd> | Reorder selected topic up or down among its siblings (also available via `↑` / `↓` in the Inspector) |
| Click `</>` / `↗` / Inline Image | Jump directly to workspace source file & line (`vscode://file/...`), web URL, or open full-size embedded image lightbox |
| Double-click or <kbd>F2</kbd> | Edit a title. <kbd>Shift+Enter</kbd> inserts a line, <kbd>Enter</kbd> confirms, <kbd>Esc</kbd> cancels. IME composition keeps the editor open. |
| <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> | Spatial & hierarchical keyboard navigation across parent, child, and sibling branches |
| <kbd>Tab</kbd> / <kbd>Enter</kbd> | Add a child or sibling with focus on the canvas. With focus on controls, navigate or activate the control. |
| <kbd>Delete</kbd> / <kbd>Backspace</kbd> | Remove selected branch and clean up any attached cross-branch relationships (root topic is protected) |
| <kbd>Space</kbd> / `+N` Badge | Toggle branch fold/unfold state with collapsed descendant counter |
| `PNG` / `SVG` / `Excel ▾` | Export the current view or workbook. Confirm the Excel path before writing. |
| <kbd>0</kbd> / `Ctrl+Wheel` | Fit the viewport or zoom around the cursor. Fit can go below 15% for large maps. Maximum zoom is 280%. |
| <kbd>Ctrl/⌘+Z</kbd> / <kbd>Ctrl/⌘+S</kbd> | Undo up to 35 steps or save, including pending title and inspector edits. |

---

<a id="testing"></a>

## 🛡️ Security Hardening & CI Verification

GitHub Actions is configured for Ubuntu, macOS and Windows with Node.js 22. Each job checks both viewer files and skill documentation, builds and extracts the standalone ZIP, then exercises both editions. Tests include archive CRCs and size limits, file types, link and path handling, concurrent saves, conflict copies and update parity.

```bash
node tools/build.mjs --check
node test/run_tests.mjs
```

By default the tests build a temporary copy of the standalone skill. Set `XMIND_SKILL_DIR` to test a particular extraction. A missing or inconsistent package fails the run. Use `node tools/build.mjs` to refresh generated files after changing shared modules. See [browser tests](./test/browser/README.md) for the optional UI checks.

---

<div align="center">

Released under the [MIT License](./LICENSE) · Crafted by [Joseph_OY](https://github.com/JosephBH0622) · [↑ Back to Top](#top)

</div>
