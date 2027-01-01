// Exercise the page through Chromium's IME dispatcher. Also cover hosts that
// finish composition before sending Enter and reuse the textarea immediately.
import assert from 'node:assert/strict';
import { start, finish, open, page, key, settle, log, state, book, filename, screenshot } from './common.mjs';
import { copyFileSync } from 'node:fs';

await start();
copyFileSync(filename('types'), filename('ime'));
const input = page.locator('#inline-editor');
const edit = async () => {
  await page.locator('g[data-node-id="normal"] > .topic-shape').dblclick();
  await input.waitFor({ state: 'visible' });
  await input.selectText();
};
const session = await page.context().newCDPSession(page);
const compose = text => session.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
const insert = text => session.send('Input.insertText', { text });
const trials = [];
try {
  await open('ime', 1);
  await edit();
  // One confirmation Enter may arrive after compositionend. Its suppression
  // must not affect another key or a subsequent edit on the same textarea.
  const order = await page.evaluate(() => {
    const field = document.querySelector('#inline-editor');
    const start = () => document.querySelector('g[data-node-id="normal"] > .topic-shape')
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true, button: 0 }));
    const press = key => field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '中文' }));
    press('Enter');
    const afterConfirm = !!probe.state.inlineEditingId;
    press('Escape');
    start();
    const reopened = !!probe.state.inlineEditingId;
    press('Enter');
    return { afterConfirm, reopened, closed: !probe.state.inlineEditingId };
  });
  assert.deepEqual(order, { afterConfirm: true, reopened: true, closed: true });
  console.log('✓ Candidate confirmation guard expires when the editor reopens');

  for (const [mode, repetitions] of [['direct', 4], ['enter', 6], ['rapid', 6]]) {
    for (let i = 0; i < repetitions; i++) {
      await edit();
      await compose('zh');
      await compose('zhong');
      if (mode !== 'direct') await page.keyboard.press('Enter');
      if (mode === 'enter') await settle();
      await insert('中文');
      await settle();
      const text = await input.inputValue();
      trials.push({ mode, text, open: await input.isVisible() });
      assert.equal(text, '中文');
      assert.ok((await state()).inlineEditingId);
      await key('Escape');
    }
  }
  console.log('✓ Direct, delayed and immediate candidate insertion replace the whole pre-edit');
  await edit();
  await compose('zhong');
  await page.keyboard.press('Enter');
  await insert('中文');
  await key('Shift+Enter');
  await insert('zhong中文');
  await key('Control+s');
  await page.waitForFunction(() => !probe.state.saving && !probe.state.dirty);
  assert.equal(book('ime').sheets[1].rootTopic.children[2].title, '中文\nzhong中文');
  console.log('✓ Preserve intentional Latin prefixes, line breaks and Chinese text through save');
} catch (err) {
  await screenshot('failure-composition', true).catch(() => {});
  throw err;
} finally {
  log('composition', trials);
  await session.detach();
  await finish();
}
