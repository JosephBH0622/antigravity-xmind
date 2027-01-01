// Export in each OS job. Reopen exactly those same bytes in every recipient.
// "local" runs both phases in a disposable directory for development.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileDigest } from '../../lib/files.mjs';
import { start, finish, open, book, page, work, settle } from './common.mjs';

const mode = process.argv[2] || 'local';
const folder = resolve(process.argv[3] || join(work, 'exports'));
assert.ok(['write', 'read', 'local'].includes(mode));
const sources = ['types', 'fonts', 'pictures', 'corners', 'control', 'round'];
const files = sources.flatMap(name => book(name).sheets.map((_, index) => ({ name, index, file: name + '-' + index + '.svg' })));
assert.equal(files.length, 25);

async function write() {
  await start('types');
  mkdirSync(folder, { recursive: true });
  const hashes = {};
  for (const { name, index, file } of files) {
    await open(name, index);
    await page.evaluate(() => document.fonts.ready);
    await settle();
    const svg = await page.evaluate(() => probe.buildStandaloneSvgString().svgDoc);
    assert.ok(!/data-advance=|<script\b|<foreignObject\b|\son[a-z]+=/i.test(svg));
    assert.equal(svg.includes('data:font/woff2;base64,'), /[\u0e01-\u0e5b]/.test(svg));
    if (svg.includes('data:font/woff2;base64,')) assert.match(svg, /SIL OPEN FONT LICENSE/);
    writeFileSync(join(folder, file), svg);
    hashes[file] = fileDigest(svg);
  }
  writeFileSync(join(folder, 'manifest.json'), JSON.stringify({ source: process.platform, hashes }, null, 2));
  console.log('✓ Exported', files.length, 'standalone SVGs on', process.platform);
}

async function inspect(variant) {
  await page.goto('http://localhost/standalone.svg');
  return page.evaluate(async forceFallback => {
    const doc = document.documentElement;
    if (doc.localName !== 'svg') throw Error('The export is not an SVG');
    const text = [...doc.querySelectorAll('text:has(tspan)')];
    if (forceFallback) {
      for (const t of doc.querySelectorAll('text, tspan')) t.style.fontFamily = '"Xmind Thai", monospace';
    }
    if (text.some(t => /[\u0e01-\u0e5b]/.test(t.textContent))) {
      const faces = await document.fonts.load('600 14px "Xmind Thai"', 'ภาษาไทย');
      if (!faces.some(f => f.status === 'loaded')) throw Error('Embedded Thai face missing');
    }
    await document.fonts.ready;
    let lines = 0;
    const issues = [];
    for (const t of text) {
      const a = t.parentElement.querySelector(':scope > rect:not(.sel-halo)').getBBox();
      const b = t.getBBox();
      const pad = Math.min(b.x - a.x, a.x + a.width - b.x - b.width, b.y - a.y, a.y + a.height - b.y - b.height);
      if (pad < -0.75) issues.push({ title: t.textContent.slice(0, 60), pad });
      for (const line of t.querySelectorAll('tspan')) {
        if (!line.textContent.trim()) continue;
        lines++;
        const requested = Number(line.getAttribute('textLength'));
        if (!(requested > 0) || line.getAttribute('lengthAdjust') !== 'spacingAndGlyphs')
          issues.push({ title: line.textContent.slice(0, 60), requested });
      }
    }
    return { labels: text.length, lines, issues };
  }, variant);
}

async function read() {
  const roots = mode === 'local' ? [folder] : readdirSync(folder).sort().map(n => join(folder, n));
  const origins = [];
  let data;
  // No external resources or scripts are needed to display the generated SVG.
  await page.route('**/*', route => route.request().url() === 'http://localhost/standalone.svg'
    ? route.fulfill({ body: data, contentType: 'image/svg+xml',
      headers: { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:" } })
    : route.abort());
  for (const root of roots) {
    const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
    origins.push(manifest.source);
    let labels = 0;
    for (const { file } of files) {
      data = readFileSync(join(root, file), 'utf8');
      assert.equal(fileDigest(data), manifest.hashes[file], file);
      for (const forced of [false, true]) {
        const result = await inspect(forced);
        assert.ok(result.labels > 0 && result.lines >= result.labels, file);
        assert.deepEqual(result.issues, [], `${basename(root)} → ${process.platform} ${file} (monospace=${forced}): ${JSON.stringify(result.issues.slice(0, 3))}`);
        if (!forced) labels += result.labels;
      }
    }
    assert.equal(labels, 278);
    console.log('✓', manifest.source, '→', process.platform, files.length, 'files and', labels, 'text boxes at both default and substituted fonts');
  }
  if (mode === 'read') assert.deepEqual(origins.sort(), ['darwin', 'linux', 'win32']);
}
try {
  if (mode !== 'read') await write();
  if (mode !== 'write') await read();
} finally { await finish(); }
