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
import { basename, dirname, extname, isAbsolute, join, resolve as resolvePath } from 'node:path';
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
 * Sanitizes topic hyperlinks to safe schemes (`http:`, `https:`, `mailto:`, `xmind:#topicId`, `vscode://file/...`).
 * Rejects `javascript:`, `data:`, `vbscript:`, raw `file:`, etc.
 */
export function sanitizeHref(rawHref) {
  const s = String(rawHref || '').trim();
  if (!s) return '';
  if (/^xmind:#[A-Za-z0-9_-]+$/i.test(s)) return s;
  if (/^vscode:\/\/file\/[^\0\r\n<>"'`]+$/i.test(s)) {
    const tail = s.slice('vscode://file'.length);
    const segments = tail.split(/[\\/]/);
    if (!segments.includes('..')) return s;
    return '';
  }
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
 * Formats an absolute workspace source file path (and optional 1-based line/column) as a safe `vscode://file/...` jump URI.
 */
export function formatCodeJumpHref(filePath, line = null, column = null) {
  const raw = String(filePath || '').trim();
  if (!raw) return '';
  const posix = raw.replace(/\\/g, '/');
  const lead = posix.startsWith('/') ? posix : `/${posix}`;
  let uri = `vscode://file${lead}`;
  const ln = Number(line);
  if (Number.isInteger(ln) && ln > 0) {
    uri += `:${ln}`;
    const col = Number(column);
    if (Number.isInteger(col) && col > 0) uri += `:${col}`;
  }
  return sanitizeHref(uri);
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
  'image', 'boundaries', 'summaries',
  'children', 'collapsed', '_detached', '_extra', '_otherChildren', '_origTitle', '_origNotes',
]);

const KNOWN_SHEET_KEYS = new Set([
  'id', 'class', 'title', 'rootTopic', 'relationships', '_extra',
]);

export function sanitizeResourceSrc(rawSrc) {
  const s = String(rawSrc || '').trim();
  if (!s) return '';
  const stripped = s.replace(/^xap:/i, '');
  if (!stripped.startsWith('resources/') || !isSafeEntryName(stripped)) return '';
  return `xap:${stripped}`;
}

export function normalizeRangeString(rawRange, fallbackStart = 0, fallbackEnd = 0) {
  if (typeof rawRange === 'string') {
    const m = rawRange.trim().match(/^\(?\s*(\d+)\s*,\s*(\d+)\s*\)?$/);
    if (m) {
      const a = Number(m[1]);
      const b = Math.max(a, Number(m[2]));
      return `(${a},${b})`;
    }
  }
  const s = Math.max(0, Number(fallbackStart) || 0);
  const e = Math.max(s, Number(fallbackEnd ?? s) || s);
  return `(${s},${e})`;
}

export function normalizeRelationships(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (const r of rawList) {
    if (!r || typeof r !== 'object') continue;
    const end1Id = String(r.end1Id || r.end1 || '').trim();
    const end2Id = String(r.end2Id || r.end2 || '').trim();
    if (!end1Id || !end2Id) continue;
    const extra = Object.create(null);
    for (const [k, v] of Object.entries(r)) {
      if (!['id', 'class', 'end1Id', 'end2Id', 'end1', 'end2', 'title', '_extra'].includes(k) && !DANGEROUS_OBJECT_KEYS.has(k)) {
        extra[k] = v;
      }
    }
    if (r._extra && typeof r._extra === 'object') {
      for (const [ek, ev] of Object.entries(r._extra)) {
        if (!DANGEROUS_OBJECT_KEYS.has(ek)) extra[ek] = ev;
      }
    }
    const item = {
      id: String(r.id || newId()),
      end1Id,
      end2Id,
    };
    if (r.title && String(r.title).trim()) item.title = String(r.title).trim();
    if (Object.keys(extra).length > 0) item._extra = extra;
    out.push(item);
  }
  return out;
}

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

  let rawSummaryTopics = [];
  if (Array.isArray(raw.children)) {
    rawChildren = raw.children;
  } else if (raw.children && typeof raw.children === 'object') {
    const attached = Array.isArray(raw.children.attached) ? raw.children.attached : [];
    const detached = Array.isArray(raw.children.detached)
      ? raw.children.detached.map((d) => (d && typeof d === 'object' ? { ...d, _detached: true } : d))
      : [];
    rawChildren = [...attached, ...detached];
    if (Array.isArray(raw.children.summary)) {
      rawSummaryTopics = raw.children.summary;
    }
    for (const [ck, cv] of Object.entries(raw.children)) {
      if (ck !== 'attached' && ck !== 'detached' && ck !== 'summary' && !DANGEROUS_OBJECT_KEYS.has(ck)) {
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
      !['topics', 'subtopics', 'nodes', 'items', 'note', 'label', 'code_file', 'code_line', 'code_column'].includes(k)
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

  let image = null;
  if (raw.image && typeof raw.image === 'object') {
    const safeSrc = sanitizeResourceSrc(raw.image.src);
    if (safeSrc) {
      image = { src: safeSrc };
      if (Number.isFinite(Number(raw.image.width)) && Number(raw.image.width) > 0) image.width = Number(raw.image.width);
      if (Number.isFinite(Number(raw.image.height)) && Number(raw.image.height) > 0) image.height = Number(raw.image.height);
      if (typeof raw.image.align === 'string' && raw.image.align.trim()) image.align = raw.image.align.trim();
    }
  }

  let boundaries = [];
  if (Array.isArray(raw.boundaries)) {
    boundaries = raw.boundaries
      .filter((b) => b && typeof b === 'object')
      .map((b) => {
        const item = {
          id: String(b.id || newId()),
          range: normalizeRangeString(b.range, b.start_index, b.end_index),
        };
        if (b.title && String(b.title).trim()) item.title = String(b.title).trim();
        return item;
      });
  }

  let summaries = [];
  if (Array.isArray(raw.summaries)) {
    const sumTopicMap = new Map();
    for (const st of rawSummaryTopics) {
      if (st && typeof st === 'object' && st.id) sumTopicMap.set(String(st.id), st);
    }
    summaries = raw.summaries
      .filter((sm) => sm && typeof sm === 'object')
      .map((sm) => {
        const topicId = String(sm.topicId || newId());
        const linkedTopic = sumTopicMap.get(topicId);
        const title = String(sm.title ?? linkedTopic?.title ?? 'Summary').trim() || 'Summary';
        return {
          id: String(sm.id || newId()),
          range: normalizeRangeString(sm.range, sm.start_index, sm.end_index),
          topicId,
          title,
        };
      });
  }

  const rawHrefCandidate =
    raw.href ||
    (raw.code_file ? formatCodeJumpHref(raw.code_file, raw.code_line, raw.code_column) : '');
  const safeLink = sanitizeHref(rawHrefCandidate);
  const out = {
    id: String(raw.id || newId()),
    title: titleVal,
    children: normalizedChildren,
  };
  if (cleanNotes) out.notes = cleanNotes;
  if (labels.length) out.labels = labels;
  if (markers.length) out.markers = markers;
  if (safeLink) out.href = safeLink;
  if (image) out.image = image;
  if (boundaries.length) out.boundaries = boundaries;
  if (summaries.length) out.summaries = summaries;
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
  const tokenRe = /<\/?(sheet|topics|topic|title|plain|label|marker-ref|boundary|summary|xhtml:img|img|relationship)\b([^>]*)>/gi;
  let currentSheet = null;
  let summaryTitles = new Map();
  const topicStack = [];
  const topicsTypeStack = [];
  let currentRel = null;
  let currentBoundary = null;
  let captureKind = null;
  let captureTarget = null;
  let captureStart = 0;
  let m;

  function resolveSheetSummaries(node) {
    if (!node) return;
    if (Array.isArray(node.summaries)) {
      for (const sm of node.summaries) {
        if (!sm.title) sm.title = summaryTitles.get(sm.topicId) || 'Summary';
      }
    }
    for (const ch of node.children || []) resolveSheetSummaries(ch);
  }

  while ((m = tokenRe.exec(xmlText)) !== null) {
    const full = m[0];
    const tag = m[1].toLowerCase();
    const attrs = m[2] || '';
    const isClose = full.startsWith('</');
    const selfClose = full.endsWith('/>');

    if (tag === 'sheet') {
      if (!isClose) {
        const idMatch = attrs.match(/\bid="([^"]+)"/);
        currentSheet = { id: idMatch ? idMatch[1] : newId(), title: `Sheet ${sheets.length + 1}`, rootTopic: null, relationships: [] };
        summaryTitles = new Map();
      } else if (currentSheet) {
        if (!currentSheet.relationships.length) delete currentSheet.relationships;
        if (currentSheet.rootTopic) {
          resolveSheetSummaries(currentSheet.rootTopic);
          sheets.push(currentSheet);
        }
        currentSheet = null;
      }
    } else if (tag === 'topics' && currentSheet) {
      if (!isClose) {
        const typeMatch = attrs.match(/\btype="([^"]+)"/i);
        if (!selfClose) topicsTypeStack.push(typeMatch ? typeMatch[1].toLowerCase() : 'attached');
      } else {
        topicsTypeStack.pop();
      }
    } else if (tag === 'relationship' && currentSheet) {
      if (!isClose) {
        const idMatch = attrs.match(/\bid="([^"]+)"/);
        const e1 = attrs.match(/\bend1="([^"]+)"/);
        const e2 = attrs.match(/\bend2="([^"]+)"/);
        if (e1 && e2) {
          currentRel = { id: idMatch ? idMatch[1] : newId(), end1Id: e1[1], end2Id: e2[1] };
          currentSheet.relationships.push(currentRel);
          if (selfClose) currentRel = null;
        }
      } else {
        currentRel = null;
      }
    } else if (tag === 'boundary' && topicStack.length > 0) {
      if (!isClose) {
        const curTopic = topicStack[topicStack.length - 1];
        const idMatch = attrs.match(/\bid="([^"]+)"/);
        const rangeMatch = attrs.match(/\brange="([^"]+)"/);
        const bd = {
          id: idMatch ? idMatch[1] : newId(),
          range: normalizeRangeString(rangeMatch ? unescapeXml(rangeMatch[1]) : '(0, 0)'),
        };
        curTopic.boundaries = curTopic.boundaries || [];
        curTopic.boundaries.push(bd);
        currentBoundary = selfClose ? null : bd;
      } else {
        currentBoundary = null;
      }
    } else if (tag === 'summary' && topicStack.length > 0 && !isClose) {
      const curTopic = topicStack[topicStack.length - 1];
      const idMatch = attrs.match(/\bid="([^"]+)"/);
      const rangeMatch = attrs.match(/\brange="([^"]+)"/);
      const tidMatch = attrs.match(/\btopic-id="([^"]+)"/);
      curTopic.summaries = curTopic.summaries || [];
      curTopic.summaries.push({
        id: idMatch ? idMatch[1] : newId(),
        range: normalizeRangeString(rangeMatch ? unescapeXml(rangeMatch[1]) : '(0, 0)'),
        topicId: tidMatch ? tidMatch[1] : newId(),
      });
    } else if (tag === 'marker-ref' && topicStack.length > 0 && !isClose) {
      const midMatch = attrs.match(/\bmarker-id="([^"]+)"/);
      if (midMatch && midMatch[1]) {
        const curTopic = topicStack[topicStack.length - 1];
        curTopic.markers = curTopic.markers || [];
        curTopic.markers.push(unescapeXml(midMatch[1]));
      }
    } else if ((tag === 'xhtml:img' || tag === 'img') && topicStack.length > 0 && !isClose) {
      const srcMatch = attrs.match(/\b(?:xhtml:)?src="([^"]+)"/i);
      const safeSrc = srcMatch ? sanitizeResourceSrc(unescapeXml(srcMatch[1])) : '';
      if (safeSrc) {
        const curTopic = topicStack[topicStack.length - 1];
        curTopic.image = { src: safeSrc };
        const wMatch = attrs.match(/\b(?:svg:)?width="(\d+)"/i);
        const hMatch = attrs.match(/\b(?:svg:)?height="(\d+)"/i);
        if (wMatch) curTopic.image.width = Number(wMatch[1]);
        if (hMatch) curTopic.image.height = Number(hMatch[1]);
      }
    } else if (tag === 'topic' && currentSheet) {
      if (!isClose) {
        const idMatch = attrs.match(/\bid="([^"]+)"/);
        const branchFolded = /\bbranch="folded"/.test(attrs);
        const hrefMatch = attrs.match(/\bxlink:href="([^"]+)"/);
        const safeLink = hrefMatch ? sanitizeHref(unescapeXml(hrefMatch[1])) : '';
        const curBucket = topicsTypeStack.length > 0 ? topicsTypeStack[topicsTypeStack.length - 1] : 'attached';
        const node = {
          id: idMatch ? idMatch[1] : newId(),
          title: 'Topic',
          children: [],
          ...(branchFolded ? { collapsed: true } : {}),
          ...(safeLink ? { href: safeLink } : {}),
          ...(curBucket === 'detached' ? { _detached: true } : {}),
          ...(curBucket === 'summary' ? { _isSummaryNode: true } : {}),
        };
        if (topicStack.length === 0) {
          currentSheet.rootTopic = node;
        } else if (curBucket !== 'summary' && topicStack.length < MAX_TREE_DEPTH) {
          topicStack[topicStack.length - 1].children.push(node);
        }
        if (!selfClose) topicStack.push(node);
      } else {
        const popped = topicStack.pop();
        if (popped?._isSummaryNode) {
          summaryTitles.set(popped.id, popped.title);
        }
      }
    } else if ((tag === 'title' || tag === 'plain' || tag === 'label') && currentSheet) {
      if (!isClose && !selfClose) {
        captureKind = tag;
        captureTarget = currentRel || currentBoundary || (topicStack.length > 0 ? topicStack[topicStack.length - 1] : currentSheet);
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
            const normRels = normalizeRelationships(s.relationships);
            sheets.push({
              id: String(s.id || newId()),
              title: String(s.title || `Sheet ${idx + 1}`),
              rootTopic: normalizeTopicInput(s.rootTopic, 'Central Topic', counterState),
              ...(normRels.length > 0 ? { relationships: normRels } : {}),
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

  const safeImgSrc = node?.image && typeof node.image === 'object' ? sanitizeResourceSrc(node.image.src) : '';
  if (safeImgSrc) {
    out.image = { src: safeImgSrc };
    if (Number.isFinite(Number(node.image.width)) && Number(node.image.width) > 0) out.image.width = Number(node.image.width);
    if (Number.isFinite(Number(node.image.height)) && Number(node.image.height) > 0) out.image.height = Number(node.image.height);
    if (typeof node.image.align === 'string' && node.image.align.trim()) out.image.align = node.image.align.trim();
  } else {
    delete out.image;
  }

  if (Array.isArray(node?.boundaries) && node.boundaries.length > 0) {
    out.boundaries = node.boundaries
      .filter((b) => b && typeof b === 'object')
      .map((b) => ({
        id: String(b.id || newId()),
        range: normalizeRangeString(b.range, b.start_index, b.end_index),
        ...(b.title && String(b.title).trim() ? { title: String(b.title).trim() } : {}),
      }));
  } else {
    delete out.boundaries;
  }

  let summaryTopics = [];
  if (Array.isArray(node?.summaries) && node.summaries.length > 0) {
    out.summaries = [];
    for (const sm of node.summaries) {
      if (!sm || typeof sm !== 'object') continue;
      const topicId = String(sm.topicId || newId());
      const sumTitle = String(sm.title || 'Summary').trim() || 'Summary';
      out.summaries.push({
        id: String(sm.id || newId()),
        range: normalizeRangeString(sm.range, sm.start_index, sm.end_index),
        topicId,
      });
      summaryTopics.push({
        id: topicId,
        class: 'topic',
        title: sumTitle,
      });
    }
  } else {
    delete out.summaries;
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
  delete otherBuckets.summary;

  const childrenObj = { ...otherBuckets };
  if (attachedChildren.length > 0) childrenObj.attached = attachedChildren;
  if (detachedChildren.length > 0) childrenObj.detached = detachedChildren;
  if (summaryTopics.length > 0) childrenObj.summary = summaryTopics;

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
    if (t.image?.src) {
      const wAttr = t.image.width ? ` svg:width="${escapeXml(t.image.width)}"` : '';
      const hAttr = t.image.height ? ` svg:height="${escapeXml(t.image.height)}"` : '';
      parts.push(`<xhtml:img xhtml:src="${escapeXml(t.image.src)}"${wAttr}${hAttr}/>`);
    }
    if (t.notes?.plain?.content) {
      parts.push(`<notes><plain>${escapeXml(t.notes.plain.content)}</plain></notes>`);
    }
    if (Array.isArray(t.labels) && t.labels.length > 0) {
      parts.push(`<labels>${t.labels.map((l) => `<label>${escapeXml(l)}</label>`).join('')}</labels>`);
    }
    if (Array.isArray(t.markers) && t.markers.length > 0) {
      parts.push(
        `<marker-refs>${t.markers
          .map((mk) => (typeof mk === 'string' ? mk : mk?.markerId))
          .filter(Boolean)
          .map((mid) => `<marker-ref marker-id="${escapeXml(mid)}"/>`)
          .join('')}</marker-refs>`
      );
    }
    const attached = t.children?.attached || [];
    const detached = t.children?.detached || [];
    const summaryNodes = t.children?.summary || [];
    if (attached.length || detached.length || summaryNodes.length) {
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
      if (summaryNodes.length) {
        parts.push('<topics type="summary">');
        for (const ch of summaryNodes) walk(ch, false, depth + 1);
        parts.push('</topics>');
      }
      parts.push('</children>');
    }
    if (Array.isArray(t.boundaries) && t.boundaries.length > 0) {
      parts.push('<boundaries>');
      for (const bd of t.boundaries) {
        if (bd.title) {
          parts.push(`<boundary id="${escapeXml(bd.id)}" range="${escapeXml(bd.range)}"><title>${escapeXml(bd.title)}</title></boundary>`);
        } else {
          parts.push(`<boundary id="${escapeXml(bd.id)}" range="${escapeXml(bd.range)}"/>`);
        }
      }
      parts.push('</boundaries>');
    }
    if (Array.isArray(t.summaries) && t.summaries.length > 0) {
      parts.push('<summaries>');
      for (const sm of t.summaries) {
        parts.push(`<summary id="${escapeXml(sm.id)}" range="${escapeXml(sm.range)}" topic-id="${escapeXml(sm.topicId)}"/>`);
      }
      parts.push('</summaries>');
    }
    parts.push('</topic>');
  }

  for (const s of xmindSheets) {
    parts.push(`<sheet id="${escapeXml(s.id)}" modified-by="Antigravity" timestamp="${ts}">`);
    parts.push(`<title>${escapeXml(s.title)}</title>`);
    if (s.rootTopic) walk(s.rootTopic, true, 0);
    if (Array.isArray(s.relationships) && s.relationships.length > 0) {
      parts.push('<relationships>');
      for (const r of s.relationships) {
        if (r.title) {
          parts.push(`<relationship id="${escapeXml(r.id)}" end1="${escapeXml(r.end1Id)}" end2="${escapeXml(r.end2Id)}"><title>${escapeXml(r.title)}</title></relationship>`);
        } else {
          parts.push(`<relationship id="${escapeXml(r.id)}" end1="${escapeXml(r.end1Id)}" end2="${escapeXml(r.end2Id)}"/>`);
        }
      }
      parts.push('</relationships>');
    }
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
  const oldSheetRels = new Map();
  for (const s of existingSheets || []) {
    if (s?.id && s._extra) oldSheetExtras.set(s.id, s._extra);
    if (s?.id && Array.isArray(s.relationships)) oldSheetRels.set(s.id, s.relationships);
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
    ...(s?.id && oldSheetRels.has(s.id) && s.relationships === undefined ? { relationships: oldSheetRels.get(s.id) } : {}),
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
    const normRels = normalizeRelationships(s?.relationships);
    const serializedRels = normRels.map((r) => ({
      ...(r._extra || {}),
      id: r.id,
      class: 'relationship',
      end1Id: r.end1Id,
      end2Id: r.end2Id,
      ...(r.title ? { title: r.title } : {}),
    }));
    if (serializedRels.length === 0) delete sheetExtra.relationships;
    xmindSheets.push({
      ...sheetExtra,
      id: String(s?.id || newId()),
      class: 'sheet',
      title: String(s?.title || `Sheet ${idx + 1}`),
      rootTopic: uiTopicToXmindJson(normRoot, 0),
      ...(serializedRels.length > 0 ? { relationships: serializedRels } : {}),
    });
  });

  if (xmindSheets.length === 0) {
    throw new Error('No valid rootTopic found in sheets.');
  }

  const metadata = {
    ...existingMeta,
    creator: { name: 'Antigravity Xmind Plugin', version: '2.1.1' },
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
  if (node.image) out.image = node.image;
  if (node.boundaries?.length) out.boundaries = node.boundaries;
  if (node.summaries?.length) out.summaries = node.summaries;
  if (node.collapsed) out.collapsed = true;
  if (node._detached) out._detached = true;
  out.children = depth < MAX_TREE_DEPTH ? (node.children || []).map((c) => stripInternalTopicMeta(c, depth + 1)) : [];
  return out;
}

const IMAGE_MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

/**
 * Extracts embedded `resources/*` images from an `.xmind` archive, mapping each image back to its referencing
 * topic(s) and optionally writing files to `outputDir` and/or encoding raster images as base64 for multimodal LLMs.
 */
export function extractXmindImages(filePath, { outputDir = null, includeBase64 = false, maxInlineBytes = 4 * 1024 * 1024 } = {}) {
  const resolved = resolvePath(expandUserPath(filePath));
  const buf = readFileSync(resolved);
  const entries = readZipEntries(buf);
  const { sheets } = readXmindFile(resolved);

  const refsByEntry = new Map();
  for (let sIdx = 0; sIdx < sheets.length; sIdx++) {
    const s = sheets[sIdx];
    const walk = (node, pathParts) => {
      if (!node) return;
      const curPath = [...pathParts, node.title];
      if (node.image?.src) {
        const entryName = node.image.src.replace(/^xap:/i, '');
        if (!refsByEntry.has(entryName)) refsByEntry.set(entryName, []);
        refsByEntry.get(entryName).push({
          sheet_index: sIdx,
          sheet_title: s.title,
          topic_id: node.id,
          topic_title: node.title,
          topic_path: curPath.join(' > '),
          width: node.image.width || null,
          height: node.image.height || null,
        });
      }
      for (const ch of node.children || []) walk(ch, curPath);
    };
    walk(s.rootTopic, []);
  }

  let resolvedOutDir = null;
  if (outputDir && String(outputDir).trim()) {
    resolvedOutDir = resolvePath(expandUserPath(String(outputDir).trim()));
    mkdirSync(resolvedOutDir, { recursive: true });
  }

  const images = [];
  const usedFilenames = new Set();
  for (const [entryName, entryBuf] of entries.entries()) {
    if (!entryName.startsWith('resources/') || !isSafeEntryName(entryName)) continue;
    const ext = extname(entryName).toLowerCase();
    const mimeType = IMAGE_MIME_BY_EXT[ext];
    if (!mimeType) continue;

    let extractedPath = null;
    if (resolvedOutDir) {
      const rawBase = basename(entryName).replace(/[^A-Za-z0-9._-]/g, '_') || `image${ext}`;
      let candidate = rawBase;
      let suffix = 1;
      while (usedFilenames.has(candidate.toLowerCase())) {
        const stem = basename(rawBase, ext);
        candidate = `${stem}_${suffix++}${ext}`;
      }
      usedFilenames.add(candidate.toLowerCase());
      extractedPath = join(resolvedOutDir, candidate);
      atomicWriteFileSync(extractedPath, entryBuf);
    }

    const canInline = includeBase64 && ext !== '.svg' && entryBuf.length <= maxInlineBytes;
    images.push({
      resource_src: `xap:${entryName}`,
      entry_name: entryName,
      mime_type: mimeType,
      byte_size: entryBuf.length,
      extracted_path: extractedPath,
      referenced_by: refsByEntry.get(entryName) || [],
      ...(canInline ? { base64_data: entryBuf.toString('base64') } : {}),
    });
  }

  return {
    file_path: resolved,
    total_images: images.length,
    output_dir: resolvedOutDir,
    images,
  };
}

/**
 * Returns a map of `xap:resources/...` -> `data:image/...;base64,...` for safe raster thumbnails in the Viewer UI.
 */
export function getXmindRasterThumbnails(filePath, maxPerImageBytes = 2 * 1024 * 1024) {
  const out = {};
  try {
    const resolved = resolvePath(expandUserPath(filePath));
    if (!existsSync(resolved)) return out;
    const entries = readZipEntries(readFileSync(resolved));
    for (const [entryName, entryBuf] of entries.entries()) {
      if (!entryName.startsWith('resources/') || !isSafeEntryName(entryName)) continue;
      if (entryBuf.length > maxPerImageBytes) continue;
      const ext = extname(entryName).toLowerCase();
      const mime = IMAGE_MIME_BY_EXT[ext];
      if (!mime || ext === '.svg') continue; // Exclude SVG data URIs for strict defense-in-depth
      out[`xap:${entryName}`] = `data:${mime};base64,${entryBuf.toString('base64')}`;
    }
  } catch {
    // Non-fatal thumbnail preview fallback
  }
  return out;
}
