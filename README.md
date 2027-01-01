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

**English** · [简体中文](./README.zh-CN.md) · [Project website](https://josephbh0622.github.io/antigravity-xmind/) · [Standalone skill](https://www.agensi.io/skills/xmind-mind-map-toolkit) · [Privacy](./PRIVACY.md) · [Security](./SECURITY.md)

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

Clone the repository into the Antigravity plugin directory (`~/.gemini/config/plugins/xmind`). The Antigravity plugin uses Antigravity's built-in `agy-node` runtime across macOS, Linux and Windows—no separate global Node.js installation, `npm install` or build step is required (keep the target folder named `xmind`; for the standalone offline CLI, use Node.js 22.2+ or 20.15+).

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

Get [Xmind Mind Map Toolkit on Agensi](https://www.agensi.io/skills/xmind-mind-map-toolkit) for free or build it from source. The ZIP includes the same English and Chinese privacy and security policies as the plugin.

Run `node tools/build.mjs` to produce `dist/xmind-mindmap.zip` and its verified extraction. Install the extracted directory and follow [SKILL.md](./skill/SKILL.md) for the 11 offline CLI commands. Both editions share 30 update actions and 5 aliases. The plugin provides the viewer, chat controls, MCP image blocks and an optional online translator. The CLI uses a local dictionary.

### Editing and saving

If a save was interrupted, **Recover a copy** keeps the original intact and opens up a separate draft for review. You can also continue editing the original. The next write preserves the interrupted draft alongside it as `Recovered-….xmind`. Review both files before removing a copy. Incomplete bytes are kept as `.partial`. Unknown temporary files from older versions are left alone.

The CLI and MCP expose `interrupted_draft.id` when reading a recoverable workbook. Pass that ID and the current version to `update --file FILE --recover-draft ID --expected-version VERSION --ops-json '[]'` or `update_mind_map` with `recover_draft` and `operations_json: "[]"`. On `LOCK_BUSY` let the other writer finish. On `VERSION_CONFLICT` reload or save a separate copy. These checks coordinate cooperating local processes. They do not provide distributed locking across machines.

The viewer preserves individual line widths when exporting SVG. For Thai text, it embeds a [local Noto Sans Thai font](assets/fonts/README.md). Other scripts still use available system fonts. Confirm IME candidates before saving or exporting.

- **Create safely**. Give `create_mind_map` a nonblank `title` or a nonempty `sheets_json` array with a named root on each sheet. For the CLI use `--title`, `--sheets-json` or `--sheets-file`. Missing or malformed input stops before writing. To change part of an existing workbook, use an update.
- **Replace deliberately**. To guard an explicit replacement, read the destination and supply its `file_version` as `expected_version` with `output_path` and `overwrite: true`. In the CLI use `--output`, `--overwrite` and `--expected-version`. If the destination has changed or disappeared the operation stops. A new workbook replaces the entire destination, including old attachments.
- **Language settings**. If the preference cannot be saved, the previous language stays active. Check the plugin data directory and retry. Unavailable history storage does not prevent opening a file.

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
├── plugin.json                        # Antigravity plugin manifest (v2.4.2) & suggested prompts
├── mcp_config.json                    # Zero-dependency Node STDIO MCP configuration
├── PRIVACY.md / SECURITY.md          # Bilingual privacy and security policies
├── docs/                             # Published site and policy pages
├── assets/                            # Theme-adaptive vector mark, hero & UI diagrams
│   ├── logo.svg
│   ├── hero-{en,zh}-{light,dark}.svg
│   ├── preview-{light,dark}.svg
│   ├── features-{en,zh}-{light,dark}.svg
│   └── architecture-{en,zh}-{light,dark}.svg
├── bin/
│   └── mcp_server.mjs                 # JSON-RPC transport and MCP App resources
├── lib/
│   ├── commands.mjs / interface.mjs   # Shared commands, options and formats
│   ├── mcp_tools.mjs                  # Schemas and handlers for 12 public and 5 app tools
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
├── tools/                             # Build and check viewers, project site and standalone ZIP
└── test/
    ├── run_tests.mjs                  # Plugin and packaged CLI regressions
    ├── image_resources.mjs            # Image and attachment preservation
    ├── mcp_contract.mjs               # Registration, runtime calls and network behavior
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
| `translate_xmind_titles` | Translation | Use a local dictionary or send text to Google Translate. See the [privacy settings](#tool-behavior-and-translation-privacy). |

New PNG, JPEG, GIF and WebP images are limited to 15 MiB each. Inline previews have an 18 MiB combined budget. Use `extract_xmind_images` or `extract-images --output-dir` to extract the original bytes. Extraction defaults to referenced images. Removing the final reference cleans up the corresponding image and retains shared images and other attachments.

Copies and translations retain embedded images from the source map. Visual diffs use the target map, or the working copy for Git comparisons. If an image is already missing, saving stops before overwriting the output. Use `attach_image` to supply the original file or `remove_image` to clear the broken reference.

### Tool behavior and translation privacy

All 12 public tools and the 5 viewer-only tools declare four [MCP annotations](https://modelcontextprotocol.io/specification/2026-07-28/schema#toolannotations). The hints describe what a call can do, including optional writes. Hosts still need to enforce their own permissions.

- **Viewer state.** Search and listing are read-only. Opening, reading or analyzing a workbook updates recent files and the viewer revision, even when the workbook bytes stay unchanged.
- **File changes.** A tool that supports replacing an existing file is marked potentially destructive. Extracting images and exporting from the viewer choose unused filenames. Repeating these actions can create additional files.
- **Online translation.** Without `translations_json`, `translate_xmind_titles` sends each distinct nonblank topic title and the target language to Google Translate at `translate.googleapis.com` in HTTPS query parameters. Setting `include_notes: true` also sends note text. Notes are excluded by default. Sheet names, image bytes, attachments and the workbook archive are not submitted. Text in a title or note can itself contain private data.
- **Request limits**. Online translation groups equal trimmed strings. `max_requests` counts all attempts, including retries (default 200, range 1–1,000). If the distinct text count alone exceeds that budget, no requests are sent. Up to six requests run at once, with a seven-second timeout each. `max_retries` allows zero or one retry per text for temporary errors (default one). A 429 response stops the operation. An MCP `notifications/cancelled` message with the matching `requestId` interrupts active translation or a queued tool call. A cancelled translation writes no file. A partial result can only go to a new file and keeps untranslated text. Check `network_requests`, `retry_count` and `failed_titles`.
- **Offline translation.** Supply `translations_json` to use a local dictionary, including sheet names. Unmatched text stays unchanged. Set `allow_network: false` to fail before transmission or output if the dictionary is missing. The standalone CLI always requires a local dictionary. The result reports `translation_mode` and `include_notes`.

For a local translation of a confidential map, pass these arguments to `translate_xmind_titles`.

```json
{
  "source_filepath": "/work/roadmap.xmind",
  "translations_json": "{\"Roadmap\":\"路线图\"}",
  "allow_network": false,
  "include_notes": false
}
```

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

## Canvas controls and keyboard shortcuts

Click the filename to open, find or create a map. The top bar groups editing, view and export commands. The **More actions** menu lets you save a copy, show the quick file bar, change the dot grid or switch languages. Hover over a compact button to see its name and shortcut.

When the whole map is hard to read, choose **Read by branch**. Use <kbd>PageUp</kbd> and <kbd>PageDown</kbd> to browse top-level branches and <kbd>Esc</kbd> to return. Reading keeps the saved structure and folds intact. The automatic minimap stays out of the way when the sheet fits.

| Task | Control |
| --- | --- |
| Open or create a map | <kbd>Ctrl/⌘+O</kbd>. Filter files by name, use the arrows and press Enter, or paste a full path. |
| Find titles, labels, notes and links | <kbd>Ctrl/⌘+F</kbd> or <kbd>/</kbd> on the canvas. <kbd>Enter</kbd> / <kbd>Shift+Enter</kbd> cycle through hits. Clearing the search restores your previous view unless you edited the map. |
| Change layout or theme | Open the current view name to choose Map, Logic, Org, Fishbone, Timeline or Outline. The palette has five color themes. |
| Hide controls | Press <kbd>F</kbd> on the canvas. Press <kbd>Esc</kbd> or use the corner button to restore the bars. |
| Focus on a branch | <kbd>F6</kbd> focuses the selected branch. Click an ancestor in the path, or exit with <kbd>Esc</kbd> / <kbd>Shift+F6</kbd>. |
| Minimap and shortcuts | <kbd>M</kbd> toggles the minimap. <kbd>?</kbd> opens the shortcut guide. |
| Edit a title | Double-click or press <kbd>F2</kbd>. <kbd>Shift+Enter</kbd> inserts a line, <kbd>Enter</kbd> confirms, and <kbd>Esc</kbd> cancels. IME composition keeps the editor open. |
| Add, move or remove topics | On the canvas, <kbd>Tab</kbd> adds a child and <kbd>Enter</kbd> adds a sibling. Drag onto a new parent or press <kbd>Alt+↑/↓</kbd> to reorder. <kbd>Delete</kbd> or <kbd>Backspace</kbd> removes the selected non-root branch. |
| Navigate and fold | Use the arrow keys. Press <kbd>Space</kbd> to toggle a branch or use **Levels** in the bottom bar. |
| Edit topic properties | Open **Details** for notes, labels, links, relationships, boundaries, summaries and callouts. Click a picture to enlarge it or a link to follow it. |
| Pan and zoom | Scroll or drag the canvas. Hold <kbd>Ctrl/⌘</kbd> while scrolling to zoom around the cursor. <kbd>0</kbd> fits the map. Click the percentage to return to 100%. |
| Undo, redo or save | <kbd>Ctrl/⌘+Z</kbd> undoes, <kbd>Ctrl/⌘+Shift+Z</kbd> redoes. Each document has up to 35 history steps. <kbd>Ctrl/⌘+S</kbd> saves your work. |
| Export | Open **Export** to copy Markdown, save a PNG or SVG of the graphical view, or choose from four Excel layouts. Confirm the workbook path before writing. |

---

<a id="testing"></a>

## 🛡️ Security Hardening & CI Verification

Use the [private vulnerability form](https://github.com/JosephBH0622/antigravity-xmind/security/advisories/new) for sensitive reports. See [SECURITY.md](./SECURITY.md) for supported versions and [PRIVACY.md](./PRIVACY.md) for file history, images, host data and offline translation.

Each tool’s schema and executable handler are registered together in [lib/mcp_tools.mjs](./lib/mcp_tools.mjs). The stdio server and generated reference share that registry. The [M8ven listing](https://m8ven.ai/mcp/josephbh0622/antigravity-xmind) describes an external source scan. Check its commit before comparing it with an installed release.

The [tested behavior table](./TOOL_BEHAVIOR.md) connects every tool to its schema, handler, file changes, fetch conditions and positive and negative tests. Unknown tools and invalid `arguments` containers return JSON-RPC `-32602`. Omit `arguments` only when the tool needs no input. Execution errors use `isError: true` and include a code and message.

The [Node project manifest](./package.json) is private and generated from `plugin.json`. Developers can run `npm test` or `npm run build` without installing packages. The Agensi address in [the site builder](./tools/site.mjs) generates an ordinary download link. No tool sends files to Agensi.

GitHub Actions is configured for Ubuntu, macOS and Windows with Node.js 22. Each job checks both viewer files and skill documentation, builds and extracts the standalone ZIP, then exercises both editions. Tests include archive CRCs and size limits, file types, link and path handling, concurrent saves, conflict copies and update parity. The protocol checks require a successful `tools/call` response for every entry in `tools/list` and verify the four hints on each one. Translation tests use a local stub.

```bash
node tools/build.mjs --check
node test/run_tests.mjs
```

By default the tests build a temporary copy of the standalone skill. Set `XMIND_SKILL_DIR` to test a particular extraction. A missing or inconsistent package fails the run. Use `node tools/build.mjs` to refresh generated files after changing shared modules. See [browser tests](./test/browser/README.md) for the test-only Playwright setup. CI runs interaction and geometry checks, then opens every system’s 25 exported SVGs on all three platforms.

---

<div align="center">

Released under the [MIT License](./LICENSE) · Crafted by [Joseph_OY](https://github.com/JosephBH0622) · [↑ Back to Top](#top)

</div>
