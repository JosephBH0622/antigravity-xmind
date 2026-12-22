<div align="center">

<img src="./assets/logo.svg" width="84" height="84" alt="Antigravity Xmind Plugin Logo" />

# Antigravity Xmind

**Native Side Pane Mind Map Viewer, Canvas Editor & Zero-Dependency MCP Server for Google Antigravity**

[![Release](https://img.shields.io/github/v/release/JosephBH0622/antigravity-xmind?style=flat-square&label=Release&color=FF5F38)](https://github.com/JosephBH0622/antigravity-xmind/releases)
[![CI Status](https://img.shields.io/github/actions/workflow/status/JosephBH0622/antigravity-xmind/ci.yml?branch=main&style=flat-square&label=CI&color=16A34A)](https://github.com/JosephBH0622/antigravity-xmind/actions/workflows/ci.yml)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero-2563EB?style=flat-square)](#architecture)
[![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Linux%20%7C%20Windows-475569?style=flat-square)](#quick-start)
[![Bilingual](https://img.shields.io/badge/Bilingual-EN%20%7C%20%E4%B8%AD%E6%96%87-7C3AED?style=flat-square)](#highlights)
[![License: MIT](https://img.shields.io/badge/License-MIT-0D9488?style=flat-square)](./LICENSE)

**English** · [简体中文](./README.zh-CN.md)

[Highlights](#highlights) · [Quick Start](#quick-start) · [Architecture](#architecture) · [Format Matrix](#formats) · [MCP Tools](#mcp-tools) · [Shortcuts](#shortcuts) · [Security & Tests](#testing)

</div>

<br />

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/preview-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/preview-light.svg" />
    <img alt="Antigravity Xmind Side Pane Viewer & MCP Server Showcase" src="./assets/preview-light.svg" width="100%" />
  </picture>
</p>

---

<a id="highlights"></a>

## Why Antigravity Xmind?

<table>
  <tr>
    <td width="100%" valign="top">
      <p></p>
      <p><strong>⚡ One-Click <code>sidecar://</code> Chat-to-Canvas</strong></p>
      <p>Every mind map created, updated, converted, or inspected in chat automatically surfaces a clickable <code>[🧠 Map.xmind](sidecar://xmind/xmind_viewer/ui.html)</code> pill. One click opens the interactive viewer directly in the right-hand Side Pane (or full-page Global Workspace), with per-conversation state isolation and live on-disk hot reload.</p>
      <p></p>
    </td>
  </tr>
  <tr>
    <td width="100%" valign="top">
      <p></p>
      <p><strong>🌐 Bilingual <code>EN / 中文</code> Interactive Editor</strong></p>
      <p>Switch seamlessly between <b>Balanced Map</b>, <b>Logic Chart</b>, and <b>Indented Outline</b> views with automatic locale &amp; dark/light theme sync. Edit nodes inline on canvas, cycle folded search matches (<code>1/N</code>), export vector <code>SVG</code> or Markdown, and co-create via <b>Attach to Chat</b> &amp; <b>AI Expand</b>.</p>
      <p></p>
    </td>
  </tr>
  <tr>
    <td width="100%" valign="top">
      <p></p>
      <p><strong>🛡️ Lossless Xmind Desktop Round-Trip</strong></p>
      <p>Hardened pure-Node ZIP &amp; codec engine parses both modern Xmind (<code>content.json</code>) and legacy Xmind 8 (<code>content.xml</code>). Saving from the Side Pane or <code>update_mind_map</code> preserves existing Xmind Desktop attachments (<code>resources/*</code>), themes, markers, relationships, callouts, and floating topics.</p>
      <p></p>
    </td>
  </tr>
  <tr>
    <td width="100%" valign="top">
      <p></p>
      <p><strong>🧩 Zero Dependencies · 9 MCP Tools · 7 Formats</strong></p>
      <p>Built 100% on Antigravity's bundled Node.js runtime (<code>node:zlib</code>) — no Python, <code>uv</code>, or <code>npm install</code> required on <b>macOS, Linux, or Windows</b>. Convert <code>.md</code>, <code>.docx</code>, <code>.xlsx</code>, <code>.csv</code>, <code>.tsv</code>, <code>.html</code>, and <code>.txt</code> straight into <code>.xmind</code>.</p>
      <p></p>
    </td>
  </tr>
</table>

---

<a id="quick-start"></a>

## Quick Start

Clone directly into your global Antigravity plugins folder — **zero build step, zero external packages**:

**macOS / Linux**

```bash
git clone https://github.com/JosephBH0622/antigravity-xmind.git ~/.gemini/config/plugins/xmind
```

**Windows (PowerShell)**

```powershell
git clone https://github.com/JosephBH0622/antigravity-xmind.git "$env:USERPROFILE\.gemini\config\plugins\xmind"
```

> [!TIP]
> **Instant Auto-Discovery:** Once cloned, Antigravity automatically registers the `xmind_mcp` MCP server, the `xmind/xmind_viewer` Side Pane & Global viewer, the `xmind` workflow skill, and the `sidecar://` bilingual response rule. Try asking in chat:
> - *"Create a system architecture mind map for a RAG pipeline and open it in the side pane."*
> - *"Convert `./docs/roadmap.md` into an `.xmind` mind map."*
> - *"Analyze `./strategy.xmind` for branch balance and add Q4 milestones under Product."*

---

<a id="architecture"></a>

## System Architecture

```mermaid
flowchart LR
    Chat["Antigravity Chat Agent"] -->|"JSON-RPC 2.0 (STDIO)"| MCP["xmind_mcp Server (9 Tools)"]
    Chat -.->|"One-Click sidecar:// Pill"| UI["Xmind Viewer Side Pane & Global App"]
    MCP --> Core["Zero-Dep Core Engine (lib/)"]
    Core -->|"CRC-32 + Atomic Write"| File[(".xmind Archive (JSON & XML)")]
    Core <-->|"Per-Conversation Sync"| State[("viewer_state.json")]
    State <-->|"mtime + Revision Watch"| Sidecar["Sidecar Host (main.mjs)"]
    Sidecar <-->|"Bidirectional RPC"| UI
    UI -.->|"Attach to Chat / AI Expand"| Chat
```

<details>
<summary><b>📂 Repository Directory Layout</b></summary>

<br />

```text
xmind/
├── plugin.json                        # Antigravity plugin manifest & suggested prompts
├── mcp_config.json                    # Zero-dependency Node STDIO MCP configuration
├── assets/
│   ├── logo.svg                       # Vector plugin mark
│   ├── preview-dark.svg               # Dark-theme vector UI showcase
│   └── preview-light.svg              # Light-theme vector UI showcase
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
    └── run_tests.mjs                  # 11-suite regression & security verification harness
```

</details>

---

<a id="formats"></a>

## Multi-Format Conversion Matrix

| Direction | Supported Formats | Hierarchy & Metadata Mapping |
| :--- | :--- | :--- |
| **Import → `.xmind`** | **Markdown** (`.md`, `.markdown`) | Strips YAML frontmatter; maps `#`–`######` headings, nested bullet/numbered lists, and multi-H1 docs into structured branches. |
| **Import → `.xmind`** | **Word** (`.docx`) | Pure-Node OOXML parser extracts `Heading 1–6` styles, outline levels, and body paragraphs as topic notes/children. |
| **Import → `.xmind`** | **Excel** (`.xlsx`) | Multi-worksheet OOXML parser converts each sheet into an Xmind canvas and groups left-to-right columns hierarchically. |
| **Import → `.xmind`** | **CSV / TSV** (`.csv`, `.tsv`) | RFC-compliant quoted-field parser builds multi-level trees from hierarchical columns. |
| **Import → `.xmind`** | **HTML & Plain Text** (`.html`, `.txt`) | Parses `<h1>`–`<h6>` + nested `<ul>`/`<ol>` DOM outlines, or tab/space-indented plain text trees. |
| **Export ← `.xmind`** | **Markdown / Mermaid / JSON / SVG** | Exports clean Markdown outlines, ready-to-render Mermaid `mindmap` blocks, structured JSON via `export_xmind`, or crisp vector `SVG` from the viewer toolbar. |

---

<a id="mcp-tools"></a>

## MCP Tool Suite (`xmind_mcp`)

| Tool | Purpose | Key Capabilities |
| :--- | :--- | :--- |
| `open_xmind_viewer` | Open in Side Pane | Registers any `.xmind` path as the active map for the current conversation and wakes the Side Pane viewer. |
| `create_mind_map` | Author New `.xmind` | Builds single- or multi-sheet `.xmind` archives (dual `content.json` + Xmind 8 `content.xml`) with notes, labels, markers, and hyperlinks. |
| `read_xmind_file` | Parse & Inspect | Reads modern and legacy `.xmind` files into clean JSON with topic IDs, depth metrics, notes, labels, and optional `max_depth` slicing. |
| `update_mind_map` | Surgical Incremental Edit | Applies `add_child`, `add_sibling`, `rename`, `set_notes`, `set_labels`, or `delete` operations by `target_id` or `target_path` without rewriting untouched branches. |
| `analyze_mind_map` | Structural Diagnostics | Computes depth histograms, branch balance ratios, overloaded nodes, and actionable bilingual (`en` / `zh` / `auto`) recommendations. |
| `convert_to_xmind` | 7-Format Importer | Converts `.md`, `.txt`, `.html`, `.docx`, `.xlsx`, `.csv`, and `.tsv` documents into `.xmind` and activates the viewer. |
| `export_xmind` | Reverse Exporter | Converts `.xmind` maps into `markdown`, `mermaid` (`mindmap`), or `json`, optionally writing directly to disk. |
| `list_xmind_files` | Workspace Discovery | Loop-safe, depth-bounded `.xmind` scanner with substring pattern filtering across workspace folders. |
| `translate_xmind_titles` | Bilingual Map Cloning | Maps a `translations` dictionary across all topic titles (and optional notes) to produce a localized `.xmind` copy. |

<details>
<summary><b>🧪 Example: Surgical <code>update_mind_map</code> Payload &amp; Prompt Recipes</b></summary>

<br />

**Natural-Language Prompts (English & 中文):**

- `"Read ./product_plan.xmind, check structural balance, and split overloaded branches into subtopics."`
- `"把 ./论文大纲.md 转换成 Xmind 思维导图，并在实验设计分支下补充消融实验节点。"`
- `"Translate ./architecture.xmind into Simplified Chinese and save it as ./architecture.zh.xmind."`

**Surgical Incremental Patch (`update_mind_map`):**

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

## Interactive Viewer Controls & Shortcuts

| Shortcut / Gesture | Action |
| :--- | :--- |
| `Double-Click` / `F2` | Rename selected topic inline directly on canvas |
| `↑` `↓` `←` `→` | Spatial & logical keyboard navigation across parent, child, and sibling branches |
| `Tab` | Create a new child subtopic under the selected node (auto-opens inline editor) |
| `Enter` | Create a new sibling topic next to the selected node |
| `Delete` / `Backspace` | Remove selected branch (root topic protected) |
| `Space` / `+N Badge Click` | Toggle branch fold/unfold state |
| `Scroll Wheel` / `Drag` | Smooth cursor-centered zoom (`22%` – `280%`) and canvas pan |
| `0` | Auto-fit active mind map to the Side Pane viewport |
| `Ctrl/⌘ + Z` | Multi-step undo (up to 35 structural snapshots) |
| `Ctrl/⌘ + S` | Atomic lossless save back to the `.xmind` archive |

---

<a id="testing"></a>

## Security Hardening & Automated Testing

Every file parser and UI bridge is hardened against malformed archives and verified in CI across **Ubuntu, macOS, and Windows**:

- **Archive Integrity & Resource Guards**: IEEE 802.3 CRC-32 verification, zip-slip path traversal rejection, zip-bomb entry/byte caps (`2,500` entries / `80 MB` uncompressed), prototype-pollution safe lookups, and iterative 250-level depth bounds.
- **XSS & Link Sanitization**: Strict `sanitizeHref` scheme allowlist (`http:`, `https:`, `mailto:`, and internal `xmind:#topicId` cross-sheet jumps), blocking `javascript:` / `data:` payloads across both HTML and SVG exports.
- **Atomic Cross-Platform Persistence**: Win32-safe temp-file + fallback atomic replacement (`atomicWriteFileSync`) prevents partial `.xmind` corruption on concurrent reads.

Run the full 11-suite regression & adversarial test harness locally:

```bash
node test/run_tests.mjs
```

---

## License

Released under the [MIT License](./LICENSE). Crafted by [Joseph_OY](https://github.com/JosephBH0622).
