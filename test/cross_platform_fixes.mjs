/**
 * v2.4.4 Windows / macOS / Linux deep-audit regressions.
 *
 * Every case reproduced a real defect in v2.4.3. The suite is platform neutral:
 * Windows, macOS and Linux inputs (BOM, CRLF, CR, backslash archives, UNC paths,
 * APFS NFD names, stale locks) are synthesized so all three CI runners cover them.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, parse, relative } from 'node:path';
import { crc32 } from 'node:zlib';
import { analyzeSheetsStructure, applyTopicOperations, diffSheets, searchSheetsNodes } from '../lib/analyzer.mjs';
import { createMap } from '../lib/commands.mjs';
import {
  convertFileToSheets, exportSheets, exportSheetsToXlsxBuffer, parseFreemindToSheets, parseJsonCanvasToSheets,
  parseMarkdownToTopic, parseOpmlToSheets, parseTextOutlineToTopic, resolveSafeLocalImage, sheetsToJsonCanvas,
  sheetsToTestLinkXml, sheetsToZenTaoCsv,
} from '../lib/converters.mjs';
import { atomicWriteFileSync, fileVersion, lockPathFor } from '../lib/files.mjs';
import { codeJumpUri, vscodeUriToFileUri } from '../lib/workbook.mjs';
import {
  buildZipBuffer, extractXmindImages, inspectRasterImageBuffer, readXmindFile, readZipEntries, sanitizeHref, writeXmindFile,
} from '../lib/xmind_codec.mjs';

const sheet = (rootTopic, extra = {}) => [{ id: 's1', title: 'S1', rootTopic, ...extra }];

// A ZIP whose central directory stores sizes in the ZIP64 extra field (macOS `ditto`, streaming writers).
function zip64Archive(files) {
  const locals = [], cds = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content);
    const nameBuf = Buffer.from(name);
    const sum = crc32(data) >>> 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(45, 4); lh.writeUInt32LE(sum, 14);
    lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nameBuf.length, 26);
    const extra = Buffer.alloc(20);
    extra.writeUInt16LE(0x0001, 0); extra.writeUInt16LE(16, 2);
    extra.writeBigUInt64LE(BigInt(data.length), 4); extra.writeBigUInt64LE(BigInt(data.length), 12);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(45, 4); cd.writeUInt16LE(45, 6); cd.writeUInt32LE(sum, 16);
    cd.writeUInt32LE(0xffffffff, 20); cd.writeUInt32LE(0xffffffff, 24); cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(extra.length, 30); cd.writeUInt32LE(offset, 42);
    locals.push(lh, nameBuf, data);
    cds.push(cd, nameBuf, extra);
    offset += lh.length + nameBuf.length + data.length;
  }
  const cdBuf = Buffer.concat(cds);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(cds.length / 3, 8); eocd.writeUInt16LE(cds.length / 3, 10);
  eocd.writeUInt32LE(cdBuf.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, eocd]);
}

export async function checkCrossPlatformFixes({ test, tmpDir, cli, png }) {
  const dir = join(tmpDir, 'v244');
  mkdirSync(dir, { recursive: true });
  const p = name => join(dir, name);

  await test('v2.4.4 Windows: UTF-8 BOM inputs, backslash ZIP entries and CRLF / CR line endings', () => {
    const map = createMap({ title: 'BOM', output_path: p('bom.xmind') }, dir).file_path;
    writeFileSync(p('ops.json'), '\uFEFF' + JSON.stringify([{ action: 'rename', target_path: '/', title: 'OK' }]));
    const r = spawnSync(process.execPath, [cli, 'update', '--file', map, '--ops-file', p('ops.json')], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readXmindFile(map).sheets[0].rootTopic.title, 'OK');

    writeFileSync(p('bom_content.xmind'), buildZipBuffer({
      'content.json': '\uFEFF' + JSON.stringify([{ id: 's1', title: 'S1', rootTopic: { id: 'r1', title: 'Root' } }]),
    }));
    assert.equal(readXmindFile(p('bom_content.xmind')).sheets[0].rootTopic.title, 'Root');

    writeFileSync(p('win_zip.xmind'), buildZipBuffer({
      'content.json': JSON.stringify([{ id: 's1', title: 'S1', rootTopic: { id: 'r1', title: 'Root', image: { src: 'xap:resources/img.png' } } }]),
      'resources\\img.png': png,
    }));
    const book = readXmindFile(p('win_zip.xmind'), { retainArchive: true });
    assert.ok(book.archiveEntries.has('resources/img.png'));
    writeXmindFile(p('win_zip_out.xmind'), book.sheets, { archiveEntries: book.archiveEntries });
    assert.ok(readZipEntries(readFileSync(p('win_zip_out.xmind'))).has('resources/img.png'));

    const crlf = sheet({ id: 'root_orig', title: 'Root', children: [{ id: 'kid', title: 'Line1\r\nLine2', children: [{ id: 'gk', title: 'Leaf', children: [] }] }] });
    const back = parseMarkdownToTopic(exportSheets(crlf, 'markdown'), 'Fallback');
    assert.equal(back.id, 'root_orig');
    assert.equal(back.children[0].id, 'kid');
    assert.equal(back.children[0].children[0].title, 'Leaf');
    applyTopicOperations(crlf, [{ action: 'rename', target_path: 'Line1\nLine2', title: 'Renamed' }]);
    assert.equal(crlf[0].rootTopic.children[0].title, 'Renamed');

    assert.equal(parseMarkdownToTopic('# Root\r## Branch A\r- Leaf 1', 'F').children[0].children.length, 1);
    assert.equal(parseTextOutlineToTopic('Root\r  A\r    B', 'F').children[0].children[0].title, 'B');
    const card = parseJsonCanvasToSheets(JSON.stringify({ nodes: [{ id: '1', type: 'text', x: 0, y: 0, width: 9, height: 9, text: '# Card\rLabels: `p1`\rBody' }], edges: [] }))[0].rootTopic;
    assert.equal(card.title, 'Card');
    assert.deepEqual(card.labels, ['p1']);
  });

  await test('v2.4.4 Paths: root folders, backslashes, symlink escapes, UNC/WSL URIs and image extraction', () => {
    mkdirSync(p('img/assets'), { recursive: true });
    writeFileSync(p('img/assets/arch.png'), png);
    assert.ok(resolveSafeLocalImage('assets\\arch.png', p('img')));
    const root = parse(dir).root;
    assert.ok(resolveSafeLocalImage(relative(root, p('img/assets/arch.png')).replace(/\\/g, '/'), root), 'filesystem root base');
    writeFileSync(p('secret.png'), png);
    assert.equal(resolveSafeLocalImage('../secret.png', p('img')), null);
    assert.equal(resolveSafeLocalImage('..\\secret.png', p('img')), null);
    let linked = false;
    try { symlinkSync(p('secret.png'), p('img/leak.png')); linked = true; } catch {}
    if (linked) assert.equal(resolveSafeLocalImage('leak.png', p('img')), null);

    const unc = codeJumpUri('\\\\wsl.localhost\\Ubuntu\\home\\u\\app.ts', 42);
    assert.equal(vscodeUriToFileUri(unc), 'file://wsl.localhost/Ubuntu/home/u/app.ts');
    assert.equal(vscodeUriToFileUri('vscode://file/home/u/a.ts:3:4'), 'file:///home/u/a.ts');
    assert.equal(vscodeUriToFileUri('vscode://file/C:/x/a.ts'), 'file:///C:/x/a.ts');
    const tasks = exportSheets(sheet({ id: 'r', title: 'R', children: [{ id: 'c', title: 'Fix', markers: ['task-start'], href: unc, children: [] }] }), 'tasks_md');
    assert.ok(tasks.includes('`//wsl.localhost/Ubuntu/home/u/app.ts:42`'), tasks);

    assert.equal(sanitizeHref('vscode://file/workspace/..:10'), '');
    assert.equal(sanitizeHref('vscode://file/C:\\Users\\a.ts'), '');
    assert.equal(sanitizeHref('https://example.com/a\r\nInjected: 1'), '');
    assert.equal(sanitizeHref('xmind:#topic.1:a'), 'xmind:#topic.1:a');
    assert.equal(sanitizeHref('xap:resources/spec.pdf'), 'xap:resources/spec.pdf');
    assert.equal(sanitizeHref('xap:resources/../x.pdf'), '');

    writeFileSync(p('dot.xmind'), buildZipBuffer({
      'content.json': JSON.stringify([{ id: 's1', title: 'S1', rootTopic: { id: 'r1', title: 'R' } }]),
      'resources/.': png, 'resources/ok.png': png,
    }));
    const out = p('extract_out');
    const res = extractXmindImages(p('dot.xmind'), { outputDir: out, includeUnreferenced: true });
    assert.ok(res.images.length >= 1);
    for (const img of res.images) assert.ok(relative(out, img.extracted_path).split(/[\\/]/)[0] !== '..', img.extracted_path);
  });

  await test('v2.4.4 Locks: crashed writers never deadlock a file and case/Unicode aliases share one lock', () => {
    const f = createMap({ title: 'Lock', output_path: p('lock.xmind') }, dir).file_path;
    const lock = lockPathFor(f);
    writeFileSync(lock, '99999999', { mode: 0o600 });
    atomicWriteFileSync(f, readFileSync(f), undefined, { expectedVersion: fileVersion(f) });
    writeFileSync(lock, `${process.pid}\n${Date.now()}`);
    assert.throws(() => atomicWriteFileSync(f, 'x', 'utf8', { expectedVersion: fileVersion(f) }), /save is in progress/);
    // Age is not evidence of death. A suspended but live writer still owns the lock.
    writeFileSync(lock, `${process.pid}\n${Date.now() - 120_000}`);
    assert.throws(() => atomicWriteFileSync(f, 'x', 'utf8', { expectedVersion: fileVersion(f) }), { code: 'LOCK_BUSY' });
    assert.equal(readFileSync(lock, 'utf8').split('\n')[0], String(process.pid));
    assert.equal(lockPathFor(p('SystemDesign.xmind')), lockPathFor(p('systemdesign.xmind')));
    assert.equal(lockPathFor(p('Cafe\u0301.xmind')), lockPathFor(p('Caf\u00e9.xmind')));
  });

  await test('v2.4.4 macOS: NFD topics and resources, Mubu notes, Apple CgBI PNG and ZIP64 entries', () => {
    const nfd = sheet({ id: 'r', title: 'Root', children: [{ id: 'c1', title: 'Cafe\u0301 \u6a21\u5757', children: [] }] });
    assert.equal(searchSheetsNodes(nfd, { query: 'Caf\u00e9' }).total_matched, 1);
    applyTopicOperations(nfd, [{ action: 'rename', target_path: 'Caf\u00e9 \u6a21\u5757', title: 'New' }]);
    assert.equal(nfd[0].rootTopic.children[0].title, 'New');
    writeFileSync(p('nfd_res.xmind'), buildZipBuffer({
      'content.json': JSON.stringify([{ id: 's1', title: 'S1', rootTopic: { id: 'r1', title: 'R', image: { src: 'xap:resources/caf\u00e9.png' } } }]),
      ['resources/cafe\u0301.png']: png,
    }));
    const book = readXmindFile(p('nfd_res.xmind'), { retainArchive: true });
    writeXmindFile(p('nfd_res_out.xmind'), book.sheets, { archiveEntries: book.archiveEntries });
    assert.ok(readZipEntries(readFileSync(p('nfd_res_out.xmind'))).has('resources/caf\u00e9.png'));

    const mubu = parseOpmlToSheets('<opml version="2.0"><head><title>A</title></head><body><outline text="\u7f51\u5173" _mubu_text="%3Cspan%3E%E7%BD%91%E5%85%B3%3C%2Fspan%3E" _note=""/></body></opml>', 'A');
    assert.equal(mubu[0].rootTopic.notes, undefined);

    const chunk = (type, data) => {
      const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
      return Buffer.concat([len, Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]);
    };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(640, 0); ihdr.writeUInt32BE(480, 4);
    const cgbi = Buffer.concat([png.subarray(0, 8), chunk('CgBI', Buffer.from([0x50, 0, 0x20, 2])), chunk('IHDR', ihdr)]);
    assert.deepEqual([inspectRasterImageBuffer(cgbi).width, inspectRasterImageBuffer(cgbi).height], [640, 480]);

    writeFileSync(p('zip64.xmind'), zip64Archive({
      'content.json': JSON.stringify([{ id: 's1', title: 'Z', rootTopic: { id: 'r1', title: 'Zip64 Root' } }]),
    }));
    assert.equal(readXmindFile(p('zip64.xmind')).sheets[0].rootTopic.title, 'Zip64 Root');
  });

  await test('v2.4.4 Core: desktop boundaries, custom layouts, Unicode-safe regex, ReDoS guard and update actions', () => {
    writeFileSync(p('master.xmind'), buildZipBuffer({
      'content.json': JSON.stringify([{ id: 's1', title: 'S1', rootTopic: { id: 'r1', title: 'Root', structureClass: 'com.vendor.custom.layout',
        boundaries: [{ id: 'b1', range: 'master', title: 'All' }], children: { attached: [{ id: 'c1', title: 'A' }] } } }]),
    }));
    const book = readXmindFile(p('master.xmind'), { retainArchive: true });
    writeXmindFile(p('master_out.xmind'), book.sheets, { archiveEntries: book.archiveEntries });
    const saved = JSON.parse(readZipEntries(readFileSync(p('master_out.xmind'))).get('content.json'));
    assert.equal(saved[0].rootTopic.boundaries[0].range, 'master');
    assert.equal(saved[0].rootTopic.structureClass, 'com.vendor.custom.layout');
    applyTopicOperations(book.sheets, [{ action: 'add_child', target_id: 'r1', title: 'B' }]);

    for (const alias of ['clockwise', 'anticlockwise', 'brace', 'brace_left', 'fishbone_ne', 'spreadsheet_column']) {
      const s = sheet({ id: 'r', title: 'R', children: [] });
      applyTopicOperations(s, [{ action: 'set_structure', target_path: '/', structure_class: alias }]);
      assert.match(s[0].rootTopic.structureClass, /^org\.xmind\.ui\./, alias);
    }

    const emoji = sheet({ id: 'r', title: '\ud83d\udd25 Hot', children: [] });
    applyTopicOperations(emoji, [{ action: 'search_and_replace', find: '[\ud83d\ude80]', replace: 'X', use_regex: true }]);
    assert.equal(emoji[0].rootTopic.title, '\ud83d\udd25 Hot');
    for (const bad of ['(a|aa)+$', '((a)+)+$', '(a+)+', '(\\w+\\s?)*$', '(.*a){2,}']) {
      assert.throws(() => searchSheetsNodes([], { query: bad, use_regex: true }), /ReDoS|unsafe/i, bad);
    }
    for (const ok of ['(ab)+', '(foo|bar)+', '^\\d+$', '[a\\-z]+']) searchSheetsNodes([], { query: ok, use_regex: true });

    const grouped = sheet({ id: 'r', title: 'R', boundaries: [{ id: 'b1', range: '(0,1)', title: 'G' }],
      children: [{ id: 'a', title: 'A', children: [] }, { id: 'b', title: 'B', children: [] }, { id: 'c', title: 'C', children: [] }] });
    applyTopicOperations(grouped, [{ action: 'add_sibling', target_path: 'A', title: 'A2' }]);
    assert.equal(grouped[0].rootTopic.boundaries[0].range, '(0,2)');
    assert.throws(() => applyTopicOperations(grouped, [{ action: 'move', target_id: 'c', new_parent_id: 'r', index: 1 }]), /split/);

    const floating = sheet({ id: 'r', title: 'R', children: [{ id: 'f', title: 'Float', _detached: true, children: [] }, { id: 'p', title: 'P', children: [] }] });
    applyTopicOperations(floating, [{ action: 'move', target_id: 'f', new_parent_id: 'p' }]);
    assert.equal(floating[0].rootTopic.children[0].children[0]._detached, undefined);

    const multi = [{ id: 's1', title: 'First', rootTopic: { id: 'r1', title: 'R1', children: [] } },
      { id: 's2', title: 'Second', rootTopic: { id: 'r2', title: 'R2', children: [] } }];
    applyTopicOperations(multi, [{ action: 'add_sheet', sheet_title: 'Arch' }]);
    assert.equal(multi[2].title, 'Arch');
    applyTopicOperations(multi, [{ action: 'rename_sheet', title: 'First', new_title: 'Renamed' }], 1);
    assert.deepEqual(multi.map(s => s.title), ['Renamed', 'Second', 'Arch']);
    searchSheetsNodes(multi, { query: 'R', max_depth: null, min_depth: null });

    const scoped = [
      { id: 's1', title: 'S1', rootTopic: { id: 'r1', title: 'R1', children: [{ id: 'c1', title: 'Backend Service', children: [] }] } },
      { id: 's2', title: 'S2', rootTopic: { id: 'r2', title: 'R2', children: [{ id: 'c2', title: 'Backend', children: [{ id: 'c3', title: 'TODO item', children: [] }] }] } },
    ];
    applyTopicOperations(scoped, [{ action: 'search_and_replace', all_sheets: true, scope_path: 'Backend', find: 'TODO', replace: 'DONE' }]);
    assert.equal(scoped[1].rootTopic.children[0].children[0].title, 'DONE item');

    const dash = spawnSync(process.execPath, [cli, 'create', '--title', '-- Roadmap --', '--output', p('dash.xmind')], { encoding: 'utf8' });
    assert.equal(dash.status, 0, dash.stderr);
    assert.equal(readXmindFile(p('dash.xmind')).sheets[0].rootTopic.title, '-- Roadmap --');

    const three = [1, 2, 3].map(i => ({ id: `s${i}`, title: `S${i}`, rootTopic: { id: `r${i}`, title: 'R',
      children: [1, 2, 3, 4].map(j => ({ id: `c${i}_${j}`, title: `B${j}`, children: [] })) } }));
    assert.ok(!analyzeSheetsStructure(three, 'en').suggestions.some(s => /top-level branches/.test(s)));

    const withImage = Object.defineProperty({ id: 'r', title: 'R', image: { src: 'xap:resources/a.png' }, children: [] }, '_imageDigest', { value: 'abc' });
    const before = sheet(withImage), after = sheet(withImage);
    applyTopicOperations(after, [{ action: 'set_notes', target_path: '/', notes: 'n' }]);
    assert.ok(!diffSheets(before, after).sheets[0].metadata_changed[0].fields_changed.includes('image_content'));
  });

  await test('v2.4.4 Office: XLSX blank styled cells, tab order, rich text and phonetics; safe Excel tab names; DOCX text boxes', () => {
    const ws = rows => `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
    writeFileSync(p('book.xlsx'), buildZipBuffer({
      'xl/sharedStrings.xml': '<sst><si><t>Root</t></si><si><t>Sub</t></si><si><t>RealFeature</t></si><si><t>\u6f22\u5b57</t><rPh sb="0" eb="2"><t>\u30ab\u30f3\u30b8</t></rPh></si></sst>',
      'xl/workbook.xml': '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        '<sheet name="Plan" sheetId="1" r:id="rId1"/><sheet name="Second" sheetId="2" r:id="rId3"/><sheet name="Third" sheetId="3" r:id="rId2"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships>' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' +
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/data.xml"/></Relationships>',
      'xl/worksheets/sheet1.xml': ws('<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" s="1"/><c r="B2" s="1" t="s"><v>2</v></c></row><row r="3" s="2"/>'),
      'xl/worksheets/sheet2.xml': ws('<row r="1"><c r="A1" t="inlineStr"><is><r><t>Foo</t></r><r><t xml:space="preserve">Bar</t></r></is></c></row>'),
      'xl/worksheets/data.xml': ws('<row r="1"><c r="A1" t="s"><v>3</v></c></row>'),
    }));
    const xs = convertFileToSheets(p('book.xlsx'));
    assert.deepEqual(xs.map(s => s.title), ['Plan', 'Second', 'Third']);
    assert.ok(JSON.stringify(xs[0]).includes('RealFeature'));
    assert.ok(!JSON.stringify(xs[0]).includes('"title":"2"'));
    assert.equal(xs[1].rootTopic.children[0].title, '\u6f22\u5b57');
    assert.equal(xs[2].rootTopic.children[0].title, 'FooBar');

    const names = readZipEntries(exportSheetsToXlsxBuffer([
      { id: '1', title: "'Q1'", rootTopic: { id: 'r1', title: 'R1', children: [] } },
      { id: '2', title: 'B'.repeat(27) + '\ud83d\ude80', rootTopic: { id: 'r2', title: 'R2', children: [] } },
      { id: '3', title: 'History', rootTopic: { id: 'r3', title: 'R3', children: [] } },
      { id: '4', title: 'Line\nBreak', rootTopic: { id: 'r4', title: 'R4', children: [] } },
    ])).get('xl/workbook.xml').toString('utf8');
    const tabs = [...names.matchAll(/name="([^"]*)"/g)].map(m => m[1]);
    assert.equal(tabs[0], 'Q1');
    assert.equal(tabs[1], 'B'.repeat(27) + '\ud83d\ude80');
    assert.notEqual(tabs[2].toLowerCase(), 'history');
    assert.equal(tabs[3], 'Line Break');
    assert.ok(!names.includes('\ufffd'));

    writeFileSync(p('box.docx'), buildZipBuffer({
      'word/document.xml': '<w:document xmlns:w="w"><w:body>' +
        '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Doc **Root**</w:t></w:r></w:p>' +
        '<w:p><w:pPr><w:pStyle w:val="Heading_20_2"/></w:pPr><w:r><w:t>LO Section</w:t></w:r></w:p>' +
        '<w:p><w:r><w:t>BeforeBox </w:t><w:pict><w:txbxContent><w:p><w:r><w:t>InsideBox</w:t></w:r></w:p></w:txbxContent></w:pict><w:t> AfterBox</w:t><w:br w:type="page"/></w:r></w:p>' +
        '</w:body></w:document>',
    }));
    const doc = convertFileToSheets(p('box.docx'))[0].rootTopic;
    assert.equal(doc.title, 'Doc **Root**');
    assert.equal(doc.children[0].title, 'LO Section');
    assert.equal(doc.children[0].children[0].title, 'BeforeBox AfterBox');
    assert.equal(doc.children[0].children[0].children[0].title, 'InsideBox');
  });

  await test('v2.4.4 Formats: QA sections, XML-safe TestLink, CSV formula guard, Canvas/FreeMind/Xmind 8/Markdown/HTML/TSV/Mermaid', () => {
    const qa = sheet({ id: 'r1', title: 'Auth', children: [{ id: 'tc1', title: '=HYPERLINK("x")', markers: ['priority-1'],
      notes: '\u524d\u7f6e\u6761\u4ef6\uff1a\n\u7528\u6237\u5df2\u7ed1\u5b9a\u90ae\u7bb1\n\u64cd\u4f5c\u6b65\u9aa4\uff1a\n1. \u70b9\u51fb\f\u5fd8\u8bb0\u5bc6\u7801\n\u9884\u671f\u7ed3\u679c\uff1a\n\u6536\u5230\u91cd\u7f6e\u90ae\u4ef6', children: [] }] });
    const xml = sheetsToTestLinkXml(qa);
    assert.ok(xml.includes('<preconditions><![CDATA[\u7528\u6237\u5df2\u7ed1\u5b9a\u90ae\u7bb1]]></preconditions>'), xml);
    assert.ok(xml.includes('<expectedresults><![CDATA[\u6536\u5230\u91cd\u7f6e\u90ae\u4ef6]]></expectedresults>'), xml);
    assert.ok(!/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(xml));
    assert.ok(sheetsToZenTaoCsv(qa).includes(`"'=HYPERLINK(""x"")"`));

    const canvas = JSON.parse(sheetsToJsonCanvas(sheet({ id: 'r1', title: 'Root', children: [{ id: 'c1', title: 'Child', children: [] }] })));
    canvas.nodes.push({ id: 'new1', type: 'text', x: 500, y: 0, width: 200, height: 80, text: 'Added in Obsidian' });
    canvas.edges.push({ id: 'e1', fromNode: 'c1', toNode: 'new1' });
    const reCanvas = parseJsonCanvasToSheets(JSON.stringify(canvas));
    assert.equal(reCanvas.length, 1);
    assert.ok(JSON.stringify(reCanvas).includes('Added in Obsidian'));
    const fileCard = parseJsonCanvasToSheets(JSON.stringify({ nodes: [{ id: 'f', type: 'file', file: 'docs\\spec.md', x: 0, y: 0, width: 9, height: 9 }], edges: [] }));
    assert.equal(fileCard[0].rootTopic.title, 'spec.md');

    const mm = parseFreemindToSheets('<map><node ID="1" TEXT="R"><node ID="2"><richcontent TYPE="NODE"><html><body><p>Line 1</p><p>Line 2</p></body></html></richcontent></node></node></map>', 'MM');
    assert.equal(mm[0].rootTopic.children[0].title, 'Line 1\nLine 2');

    writeFileSync(p('legacy.xmind'), buildZipBuffer({
      'content.xml': "<xmap-content><sheet id='s1'><topic id='r1'><title><![CDATA[Important <Root> & Title]]></title>" +
        "<!-- <topic id='ghost'><title>Ghost</title></topic> --><children><topics type='attached'><topic id='c1'><title>Child</title></topic></topics>" +
        "<topics type='callout'><topic id='co1'><title>Note!</title></topic></topics></children></topic></sheet></xmap-content>",
    }));
    const legacy = readXmindFile(p('legacy.xmind')).sheets[0].rootTopic;
    assert.equal(legacy.title, 'Important <Root> & Title');
    assert.deepEqual(legacy.children.map(c => c.title), ['Child']);
    assert.equal(legacy.callouts[0].title, 'Note!');
    assert.equal(parseOpmlToSheets('<opml><body><outline text="a &#38;lt; b"/></body></opml>')[0].rootTopic.title, 'a &lt; b');

    mkdirSync(p('md'), { recursive: true });
    writeFileSync(p('md/image (1).png'), png);
    const md = parseMarkdownToTopic('# R\n- ![Diagram](image (1).png)\n- [Code](vscode://file/C:/Program%20Files%20(x86)/a.ts:3)', 'R', { baseDir: p('md') });
    assert.ok(md.children[0].image_path?.endsWith('image (1).png'));
    assert.equal(md.children[1].href, 'vscode://file/C:/Program%20Files%20(x86)/a.ts:3');
    assert.equal(md.children[1].title, 'Code');

    writeFileSync(p('md/real.png'), png);
    writeFileSync(p('md/page.html'), '<html><body><h1>Root</h1><ul><li>Item 1<li><img data-src="lazy.gif" src="real.png">Item 2</ul><p>After</p></body></html>');
    const html = convertFileToSheets(p('md/page.html'))[0].rootTopic;
    assert.deepEqual(html.children.map(c => c.title), ['Item 1', 'Item 2', 'After']);
    assert.ok(html.children[1].image_path?.endsWith('real.png'));

    writeFileSync(p('monitors.tsv'), 'Product\tDept\n24" Monitor\tIT\nKeyboard\tIT\n');
    assert.equal(convertFileToSheets(p('monitors.tsv'))[0].rootTopic.children.length, 2);

    const mmd = exportSheets([{ id: '1', title: 'S1', rootTopic: { id: 'r1', title: 'A', children: [] } },
      { id: '2', title: 'S2', rootTopic: { id: 'r2', title: 'B', children: [] } }], 'mermaid');
    assert.equal(mmd.match(/^mindmap$/gm).length, 1);
    assert.ok(!mmd.includes('\n---\n'));
  });

  await test('v2.4.4 Viewers: WebKit canvas cap, Cocoa keys, AltGr, IME, clipboard fallback, UNC chat URIs and banner dismissal', () => {
    const root = new URL('..', import.meta.url);
    for (const rel of ['sidecars/xmind_viewer/ui.html', 'ui/viewer.html']) {
      const html = readFileSync(new URL(rel, root), 'utf8');
      assert.ok(html.includes('16_777_216') && html.includes('if (!ctx)'), rel);
      assert.ok(html.includes('IS_MAC && inInput && e.ctrlKey'), rel);
      assert.ok(html.includes("(e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's'"), rel);
      assert.ok(html.includes("document.execCommand('copy')"), rel);
      assert.ok(html.includes('vscodeUriToFileUri(codeJumpUri(state.filePath))'), rel);
      assert.ok(!html.includes(".replace('vscode://file/', 'file:///')"), rel);
      assert.ok(html.includes('state.dismissedRemoteKey'), rel);
      assert.ok(html.includes('state.compositionEndedAt'), rel);
      assert.ok(html.includes('"Microsoft YaHei"'), rel);
    }
    const bridge = readFileSync(new URL('ui/viewer.html', root), 'utf8');
    assert.ok(!bridge.includes('"file:///"+rawTail'));
    assert.ok(bridge.includes('if(r?.isError)throw'));
    const sidecar = readFileSync(new URL('sidecars/xmind_viewer/main.mjs', root), 'utf8');
    assert.ok(sidecar.includes('isUnsafeDefaultScanDir(p)'));
  });
}
