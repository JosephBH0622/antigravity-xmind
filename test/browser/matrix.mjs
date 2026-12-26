import assert from 'node:assert/strict';
import { checkGeometry } from './geometry.mjs';
import { start, finish, log, settle, page, book, get } from './common.mjs';
const matrix = [],
  samples = ['types', 'fonts', 'pictures', 'corners', 'control', 'round'];
await start();
await page.evaluate(`window.checkGeometry=${checkGeometry.toString()}`);
await page.evaluate(() => document.fonts.ready);
const nLayouts = ['balanced', 'right', 'org-down', 'fishbone', 'timeline'],
  themes = ['classic', 'business', 'morandi', 'rainbow', 'dark'];
let total = 0,
  issues = 0;
for (const name of samples) {
  let sheets = book(name).sheets;
  for (const [i] of sheets.entries()) {
    const payload = get(name, i);
    await page.evaluate((p) => probe.applyPayload(p), payload);
    await settle();
    const cases = await page.evaluate(
      async ({ i, layouts, themes }) => {
        const rows = [];
        // The full-screen MCP host can omit the side pane's card and
        // secondary colors. Light type must never fall back to white paper.
        for (const host of ['dark', 'light', 'minimal-dark']) {
          const target = document.documentElement;
          target.style.cssText = {
            dark: '--background:#181818;--secondary:#2d2d2d;--card:#232323;--foreground:#fff;--muted-foreground:#bbb;--placeholder:#888;--sidebar:#202020',
            light: '',
            'minimal-dark': '--background:#0c0d11;--foreground:#f8f8fa',
          }[host];
          await Promise.resolve();
          for (const layout of layouts)
            for (const theme of themes) {
              probe.state.sheets[i].theme = theme;
              probe.state.layout = layout;
              probe.renderMainBody(false);
              probe.fitToViewport();
              const r = window.checkGeometry();
              rows.push({ host, dark: host !== 'light', layout, theme, ...r });
            }
        }
        return rows;
      },
      { i, layouts: nLayouts, themes },
    );
    for (const test of cases) {
      const entry = { name, i, ...test };
      assert.ok(test.live.headings > 0);
      assert.equal(test.live.headings, test.output.headings);
      assert.equal(test.live.labels, test.output.labels);
      assert.equal(test.live.lines, test.output.lines);
      matrix.push(entry);
      total += test.live.headings + test.live.labels;
      if (test.live.problems.length || test.output.problems.length) {
        if (issues++ < 6)
          console.log(
            name,
            i,
            test.layout,
            test.theme,
            test.host,
            JSON.stringify(test.live.problems[0]),
            JSON.stringify(test.output.problems[0]),
          );
      }
    }
    if (process.env.XMIND_KEEP_TESTS) log('matrix', matrix);
    console.log(name, i, total, 'texts', issues, 'failed cases');
  }
}
console.log('Total', matrix.length, total, 'tests with failures', issues);
await finish();
assert.equal(matrix.length, 1875);
assert.equal(issues, 0);
