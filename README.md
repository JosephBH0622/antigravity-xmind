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
> **Zero-Config Auto-Discovery:** Antigravity immediately registers the 10-tool `xmind_mcp` STDIO server, the `xmind/xmind_viewer` Side Pane & full-page Global viewer, all 4 built-in skills (`xmind`, `xmind-codebase-architect`, `xmind-qa-testcases`, `xmind-paper-synthesis`), and the `sidecar://` pill response rule.

### Try It in Chat

| Workflow | Example Prompt |
| :--- | :--- |
| **Codebase → Code-Linked Map** | `"Reverse-engineer this repository into a multi-sheet Xmind architecture map with clickable </> source line links and cross-module relationships."` |
| **PRD → QA Test Cases + `.xlsx`** | `"Design a P0–P3 MECE Xmind test-case mind map from ./docs/checkout-prd.md and export a standardized QA test-case .xlsx sheet."` |
| **Multimodal `.xmind` Vision** | `"Read ./notes/vlm-survey.xmind including all embedded paper figures and synthesize the key architectural trade-offs."` |
| **Convert & Refactor** | `"Convert ./report.docx into an Xmind map, rebalance dense branches, and translate a copy into Simplified Chinese."` |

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
├── plugin.json                        # Antigravity plugin manifest (v2.1.1) & suggested prompts
├── mcp_config.json                    # Zero-dependency Node STDIO MCP configuration
├── assets/                            # Theme-adaptive vector mark, hero & UI diagrams
│   ├── logo.svg
│   ├── hero-{en,zh}-{light,dark}.svg
│   ├── preview-{light,dark}.svg
│   ├── features-{en,zh}-{light,dark}.svg
│   └── architecture-{en,zh}-{light,dark}.svg
├── bin/
│   └── mcp_server.mjs                 # 10-tool JSON-RPC 2.0 MCP server + MCP App UI bridge
├── lib/
│   ├── xmind_codec.mjs                # Hardened ZIP + JSON/XML codec & multimodal image extractor
│   ├── converters.mjs                 # 7-format importer + Markdown/Mermaid/JSON/XLSX exporter
│   ├── analyzer.mjs                   # Bilingual diagnostics & surgical move/reorder/rel mutator
│   └── state_store.mjs                # Atomic per-conversation & live file-watch state store
├── sidecars/xmind_viewer/
│   ├── sidecar.json                   # Side Pane & Global Full-Page UI registration
│   ├── main.mjs                       # Sidecar backend (RPC, XLSX export, live sync)
│   └── ui.html                        # Interactive canvas (drag-move, markers, </> jump, PNG/XLSX)
├── ui/
│   └── viewer.html                    # Bundled MCP App viewer entrypoint
├── rules/
│   └── AGENTS.md                      # Always-on sidecar:// pill & bilingual matching rule
├── skills/
│   ├── xmind/SKILL.md                 # Core 10-tool orchestration & schema guide
│   ├── xmind-codebase-architect/SKILL.md  # Codebase reverse-engineering & vscode://file links
│   ├── xmind-qa-testcases/SKILL.md    # 6-dimension MECE QA test design & testcase_xlsx export
│   └── xmind-paper-synthesis/SKILL.md # Academic literature synthesis & multimodal figure vision
└── test/
    └── run_tests.mjs                  # 17-suite regression & adversarial security harness
```

</details>

---

<a id="formats"></a>

## 🔄 Multi-Format Conversion Matrix

| Direction | Format | Hierarchy & Metadata Mapping |
| :--- | :--- | :--- |
| **Import&nbsp;→&nbsp;`.xmind`** | **Markdown**&nbsp;(`.md`) | Strips YAML frontmatter; maps `#`–`######` headings, nested bullet/numbered lists, and multi-H1 docs into structured branches. |
| **Import&nbsp;→&nbsp;`.xmind`** | **Word**&nbsp;(`.docx`) | Pure-Node OOXML parser extracts `Heading 1–6` styles, outline levels, and body paragraphs into topic hierarchies. |
| **Import&nbsp;→&nbsp;`.xmind`** | **Excel**&nbsp;(`.xlsx`) | Multi-worksheet OOXML parser converts each sheet into an Xmind canvas and groups left-to-right columns hierarchically. |
| **Import&nbsp;→&nbsp;`.xmind`** | **CSV&nbsp;/&nbsp;TSV**&nbsp;(`.csv`,&nbsp;`.tsv`) | RFC-compliant quoted-field parser builds multi-level trees by clustering shared prefix columns. |
| **Import&nbsp;→&nbsp;`.xmind`** | **HTML&nbsp;/&nbsp;TXT**&nbsp;(`.html`,&nbsp;`.txt`) | Parses `<h1>`–`<h6>` + nested `<ul>`/`<ol>` DOM outlines, or tab/space-indented plain text trees. |
| **Export&nbsp;←&nbsp;`.xmind`** | **QA&nbsp;Test-Case&nbsp;Excel**&nbsp;(`.xlsx`) | `testcase_xlsx` extracts `TC-001` IDs, `Module`, `Scenario`, `Title`, `P0–P3` priority (from markers/labels), `Preconditions`, `Steps`, & `Expected Result` for **Jira / TestRail / ZenTao / PingCode**. |
| **Export&nbsp;←&nbsp;`.xmind`** | **Hierarchy&nbsp;Excel**&nbsp;(`.xlsx`) | `xlsx` exports styled multi-worksheet OOXML tables with `Level 1..N` columns, markers, labels, links, and notes. |
| **Export&nbsp;←&nbsp;`.xmind`** | **PNG&nbsp;/&nbsp;SVG&nbsp;/&nbsp;MD&nbsp;/&nbsp;Mermaid&nbsp;/&nbsp;JSON** | 1-click **2× Retina `PNG`** and vector **`SVG`** from the Side Pane toolbar, plus Markdown outlines, Mermaid `mindmap`, and JSON via `export_xmind`. |
| **Vision&nbsp;←&nbsp;`.xmind`** | **Embedded&nbsp;Images**&nbsp;(`resources/*`) | `extract_xmind_images` streams embedded PNG/JPEG/WebP/GIF diagrams & screenshots with `topic_path` provenance directly to AI multimodal vision. |

---

<a id="mcp-tools"></a>

## 🛠️ MCP Tool Suite (10 Tools in `xmind_mcp`)

| Tool | Purpose | Key Capabilities |
| :--- | :--- | :--- |
| `open_xmind_viewer` | Open in Side Pane | Registers an `.xmind` path as the active map for the current conversation and wakes the Side Pane viewer. |
| `create_mind_map` | Author New `.xmind` | Builds single- or multi-sheet `.xmind` archives (dual `content.json` + Xmind 8 `content.xml`) with markers, `code_file`+`code_line` links, relationships, boundaries, and summaries. |
| `read_xmind_file` | Parse & Inspect | Reads modern and legacy `.xmind` files into clean JSON with topic IDs, markers, links, images, relationships, boundaries, summaries, and `max_depth` slicing. |
| `extract_xmind_images` | Multimodal Vision | Extracts embedded `resources/*` images, maps each image to its referencing `topic_path`, optionally saves to disk, and emits native MCP multimodal `image` blocks. |
| `update_mind_map` | Surgical Edit & Move | Applies `add_child`, `add_sibling`, `rename`, `set_notes`, `set_labels`, `set_markers`, `set_href`, `move` (with cycle guard), `reorder`, `add_relationship`, `remove_relationship`, `add_boundary`, `clear_boundaries`, `add_summary`, `clear_summaries`, or `delete`. |
| `analyze_mind_map` | Structural Diagnostics | Computes depth histograms, branch balance ratios, dense nodes, marker/image/code-link/relationship counts, and bilingual (`en` / `zh` / `auto`) recommendations. |
| `convert_to_xmind` | 7-Format Importer | Converts `.md`, `.txt`, `.html`, `.docx`, `.xlsx`, `.csv`, and `.tsv` documents into `.xmind` and activates the viewer. |
| `export_xmind` | 5-Format Exporter | Exports `.xmind` maps into `markdown`, `mermaid` (`mindmap`), `json`, `xlsx` (Hierarchy Excel), or `testcase_xlsx` (QA Test-Case Excel). |
| `list_xmind_files` | Workspace Discovery | Symlink-loop-safe, depth-bounded `.xmind` scanner with substring pattern filtering across workspace folders. |
| `translate_xmind_titles` | Multilingual Translation | Concurrent worker-pool translation of all topic titles across sheets into `target_lang` (e.g., `en`, `zh-CN`, `ja`), preserving all metadata. |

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
| **`xmind-paper-synthesis`** | Synthesizes single papers or multi-paper literature matrices (using paradigm taxonomies, `summaries`, and lineage `relationships`) and invokes `extract_xmind_images` to inspect pasted paper figures visually. |

---

<a id="shortcuts"></a>

## ⌨️ Canvas Controls & Keyboard Shortcuts

| Shortcut / Gesture | Action |
| :--- | :--- |
| `Drag Node → Target Node` | Interactive subtree reparenting directly on canvas with live emerald drop-target halo and cycle protection |
| <kbd>Alt</kbd> + <kbd>↑</kbd> / <kbd>↓</kbd> | Reorder selected topic up or down among its siblings (also available via `↑` / `↓` in the Inspector) |
| Click `</>` / `↗` Badge | Jump directly to the linked workspace source file & line (`vscode://file/...`), web URL, or internal `xmind:#topicId` |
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

Every parser, exporter, and UI bridge is hardened against malformed inputs and verified across **17 regression & adversarial test suites** on **Ubuntu, macOS, and Windows** via GitHub Actions:

- **Archive Integrity & Resource Guards**: IEEE 802.3 CRC-32 verification, zip-slip path traversal rejection (across both ZIP entries and `xap:resources/*` image refs), zip-bomb entry/byte caps (`2,500` entries / `80 MB`), prototype-pollution defense, and iterative depth bounds.
- **XSS & URI Allowlisting**: Strict `sanitizeHref` validation (`http:`, `https:`, `mailto:`, internal `xmind:#topicId`, and traversal-checked `vscode://file/<abs_path>:<line>` IDE jump links), blocking `javascript:`, `data:`, and raw `file:` schemes across HTML and SVG exports.
- **Atomic Cross-Platform Persistence**: Win32-safe temp-file replacement (`atomicWriteFileSync`) and serialized STDIO mutation queues prevent `.xmind` corruption under concurrent tool bursts.

```bash
node test/run_tests.mjs
```

---

<div align="center">

Released under the [MIT License](./LICENSE) · Crafted by [Joseph_OY](https://github.com/JosephBH0622) · [↑ Back to Top](#top)

</div>
