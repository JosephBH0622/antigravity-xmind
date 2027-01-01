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
node test/browser/recovery.mjs
node test/browser/matrix.mjs
node test/browser/portable.mjs
```

- `edits.mjs` drives the actual side pane HTML with the shared file service in a temporary directory. It exercises 11 groups including blank title rejection, IME composition via Chromium, drafts, saving while typing, conflicting writes, undo, sheet layouts, search, links, large relationship lists, keyboard focus, narrow panes and Excel confirmation.
- `navigation.mjs` checks that a rejected language change preserves the previous language and can be retried. It also exercises the responsive toolbars, keyboard menus, file picker, undo and redo, branch reading, search, lazy annotation controls, saving and copy isolation. It verifies that selection and search on a 1,001-topic sheet keep unaffected elements mounted. The checks use element identity so machine speed and CI load do not change the result.
- `matrix.mjs` inspects 25 sheets across 5 graphical layouts, 5 themes and 3 host color configurations (light, dark and dark with only foreground and background). It checks the live document and a freshly parsed SVG export in each of the 1,875 combinations. It measures text containment, ink alignment, horizontal padding, overlap, contrast, view bounds and string integrity, including sRGB colors and translucent branch backgrounds.
- `composition.mjs` checks IME commit and Enter ordering, editor reuse, literal pinyin prefixes, multi-line text and persistence. `recovery.mjs` interrupts a packaged CLI in a disposable directory and exercises the viewer's explicit recovery, continued editing and dismissal paths.
- `portable.mjs` checks 25 standalone SVGs, including the embedded Thai face and a substitute monospace face. CI uses `write dist/exports` on each platform and `read dist/incoming` on each recipient, with the original SVG bytes checked against the producer's manifest. The default command exercises both phases on one machine.
- `fixtures/` contains synthetic workbooks from the original reproduction cases. The two small pictures inside the image fixtures are historical reproductions used as input bytes. The tests write temporary copies only.
- The host interface and AI callbacks are local stubs. The tests do not access chat, the system clipboard, external websites or personal files. The standard suite also checks that the full-screen viewer matches the side pane outside the host bridge.

Set `XMIND_KEEP_TESTS=1` to retain test workspaces and `matrix.json`. On a failed interaction, the runner retains the directory printed at startup and attempts a screenshot. On systems with different fonts, compare the recorded box and text metrics before changing thresholds.
