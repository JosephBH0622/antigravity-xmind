import assert from 'node:assert/strict';
import {
  start,
  finish,
  open,
  inspect,
  click,
  settle,
  page,
  save,
  onLayout,
  filename,
  book,
  fill,
  state,
  toast,
  params,
  key,
  screenshot,
  errors,
} from './common.mjs';
import { readFileSync, copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { readZipEntries } from '../../lib/xmind_codec.mjs';
const node = (id) => '#mindmap-stage [data-node-id="' + id + '"] > .topic-shape';
const inline = async (id) => {
  await page.locator(node(id)).dblclick();
  await page.waitForSelector('#inline-editor');
};
const done = async () => {
  await page.waitForFunction(() => !probe.state.saving);
  await settle();
};
const check = async (id, func) => {
  try {
    await func();
    console.log('✓', id);
  } catch (e) {
    console.log('✗', id, e.stack.slice(0, 600), await toast());
    errors.push(id);
    await screenshot('failure-' + id, true).catch(() => {});
    if (await page.locator('#confirm-dialog[open]').count()) await click('#btn-confirm-cancel');
    params.overrides = {};
  }
};
const panel = async (show) => {
  if ((await state()).showInspector !== show) await click('#btn-toggle-insp');
};
const waitNew = async (p) => {
  await page.waitForFunction((p) => probe.state.filePath === p, p);
  await done();
};
const clone = (a, b) => {
  copyFileSync(filename(a), filename(b));
};
const topic = (n, s = 0) => book(n).sheets[s].rootTopic;
const newMap = async (name, title) => {
  await click('#btn-open-modal');
  await click('#btn-switch-new');
  await fill('#new-map-title', title);
  await fill('#new-map-path', filename(name));
  await click('#btn-confirm-create');
};
await start();
await check('E01+02', async () => {
  clone('types', 'inline');
  await open('inline', 1);
  await panel(false);
  await inline('normal');
  assert.equal(await page.inputValue('#inline-editor'), '需求确认\n更新');
  await key('Enter');
  assert.equal((await state()).dirty, false);
  await inline('normal');
  await fill('#inline-editor', 'α计划\n\n2⃣️');
  // Ask Chromium to deliver an IME sequence. Enter inside that sequence
  // must be delivered to the composing input without closing the editor.
  const input = await page.context().newCDPSession(page);
  await page.locator('#inline-editor').selectText();
  await input.send('Input.imeSetComposition', { text: 'zhong', selectionStart: 5, selectionEnd: 5 });
  await key('Enter');
  assert.ok((await state()).inlineEditingId);
  await input.send('Input.insertText', { text: '中文' });
  assert.equal(await page.inputValue('#inline-editor'), '中文');
  await input.detach();
  await key('Shift+Enter');
  assert.equal(await page.inputValue('#inline-editor'), '中文\n');
  await fill('#inline-editor', '第一行\n\n第三行');
  await key('Control+s');
  await done();
  assert.equal((await state()).dirty, false);
  assert.equal(topic('inline', 1).children[2].title, '第一行\n\n第三行');
  await inline('normal');
  await fill('#inline-editor', '点击\n按钮');
  await click('#btn-save');
  await done();
  assert.equal(topic('inline', 1).children[2].title, '点击\n按钮');
  assert.equal((await state()).dirty, false);
  await inline('normal');
  await fill('#inline-editor', '放弃修改');
  await key('Escape');
  assert.equal((await state()).dirty, false);
});
await check('E03+D04+E10', async () => {
  clone('control', 'test A#7');
  await open('test A#7');
  await panel(true);
  await fill('#search-input', '分析');
  assert.equal((await state()).selectedId, 'a2');
  assert.equal(await page.inputValue('#insp-title'), '分析');
  await fill('#insp-title', '分析\n更新');
  await fill('#insp-notes', '第一行\n第二行\n\n四');
  await fill('#insp-labels', 'a，b');
  await fill('#insp-href', '/tmp/测试 文件.ts:33:4');
  await key('Control+s');
  await done();
  const nd = topic('test A#7').children[0].children[1];
  assert.equal(nd.title, '分析\n更新');
  assert.equal(nd.notes, '第一行\n第二行\n\n四');
  assert.deepEqual(nd.labels, ['a', 'b']);
  assert.equal(nd.href, 'vscode://file/tmp/%E6%B5%8B%E8%AF%95%20%E6%96%87%E4%BB%B6.ts:33:4');
  assert.equal(topic('test A#7').title, '产品路线');
  await click('#btn-attach-ctx');
  const a = await inspect(() => calls.at(-1)[1]);
  assert.ok(a.comment.includes('> 第一行\n> 第二行\n> \n> 四'));
  assert.ok(a.uri.endsWith('test%20A%237.xmind'));
  await fill('#insp-title', '未应用');
  await click('#btn-close-insp');
  assert.equal((await state()).dirty, true);
  await click('#btn-save');
  await done();
  assert.equal(topic('test A#7').children[0].children[1].title, '未应用');
  await panel(true);
  await fill('#insp-href', 'bad://bad');
  assert.equal(await save(), false);
  assert.equal((await state()).dirty, true);
});
await check('Blank titles cannot trigger a write or replacement confirmation', async () => {
  await open('control');
  const old = readFileSync(filename('pictures'));
  let saves = 0;
  params.overrides = { '/api/save': () => { saves++; return { status: 'error', message: 'Unexpected save' }; } };
  try {
    await newMap('pictures', '   ');
    assert.equal(saves, 0);
    assert.equal(await page.locator('#confirm-dialog').isVisible(), false);
    assert.equal(await page.locator('#new-map-title').getAttribute('aria-invalid'), 'true');
    assert.equal(await inspect(() => document.activeElement.id), 'new-map-title');
    assert.match(await page.locator('#file-error').innerText(), /中心主题|central topic/);
    await fill('#new-map-title', 'Plan');
    assert.ok(await page.locator('#file-error').isHidden());
    assert.deepEqual(readFileSync(filename('pictures')), old);
    await click('#btn-close-modal');
  } finally { params.overrides = {}; }
});
await check('D01+03+I01', async () => {
  clone('pictures', 'exists');
  clone('control', 'prior');
  await open('prior');
  await panel(false);
  await onLayout('right');
  await click('#btn-save');
  await done();
  const old = readFileSync(filename('exists'));
  const prior = readFileSync(filename('prior'));
  await newMap('exists', '新建');
  await click('#btn-confirm-cancel');
  await done();
  assert.ok(old.equals(readFileSync(filename('exists'))));
  assert.ok((await state()).filePath.endsWith('prior.xmind'));
  await click('#btn-confirm-create');
  await click('#btn-confirm-ok');
  await waitNew(filename('exists'));
  assert.ok((await state()).undoStack.length === 0);
  assert.equal(await page.locator('#btn-undo').isDisabled(), true);
  assert.ok(prior.equals(readFileSync(filename('prior'))));
  assert.equal(topic('exists').title, '新建');
  assert.equal(
    [...readZipEntries(readFileSync(filename('exists'))).keys()].filter((k) => k.startsWith('resources/')).length,
    0,
  );
});
await check('D05', async () => {
  clone('pictures', 'conflict');
  await open('conflict');
  await panel(true);
  await fill('#insp-title', 'Local edit');
  clone('control', 'conflict');
  const changed = readFileSync(filename('conflict'));
  assert.equal(await save(), false);
  assert.ok(changed.equals(readFileSync(filename('conflict'))));
  await click('#btn-save-draft-copy');
  await done();
  assert.ok((await state()).filePath.endsWith('conflict_copy.xmind'));
  assert.ok(changed.equals(readFileSync(filename('conflict'))));
  assert.equal(topic('conflict_copy').title, 'Local edit');
  const count = (n) =>
    [...readZipEntries(readFileSync(filename(n))).keys()].filter((k) => k.startsWith('resources/')).length;
  assert.equal(count('conflict_copy'), count('pictures'));
  assert.ok(count('pictures') > 0);
});
await check('E04+05+06', async () => {
  clone('layouts', 'structures');
  const before = book('structures').sheets.map((s) => s.rootTopic.structureClass);
  await open('structures');
  await panel(false);
  for (let i = 0; i < before.length; i++) await click('[data-sheet-idx="' + i + '"]');
  assert.equal((await state()).dirty, false);
  assert.equal(await save(), true);
  assert.deepEqual(
    book('structures').sheets.map((s) => s.rootTopic.structureClass),
    before,
  );
  assert.equal(before.length, 12);
  await open('control');
  await onLayout('right');
  assert.ok((await state()).dirty);
  await click('#btn-undo');
  assert.equal((await state()).dirty, false);
  await click('[data-toggle-id="a"]');
  assert.ok((await state()).dirty);
  await click('#btn-undo');
  assert.equal((await state()).dirty, false);
  await click('#btn-add-sheet');
  await click('#btn-undo');
  assert.equal((await state()).selectedId, 'hub');
  await click('#btn-add-child');
  await key('Escape');
  assert.equal((await state()).sheets[0].rootTopic.children.length, topic('control').children.length + 1);
  await open('structures', 1);
  assert.equal(await save(), true);
  assert.equal(book('structures').activeSheetIndex, 1);
});
await check('E07+V10', async () => {
  await open('types', 7);
  await panel(true);
  await click('#insp-relations summary');
  await page.waitForFunction(() => document.querySelector('#insp-rel-target').options.length === 121);
  for (let i of [1, 80, 81, 120]) {
    assert.equal(await page.locator('#insp-rel-target option').count(), 121);
    const id = 'item' + i;
    await fill('#insp-rel-filter', id);
    await page.selectOption('#insp-rel-target', id);
    await fill('#insp-rel-title', '关系 ' + i);
    await click('#btn-add-rel');
    assert.equal((await state()).sheets[7].relationships.at(-1).end2Id, id);
    await click('[data-del-rel]');
    assert.equal((await state()).sheets[7].relationships.length, 0);
  }
  await open('control');
  await click(node('a'));
  await click('#insp-callouts summary');
  for (let i = 0; i < 5; i++) {
    await fill('#insp-callout-title', '第' + i + '条标注');
    await click('#btn-add-callout');
  }
  await fill('#insp-notes', '第一行\n第二行');
  assert.ok(await inspect(() => document.getElementById('insp-notes').clientHeight >= 60));
});
await check('E08+09', async () => {
  clone('control', 'slow');
  await open('slow');
  await panel(true);
  await fill('#insp-title', '保存失败');
  params.overrides = { '/api/save': () => ({ status: 'error', message: 'mock denial' }) };
  await click('#btn-ai-expand');
  await done();
  assert.equal((await inspect(() => calls.filter((c) => c[0] === 'message'))).length, 0);
  let release;
  const waiting = new Promise((r) => (release = r));
  params.overrides = {
    '/api/save': async () => {
      await waiting;
    },
  };
  await fill('#insp-title', '版本一');
  await click('#btn-save');
  await fill('#insp-title', '版本二');
  release();
  await done();
  assert.equal(topic('slow').title, '版本一');
  assert.equal((await state()).dirty, true);
  assert.equal((await state()).sheets[0].rootTopic.title, '版本二');
  params.overrides = {};
  await click('#btn-ai-expand');
  await done();
  assert.equal(topic('slow').title, '版本二');
  assert.equal((await state()).dirty, false);
  const msg = await inspect(() => calls.filter((c) => c[0] === 'message'));
  assert.equal(msg.length, 1);
  assert.equal(JSON.parse(msg[0][1].split('\n').at(-1)).target_id, 'hub');
});
await check('E11', async () => {
  await open('control');
  await panel(false);
  const size = () => page.locator('g.topic-node').count(),
    n = await size();
  await page.focus('#btn-open-modal');
  await key('Tab');
  assert.equal(await size(), n);
  await page.focus('#btn-toggle-insp');
  await key('Enter');
  assert.equal(await size(), n);
  assert.equal((await state()).showInspector, true);
  await page.focus('#canvas-viewport');
  await key('Tab');
  assert.equal(await size(), n + 1);
  await key('Escape');
  await page.focus('#canvas-viewport');
  await key('Enter');
  assert.equal(await size(), n + 2);
  await key('Escape');
});
await check('D09', async () => {
  await open('control');
  await panel(false);
  const source = filename('control').replace('.xmind', '.xlsx');
  writeFileSync(source, 'original');
  for (let i of [0, 1, 2]) {
    await click('#btn-export-xlsx');
    await click('[data-xlsx-mode="hierarchy"]');
    await page.waitForSelector('#confirm-dialog');
    const path = (await page.innerText('#confirm-info')).split('\n').at(-1);
    assert.ok(!existsSync(path) && source !== path);
    await click(i === 0 ? '#btn-confirm-cancel' : '#btn-confirm-ok');
    await settle();
    if (i) assert.ok(readFileSync(path).subarray(0, 2).toString() === 'PK');
    else assert.ok(!existsSync(path));
  }
  assert.equal(readFileSync(source, 'utf8'), 'original');
});
await check('V08+V09', async () => {
  await open('types', 7);
  await panel(false);
  await onLayout('right');
  assert.equal(await page.locator('g.topic-node').count(), 121);
  const checkView = () =>
    inspect(() => {
      const v = document.querySelector('#canvas-viewport').getBoundingClientRect();
      return [...document.querySelectorAll('g.topic-node')].every((g) => {
        const b = g.querySelector('rect:not(.sel-halo)').getBoundingClientRect();
        return b.left >= v.left - 1 && b.right <= v.right + 1 && b.top >= v.top - 1 && b.bottom <= v.bottom + 1;
      });
    });
  assert.ok(await checkView());
  await open('control');
  for (const width of [1137, 806, 650, 520, 380]) {
    await page.setViewportSize({ width, height: 950 });
    await settle();
    await panel(false);
    for (const [button, menu] of [
      ['#btn-theme-menu', '#theme-popover'],
      ['#btn-export-xlsx', '#xlsx-popover'],
    ]) {
      await click(button);
      const rect = await page.locator(menu).boundingBox();
      assert.ok(
        rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= width + 1 && rect.y + rect.height <= 950,
        menu + ' at ' + width,
      );
      await key('Escape');
    }
    await panel(true);
    await click('#btn-zoom-fit');
    assert.ok(await checkView());
    const covered = await inspect(() => {
      const p = document.querySelector('#inspector').getBoundingClientRect();
      return [...document.querySelectorAll('.topic-node')].some((g) => {
        const b = g.getBoundingClientRect();
        return b.right > p.x + 2 && b.x < p.right - 2 && b.bottom > p.y + 2 && b.y < p.bottom - 2;
      });
    });
    assert.equal(covered, false);
  }
});
await finish();
