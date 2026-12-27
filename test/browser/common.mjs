import { chromium } from 'playwright';
import { rmSync, mkdirSync, readFileSync, cpSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { SharedViewerState } from '../../lib/state_store.mjs';
import { ViewerService, viewerResult } from '../../lib/viewer.mjs';
import { readXmindFile } from '../../lib/xmind_codec.mjs';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
const UI = new URL('../../sidecars/xmind_viewer/ui.html', import.meta.url);
export const work = mkdtempSync(join(tmpdir(), 'xmind-browser-'));
const maps = join(work, 'maps');
cpSync(fileURLToPath(new URL('./fixtures/', import.meta.url)), maps, { recursive: true });
export const shots = join(work, 'shots');
mkdirSync(shots);
const store = new SharedViewerState({ dataDir: join(work, 'data'), defaultOutputDir: maps });
store.setUiLanguage('zh');
const service = new ViewerService(store);
export const filename = (n) => join(maps, n + '.xmind');
export const book = (n) => readXmindFile(filename(n));
export const get = (name, sheet = 0) =>
  service.load({ file: filename(name), activeSheet: sheet, conversationId: 'private', workspacePaths: [maps] });
const browser = await chromium.launch({ headless: true });
export const page = await browser.newPage({ viewport: { width: 1137, height: 950 }, acceptDownloads: true });
export const errors = [],
  params = {};

export const settle = () =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
export const log = (name, data) => writeFileSync(join(work, name + '.json'), JSON.stringify(data, null, 2));
export const inspect = (expr) => page.evaluate(expr);
export const screenshot = async (name, full = false) => {
  await settle();
  if (full) await page.screenshot({ path: join(shots, name + '.png') });
  else await page.locator('#canvas-viewport').screenshot({ path: join(shots, name + '.png') });
};
export const open = async (n, s = 0) => {
  await page.evaluate((payload) => window.probe.applyPayload(payload), get(n, s));
  await settle();
};
export const click = async (sel) => {
  await page.locator(sel).first().click({ timeout: 3000 });
  await settle();
};
export const onLayout = async (layout) => {
  const sel = '[data-layout="' + layout + '"]';
  if (!(await page.locator(sel + '.active').count())) {
    await click('#btn-layout');
    await click(sel);
  } else if (layout !== 'outline') await click('#btn-zoom-fit');
};
export const fill = async (sel, val) => {
  await page.locator(sel).fill(val, { timeout: 2000 });
  await settle();
};
export const state = async () => await page.evaluate(() => window.probe.state);
export const save = async () => await page.evaluate(() => window.probe.saveCurrentFile());
export const toast = () => page.locator('#toast').textContent();
export const key = async (k) => {
  await page.keyboard.press(k);
  await settle();
};
// Exercise the real HTML and file service in a temporary workspace. The host
// APIs are local stubs. No messages, clipboard access, or external navigation.
export const start = async (root = 'types') => {
  console.log('Editor test workspace', work);
  const initial = get(root);
  page.on('pageerror', (e) => {
    errors.push(e.stack);
    console.log('error', e.stack.slice(0, 650));
  });
  page.on('console', (e) => {
    if (e.type() === 'error') console.log('console', e.text().slice(0, 250));
  });
  page.setDefaultTimeout(3200);
  await page.exposeFunction('host', async (raw, body) => {
    let url = new URL(raw, 'http://localhost/'),
      data = body ? JSON.parse(body) : Object.fromEntries(url.searchParams);
    const p = url.pathname,
      ctx = { workspacePaths: [maps], conversationId: 'private' };
    if (params.overrides?.[p]) {
      const result = await params.overrides[p](data);
      if (result) return result;
    }
    const response = viewerResult(() => {
      switch (p) {
        case '/api/state':
          return data.file ? service.load({ ...ctx, file: data.file }) : initial;
        case '/api/load':
          return service.load({ ...ctx, file: data.file_path });
        case '/api/save':
          return service.save(data, ctx);
        case '/api/poll':
          return service.poll(data);
        case '/api/export-xlsx':
          return service.exportExcel(data, [maps]);
        case '/api/lang':
          store.setUiLanguage(data.lang);
          return { status: 'success', ui_lang: data.lang };
        default:
          throw new Error('unknown ' + p);
      }
    });
    return response;
  });
  const setup = `<script>
 window.calls=[];
 window.sidecar={conversationId:'private',
  ui:{addArtifactComment:x=>calls.push(['comment',x]),openExternal:x=>calls.push(['external',x]),setTabTitle:x=>{}},
  agent:{sendMessage:x=>calls.push(['message',x])},
  fetch:async (p,o)=>new Response(JSON.stringify(await host(p,o?.body??null)),{status:200})};
 </script>`;
  let source = readFileSync(UI, 'utf8').replace('<script src="/preload.js"></script>', () => setup);
  source = source.replace(
    '  boot();',
    () => `  window.probe={state,applyPayload,renderMainBody,saveCurrentFile,buildStandaloneSvgString,fitToViewport};
  boot();`,
  );
  await page.route('**/*', (route) =>
    route.request().url() === 'http://localhost/lab'
      ? route.fulfill({ contentType: 'text/html', body: source })
      : route.abort(),
  );
  await page.goto('http://localhost/lab');
  await page.waitForSelector('g.topic-node');
  await settle();
};
export const finish = async () => {
  await browser.close();
  assert.deepEqual(errors, []);
  if (!process.env.XMIND_KEEP_TESTS) rmSync(work, { recursive: true, force: true });
};
