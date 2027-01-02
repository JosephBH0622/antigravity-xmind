# Xmind viewer checks

These optional development tests need Chromium, Playwright and fonts for the writing systems under test. The plugin, standalone CLI, package builder and standard regression suite require no npm packages.

With Node.js 22, run from the repository root on Linux.

```sh
node tools/build.mjs --check
npm ci --prefix test/browser --ignore-scripts
node test/browser/node_modules/playwright/cli.js install chromium --only-shell
node test/browser/edits.mjs
node test/browser/navigation.mjs
node test/browser/composition.mjs
node test/browser/ime-focus.mjs
node test/browser/ime-startup.mjs
node test/browser/recovery.mjs
node test/browser/matrix.mjs
node test/browser/portable.mjs
```

- `edits.mjs` drives the actual side pane HTML with the shared file service in a temporary directory. It exercises 11 groups including blank title rejection, IME composition via Chromium, drafts, saving while typing, conflicting writes, undo, sheet layouts, search, links, large relationship lists, keyboard focus, narrow panes and Excel confirmation.
- `navigation.mjs` checks that a rejected language change preserves the previous language and can be retried. It also exercises the responsive toolbars, keyboard menus, file picker, undo and redo, branch reading, search, lazy annotation controls, saving and copy isolation. It verifies that selection and search on a 1,001-topic sheet keep unaffected elements mounted. The checks use element identity so machine speed and CI load do not change the result.
- `matrix.mjs` inspects 25 sheets across 5 graphical layouts, 5 themes and 3 host color configurations (light, dark and dark with only foreground and background). It checks the live document and a freshly parsed SVG export in each of the 1,875 combinations. It measures text containment, ink alignment, horizontal padding, overlap, contrast, view bounds and string integrity, including sRGB colors and translucent branch backgrounds.
- `composition.mjs` checks IME commit and Enter ordering, editor reuse, literal pinyin prefixes, multi-line text and persistence. `recovery.mjs` interrupts a packaged CLI in a disposable directory and exercises the viewer's explicit recovery, continued editing and dismissal paths.
- `ime-focus.mjs` compares every marked prefix with the input and checks the committed title on disk. It covers repeated entry after save or cancel, keyboard navigation, toolbar and clipboard safety, note badges, the outline title and focus in the generated inline and full-screen MCP viewer. It rejects saves during inspector composition, reselects the current outline title with F2, and checks that a second insertion cannot discard a pending name. Chromium supplies the pre-edit in this suite.
- `ime-startup.mjs` exercises the macOS viewer branch on every runner. It holds API replies until the title, notes or search field has focus, then releases them before the first composition event. It checks pointer actions during pre-edit, cancellation of full and partial selections, Tab handling, and a released key that produces no text. It also checks that a later complete pre-edit, a cancelled key and literal English do not raise the warning. Outside macOS, only this test page reports the macOS platform.
- `portable.mjs` checks 25 standalone SVGs, including the embedded Thai face and a substitute monospace face. CI uses `write dist/exports` on each platform and `read dist/incoming` on each recipient, with the original SVG bytes checked against the producer's manifest. The default command exercises both phases on one machine.
- `fixtures/` contains synthetic workbooks from the original reproduction cases. The two small pictures inside the image fixtures are historical reproductions used as input bytes. The tests write temporary copies only.
- The host interface and AI callbacks are local stubs. The tests do not access chat, the system clipboard, external websites or personal files. The standard suite also checks that the full-screen viewer matches the side pane outside the host bridge.

Set `XMIND_KEEP_TESTS=1` to retain test workspaces and `matrix.json`. On a failed interaction, the runner retains the directory printed at startup and attempts a screenshot. On systems with different fonts, compare the recorded box and text metrics before changing thresholds.

## Checking macOS system Pinyin

On a disposable map in Antigravity, use the system Pinyin keyboard for both the shortcut and the text. Double-click a topic or press F2 and immediately type `zhongwen`. Verify the marked text grows from `z` to `zh` and continues without losing its prefix. Confirm 中文 and save. Repeat with `nihao` and 你好 after cancel, switching windows, opening a new document and returning from the toolbar.

Switch to the outline with the pointer and type immediately after the first double-click. Repeat on the same row without pausing after save, then alternate between different rows. On current Chromium for macOS the navigation field moves into the inspector with its focus and selection intact. Embedders without a state-preserving DOM move use a standard title field. The same title field should stay mounted. Try saving while `fang` is marked. The file should stay unchanged until you finish `fangfa`, choose 方法 and save again. Reopen the file to check the committed title. Keep system keyboard runs separate from tests that inject F2 through the renderer debugging protocol.

### Checking first input on a cold desktop

Use fresh application profiles, disposable files and the built-in Simplified Pinyin input source. Include the first word before any test typing. Reopen the document, press F2 or Tab, type immediately and confirm with Space. Repeat after saving, after leaving the field and after switching between the outline and the canvas. While a candidate is marked, click the canvas, another topic, zoom, the minimap and Save. The candidate must remain in its original field. Select a whole title and then part of the notes, start Pinyin, cancel with Esc and save. Check the original selection and the saved text each time.

Count the first attempt separately from corrections. Inspect each marked prefix, the selection key, the committed value and the saved file. For Apple Pinyin, try Tab on `zhong wen` to get `zhōng wen`, and three Tabs on `ni hao` to get `nǐ hao`. A regular key code alone does not show that a letter was lost. The matching composition update can arrive later. If a host sends a complete English string with ordinary input events and no composition, the viewer cannot distinguish that from deliberate typing.

For host diagnosis, compare the same actions in an ordinary textarea and in the viewer. Record whether F2 came from the system keyboard or the debugging protocol. These paths reach different layers of the native application. A browser-only replay cannot establish that the system input method is ready. Any change to Electron startup flags belongs to the application maintainer, before the ready event. The plugin leaves host flags and system input sources untouched.
