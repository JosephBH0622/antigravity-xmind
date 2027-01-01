// Exercise recovery from the same local ViewerService used by the side pane.
import assert from 'node:assert/strict';
import { copyFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileVersion } from '../../lib/files.mjs';
import { interrupt } from '../save_recovery.mjs';
import { start, finish, page, filename, book, click, open, state, save, screenshot, key } from './common.mjs';

const cli = join(resolve(process.env.XMIND_SKILL_DIR || 'dist/xmind-mindmap'), 'scripts', 'xmind_cli.mjs');
const root = name => book(name).sheets[0].rootTopic.title;
const banner = page.locator('#update-banner');
try {
  await start();
  for (const mode of ['recover', 'save', 'dismiss']) {
    const target = filename(mode);
    copyFileSync(filename('pictures'), target);
    const version = interrupt(cli, target);
    await open(mode);
    const draft = (await state()).interruptedDraft;
    assert.ok(draft?.id);
    assert.ok(await banner.isVisible());
    assert.match(await banner.innerText(), /恢复为副本|Recover a copy/);
    if (mode === 'dismiss') {
      await click('#btn-close-recovery');
      assert.ok(!await banner.isVisible());
      assert.ok(existsSync(draft.file_path));
      assert.equal(fileVersion(target), version);
      await open(mode);
      assert.ok(await banner.isVisible());
    }
    if (mode === 'save') {
      await page.locator('g.topic-node > .topic-shape').first().dblclick({position:{x:10,y:12}});
      await page.fill('#inline-editor', '保存新修改');
      await key('Enter');
      assert.ok(await save());
      assert.equal(root(mode), '保存新修改');
    } else {
      await click('#btn-recover');
      await page.waitForFunction(() => probe.state.recovered && !probe.state.saving);
      assert.equal(fileVersion(target), version);
    }
    const restored = (await state()).recovered;
    assert.equal(restored.file_version, draft.file_version);
    assert.equal(fileVersion(restored.file_path), draft.file_version);
    assert.ok(!existsSync(draft.file_path));
    await screenshot('recovered-' + mode, true);
    await click('#btn-recover');
    await page.waitForFunction(p => probe.state.filePath === p, restored.file_path);
    const saved = await state();
    assert.equal(saved.sheets[0].rootTopic.title, '待恢复 · Draft');
    assert.ok(Object.keys(saved.thumbnails).length);
    assert.ok(!await banner.isVisible());
    console.log('✓', mode, 'keeps the original and the interrupted draft separate');
  }
} finally { await finish(); }
