/**
 * @fileoverview Hardened, zero-dependency .xmind ZIP & format codec (Node.js 20+).
 *
 * v2.2.0 Codec & Multimodal Asset Upgrades:
 * - Layout structure aliases & lossless `structureClass` serialization across JSON and legacy XML.
 * - Curated Xmind Zen themes (`CURATED_THEMES`, `buildXmindTheme`) with lossless custom theme preservation.
 * - First-class `callouts` (`标注气泡`) round-trip across JSON, UI trees, and legacy XML `<topics type="callout">`.
 * - Hardened binary magic-byte & dimension inspection (`inspectRasterImageBuffer`) for local raster image embedding.
 * - Safe code-point validation in `unescapeXml`, illegal XML 1.0 control-character stripping in `escapeXml`,
 *   prototype-pollution filtering, and safe URL scheme allowlisting (`sanitizeHref`).
 */

import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { atomicWriteFileSync, checkVersion, expandUserPath, fileDigest, nextFreePath } from './files.mjs';
import { VERSION } from './interface.mjs';
import { codeJumpUri, groupRange } from './workbook.mjs';
export { atomicWriteFileSync, expandUserPath } from './files.mjs';
import { basename, dirname, extname, isAbsolute, join, resolve as resolvePath, sep } from 'node:path';
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024;       // 100 MiB compressed archive cap
const MAX_UNCOMPRESSED_BYTES = 150 * 1024 * 1024;  // 150 MiB total extracted cap
const MAX_EMBED_IMAGE_BYTES = 15 * 1024 * 1024;    // 15 MiB single embedded raster image cap
const MAX_ENTRIES = 4096;
const MAX_TREE_DEPTH = 100;
const MAX_TOTAL_NODES = 50000;

const DANGEROUS_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const STRUCTURE_CLASS_ALIASES = Object.freeze({
  balanced: 'org.xmind.ui.map.unbalanced',
  unbalanced: 'org.xmind.ui.map.unbalanced',
  map: 'org.xmind.ui.map.unbalanced',
  mindmap: 'org.xmind.ui.map.unbalanced',
  mind_map: 'org.xmind.ui.map.unbalanced',
  'mind-map': 'org.xmind.ui.map.unbalanced',
  logic: 'org.xmind.ui.logic.right',
  logic_right: 'org.xmind.ui.logic.right',
  'logic-right': 'org.xmind.ui.logic.right',
  right: 'org.xmind.ui.logic.right',
  logic_left: 'org.xmind.ui.logic.left',
  'logic-left': 'org.xmind.ui.logic.left',
  org: 'org.xmind.ui.org-chart.down',
  org_down: 'org.xmind.ui.org-chart.down',
  'org-down': 'org.xmind.ui.org-chart.down',
  org_chart: 'org.xmind.ui.org-chart.down',
  'org-chart': 'org.xmind.ui.org-chart.down',
  org_up: 'org.xmind.ui.org-chart.up',
  'org-up': 'org.xmind.ui.org-chart.up',
  fishbone: 'org.xmind.ui.fishbone.leftHeaded',
  fishbone_left: 'org.xmind.ui.fishbone.leftHeaded',
  'fishbone-left': 'org.xmind.ui.fishbone.leftHeaded',
  ishikawa: 'org.xmind.ui.fishbone.leftHeaded',
  fishbone_right: 'org.xmind.ui.fishbone.rightHeaded',
  'fishbone-right': 'org.xmind.ui.fishbone.rightHeaded',
  timeline: 'org.xmind.ui.timeline.horizontal',
  timeline_horizontal: 'org.xmind.ui.timeline.horizontal',
  'timeline-horizontal': 'org.xmind.ui.timeline.horizontal',
  timeline_vertical: 'org.xmind.ui.timeline.vertical',
  'timeline-vertical': 'org.xmind.ui.timeline.vertical',
  treetable: 'org.xmind.ui.treetable',
  tree_table: 'org.xmind.ui.treetable',
  'tree-table': 'org.xmind.ui.treetable',
  matrix: 'org.xmind.ui.treetable',
  spreadsheet: 'org.xmind.ui.treetable',
  tree: 'org.xmind.ui.tree.right',
  tree_right: 'org.xmind.ui.tree.right',
  'tree-right': 'org.xmind.ui.tree.right',
  tree_left: 'org.xmind.ui.tree.left',
  'tree-left': 'org.xmind.ui.tree.left',
  clockwise: 'org.xmind.ui.map.clockwise',
  anticlockwise: 'org.xmind.ui.map.anticlockwise',
  fishbone_ne: 'org.xmind.ui.fishbone.NE.normal',
  fishbone_nw: 'org.xmind.ui.fishbone.NW.normal',
  fishbone_se: 'org.xmind.ui.fishbone.SE.normal',
  fishbone_sw: 'org.xmind.ui.fishbone.SW.normal',
  spreadsheet_column: 'org.xmind.ui.spreadsheet.column',
  brace: 'org.xmind.ui.brace.right',
  brace_right: 'org.xmind.ui.brace.right',
  'brace-right': 'org.xmind.ui.brace.right',
  brace_left: 'org.xmind.ui.brace.left',
  'brace-left': 'org.xmind.ui.brace.left',
});

/**
 * Normalizes shorthand layout aliases or official `org.xmind.ui.*` identifiers to safe Xmind `structureClass` strings.
 */
export function normalizeStructureClass(raw) {
  if (raw === null || raw === undefined) return '';
  const trimmed = String(raw).trim();
  if (!trimmed) return '';
  if (/^org\.xmind\.ui\.[A-Za-z0-9._-]+$/.test(trimmed)) {
    return trimmed;
  }
  return STRUCTURE_CLASS_ALIASES[trimmed.toLowerCase()] || '';
}

export const CURATED_THEMES = Object.freeze({
  classic: Object.freeze({
    name: 'Classic',
    map: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#FFFFFF',
        'multi-line-colors': '#F9423A #F6A04D #F3D321 #00BC7B #486AFF #4D49BE',
        'color-list': '#000229 #1F2766 #52CC83 #4D86DB #99142F #245570',
        'line-tapered': 'none',
      }),
    }),
    centralTopic: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#1E293B',
        'fo:color': '#FFFFFF',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '24pt',
        'fo:font-weight': '600',
        'shape-class': 'org.xmind.topicShape.roundedRect',
        'line-class': 'org.xmind.branchConnection.curve',
        'line-width': '2pt',
        'line-color': '#475569',
      }),
    }),
    mainTopic: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#F1F5F9',
        'fo:color': '#0F172A',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '16pt',
        'fo:font-weight': '500',
        'shape-class': 'org.xmind.topicShape.roundedRect',
        'line-class': 'org.xmind.branchConnection.roundedElbow',
        'line-width': '2pt',
      }),
    }),
    subTopic: Object.freeze({
      properties: Object.freeze({
        'fo:color': '#1E293B',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '13pt',
        'fo:font-weight': '400',
        'shape-class': 'org.xmind.topicShape.underline',
        'line-class': 'org.xmind.branchConnection.roundedElbow',
        'line-width': '1pt',
      }),
    }),
  }),
  business: Object.freeze({
    name: 'Business',
    map: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#F8FAFC',
        'multi-line-colors': '#1D4ED8 #0284C7 #0D9488 #334155 #4F46E5 #0369A1',
        'color-list': '#0F172A #0F3D75 #1D4ED8 #DBEAFE #E2E8F0 #334155',
        'line-tapered': 'none',
      }),
    }),
    centralTopic: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#0F3D75',
        'fo:color': '#FFFFFF',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '24pt',
        'fo:font-weight': '600',
        'shape-class': 'org.xmind.topicShape.roundedRect',
        'line-class': 'org.xmind.branchConnection.roundedElbow',
        'line-width': '2pt',
        'line-color': '#1E40AF',
      }),
    }),
    mainTopic: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#E0ECFF',
        'fo:color': '#0F2942',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '16pt',
        'fo:font-weight': '600',
        'shape-class': 'org.xmind.topicShape.roundedRect',
        'border-line-color': '#2563EB',
        'border-line-width': '1pt',
        'line-class': 'org.xmind.branchConnection.roundedElbow',
        'line-width': '2pt',
      }),
    }),
    subTopic: Object.freeze({
      properties: Object.freeze({
        'fo:color': '#1E293B',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '13pt',
        'fo:font-weight': '400',
        'shape-class': 'org.xmind.topicShape.underline',
        'line-class': 'org.xmind.branchConnection.roundedElbow',
        'line-width': '1pt',
      }),
    }),
  }),
  dark: Object.freeze({
    name: 'Dark',
    map: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#0F172A',
        'multi-line-colors': '#38BDF8 #818CF8 #34D399 #FBBF24 #F472B6 #FB923C',
        'color-list': '#F8FAFC #6366F1 #38BDF8 #1E293B #334155 #94A3B8',
        'line-tapered': 'none',
      }),
    }),
    centralTopic: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#6366F1',
        'fo:color': '#FFFFFF',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '24pt',
        'fo:font-weight': '600',
        'shape-class': 'org.xmind.topicShape.roundedRect',
        'line-class': 'org.xmind.branchConnection.curve',
        'line-width': '2pt',
        'line-color': '#64748B',
      }),
    }),
    mainTopic: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#1E293B',
        'fo:color': '#F8FAFC',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '16pt',
        'fo:font-weight': '500',
        'shape-class': 'org.xmind.topicShape.roundedRect',
        'border-line-color': '#475569',
        'border-line-width': '1pt',
        'line-class': 'org.xmind.branchConnection.roundedElbow',
        'line-width': '2pt',
      }),
    }),
    subTopic: Object.freeze({
      properties: Object.freeze({
        'fo:color': '#E2E8F0',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '13pt',
        'fo:font-weight': '400',
        'shape-class': 'org.xmind.topicShape.underline',
        'line-class': 'org.xmind.branchConnection.roundedElbow',
        'line-width': '1pt',
      }),
    }),
  }),
  morandi: Object.freeze({
    name: 'Morandi',
    map: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#F7F5F0',
        'multi-line-colors': '#6B705C #CB997E #84A59D #A5A58D #B5838D #6D6875',
        'color-list': '#3F4238 #6B705C #CB997E #EDEAE4 #DDBEA9 #A5A58D',
        'line-tapered': 'none',
      }),
    }),
    centralTopic: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#6B705C',
        'fo:color': '#FFFFFF',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '24pt',
        'fo:font-weight': '600',
        'shape-class': 'org.xmind.topicShape.roundedRect',
        'line-class': 'org.xmind.branchConnection.curve',
        'line-width': '2pt',
        'line-color': '#A5A58D',
      }),
    }),
    mainTopic: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#EDEAE4',
        'fo:color': '#3F4238',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '16pt',
        'fo:font-weight': '500',
        'shape-class': 'org.xmind.topicShape.roundedRect',
        'line-class': 'org.xmind.branchConnection.roundedElbow',
        'line-width': '2pt',
      }),
    }),
    subTopic: Object.freeze({
      properties: Object.freeze({
        'fo:color': '#4A4E42',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '13pt',
        'fo:font-weight': '400',
        'shape-class': 'org.xmind.topicShape.underline',
        'line-class': 'org.xmind.branchConnection.roundedElbow',
        'line-width': '1pt',
      }),
    }),
  }),
  rainbow: Object.freeze({
    name: 'Rainbow',
    map: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#FFFFFF',
        'multi-line-colors': '#EF4444 #F97316 #EAB308 #22C55E #06B6D4 #3B82F6 #A855F7',
        'color-list': '#1E1B4B #7C3AED #EC4899 #FAF5FF #E0E7FF #4338CA',
        'line-tapered': 'tapered',
      }),
    }),
    centralTopic: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#7C3AED',
        'fo:color': '#FFFFFF',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '24pt',
        'fo:font-weight': '600',
        'shape-class': 'org.xmind.topicShape.roundedRect',
        'line-class': 'org.xmind.branchConnection.curve',
        'line-width': '3pt',
        'line-color': '#7C3AED',
      }),
    }),
    mainTopic: Object.freeze({
      properties: Object.freeze({
        'svg:fill': '#FAF5FF',
        'fo:color': '#1E1B4B',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '16pt',
        'fo:font-weight': '500',
        'shape-class': 'org.xmind.topicShape.roundedRect',
        'line-class': 'org.xmind.branchConnection.curve',
        'line-width': '2pt',
      }),
    }),
    subTopic: Object.freeze({
      properties: Object.freeze({
        'fo:color': '#1E293B',
        'fo:font-family': 'NeverMind, Inter, system-ui, sans-serif',
        'fo:font-size': '13pt',
        'fo:font-weight': '400',
        'shape-class': 'org.xmind.topicShape.underline',
        'line-class': 'org.xmind.branchConnection.roundedElbow',
        'line-width': '1pt',
      }),
    }),
  }),
});

function sanitizePlainObject(val, depth = 0) {
  if (depth > 32 || val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map((item) => sanitizePlainObject(item, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    if (DANGEROUS_OBJECT_KEYS.has(k)) continue;
    Object.defineProperty(out, k, {
      value: sanitizePlainObject(v, depth + 1),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

/**
 * Builds an Xmind Zen `theme` object from a curated preset name (`'classic'`, `'business'`, `'dark'`, `'morandi'`, `'rainbow'`),
 * preserves custom Xmind Desktop theme objects losslessly (with prototype-pollution key sanitization), or returns `null` when cleared.
 */
export function buildXmindTheme(themeInput) {
  if (themeInput === null || themeInput === undefined) return null;
  if (typeof themeInput === 'object' && !Array.isArray(themeInput)) {
    return sanitizePlainObject(themeInput);
  }
  if (typeof themeInput === 'string') {
    const key = themeInput.trim().toLowerCase();
    if (!key) return null;
    const preset = CURATED_THEMES[key];
    if (!Object.hasOwn(CURATED_THEMES, key)) throw new Error(`Unknown theme: ${themeInput}. Choose ${Object.keys(CURATED_THEMES).join(', ')}, or null to clear.`);
    return {
      id: newId(),
      name: preset.name,
      map: {
        id: newId(),
        properties: { ...preset.map.properties },
      },
      centralTopic: {
        id: newId(),
        properties: { ...preset.centralTopic.properties },
      },
      mainTopic: {
        id: newId(),
        properties: { ...preset.mainTopic.properties },
      },
      subTopic: {
        id: newId(),
        properties: { ...preset.subTopic.properties },
      },
    };
  }
  throw new Error('Invalid theme. Use a preset, a custom theme object or null.');
}

/**
 * Inspects binary magic bytes and intrinsic pixel dimensions of a raster image buffer (PNG, JPEG, GIF, WebP).
 * Rejects non-image files, spoofed extensions, SVGs, and corrupted/zero-dimension headers.
 */
export function inspectRasterImageBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 10) {
    throw new Error('Invalid raster image: buffer is empty or too small (expected PNG, JPEG, GIF, or WebP).');
  }

  // 1. PNG: \x89PNG\r\n\x1a\n -> scan chunks (skipping Apple CgBI preamble if present) until IHDR
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    let chunkOffset = 8;
    for (let step = 0; step < 8 && chunkOffset + 16 <= buf.length; step++) {
      const chunkLen = buf.readUInt32BE(chunkOffset);
      const chunkType = buf.toString('ascii', chunkOffset + 4, chunkOffset + 8);
      if (chunkType === 'IHDR' && chunkLen >= 8 && chunkOffset + 16 <= buf.length) {
        const width = buf.readUInt32BE(chunkOffset + 8);
        const height = buf.readUInt32BE(chunkOffset + 12);
        if (width <= 0 || height <= 0) {
          throw new Error('Invalid PNG image: pixel dimensions must be positive.');
        }
        return { width, height, mime: 'image/png', ext: '.png' };
      }
      chunkOffset += 12 + chunkLen;
    }
    throw new Error('Invalid PNG image: missing IHDR dimension header.');
  }

  // 2. GIF: GIF87a or GIF89a -> little-endian uint16 width at byte 6, height at byte 8
  const sig6 = buf.toString('ascii', 0, 6);
  if (sig6 === 'GIF87a' || sig6 === 'GIF89a') {
    const width = buf.readUInt16LE(6);
    const height = buf.readUInt16LE(8);
    if (width <= 0 || height <= 0) {
      throw new Error('Invalid GIF image: pixel dimensions must be positive.');
    }
    return { width, height, mime: 'image/gif', ext: '.gif' };
  }

  // 3. WebP: RIFF at 0..3 and WEBP at 8..11 -> VP8 / VP8L / VP8X
  if (buf.length >= 25 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunkType = buf.toString('ascii', 12, 16);
    let width = 0;
    let height = 0;
    if (chunkType === 'VP8 ' && buf.length >= 30 && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
      width = buf.readUInt16LE(26) & 0x3fff;
      height = buf.readUInt16LE(28) & 0x3fff;
    } else if (chunkType === 'VP8L' && buf.length >= 25 && buf[20] === 0x2f) {
      const bits = buf.readUInt32LE(21);
      width = (bits & 0x3fff) + 1;
      height = ((bits >>> 14) & 0x3fff) + 1;
    } else if (chunkType === 'VP8X' && buf.length >= 30) {
      width = buf.readUIntLE(24, 3) + 1;
      height = buf.readUIntLE(27, 3) + 1;
    } else {
      throw new Error('Invalid WebP image: unrecognized or truncated VP8/VP8L/VP8X header.');
    }
    if (width <= 0 || height <= 0) {
      throw new Error('Invalid WebP image: pixel dimensions must be positive.');
    }
    return { width, height, mime: 'image/webp', ext: '.webp' };
  }

  // 4. JPEG: FF D8 FF -> walk JPEG segments until SOF marker (0xC0..0xCF excluding 0xC4, 0xC8, 0xCC)
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let ptr = 2;
    while (ptr + 4 <= buf.length) {
      if (buf[ptr] !== 0xff) break;
      while (ptr + 1 < buf.length && buf[ptr + 1] === 0xff) {
        ptr++;
      }
      if (ptr + 1 >= buf.length) break;
      const segOffset = ptr;
      const marker = buf[segOffset + 1];
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS reached before SOF
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        ptr = segOffset + 2;
        continue;
      }
      if (segOffset + 4 > buf.length) break;
      const segLen = buf.readUInt16BE(segOffset + 2);
      if (segLen < 2) break;
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc
      ) {
        if (segOffset + 9 > buf.length) {
          throw new Error('Invalid JPEG image: truncated SOF frame header.');
        }
        const height = buf.readUInt16BE(segOffset + 5);
        const width = buf.readUInt16BE(segOffset + 7);
        if (width <= 0 || height <= 0) {
          throw new Error('Invalid JPEG image: pixel dimensions must be positive.');
        }
        return { width, height, mime: 'image/jpeg', ext: '.jpg' };
      }
      ptr = segOffset + 2 + segLen;
    }
    throw new Error('Invalid JPEG image: missing valid SOF dimension header.');
  }

  throw new Error('Unsupported or invalid raster image format: expected valid PNG, JPEG, GIF, or WebP magic bytes.');
}

export function newId() {
  return randomUUID().replace(/-/g, '');
}

/**
 * Sanitizes topic hyperlinks to safe schemes (`http:`, `https:`, `mailto:`, `xmind:#topicId`, `vscode://file/...`).
 * Rejects `javascript:`, `data:`, `vbscript:`, raw `file:`, etc.
 */
export function sanitizeHref(rawHref) {
  const s = String(rawHref || '').trim();
  if (!s || /[\x00-\x1f\x7f]/.test(s)) return '';
  if (/^xmind:#[A-Za-z0-9_.:-]+$/i.test(s)) return s;
  if (/^xap:resources\//i.test(s)) return sanitizeResourceSrc(s);
  if (/^vscode:\/\/file\/[^\0\r\n<>"'`\\]+$/i.test(s)) {
    const tail = s.slice('vscode://file'.length);
    const withoutLine = tail.replace(/:\d+(?::\d+)?$/, '');
    try {
      const path = decodeURIComponent(withoutLine);
      const segments = path.split(/[\\/]/);
      if (!segments.includes('..') && !segments.includes('.') && !/[\0\r\n]/.test(path)) return s;
    } catch { return ''; }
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
  return sanitizeHref(codeJumpUri(filePath, line, column));
}

function isSafeEntryName(name) {
  if (!name || typeof name !== 'string') return false;
  if (name.includes('\0') || name.startsWith('/') || name.startsWith('\\')) return false;
  if (/^[A-Za-z]:/.test(name)) return false; // Reject Windows drive-prefixed ZIP entries
  const segments = name.split(/[\\/]/);
  return segments.every((seg) => seg !== '..' && seg !== '.') && segments.some(Boolean);
}

const decodeUtf8 = (buf) => buf.toString('utf8').replace(/^\uFEFF/, '');

function resolveArchiveResourceKey(entriesOrObj, requestedKey) {
  if (!requestedKey) return null;
  const has = (k) => (entriesOrObj instanceof Map ? entriesOrObj.has(k) : Object.hasOwn(entriesOrObj, k));
  if (has(requestedKey)) return requestedKey;
  let decoded = requestedKey;
  try { decoded = decodeURIComponent(requestedKey); } catch {}
  if (decoded !== requestedKey && isSafeEntryName(decoded) && has(decoded)) return decoded;
  const targetNfc = decoded.normalize('NFC');
  const keys = entriesOrObj instanceof Map ? entriesOrObj.keys() : Object.keys(entriesOrObj);
  for (const k of keys) {
    let kd = k;
    try { kd = decodeURIComponent(k); } catch {}
    if (kd.normalize('NFC') === targetNfc) return k;
  }
  return null;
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
    let compSize = buf.readUInt32LE(ptr + 20);
    let uncompSize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    let localHeaderOffset = buf.readUInt32LE(ptr + 42);

    if (ptr + 46 + nameLen + extraLen + commentLen > buf.length) {
      throw new Error('Invalid .xmind archive: truncated Central Directory entry.');
    }

    const rawName = buf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    const extraBuf = buf.subarray(ptr + 46 + nameLen, ptr + 46 + nameLen + extraLen);
    ptr += 46 + nameLen + extraLen + commentLen;

    if (uncompSize === 0xffffffff || compSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      let ep = 0;
      while (ep + 4 <= extraBuf.length) {
        const headerId = extraBuf.readUInt16LE(ep);
        const dataSize = extraBuf.readUInt16LE(ep + 2);
        if (ep + 4 + dataSize > extraBuf.length) break;
        if (headerId === 0x0001) {
          let zp = ep + 4;
          if (uncompSize === 0xffffffff && zp + 8 <= ep + 4 + dataSize) {
            const v = extraBuf.readBigUInt64LE(zp);
            if (v > BigInt(MAX_UNCOMPRESSED_BYTES)) throw new Error('Archive uncompressed size exceeds safety limit.');
            uncompSize = Number(v);
            zp += 8;
          }
          if (compSize === 0xffffffff && zp + 8 <= ep + 4 + dataSize) {
            const v = extraBuf.readBigUInt64LE(zp);
            if (v > BigInt(buf.length)) throw new Error('Truncated compressed payload in ZIP64 entry.');
            compSize = Number(v);
            zp += 8;
          }
          if (localHeaderOffset === 0xffffffff && zp + 8 <= ep + 4 + dataSize) {
            const v = extraBuf.readBigUInt64LE(zp);
            if (v > BigInt(buf.length)) throw new Error('Invalid ZIP64 Local File Header offset.');
            localHeaderOffset = Number(v);
          }
          break;
        }
        ep += 4 + dataSize;
      }
    }

    const name = rawName.replace(/\\/g, '/');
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

export function buildZipBuffer(filesMap, { modifiedAt = new Date() } = {}) {
  const localChunks = [];
  const cdChunks = [];
  let offset = 0;
  let count = 0;

  const now = modifiedAt;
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
  'structureClass', 'image', 'boundaries', 'summaries', 'callouts',
  'children', 'collapsed', '_detached', '_extra', '_otherChildren', '_origTitle', '_origNotes',
]);

const KNOWN_SHEET_KEYS = new Set([
  'id', 'class', 'title', 'rootTopic', 'relationships', 'theme', '_extra',
]);

export function sanitizeResourceSrc(rawSrc) {
  const s = String(rawSrc || '').trim().replace(/\\/g, '/');
  if (!s) return '';
  const stripped = s.replace(/^xap:/i, '');
  if (!stripped.startsWith('resources/') || !isSafeEntryName(stripped)) return '';
  return `xap:${stripped}`;
}

export function normalizeRangeString(rawRange, fallbackStart = 0, fallbackEnd = fallbackStart, length, { allowMaster = false } = {}) {
  if (allowMaster && typeof rawRange === 'string' && rawRange.trim().toLowerCase() === 'master') {
    return 'master';
  }
  const [a, b] = groupRange(rawRange, fallbackStart, fallbackEnd, length);
  return `(${a},${b})`;
}

export function normalizeRelationships(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (const r of rawList) {
    if (!r || typeof r !== 'object') continue;
    const end1Id = String(r.end1Id || r.end1 || '').trim();
    const end2Id = String(r.end2Id || r.end2 || '').trim();
    if (!end1Id || !end2Id) throw new Error('Missing relationship endpoint ID.');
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
    const name = raw?.title || raw?.id || String(raw);
    throw new Error(`Mind map exceeds maximum supported depth ${MAX_TREE_DEPTH} (root = 0) at ${[...(_state.path || []), name].join(' > ')}.`);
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
      if (!DANGEROUS_OBJECT_KEYS.has(ok) && ok !== 'callout') otherChildren[ok] = ov;
    }
  }

  let rawSummaryTopics = [];
  let rawCalloutTopics = [];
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
    if (Array.isArray(raw.children.callout)) {
      rawCalloutTopics = raw.children.callout;
    }
    for (const [ck, cv] of Object.entries(raw.children)) {
      if (
        ck !== 'attached' &&
        ck !== 'detached' &&
        ck !== 'summary' &&
        ck !== 'callout' &&
        !DANGEROUS_OBJECT_KEYS.has(ck)
      ) {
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

  function extractNotesString(obj) {
    if (!obj || typeof obj !== 'object') return '';
    if (typeof obj.notes === 'string') return obj.notes;
    if (typeof obj.note === 'string') return obj.note;
    if (typeof obj.notes?.plain?.content === 'string') return obj.notes.plain.content;
    if (typeof obj.notes?.realHTML?.content === 'string') {
      return unescapeXml(
        obj.notes.realHTML.content
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<\/p>/gi, '\n')
          .replace(/<[^>]+>/g, '')
      );
    }
    return '';
  }

  const notes = extractNotesString(raw);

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
      !((raw.image_path || raw.image?.path || raw._pendingImage) && ['width', 'height', 'align'].includes(k)) &&
      ![
        'topics', 'subtopics', 'nodes', 'items', 'note', 'label',
        'code_file', 'code_line', 'code_column',
        'structure_class', 'structure', 'callout',
        'image_path', 'image_width', 'image_height', 'image_align', '_pendingImage',
      ].includes(k)
    ) {
      extra[k] = v;
    }
  }
  if (raw.notes && typeof raw.notes === 'object') {
    extra._rawNotesObj = raw.notes;
  }

  const titleVal = String(raw.title ?? raw.name ?? raw.text ?? fallbackTitle);
  const cleanNotes = notes;
  const nextState = {
    depth: _state.depth + 1, count: _state.count,
    fromArchive: _state.fromArchive, path: [...(_state.path || []), titleVal],
  };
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
      const imgW = Number(raw.image_width ?? raw.image.width);
      const imgH = Number(raw.image_height ?? raw.image.height);
      const imgAlign = raw.image_align ?? raw.image.align;
      if (Number.isFinite(imgW) && imgW > 0) image.width = imgW;
      if (Number.isFinite(imgH) && imgH > 0) image.height = imgH;
      if (typeof imgAlign === 'string' && imgAlign.trim()) image.align = imgAlign.trim();
    }
  }

  const imgObjHasPath = Boolean(raw.image && typeof raw.image === 'object' && raw.image.path);
  const pendingImagePath = _state.fromArchive ? '' : String(
    raw._pendingImage?.path || raw.image_path || (imgObjHasPath ? raw.image.path : '') || ''
  ).trim();
  const pendingImage = pendingImagePath
    ? {
        path: pendingImagePath,
        width: raw._pendingImage?.width ?? raw.image_width ?? raw.width ?? (imgObjHasPath ? raw.image?.width : undefined),
        height: raw._pendingImage?.height ?? raw.image_height ?? raw.height ?? (imgObjHasPath ? raw.image?.height : undefined),
        align: raw._pendingImage?.align ?? raw.image_align ?? raw.align ?? (imgObjHasPath ? raw.image?.align : undefined),
      }
    : null;

  for (const key of ['width', 'height']) {
    const value = pendingImage?.[key];
    if (value != null && (!Number.isFinite(Number(value)) || Number(value) <= 0)) {
      throw new Error(`Invalid image ${key}: ${value}`);
    }
  }
  const rawCalloutsSource = Array.isArray(raw.callouts)
    ? raw.callouts
    : rawCalloutTopics.length > 0
      ? rawCalloutTopics
      : Array.isArray(raw.callout)
        ? raw.callout
        : raw.callout
          ? [raw.callout]
          : [];
  // The wire model exposes only editable fields. Keep desktop extensions,
  // rich text and nested auxiliary topics behind their stable IDs.
  if (!extra._originalParts) {
    const parts = {};
    // Some desktop writers set class only on roots. Do not introduce it on
    // every existing child when saving an otherwise unchanged document.
    if (_state.fromArchive && raw.class !== 'topic') parts.topicClass = raw.class ?? null;
    if (_state.fromArchive && typeof raw.structureClass === 'string' && /^[^\0\r\n<>"']+$/.test(raw.structureClass.trim())) {
      parts.structureClass = raw.structureClass.trim();
    }
    if (raw.markers?.some?.(m => m && typeof m === 'object')) parts.markers = raw.markers;
    if (image) parts.image = raw.image;
    if (raw.boundaries?.length) parts.boundaries = raw.boundaries;
    if (raw.summaries?.length) parts.summaries = raw.summaries;
    if (rawSummaryTopics.length) parts.summaryTopics = rawSummaryTopics;
    if (rawCalloutsSource.length) parts.callouts = rawCalloutsSource;
    if (Object.keys(parts).length) extra._originalParts = parts;
  }
  const callouts = [];
  for (const c of rawCalloutsSource) {
    if (typeof c === 'string' || typeof c === 'number') {
      callouts.push({ id: newId(), title: String(c).trim() || 'Note' });
    } else if (c && typeof c === 'object') {
      const cNotes = extractNotesString(c).trim();
      callouts.push({
        id: String(c.id || newId()),
        title: String(c.title ?? c.text ?? 'Note').trim() || 'Note',
        ...(cNotes ? { notes: cNotes } : {}),
      });
    }
  }

  const requestedStructure = raw.structureClass || raw.structure_class || raw.structure;
  const trimmedReqStruct = typeof requestedStructure === 'string' ? requestedStructure.trim() : '';
  const preservedArchiveStruct =
    trimmedReqStruct && /^[^\0\r\n<>"']+$/.test(trimmedReqStruct) &&
    (_state.fromArchive || extra._originalParts?.structureClass === trimmedReqStruct)
      ? trimmedReqStruct
      : '';
  const normStruct = normalizeStructureClass(requestedStructure) || preservedArchiveStruct;
  if (requestedStructure && !normStruct) throw new Error(`Unknown structure: ${requestedStructure}`);

  let boundaries = [];
  if (Array.isArray(raw.boundaries)) {
    boundaries = raw.boundaries
      .filter((b) => b && typeof b === 'object')
      .map((b) => {
        const item = {
          id: String(b.id || newId()),
          range: normalizeRangeString(b.range, b.start_index, b.end_index, undefined, { allowMaster: true }),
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
  if (normStruct) out.structureClass = normStruct;
  if (image) out.image = image;
  if (pendingImage) out._pendingImage = pendingImage;
  if (boundaries.length) out.boundaries = boundaries;
  if (summaries.length) out.summaries = summaries;
  if (callouts.length) out.callouts = callouts;
  if (raw.collapsed === true || raw.branch === 'folded') out.collapsed = true;
  if (raw.branch && raw.branch !== 'folded') extra.branch = raw.branch;
  if (raw._detached === true) out._detached = true;
  if (Object.keys(otherChildren).length > 0) out._otherChildren = otherChildren;
  out._origTitle = raw._origTitle ?? titleVal;
  out._origNotes = raw._origNotes ?? cleanNotes;
  if (Object.keys(extra).length > 0) out._extra = extra;
  return out;
}

function parseLegacyXmlSheets(rawXmlText) {
  const xmlText = String(rawXmlText || '')
    .replace(/^\uFEFF/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, body) => escapeXml(body));
  const readAttr = (attrs, name) => {
    const m = new RegExp(`(?:^|\\s)${name}=(?:"([^"]*)"|'([^']*)')`, 'i').exec(attrs);
    return m ? (m[1] ?? m[2]) : null;
  };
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
        const idVal = readAttr(attrs, 'id');
        currentSheet = { id: idVal || newId(), title: `Sheet ${sheets.length + 1}`, rootTopic: null, relationships: [] };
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
        const typeVal = readAttr(attrs, 'type');
        if (!selfClose) topicsTypeStack.push(typeVal ? typeVal.toLowerCase() : 'attached');
      } else {
        topicsTypeStack.pop();
      }
    } else if (tag === 'relationship' && currentSheet) {
      if (!isClose) {
        const idVal = readAttr(attrs, 'id');
        const e1 = readAttr(attrs, 'end1');
        const e2 = readAttr(attrs, 'end2');
        if (e1 && e2) {
          currentRel = { id: idVal || newId(), end1Id: e1, end2Id: e2 };
          currentSheet.relationships.push(currentRel);
          if (selfClose) currentRel = null;
        }
      } else {
        currentRel = null;
      }
    } else if (tag === 'boundary' && topicStack.length > 0) {
      if (!isClose) {
        const curTopic = topicStack[topicStack.length - 1];
        const idVal = readAttr(attrs, 'id');
        const rangeVal = readAttr(attrs, 'range');
        const bd = {
          id: idVal || newId(),
          range: normalizeRangeString(rangeVal ? unescapeXml(rangeVal) : '(0, 0)', 0, 0, undefined, { allowMaster: true }),
        };
        curTopic.boundaries = curTopic.boundaries || [];
        curTopic.boundaries.push(bd);
        currentBoundary = selfClose ? null : bd;
      } else {
        currentBoundary = null;
      }
    } else if (tag === 'summary' && topicStack.length > 0 && !isClose) {
      const curTopic = topicStack[topicStack.length - 1];
      const idVal = readAttr(attrs, 'id');
      const rangeVal = readAttr(attrs, 'range');
      const tidVal = readAttr(attrs, 'topic-id');
      curTopic.summaries = curTopic.summaries || [];
      curTopic.summaries.push({
        id: idVal || newId(),
        range: normalizeRangeString(rangeVal ? unescapeXml(rangeVal) : '(0, 0)'),
        topicId: tidVal || newId(),
      });
    } else if (tag === 'marker-ref' && topicStack.length > 0 && !isClose) {
      const midVal = readAttr(attrs, 'marker-id');
      if (midVal) {
        const curTopic = topicStack[topicStack.length - 1];
        curTopic.markers = curTopic.markers || [];
        curTopic.markers.push(unescapeXml(midVal));
      }
    } else if ((tag === 'xhtml:img' || tag === 'img') && topicStack.length > 0 && !isClose) {
      const srcVal = readAttr(attrs, 'xhtml:src') ?? readAttr(attrs, 'src');
      const safeSrc = srcVal ? sanitizeResourceSrc(unescapeXml(srcVal)) : '';
      if (safeSrc) {
        const curTopic = topicStack[topicStack.length - 1];
        curTopic.image = { src: safeSrc };
        const wVal = readAttr(attrs, 'svg:width') ?? readAttr(attrs, 'width');
        const hVal = readAttr(attrs, 'svg:height') ?? readAttr(attrs, 'height');
        const alignVal = readAttr(attrs, 'align');
        if (wVal && /^\d+$/.test(wVal)) curTopic.image.width = Number(wVal);
        if (hVal && /^\d+$/.test(hVal)) curTopic.image.height = Number(hVal);
        if (alignVal && alignVal.trim()) curTopic.image.align = unescapeXml(alignVal).trim();
      }
    } else if (tag === 'topic' && currentSheet) {
      if (!isClose) {
        const idVal = readAttr(attrs, 'id');
        const structVal = readAttr(attrs, 'structure-class');
        const rawStruct = structVal ? unescapeXml(structVal).trim() : '';
        const normStruct = normalizeStructureClass(rawStruct) || (/^[^\0\r\n<>"']+$/.test(rawStruct) ? rawStruct : '');
        const branchFolded = readAttr(attrs, 'branch') === 'folded';
        const hrefVal = readAttr(attrs, 'xlink:href');
        const safeLink = hrefVal ? sanitizeHref(unescapeXml(hrefVal)) : '';
        const curBucket = topicsTypeStack.length > 0 ? topicsTypeStack[topicsTypeStack.length - 1] : 'attached';
        const isCallout = curBucket === 'callout';
        const node = isCallout
          ? {
              id: idVal || newId(),
              title: 'Note',
              ...(!selfClose ? { _isCalloutNode: true } : {}),
            }
          : {
              id: idVal || newId(),
              title: 'Topic',
              children: [],
              ...(normStruct ? { structureClass: normStruct, _extra: { _originalParts: { structureClass: normStruct } } } : {}),
              ...(branchFolded ? { collapsed: true } : {}),
              ...(safeLink ? { href: safeLink } : {}),
              ...(curBucket === 'detached' ? { _detached: true } : {}),
              ...(curBucket === 'summary' ? { _isSummaryNode: true } : {}),
            };
        if (topicStack.length > MAX_TREE_DEPTH && !isCallout && curBucket !== 'summary') {
          throw new Error(`XML exceeds maximum supported depth ${MAX_TREE_DEPTH} at topic ${node.id}.`);
        }
        if (topicStack.length === 0) {
          if (!node.children) node.children = [];
          delete node._isCalloutNode;
          currentSheet.rootTopic = node;
        } else if (isCallout) {
          const parentTopic = topicStack[topicStack.length - 1];
          parentTopic.callouts = parentTopic.callouts || [];
          parentTopic.callouts.push(node);
        } else if (curBucket !== 'summary' && !isCallout) {
          if (topicStack[topicStack.length - 1].children) {
            topicStack[topicStack.length - 1].children.push(node);
          }
        }
        if (!selfClose) topicStack.push(node);
      } else {
        const popped = topicStack.pop();
        if (popped?._isSummaryNode) {
          summaryTitles.set(popped.id, popped.title);
        } else if (popped?._isCalloutNode) {
          delete popped._isCalloutNode;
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

// Keep the validated ZIP snapshot only for callers that will write a derived map.
// Binary data must never travel through the topic tree, MCP payloads or diff clones.
export function readXmindFile(filePath, { retainArchive = false } = {}) {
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
  const counterState = { depth: 0, count: 0, fromArchive: true };

  if (entries.has('content.json')) {
    let parseErr = null;
    try {
      const parsed = JSON.parse(decodeUtf8(entries.get('content.json')));
      if (Array.isArray(parsed)) {
        parsed.forEach((s, idx) => {
          if (s && typeof s === 'object' && s.rootTopic) {
            const sheetExtra = Object.create(null);
            for (const [k, v] of Object.entries(s)) {
              if (!KNOWN_SHEET_KEYS.has(k) && !DANGEROUS_OBJECT_KEYS.has(k)) sheetExtra[k] = v;
            }
            counterState.depth = 0;
            const normRels = normalizeRelationships(s.relationships);
            const sheetTheme =
              s.theme && typeof s.theme === 'object' && !Array.isArray(s.theme)
                ? sanitizePlainObject(s.theme)
                : undefined;
            sheets.push({
              id: String(s.id || newId()),
              title: String(s.title || `Sheet ${idx + 1}`),
              rootTopic: normalizeTopicInput(s.rootTopic, 'Central Topic', counterState),
              ...(normRels.length > 0 ? { relationships: normRels } : {}),
              ...(sheetTheme ? { theme: sheetTheme } : {}),
              ...(Object.keys(sheetExtra).length > 0 ? { _extra: sheetExtra } : {}),
            });
          }
        });
      }
    } catch (err) {
      parseErr = err;
      sheets = [];
    }
    if (parseErr && !(parseErr instanceof SyntaxError)) {
      throw parseErr;
    }
  }

  if (sheets.length === 0 && entries.has('content.xml')) {
    sourceFormat = 'xml';
    sheets = parseLegacyXmlSheets(decodeUtf8(entries.get('content.xml')));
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

  let metadata = {};
  if (entries.has('metadata.json')) {
    try { metadata = JSON.parse(decodeUtf8(entries.get('metadata.json'))) || {}; } catch {}
  }
  const activeSheetIndex = Math.max(0, sheets.findIndex(s => s.id === metadata.activeSheetId));
  const imageDigests = new Map();
  function tagContent(node) {
    if (node.image?.src) {
      const reqKey = node.image.src.slice(4);
      const actualKey = resolveArchiveResourceKey(entries, reqKey) ?? reqKey;
      if (!imageDigests.has(actualKey)) imageDigests.set(actualKey, entries.has(actualKey) ? fileDigest(entries.get(actualKey)) : null);
      Object.defineProperty(node, '_imageDigest', { value: imageDigests.get(actualKey), configurable: true });
    }
    (node.children || []).forEach(tagContent);
  }
  sheets.forEach(s => tagContent(s.rootTopic));
  return {
    sourceFormat,
    fileVersion: fileDigest(buf),
    fileMtime: st.mtimeMs,
    activeSheetIndex,
    fileSize: st.size,
    sheets,
    ...(retainArchive ? { archiveEntries: entries } : {}),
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
  const parts = extra._originalParts || {};
  delete extra._originalParts;
  const byId = (list, id) => list?.find(item => item?.id === id);
  const extensions = (list, id, omit) => {
    const saved = byId(list, id);
    if (!saved) return {};
    return Object.fromEntries(Object.entries(saved).filter(([k]) => !omit.includes(k) && !DANGEROUS_OBJECT_KEYS.has(k)));
  };

  const titleStr = String(node?.title ?? 'Untitled Topic');
  if (extra.titleUnedited && (node?._origTitle === undefined || titleStr !== node._origTitle)) {
    delete extra.titleUnedited;
  }

  if (titleStr !== node?._origTitle) delete extra.attributedTitle;
  const out = {
    ...extra,
    id: String(node?.id || newId()),
    ...(parts.topicClass === null ? {} : { class: parts.topicClass ?? 'topic' }),
    title: titleStr,
  };

  const cleanNotes = typeof node?.notes === 'string' ? node.notes : '';
  if (cleanNotes) {
    if (rawNotesObj && node?._origNotes === cleanNotes) {
      out.notes = rawNotesObj;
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
      .map((m) => (typeof m === 'string' ? (parts.markers?.find(old => old.markerId === m) || { markerId: m }) : m))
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

  const reqStruct = typeof node?.structureClass === 'string' ? node.structureClass.trim() : '';
  const normStruct = normalizeStructureClass(reqStruct) || (parts.structureClass === reqStruct ? reqStruct : '');
  if (normStruct) {
    out.structureClass = normStruct;
  } else {
    delete out.structureClass;
  }

  const safeImgSrc = node?.image && typeof node.image === 'object' ? sanitizeResourceSrc(node.image.src) : '';
  if (safeImgSrc) {
    out.image = parts.image?.src === safeImgSrc ? { ...parts.image } : { src: safeImgSrc };
    delete out.image.path;
    for (const key of ['width', 'height', 'align']) delete out.image[key];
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
        ...extensions(parts.boundaries, b.id, ['title', 'start_index', 'end_index']),
        id: String(b.id || newId()),
        range: normalizeRangeString(b.range, b.start_index, b.end_index, undefined, { allowMaster: true }),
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
        ...extensions(parts.summaries, sm.id, ['title', 'start_index', 'end_index']),
        id: String(sm.id || newId()),
        range: normalizeRangeString(sm.range, sm.start_index, sm.end_index),
        topicId,
      });
      const original = byId(parts.summaryTopics, topicId);
      summaryTopics.push({
        ...original,
        id: topicId,
        class: 'topic',
        title: original?.title?.trim() === sumTitle ? original.title : sumTitle,
      });
      if (original && original.title !== summaryTopics.at(-1).title) {
        delete summaryTopics.at(-1).attributedTitle;
        delete summaryTopics.at(-1).titleUnedited;
      }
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
  delete otherBuckets.callout;

  const childrenObj = { ...otherBuckets };
  // Keep auxiliary topics that predated this editor and have no corresponding
  // summary descriptor. Only deliberately removed descriptors lose their topic.
  for (const topic of parts.summaryTopics || []) {
    if (!parts.summaries?.some(s => s.topicId === topic.id) && !summaryTopics.some(t => t.id === topic.id)) {
      summaryTopics.push(topic);
    }
  }
  if (attachedChildren.length > 0) childrenObj.attached = attachedChildren;
  if (detachedChildren.length > 0) childrenObj.detached = detachedChildren;
  if (summaryTopics.length > 0) childrenObj.summary = summaryTopics;
  if (Array.isArray(node?.callouts) && node.callouts.length > 0) {
    const calloutTopics = node.callouts
      .filter((c) => c && (typeof c === 'object' || typeof c === 'string'))
      .map((c) => {
        if (typeof c === 'string') {
          return { id: newId(), class: 'topic', title: c.trim() || 'Note' };
        }
        const cNotes = typeof c.notes === 'string' ? c.notes.trim() : '';
        const original = byId(parts.callouts, c.id);
        const previous = original ? normalizeTopicInput({ title: original.title, notes: original.notes }) : null;
        const updated = {
          ...extensions(parts.callouts, c.id, ['notes', 'text']),
          id: String(c.id || newId()),
          class: 'topic',
          title: String(c.title ?? 'Note'),
        };
        if (original?.title?.trim() === updated.title) updated.title = original.title;
        if (original && original.title !== updated.title) {
          delete updated.attributedTitle;
          delete updated.titleUnedited;
        }
        if (cNotes) {
          updated.notes = cNotes === previous?.notes && typeof original?.notes === 'object'
            ? original.notes : { plain: { content: cNotes } };
        }
        return updated;
      });
    if (calloutTopics.length > 0) childrenObj.callout = calloutTopics;
  }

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
    const structAttr = t.structureClass ? ` structure-class="${escapeXml(t.structureClass)}"` : '';
    const foldedAttr = t.branch === 'folded' ? ' branch="folded"' : '';
    const hrefAttr = t.href ? ` xlink:href="${escapeXml(t.href)}"` : '';
    parts.push(`<topic id="${escapeXml(t.id)}" modified-by="Antigravity" timestamp="${ts}"${structAttr}${foldedAttr}${hrefAttr}>`);
    parts.push(isRoot ? `<title>${escapeXml(t.title)}</title>` : `<title svg:width="500">${escapeXml(t.title)}</title>`);
    if (t.image?.src) {
      const wAttr = t.image.width ? ` svg:width="${escapeXml(t.image.width)}"` : '';
      const hAttr = t.image.height ? ` svg:height="${escapeXml(t.image.height)}"` : '';
      const alignAttr = t.image.align ? ` align="${escapeXml(t.image.align)}"` : '';
      parts.push(`<xhtml:img xhtml:src="${escapeXml(t.image.src)}"${wAttr}${hAttr}${alignAttr}/>`);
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
    const calloutNodes = t.children?.callout || [];
    const summaryNodes = t.children?.summary || [];
    if (attached.length || detached.length || calloutNodes.length || summaryNodes.length) {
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
      if (calloutNodes.length) {
        parts.push('<topics type="callout">');
        for (const ch of calloutNodes) walk(ch, false, depth + 1);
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
  const oldSheetThemes = new Map();
  for (const s of existingSheets || []) {
    if (s?.id && s._extra) oldSheetExtras.set(s.id, s._extra);
    if (s?.id && Array.isArray(s.relationships)) oldSheetRels.set(s.id, s.relationships);
    if (s?.id && s.theme !== undefined) oldSheetThemes.set(s.id, s.theme);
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

  const mergeRelationships = s => {
    const old = oldSheetRels.get(s.id) || [];
    if (!s.relationships) return old;
    const index = new Map(old.map(r => [r.id, r]));
    return s.relationships.map(r => ({ _extra: index.get(r.id)?._extra, ...r }));
  };
  return uiSheets.map((s) => ({
    ...(s?.id && oldSheetExtras.has(s.id) && !s._extra ? { _extra: oldSheetExtras.get(s.id) } : {}),
    ...(s?.id && oldSheetThemes.has(s.id) && s.theme === undefined ? { theme: oldSheetThemes.get(s.id) } : {}),
    ...s,
    relationships: mergeRelationships(s),
    rootTopic: mergeTopic(s?.rootTopic || s, 0),
  }));
}

// Validate the serialized workbook, including auxiliary topics that are not
// individually editable in the viewer. IDs in reusable styles are not topic IDs.
function validateWorkbook(sheets) {
  const ids = new Set(), topics = new Set(), links = [];
  function register(id) {
    if (!id || typeof id !== 'string' || !id.trim()) throw new Error('An object has an empty ID.');
    if (ids.has(id)) throw new Error(`Duplicate ID in workbook: ${id}`);
    ids.add(id);
  }
  const images = new Set();
  for (const sheet of sheets) {
    register(sheet.id);
    const local = new Set();
    function visit(topic) {
      register(topic.id);
      local.add(topic.id);
      topics.add(topic.id);
      const resource = sanitizeResourceSrc(topic.image?.src);
      if (resource) images.add(resource.slice(4));
      if (/^xmind:#/i.test(topic.href || '')) links.push(topic.href.slice(7));
      const attached = topic.children?.attached || [];
      for (const group of topic.boundaries || []) {
        register(group.id);
        if (group.range !== 'master') groupRange(group.range, 0, 0, attached.length);
      }
      for (const group of topic.summaries || []) {
        register(group.id);
        groupRange(group.range, 0, 0, attached.length);
      }
      for (const key of ['attached', 'detached', 'summary', 'callout']) {
        for (const child of topic.children?.[key] || []) visit(child);
      }
    }
    visit(sheet.rootTopic);
    for (const r of sheet.relationships || []) {
      register(r.id);
      if (r.end1Id === r.end2Id || !local.has(r.end1Id) || !local.has(r.end2Id)) {
        throw new Error(`Invalid relationship endpoints: ${r.end1Id} → ${r.end2Id}`);
      }
    }
  }
  for (const id of links) {
    if (!topics.has(id)) throw new Error(`Unknown internal link target: xmind:#${id}`);
  }
  return images;
}

function oldImageReferences(entries) {
  const images = new Set();
  function visit(t) {
    const src = sanitizeResourceSrc(t?.image?.src);
    if (src) images.add(src.slice(4));
    const groups = Array.isArray(t?.children) ? [t.children] : Object.values(t?.children || {});
    for (const group of groups) if (Array.isArray(group)) group.forEach(visit);
  }
  if (entries?.has('content.json')) {
    try {
      for (const s of JSON.parse(decodeUtf8(entries.get('content.json')))) visit(s.rootTopic);
    } catch { return new Set(); } // In doubt, retain the attachment.
  } else if (entries?.has('content.xml')) {
    for (const s of parseLegacyXmlSheets(decodeUtf8(entries.get('content.xml')))) visit(s.rootTopic);
  }
  return images;
}

export function writeXmindFile(filePath, uiSheets, {
  archiveEntries, expectedVersion, activeSheetId, originalSheets, cleanupUnreferenced = false, dryRun = false,
} = {}) {
  if (!Array.isArray(uiSheets) || uiSheets.length === 0) {
    throw new Error('At least one sheet is required to write an .xmind file.');
  }

  const resolved = resolvePath(expandUserPath(filePath));
  const preservedEntries = Object.create(null);
  let existingMeta = {};
  let hydratedInputSheets = uiSheets;

  // A derived map belongs to its source, even if the output path already holds
  // a different workbook with identical topic IDs or resource names. Only UI
  // saves need to recover metadata stripped from the wire representation.
  if (originalSheets) {
    hydratedInputSheets = rehydrateSheetsFromExisting(uiSheets, originalSheets);
  } else if (!archiveEntries && expectedVersion !== null && existsSync(resolved)) {
    const existing = readXmindFile(resolved, { retainArchive: true });
    if (expectedVersion !== undefined) checkVersion(resolved, expectedVersion, existing.fileVersion);
    expectedVersion = existing.fileVersion;
    archiveEntries = existing.archiveEntries;
    hydratedInputSheets = rehydrateSheetsFromExisting(uiSheets, existing.sheets);
  }
  if (expectedVersion === undefined && !existsSync(resolved)) expectedVersion = null;
  let originalManifest = {};
  if (archiveEntries?.has('manifest.json')) {
    try { originalManifest = JSON.parse(decodeUtf8(archiveEntries.get('manifest.json'))) || {}; } catch {}
  }

  for (const [name, bytes] of archiveEntries ?? []) {
    if (name === 'metadata.json') {
      try { existingMeta = JSON.parse(decodeUtf8(bytes)) || {}; } catch {}
    } else if (!['content.json', 'content.xml', 'manifest.json', 'cache.json', 'Thumbnails/thumbnail.png'].includes(name)) {
      preservedEntries[name] = bytes;
    }
  }

  function ingestPendingImages(node, depth = 0) {
    if (!node || typeof node !== 'object' || depth > MAX_TREE_DEPTH) return;
    if (node._pendingImage && node._pendingImage.path) {
      const pending = node._pendingImage;
      const imgResolved = resolvePath(expandUserPath(pending.path));
      if (!existsSync(imgResolved)) {
        throw new Error(`Embedded image file not found: ${imgResolved}`);
      }
      const imgStat = statSync(imgResolved);
      if (!imgStat.isFile()) {
        throw new Error(`Embedded image path is not a regular file: ${imgResolved}`);
      }
      if (imgStat.size > MAX_EMBED_IMAGE_BYTES) {
        throw new Error(`Embedded image exceeds maximum allowed size (${MAX_EMBED_IMAGE_BYTES} bytes): ${imgResolved}`);
      }
      const imgBuf = readFileSync(imgResolved);
      if (imgBuf.length > MAX_EMBED_IMAGE_BYTES) {
        throw new Error(`Embedded image exceeds maximum allowed size (${MAX_EMBED_IMAGE_BYTES} bytes): ${imgResolved}`);
      }
      const info = inspectRasterImageBuffer(imgBuf);
      const hash = createHash('sha256').update(imgBuf).digest('hex').slice(0, 24);
      const entryName = `resources/${hash}${info.ext}`;
      preservedEntries[entryName] = imgBuf;

      const reqW = Number(pending.width);
      const reqH = Number(pending.height);
      const hasW = Number.isFinite(reqW) && reqW > 0;
      const hasH = Number.isFinite(reqH) && reqH > 0;
      let dispW;
      let dispH;
      if (hasW && hasH) {
        dispW = Math.max(1, Math.round(reqW));
        dispH = Math.max(1, Math.round(reqH));
      } else if (hasW) {
        dispW = Math.max(1, Math.round(reqW));
        dispH = Math.max(1, Math.round(info.height * (dispW / info.width)));
      } else if (hasH) {
        dispH = Math.max(1, Math.round(reqH));
        dispW = Math.max(1, Math.round(info.width * (dispH / info.height)));
      } else {
        dispW = Math.min(360, info.width);
        dispH = Math.max(1, Math.round(info.height * (dispW / info.width)));
      }

      const alignStr = typeof pending.align === 'string' ? pending.align.trim() : '';
      node.image = {
        src: `xap:${entryName}`,
        width: dispW,
        height: dispH,
        ...(alignStr ? { align: alignStr } : {}),
      };
      delete node._pendingImage;
    }
    for (const ch of node.children || []) {
      ingestPendingImages(ch, depth + 1);
    }
  }

  const xmindSheets = [];
  let totalNodes = 0;
  let maxDepth = 0;
  const counterState = { depth: 0, count: 0 };

  hydratedInputSheets.forEach((s, idx) => {
    const rawRoot = s?.rootTopic || s;
    if (!rawRoot || typeof rawRoot !== 'object') throw new Error(`Invalid sheet at index ${idx}.`);
    counterState.depth = 0;
    const normRoot = normalizeTopicInput(rawRoot, 'Central Topic', counterState);
    ingestPendingImages(normRoot, 0);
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
    const builtTheme = buildXmindTheme(s?.theme);
    if (!builtTheme) delete sheetExtra.theme;
    xmindSheets.push({
      ...sheetExtra,
      id: String(s?.id || newId()),
      class: 'sheet',
      title: String(s?.title || `Sheet ${idx + 1}`),
      rootTopic: uiTopicToXmindJson(normRoot, 0),
      ...(serializedRels.length > 0 ? { relationships: serializedRels } : {}),
      ...(builtTheme ? { theme: builtTheme } : {}),
    });
  });

  if (xmindSheets.length === 0) {
    throw new Error('No valid rootTopic found in sheets.');
  }
  // Check after all pending images have been embedded, before touching the output.
  const referencedImages = validateWorkbook(xmindSheets);
  const aliasedOldKeys = new Set();
  for (const name of referencedImages) {
    if (!Object.hasOwn(preservedEntries, name)) {
      const altKey = resolveArchiveResourceKey(preservedEntries, name);
      if (altKey) {
        preservedEntries[name] = preservedEntries[altKey];
        aliasedOldKeys.add(altKey);
      } else {
        throw new Error(`Missing embedded image resource: ${name}. Reattach or remove the image before saving.`);
      }
    }
  }

  // Drop only images known to have lost their last reference. Preserve
  // other attachments, including extension data that also names this file.
  const priorImages = oldImageReferences(archiveEntries);
  for (const k of aliasedOldKeys) priorImages.add(k);
  const usedResources = new Set();
  function collectResourceNames(value) {
    if (typeof value === 'string') {
      const src = sanitizeResourceSrc(value);
      if (src) usedResources.add(src.slice(4));
    } else if (value && typeof value === 'object') {
      Object.values(value).forEach(collectResourceNames);
    }
  }
  collectResourceNames(xmindSheets);
  for (const name of Object.keys(preservedEntries)) {
    const orphan = cleanupUnreferenced === true && name.startsWith('resources/') && IMAGE_MIME_BY_EXT[extname(name).toLowerCase()];
    if ((priorImages.has(name) || orphan) && !usedResources.has(name)) delete preservedEntries[name];
  }

  const chosenId = activeSheetId ?? existingMeta.activeSheetId;
  if (activeSheetId != null && !xmindSheets.some(s => s.id === activeSheetId)) {
    throw new Error(`Unknown active sheet ID: ${activeSheetId}`);
  }
  const metadata = {
    ...existingMeta,
    creator: { name: 'Antigravity Xmind Plugin', version: VERSION },
    activeSheetId: xmindSheets.find(s => s.id === chosenId)?.id || xmindSheets[0].id,
  };

  const fileEntriesManifest = {
    'content.json': {},
    'content.xml': {},
    'metadata.json': {},
  };
  for (const k of Object.keys(preservedEntries)) {
    fileEntriesManifest[k] = originalManifest['file-entries']?.[k] || {};
  }
  const manifest = { ...originalManifest, 'file-entries': fileEntriesManifest };

  const nextEntries = {
    'content.json': JSON.stringify(xmindSheets, null, 2),
    'content.xml': generateMultiSheetXml(xmindSheets),
    'metadata.json': JSON.stringify(metadata, null, 2),
    'manifest.json': JSON.stringify(manifest, null, 2),
    ...preservedEntries,
  };
  const totalSize = Object.values(nextEntries).reduce((total, item) => total + Buffer.byteLength(item), 0);
  if (totalSize > MAX_UNCOMPRESSED_BYTES || Object.keys(nextEntries).length > MAX_ENTRIES) {
    throw new Error('The workbook would exceed the supported archive size or entry count.');
  }
  const zipBuf = buildZipBuffer(nextEntries);
  if (zipBuf.length > MAX_ARCHIVE_BYTES) throw new Error('The workbook exceeds the supported archive size.');
  // A preview must reject the same invalid links, IDs, images and depths as a save.
  if (dryRun) return { sheets_count: xmindSheets.length, total_nodes: totalNodes, max_depth: maxDepth };
  const digest = fileDigest(zipBuf);
  const recovery = atomicWriteFileSync(resolved, zipBuf, undefined, { expectedVersion, workbookDigest: digest });

  return {
    ...(recovery ? { recovery } : {}),
    file_size: zipBuf.length,
    file_version: digest,
    file_mtime: statSync(resolved).mtimeMs,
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
  if (node.structureClass) out.structureClass = node.structureClass;
  if (node.image) out.image = node.image;
  if (node.boundaries?.length) out.boundaries = node.boundaries;
  if (node.summaries?.length) out.summaries = node.summaries;
  if (node.callouts?.length) {
    out.callouts = node.callouts.map((c) => ({
      id: c.id,
      title: c.title,
      ...(c.notes ? { notes: c.notes } : {}),
    }));
  }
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
export function extractXmindImages(filePath, {
  outputDir = null, includeBase64 = false, maxInlineBytes = MAX_EMBED_IMAGE_BYTES,
  maxTotalBytes = 18 * 1024 * 1024, includeUnreferenced = false, workbook,
} = {}) {
  const resolved = resolvePath(expandUserPath(filePath));
  const { sheets, archiveEntries: entries } = workbook || readXmindFile(resolved, { retainArchive: true });

  const refsByEntry = new Map();
  for (let sIdx = 0; sIdx < sheets.length; sIdx++) {
    const s = sheets[sIdx];
    const walk = (node, pathParts) => {
      if (!node) return;
      const curPath = [...pathParts, node.title];
      if (node.image?.src) {
        const rawEntry = node.image.src.replace(/^xap:/i, '');
        const entryName = resolveArchiveResourceKey(entries, rawEntry) ?? rawEntry;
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
      for (const ch of [...(node._extra?._originalParts?.summaryTopics || []), ...(node._extra?._originalParts?.callouts || [])]) {
        if (ch && typeof ch === 'object') walk(normalizeTopicInput(ch, 'Topic', { depth: 0, count: 0, fromArchive: true }), curPath);
      }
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
  let remaining = maxTotalBytes;
  const unreferenced = [];
  const missing = [...refsByEntry.keys()].filter(name => !entries.has(name));
  for (const [entryName, entryBuf] of entries.entries()) {
    if (!entryName.startsWith('resources/') || !isSafeEntryName(entryName)) continue;
    const ext = extname(entryName).toLowerCase();
    let mimeType = IMAGE_MIME_BY_EXT[ext];
    if (!mimeType && !refsByEntry.has(entryName)) continue;
    if (!refsByEntry.has(entryName)) {
      unreferenced.push(entryName);
      if (!includeUnreferenced) continue;
    }
    let reason = '';
    if (mimeType === 'image/svg+xml') reason = 'unsupported_preview';
    else {
      try { mimeType = IMAGE_MIME_BY_EXT[inspectRasterImageBuffer(entryBuf).ext]; }
      catch { reason = 'invalid_raster'; }
    }
    if (!reason && entryBuf.length > maxInlineBytes) reason = 'too_large';
    if (!reason && entryBuf.length > remaining) reason = 'total_limit';

    let extractedPath = null;
    if (resolvedOutDir) {
      const cleanedStem = basename(entryName).replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+$/, '');
      const rawBase = cleanedStem || `image${ext || '.bin'}`;
      let candidate = rawBase;
      let suffix = 1;
      while (usedFilenames.has(candidate.toLowerCase())) {
        const stem = basename(rawBase, ext);
        candidate = `${stem}_${suffix++}${ext}`;
      }
      usedFilenames.add(candidate.toLowerCase());
      extractedPath = nextFreePath(join(resolvedOutDir, candidate));
      if (!extractedPath.startsWith(resolvedOutDir + sep)) {
        throw new Error(`Refusing to extract image outside output directory: ${entryName}`);
      }
      atomicWriteFileSync(extractedPath, entryBuf, undefined, { expectedVersion: null });
    }

    const canInline = includeBase64 && !reason;
    if (canInline) remaining -= entryBuf.length;
    images.push({
      resource_src: `xap:${entryName}`,
      entry_name: entryName,
      mime_type: mimeType || 'application/octet-stream',
      ...(includeBase64 ? { inline_status: reason || 'included' } : {}),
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
    missing_resources: missing,
    unreferenced_resources: unreferenced,
    ...(includeBase64 ? { inline_limits: { per_image: maxInlineBytes, total: maxTotalBytes } } : {}),
    images,
  };
}

/**
 * Returns a map of `xap:resources/...` -> `data:image/...;base64,...` for safe raster thumbnails in the Viewer UI.
 */
export function viewerImages(filePath, workbook, maxInlineBytes = MAX_EMBED_IMAGE_BYTES) {
  const { images, missing_resources, inline_limits } = extractXmindImages(filePath, {
    includeBase64: true, workbook, maxInlineBytes,
  });
  const image_data = {}, image_issues = {};
  for (const image of images) {
    if (image.base64_data) image_data[image.resource_src] = `data:${image.mime_type};base64,${image.base64_data}`;
    else image_issues[image.resource_src] = image.inline_status;
  }
  for (const name of missing_resources) image_issues[`xap:${name}`] = 'missing';
  return { image_data, image_issues, inline_limits };
}

export function getXmindRasterThumbnails(filePath, maxPerImageBytes = MAX_EMBED_IMAGE_BYTES) {
  if (!existsSync(expandUserPath(filePath))) return {};
  return viewerImages(filePath, undefined, maxPerImageBytes).image_data;
}
