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

[Highlights](#highlights) · [Quick Start](#quick-start) · [Architecture](#architecture) · [Format Matrix](#formats) · [MCP Tools](#mcp-tools) · [Shortcuts](#shortcuts) · [Security & CI](#testing)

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
    <img alt="Antigravity Xmind Core Features: One-Click sidecar:// Chat-to-Canvas, Bilingual EN/中文 Editor, Lossless Xmind Desktop Round-Trip, Zero-Dependency 9 MCP Tools & 7 Formats" src="./assets/features-en-light.svg" width="100%" />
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
> **Zero-Config Auto-Discovery:** Antigravity immediately registers the `xmind_mcp` STDIO server, the `xmind/xmind_viewer` Side Pane & full-page Global viewer, the `xmind` workflow skill, and the `sidecar://` pill response rule.

### Try It in Chat

| Workflow | Example Prompt |
| :--- | :--- |
| **Author & Preview** | `"Create a multi-sheet system architecture mind map for a RAG pipeline and open it in the side pane."` |
| **Convert Docs → `.xmind`** | `"Convert ./docs/product-roadmap.md (or report.docx / metrics.xlsx) into an Xmind mind map."` |
| **Audit & Refactor** | `"Analyze ./strategy.xmind for branch balance and split overloaded nodes into clean subtopics."` |
| **Translate Map** | `"Translate all topics in ./architecture.xmind into Simplified Chinese and save as ./architecture.zh.xmind."` |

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
├── plugin.json                        # Antigravity plugin manifest & suggested prompts
├── mcp_config.json                    # Zero-dependency Node STDIO MCP configuration
├── assets/                            # Theme-adaptive vector mark, hero & UI diagrams
│   ├── logo.svg
│   ├── hero-{en,zh}-{light,dark}.svg
│   ├── preview-{light,dark}.svg
│   ├── features-{en,zh}-{light,dark}.svg
│   └── architecture-{en,zh}-{light,dark}.svg
├── bin/
│   └── mcp_server.mjs                 # JSON-RPC 2.0 MCP server + MCP App UI bridge
├── lib/
│   ├── xmind_codec.mjs                # Hardened ZIP + content.json / content.xml codec
│   ├── converters.mjs                 # MD / TXT / HTML / DOCX / XLSX / CSV / TSV ↔ Xmind
│   ├── analyzer.mjs                   # Bilingual structural diagnostics & surgical mutator
│   └── state_store.mjs                # Atomic per-conversation & live file-watch state store
├── sidecars/xmind_viewer/
│   ├── sidecar.json                   # Side Pane & Global Full-Page UI registration
│   ├── main.mjs                       # Sidecar backend (RPC, file picker, live sync)
│   └── ui.html                        # Interactive bilingual canvas viewer & editor
├── ui/
│   └── viewer.html                    # Bundled MCP App viewer entrypoint
├── rules/
│   └── AGENTS.md                      # Always-on sidecar:// pill & bilingual matching rule
├── skills/xmind/
│   └── SKILL.md                       # Agent workflow & tool orchestration guide
└── test/
    └── run_tests.mjs                  # 11-suite regression & adversarial security harness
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
| **Export&nbsp;←&nbsp;`.xmind`** | **MD&nbsp;/&nbsp;Mermaid&nbsp;/&nbsp;JSON&nbsp;/&nbsp;SVG** | Exports clean Markdown outlines, ready-to-render Mermaid `mindmap` blocks, structured JSON via `export_xmind`, or crisp vector `SVG` from the Side Pane toolbar. |

---

<a id="mcp-tools"></a>

## 🛠️ MCP Tool Suite (`xmind_mcp`)

| Tool | Purpose | Key Capabilities |
| :--- | :--- | :--- |
| `open_xmind_viewer` | Open in Side Pane | Registers an `.xmind` path as the active map for the current conversation and wakes the Side Pane viewer. |
| `create_mind_map` | Author New `.xmind` | Builds single- or multi-sheet `.xmind` archives (dual `content.json` + Xmind 8 `content.xml`) with notes, labels, markers, and links. |
| `read_xmind_file` | Parse & Inspect | Reads modern and legacy `.xmind` files into clean JSON with topic IDs, depth metrics, notes, labels, and optional `max_depth` slicing. |
| `update_mind_map` | Surgical Incremental Edit | Applies `add_child`, `add_sibling`, `rename`, `set_notes`, `set_labels`, or `delete` by `target_id` or `target_path` without rewriting untouched branches. |
| `analyze_mind_map` | Structural Diagnostics | Computes depth histograms, branch balance ratios, overloaded nodes, and actionable bilingual (`en` / `zh` / `auto`) recommendations. |
| `convert_to_xmind` | 7-Format Importer | Converts `.md`, `.txt`, `.html`, `.docx`, `.xlsx`, `.csv`, and `.tsv` documents into `.xmind` and activates the viewer. |
| `export_xmind` | Reverse Exporter | Converts `.xmind` maps into `markdown`, `mermaid` (`mindmap`), or `json`, optionally writing directly to disk. |
| `list_xmind_files` | Workspace Discovery | Symlink-loop-safe, depth-bounded `.xmind` scanner with substring pattern filtering across workspace folders. |
| `translate_xmind_titles` | Bilingual Map Cloning | Maps a `translations` dictionary across all topic titles (and optional notes) to produce a localized `.xmind` copy. |

<details>
<summary><b>🧪 Example: Surgical <code>update_mind_map</code> Incremental Patch Payload</b></summary>

<br />

```json
{
  "file_path": "/path/to/workspace/System_Architecture.xmind",
  "sheet_index": 0,
  "operations": [
    {
      "action": "add_child",
      "target_path": ["Core Codec", "Lossless"],
      "topic": {
        "title": "Preserves resources/* & themes",
        "labels": ["v2.0"],
        "notes": "Verified across Xmind Desktop round-trip tests."
      }
    },
    {
      "action": "set_labels",
      "target_path": "9 MCP Tools",
      "labels": ["STDIO", "Zero-Dep"]
    }
  ]
}
```

</details>

---

<a id="shortcuts"></a>

## ⌨️ Canvas Controls & Keyboard Shortcuts

| Shortcut / Gesture | Action |
| :--- | :--- |
| <kbd>Double-Click</kbd> / <kbd>F2</kbd> | Rename selected topic inline directly on canvas (<kbd>Enter</kbd> to confirm, <kbd>Esc</kbd> to cancel) |
| <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> | Spatial & hierarchical keyboard navigation across parent, child, and sibling branches |
| <kbd>Tab</kbd> | Create a new child subtopic under the selected node and open inline editor |
| <kbd>Enter</kbd> | Create a new sibling topic next to the selected node |
| <kbd>Delete</kbd> / <kbd>Backspace</kbd> | Remove selected branch (central root topic is protected against accidental deletion) |
| <kbd>Space</kbd> / `+N` Badge | Toggle branch fold/unfold state with collapsed descendant counter |
| `Scroll` / `Drag` | Cursor-centered smooth zoom (`22%` – `280%`) and free canvas panning |
| <kbd>0</kbd> | Auto-fit and center the active mind map inside the Side Pane viewport |
| <kbd>Ctrl/⌘</kbd> + <kbd>Z</kbd> | Multi-step undo across up to 35 structural & rename snapshots |
| <kbd>Ctrl/⌘</kbd> + <kbd>S</kbd> | Atomic lossless save back to `.xmind`, preserving Xmind Desktop attachments and themes |

---

<a id="testing"></a>

## 🛡️ Security Hardening & CI Verification

Every parser and UI bridge is hardened against malformed inputs and verified on **Ubuntu, macOS, and Windows** via GitHub Actions:

- **Archive Integrity & Resource Guards**: IEEE 802.3 CRC-32 verification, zip-slip path traversal rejection, zip-bomb entry/byte caps (`2,500` entries / `80 MB` uncompressed), prototype-pollution-safe lookups, and iterative 250-level depth bounds.
- **XSS & URI Allowlisting**: Strict `sanitizeHref` validation (`http:`, `https:`, `mailto:`, and internal `xmind:#topicId` cross-sheet links), blocking `javascript:` / `data:` payloads across HTML and SVG exports.
- **Atomic Cross-Platform Persistence**: Win32-safe temp-file replacement (`atomicWriteFileSync`) prevents partial `.xmind` corruption under concurrent reads.

```bash
node test/run_tests.mjs
```

---

<div align="center">

Released under the [MIT License](./LICENSE) · Crafted by [Joseph_OY](https://github.com/JosephBH0622) · [↑ Back to Top](#top)

</div>
