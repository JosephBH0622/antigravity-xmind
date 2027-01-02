// Run macOS focus and draft handling in every CI job, even on a non-Mac
// runner. These are Chromium composition tests, not a system IME emulator.
import assert from 'node:assert/strict';
import { copyFileSync, readFileSync } from 'node:fs';
import { book, filename, finish, get, onLayout, open, page, params, screenshot, start, state } from './common.mjs';

if (process.platform !== 'darwin') {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgentData', { value: { platform: 'macOS' } });
    Object.defineProperty(navigator, 'platform', { value: 'MacIntel' });
  });
}

const cdp = await page.context().newCDPSession(page);
const mark = text => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
const commit = text => cdp.send('Input.insertText', { text });
const canvas = page.locator('#canvas-viewport');
const field = page.locator('#inline-editor');
const node = id => page.locator('g[data-node-id="' + id + '"] > .topic-shape');
const row = id => page.locator('.outline-row[data-node-id="' + id + '"] .outline-title');
const blank = { position: { x: 8, y: 8 } };
const sample = 'ime-startup';
const first = sheets => sheets[0].rootTopic.children[0].children[0];
const reset = async () => {
  copyFileSync(filename('control'), filename(sample));
  await open(sample);
};
const save = async () => {
  await page.locator('#btn-save').click();
  await page.waitForFunction(() => !probe.state.saving && !probe.state.dirty);
};
const focus = () => page.evaluate(() => document.activeElement.id);

try {
  await start('control');
  await reset();
  assert.ok(await field.evaluate(el => document.activeElement === el && el.hasAttribute('data-map-keys')));
  await page.evaluate(() => {
    window.textOwner = document.activeElement;
    window.focusLog = [];
    addEventListener('focus', e => focusLog.push(e.target.id), true);
  });
  await canvas.click(blank);
  const rect = await canvas.boundingBox();
  const panStart = (await state()).panX;
  await page.mouse.move(rect.x + 8, rect.y + 8);
  await page.mouse.down();
  await page.mouse.move(rect.x + 38, rect.y + 19);
  await page.mouse.up();
  assert.ok((await state()).panX > panStart, 'preserving focus must still allow panning');
  for (const id of [
    'btn-zoom-in', 'btn-zoom-out', 'zoom-readout', 'btn-zoom-fit',
    'btn-minimap', 'btn-minimap', 'btn-toggle-insp', 'btn-toggle-insp',
  ]) {
    await page.locator('#' + id).click();
  }
  assert.deepEqual(await page.evaluate(() => focusLog.splice(0)), [], 'no round trip through the viewport or view controls');
  await page.keyboard.press('F2');
  await mark('z');
  assert.equal(await field.inputValue(), 'z');
  await mark('zh');
  assert.equal(await field.inputValue(), 'zh');
  await commit('中');
  await page.keyboard.press('Escape');
  await onLayout('outline');
  await page.locator('#outline-pane').click(blank);
  assert.deepEqual(await page.evaluate(() => focusLog.splice(0)), []);
  await page.focus('#search-input');
  await row('a1').dblclick();
  assert.deepEqual(await page.evaluate(() => focusLog.splice(0)), ['search-input', 'inline-editor']);
  assert.ok(await page.evaluate(() => textOwner === document.activeElement && textOwner.id === 'insp-title'));
  await mark('n');
  await mark('ni');
  await commit('你');
  await save();
  assert.equal(first(book(sample).sheets).title, '你');
  console.log('✓ Panning, zoom, minimap, details and a first outline edit keep the native text client without intermediate focus');

  // Opening notes from search, the inspector, or the same badge must
  // never detour through the map or replace a still-valid notes editor.
  await reset();
  const badge = page.locator('[data-note-id="a1"]').first();
  await badge.click();
  const noteEditor = page.locator('#insp-notes');
  await noteEditor.evaluate(el => {
    window.noteOwner = el;
    el.setSelectionRange(1, 3);
    focusLog.length = 0;
  });
  await badge.click();
  assert.deepEqual(await page.evaluate(() => [
    noteOwner === document.activeElement, noteOwner.selectionStart, noteOwner.selectionEnd, focusLog.splice(0),
  ]), [true, 1, 3, []]);
  for (const from of ['search-input', 'insp-title']) {
    await page.focus('#' + from);
    await badge.click();
    assert.deepEqual(await page.evaluate(() => focusLog.splice(0)), [from, 'insp-notes']);
    assert.ok(await page.evaluate(() => noteOwner === document.activeElement));
  }
  await noteEditor.selectText();
  await mark('n');
  await mark('ni hao');
  await commit('你好');
  await save();
  assert.equal(first(book(sample).sheets).notes, '你好');
  console.log('✓ Reopening notes preserves the same selection and skips intermediate focus');

  const other = () => node('a2').click();
  const presses = {
    blank: () => canvas.click(blank),
    select: other,
    double: () => node('a2').dblclick(),
    zoom: () => page.locator('#btn-zoom-fit').click(),
    layout: () => page.locator('#btn-layout').click(),
    list: () => row('a2').click(),
    notes: other,
    inspector: other,
    save: () => page.locator('#btn-save').click(),
    minimap: () => page.locator('#minimap-box').click(),
  };
  for (const [mode, press] of Object.entries(presses)) {
    await reset();
    let target = field;
    if (mode === 'list') {
      await onLayout('outline');
      await row('a1').dblclick();
      target = page.locator('#insp-title');
    } else if (mode === 'notes') {
      await page.locator('[data-note-id="a1"]').click();
      target = page.locator('#insp-notes');
      await target.selectText();
    } else if (mode === 'inspector') {
      await node('a1').click();
      target = page.locator('#insp-title');
      if (!(await target.isVisible())) await page.locator('#btn-toggle-insp').click();
      await target.focus();
      await target.selectText();
    } else {
      if (mode === 'minimap' && !(await page.locator('#minimap-box').isVisible())) await page.locator('#btn-minimap').click();
      await node('a1').dblclick();
    }
    const before = readFileSync(filename(sample));
    const original = (await state()).sheets;
    await target.evaluate(e => {
      window.subject = e;
      window.imeEnd = [];
      e.addEventListener('compositionend', ev => imeEnd.push(ev.data), { once: true });
    });
    await mark('n');
    await mark('ni hao');
    await press();
    assert.ok(await page.evaluate(() => document.activeElement === subject && !imeEnd.length), mode);
    assert.equal(await target.inputValue(), 'ni hao', mode);
    assert.deepEqual((await state()).sheets, original, mode);
    assert.equal((await state()).selectedId, 'a1', mode);
    assert.ok(before.equals(readFileSync(filename(sample))), mode);
    await commit('你好');
    assert.deepEqual(await page.evaluate(() => imeEnd), ['你好'], mode);
    await save();
    const stored = first(book(sample).sheets);
    assert.equal(mode === 'notes' ? stored.notes : stored.title, '你好', mode);
  }
  console.log('✓ Ten pointer actions preserve marked Pinyin until the chosen text is saved once');

  // On macOS an empty compositionend can leave the selected text deleted.
  // Cancellation must restore both the text and the selection, even after
  // a focus-navigation key. Esc never turns a real topic into "Untitled".
  for (const mode of ['map', 'list', 'notes', 'part']) {
    await reset();
    let target = field;
    if (mode === 'list') {
      await onLayout('outline');
      await row('a1').dblclick();
      target = page.locator('#insp-title');
    } else if (mode === 'notes') {
      await page.locator('[data-note-id="a1"]').click();
      target = page.locator('#insp-notes');
      await target.selectText();
    } else {
      await node('a1').dblclick();
      if (mode === 'part') await target.evaluate(el => el.setSelectionRange(1, 3));
    }
    const current = () => target.evaluate(el => [el.value, el.selectionStart, el.selectionEnd, el === document.activeElement]);
    const original = await current();
    const dirty = (await state()).dirty;
    await mark('n');
    await mark('ni hao');
    const nativeTab = await target.evaluate(el => el.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Tab', code: 'Tab', keyCode: 229, isComposing: true, cancelable: true, bubbles: true,
    })));
    assert.equal(nativeTab, true, 'pass tone selection to the native IME');
    for (const key of ['Tab', 'Shift+Tab']) {
      await page.keyboard.press(key);
      assert.ok((await current())[3], mode + ' should retain the candidate on ' + key);
    }
    await mark('');
    assert.deepEqual(await current(), original, mode);
    assert.equal((await state()).dirty, dirty, mode);
    await save();
    const stored = first(book(sample).sheets);
    assert.equal(stored.title, '用户访谈');
    assert.equal(stored.notes, '原始记录');
  }
  console.log('✓ Cancelled compositions restore whole and partial selections without removing prior text');

  // Gate real API promises, never the keyboard. The response must land
  // between the editing gesture and the first IME update.
  let pending = false;
  await page.exposeFunction('responsePending', () => pending);
  for (const surface of ['map', 'list', 'notes', 'search']) {
    for (const reply of ['language', 'reload', 'error']) {
      await reset();
      await canvas.focus();
      if (surface === 'list') await onLayout('outline');
      else await node('a1').click();
      const original = await state();
      const remote = get(sample);
      const poll = {
        unchanged: reply === 'language',
        ui_lang: reply === 'language' ? (original.lang === 'zh' ? 'en' : 'zh') : original.lang,
        revision: original.revision + 1,
        last_opened: original.filePath,
      };
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      const held = async () => {
        pending = true;
        await gate;
        if (reply === 'error') throw new Error('Synthetic failed reload');
        return reply === 'language' ? poll : remote;
      };
      params.overrides = { '/api/poll': reply === 'language' ? held : () => poll, '/api/state': held };
      try {
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await page.waitForFunction(() => responsePending());
        if (surface === 'notes') {
          await page.locator('[data-note-id="a1"]').click();
          await page.locator('#insp-notes').selectText();
        } else if (surface === 'search') await page.focus('#search-input');
        else await page.keyboard.press('F2');
        await page.evaluate(() => { window.editingField = document.activeElement; });
      } finally {
        params.overrides = {};
        pending = false;
        release();
      }
      await page.waitForFunction(() => !probe.state.pollActive);
      assert.ok(await page.evaluate(() =>
        editingField.isConnected && editingField.offsetWidth && editingField === document.activeElement
      ), surface + ' lost its first input to ' + reply);
      await mark('n');
      assert.equal(await page.evaluate(() => editingField.value), 'n');
      await mark('ni hao');
      await commit('你好');
      assert.equal(await page.evaluate(() => editingField.value), '你好');
      if (surface === 'search') await page.keyboard.press('Escape');
      else {
        await save();
        const saved = book(sample).sheets;
        if (surface === 'list') assert.equal(saved[0].rootTopic.title, '你好');
        else assert.equal(first(saved)[surface === 'notes' ? 'notes' : 'title'], '你好');
      }
    }
  }
  console.log('✓ A late language, file or failed refresh preserves the field and the first composition');

  // Reproduce a native keydown/keyup without a text event, followed by
  // a separate composition. A host that supplies the full prefix late is
  // healthy, as is a user mixing actual Latin input and marked text.
  const raw = (type, key, windowsVirtualKeyCode) =>
    cdp.send('Input.dispatchKeyEvent', { type, key, code: 'Key' + key.toUpperCase(), windowsVirtualKeyCode });
  const notice = () => page.locator('#toast').textContent();
  for (const mode of ['gap', 'delayed', 'coalesced', 'literal', 'cancelled', 'unrelated']) {
    await reset();
    await node('a1').click();
    await page.keyboard.press('F2');
    await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
    if (mode === 'literal') {
      await page.keyboard.type('z');
      await page.keyboard.press('ControlOrMeta+a');
    } else {
      if (mode === 'cancelled')
        await field.evaluate(e => e.addEventListener('keydown', event => event.preventDefault(), { once: true }));
      await raw('rawKeyDown', 'z', 90);
      if (mode === 'delayed') await mark('z');
      await raw('keyUp', 'z', 90);
      if (mode === 'unrelated') {
        await page.keyboard.press('Escape');
        await page.keyboard.press('F2');
      }
    }
    await raw('rawKeyDown', 'h', 229);
    const input = mode === 'coalesced' || mode === 'delayed' ? 'zh' : 'h';
    await mark(input);
    await raw('keyUp', 'h', 72);
    assert.equal(await field.inputValue(), input, 'an observation cannot change the pre-edit');
    if (mode === 'gap') assert.match(await notice(), /首个字母|first letter/);
    else assert.equal(await notice(), '', mode);
    assert.equal(first((await state()).sheets).title, '用户访谈');
    await mark('');
    await mark('z');
    await mark('zhong wen');
    await commit('中文');
    await save();
    assert.equal(first(book(sample).sheets).title, '中文', mode);
  }
  console.log('✓ Only a released, unhandled first letter missing from the next pre-edit raises a notice');

  await reset();
  await node('a1').dblclick();
  await page.keyboard.type('nihao ');
  await mark('zhong wen');
  await commit('中文');
  await save();
  assert.equal(first(book(sample).sheets).title, 'nihao 中文');
  await node('a1').dblclick();
  await page.keyboard.type('zhongwen ');
  await save();
  assert.equal(first(book(sample).sheets).title, 'zhongwen ');
  await page.focus('#btn-zoom-fit');
  await page.keyboard.press('Enter');
  assert.equal(await focus(), 'btn-zoom-fit');
  console.log('✓ Literal Pinyin, English prefixes, and keyboard access to zoom stay intact');
} catch (error) {
  await screenshot('failure-ime-startup', true).catch(() => {});
  throw error;
} finally {
  await finish();
}
