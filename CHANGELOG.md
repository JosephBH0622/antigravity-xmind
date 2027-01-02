# Changelog

## Unreleased

- Preserve the macOS Pinyin candidate across map clicks, panning and zoom. Reuse the notes field on repeated presses. Esc restores the replaced selection. System Tab still selects tones. Late file and language updates keep the active title, notes and search field intact.
- Warn when a released first letter produced no text and the next letter starts a separate composition. The viewer leaves intentional English and mixed text untouched. A desktop host can still deliver ordinary Latin input without starting composition.
- Keep macOS Pinyin active across rapid topic edits in the side pane and full-screen viewer. Reuse the selected title field across F2 and outline saves, select new titles before layout, focus notes on press and protect pending input during save and insertion.
- Serialize abandoned lock recovery across processes, keep live writers protected, and return `LOCK_BUSY` on contention. Transient Windows sharing errors are retried without suppressing persistent access errors.
- Recover interrupted workbook saves as separate copies from the side pane, full-screen viewer, MCP or extracted CLI. A normal retry also preserves the interrupted draft. No directory-wide temporary file deletion.
- Use the actual rendered font size for wrapping and alignment. Retain each SVG line's advance across platforms and include an offline Thai font for Thai content.
- Scope the IME confirmation guard to one edit. Keep candidate text out of saves while composition is active and preserve intentionally mixed Latin and CJK text.
- Run both editions, browser composition, recovery, the layout matrix and cross-OS SVG exchange in CI on Linux, macOS and Windows.

## [2.4.4] - 2026-12-31

A full Windows, macOS and Linux audit. Every item below reproduced in 2.4.3 and is now covered by the new cross-platform regression suite (81 suites in total).

### Data safety and security

- Recover stale `.xmind-*.lock` files left by a crashed, killed or force-closed writer (dead PID or older than 30 seconds), so a save can never be blocked permanently. Case and Unicode aliases of the same file now share one lock.
- Keep extracted images inside `output_dir` (reject `.` archive segments), require local Markdown/HTML images to be regular files whose real path stays inside the source folder (no symlink escapes), and reject `vscode://file/..:10`, raw backslashes and control characters in links.
- Detect overlapping-alternation and nested-group ReDoS patterns such as `(a|aa)+$` and `((a)+)+$`. Regex search and replace use Unicode mode so emoji are never split into broken surrogates.
- Excel import no longer shifts data when a styled empty cell is written as `<c .../>`, follows `workbook.xml.rels` for tab order and custom worksheet names, joins rich-text runs and drops Japanese phonetic guides.
- QA exports keep unnumbered preconditions and expected results in their own fields, strip characters that are illegal in XML 1.0 from TestLink files and neutralize spreadsheet formulas in ZenTao CSV cells.

### Windows

- Accept UTF-8 BOM in `--*-file` CLI inputs, viewer saves, state files and archive JSON (PowerShell 5.1 / Notepad).
- Read `.xmind` archives written with `\` entry separators, resolve relative images with backslashes and from drive roots, and paste quoted paths from Explorer “Copy as path”.
- Preserve CRLF multi-line titles through Markdown round trips (no lost topic or reassigned root ID) and match them in `update_mind_map` paths.
- Keep UNC and WSL authorities (`\\wsl.localhost\…`, `\\server\share\…`) in viewer file links, chat attachments, the inspector and task checklists. Find Git `HEAD` versions when the path differs only by letter case.
- Ignore AltGr (Ctrl+Alt) for Save/Undo shortcuts and add Microsoft YaHei to the CJK font stack.

### macOS

- Match NFD (APFS) and NFC text in topic paths, search, replace and diffs, and resolve NFD or percent-encoded image resources inside archives.
- Keep Cocoa Ctrl+F / Ctrl+O editing keys inside text fields, confirm CJK IME input in Safari/WKWebView without leaving the editor early, and cap PNG export below WebKit’s 16.7 MP canvas limit.
- Read ZIP64 extra fields from streaming archives, Apple CgBI PNG dimensions, Classic Mac CR line endings and Mubu OPML without copying each title into its notes.

### Linux and all platforms

- Release a stuck IME composition (IBus, Fcitx5, WebKit) when the inline editor closes, so Save, Export, Undo and Redo keep working. Add a clipboard fallback for sandboxed views, ignore non-primary clicks on badges and keep a dismissed update banner closed.
- Preserve Xmind Desktop `master` boundaries and third-party layouts, add the `clockwise`, `anticlockwise`, `brace`, fishbone-direction and spreadsheet-column layout aliases, and keep image fingerprints during edits.
- Fix `add_sibling` inside a boundary, moving floating topics, `add_sheet` with `sheet_title`, `rename_sheet` by title, `null` search filters, `all_sheets` scoped replacements, cross-sheet branch statistics, CLI values that start with `--` and `search_mind_map` default directories.
- Word import keeps text after embedded text boxes, literal Markdown characters and LibreOffice headings. Obsidian Canvas accepts new connected cards, FreeMind keeps multi-line rich titles, Xmind 8 XML keeps CDATA and ignores comments, Markdown accepts parentheses in image and link targets, HTML handles `data-src` and omitted `</li>`, TSV keeps literal quotes and multi-sheet Mermaid exports stay a single valid diagram.

## [2.4.3] - 2026-12-31

### macOS and Antigravity host compatibility

- Launch the bundled MCP server with `agy-node` in `mcp_config.json` so macOS Finder, Dock and Spotlight launches work out of the box without requiring a global `node` binary in `launchd` `PATH` or hitting older system Node installations.
- Declare both `aux_pane` and `global` MCP App entrypoints on `open_xmind_viewer`, wire `com.google.antigravity/toggle-aux-pane` for `vscode://file/...` code links, and connect host `message`, `updateModelContext` and `downloadFile` capabilities so the Side Pane works natively in both Antigravity App and Antigravity IDE.
- Honor host `PLUGIN_DATA` directly and strip `sidecar_data/...` suffixes from `ANTIGRAVITY_EXECUTABLE_DATA_DIR` in `resolvePluginDataDir` so the Sidecar and MCP server always share the same `viewer_state.json`.
- Skip internal plugin fixtures when `process.cwd()` is the plugin directory, exclude macOS TCC-protected `$HOME/Library`, `$HOME/Pictures` and `.app`/`.photoslibrary` bundles during directory scans, and add Mac trackpad pinch-to-zoom tuning plus `⌘Enter` inline rename.
- Resolve macOS `/var` ↔ `/private/var` (and `/tmp` ↔ `/private/tmp`) directory aliases on in-place updates, translations and recent-file history; normalize APFS NFD ↔ NFC Unicode filenames in file search, Markdown image imports and Git `HEAD` comparisons; add a locked non-overwrite fallback when `fs.linkSync` returns `ENOTSUP`/`EPERM` on ExFAT, SMB or CloudStorage mounts; and report actionable `xcode-select --install` guidance when macOS developer tools are absent.

## [2.4.2] - 2026-12-27

### Protect workbook contents

- Validate titles, sheet roots and topic inputs before planning a write in the plugin and offline CLI. Valid named sheets can supply the workbook title. Invalid creates leave existing files, images and viewer history untouched.
- Support `expected_version` on explicit create replacements and `--expected-version` in the CLI. Detect intervening edits and deleted targets.
- Keep the previous language and explain how to retry if a viewer preference cannot be saved. Reading a workbook still works without writable history.

### MCP and online translation

- Separate malformed requests and unknown tools from execution errors. Keep structured error codes and recovery checks for all 17 tools. Publish [tested examples and file effects](./TOOL_BEHAVIOR.md).
- Limit online translation to 200 requests by default, including retries. Add `max_requests` and `max_retries`, stop on rate limiting and honor MCP cancellation outside the write queue. Partial translations never replace existing files. The standalone translator stays offline.
- Generate a private Node project manifest with the project homepage, release metadata and optional development commands. No package registry publishing or new runtime permissions.

## [2.4.1] - 2026-12-26

### Tool registration

- Register all 12 public tools and 5 viewer tools together with their handlers. The server and the reference tables use the same registry. Existing names, schemas, annotations, visibility and result shapes are preserved.
- Check that each registered tool is callable, reject unknown names and verify that Excel XML namespace strings do not trigger network requests.

### Privacy, security and distribution

- Publish bilingual [privacy](./PRIVACY.md) and [security](./SECURITY.md) policies with local history controls, offline translation settings and a private reporting channel. Include both documents in the standalone ZIP.
- Add an English and Chinese [project site](https://josephbh0622.github.io/antigravity-xmind/) with installation instructions for both editions. Generate the policy pages from the same documents shipped to users.
- Keep the CLI offline. No new runtime dependencies, permissions or account requirements were added.

## [2.4.0] - 2026-12-26

### MCP tools and privacy

- Declare read-only, destructive, idempotent and open-world hints on all 12 public tools and 5 app-only tools. Opening, reading and analysis update viewer state. Tools that can overwrite a file announce that capability.
- Document the Google Translate endpoint and the text sent in each request. A local dictionary never falls back to a remote request. Use `allow_network: false` to require a dictionary. The standalone CLI stays offline. Translation results report the mode and notes setting.
- Validate required app arguments, including the language preference, before applying changes. Avoid a duplicate workspace scan when opening a file by path.
- Test successful JSON-RPC calls for every registered tool, including direct viewer saves, Excel exports, file discovery, conversion and analysis. Check translation disclosure and field selection with offline fixtures.

### Viewer

- Group view, theme and export actions into keyboard-accessible menus. Search recent maps by name or paste a path. Keep the quick file bar optional and adapt both toolbars to narrow panes.
- Use `F` to hide or restore controls. Read one top-level branch at a time with Page Up and Page Down. Clearing a search restores the previous view when no edits intervened. Add redo, a save-copy action and a localized shortcut guide.
- Select topics, navigate search results and highlight drag targets without rebuilding the map. Reuse unchanged SVG elements and measured text, combine wheel updates per frame and populate relationship choices on demand.
- Adapt topic colors to partial host palettes, keep the minimap out of fitted views by default and preserve a usable overview of very tall or wide maps.
- Add interaction tests for 1,001-topic maps and expand visual checks to 1,875 combinations including a dark host with only two color variables.

## [2.3.0] - 2026-12-22

### Protect existing work

- New maps, conversions, translations and exports choose unused automatic paths. Explicit replacement requires permission. Export and diff targets cannot alias their inputs. Repeated Excel exports create sibling workbooks and show the path before writing.
- The side pane and full-screen viewer check the version read from disk and can save a conflicting draft as a separate copy. Updates accept `expected_version` and `dry_run`. Failed edits, ambiguous paths, out-of-range sheet indices, invalid IDs, invalid group ranges and unsafe bulk selectors stop the write.
- Sheet duplication remaps internal links. Moving siblings preserves group membership or rejects a split. Preserve original auxiliary topics, styles, rich notes and unrelated attachments on supported edits. Exceeding the depth limit raises an error.

### Editor and layout

- Center text using measured glyph bounds, size topics from wrapped lines and reserve space for badges and pictures. Place callouts, relationship labels, boundaries and summaries around topics. Include their bounds in fit, SVG and PNG. Improve contrast in both host themes and keep narrow popovers, inspectors and notes usable.
- Preserve multiline edits, IME composition, inspector drafts, active sheets and original layout classes. Synchronize selection with search results. Isolate undo by document, track layout and fold changes, and keep edits made during a save dirty. Scope shortcuts to the canvas and stop AI handoff after failed saves.
- Show referenced images within the preview budget and report missing or oversized resources. Remove a raster image after its final reference is removed. Keep shared images. Creation, add-child and replacement use the same dimensions and alignment.

### Tools and formats

- Share commands across the plugin and standalone CLI. Add paginated listings, explicit scan failures, matching search filters, offline translation dictionaries and a documented comparison scope for sheet metadata and image changes.
- Preserve supported fields in multi-sheet Markdown, OPML, FreeMind, JSON Canvas and hierarchy Excel round trips. Keep separate rows for duplicate titles, improve card heights, import tasks and links, pair QA actions and outcomes, and reject unsupported export formats.
- Generate the viewer files, standalone reference and ZIP with `node tools/build.mjs`. Test the extracted skill on all configured CI platforms. Add file safety, interoperability and optional Chromium editor checks.

## [2.2.1] - 2026-12-22

### Fixed
- Updates saved to a new file and translated maps now retain embedded images and attachments from the source archive. Visual diffs use the target map, including the working copy for Git comparisons. Existing output files cannot supply stale images.
- Saving stops before overwriting a file if a topic still references a missing image. Reattach or remove the missing image before retrying.
- Git comparisons now resolve the correct file when a map is opened through a directory alias, including macOS temporary directories and Windows short paths.

### Tests
- Added offline MCP and standalone CLI coverage for image copies, translations, and review maps, plus checks for legacy XML, shared images, and failed saves.

## [2.2.0] - 2026-12-22

### Added
- **Full-Duplex Multimodal Image Embedding (`image_path` / `attach_image` + Markdown Auto-Embed + Inline Canvas Image Cards)**:
  - Added pure-Node PNG/JPEG/GIF/WebP magic-byte verification & intrinsic header dimension parsing (`inspectRasterImageBuffer`), content-addressed SHA-256 deduplication into `resources/*`, automatic Markdown/HTML relative image embedding (with anti-traversal containment checks), and inline SVG image thumbnails + click-to-zoom lightbox in **Xmind Viewer**.
- **Structural Mind Map Diffing (`diff_mind_maps` — 11th MCP Tool & Git `HEAD` Comparison)**:
  - Added 3-pass tree alignment (`diffSheets`: exact ID → normalized hierarchical path → Dice bigram similarity + LIS sibling order analysis) detecting Added, Removed, Moved, Renamed, and Metadata-Changed topics/relationships across `.xmind` versions or against `git_ref` (e.g. `"HEAD"`), with optional generation of an annotated `[+新增]/[~修改]/[-已删]/[⇄迁移]` visual review `.xmind`.
- **Cross-File Multi-Criteria Search, Subtree Windowing & Batch Refactoring (`search_mind_map` — 12th MCP Tool)**:
  - Added `search_mind_map` for workspace-wide keyword/ReDoS-safe regex search and unfinished `P1–P4` / `task-*` TODO rollups, `subtree_id` / `subtree_path` branch zoom in `read_xmind_file`, transactional `search_and_replace` & `batch_update` in `update_mind_map`, and multi-sheet CRUD (`add_sheet`, `rename_sheet`, `delete_sheet`, `duplicate_sheet`).
- **PKM & Outliner Ecosystem Bridges (`.canvas`, `.opml`, `.mm`) & `tasks_md` Action Checklist**:
  - Added bidirectional conversion for **Obsidian JSON Canvas 1.0 (`.canvas`)** (mapping `boundaries` ↔ `group` containers and `relationships` ↔ DAG edges), **OPML 2.0 (`.opml`, including WorkFlowy/MindNode `_note` and Mubu `_mubu_text` decoding)**, and **FreeMind / Freeplane (`.mm`)**, plus `tasks_md` actionable Markdown checklist extraction.
- **Enterprise QA Bidirectional Closed-Loop (ZenTao, MeterSphere, TAPD, TestLink + Smart QA Excel/CSV Re-hydration)**:
  - Added `zentao_csv` (UTF-8 BOM, numeric `1–4` priority, `/模块/子模块`, numbered step alignment), `metersphere_xlsx`, `tapd_xlsx`, and `testlink_xml` to `export_xmind`, and upgraded `convert_to_xmind` to automatically reconstruct slash module trees, `priority-1..4` visual markers, and precondition/step/expected children when importing QA `.xlsx`/`.csv` sheets.
- **6 Canvas Layouts (`Map`, `Logic`, `Org`, `Fishbone`, `Timeline`, `Outline`), 5 Themes & First-Class Callouts (`标注气泡`)**:
  - Promoted `structureClass`, curated `theme` presets (`classic`, `business`, `dark`, `morandi`, `rainbow`), and `callouts` across `content.json`, Xmind 8 `content.xml`, and SVG canvas rendering.
- **Side Pane Power-UX (Subtree Focus Breadcrumbs, Bird's-Eye Minimap, Inspector Boundary/Summary/Callout CRUD & `?` Shortcuts Modal)** and **4th Specialized Domain Skill (`xmind-incident-rca`)** for 5-Whys Fishbone root-cause analysis & incident postmortem timelines.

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
