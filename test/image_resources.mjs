import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { applyTopicOperations } from '../lib/analyzer.mjs';
import {
  buildZipBuffer, extractXmindImages, getXmindRasterThumbnails, readXmindFile, readZipEntries, writeXmindFile,
} from '../lib/xmind_codec.mjs';

const chart = 'resources/charts/示意图.png';
const icon = 'resources/flag.gif';
const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');

// Simulate a desktop file with non-hashed names, a repeated image and a floating topic.
function fixture(png, title = 'Before') {
  const image = { src: 'xap:' + chart, width: 30, height: 20, align: 'right' };
  return buildZipBuffer({
    'content.json': JSON.stringify([
      { id: 's1', title: 'Main', rootTopic: {
        id: 'r1', title, image,
        children: { attached: [{ id: 'child', title: 'Shared', image }] },
      } },
      { id: 's2', title: 'Other', rootTopic: {
        id: 'r2', title: 'Details',
        children: { detached: [{ id: 'floating', title: 'Flag', image: { src: 'xap:' + icon } }] },
      } },
    ]),
    [chart]: png,
    [icon]: gif,
    'styles.xml': '<styles/>',
    'metadata.json': JSON.stringify({ custom: 'original' }),
    'cache.json': '{}',
    'Thumbnails/thumbnail.png': png,
  });
}

function assertImages(file, png) {
  const entries = readZipEntries(readFileSync(file));
  const manifest = JSON.parse(entries.get('manifest.json'))['file-entries'];
  const xml = entries.get('content.xml').toString();
  const thumbs = getXmindRasterThumbnails(file);
  for (const [path, bytes] of [[chart, png], [icon, gif]]) {
    assert.ok(entries.has(path), file + ' is missing ' + path);
    assert.deepEqual(entries.get(path), bytes);
    assert.ok(Object.hasOwn(manifest, path));
    assert.ok(xml.includes('xhtml:src="xap:' + path + '"'));
    assert.ok(thumbs['xap:' + path]?.endsWith(bytes.toString('base64')));
  }
  assert.equal(entries.has('cache.json'), false);
  assert.equal(entries.has('Thumbnails/thumbnail.png'), false);
  assert.equal(entries.has('resources/unrelated.png'), false);
  const images = extractXmindImages(file).images;
  assert.equal(images.length, 2);
  assert.equal(images.find(i => i.entry_name === chart).referenced_by.length, 2);
  assert.equal(images.find(i => i.entry_name === icon).referenced_by[0].sheet_index, 1);
  const { sheets } = readXmindFile(file);
  assert.deepEqual(sheets[0].rootTopic.image, { src: 'xap:' + chart, width: 30, height: 20, align: 'right' });
  return sheets[0].rootTopic;
}

// Exercise the real entry points. The same cases run on the installed or unzipped CLI.
export async function checkImageCopies(dir, png, { rpc, cli }) {
  mkdirSync(dir);
  const source = join(dir, 'original.xmind');
  const copy = join(dir, 'copy.xmind');
  const translated = join(dir, 'translated.xmind');
  const review = join(dir, 'review.xmind');
  const stale = join(dir, 'old.xmind');
  const original = fixture(png);
  writeFileSync(source, original);
  // A previous output with the same resource names must never supply the new bytes.
  const staleEntries = Object.fromEntries(readZipEntries(fixture(gif, 'Old')));
  staleEntries['resources/unrelated.png'] = png;
  writeFileSync(stale, buildZipBuffer(staleEntries));
  writeFileSync(translated, readFileSync(stale));

  const run = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: dir, stdio: 'pipe' });
  async function call(name, args) {
    const res = await rpc('tools/call', { name, arguments: args });
    assert.equal(res.result?.isError, false, res.error?.message ?? res.result?.content[0]?.text);
    return JSON.parse(res.result.content[0].text);
  }
  const ops = JSON.stringify([{ action: 'rename', target_id: 'r1', title: 'After' }]);
  if (cli) {
    run('update', '--file', source, '--output', copy, '--ops-json', ops);
    assert.throws(() => run('translate', '--source', source, '--output', translated, '--translations-json', '{}'), /already exists/);
    assert.deepEqual(readFileSync(translated), readFileSync(stale));
    run('translate', '--source', source, '--output', translated, '--overwrite', '--translations-json', '{"Before":"Translated"}');
    run('diff', '--base', stale, '--target', source, '--output-diff', review, '--lang', 'en');
  } else {
    await call('update_mind_map', { file_path: source, output_path: copy, operations_json: ops });
    await call('translate_xmind_titles', { source_filepath: source, output_filepath: translated, overwrite: true });
    await call('diff_mind_maps', { base_file_path: stale, target_file_path: source, output_diff_path: review, lang: 'en' });
  }
  assert.equal(assertImages(copy, png).title, 'After');
  assert.equal(assertImages(translated, png).title, 'Translated');
  assert.match(assertImages(review, png).title, /CHANGED.*Before/);
  const copyEntries = readZipEntries(readFileSync(copy));
  assert.equal(copyEntries.get('styles.xml').toString(), '<styles/>');
  assert.equal(JSON.parse(copyEntries.get('metadata.json')).custom, 'original');
  assert.deepEqual(readFileSync(source), original);

  // The old destination still contains the missing picture. It must not mask damage
  // to the source, and the user must be able to remove the broken reference in place.
  const broken = join(dir, 'broken.xmind');
  const incomplete = Object.fromEntries(readZipEntries(original));
  delete incomplete[icon];
  writeFileSync(broken, buildZipBuffer(incomplete));
  const previous = readFileSync(copy);
  const missing = /Missing embedded image resource: resources\/flag\.gif/;
  const repair = JSON.stringify([{ action: 'remove_image', target_id: 'floating' }]);
  if (cli) {
    assert.throws(() => run('update', '--file', broken, '--output', copy, '--overwrite', '--ops-json', ops), missing);
    run('update', '--file', broken, '--sheet-index', '1', '--ops-json', repair);
  } else {
    const res = await rpc('tools/call', {
      name: 'update_mind_map', arguments: { file_path: broken, output_path: copy, overwrite: true, operations_json: ops },
    });
    assert.equal(res.result?.isError, true);
    assert.match(res.result.content[0].text, missing);
    await call('update_mind_map', { file_path: broken, sheet_index: 1, operations_json: repair });
  }
  assert.deepEqual(readFileSync(copy), previous);
  assert.equal(readXmindFile(broken).sheets[1].rootTopic.children[0].image, undefined);
  assert.deepEqual(readZipEntries(readFileSync(broken)).get(chart), png);
  assert.equal(extractXmindImages(broken).images[0].referenced_by.length, 2);

  if (!cli) {
    const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
    const folder = '评审 maps';
    mkdirSync(join(dir, folder));
    const tracked = join(dir, folder, 'old.xmind');
    writeFileSync(tracked, readFileSync(stale));
    git('init');
    git('add', folder + '/old.xmind');
    git('-c', 'user.name=Tester', '-c', 'user.email=test@example.com', 'commit', '-m', 'baseline');
    writeFileSync(tracked, original);
    // Git resolves directory aliases, including macOS /var and Windows short paths.
    const alias = join(dir, '..', 'maps-alias');
    symlinkSync(dir, alias, process.platform === 'win32' ? 'junction' : 'dir');
    const gitReview = join(dir, 'git-review.xmind');
    const diff = await call('diff_mind_maps', {
      base_file_path: join(alias, folder, 'old.xmind'), git_ref: 'HEAD', output_diff_path: gitReview, lang: 'en',
    });
    assert.equal(diff.data.base, 'HEAD:' + folder + '/old.xmind');
    assert.match(assertImages(gitReview, png).title, /CHANGED.*Before/);
  }
}

export function checkImageIntegrity(dir, png) {
  mkdirSync(dir);
  const source = join(dir, 'legacy.xmind');
  const output = join(dir, 'edited.xmind');
  const path = join(dir, 'flag.gif');
  writeFileSync(path, gif);
  writeFileSync(source, buildZipBuffer({
    'content.xml': `<xmap-content><sheet id="s"><topic id="r"><title>Legacy</title>
      <xhtml:img xhtml:src="xap:${chart}" svg:width="100"/>
      <children><topics type="attached">
        <topic id="a"><title>A</title><xhtml:img xhtml:src="xap:${chart}"/></topic>
        <topic id="b"><title>B</title></topic>
      </topics></children></topic></sheet></xmap-content>`,
    [chart]: png,
    'resources/attachment.bin': 'keep this attachment',
  }));
  assert.equal(readXmindFile(source).archiveEntries, undefined);
  const { sheets, archiveEntries } = readXmindFile(source, { retainArchive: true });
  // Simulate a disk change during translation. The loaded tree and assets must stay together.
  writeFileSync(source, fixture(gif));
  applyTopicOperations(sheets, [
    { action: 'remove_image', target_id: 'a' },
    { action: 'attach_image', target_id: 'b', image_path: path },
    { action: 'duplicate_sheet', new_title: 'Copy' },
  ]);
  writeXmindFile(output, sheets, { archiveEntries });
  const bytes = readFileSync(output);
  const entries = readZipEntries(bytes);
  assert.deepEqual(entries.get(chart), png);
  assert.equal(entries.get('resources/attachment.bin').toString(), 'keep this attachment');
  const saved = readXmindFile(output).sheets;
  assert.equal(saved.length, 2);
  for (const { rootTopic } of saved) {
    assert.equal(rootTopic.image.src, 'xap:' + chart);
    assert.equal(rootTopic.children[0].image, undefined);
    const newImage = rootTopic.children[1].image;
    assert.ok(newImage, 'Both sheets must retain the newly attached image');
    assert.deepEqual(entries.get(newImage.src.slice(4)), gif);
  }
  assert.equal(extractXmindImages(output).total_images, 2, 'Shared images are stored once');
  assert.ok(!entries.get('content.json').toString().includes('_pendingImage'));

  // A same-name resource in an old destination must not disguise an incomplete source.
  archiveEntries.delete(chart);
  assert.throws(() => writeXmindFile(output, sheets, { archiveEntries }), /Missing embedded image resource/);
  assert.deepEqual(readFileSync(output), bytes, 'A failed save must leave the previous file intact');
}
