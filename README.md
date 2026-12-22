# Xmind Plugin for Antigravity

[![CI](https://github.com/JosephBH0622/antigravity-xmind/actions/workflows/ci.yml/badge.svg)](https://github.com/JosephBH0622/antigravity-xmind/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-orange.svg)](./LICENSE)

English | [简体中文](./README.zh-CN.md)

A zero-dependency, cross-platform **Xmind (`.xmind`) Mind Map Side Pane Viewer & MCP Server** plugin for Google Antigravity, featuring full **English and Chinese (`EN / 中文`)** bilingual support.

## Quick Installation

Clone directly into your global Antigravity plugins directory — no build step, Python, or `npm install` required:

**macOS / Linux:**

```bash
git clone https://github.com/JosephBH0622/antigravity-xmind.git ~/.gemini/config/plugins/xmind
```

**Windows (PowerShell):**

```powershell
git clone https://github.com/JosephBH0622/antigravity-xmind.git "$env:USERPROFILE\.gemini\config\plugins\xmind"
```

Antigravity automatically discovers and enables `~/.gemini/config/plugins/xmind` (`xmind_mcp` MCP server, `xmind/xmind_viewer` Side Pane viewer, `xmind` skill, and `sidecar://` link rule).

## Highlights

- **Zero External Dependencies, 100% Portable**: Built entirely on Antigravity's bundled Node.js runtime (`node:zlib`, `sidecar_sdk`). Works out of the box on **Linux, macOS, and Windows** without installing Python, `uv`, or npm packages.
- **One-Click Chat-to-Side-Pane Viewing (`sidecar://`)**: Every time the agent creates, updates, converts, or reads an `.xmind` file, it surfaces a clickable `[🧠 <filename.xmind>](sidecar://xmind/xmind_viewer/ui.html)` pill in chat that opens the mind map directly in the right-hand Side Pane.
- **Interactive Bilingual Side Pane Viewer & Editor**:
  - Instant **`EN / 中文`** interface toggle + automatic locale detection and light/dark theme sync.
  - **3 View Modes**: Balanced Mind Map (left/right branches), Right Logic Chart, and Indented Outline, plus multi-sheet tabs and real-time search highlighting.
  - **In-Place Canvas Editing**: Double-click any node to rename inline; arrow keys (`↑ ↓ ← →`) navigate branches; `Tab` adds a child topic; `Enter` adds a sibling; `Delete` removes a topic; `Ctrl/⌘+Z` undoes up to 35 steps; `Ctrl/⌘+S` writes atomically back to `.xmind` while **preserving existing Xmind desktop attachments, themes, hyperlinks, and markers**.
  - **One-Click Export & AI Collaboration**: Copy the entire map as Markdown (`Copy MD`), download vector `SVG`, attach any selected branch to the chat composer (`Attach to Chat`), or ask Antigravity to expand a branch (`AI Expand`).
- **9 MCP Tools**: Full lifecycle support including multi-format import (`.md`, `.txt`, `.html`, `.docx`, `.xlsx`, `.csv`, `.tsv` → `.xmind`), reverse export (`.xmind` → Markdown / Mermaid / JSON), surgical incremental updates (`update_mind_map`), bilingual structural diagnostics (`analyze_mind_map`), and title translation.

## Directory Structure

```text
xmind/
├── plugin.json                        # Antigravity plugin manifest
├── mcp_config.json                    # Portable Node STDIO MCP server config
├── assets/logo.svg                    # Vector plugin icon
├── bin/mcp_server.mjs                 # Zero-dependency MCP JSON-RPC 2.0 server
├── lib/                               # Shared cross-platform core engine
│   ├── xmind_codec.mjs                # Hardened ZIP + content.json / content.xml codec
│   ├── converters.mjs                 # MD / TXT / HTML / DOCX / XLSX / CSV ↔ Xmind
│   ├── analyzer.mjs                   # Bilingual structure analyzer & surgical mutator
│   └── state_store.mjs                # Atomic per-conversation & global state sync
├── rules/AGENTS.md                    # Always-on sidecar:// pill & bilingual rule
├── skills/xmind/SKILL.md              # Agent workflow & schema guide
├── sidecars/xmind_viewer/             # Built-in Side Pane Web UI sidecar
│   ├── sidecar.json
│   ├── main.mjs
│   └── ui.html
└── test/run_tests.mjs                 # Automated regression test suite
```

## MCP Tools (`xmind_mcp`)

| Tool | Description |
| :--- | :--- |
| `open_xmind_viewer` | Activate an `.xmind` file in the built-in Side Pane Viewer (and Global full-page view). |
| `create_mind_map` | Create a single-sheet or multi-sheet `.xmind` file from JSON topics. |
| `read_xmind_file` | Parse an `.xmind` file (modern JSON or legacy Xmind 8 XML) into structured JSON + stats. |
| `update_mind_map` | Apply surgical `add_child`, `add_sibling`, `rename`, `set_notes`, `set_labels`, or `delete` edits by ID or path. |
| `analyze_mind_map` | Generate depth distribution, branch balance diagnostics, and bilingual (`en`/`zh`) suggestions. |
| `convert_to_xmind` | Convert `.md`, `.txt`, `.html`, `.docx`, `.xlsx`, `.csv`, or `.tsv` documents into `.xmind`. |
| `export_xmind` | Export an `.xmind` mind map to Markdown, Mermaid `mindmap`, or clean JSON. |
| `list_xmind_files` | Recursively scan directories for `.xmind` files with pattern filtering. |
| `translate_xmind_titles` | Translate topic titles across languages and output a new `.xmind` file. |

## Viewer Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Double-Click` / `F2` | Rename selected topic inline on canvas |
| `↑` `↓` `←` `→` | Navigate across sibling, parent, and child topics |
| `Tab` | Add child subtopic |
| `Enter` | Add sibling topic |
| `Delete` / `Backspace` | Delete selected topic |
| `0` | Fit mind map to viewport |
| `Ctrl/⌘ + Z` | Undo last edit |
| `Ctrl/⌘ + S` | Save changes back to `.xmind` |

## Running Tests

```bash
node test/run_tests.mjs
```

## License

[MIT](./LICENSE)
