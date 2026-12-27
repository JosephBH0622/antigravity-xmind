// Interaction regressions for the viewer. Assert actual UI state, retained DOM
// identity and file contents rather than machine-specific timing thresholds.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  start, finish, page, params, inspect, click, key, open, fill, get, settle,
  onLayout, state, screenshot, filename, save, book,
} from './common.mjs';

const id = selector => page.locator(selector);
const visible = async selector => assert.ok(await id(selector).isVisible(), selector);
const focused = () => inspect(() => document.activeElement.id);
const view = () => page.focus('#canvas-viewport');
const rect = key => 'g[data-node-id="' + key + '"] > .topic-shape';
const size = async (width, height = 800) => {
  await page.setViewportSize({ width, height });
  await settle();
};
const run = async (name, test) => {
  try {
    await test();
    console.log('✓', name);
  } catch (e) {
    await screenshot('failure-navigation', true).catch(() => {});
    throw e;
  }
};
await start('control');
await run('A failed preference write keeps the language and permits a retry', async () => {
  const toggle = async () => {
    await click('#btn-more');
    await click('#btn-lang-toggle');
  };
  const original = (await state()).lang;
  const rootLang = () => inspect(() => document.documentElement.lang);
  const before = await rootLang();
  params.overrides = { '/api/lang': () => ({ status: 'error', message: 'mock write denial' }) };
  try {
    await toggle();
    await page.waitForFunction(() => /未能保存界面语言|Could not save the language/.test(document.getElementById('toast').textContent));
    assert.equal((await state()).lang, original);
    assert.equal(await rootLang(), before);
  } finally {
    params.overrides = {};
  }
  await toggle();
  await page.waitForFunction(lang => window.probe.state.lang !== lang, original);
  assert.notEqual(await rootLang(), before);
  await toggle();
  await page.waitForFunction(lang => window.probe.state.lang === lang, original);
  assert.equal(await rootLang(), before);
});

await run('View, theme and export menus support keyboard navigation and dismissal', async () => {
  await page.focus('#btn-layout');
  await key('ArrowDown');
  await visible('#layout-menu');
  assert.equal(await inspect(() => document.activeElement.dataset.layout), 'balanced');
  await key('End');
  assert.equal(await inspect(() => document.activeElement.dataset.layout), 'outline');
  await key('Home');
  await key('ArrowDown');
  await key('Enter');
  assert.equal((await state()).layout, 'right');
  await click('#btn-theme-menu');
  await key('Escape');
  assert.equal(await focused(), 'btn-theme-menu');
  await click('#btn-export-xlsx');
  await visible('#btn-export-svg');
  await visible('#btn-export-png');
  assert.equal(await id('[data-xlsx-mode]').count(), 4);
  await click('#btn-theme-menu');
  assert.equal(await id('.command-menu.open').count(), 1);
  await page.mouse.click(50, 160);
  assert.equal(await id('.command-menu.open').count(), 0);
  await onLayout('outline');
  await click('#btn-export-xlsx');
  assert.equal(await id('#btn-export-svg, #btn-export-png').count(), 0);
  await key('Escape');
  await click('.outline-row[data-node-id="a2"]');
  assert.equal(await id('.outline-row.selected').getAttribute('data-node-id'), 'a2');
  await page.focus('#outline-pane');
  await key('f');
  await key('F2');
  await visible('#insp-title');
  assert.equal((await state()).clean, false);
  await click('#btn-close-insp');
});

await run('Undo, redo, history branching and document isolation', async () => {
  await open('control');
  await click('#btn-theme-menu');
  await click('[data-theme-id="business"]');
  assert.equal((await state()).sheets[0].theme, 'business');
  await click('#btn-undo');
  assert.equal((await state()).dirty, false);
  await click('#btn-redo');
  assert.equal((await state()).dirty, true);
  await view();
  await key('Control+z');
  await key('Control+Shift+z');
  assert.equal((await state()).sheets[0].theme, 'business');
  await key('Control+z');
  await click('#btn-add-sheet');
  assert.ok(await id('#btn-redo').isDisabled());
  await click('#btn-undo');
  assert.equal((await state()).sheets.length, 2);
  await key('Control+y');
  assert.equal((await state()).sheets.length, 3);
  await click('#btn-undo');
  await open('pictures');
  assert.ok(await id('#btn-redo').isDisabled());
  assert.ok(await id('#btn-undo').isDisabled());
});

await run('Stable canvas on selection and search with a thousand visible topics', async () => {
  const demo = get('control');
  const root = demo.sheets[0].rootTopic;
  root.children = Array.from({ length: 10 }, (_, i) => ({
    id: 'b' + i, title: 'Section ' + i,
    children: Array.from({ length: 99 }, (_, k) => ({
      id: 'p' + i + '-' + k, title: 'Topic ' + i + '-' + k, children: [],
    })),
  }));
  await page.evaluate(p => probe.applyPayload(p), demo);
  await settle();
  assert.equal(await id('g.topic-node').count(), 1001);
  assert.ok(await id('#minimap-box').isHidden());
  await inspect(() => {
    window.retained = ['#search-input', '#btn-save', 'g.topic-node', '[data-node-id="p9-97"]']
      .map(selector => document.querySelector(selector));
  });
  await view();
  await key('ArrowRight');
  await key('ArrowRight');
  assert.equal((await state()).selectedId, 'p0-0');
  await key('Control+f');
  assert.equal(await focused(), 'search-input');
  await fill('#search-input', 'Topic 9-9');
  assert.equal(await id('g.matched').count(), 10);
  assert.equal((await state()).selectedId, 'p9-9');
  await key('Enter');
  assert.equal((await state()).selectedId, 'p9-90');
  await key('Shift+Enter');
  assert.equal((await state()).selectedId, 'p9-9');
  assert.equal(await id('.topic-node.selected').count(), 1);
  assert.equal(await id('.sel-halo').count(), 1);
  assert.ok(await inspect(() => retained.every(e => e?.isConnected)));
  assert.ok(await inspect(() => !/sel-halo|class="[^"]*matched/.test(probe.buildStandaloneSvgString().svgDoc)));
  await key('Escape');
  assert.ok((await state()).fitted);
  assert.equal((await state()).selectedId, 'p0-0');
  assert.equal(await id('g.matched').count(), 0);
  await key('Escape');
  await key('m');
  await visible('#minimap-box');
  await key('m');
  assert.ok(await id('#minimap-box').isHidden());
  // Changing one heading should leave unrelated topic elements attached.
  await page.evaluate(() => {
    const { state, renderMainBody } = probe;
    state.sheets[0].rootTopic.children[1].children[2].title = 'Changed';
    renderMainBody(false);
  });
  assert.ok(await inspect(() => retained.every(e => e?.isConnected)));
  assert.equal(await id('[data-node-id="p1-2"] tspan').textContent(), 'Changed');
});

await run('Folded search hits, composition, and cancel without changing the workbook', async () => {
  await open('control');
  await click('[data-toggle-id="a"]');
  assert.equal(await id(rect('a2')).count(), 0);
  await key('Control+f');
  await inspect(() => {
    const el = document.getElementById('search-input');
    el.value = 'fenxi';
    el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
  });
  assert.equal((await state()).searchQuery, '');
  await fill('#search-input', '分析');
  assert.equal((await state()).selectedId, 'a2');
  await visible(rect('a2'));
  await click('#btn-clear-search');
  assert.equal(await id(rect('a2')).count(), 0);
  assert.equal((await state()).selectedId, 'hub');
  await key('Escape');
  await key('Control+z');
  assert.equal((await state()).dirty, false);
});

await run('File picker, keyboard filtering, optional file bar, clean canvas and help', async () => {
  await open('control');
  await view();
  await key('Control+o');
  await visible('#file-modal[open]');
  assert.equal(await focused(), 'open-path-input');
  await fill('#open-path-input', 'piCTUres');
  assert.equal(await id('[data-open-file]:visible').count(), 1);
  await key('ArrowDown');
  assert.equal(await inspect(() => document.activeElement.dataset.openFile), filename('pictures'));
  await key('Enter');
  await page.waitForFunction(path => probe.state.filePath === path, filename('pictures'));
  await click('#btn-more');
  await click('#btn-filestrip');
  await visible('#filestrip');
  await click('#btn-more');
  await click('#btn-clean');
  assert.ok(await id('#topbar').isHidden());
  await visible('#btn-exit-clean');
  await key('Escape');
  await visible('#topbar');
  await click('#btn-more');
  await click('#btn-filestrip');
  assert.ok(await id('#filestrip').isHidden());
  await key('?');
  await visible('#shortcuts-modal[open]');
  await key('Escape');
  await click('#btn-more');
  await click('#btn-grid');
  assert.equal(await id('#canvas-viewport.plain').count(), 1);
  await click('#btn-more');
  await click('#btn-grid');
});

await run('Branch reader, narrow search and sheet switching do not rewrite map structure', async () => {
  await size(380);
  await open('control');
  const before = (await state()).sheets;
  await visible('#btn-read');
  const scale = (await state()).scale;
  await click('#btn-read');
  assert.equal((await state()).focusTopicId, 'a');
  assert.ok((await state()).scale > scale);
  await key('PageDown');
  assert.equal((await state()).focusTopicId, 'b');
  await click('#read-prev');
  assert.equal((await state()).focusTopicId, 'a');
  await key('Escape');
  assert.deepEqual((await state()).sheets, before);
  assert.equal((await state()).dirty, false);
  await click('#btn-find');
  await fill('#search-input', '分析');
  assert.equal((await state()).selectedId, 'a2');
  await key('Escape');
  await key('Escape');
  assert.ok(await id('#search-box').isHidden());
  await click('#btn-sheets');
  await click('[data-switch-sheet="1"]');
  assert.equal((await state()).activeSheet, 1);
  assert.equal((await state()).dirty, false);
  await click('#btn-sheets');
  await click('#btn-new-sheet');
  assert.equal((await state()).sheets.length, 3);
});

await run('Lazy annotations, retained form drafts, saving and incremental edits', async () => {
  await size(1250, 900);
  await open('types', 7);
  await click('#btn-toggle-insp');
  assert.equal(await id('#insp-rel-target option').count(), 0);
  await click('#insp-relations summary');
  await page.waitForFunction(() => document.querySelector('#insp-rel-target').options.length === 121);
  await fill('#insp-rel-title', '关联草稿');
  await click('#insp-callouts summary');
  await fill('#insp-callout-title', '标注草稿');
  await click('[data-marker-id="priority-2"]');
  assert.equal(await id('#insp-rel-title').inputValue(), '关联草稿');
  assert.equal(await id('#insp-callout-title').inputValue(), '标注草稿');
  await click('#btn-add-callout');
  assert.equal(await id('#insp-callout-title').inputValue(), '');
  await click('#insp-groups summary');
  await page.selectOption('#insp-range-end', '2');
  await fill('#insp-bs-title', '前三项');
  await click('#btn-add-boundary');
  assert.ok(await save());
  const data = book('types').sheets[7].rootTopic;
  assert.equal(data.boundaries.at(-1).range, '(0,2)');
  assert.equal(data.callouts.at(-1).title, '标注草稿');
  await click('#btn-close-insp');
  await click('#btn-more');
  await click('#btn-save-copy');
  await page.waitForFunction(() => probe.state.filePath.endsWith('_copy.xmind'));
  assert.ok(readFileSync(filename('types_copy')).length);
  assert.ok(await id('#btn-undo').isDisabled());
});

await run('Drag highlights, invalid drops, cancellation and moves keep branch identity', async () => {
  await size(1100);
  await open('control');
  const center = async k => {
    const r = await id(rect(k)).boundingBox();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  const gesture = async (from, to) => {
    await page.mouse.move(...await center(from));
    await page.mouse.down();
    await page.mouse.move(...await center(to), { steps: 6 });
    await settle();
  };
  await inspect(() => { window.firstTopic = document.querySelector('g.topic-node'); });
  await gesture('a', 'a1');
  assert.equal(await id('.drop-target').count(), 0);
  await page.mouse.up();
  await gesture('a2', 'b');
  assert.equal(await id('.drop-target').getAttribute('data-node-id'), 'b');
  assert.ok(await inspect(() => firstTopic.isConnected));
  await key('Escape');
  await page.mouse.up();
  assert.equal(await id('.drop-target').count(), 0);
  assert.equal((await state()).dirty, false);
  await gesture('a2', 'b');
  await page.mouse.up();
  const moved = await state();
  assert.equal(moved.sheets[0].rootTopic.children[1].children.at(-1).id, 'a2');
  await click('#btn-undo');
  assert.equal((await state()).dirty, false);
});

await run('Pan, cursor-anchored zoom and a legible minimap on a tall sheet', async () => {
  await open('types', 7);
  const report = await inspect(async () => {
    const view = document.getElementById('canvas-viewport');
    const area = view.getBoundingClientRect();
    const { state } = probe;
    const position = () => [state.panX, state.panY, state.scale];
    const pivot = [120, 90], start = position();
    const step = () => new Promise(done => requestAnimationFrame(done));
    const wheel = opts => view.dispatchEvent(new WheelEvent('wheel', {
      bubbles: true, cancelable: true, clientX: area.x + pivot[0], clientY: area.y + pivot[1], ...opts,
    }));
    for (let j = 0; j < 10; j++) wheel({ deltaX: 1.5, deltaY: -4 });
    await step();
    const panned = position();
    wheel({ deltaY: -70, ctrlKey: true });
    await step();
    const zoomed = position();
    return { start, panned, zoomed, pivot };
  });
  const { start, panned, zoomed, pivot } = report;
  assert.equal(panned[0], start[0] - 15);
  assert.equal(panned[1], start[1] + 40);
  assert.ok(zoomed[2] > panned[2]);
  for (const i of [0, 1]) {
    assert.ok(Math.abs((pivot[i] - panned[i]) / panned[2] - (pivot[i] - zoomed[i]) / zoomed[2]) < 0.001);
  }
  if (await id('#minimap-box').isHidden()) await click('#btn-minimap');
  const locations = await inspect(() => {
    const rects = [...document.querySelectorAll('#minimap-svg rect:not(#minimap-vp-rect)')];
    const x = rects.map(r => r.getBBox().x);
    const r = rects[Math.floor(rects.length / 3)].getBoundingClientRect();
    return { span: Math.max(...x) - Math.min(...x), x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  assert.ok(locations.span > 42);
  await page.mouse.click(locations.x, locations.y);
  await settle();
  // The viewport can be wider than the whole sheet. Its clipped frame
  // and the true world-space center are then deliberately different.
  const box = await id('#minimap-center').boundingBox();
  assert.ok(Math.abs(box.x + box.width / 2 - locations.x) <= 2);
  assert.ok(Math.abs(box.y + box.height / 2 - locations.y) <= 2);
  const dist = await inspect(() => {
    const nodes = document.querySelectorAll('#mindmap-stage .topic-shape');
    const el = nodes[Math.floor(nodes.length / 3)].getBoundingClientRect();
    const vp = document.querySelector('#canvas-viewport').getBoundingClientRect();
    return Math.hypot(vp.x + vp.width / 2 - el.x - el.width / 2, vp.y + vp.height / 2 - el.y - el.height / 2);
  });
  assert.ok(dist < 16, 'The requested topic should appear near the canvas center.');
  await click('#btn-minimap');
});

await run('No horizontal toolbar overflow or hidden buttons with long names and narrow hosts', async () => {
  for (const lang of ['zh', 'en']) {
    const demo = get('layouts');
    demo.ui_lang = lang;
    demo.filename = 'Product planning and quality assurance · 年度发布管理计划 2026.xmind';
    demo.sheets.forEach((s, i) => { s.title = 'Evaluation and testing · 总结与计划 ' + i; });
    await page.evaluate(p => probe.applyPayload(p), demo);
    for (const width of [280, 320, 360, 376, 380, 476, 520, 600, 601, 700, 701, 760, 791, 907, 1080, 1137, 1281, 1440]) {
      await size(width, 480);
      const blocked = await inspect(() => {
        const bad = [];
        for (const el of document.querySelectorAll('#topbar,#bottombar')) {
          if (el.scrollWidth > el.clientWidth + 1) bad.push(el.id);
          for (const b of el.querySelectorAll('button,input')) {
            if (!b.offsetWidth || b.matches('.sheet-tab')) continue;
            const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            if (!b.contains(hit)) bad.push(b.id);
          }
        }
        return bad;
      });
      assert.deepEqual(blocked, [], lang + ' ' + width + ' ' + blocked);
    }
  }
});
await finish();
