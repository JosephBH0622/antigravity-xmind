# Xmind viewer checks

These optional development tests need Chromium, Playwright and fonts for the writing systems under test. The plugin, standalone CLI, package builder and standard regression suite require no npm packages.

With Node.js 22, run from the repository root on Linux.

```sh
node tools/build.mjs --check
npm install --prefix test/browser --no-package-lock --no-save playwright
node test/browser/node_modules/playwright/cli.js install chromium
node test/browser/edits.mjs
node test/browser/matrix.mjs
```

- `edits.mjs` drives the actual side pane HTML with the shared file service in a temporary directory. It exercises 10 groups including IME composition via Chromium, drafts, saving while typing, conflicting writes, undo, sheet layouts, search, links, large relationship lists, keyboard focus, narrow panes and Excel confirmation.
- `matrix.mjs` inspects 25 sheets across 5 graphical layouts, 5 themes and 2 host color schemes. It checks the rendered document and a freshly parsed SVG export in each of the 1,250 combinations. It measures text containment, ink alignment, horizontal padding, overlap, contrast, view bounds and string integrity.
- `fixtures/` contains synthetic workbooks from the original reproduction cases. The two small pictures inside the image fixtures are historical reproductions used as input bytes. The tests write temporary copies only.
- The host interface and AI callbacks are local stubs. The tests do not access chat, the system clipboard, external websites or personal files. The standard suite also checks that the full-screen viewer matches the side pane outside the host bridge.

Set `XMIND_KEEP_TESTS=1` to retain test workspaces and `matrix.json`. On a failed interaction, the runner retains the directory printed at startup and attempts a screenshot. On systems with different fonts, compare the recorded box and text metrics before changing thresholds.
