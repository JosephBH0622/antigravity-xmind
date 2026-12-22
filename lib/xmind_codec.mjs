/**
 * @fileoverview Hardened, zero-dependency .xmind ZIP & format codec (Node.js 20+).
 *
 * v2.0.2 Security & Robustness Hardening:
 * - Safe code-point validation in `unescapeXml` (never throws `RangeError` on out-of-range/surrogate entities)
 *   and illegal XML 1.0 control-character stripping in `escapeXml`.
 * - Prototype-pollution key filtering (`__proto__`, `constructor`, `prototype`) and recursion depth / node count
 *   guards (`MAX_TREE_DEPTH = 100`, `MAX_TOTAL_NODES = 50000`) against stack overflow on pathological inputs.
 * - Cross-platform `atomicWriteFileSync` with Windows `EPERM`/`EBUSY`/`EACCES` retry & `EXDEV` fallback.
 * - Fixed `rehydrateSheetsFromExisting` so user-cleared `href` / `markers` are never resurrected from disk.
 * - Safe URL scheme allowlist (`http:`, `https:`, `mailto:`, `xmind:#...`) via `sanitizeHref`.
 */

import { randomUUID } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve as resolvePath } from 'node:path';
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024;       // 100 MiB compressed archive cap
const MAX_UNCOMPRESSED_BYTES = 150 * 1024 * 1024;  // 150 MiB total extracted cap
const MAX_ENTRIES = 4096;
const MAX_TREE_DEPTH = 100;
const MAX_TOTAL_NODES = 50000;

const DANGEROUS_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function newId() {
  return randomUUID().replace(/-/g, '');
}

/**
 * Expands leading `~` / `~/` to the user's home directory across Linux, macOS, and Windows.
 */
export function expandUserPath(rawPath) {
  const s = String(rawPath || '').trim();
  if (!s) return '';
  if (s === '~') return homedir();
  if (s.startsWith('~/') || s.startsWith('~\\')) {
    return join(homedir(), s.slice(2));
  }
  return s;
}

/**
 * Sanitizes topic hyperlinks to safe schemes (`http:`, `https:`, `mailto:`, `xmind:#topicId`).
 * Rejects `javascript:`, `data:`, `vbscript:`, `file:`, etc.
 */
export function sanitizeHref(rawHref) {
  const s = String(rawHref || '').trim();
  if (!s) return '';
  if (/^xmind:#[A-Za-z0-9_-]+$/i.test(s)) return s;
  try {
    const u = new URL(s);
    const proto = u.protocol.toLowerCase();
    if (proto === 'http:' || proto === 'https:' || proto === 'mailto:') {
      return s;
    }
  } catch {
    // Disallow malformed or dangerous scheme strings
  }
  return '';
}

/**
 * Cross-platform atomic file write with Windows file-lock (`EPERM`/`EBUSY`/`EACCES`) retries and `EXDEV` fallback.
 */
export function atomicWriteFileSync(targetPath, content, encoding = undefined) {
  const resolved = resolvePath(expandUserPath(targetPath));
  const dir = dirname(resolved);
  mkdirSync(dir, { recursive: true });
  const tmpPath = join(dir, `.tmp_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

  try {
    if (Buffer.isBuffer(content)) {
      writeFileSync(tmpPath, content);
    } else {
      writeFileSync(tmpPath, String(content), encoding || 'utf8');
    }

    let lastErr = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        renameSync(tmpPath, resolved);
        return;
      } catch (err) {
        lastErr = err;
        const code = err?.code;
        if (code === 'EXDEV') {
          copyFileSync(tmpPath, resolved);
          try { unlinkSync(tmpPath); } catch {}
          return;
        }
        if ((code === 'EPERM' || code === 'EACCES' || code === 'EBUSY') && attempt < 3) {
          // Brief synchronous spin backoff (5-20ms) for transient Windows AV / indexer locks
          const waitUntil = Date.now() + (attempt + 1) * 8;
          while (Date.now() < waitUntil) { /* spin */ }
          continue;
        }
        break;
      }
    }

    // Final fallback if rename remains blocked by a shared Windows handle
    if (lastErr && ['EPERM', 'EACCES', 'EBUSY'].includes(lastErr.code)) {
      copyFileSync(tmpPath, resolved);
      try { unlinkSync(tmpPath); } catch {}
      return;
    }
    throw lastErr;
  } catch (err) {
    try { unlinkSync(tmpPath); } catch {}
    throw err;
  }
}

function isSafeEntryName(name) {
  if (!name || typeof name !== 'string') return false;
  if (name.includes('\0') || name.startsWith('/') || name.startsWith('\\')) return false;
  if (/^[A-Za-z]:/.test(name)) return false; // Reject Windows drive-prefixed ZIP entries
  const segments = name.split(/[\\/]/);
  return !segments.includes('..');
}

export function readZipEntries(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) {
    throw new Error('Invalid .xmind archive: file is too small or empty.');
  }
  if (buf.length > MAX_ARCHIVE_BYTES) {
    throw new Error(`Archive exceeds maximum allowed size (${MAX_ARCHIVE_BYTES} bytes).`);
  }

  let eocdOffset = -1;
  const minPos = Math.max(0, buf.length - 65558);
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      const commentLen = buf.readUInt16LE(i + 20);
      if (i + 22 + commentLen <= buf.length) {
        eocdOffset = i;
        break;
      }
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid .xmind archive: ZIP End of Central Directory signature not found.');
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  if (totalEntries === 0xffff || cdOffset === 0xffffffff) {
    throw new Error('ZIP64 archives (>4 GiB) are not supported for .xmind mind maps.');
  }
  if (totalEntries > MAX_ENTRIES) {
    throw new Error(`Archive contains too many entries (${totalEntries} > ${MAX_ENTRIES}).`);
  }
  if (cdOffset + cdSize > buf.length) {
    throw new Error('Invalid .xmind archive: Central Directory bounds exceed file size.');
  }

  const entries = new Map();
  let totalExtracted = 0;
  let ptr = cdOffset;

  for (let idx = 0; idx < totalEntries && ptr + 46 <= buf.length; idx++) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) {
      throw new Error('Invalid .xmind archive: corrupted Central Directory entry signature.');
    }
    const flags = buf.readUInt16LE(ptr + 8);
    if ((flags & 0x0001) !== 0) {
      throw new Error('Encrypted/password-protected .xmind archives are not supported.');
    }
    const method = buf.readUInt16LE(ptr + 10);
    const expectedCrc = buf.readUInt32LE(ptr + 16) >>> 0;
    const compSize = buf.readUInt32LE(ptr + 20);
    const uncompSize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localHeaderOffset = buf.readUInt32LE(ptr + 42);

    if (ptr + 46 + nameLen + extraLen + commentLen > buf.length) {
      throw new Error('Invalid .xmind archive: truncated Central Directory entry.');
    }

    const name = buf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    ptr += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/') || !isSafeEntryName(name)) continue;

    if (uncompSize > MAX_UNCOMPRESSED_BYTES || totalExtracted + uncompSize > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('Archive uncompressed size exceeds safety limit.');
    }

    if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Invalid Local File Header for entry "${name}".`);
    }
    const lNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;

    if (dataStart + compSize > buf.length) {
      throw new Error(`Truncated compressed payload for entry "${name}".`);
    }

    const rawSlice = buf.subarray(dataStart, dataStart + compSize);
    let outBuf;
    if (method === 0) {
      outBuf = Buffer.from(rawSlice);
    } else if (method === 8) {
      outBuf = inflateRawSync(rawSlice, { maxOutputLength: MAX_UNCOMPRESSED_BYTES - totalExtracted });
    } else {
      if (name === 'content.json' || name === 'content.xml') {
        throw new Error(`Unsupported ZIP compression method (${method}) in "${name}".`);
      }
      continue;
    }

    totalExtracted += outBuf.length;
    if (totalExtracted > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('Archive uncompressed size exceeds safety limit.');
    }

    if (expectedCrc !== 0) {
      const actualCrc = crc32(outBuf) >>> 0;
      if (actualCrc !== expectedCrc) {
        throw new Error(`CRC-32 checksum mismatch in "${name}".`);
      }
    }

    entries.set(name, outBuf);
  }
  return entries;
}

export function buildZipBuffer(filesMap) {
  const localChunks = [];
  const cdChunks = [];
  let offset = 0;
  let count = 0;

  const now = new Date();
  const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
  const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);

  for (const [name, content] of Object.entries(filesMap)) {
    if (!isSafeEntryName(name) || content === undefined || content === null) continue;
    const nameBuf = Buffer.from(name, 'utf8');
    const rawBuf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    const compBuf = deflateRawSync(rawBuf);
    const sum = crc32(rawBuf) >>> 0;

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(dosTime, 10);
    lh.writeUInt16LE(dosDate, 12);
    lh.writeUInt32LE(sum, 14);
    lh.writeUInt32LE(compBuf.length, 18);
    lh.writeUInt32LE(rawBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);

    localChunks.push(lh, nameBuf, compBuf);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(dosTime, 12);
    cd.writeUInt16LE(dosDate, 14);
    cd.writeUInt32LE(sum, 16);
    cd.writeUInt32LE(compBuf.length, 20);
    cd.writeUInt32LE(rawBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt16LE(0, 38);
    cd.writeUInt32LE(offset, 42);

    cdChunks.push(cd, nameBuf);
    offset += lh.length + nameBuf.length + compBuf.length;
    count++;
  }

  const cdBuf = Buffer.concat(cdChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(count, 8);
  eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, cdBuf, eocd]);
}

function safeCodePointToChar(cp) {
  if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
    return '\uFFFD';
  }
  if (cp < 0x20 && cp !== 0x09 && cp !== 0x0a && cp !== 0x0d) {
    return '';
  }
  return String.fromCodePoint(cp);
}

export function unescapeXml(s) {
  return String(s || '')
    .replace(/&(#[xX][0-9a-fA-F]+|#\d+|lt|gt|quot|apos|amp);/g, (full, entity) => {
      if (entity === 'lt') return '<';
      if (entity === 'gt') return '>';
      if (entity === 'quot') return '"';
      if (entity === 'apos') return "'";
      if (entity === 'amp') return '&';
      if (entity.startsWith('#x') || entity.startsWith('#X')) {
        const hex = entity.slice(2);
        return hex.length > 6 ? '\uFFFD' : safeCodePointToChar(parseInt(hex, 16));
      }
      if (entity.startsWith('#')) {
        const dec = entity.slice(1);
        return dec.length > 7 ? '\uFFFD' : safeCodePointToChar(parseInt(dec, 10));
      }
      return full;
    });
}

export function escapeXml(s) {
  // Strip illegal XML 1.0 control characters so legacy Xmind 8 XML parsers never reject generated content.xml
  return String(s ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const KNOWN_TOPIC_KEYS = new Set([
  'id', 'class', 'title', 'notes', 'labels', 'markers', 'href', 'branch',
  'children', 'collapsed', '_detached', '_extra', '_otherChildren', '_origTitle', '_origNotes',
]);

const KNOWN_SHEET_KEYS = new Set([
  'id', 'class', 'title', 'rootTopic', '_extra',
]);

export function normalizeTopicInput(raw, fallbackTitle = 'Untitled Topic', _state = { depth: 0, count: 0 }) {
  _state.count++;
  if (_state.count > MAX_TOTAL_NODES) {
    throw new Error(`Mind map exceeds maximum supported topic count (${MAX_TOTAL_NODES}).`);
  }
  if (_state.depth > MAX_TREE_DEPTH) {
    return {
      id: newId(),
      title: typeof raw === 'object' && raw?.title ? String(raw.title) : fallbackTitle,
      children: [],
    };
  }

  if (typeof raw === 'string' || typeof raw === 'number') {
    return { id: newId(), title: String(raw), children: [] };
  }
  if (!raw || typeof raw !== 'object') {
    return { id: newId(), title: fallbackTitle, children: [] };
  }

  let rawChildren = [];
  const otherChildren = Object.create(null);
  if (raw._otherChildren && typeof raw._otherChildren === 'object') {
    for (const [ok, ov] of Object.entries(raw._otherChildren)) {
      if (!DANGEROUS_OBJECT_KEYS.has(ok)) otherChildren[ok] = ov;
    }
  }

  if (Array.isArray(raw.children)) {
    rawChildren = raw.children;
  } else if (raw.children && typeof raw.children === 'object') {
    const attached = Array.isArray(raw.children.attached) ? raw.children.attached : [];
    const detached = Array.isArray(raw.children.detached)
      ? raw.children.detached.map((d) => (d && typeof d === 'object' ? { ...d, _detached: true } : d))
      : [];
    rawChildren = [...attached, ...detached];
    for (const [ck, cv] of Object.entries(raw.children)) {
      if (ck !== 'attached' && ck !== 'detached' && !DANGEROUS_OBJECT_KEYS.has(ck)) {
        otherChildren[ck] = cv;
      }
    }
  } else {
    for (const alias of ['topics', 'subtopics', 'nodes', 'items']) {
      if (Array.isArray(raw[alias])) {
        rawChildren = raw[alias];
        break;
      }
    }
  }

  let notes = '';
  if (typeof raw.notes === 'string') {
    notes = raw.notes;
  } else if (typeof raw.note === 'string') {
    notes = raw.note;
  } else if (typeof raw.notes?.plain?.content === 'string') {
    notes = raw.notes.plain.content;
  } else if (typeof raw.notes?.realHTML?.content === 'string') {
    notes = unescapeXml(raw.notes.realHTML.content.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, ''));
  }

  let labels = [];
  if (Array.isArray(raw.labels)) {
    labels = raw.labels.map((x) => String(x).trim()).filter(Boolean);
  } else if (typeof raw.label === 'string' && raw.label.trim()) {
    labels = [raw.label.trim()];
  }

  let markers = [];
  if (Array.isArray(raw.markers)) {
    markers = raw.markers
      .map((m) => (typeof m === 'string' ? m : m?.markerId))
      .filter(Boolean);
  }

  const extra = Object.create(null);
  if (raw._extra && typeof raw._extra === 'object') {
    for (const [ek, ev] of Object.entries(raw._extra)) {
      if (!DANGEROUS_OBJECT_KEYS.has(ek)) extra[ek] = ev;
    }
  }
  for (const [k, v] of Object.entries(raw)) {
    if (
      !DANGEROUS_OBJECT_KEYS.has(k) &&
      !KNOWN_TOPIC_KEYS.has(k) &&
      !['topics', 'subtopics', 'nodes', 'items', 'note', 'label'].includes(k)
    ) {
      extra[k] = v;
    }
  }
  if (raw.notes && typeof raw.notes === 'object') {
    extra._rawNotesObj = raw.notes;
  }

  const titleVal = String(raw.title ?? raw.name ?? raw.text ?? fallbackTitle);
  const cleanNotes = notes.trim();
  const nextState = { depth: _state.depth + 1, count: _state.count };
  const normalizedChildren = [];
  for (const c of rawChildren) {
    normalizedChildren.push(normalizeTopicInput(c, fallbackTitle, nextState));
  }
  _state.count = nextState.count;

  const safeLink = sanitizeHref(raw.href);
  const out = {
    id: String(raw.id || newId()),
    title: titleVal,
    children: normalizedChildren,
  };
  if (cleanNotes) out.notes = cleanNotes;
  if (labels.length) out.labels = labels;
  if (markers.length) out.markers = markers;
  if (safeLink) out.href = safeLink;
  if (raw.collapsed === true || raw.branch === 'folded') out.collapsed = true;
  if (raw._detached === true) out._detached = true;
  if (Object.keys(otherChildren).length > 0) out._otherChildren = otherChildren;
  out._origTitle = raw._origTitle ?? titleVal;
  out._origNotes = raw._origNotes ?? cleanNotes;
  if (Object.keys(extra).length > 0) out._extra = extra;
  return out;
}

function parseLegacyXmlSheets(xmlText) {
  const sheets = [];
  const tokenRe = /<\/?(sheet|topic|title|plain|label)\b([^>]*)>/gi;
  let currentSheet = null;
  const topicStack = [];
  let captureKind = null;
  let captureTarget = null;
  let captureStart = 0;
  let m;

  while ((m = tokenRe.exec(xmlText)) !== null) {
    const full = m[0];
    const tag = m[1].toLowerCase();
    const attrs = m[2] || '';
    const isClose = full.startsWith('</');
    const selfClose = full.endsWith('/>');

    if (tag === 'sheet') {
      if (!isClose) {
        const idMatch = attrs.match(/\bid="([^"]+)"/);
        currentSheet = { id: idMatch ? idMatch[1] : newId(), title: `Sheet ${sheets.length + 1}`, rootTopic: null };
      } else if (currentSheet) {
        if (currentSheet.rootTopic) sheets.push(currentSheet);
        currentSheet = null;
      }
    } else if (tag === 'topic' && currentSheet) {
      if (!isClose) {
        const idMatch = attrs.match(/\bid="([^"]+)"/);
        const branchFolded = /\bbranch="folded"/.test(attrs);
        const hrefMatch = attrs.match(/\bxlink:href="([^"]+)"/);
        const safeLink = hrefMatch ? sanitizeHref(unescapeXml(hrefMatch[1])) : '';
        const node = {
          id: idMatch ? idMatch[1] : newId(),
          title: 'Topic',
          children: [],
          ...(branchFolded ? { collapsed: true } : {}),
          ...(safeLink ? { href: safeLink } : {}),
        };
        if (topicStack.length === 0) {
          currentSheet.rootTopic = node;
        } else if (topicStack.length < MAX_TREE_DEPTH) {
          topicStack[topicStack.length - 1].children.push(node);
        }
        if (!selfClose) topicStack.push(node);
      } else {
        topicStack.pop();
      }
    } else if ((tag === 'title' || tag === 'plain' || tag === 'label') && currentSheet) {
      if (!isClose && !selfClose) {
        captureKind = tag;
        captureTarget = topicStack.length > 0 ? topicStack[topicStack.length - 1] : currentSheet;
        captureStart = tokenRe.lastIndex;
      } else if (isClose && captureKind === tag && captureTarget) {
        const text = unescapeXml(xmlText.slice(captureStart, m.index).replace(/<[^>]+>/g, '')).trim();
        if (text) {
          if (tag === 'title') {
            captureTarget.title = text;
          } else if (tag === 'plain' && topicStack.length > 0) {
            captureTarget.notes = text;
          } else if (tag === 'label' && topicStack.length > 0) {
            captureTarget.labels = captureTarget.labels || [];
            captureTarget.labels.push(text);
          }
        }
        captureKind = null;
        captureTarget = null;
      }
    }
  }
  return sheets;
}

export function countTopicStats(node, depth = 0) {
  if (!node || depth > MAX_TREE_DEPTH + 5) {
    return { total: 0, maxDepth: depth, leafCount: 0 };
  }
  let total = 1;
  let maxDepth = depth;
  let leafCount = !node.children || node.children.length === 0 ? 1 : 0;
  for (const ch of node.children || []) {
    const sub = countTopicStats(ch, depth + 1);
    total += sub.total;
    leafCount += sub.leafCount;
    if (sub.maxDepth > maxDepth) maxDepth = sub.maxDepth;
  }
  return { total, maxDepth, leafCount };
}

export function readXmindFile(filePath) {
  const resolved = resolvePath(expandUserPath(filePath));
  if (!existsSync(resolved)) {
    throw new Error(`Xmind file not found: ${resolved}`);
  }
  const st = statSync(resolved);
  if (!st.isFile()) {
    throw new Error(`Path is not a file: ${resolved}`);
  }
  const buf = readFileSync(resolved);
  const entries = readZipEntries(buf);
  let sheets = [];
  let sourceFormat = 'json';
  const counterState = { depth: 0, count: 0 };

  if (entries.has('content.json')) {
    let parseErr = null;
    try {
      const parsed = JSON.parse(entries.get('content.json').toString('utf8'));
      if (Array.isArray(parsed)) {
        parsed.forEach((s, idx) => {
          if (s && typeof s === 'object' && s.rootTopic) {
            const sheetExtra = Object.create(null);
            for (const [k, v] of Object.entries(s)) {
              if (!KNOWN_SHEET_KEYS.has(k) && !DANGEROUS_OBJECT_KEYS.has(k)) sheetExtra[k] = v;
            }
            counterState.depth = 0;
            sheets.push({
              id: String(s.id || newId()),
              title: String(s.title || `Sheet ${idx + 1}`),
              rootTopic: normalizeTopicInput(s.rootTopic, 'Central Topic', counterState),
              ...(Object.keys(sheetExtra).length > 0 ? { _extra: sheetExtra } : {}),
            });
          }
        });
      }
    } catch (err) {
      parseErr = err;
      sheets = [];
    }
    if (parseErr && /exceeds maximum supported topic count/.test(parseErr.message)) {
      throw parseErr;
    }
  }

  if (sheets.length === 0 && entries.has('content.xml')) {
    sourceFormat = 'xml';
    sheets = parseLegacyXmlSheets(entries.get('content.xml').toString('utf8'));
  }

  if (sheets.length === 0) {
    throw new Error(`Unable to parse mind map content from: ${resolved}`);
  }

  let totalNodes = 0;
  let maxDepth = 0;
  let leafNodes = 0;
  for (const s of sheets) {
    const stInfo = countTopicStats(s.rootTopic, 0);
    totalNodes += stInfo.total;
    leafNodes += stInfo.leafCount;
    if (stInfo.maxDepth > maxDepth) maxDepth = stInfo.maxDepth;
  }

  return {
    sourceFormat,
    fileSize: st.size,
    sheets,
    stats: {
      sheets_count: sheets.length,
      total_nodes: totalNodes,
      leaf_nodes: leafNodes,
      max_depth: maxDepth,
    },
  };
}

function uiTopicToXmindJson(node, depth = 0) {
  const extra = Object.create(null);
  if (node?._extra && typeof node._extra === 'object') {
    for (const [k, v] of Object.entries(node._extra)) {
      if (!DANGEROUS_OBJECT_KEYS.has(k)) extra[k] = v;
    }
  }
  const rawNotesObj = extra._rawNotesObj;
  delete extra._rawNotesObj;

  const titleStr = String(node?.title ?? 'Untitled Topic');
  if (extra.titleUnedited && (node?._origTitle === undefined || titleStr !== node._origTitle)) {
    delete extra.titleUnedited;
  }

  const out = {
    ...extra,
    id: String(node?.id || newId()),
    class: 'topic',
    title: titleStr,
  };

  const cleanNotes = typeof node?.notes === 'string' ? node.notes.trim() : '';
  if (cleanNotes) {
    if (rawNotesObj && node?._origNotes === cleanNotes) {
      out.notes = { ...rawNotesObj, plain: { content: cleanNotes } };
    } else {
      out.notes = { plain: { content: cleanNotes } };
    }
  } else {
    delete out.notes;
  }

  if (Array.isArray(node?.labels)) {
    const clean = node.labels.map((x) => String(x).trim()).filter(Boolean);
    if (clean.length) out.labels = clean;
    else delete out.labels;
  } else {
    delete out.labels;
  }

  if (Array.isArray(node?.markers)) {
    const cleanM = node.markers
      .map((m) => (typeof m === 'string' ? { markerId: m } : m))
      .filter((m) => m && m.markerId);
    if (cleanM.length) out.markers = cleanM;
    else delete out.markers;
  } else {
    delete out.markers;
  }

  const safeLink = sanitizeHref(node?.href);
  if (safeLink) {
    out.href = safeLink;
  } else {
    delete out.href;
  }

  if (node?.collapsed === true) {
    out.branch = 'folded';
  } else if (out.branch === 'folded') {
    delete out.branch;
  }

  const validChildren =
    depth < MAX_TREE_DEPTH && Array.isArray(node?.children)
      ? node.children.filter((c) => c && typeof c === 'object')
      : [];
  const attachedChildren = validChildren.filter((c) => !c._detached).map((c) => uiTopicToXmindJson(c, depth + 1));
  const detachedChildren = validChildren.filter((c) => c._detached).map((c) => uiTopicToXmindJson(c, depth + 1));
  const otherBuckets = node?._otherChildren && typeof node._otherChildren === 'object' ? { ...node._otherChildren } : {};

  const childrenObj = { ...otherBuckets };
  if (attachedChildren.length > 0) childrenObj.attached = attachedChildren;
  if (detachedChildren.length > 0) childrenObj.detached = detachedChildren;

  if (Object.keys(childrenObj).length > 0) {
    out.children = childrenObj;
  } else {
    delete out.children;
  }

  return out;
}

function generateMultiSheetXml(xmindSheets) {
  const ts = String(Date.now());
  const parts = [
    '<?xml version="1.0" encoding="UTF-8" standalone="no"?>',
    `<xmap-content xmlns="urn:xmind:xmap:xmlns:content:2.0" xmlns:fo="http://www.w3.org/1999/XSL/Format" xmlns:svg="http://www.w3.org/2000/svg" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:xlink="http://www.w3.org/1999/xlink" modified-by="Antigravity" timestamp="${ts}" version="2.0">`,
  ];

  function walk(t, isRoot, depth = 0) {
    if (depth > MAX_TREE_DEPTH) return;
    const foldedAttr = t.branch === 'folded' ? ' branch="folded"' : '';
    const hrefAttr = t.href ? ` xlink:href="${escapeXml(t.href)}"` : '';
    parts.push(`<topic id="${escapeXml(t.id)}" modified-by="Antigravity" timestamp="${ts}"${foldedAttr}${hrefAttr}>`);
    parts.push(isRoot ? `<title>${escapeXml(t.title)}</title>` : `<title svg:width="500">${escapeXml(t.title)}</title>`);
    if (t.notes?.plain?.content) {
      parts.push(`<notes><plain>${escapeXml(t.notes.plain.content)}</plain></notes>`);
    }
    if (Array.isArray(t.labels) && t.labels.length > 0) {
      parts.push(`<labels>${t.labels.map((l) => `<label>${escapeXml(l)}</label>`).join('')}</labels>`);
    }
    const attached = t.children?.attached || [];
    const detached = t.children?.detached || [];
    if (attached.length || detached.length) {
      parts.push('<children>');
      if (attached.length) {
        parts.push('<topics type="attached">');
        for (const ch of attached) walk(ch, false, depth + 1);
        parts.push('</topics>');
      }
      if (detached.length) {
        parts.push('<topics type="detached">');
        for (const ch of detached) walk(ch, false, depth + 1);
        parts.push('</topics>');
      }
      parts.push('</children>');
    }
    parts.push('</topic>');
  }

  for (const s of xmindSheets) {
    parts.push(`<sheet id="${escapeXml(s.id)}" modified-by="Antigravity" timestamp="${ts}">`);
    parts.push(`<title>${escapeXml(s.title)}</title>`);
    if (s.rootTopic) walk(s.rootTopic, true, 0);
    parts.push('</sheet>');
  }
  parts.push('</xmap-content>');
  return parts.join('\n');
}

/**
 * Rehydrates ONLY internal underscored metadata (`_extra`, `_otherChildren`, `_origTitle`, `_origNotes`, `_detached`)
 * stripped for UI/LLM transport. Does NOT resurrect `href`, `markers`, `labels`, or `notes` when cleared by the user.
 */
function rehydrateSheetsFromExisting(uiSheets, existingSheets) {
  const oldTopicMeta = new Map();
  const collect = (t) => {
    if (!t || typeof t !== 'object') return;
    if (t.id) {
      oldTopicMeta.set(t.id, {
        _extra: t._extra,
        _detached: t._detached,
        _otherChildren: t._otherChildren,
        _origTitle: t._origTitle,
        _origNotes: t._origNotes,
      });
    }
    (t.children || []).forEach(collect);
  };
  const oldSheetExtras = new Map();
  for (const s of existingSheets || []) {
    if (s?.id && s._extra) oldSheetExtras.set(s.id, s._extra);
    if (s?.rootTopic) collect(s.rootTopic);
  }

  const mergeTopic = (t, depth = 0) => {
    if (!t || typeof t !== 'object' || depth > MAX_TREE_DEPTH) return t;
    const prev = t.id ? oldTopicMeta.get(t.id) : null;
    return {
      ...(prev
        ? {
            ...(prev._extra && !t._extra ? { _extra: prev._extra } : {}),
            ...(prev._detached && t._detached === undefined ? { _detached: true } : {}),
            ...(prev._otherChildren && !t._otherChildren ? { _otherChildren: prev._otherChildren } : {}),
            ...(prev._origTitle !== undefined && t._origTitle === undefined ? { _origTitle: prev._origTitle } : {}),
            ...(prev._origNotes !== undefined && t._origNotes === undefined ? { _origNotes: prev._origNotes } : {}),
          }
        : {}),
      ...t,
      children: Array.isArray(t.children) ? t.children.map((c) => mergeTopic(c, depth + 1)) : undefined,
    };
  };

  return uiSheets.map((s) => ({
    ...(s?.id && oldSheetExtras.has(s.id) && !s._extra ? { _extra: oldSheetExtras.get(s.id) } : {}),
    ...s,
    rootTopic: mergeTopic(s?.rootTopic || s, 0),
  }));
}

export function writeXmindFile(filePath, uiSheets) {
  if (!Array.isArray(uiSheets) || uiSheets.length === 0) {
    throw new Error('At least one sheet is required to write an .xmind file.');
  }

  const resolved = resolvePath(expandUserPath(filePath));
  const preservedEntries = {};
  let existingMeta = {};
  let hydratedInputSheets = uiSheets;

  if (existsSync(resolved)) {
    try {
      const oldBuf = readFileSync(resolved);
      const oldEntries = readZipEntries(oldBuf);
      for (const [entryName, entryBuf] of oldEntries.entries()) {
        if (['content.json', 'content.xml', 'metadata.json', 'manifest.json', 'cache.json', 'Thumbnails/thumbnail.png'].includes(entryName)) {
          if (entryName === 'metadata.json') {
            try { existingMeta = JSON.parse(entryBuf.toString('utf8')) || {}; } catch {}
          }
          continue;
        }
        preservedEntries[entryName] = entryBuf;
      }
      const existingParsed = readXmindFile(resolved);
      hydratedInputSheets = rehydrateSheetsFromExisting(uiSheets, existingParsed.sheets);
    } catch {
      // Overwriting brand-new or non-Xmind target
    }
  }

  const xmindSheets = [];
  let totalNodes = 0;
  let maxDepth = 0;
  const counterState = { depth: 0, count: 0 };

  hydratedInputSheets.forEach((s, idx) => {
    const rawRoot = s?.rootTopic || s;
    if (!rawRoot || typeof rawRoot !== 'object') return;
    counterState.depth = 0;
    const normRoot = normalizeTopicInput(rawRoot, 'Central Topic', counterState);
    const st = countTopicStats(normRoot, 0);
    totalNodes += st.total;
    if (st.maxDepth > maxDepth) maxDepth = st.maxDepth;
    const sheetExtra = s?._extra && typeof s._extra === 'object' ? { ...s._extra } : {};
    xmindSheets.push({
      ...sheetExtra,
      id: String(s?.id || newId()),
      class: 'sheet',
      title: String(s?.title || `Sheet ${idx + 1}`),
      rootTopic: uiTopicToXmindJson(normRoot, 0),
    });
  });

  if (xmindSheets.length === 0) {
    throw new Error('No valid rootTopic found in sheets.');
  }

  const metadata = {
    ...existingMeta,
    creator: { name: 'Antigravity Xmind Plugin', version: '2.0.2' },
    activeSheetId: xmindSheets[0].id,
  };

  const fileEntriesManifest = {
    'content.json': {},
    'content.xml': {},
    'metadata.json': {},
  };
  for (const k of Object.keys(preservedEntries)) {
    fileEntriesManifest[k] = {};
  }
  const manifest = { 'file-entries': fileEntriesManifest };

  const zipBuf = buildZipBuffer({
    'content.json': JSON.stringify(xmindSheets, null, 2),
    'content.xml': generateMultiSheetXml(xmindSheets),
    'metadata.json': JSON.stringify(metadata, null, 2),
    'manifest.json': JSON.stringify(manifest, null, 2),
    ...preservedEntries,
  });

  atomicWriteFileSync(resolved, zipBuf);

  return {
    file_size: zipBuf.length,
    sheets_count: xmindSheets.length,
    total_nodes: totalNodes,
    max_depth: maxDepth,
  };
}

export function stripInternalTopicMeta(node, depth = 0) {
  const out = {
    id: node.id,
    title: node.title,
  };
  if (node.notes) out.notes = node.notes;
  if (node.labels?.length) out.labels = node.labels;
  if (node.markers?.length) out.markers = node.markers;
  if (node.href) out.href = node.href;
  if (node.collapsed) out.collapsed = true;
  if (node._detached) out._detached = true;
  out.children = depth < MAX_TREE_DEPTH ? (node.children || []).map((c) => stripInternalTopicMeta(c, depth + 1)) : [];
  return out;
}
