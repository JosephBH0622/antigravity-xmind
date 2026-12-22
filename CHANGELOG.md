# Changelog

## [2.1.1] - 2026-12-22

### Fixed
- **UI Relationship Deletion Persistence**: Fixed `applyPayload` and Inspector relationship removal in `sidecars/xmind_viewer/ui.html` (and `ui/viewer.html`) so deleting the last cross-branch relationship sends an explicit `relationships: []` array and never resurrects old relationships from disk during `rehydrateSheetsFromExisting`.
- **Inspector Draft Input Preservation**: Preserved un-applied draft edits in Title, Labels, URL, and Notes fields when toggling marker chips, adding/removing relationships, or reordering siblings in the Side Pane Inspector.
- **Balanced Layout Boundary/Summary Side Partitioning & Unclipped `SVG`/`PNG`/`Fit` Bounds**: Partitioned central-topic boundaries and summaries by left/right branch side in Balanced layout so boxes never draw across the root node, expanded stage bounds to include high relationship Bezier arcs and summary pills, and enforced uniform aspect-ratio scaling on `>8192px` Retina `PNG` exports.
- **Recursive `code_file` + `code_line` Normalization & Clean `content.json`**: Moved `code_file`/`code_line`/`code_column` → `vscode://file/...` normalization into `normalizeTopicInput` so nested `add_child` and `add_sibling` topics work at all depths without leaking transient `code_file` keys into `content.json`.
- **MCP `extract_xmind_images` Aliases & Duplicate-Root Metadata Preservation**: Added `include_vision_blocks` and `max_images` (`0–30`) support to `extract_xmind_images`, and preserved root `id`, `notes`, `labels`, `markers`, `boundaries`, and `summaries` when `create_mind_map` unwraps a duplicate root wrapper in `topics_json`.
- **Move Destination Guard, Boundary/Summary Range Clamping & Legacy XML Floating Topics**: Required an explicit destination parent on `move` (preventing accidental root moves on field typos), clamped/cleared parent boundary & summary ranges on child move/delete, preserved `_detached: true` on legacy Xmind 8 `<topics type="detached">`, hardened Sidecar Windows reserved filename sanitization, and added `.gitattributes` (`eol=lf`) + CRLF-safe Windows CI tests (17 test suites).

## [2.1.0] - 2026-12-22

### Added
- **Subtree Move, Sibling Reorder & Interactive Canvas Drag-and-Drop**:
  - Added surgical `move` (`new_parent_id` / `new_parent_path`, `index`, descendant cycle guard, root protection) and `reorder` (`index` / `offset`) actions to `update_mind_map`.
  - Added interactive canvas node drag-and-drop reparenting with live valid-target emerald halos, `Alt+↑` / `Alt+↓` keyboard sibling reordering, and Inspector `↑` / `↓` buttons in **Xmind Viewer**.
- **Pure-Node `.xlsx` Excel Exporter (Hierarchy & Smart QA Test-Case Modes) + 2× Retina `PNG` Export**:
  - Added zero-dependency OOXML `.xlsx` workbook generation (`format: "xlsx"` for multi-level hierarchy sheets, `format: "testcase_xlsx"` for standardized `TC-001` / `P0–P3` / Precondition / Steps / Expected Result QA test suites compatible with ZenTao, Jira, TestRail, and PingCode) in `export_xmind` and the Side Pane `XLSX ▾` toolbar menu.
  - Added one-click 2× Retina `PNG` export alongside vector `SVG` in the Side Pane toolbar.
- **Visual Priority & Task Progress Markers (`P1–P4`, `○`, `◐`, `✓`, `★`, `⚑`)**:
  - Rendered Xmind priority, task progress, star, and flag markers directly on SVG canvas nodes and Outline rows, added one-click marker chip toggles in the Inspector, and added `set_markers` to `update_mind_map`.
- **Code-Linked Mind Map Nodes (`vscode://file/...` & `</>`)**:
  - Added `code_file` + `code_line` support in `create_mind_map` and `update_mind_map` (`set_href`), safe `vscode://file/<abs_path>:<line>` allowlisting (blocking `..` traversal), automatic `/abs/path.ts:42` normalization in the Inspector, and clickable `</>` badges on canvas/outline nodes that jump straight to IDE source lines.
- **Multimodal Embedded Image Extraction (`extract_xmind_images` — 10th MCP Tool)**:
  - Added `extract_xmind_images` to extract embedded `resources/*` images from `.xmind` archives with full `topic_path` provenance and native MCP `{ type: "image", data, mimeType }` multimodal blocks so Gemini/Claude vision inspects architecture diagrams, UI screenshots, and paper figures directly without OCR, plus inline thumbnail previews in the Side Pane Inspector.
- **Cross-Branch Relationships (`关联线`), Boundaries (`外框`), & Summaries (`概要`)**:
  - Full read/write round-trip across both modern `content.json` and legacy Xmind 8 `content.xml`, surgical `add_relationship` / `remove_relationship`, `add_boundary` / `clear_boundaries`, `add_summary` / `clear_summaries` in `update_mind_map` (with automatic orphan relationship cleanup on subtree deletion), SVG canvas rendering of curved dashed relationship arrows, dashed boundary boxes, and summary brackets, plus a relationship creator/remover in the Inspector.
- **Three Specialized Domain Methodology Skills**:
  - Bundled `xmind-codebase-architect` (codebase reverse-engineering & impact maps), `xmind-qa-testcases` (6-dimension MECE `P0–P3` QA test design & `testcase_xlsx` export), and `xmind-paper-synthesis` (academic paper & multi-paper literature synthesis with multimodal figure inspection) alongside the upgraded core `xmind` skill.
- **Expanded 16-Suite Regression & Adversarial Test Harness**: Added Suites #12–#16 in `test/run_tests.mjs` covering subtree `move`/`reorder` cycle guards, JSON+XML relationship/boundary/summary round-trips, OOXML `.xlsx` round-trip verification, multimodal MCP image blocks, and skill frontmatter compliance.

## [2.0.2] - 2026-12-22

### Security & Hardening
- **URL Scheme Allowlist & `xmind:#` Internal Jumps**: Blocked `javascript:`, `data:`, `vbscript:`, and `file:` schemes in topic `href` across codec and UI, while adding native cross-sheet jump support for Xmind internal `xmind:#<topicId>` links.
- **XML Entity & Control-Character Hardening**: Guarded `unescapeXml` against out-of-range / surrogate code points (`RangeError`) and stripped illegal XML 1.0 control characters in `escapeXml`.
- **Prototype-Pollution & Deep-Tree Stack Guards**: Filtered `__proto__`/`constructor`/`prototype` keys and enforced `MAX_TREE_DEPTH = 100` / `MAX_TOTAL_NODES = 50000` plus explicit ZIP64 & encrypted-ZIP error reporting.
- **Hyperlink Deletion Persistence Fix**: Fixed `rehydrateSheetsFromExisting` so user-deleted `href` / `markers` are never resurrected from the previous disk version.
- **Serialized MCP Mutation Queue & Bounded STDIO Framing**: Serialized concurrent `tools/call` mutations on `bin/mcp_server.mjs`, capped STDIO frame buffering at 32 MiB, upgraded `translate_xmind_titles` to a 6-worker concurrent pool with retry, and added cross-platform `~/` expansion, Win32 reserved-filename sanitization, and `EPERM`/`EBUSY`/`EXDEV` atomic-write retries.
- **UI Unsaved-Changes Guard, Request Race Guard & Deferred Resize Fit**: Added discard confirmation before switching files with unsaved edits, monotonic `loadSeq` guard against out-of-order responses, and `ResizeObserver` deferred auto-fit when opening collapsed tabs.

## [2.0.1] - 2026-12-22

### Fixed
- **Floating (`detached`) Topics & Rich Notes Round-Trip**: Separated `children.detached` and `children.callout`/`summary` from `children.attached`, cleared stale Xmind Desktop `notes.realHTML` / `notes.ops` and `titleUnedited` caches on edit, dropped stale `cache.json` / thumbnails on write, and centralized `_extra` rehydration in `writeXmindFile`.
- **Multi-Conversation State Isolation & Disk Live Watch**: Separated `mcp_revision` from per-conversation UI selections so switching files in one conversation's side pane never hijacks another conversation's side pane, while monitoring on-disk `mtimeMs` for external edits.
- **Unbiased Workspace Discovery**: Prevented symlink loops (`dev:ino`) and fixed alphabetical subfolder truncation in `scanDirForXmind`.
- **Slash & Arrow Safe `target_path` Matching**: Fixed `update_mind_map` failing when topic titles themselves contain `/` or `→` (e.g. `"Role A/B/C"`).
- **Markdown Frontmatter & Multi-H1 Parsing**: Stripped leading YAML frontmatter (`--- ... ---`) and kept multiple `# H1` sections as parallel branches instead of nesting subsequent `# H1`s inside the first.
- **Canvas Double-Click, Folded Search Jump & Clean SVG Export**: Fixed `mousedown` DOM replacement swallowing `dblclick` on already-selected nodes, enabled search to auto-expand folded ancestor branches and pan to matches (`1/N`), added clickable `href` link & note badges, and synced the Global Sidebar MCP App (`ui/viewer.html`) with the bilingual Side Pane UI.

## [2.0.0] - 2026-12-22

### Added
- **Zero-Dependency Portable Node Architecture**: Replaced machine-specific Python runtime dependency with a unified, pure Node.js (`node:zlib`) core engine (`lib/`) shared across both `bin/mcp_server.mjs` and `sidecars/xmind_viewer/main.mjs`. Works out of the box across Linux, macOS, and Windows.
- **Full Bilingual (`EN / 中文`) Support**: Automatic locale detection plus a one-click `EN / 中文` switcher in Xmind Viewer, bilingual structural analysis (`analyze_mind_map`), bilingual agent rules/skills, and paired `README.md` + `README.zh-CN.md` documentation.
- **Surgical Incremental Editing (`update_mind_map`)**: Modify large `.xmind` files (`add_child`, `add_sibling`, `rename`, `set_notes`, `set_labels`, `delete`) by topic ID or hierarchical title path without regenerating the entire tree.
- **Reverse Export (`export_xmind`)**: Export `.xmind` mind maps directly to Markdown, Mermaid `mindmap`, or clean JSON.
- **Lossless Round-Trip Preservation**: Saving edits in Xmind Viewer or `update_mind_map` now preserves existing Xmind desktop archive entries (`resources/*`, `styles.xml`) and extended topic/sheet metadata (`markers`, `href`, themes, relationships).
- **Zero-Dependency OOXML & Table Converters**: Pure Node.js converters for `.docx`, `.xlsx`, `.csv`, `.tsv`, `.md`, `.txt`, and `.html`.
- **Arrow-Key Canvas Navigation & Automated Test Suite**: Added `↑ ↓ ← →` topic navigation, `0` zoom-to-fit shortcut, CRC-32 & zip-bomb archive guards, and `test/run_tests.mjs`.

## [1.2.0] - 2026-12-22

### Added
- Native Sidecar Web UI (`xmind/xmind_viewer`) enabling one-click `[🧠 file.xmind](sidecar://xmind/xmind_viewer/ui.html)` chat pills, per-conversation file state, live auto-refresh, inline canvas rename, SVG export, and Markdown outline copy.

## [1.0.0] - 2026-12-22

### Added
- Initial Antigravity `xmind` plugin configuration and basic MCP tool integration.
