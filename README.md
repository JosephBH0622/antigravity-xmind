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
    <img alt="Antigravity Xmind Core Features: One-Click sidecar:// Chat-to-Canvas, Interactive Drag-to-Move & Code-Linked Canvas, Multimodal Vision & Lossless Xmind Round-Trip, Zero-Dependency 10 MCP Tools & 4 Domain Skills" src="./assets/features-en-light.svg" width="100%" />
  </picture>
</p>

---

<a id="quick-start"></a>

## 🚀 Quick Start

Clone directly into your global Antigravity plugins directory — **zero build step, zero Python/`uv`, zero `npm install`**:

**macOS / Linux**

```bash
git clone https://github.com/JosephBH0622/antigravity-xmind.git ~/.gemini/config/plugins/xmind
```

**Windows (PowerShell)**

```powershell
git clone https://github.com/JosephBH0622/antigravity-xmind.git "$env:USERPROFILE\.gemini\config\plugins\xmind"
```

> [!TIP]
> **Zero-Config Auto-Discovery:** Antigravity immediately registers the 12-tool `xmind_mcp` STDIO server, the `xmind/xmind_viewer` Side Pane & full-page Global viewer, all 5 built-in skills (`xmind`, `xmind-codebase-architect`, `xmind-qa-testcases`, `xmind-paper-synthesis`, `xmind-incident-rca`), and the `sidecar://` pill response rule.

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
├── plugin.json                        # Antigravity plugin manifest (v2.2.1) & suggested prompts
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
└── test/
    ├── run_tests.mjs                  # 25 regression and security test suites
    └── image_resources.mjs            # Image preservation checks for MCP and the optional standalone CLI
```

</details>

---

<a id="formats"></a>

## 🔄 Multi-Format Conversion Matrix

| Direction | Format | Hierarchy & Metadata Mapping |
| :--- | :--- | :--- |
| **Import&nbsp;↔&nbsp;Export** | **Obsidian&nbsp;Canvas**&nbsp;(`.canvas`) | Bidirectional JSON Canvas 1.0 sync: auto-computes non-overlapping `{x, y, width, height}` layouts, maps `boundaries` ↔ `group` containers and `relationships` ↔ DAG cross-edges. |
| **Import&nbsp;↔&nbsp;Export** | **OPML&nbsp;2.0&nbsp;/&nbsp;FreeMind**&nbsp;(`.opml`,&nbsp;`.mm`) | Universal interchange with **WorkFlowy, Logseq, MindNode, MarginNote, Mubu (`_mubu_text`), and Freeplane**, preserving notes, priority/task icons, links, fold state, and arrow links. |
| **Import&nbsp;→&nbsp;`.xmind`** | **Markdown**&nbsp;(`.md`) | Strips YAML frontmatter; maps `#`–`######` headings & nested lists, and **auto-embeds local relative images** (`![alt](./assets/fig.png)`) safely into `resources/*`. |
| **Import&nbsp;→&nbsp;`.xmind`** | **Word**&nbsp;(`.docx`) | Pure-Node OOXML parser extracts `Heading 1–6` styles, outline levels, and body paragraphs into topic hierarchies. |
| **Import&nbsp;↔&nbsp;Export** | **QA&nbsp;Test&nbsp;Suites**&nbsp;(`.xlsx`,&nbsp;`.csv`,&nbsp;`.xml`) | Exports **`testcase_xlsx` (Jira/TestRail/PingCode)**, **`metersphere_xlsx`**, **`tapd_xlsx`**, **`zentao_csv` (UTF-8 BOM, `1–4` priority)**, & **`testlink_xml`** — and **re-imports QA `.xlsx`/`.csv` back into `.xmind`** with `/A/B/C` module trees and `P0–P3` priority markers! |
| **Import&nbsp;↔&nbsp;Export** | **Hierarchy&nbsp;Excel&nbsp;/&nbsp;CSV&nbsp;/&nbsp;TSV&nbsp;/&nbsp;HTML&nbsp;/&nbsp;TXT** | Multi-worksheet OOXML `.xlsx` (`Level 1..N` + markers/labels/notes/links), RFC-compliant `.csv`/`.tsv`, and HTML/indented text outlines. |
| **Export&nbsp;←&nbsp;`.xmind`** | **Tasks&nbsp;(`.md`)&nbsp;/&nbsp;PNG&nbsp;/&nbsp;SVG&nbsp;/&nbsp;MD&nbsp;/&nbsp;Mermaid&nbsp;/&nbsp;JSON** | `tasks_md` extracts prioritized `- [ ]`/`- [x]` checklists with ancestor breadcrumbs & code-line refs; Side Pane exports **2× Retina `PNG`** and vector **`SVG`**. |
| **Multimodal&nbsp;↔&nbsp;`.xmind`** | **Embedded&nbsp;Images**&nbsp;(`resources/*`) | **Full-duplex**: `image_path` / `attach_image` embeds PNG/JPEG/GIF/WebP (magic-byte verified), while `extract_xmind_images` streams figures directly to AI vision. |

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
| `translate_xmind_titles` | Multilingual Translation | Concurrent worker-pool translation of all topic titles across sheets into `target_lang`, preserving all styles, images, and metadata. |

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
| **`xmind`** | Core 10-tool orchestration, lossless `update_mind_map` surgical patching, multimodal image extraction, and `sidecar://` Side Pane synchronization. |
| **`xmind-codebase-architect`** | Reverse-engineers real repositories into multi-sheet topology, execution-flow, and refactoring blast-radius `.xmind` maps with clickable `</>` (`vscode://file/...`) line links and cross-branch dependency arrows. |
| **`xmind-qa-testcases`** | Decomposes PRDs, APIs, and diffs across a 6-dimension MECE QA matrix (`P0–P3` priority markers + preconditions/steps/expected nodes) and exports ready-to-import `.xlsx` suites via `testcase_xlsx`. |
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
| <kbd>Double-Click</kbd> / <kbd>F2</kbd> | Rename selected topic inline directly on canvas (<kbd>Enter</kbd> to confirm, <kbd>Esc</kbd> to cancel) |
| <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> | Spatial & hierarchical keyboard navigation across parent, child, and sibling branches |
| <kbd>Tab</kbd> / <kbd>Enter</kbd> | Create a new child subtopic (<kbd>Tab</kbd>) or sibling topic (<kbd>Enter</kbd>) and open inline editor |
| <kbd>Delete</kbd> / <kbd>Backspace</kbd> | Remove selected branch and clean up any attached cross-branch relationships (root topic is protected) |
| <kbd>Space</kbd> / `+N` Badge | Toggle branch fold/unfold state with collapsed descendant counter |
| `PNG` / `SVG` / `XLSX ▾` | Export 2× Retina `PNG`, crisp vector `SVG`, Hierarchy `.xlsx`, or QA Test-Case `.xlsx` directly from the toolbar |
| <kbd>0</kbd> / `Ctrl+Wheel` | Auto-fit mind map to viewport (<kbd>0</kbd>) or cursor-centered smooth zoom (`15%` – `280%`) |
| <kbd>Ctrl/⌘</kbd> + <kbd>Z</kbd> / <kbd>S</kbd> | 35-step structural undo (<kbd>Ctrl/⌘+Z</kbd>) and atomic lossless save back to `.xmind` (<kbd>Ctrl/⌘+S</kbd>) |

---

<a id="testing"></a>

## 🛡️ Security Hardening & CI Verification

GitHub Actions runs **25 regression and security test suites** on Ubuntu, macOS, and Windows. The image tests check that copies, translations, and visual diffs retain the original image bytes. Translation tests run offline.

- **Archive Integrity, Magic-Byte Image Verification & Resource Guards**: IEEE 802.3 CRC-32 verification, PNG/JPEG/GIF/WebP binary magic-byte validation (blocking spoofed non-image files and raw SVGs from `image_path` ingestion), zip-slip path traversal rejection, zip-bomb caps, ReDoS regex guards, and prototype-pollution defense.
- **XSS & URI Allowlisting**: Strict `sanitizeHref` validation (`http:`, `https:`, `mailto:`, internal `xmind:#topicId`, and traversal-checked `vscode://file/<abs_path>:<line>` IDE jump links), blocking `javascript:`, `data:`, and raw `file:` schemes across HTML and SVG exports.
- **Atomic Cross-Platform Persistence**: Win32-safe temp-file replacement (`atomicWriteFileSync`) and serialized STDIO mutation queues prevent `.xmind` corruption under concurrent tool bursts.

```bash
node test/run_tests.mjs
```

To also test the standalone skill, set `XMIND_SKILL_DIR` to the unzipped directory containing `SKILL.md` before running the same command.

---

<div align="center">

Released under the [MIT License](./LICENSE) · Crafted by [Joseph_OY](https://github.com/JosephBH0622) · [↑ Back to Top](#top)

</div>
