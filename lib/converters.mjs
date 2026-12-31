/**
 * @fileoverview Zero-dependency multi-format document ↔ Xmind converters (`v2.2.0`).
 *
 * Inbound (`convertFileToSheets`):
 *   - Markdown (`.md`, `.markdown`): `#`–`######` headings + nested lists + `>` blockquotes as notes + safe local relative images
 *   - Plain Text (`.txt`, `.text`): Tab / space indented outlines
 *   - HTML (`.html`, `.htm`): `<h1>`–`<h6>` headings + `<ul>`/`<ol>`/`<li>` lists + safe local relative `<img>`
 *   - CSV / TSV (`.csv`, `.tsv`): Smart QA test-case re-hydration, Hierarchy export re-hydration, or generic column prefix grouping
 *   - Word (`.docx`): Pure-Node OOXML (`word/document.xml`) heading styles & list levels
 *   - Excel (`.xlsx`): Pure-Node OOXML (`xl/sharedStrings.xml` + `xl/worksheets/sheet*.xml`) multi-sheet converter
 *   - OPML 2.0 (`.opml`): Nested outlines, notes, Mubu `_mubu_text`, priorities, completion, links, categories, collapse state
 *   - FreeMind / Freeplane (`.mm`): `<node>`, `<icon>`, `<arrowlink>`, `<richcontent TYPE="NOTE">`
 *   - Obsidian JSON Canvas 1.0 (`.canvas`): Cards, links, files, BFS spanning tree, spatial group clustering & boundaries, cross-edges
 *
 * Outbound (`exportSheets` & `exportSheetsToXlsxBuffer`):
 *   - Markdown (`md` / `markdown`)
 *   - Mermaid Mindmap (`mermaid` / `mmd`)
 *   - Clean JSON (`json`)
 *   - OPML 2.0 (`opml`)
 *   - FreeMind 1.0.1 (`mm` / `freemind`)
 *   - Obsidian JSON Canvas 1.0 (`canvas` / `jsoncanvas`)
 *   - Action Checklist Markdown (`tasks_md` / `tasks`)
 *   - TestLink XML (`testlink_xml` / `testlink`)
 *   - ZenTao CSV (`zentao_csv`)
 *   - Excel `.xlsx`: `hierarchy`, `testcase` (generic), `metersphere`, `tapd`
 */

import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative, resolve as resolvePath, sep } from 'node:path';
import {
  buildZipBuffer,
  escapeXml,
  newId,
  readZipEntries,
  sanitizeHref,
  stripInternalTopicMeta,
  unescapeXml,
} from './xmind_codec.mjs';

const LOCAL_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);

// Decode every entity in a single pass so `&#38;lt;` stays the literal text `&lt;`.
function decodeXmlText(str) {
  if (!str) return '';
  return String(str).replace(/&(?:#(\d{1,8})|#[xX]([0-9a-fA-F]{1,7})|(nbsp|lt|gt|quot|apos|amp));/gi, (full, dec, hex, name) => {
    if (name !== undefined) {
      return ({ nbsp: ' ', lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[name.toLowerCase()];
    }
    const code = dec !== undefined ? parseInt(dec, 10) : parseInt(hex, 16);
    if (!Number.isFinite(code) || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '\uFFFD';
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) return '';
    return String.fromCodePoint(code);
  }).replace(/\r\n?/g, '\n');
}

const XML_ILLEGAL_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g;
const stripXmlIllegal = (s) => String(s ?? '').replace(XML_ILLEGAL_RE, '').replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD');

// Find `![alt](target)` / `[text](target)` with balanced parentheses in the target,
// so `image (1).png` and `C:/Program Files (x86)/a.ts` survive.
function scanMarkdownLinks(str, { images = true } = {}) {
  const out = [];
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    const isImage = s[i] === '!' && s[i + 1] === '[';
    if (images ? !isImage : (s[i] !== '[' || s[i - 1] === '!')) continue;
    const open = isImage ? i + 1 : i;
    let depth = 0, close = -1;
    for (let j = open; j < s.length; j++) {
      if (s[j] === '\\') { j++; continue; }
      if (s[j] === '[') depth++;
      else if (s[j] === ']' && --depth === 0) { close = j; break; }
    }
    if (close < 0 || s[close + 1] !== '(') continue;
    let end = -1;
    if (s[close + 2] === '<') {
      const gt = s.indexOf('>', close + 3);
      if (gt >= 0) {
        const rp = s.indexOf(')', gt);
        if (rp >= 0 && /^\s*(?:"[^"]*"|'[^']*')?\s*$/.test(s.slice(gt + 1, rp))) end = rp;
      }
    } else {
      let pd = 0;
      for (let j = close + 2; j < s.length; j++) {
        if (s[j] === '\\') { j++; continue; }
        if (s[j] === '(') pd++;
        else if (s[j] === ')') {
          if (pd === 0) { end = j; break; }
          pd--;
        }
      }
    }
    if (end < 0) continue;
    out.push({ full: s.slice(i, end + 1), text: s.slice(open + 1, close), target: s.slice(close + 2, end), index: i });
    i = end;
  }
  return out;
}

function escapeXmlAttr(str) {
  return escapeXml(String(str ?? ''))
    .replace(/\r\n/g, '\n')
    .replace(/\n/g, '&#10;')
    .replace(/\r/g, '&#13;');
}

function safeDecodeUri(str) {
  const raw = String(str ?? '');
  try {
    return decodeURIComponent(raw);
  } catch {
    try {
      return decodeURIComponent(raw.replace(/%(?![0-9a-fA-F]{2})/g, '%25'));
    } catch {
      return raw;
    }
  }
}

function stripHtmlToText(html) {
  if (!html) return '';
  const withoutHeadStyle = String(html)
    .replace(/<head\b[\s\S]*?<\/head>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '');
  const withBreaks = withoutHeadStyle
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6]|blockquote)>/gi, '\n');
  const stripped = withBreaks.replace(/<[^>]+>/g, '');
  return decodeXmlText(stripped)
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, '').replace(/^[ \t]+/g, (m) => m))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function getMarkerIds(node) {
  return (node?.markers || [])
    .map((m) => String(typeof m === 'string' ? m : m?.markerId || '').trim())
    .filter(Boolean);
}

/**
 * Resolves a relative image reference safely inside `baseDir`, blocking remote schemes
 * and `../` path traversal outside `baseDir`.
 */
export function resolveSafeLocalImage(rawRef, baseDir) {
  if (!baseDir || !rawRef) return null;
  let ref = String(rawRef).trim();
  if (!ref) return null;

  // Strip angle-bracketed Markdown target `<path with spaces.png>` + optional Markdown title `"title"`
  if (ref.startsWith('<')) {
    const closeIdx = ref.indexOf('>');
    if (closeIdx === -1) return null;
    ref = ref.slice(1, closeIdx).trim();
  } else {
    ref = ref.replace(/\s+(?:"[^"]*"|'[^']*'|\([^)]*\))\s*$/, '').trim();
  }
  if (!ref) return null;

  // Ignore remote URLs, data URIs, Xmind xap: resources, absolute paths and any URI scheme
  if (/^(?:https?:|data:|xap:|\/\/|\\\\|[a-z][a-z0-9+.-]*:)/i.test(ref)) {
    return null;
  }

  // Strip query string and hash fragment; accept Windows-style separators on every OS.
  ref = ref.split(/[?#]/)[0].trim().replace(/\\/g, '/');
  if (!ref || ref.startsWith('/')) return null;

  const ext = extname(ref).toLowerCase();
  if (!LOCAL_IMAGE_EXTS.has(ext)) return null;

  const rootBase = resolvePath(String(baseDir));
  const realpath = typeof realpathSync.native === 'function' ? realpathSync.native : realpathSync;
  let realBase;
  try { realBase = realpath(rootBase); } catch { return null; }
  // path.relative handles drive roots (`D:\`), `/` and case-insensitive Windows paths.
  const within = (base, candidate) => {
    const rel = relative(base, candidate);
    return rel === '' || (!isAbsolute(rel) && rel.split(/[\\/]/)[0] !== '..');
  };
  const locateExisting = (relRef) => {
    if (!within(rootBase, resolvePath(rootBase, relRef))) return null;
    let cur = rootBase;
    for (const seg of relRef.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') { cur = dirname(cur); continue; }
      let next = join(cur, seg);
      if (!existsSync(next)) {
        // APFS / HFS+ may store NFD names; match each component Unicode-insensitively.
        try {
          const hit = readdirSync(cur).find((name) => name.normalize('NFC') === seg.normalize('NFC'));
          if (!hit) return null;
          next = join(cur, hit);
        } catch { return null; }
      }
      cur = next;
    }
    try {
      const real = realpath(cur);
      if (!within(realBase, real) || !statSync(real).isFile()) return null;
    } catch { return null; }
    return cur;
  };

  const resolved = locateExisting(ref);
  if (resolved) return resolved;

  const decodedRef = safeDecodeUri(ref);
  if (decodedRef !== ref) {
    const decodedExt = extname(decodedRef).toLowerCase();
    if (!LOCAL_IMAGE_EXTS.has(decodedExt)) return null;
    const resolvedDecoded = locateExisting(decodedRef.replace(/\\/g, '/'));
    if (resolvedDecoded) return resolvedDecoded;
  }
  return null;
}

function cleanInlineMarkdown(text) {
  return String(text || '')
    .replace(/^\s*\[[ xX]\]\s+/, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

function matchStandaloneImage(line) {
  const trimmed = String(line || '').trim();
  const [hit] = scanMarkdownLinks(trimmed, { images: true });
  return hit && hit.index === 0 && hit.full.length === trimmed.length ? [hit.full, hit.text, hit.target] : null;
}

function extractMarkdownTitleAndImage(rawText, baseDir) {
  const str = String(rawText || '');
  if (!baseDir || !str.includes('![')) {
    return { title: cleanInlineMarkdown(str), imagePath: null };
  }
  let resolvedImgPath = null;
  let matchedAlt = '';
  let matchedStem = '';
  let stripped = '';
  let last = 0;
  for (const hit of scanMarkdownLinks(str, { images: true })) {
    const resolved = resolveSafeLocalImage(hit.target, baseDir);
    stripped += str.slice(last, hit.index);
    if (resolved) {
      if (!resolvedImgPath) {
        resolvedImgPath = resolved;
        matchedAlt = String(hit.text || '').trim();
        matchedStem = basename(resolved, extname(resolved));
      }
    } else {
      stripped += hit.full;
    }
    last = hit.index + hit.full.length;
  }
  stripped += str.slice(last);

  if (!resolvedImgPath) {
    return { title: cleanInlineMarkdown(str), imagePath: null };
  }
  const cleanedText = cleanInlineMarkdown(stripped);
  const finalTitle = cleanedText || cleanInlineMarkdown(matchedAlt) || matchedStem || 'Image';
  return { title: finalTitle, imagePath: resolvedImgPath };
}

// Markdown comments retain IDs and non-visual attributes. Never interpret
// metadata as topic input (in particular, it cannot provide a local file path).
function mdAttributes(node, source) {
  const task = source.match(/^\s*\[([ xX])\]\s+/);
  if (task) node.markers = [task[1].toLowerCase() === 'x' ? 'task-done' : 'task-start'];
  const [hit] = scanMarkdownLinks(source, { images: false });
  if (hit) {
    const target = hit.target.trim().replace(/^<([^>]*)>.*$/, '$1').replace(/\s+(?:"[^"]*"|'[^']*')$/, '').trim();
    const safe = sanitizeHref(target);
    if (safe) {
      node.href = safe;
      node.title = node.title.replace(cleanInlineMarkdown(hit.full), hit.text).replace(hit.full, hit.text);
    }
  }
}

function metadataToken(value) {
  return encodeURIComponent(JSON.stringify(value)).replaceAll('-', '%2D');
}
function parseToken(token) {
  try { return JSON.parse(decodeURIComponent(token)); }
  catch { throw new Error('Invalid Xmind outline metadata.'); }
}

export function parseMarkdownToTopic(mdText, fallbackRootTitle = 'Mind Map', options = {}) {
  const { baseDir = null } = options || {};
  // Strip optional leading YAML frontmatter (`---\n...\n---`) so frontmatter tags/lists do not pollute the mind map
  const withoutFrontmatter = String(mdText || '')
    .replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
  const lines = withoutFrontmatter.replace(/\r\n?/g, '\n').split('\n');

  // Count non-codeblock `# H1` headings: only promote `# H1` to central root if there is a single `# H1`
  let h1Count = 0;
  let scanCode = false;
  for (const l of lines) {
    if (l.trim().startsWith('```')) { scanCode = !scanCode; continue; }
    if (!scanCode && /^\s*#\s+.+$/.test(l)) h1Count++;
  }

  let rootTitle = null;
  const root = { id: newId(), title: fallbackRootTitle, children: [] };

  const stack = [{ level: 0, node: root }];
  let currentHeadingLevel = 1;
  let inCodeBlock = false;
  let lastCreatedNode = root;
  let canAttachStandaloneImgToLast = false;

  function attachAtLevel(level, title, imagePath = null) {
    const node = {
      id: newId(),
      title: cleanInlineMarkdown(title) || 'Topic',
      ...(imagePath ? { image_path: imagePath } : {}),
      children: [],
    };
    while (stack.length > 1 && stack[stack.length - 1].level >= level) {
      stack.pop();
    }
    stack[stack.length - 1].node.children.push(node);
    stack.push({ level, node });
    lastCreatedNode = node;
    return node;
  }

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      canAttachStandaloneImgToLast = false;
      continue;
    }
    if (inCodeBlock || !trimmed || /^---+$/.test(trimmed)) continue;

    const meta = trimmed.match(/^<!-- xmind-topic (\S+) -->$/);
    if (meta && lastCreatedNode) {
      const saved = parseToken(meta[1]);
      if (typeof saved.id === 'string') lastCreatedNode.id = saved.id;
      for (const field of ['labels', 'markers']) {
        if (Array.isArray(saved[field]) && saved[field].every(item => typeof item === 'string')) {
          const values = saved[field];
          if (field === 'markers' && lastCreatedNode.markers?.length) {
            const checked = lastCreatedNode.markers.includes('task-done');
            if (checked !== values.includes('task-done')) {
              lastCreatedNode.markers.push(...values.filter(m => !m.startsWith('task-')));
              continue;
            }
          }
          lastCreatedNode[field] = values;
        }
      }
      if (saved.collapsed === true) lastCreatedNode.collapsed = true;
      if (saved.detached === true) lastCreatedNode._detached = true;
      if (saved.href && sanitizeHref(saved.href)) lastCreatedNode.href = sanitizeHref(saved.href);
      if (typeof saved.multiline === 'string' && saved.multiline.replace(/\r\n?|\n/g, '<br>') === lastCreatedNode.title) {
        lastCreatedNode.title = saved.multiline;
      }
      continue;
    }
    const standaloneImgMatch = matchStandaloneImage(rawLine);
    if (standaloneImgMatch) {
      const alt = standaloneImgMatch[1].trim();
      const target = standaloneImgMatch[2].trim();
      const resolvedImg = resolveSafeLocalImage(target, baseDir);
      if (resolvedImg) {
        if (canAttachStandaloneImgToLast && lastCreatedNode && !lastCreatedNode.image_path) {
          lastCreatedNode.image_path = resolvedImg;
        } else {
          const stem = basename(resolvedImg, extname(resolvedImg));
          attachAtLevel(currentHeadingLevel + 10, cleanInlineMarkdown(alt) || stem || 'Image', resolvedImg);
        }
      }
      canAttachStandaloneImgToLast = false;
      continue;
    }

    const headingMatch = rawLine.match(/^\s*(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const hLevel = headingMatch[1].length;
      const { title: hText, imagePath } = extractMarkdownTitleAndImage(headingMatch[2], baseDir);
      if (hLevel === 1 && h1Count === 1 && rootTitle === null && root.children.length === 0) {
        rootTitle = hText;
        root.title = hText;
        if (imagePath) root.image_path = imagePath;
        stack.length = 1;
        currentHeadingLevel = 1;
        lastCreatedNode = root;
      } else {
        const effLevel = rootTitle !== null ? Math.max(1, hLevel - 1) : hLevel;
        currentHeadingLevel = effLevel;
        attachAtLevel(currentHeadingLevel, hText, imagePath);
      }
      mdAttributes(lastCreatedNode, headingMatch[2]);
      canAttachStandaloneImgToLast = true;
      continue;
    }

    const blockquoteMatch = rawLine.match(/^\s*>\s?(.*)$/);
    if (blockquoteMatch && lastCreatedNode) {
      const noteLine = blockquoteMatch[1].trim();
      if (noteLine) {
        lastCreatedNode.notes = lastCreatedNode.notes ? `${lastCreatedNode.notes}\n${noteLine}` : noteLine;
      }
      continue;
    }

    const listMatch = rawLine.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(.+)$/);
    if (listMatch) {
      const indentSpaces = listMatch[1].replace(/\t/g, '  ').length;
      const indentDepth = Math.floor(indentSpaces / 2);
      const { title: itemTitle, imagePath } = extractMarkdownTitleAndImage(listMatch[2], baseDir);
      const item = attachAtLevel(currentHeadingLevel + 10 + indentDepth, itemTitle, imagePath);
      mdAttributes(item, listMatch[2]);
      canAttachStandaloneImgToLast = true;
      continue;
    }

    // Plain paragraph fallback if file is an unbulleted outline
    if (lines.length <= 200) {
      const indentSpaces = (rawLine.match(/^(\s*)/)?.[1] || '').replace(/\t/g, '  ').length;
      if (indentSpaces > 0) {
        const { title: pTitle, imagePath } = extractMarkdownTitleAndImage(trimmed, baseDir);
        attachAtLevel(currentHeadingLevel + 10 + Math.floor(indentSpaces / 2), pTitle, imagePath);
        canAttachStandaloneImgToLast = true;
      }
    }
  }

  // If only 1 top-level child and root kept fallback title, promote that child to root
  if (rootTitle === null && !root.image_path && root.children.length === 1 && root.children[0].children.length > 0) {
    return root.children[0];
  }
  return root;
}

export function parseTextOutlineToTopic(txt, fallbackRootTitle = 'Mind Map') {
  const lines = String(txt || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) {
    return { id: newId(), title: fallbackRootTitle, children: [] };
  }

  const items = lines.map((raw) => {
    const leading = raw.match(/^(\s*)/)?.[1] || '';
    const indent = leading.replace(/\t/g, '    ').length;
    const text = raw.trim().replace(/^(?:[-*+•]|\d+(?:\.\d+)*[.)]?)\s+/, '').trim() || raw.trim();
    return { indent, text };
  });

  // If first line has indent 0 and subsequent lines exist, use first line as root if it's unique at indent 0
  const zeroIndentCount = items.filter((x) => x.indent === 0).length;
  const root = { id: newId(), title: fallbackRootTitle, children: [] };
  let startIdx = 0;
  if (zeroIndentCount === 1 && items[0].indent === 0 && items.length > 1) {
    root.title = items[0].text;
    startIdx = 1;
  }

  const stack = [{ indent: -1, node: root }];
  for (let i = startIdx; i < items.length; i++) {
    const it = items[i];
    const node = { id: newId(), title: it.text, children: [] };
    while (stack.length > 1 && stack[stack.length - 1].indent >= it.indent) {
      stack.pop();
    }
    stack[stack.length - 1].node.children.push(node);
    stack.push({ indent: it.indent, node });
  }
  return root;
}

function extractHtmlAttr(tagHtml, attrName) {
  const re = new RegExp(`(?<![\\w:.-])${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`, 'i');
  const m = tagHtml.match(re);
  if (!m) return '';
  return decodeXmlText(m[1] ?? m[2] ?? m[3] ?? '');
}

export function parseHtmlToTopic(htmlText, fallbackRootTitle = 'Mind Map', options = {}) {
  const { baseDir = null } = options || {};
  const cleaned = String(htmlText || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const titleMatch = cleaned.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const docTitle = titleMatch ? decodeXmlText(titleMatch[1].replace(/<[^>]+>/g, '')).trim() : '';
  const root = { id: newId(), title: docTitle || fallbackRootTitle, children: [] };

  const tokenRe = /<\/?(h[1-6]|ul|ol|li|p)\b[^>]*>/gi;
  const stack = [{ level: 0, node: root }];
  let listDepth = 0;
  let headingBase = 1;
  let captureTag = null;
  let captureStart = 0;
  let captureLevel = 1;
  let hasUsedH1Root = Boolean(docTitle);
  let m;

  function attach(level, rawInner) {
    const ownHtml = rawInner.replace(/<(?:ul|ol)\b[\s\S]*$/i, '');
    let resolvedImgPath = null;
    let imgAlt = '';
    let imgStem = '';
    if (baseDir && /<img\b/i.test(ownHtml)) {
      const imgRe = /<img\b[^>]*>/gi;
      let im;
      while ((im = imgRe.exec(ownHtml)) !== null) {
        const src = extractHtmlAttr(im[0], 'src');
        const resolved = resolveSafeLocalImage(src, baseDir);
        if (resolved) {
          resolvedImgPath = resolved;
          imgAlt = extractHtmlAttr(im[0], 'alt').trim();
          imgStem = basename(resolved, extname(resolved));
          break;
        }
      }
    }

    let text = decodeXmlText(ownHtml.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (!text && resolvedImgPath) {
      text = imgAlt || imgStem || 'Image';
    }
    if (!text) return;
    const href = sanitizeHref(extractHtmlAttr(ownHtml.match(/<a\b[^>]*>/i)?.[0] || '', 'href'));

    if (level === 1 && !hasUsedH1Root && root.children.length === 0) {
      root.title = text;
      if (href) root.href = href;
      if (resolvedImgPath) root.image_path = resolvedImgPath;
      hasUsedH1Root = true;
      return;
    }
    const node = {
      id: newId(),
      title: text,
      ...(href ? { href } : {}),
      ...(resolvedImgPath ? { image_path: resolvedImgPath } : {}),
      children: [],
    };
    while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop();
    stack[stack.length - 1].node.children.push(node);
    stack.push({ level, node });
  }

  // HTML5 lets authors omit `</li>` and `</p>`. Flush an open capture whenever
  // a sibling or structural tag implicitly closes it.
  const flush = (at) => {
    if (!captureTag) return;
    attach(captureLevel, cleaned.slice(captureStart, at));
    captureTag = null;
  };
  while ((m = tokenRe.exec(cleaned)) !== null) {
    const full = m[0];
    const tag = m[1].toLowerCase();
    const isClose = full.startsWith('</');

    if (tag === 'ul' || tag === 'ol') {
      if (!isClose) {
        if (captureTag === 'li' || captureTag === 'p') flush(m.index);
        listDepth++;
      } else {
        if (captureTag === 'li' || captureTag === 'p') flush(m.index);
        listDepth = Math.max(0, listDepth - 1);
      }
    } else if (/^h[1-6]$/.test(tag)) {
      const hNum = parseInt(tag[1], 10);
      if (!isClose) {
        if (captureTag && captureTag !== tag) flush(m.index);
        captureTag = tag;
        captureLevel = hNum;
        headingBase = hNum;
        captureStart = tokenRe.lastIndex;
      } else if (captureTag === tag) {
        attach(captureLevel, cleaned.slice(captureStart, m.index));
        captureTag = null;
      }
    } else if (tag === 'li' || (tag === 'p' && captureTag !== 'li')) {
      if (!isClose) {
        if (captureTag && !/^h[1-6]$/.test(captureTag)) flush(m.index);
        captureTag = tag;
        captureLevel = headingBase + 10 + listDepth;
        captureStart = tokenRe.lastIndex;
      } else if (captureTag === tag) {
        attach(captureLevel, cleaned.slice(captureStart, m.index));
        captureTag = null;
      }
    }
  }
  return root;
}

function parseDelimitedRows(text, sep = ',') {
  const cleanText = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    if (inQuotes) {
      if (ch === '"' && cleanText[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else {
      // RFC 4180: a quote only opens a quoted field at its start. `24" Monitor` is literal.
      if (ch === '"' && !cur.trim()) { cur = ''; inQuotes = true; }
      else if (ch === sep) { row.push(cur.trim()); cur = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && cleanText[i + 1] === '\n') i++;
        row.push(cur.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        cur = '';
      } else cur += ch;
    }
  }
  row.push(cur.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function mapQaPriorityToMarker(rawPrio) {
  const p = String(rawPrio || '').trim().toUpperCase();
  if (!p) return null;
  if (p === 'P0' || p === '1' || p === '最高' || p === 'CRITICAL' || p === 'URGENT') return 'priority-1';
  if (p === 'P1' || p === '2' || p === '高' || p === 'HIGH') return 'priority-2';
  if (p === 'P2' || p === '3' || p === '中' || p === 'MEDIUM' || p === 'NORMAL') return 'priority-3';
  if (p === 'P3' || p === 'P4' || p === '4' || p === '低' || p === 'LOW') return 'priority-4';
  return null;
}

export function rowsToTopicTree(rows, rootTitle = 'Table') {
  const root = { id: newId(), title: rootTitle, children: [] };
  if (!rows || !rows.length) return root;

  if (rows.length > 1) {
    const rawHeaders = rows[0].map((h) => String(h || '').replace(/^\uFEFF/, '').trim());
    const normHeaders = rawHeaders.map((h) => h.toLowerCase());

    // Case A — QA Test-Case Table detection
    const titleColIdx = normHeaders.findIndex((h) =>
      /^(?:用例标题|用例名称|测试标题|测试用例(?:标题|名称)?|test\s*case(?:\s*(?:title|name))?|case\s*(?:title|name)|title)$/.test(h)
    );
    const preColIdx = normHeaders.findIndex((h) =>
      /^(?:前置条件|前置|前提(?:条件)?|pre-?conditions?)$/.test(h)
    );
    const stepsColIdx = normHeaders.findIndex((h) =>
      /^(?:步骤|操作步骤|步骤描述|用例步骤|测试步骤|steps?|test\s*steps?|actions?)$/.test(h)
    );
    const expColIdx = normHeaders.findIndex((h) =>
      /^(?:预期|预期结果|期望结果|expected(?:\s*results?)?)$/.test(h)
    );

    if (titleColIdx !== -1 && (preColIdx !== -1 || stepsColIdx !== -1 || expColIdx !== -1)) {
      const isZhHeaders = rawHeaders.some((h) => /[\u4e00-\u9fff]/.test(h));
      const moduleColIdx = normHeaders.findIndex((h) =>
        /^(?:所属模块|模块|功能模块|用例目录|目录|module|directory|suite|feature)$/.test(h)
      );
      const subModuleColIdx = normHeaders.findIndex((h) =>
        /^(?:子模块|二级模块|子目录|sub-?module)$/.test(h)
      );
      const prioColIdx = normHeaders.findIndex((h) =>
        /^(?:优先级|用例等级|重要级别|等级|priority|severity|importance|level)$/.test(h)
      );
      const notesColIdx = normHeaders.findIndex((h) =>
        /^(?:备注|说明|描述|notes?|remarks?|description|summary)$/.test(h)
      );
      const statusLabelColIdxs = [];
      normHeaders.forEach((h, idx) => {
        if (
          /^(?:状态|用例状态|标签\/状态|标签|关键词|关键字|status|labels?\s*\/\s*status|labels?|tags?|keywords?)$/.test(h)
        ) {
          statusLabelColIdxs.push(idx);
        }
      });

      const prePrefix = isZhHeaders ? '前置条件：' : 'Precondition: ';
      const stepPrefix = isZhHeaders ? '操作步骤：' : 'Step: ';
      const expPrefix = isZhHeaders ? '预期结果：' : 'Expected: ';

      for (let r = 1; r < rows.length; r++) {
        const cells = rows[r] || [];
        const caseTitle = String(cells[titleColIdx] || '').trim();
        const preVal = preColIdx !== -1 ? String(cells[preColIdx] || '').trim() : '';
        const stepsVal = stepsColIdx !== -1 ? String(cells[stepsColIdx] || '').trim() : '';
        const expVal = expColIdx !== -1 ? String(cells[expColIdx] || '').trim() : '';
        if (!caseTitle && !stepsVal && !expVal) continue;

        const modSegments = [];
        if (moduleColIdx !== -1 && cells[moduleColIdx]) {
          for (const seg of String(cells[moduleColIdx]).split('/')) {
            const trimmed = seg.trim();
            if (trimmed) modSegments.push(trimmed);
          }
        }
        if (subModuleColIdx !== -1 && cells[subModuleColIdx]) {
          for (const seg of String(cells[subModuleColIdx]).split('/')) {
            const trimmed = seg.trim();
            if (trimmed && modSegments[modSegments.length - 1] !== trimmed) {
              modSegments.push(trimmed);
            }
          }
        }

        let parent = root;
        for (const seg of modSegments) {
          let modNode = (parent.children || []).find((ch) => ch.title === seg);
          if (!modNode) {
            modNode = { id: newId(), title: seg, children: [] };
            parent.children.push(modNode);
          }
          parent = modNode;
        }

        const markers = [];
        const labels = [];
        if (prioColIdx !== -1) {
          const pm = mapQaPriorityToMarker(cells[prioColIdx]);
          if (pm) markers.push(pm);
        }

        for (const colIdx of statusLabelColIdxs) {
          const rawStatusLabels = String(cells[colIdx] || '').trim();
          if (!rawStatusLabels) continue;
          for (const tok of rawStatusLabels.split(/[,，;；]/)) {
            const t = tok.trim();
            if (!t) continue;
            if (/^(?:已完成|通过|已通过|done|passed|completed|complete)$/i.test(t)) {
              if (!markers.includes('task-done')) markers.push('task-done');
            } else if (/^(?:进行中|执行中|测试中|in[\s_-]*progress|doing|running)$/i.test(t)) {
              if (!markers.includes('task-half')) markers.push('task-half');
            } else if (/^(?:阻塞|阻塞\/风险|风险|失败|blocked|risk|failed)$/i.test(t)) {
              if (!markers.includes('flag-red')) markers.push('flag-red');
            } else if (/^(?:正常|normal|active)$/i.test(t)) {
              // Default active testcase state (e.g., TAPD '正常') — do not pollute labels
            } else {
              const pm = mapQaPriorityToMarker(t);
              if (pm && /^P[0-4]$/i.test(t)) {
                if (!markers.some((m) => m.startsWith('priority-'))) markers.push(pm);
              } else if (!labels.includes(t)) {
                labels.push(t);
              }
            }
          }
        }

        const semanticChildren = [];
        const pushSemanticLines = (val, prefix) => {
          if (!val) return;
          const lines = val
            .replace(/\r\n?/g, '\n')
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean);
          for (const line of lines) {
            semanticChildren.push({ id: newId(), title: `${prefix}${line}`, children: [] });
          }
        };
        pushSemanticLines(preVal, prePrefix);
        pushSemanticLines(stepsVal, stepPrefix);
        pushSemanticLines(expVal, expPrefix);

        const notesVal = notesColIdx !== -1 ? String(cells[notesColIdx] || '').trim() : '';
        const caseNode = {
          id: newId(),
          title: caseTitle || 'Test Case',
          ...(markers.length ? { markers } : {}),
          ...(labels.length ? { labels } : {}),
          ...(notesVal ? { notes: notesVal } : {}),
          children: semanticChildren,
        };
        parent.children.push(caseNode);
      }
      return root;
    }

    // Case B — Hierarchy Export Table detection
    const prioMarkerColIdx = normHeaders.findIndex((h) => /^(?:priority\s*\/\s*markers|优先级\/标记)$/.test(h));
    const labelsColIdx = normHeaders.findIndex((h) => /^(?:labels|标签)$/.test(h));
    const notesMetaColIdx = normHeaders.findIndex((h) => /^(?:notes|备注)$/.test(h));
    const linkColIdx = normHeaders.findIndex((h) => /^(?:link|链接)$/.test(h));

    const metaCols = [prioMarkerColIdx, labelsColIdx, notesMetaColIdx, linkColIdx].filter((i) => i !== -1);
    const minMetaIdx = metaCols.length ? Math.min(...metaCols) : -1;
    const isLeadingHierarchy =
      minMetaIdx >= 1 &&
      metaCols.length >= 3 &&
      prioMarkerColIdx !== -1 &&
      normHeaders
        .slice(0, minMetaIdx)
        .every((h, idx) =>
          idx === 0
            ? /^(?:central\s*topic|中心主题|level\s*\d+|\d+级分支)$/.test(h)
            : /^(?:level\s*\d+|\d+级分支)$/.test(h)
        );

    if (isLeadingHierarchy && rawHeaders.includes('Xmind ID')) {
      // Every node (including the root and internal topics) owns a row. Parent
      // references, rather than repeated title strings, distinguish equal names.
      const meta = rawHeaders.indexOf('Xmind ID');
      const byId = new Map(), parentIds = new Map();
      const listValue = (value, encoded) => {
        let saved;
        try { saved = JSON.parse(encoded); } catch {}
        if (Array.isArray(saved) && saved.join(', ') === value) return saved;
        return String(value || '').split(/[,，]/).map(t => t.trim()).filter(Boolean);
      };
      let top;
      for (const cells of rows.slice(1)) {
        const id = cells[meta], parentId = cells[meta + 1];
        const depth = Number(cells[meta + 2]);
        if (!id || byId.has(id) || !Number.isSafeInteger(depth) || depth < 0 || depth >= minMetaIdx) {
          throw new Error('Missing or duplicate Xmind row ID, or invalid level in Excel hierarchy.');
        }
        const n = { id, title: cells[depth] ?? '', children: [] };
        const labels = listValue(cells[labelsColIdx], cells[meta + 3]);
        const markers = listValue(cells[prioMarkerColIdx], cells[meta + 4]).map(v => /^P[0-4]$/i.test(v) ? mapQaPriorityToMarker(v) : v);
        if (labels.length) n.labels = labels;
        if (markers.length) n.markers = markers;
        if (cells[notesMetaColIdx]) n.notes = cells[notesMetaColIdx];
        const href = sanitizeHref(cells[linkColIdx]);
        if (href) n.href = href;
        if (cells[meta + 5] === '1') n._detached = true;
        if (cells[meta + 6] === '1') n.collapsed = true;
        byId.set(id, n);
        parentIds.set(id, { parentId, depth });
        if (!parentId) {
          if (top || depth !== 0) throw new Error('Excel hierarchy must have exactly one root.');
          top = n;
        }
      }
      for (const [id, { parentId, depth }] of parentIds) {
        if (!parentId) continue;
        if (parentIds.get(parentId)?.depth !== depth - 1) throw new Error(`Invalid Excel parent for topic ${id}.`);
        byId.get(parentId).children.push(byId.get(id));
      }
      if (!top) throw new Error('No root in Excel hierarchy.');
      return top;
    }

    if (isLeadingHierarchy) {
      const hasCentralCol = /^(?:central\s*topic|中心主题)$/.test(normHeaders[0]);
      const dataRows = rows.slice(1);
      const distinctCentral = new Set(
        dataRows.map((r) => String(r[0] || '').trim()).filter(Boolean)
      );
      let startLevelCol = 0;
      if (hasCentralCol && distinctCentral.size === 1) {
        root.title = [...distinctCentral][0] || rootTitle;
        startLevelCol = 1;
      }

      const lastSeen = [];
      for (let r = 1; r < rows.length; r++) {
        const cells = rows[r] || [];
        let parent = root;
        // Old exports contain only terminal rows. A repeated leaf is still
        // a distinct record, even when the displayed paths are identical.
        const lastColumn = cells.slice(0, minMetaIdx).findLastIndex(Boolean);
        for (let c = startLevelCol; c < minMetaIdx; c++) {
          const val = cells[c] || lastSeen[c] || '';
          if (cells[c]) {
            lastSeen[c] = cells[c];
            for (let k = c + 1; k < minMetaIdx; k++) lastSeen[k] = '';
          }
          if (!val) continue;
          let existing = c === lastColumn ? null : (parent.children || []).find((ch) => ch.title === val);
          if (!existing) {
            existing = { id: newId(), title: val, children: [] };
            parent.children.push(existing);
          }
          parent = existing;
        }

        // Attach metadata directly onto the leaf topic (`parent`)
        if (prioMarkerColIdx !== -1 && cells[prioMarkerColIdx]) {
          const markers = [...(parent.markers || [])];
          for (const rawTok of String(cells[prioMarkerColIdx]).split(/[,，]/)) {
            const tok = rawTok.trim();
            if (!tok) continue;
            const mapped = /^P[0-4]$/i.test(tok) ? mapQaPriorityToMarker(tok) : tok;
            if (mapped && !markers.includes(mapped)) markers.push(mapped);
          }
          if (markers.length) parent.markers = markers;
        }
        if (labelsColIdx !== -1 && cells[labelsColIdx]) {
          const labels = String(cells[labelsColIdx])
            .split(/[,，]/)
            .map((s) => s.trim())
            .filter(Boolean);
          if (labels.length) parent.labels = labels;
        }
        if (notesMetaColIdx !== -1 && cells[notesMetaColIdx]) {
          const noteStr = String(cells[notesMetaColIdx]).trim();
          if (noteStr) parent.notes = noteStr;
        }
        if (linkColIdx !== -1 && cells[linkColIdx]) {
          const safeHref = sanitizeHref(String(cells[linkColIdx]).trim());
          if (safeHref) parent.href = safeHref;
        }
      }
      return root;
    }
  }

  // Case C — Generic Table: keep existing left-to-right prefix grouping unchanged
  const startRow = rows.length > 1 ? 1 : 0;
  const headers = rows.length > 1 ? rows[0] : [];
  const lastSeen = [];

  for (let r = startRow; r < rows.length; r++) {
    const cells = rows[r];
    let parent = root;
    for (let c = 0; c < cells.length; c++) {
      const val = cells[c] || lastSeen[c] || '';
      if (cells[c]) {
        lastSeen[c] = cells[c];
        for (let k = c + 1; k < lastSeen.length; k++) lastSeen[k] = '';
      }
      if (!val) continue;
      const label = headers[c] && c === cells.length - 1 && cells.length > 2 ? `${headers[c]}: ${val}` : val;
      let existing = (parent.children || []).find((ch) => ch.title === label);
      if (!existing) {
        existing = { id: newId(), title: label, children: [] };
        parent.children.push(existing);
      }
      parent = existing;
    }
  }
  return root;
}

function docxParagraphText(pXml) {
  const texts = [];
  const tRe = /<w:(t|tab|br|cr)\b(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/w:t>)/gi;
  let tm;
  while ((tm = tRe.exec(pXml)) !== null) {
    const kind = tm[1].toLowerCase();
    if (kind === 't') texts.push(decodeXmlText(tm[2] ?? ''));
    else if (kind === 'tab') texts.push(' ');
    else texts.push('\n');
  }
  return texts.join('').replace(/[ \t]+\n/g, '\n').trim();
}

function parseDocxBuffer(buf, fallbackTitle) {
  const entries = readZipEntries(buf);
  if (!entries.has('word/document.xml')) {
    throw new Error('Invalid .docx file: word/document.xml missing.');
  }
  let xml = entries.get('word/document.xml').toString('utf8').replace(/^\uFEFF/, '');
  // Word stores a VML fallback copy of every modern text box. Keep one copy.
  xml = xml.replace(/<mc:Fallback\b[\s\S]*?<\/mc:Fallback>/gi, '');
  // Text boxes contain their own <w:p>. Lift them out so the outer paragraph is not truncated.
  const boxes = [];
  for (let guard = 0; guard < 64 && /<w:txbxContent\b/i.test(xml); guard++) {
    xml = xml.replace(/<w:txbxContent\b[^>]*>((?:(?!<w:txbxContent\b)[\s\S])*?)<\/w:txbxContent>/gi, (_, inner) => {
      boxes.push(inner);
      return `<w:t>\u0000BOX${boxes.length - 1}\u0000</w:t>`;
    });
  }
  const items = [];
  const emitParagraphs = (scope, boxDepth) => {
    const pRe = /<w:p\b(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/w:p>)/gi;
    let pm;
    while ((pm = pRe.exec(scope)) !== null) {
      const pXml = pm[1] || '';
      const styleMatch = pXml.match(/<w:pStyle\s+w:val="([^"]+)"/i);
      const ilvlMatch = pXml.match(/<w:ilvl\s+w:val="(\d+)"/i);
      const outlineMatch = pXml.match(/<w:outlineLvl\s+w:val="(\d)"/i);
      const raw = docxParagraphText(pXml);
      const nested = [...raw.matchAll(/\u0000BOX(\d+)\u0000/g)].map(x => Number(x[1]));
      const text = raw.replace(/\u0000BOX\d+\u0000/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
      const style = styleMatch ? styleMatch[1] : '';
      // `Heading1`, `Heading 1`, `heading_1` and LibreOffice `Heading_20_1`.
      const hMatch = style.match(/^(?:heading|标题)(?:[\s_]|_20_)*([1-6])$/i) || (/^[1-6]$/.test(style) ? [null, style] : null);
      if (text) {
        if (boxDepth === 0 && hMatch) items.push({ kind: 'h', level: parseInt(hMatch[1], 10), text });
        else if (boxDepth === 0 && /^Title$/i.test(style)) items.push({ kind: 'h', level: 1, text, title: true });
        else if (boxDepth === 0 && outlineMatch && Number(outlineMatch[1]) < 6) items.push({ kind: 'h', level: Number(outlineMatch[1]) + 1, text });
        else items.push({ kind: 'item', depth: (ilvlMatch ? parseInt(ilvlMatch[1], 10) : 0) + boxDepth, text });
      }
      for (const n of nested) emitParagraphs(boxes[n] || '', boxDepth + 1);
    }
  };
  emitParagraphs(xml, 0);

  // Build the tree directly. Word text is literal: never re-parse it as Markdown.
  const h1Count = items.filter(it => it.kind === 'h' && it.level === 1).length;
  const root = { id: newId(), title: fallbackTitle, children: [] };
  let promoted = false;
  let headingLevel = 1;
  const stack = [{ level: 0, node: root }];
  const attach = (level, text) => {
    const node = { id: newId(), title: text, children: [] };
    while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop();
    stack[stack.length - 1].node.children.push(node);
    stack.push({ level, node });
  };
  for (const it of items) {
    if (it.kind === 'h') {
      if (it.level === 1 && h1Count === 1 && !promoted && root.children.length === 0) {
        root.title = it.text;
        promoted = true;
        stack.length = 1;
        headingLevel = 1;
        continue;
      }
      headingLevel = promoted ? Math.max(1, it.level - 1) : it.level;
      attach(headingLevel, it.text);
    } else {
      attach(headingLevel + 10 + it.depth, it.text);
    }
  }
  if (!promoted && root.children.length === 1 && root.children[0].children.length > 0) return root.children[0];
  return root;
}

function colLettersToIndex(letters) {
  let n = 0;
  for (const ch of letters.toUpperCase()) {
    n = n * 26 + (ch.charCodeAt(0) - 64);
  }
  return Math.max(0, n - 1);
}

// Join every <t> run of a shared or inline rich string, dropping phonetic (furigana) runs.
function xlsxRichText(fragment) {
  const body = String(fragment || '').replace(/<rPh\b[\s\S]*?<\/rPh>/gi, '').replace(/<phoneticPr\b[^>]*\/?>/gi, '');
  const parts = [];
  const tRe = /<t(?:\s[^>]*)?(?<!\/)>([\s\S]*?)<\/t>/gi;
  let tm;
  while ((tm = tRe.exec(body)) !== null) parts.push(decodeXmlText(tm[1]));
  return parts.join('');
}

function resolveOoxmlTarget(baseDir, target) {
  const t = String(target || '').replace(/\\/g, '/');
  const parts = (t.startsWith('/') ? t.slice(1) : `${baseDir}/${t}`).split('/');
  const out = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') out.pop();
    else out.push(p);
  }
  return out.join('/');
}

function parseXlsxBuffer(buf, fallbackTitle) {
  const entries = readZipEntries(buf);
  const sharedStrings = [];
  if (entries.has('xl/sharedStrings.xml')) {
    const ssXml = entries.get('xl/sharedStrings.xml').toString('utf8');
    const siRe = /<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/gi;
    let sm;
    while ((sm = siRe.exec(ssXml)) !== null) sharedStrings.push(xlsxRichText(sm[1]));
  }

  // Resolve the workbook's tab order and each tab's worksheet through its relationship ID.
  const sheetDefs = [];
  if (entries.has('xl/workbook.xml')) {
    const wbXml = entries.get('xl/workbook.xml').toString('utf8');
    const rels = new Map();
    if (entries.has('xl/_rels/workbook.xml.rels')) {
      const relXml = entries.get('xl/_rels/workbook.xml.rels').toString('utf8');
      for (const [, attrText] of relXml.matchAll(/<Relationship\b([^>]*)\/?>/gi)) {
        const a = parseXmlAttributes(attrText);
        if (a.Id && a.Target && /worksheet$/i.test(a.Type || 'worksheet')) rels.set(a.Id, resolveOoxmlTarget('xl', a.Target));
      }
    }
    for (const [, attrText] of wbXml.matchAll(/<sheet\b([^>]*)\/?>/gi)) {
      const a = parseXmlAttributes(attrText);
      const rid = a['r:id'] ?? Object.entries(a).find(([k]) => /:id$/i.test(k))?.[1];
      sheetDefs.push({ name: a.name || '', path: rid ? rels.get(rid) : undefined });
    }
  }

  const fallbackFiles = [...entries.keys()]
    .filter((k) => /^xl\/worksheets\/[^/]+\.xml$/i.test(k))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  let plan;
  if (sheetDefs.length && sheetDefs.every((d) => d.path && entries.has(d.path))) {
    plan = sheetDefs.map((d) => ({ file: d.path, name: d.name }));
  } else {
    plan = fallbackFiles.map((file, idx) => ({ file, name: sheetDefs[idx]?.name || '' }));
  }

  if (plan.length === 0) {
    throw new Error('Invalid .xlsx file: no worksheet XML found.');
  }

  return plan.map(({ file: sf, name }, idx) => {
    const xml = entries.get(sf).toString('utf8');
    const rows = [];
    // Self-closing <row/> and <c/> are common for styled empty cells.
    const rRe = /<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/gi;
    let rm;
    while ((rm = rRe.exec(xml)) !== null) {
      const rowArr = [];
      const cRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gi;
      let cm;
      while ((cm = cRe.exec(rm[1] || '')) !== null) {
        const attrs = cm[1];
        const inner = cm[2] || '';
        const refMatch = attrs.match(/\br="([A-Z]+)\d+"/i);
        const colIdx = refMatch ? colLettersToIndex(refMatch[1]) : rowArr.length;
        const typeMatch = attrs.match(/\bt="([^"]+)"/);
        const cType = typeMatch ? typeMatch[1] : '';
        let val = '';
        if (cType === 'inlineStr') {
          const isMatch = inner.match(/<is\b[^>]*>([\s\S]*?)<\/is>/i);
          val = xlsxRichText(isMatch ? isMatch[1] : inner);
        } else {
          const vMatch = inner.match(/<v>([\s\S]*?)<\/v>/i);
          const rawV = vMatch ? decodeXmlText(vMatch[1]) : '';
          val = cType === 's' ? (sharedStrings[parseInt(rawV, 10)] ?? rawV) : rawV;
        }
        rowArr[colIdx] = String(val).trim();
      }
      for (let i = 0; i < rowArr.length; i++) if (rowArr[i] === undefined) rowArr[i] = '';
      if (rowArr.some((x) => x.length > 0)) rows.push(rowArr);
    }
    const sName = name || (idx === 0 ? fallbackTitle : `Sheet ${idx + 1}`);
    return {
      id: newId(),
      title: sName,
      rootTopic: rowsToTopicTree(rows, sName),
    };
  });
}

// ============================================================================
// Quote-Aware XML Tag Scanner + OPML 2.0 / FreeMind (.mm) / JSON Canvas (.canvas)
// ============================================================================

function parseXmlAttributes(attrText) {
  const attrs = {};
  if (!attrText) return attrs;
  const re = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(attrText)) !== null) {
    const key = m[1];
    const rawVal = m[2] !== undefined ? m[2] : m[3];
    attrs[key] = decodeXmlText(rawVal);
  }
  return attrs;
}

function getAttrCI(attrs, ...names) {
  for (const name of names) {
    if (attrs[name] !== undefined) return attrs[name];
  }
  const lowerMap = {};
  for (const k of Object.keys(attrs)) lowerMap[k.toLowerCase()] = attrs[k];
  for (const name of names) {
    const v = lowerMap[name.toLowerCase()];
    if (v !== undefined) return v;
  }
  return undefined;
}

function findQuoteAwareTagEnd(xml, startLt) {
  let quote = null;
  for (let i = startLt + 1; i < xml.length; i++) {
    const ch = xml[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

/**
 * Parses an OPML 2.0 document (including Mubu `_mubu_text`, priorities, completion, links,
 * categories, and folded state) into normalized Xmind `sheets`.
 */
export function parseOpmlToSheets(opmlText, fallbackTitle = 'Mind Map') {
  const xml = String(opmlText || '').replace(/^\uFEFF/, '');
  const headMatch = xml.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
  const titleMatch = headMatch ? headMatch[1].match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) : null;
  const headTitle = titleMatch ? decodeXmlText(titleMatch[1].replace(/<[^>]+>/g, '')).trim() : '';

  const bodyMatch = xml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const scanXml = bodyMatch ? bodyMatch[1] : xml;

  const topOutlines = [];
  const sheetNames = new Map();
  const stack = [];

  let idx = 0;
  while (idx < scanXml.length) {
    const lt = scanXml.indexOf('<', idx);
    if (lt === -1) break;

    if (scanXml.startsWith('<!--', lt)) {
      const endC = scanXml.indexOf('-->', lt + 4);
      idx = endC === -1 ? scanXml.length : endC + 3;
      continue;
    }
    if (scanXml.startsWith('<![CDATA[', lt)) {
      const endCd = scanXml.indexOf(']]>', lt + 9);
      idx = endCd === -1 ? scanXml.length : endCd + 3;
      continue;
    }
    if (scanXml.startsWith('<?', lt) || scanXml.startsWith('<!', lt)) {
      const gt = findQuoteAwareTagEnd(scanXml, lt);
      idx = gt === -1 ? scanXml.length : gt + 1;
      continue;
    }

    const gt = findQuoteAwareTagEnd(scanXml, lt);
    if (gt === -1) break;
    const rawTag = scanXml.slice(lt + 1, gt).trim();
    idx = gt + 1;

    if (/^\/\s*outline\b/i.test(rawTag)) {
      if (stack.length > 0) stack.pop();
      continue;
    }

    const openMatch = rawTag.match(/^outline\b([\s\S]*)$/i);
    if (!openMatch) continue;

    let attrPart = openMatch[1];
    const selfClosing = /\/\s*$/.test(attrPart);
    if (selfClosing) attrPart = attrPart.replace(/\/\s*$/, '');
    const attrs = parseXmlAttributes(attrPart);

    const rawTextAttr = getAttrCI(attrs, 'text', 'title') ?? '';
    const rawMubuText = getAttrCI(attrs, '_mubu_text');
    const decodedMubuText = rawMubuText !== undefined ? stripHtmlToText(safeDecodeUri(rawMubuText)) : '';

    const nodeTitle = rawTextAttr.trim() || decodedMubuText.split('\n')[0]?.trim() || 'Topic';
    const node = { id: getAttrCI(attrs, '_xmindId') || newId(), title: nodeTitle, children: [] };
    const sheetName = getAttrCI(attrs, '_xmindSheet');
    if (sheetName) sheetNames.set(node, sheetName);

    const explicitNote = getAttrCI(attrs, '_note', 'note');
    if (explicitNote !== undefined && explicitNote.trim()) {
      node.notes = explicitNote.trim();
    } else {
      // `_mubu_text` is the HTML of the title itself, never a note.
      const rawMubuNote = getAttrCI(attrs, '_mubu_note');
      const decodedMubuNote = rawMubuNote !== undefined ? stripHtmlToText(safeDecodeUri(rawMubuNote)) : '';
      if (decodedMubuNote) node.notes = decodedMubuNote;
    }

    const markers = [];
    const completeVal = String(getAttrCI(attrs, '_complete', 'checked') ?? '').trim().toLowerCase();
    if (completeVal === 'true' || completeVal === '1') {
      markers.push('task-done');
    }
    const prioVal = String(getAttrCI(attrs, '_priority', 'priority') ?? '').trim();
    if (/^[1-4]$/.test(prioVal)) {
      markers.push(`priority-${prioVal}`);
    }
    if (markers.length) node.markers = markers;

    const originalMarkers = getAttrCI(attrs, '_xmindMarkers');
    if (originalMarkers) {
      const saved = originalMarkers.split(' ').filter(Boolean);
      if (saved.includes('task-done') === markers.includes('task-done')) node.markers = saved;
    }
    const rawUrl = getAttrCI(attrs, 'htmlUrl', 'url', '_url', 'xmlUrl');
    if (rawUrl) {
      const safeHref = sanitizeHref(rawUrl.trim());
      if (safeHref) node.href = safeHref;
    }

    const rawCategory = getAttrCI(attrs, 'category');
    if (rawCategory) {
      const labels = rawCategory
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      if (labels.length) node.labels = labels;
    }

    const collapsedVal = String(getAttrCI(attrs, '_collapsed', 'collapsed') ?? '').trim().toLowerCase();
    if (collapsedVal === 'true' || collapsedVal === '1') {
      node.collapsed = true;
    }

    if (stack.length > 0) {
      stack[stack.length - 1].children.push(node);
    } else {
      topOutlines.push(node);
    }

    if (!selfClosing) {
      stack.push(node);
    }
  }

  if (topOutlines.length && topOutlines.every(node => sheetNames.has(node))) {
    return topOutlines.map(rootTopic => ({ id: newId(), title: sheetNames.get(rootTopic), rootTopic }));
  }
  let rootTopic;
  if (topOutlines.length === 0) {
    rootTopic = { id: newId(), title: headTitle || fallbackTitle, children: [] };
  } else if (topOutlines.length === 1) {
    const single = topOutlines[0];
    // Avoid redundant double-root wrapping when single top-level <outline> has children or matches/lacks <head><title>
    if (single.children.length > 0 || !headTitle || headTitle === single.title) {
      rootTopic = single;
    } else {
      rootTopic = { id: newId(), title: headTitle, children: [single] };
    }
  } else {
    rootTopic = { id: newId(), title: headTitle || fallbackTitle, children: topOutlines };
  }

  const sheetTitle = headTitle || rootTopic.title || fallbackTitle;
  return [{ id: newId(), title: sheetTitle, rootTopic }];
}

/**
 * Serializes normalized Xmind `sheets` to an OPML 2.0 XML string.
 */
export function sheetsToOpml(sheets) {
  const list = Array.isArray(sheets) ? sheets.filter((s) => s && s.rootTopic) : [];
  const docTitle = list[0]?.rootTopic?.title || list[0]?.title || 'Mind Map';

  function renderOutline(node, indent, sheetTitle) {
    const pad = '  '.repeat(indent);
    const attrs = [`text="${escapeXmlAttr(node.title || 'Topic')}"`];
    if (node.id) attrs.push(`_xmindId="${escapeXmlAttr(node.id)}"`);
    if (sheetTitle) attrs.push(`_xmindSheet="${escapeXmlAttr(sheetTitle)}"`);
    if (node.notes) attrs.push(`_note="${escapeXmlAttr(node.notes)}"`);
    if (node.href) attrs.push(`htmlUrl="${escapeXmlAttr(node.href)}"`);
    if (Array.isArray(node.labels) && node.labels.length > 0) {
      attrs.push(`category="${escapeXmlAttr(node.labels.join(', '))}"`);
    }
    const mIds = getMarkerIds(node);
    if (mIds.length) attrs.push(`_xmindMarkers="${escapeXmlAttr(mIds.join(' '))}"`);
    if (mIds.includes('task-done')) attrs.push('_complete="true"');
    const prioMarker = mIds.find((m) => /^priority-[1-4]$/.test(m));
    if (prioMarker) attrs.push(`_priority="${prioMarker.slice(-1)}"`);
    if (node.collapsed) attrs.push('_collapsed="true"');

    const children = node.children || [];
    if (children.length === 0) {
      return `${pad}<outline ${attrs.join(' ')}/>`;
    }
    const inner = children.map((ch) => renderOutline(ch, indent + 1)).join('\n');
    return `${pad}<outline ${attrs.join(' ')}>\n${inner}\n${pad}</outline>`;
  }

  const bodyContent = list.map((s) => renderOutline(s.rootTopic, 2, s.title || s.rootTopic.title)).join('\n');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<opml version="2.0">\n' +
    '  <head>\n' +
    `    <title>${escapeXml(docTitle)}</title>\n` +
    '  </head>\n' +
    '  <body>\n' +
    (bodyContent ? `${bodyContent}\n` : '') +
    '  </body>\n' +
    '</opml>\n'
  );
}

function mapFreemindIconToMarker(builtin) {
  const b = String(builtin || '').trim().toLowerCase();
  if (/^full-[1-4]$/.test(b)) return `priority-${b.slice(-1)}`;
  if (b === 'button_ok' || b === 'checked') return 'task-done';
  if (b === 'bookmark' || b === 'star') return 'star-orange';
  if (b === 'flag' || b === 'flag-red') return 'flag-red';
  return null;
}

function mapMarkerToFreemindIcon(markerId) {
  const m = String(markerId || '').trim().toLowerCase();
  if (/^priority-[1-4]$/.test(m)) return `full-${m.slice(-1)}`;
  if (m === 'task-done') return 'button_ok';
  if (m === 'star-orange' || m.startsWith('star-')) return 'bookmark';
  if (m === 'flag-red' || m.startsWith('flag-')) return 'flag';
  return null;
}

/**
 * Parses a FreeMind / Freeplane `.mm` XML document into normalized Xmind `sheets`.
 */
export function parseFreemindToSheets(mmXml, fallbackTitle = 'Mind Map') {
  const xml = String(mmXml || '').replace(/^\uFEFF/, '');
  const topNodes = [];
  const sheetNames = new Map();
  const nodeStack = [];
  const relationships = [];

  let idx = 0;
  while (idx < xml.length) {
    const lt = xml.indexOf('<', idx);
    if (lt === -1) break;

    if (xml.startsWith('<!--', lt)) {
      const endC = xml.indexOf('-->', lt + 4);
      idx = endC === -1 ? xml.length : endC + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      const endCd = xml.indexOf(']]>', lt + 9);
      idx = endCd === -1 ? xml.length : endCd + 3;
      continue;
    }
    if (xml.startsWith('<?', lt) || xml.startsWith('<!', lt)) {
      const gt = findQuoteAwareTagEnd(xml, lt);
      idx = gt === -1 ? xml.length : gt + 1;
      continue;
    }

    const gt = findQuoteAwareTagEnd(xml, lt);
    if (gt === -1) break;
    const rawTag = xml.slice(lt + 1, gt).trim();
    idx = gt + 1;

    if (/^\/\s*node\b/i.test(rawTag)) {
      if (nodeStack.length > 0) nodeStack.pop();
      continue;
    }

    const tagNameMatch = rawTag.match(/^([A-Za-z_:][A-Za-z0-9_.:-]*)([\s\S]*)$/);
    if (!tagNameMatch) continue;
    const tagName = tagNameMatch[1].toLowerCase();
    let attrPart = tagNameMatch[2];
    const selfClosing = /\/\s*$/.test(attrPart);
    if (selfClosing) attrPart = attrPart.replace(/\/\s*$/, '');

    if (tagName === 'node') {
      const attrs = parseXmlAttributes(attrPart);
      const id = (getAttrCI(attrs, 'ID') || '').trim() || newId();
      const title = (getAttrCI(attrs, 'TEXT') ?? '').trim();
      const node = { id, title: title || 'Topic', _hadExplicitText: Boolean(title), children: [] };

      const sheetName = getAttrCI(attrs, 'XMIND_SHEET');
      if (sheetName) sheetNames.set(node, sheetName);
      const markers = getAttrCI(attrs, 'XMIND_MARKERS');
      if (markers) node._savedMarkers = markers.split(' ').filter(Boolean);
      const labels = getAttrCI(attrs, 'XMIND_LABELS');
      if (labels) {
        const parsed = parseToken(labels);
        if (Array.isArray(parsed) && parsed.every(v => typeof v === 'string')) node.labels = parsed;
      }
      const rawLink = getAttrCI(attrs, 'LINK');
      if (rawLink) {
        const safeHref = sanitizeHref(rawLink.trim());
        if (safeHref) node.href = safeHref;
      }
      const folded = String(getAttrCI(attrs, 'FOLDED') ?? '').trim().toLowerCase();
      if (folded === 'true') {
        node.collapsed = true;
      }

      if (nodeStack.length > 0) {
        nodeStack[nodeStack.length - 1].children.push(node);
      } else {
        topNodes.push(node);
      }
      if (!selfClosing) {
        nodeStack.push(node);
      }
      continue;
    }

    const currentNode = nodeStack[nodeStack.length - 1];
    if (!currentNode) continue;

    if (tagName === 'icon') {
      const attrs = parseXmlAttributes(attrPart);
      const builtin = getAttrCI(attrs, 'BUILTIN');
      const mapped = mapFreemindIconToMarker(builtin);
      if (mapped) {
        currentNode.markers = currentNode.markers || [];
        if (!currentNode.markers.includes(mapped)) currentNode.markers.push(mapped);
      }
      continue;
    }

    if (tagName === 'arrowlink') {
      const attrs = parseXmlAttributes(attrPart);
      const targetId = (getAttrCI(attrs, 'DESTINATION') || '').trim();
      const label = (getAttrCI(attrs, 'MIDDLE_LABEL') || '').trim();
      if (targetId) {
        relationships.push({
          id: newId(),
          end1Id: currentNode.id,
          end2Id: targetId,
          ...(label ? { title: label } : {}),
        });
      }
      continue;
    }

    if (tagName === 'richcontent' && !selfClosing) {
      const attrs = parseXmlAttributes(attrPart);
      const rcType = String(getAttrCI(attrs, 'TYPE') || 'NOTE').trim().toUpperCase();
      const closeRe = /<\/\s*richcontent\s*>/gi;
      closeRe.lastIndex = idx;
      const closeMatch = closeRe.exec(xml);
      const innerHtml = closeMatch ? xml.slice(idx, closeMatch.index) : xml.slice(idx);
      idx = closeMatch ? closeRe.lastIndex : xml.length;
      const plain = stripHtmlToText(innerHtml);
      if (plain) {
        if (rcType === 'NODE' && !currentNode._hadExplicitText) {
          currentNode.title = plain.split('\n').map(l => l.trim()).filter(Boolean).join('\n') || currentNode.title;
          currentNode._hadExplicitText = true;
        } else if (rcType === 'NOTE' || rcType === 'DETAILS') {
          currentNode.notes = currentNode.notes ? `${currentNode.notes}\n${plain}` : plain;
        }
      }
      continue;
    }
  }

  function cleanTempMeta(n) {
    delete n._hadExplicitText;
    if (n._savedMarkers) {
      const icons = list => [...new Set(list.map(mapMarkerToFreemindIcon).filter(Boolean))].sort().join(',');
      if (icons(n._savedMarkers) === icons(n.markers || [])) n.markers = n._savedMarkers;
      delete n._savedMarkers;
    }
    for (const ch of n.children || []) cleanTempMeta(ch);
    return n;
  }

  let rootTopic;
  if (topNodes.length === 0) {
    rootTopic = { id: newId(), title: fallbackTitle, children: [] };
  } else if (topNodes.length === 1) {
    rootTopic = cleanTempMeta(topNodes[0]);
  } else {
    rootTopic = { id: newId(), title: fallbackTitle, children: topNodes.map(cleanTempMeta) };
  }

  const parts = sheetNames.has(rootTopic) ? [rootTopic] : rootTopic.children;
  if (parts.length && parts.every(node => sheetNames.has(node))) {
    return parts.map(root => {
      const ids = new Set();
      function collect(n) { ids.add(n.id); (n.children || []).forEach(collect); }
      collect(root);
      return { id: newId(), title: sheetNames.get(root), rootTopic: root,
        relationships: relationships.filter(r => ids.has(r.end1Id) && ids.has(r.end2Id)) };
    });
  }
  return [
    {
      id: newId(),
      title: rootTopic.title || fallbackTitle,
      rootTopic,
      ...(relationships.length ? { relationships } : {}),
    },
  ];
}

/**
 * Serializes normalized Xmind `sheets` to FreeMind `1.0.1` `.mm` XML.
 */
export function sheetsToFreemind(sheets) {
  const list = Array.isArray(sheets) ? sheets.filter((s) => s && s.rootTopic) : [];
  let rootNode;
  let allRelationships = [];

  if (list.length === 0) {
    rootNode = { id: newId(), title: 'Mind Map', children: [] };
  } else if (list.length === 1) {
    rootNode = list[0].rootTopic;
    allRelationships = Array.isArray(list[0].relationships) ? list[0].relationships : [];
  } else {
    rootNode = {
      id: newId(),
      title: list[0].title || 'Workbook',
      children: list.map((s) => s.rootTopic),
    };
    allRelationships = list.flatMap((s) => (Array.isArray(s.relationships) ? s.relationships : []));
  }

  const sheetNames = new Map(list.map(s => [s.rootTopic, s.title || s.rootTopic.title]));
  const assignedIds = new WeakMap();
  const ensureId = (n) => {
    if (n.id) return String(n.id);
    if (!assignedIds.has(n)) assignedIds.set(n, newId());
    return assignedIds.get(n);
  };

  const relsBySource = new Map();
  for (const rel of allRelationships) {
    if (!rel?.end1Id || !rel?.end2Id) continue;
    if (!relsBySource.has(rel.end1Id)) relsBySource.set(rel.end1Id, []);
    relsBySource.get(rel.end1Id).push(rel);
  }

  function renderNode(node, depth, siblingIdx) {
    const pad = '  '.repeat(depth + 1);
    const nodeId = ensureId(node);
    const attrs = [`ID="${escapeXmlAttr(nodeId)}"`, `TEXT="${escapeXmlAttr(node.title || 'Topic')}"`];
    if (sheetNames.has(node)) attrs.push(`XMIND_SHEET="${escapeXmlAttr(sheetNames.get(node))}"`);
    if (getMarkerIds(node).length) attrs.push(`XMIND_MARKERS="${escapeXmlAttr(getMarkerIds(node).join(' '))}"`);
    if (node.labels?.length) attrs.push(`XMIND_LABELS="${escapeXmlAttr(metadataToken(node.labels))}"`);
    if (depth === 1) {
      attrs.push(`POSITION="${siblingIdx % 2 === 0 ? 'right' : 'left'}"`);
    }
    if (node.href) {
      attrs.push(`LINK="${escapeXmlAttr(node.href)}"`);
    }
    if (node.collapsed) {
      attrs.push('FOLDED="true"');
    }

    const innerLines = [];
    const seenIcons = new Set();
    for (const mId of getMarkerIds(node)) {
      const iconName = mapMarkerToFreemindIcon(mId);
      if (iconName && !seenIcons.has(iconName)) {
        seenIcons.add(iconName);
        innerLines.push(`${pad}  <icon BUILTIN="${escapeXmlAttr(iconName)}"/>`);
      }
    }

    for (const rel of relsBySource.get(nodeId) || []) {
      const labelAttr = rel.title ? ` MIDDLE_LABEL="${escapeXmlAttr(rel.title)}"` : '';
      innerLines.push(
        `${pad}  <arrowlink DESTINATION="${escapeXmlAttr(rel.end2Id)}"${labelAttr} ENDARROW="Default"/>`
      );
    }

    if (node.notes) {
      const pHtml = String(node.notes)
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map((line) => `<p>${escapeXml(line)}</p>`)
        .join('');
      innerLines.push(
        `${pad}  <richcontent TYPE="NOTE"><html><head></head><body>${pHtml}</body></html></richcontent>`
      );
    }

    const children = node.children || [];
    children.forEach((ch, idx) => {
      innerLines.push(renderNode(ch, depth + 1, idx));
    });

    if (innerLines.length === 0) {
      return `${pad}<node ${attrs.join(' ')}/>`;
    }
    return `${pad}<node ${attrs.join(' ')}>\n${innerLines.join('\n')}\n${pad}</node>`;
  }

  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<map version="1.0.1">\n' +
    renderNode(rootNode, 0, 0) +
    '\n</map>\n'
  );
}

function parseCanvasCardToTopic(c) {
  const id = String(c.id || newId());
  const type = String(c.type || 'text').toLowerCase();
  const topic = { id, title: 'Topic', children: [] };
  const markers = [];
  let labels = [];

  if (type === 'file') {
    const filePath = String(c.file || '').trim();
    const subpath = String(c.subpath || '').trim();
    const baseLabel = c.label ? String(c.label).trim() : (filePath.split(/[\\/]/).filter(Boolean).pop() || filePath || 'File');
    topic.title = subpath ? `${baseLabel}${subpath}` : baseLabel;
    if (filePath) {
      topic.notes = subpath ? `${filePath}${subpath}` : filePath;
    }
    return topic;
  }

  if (type === 'link') {
    const rawUrl = String(c.url || '').trim();
    const safeUrl = sanitizeHref(rawUrl);
    if (safeUrl) topic.href = safeUrl;
    if (!c.text) {
      topic.title = c.label ? String(c.label).trim() : (rawUrl || 'Link');
      return topic;
    }
  }

  const rawText = String(c.text || '').replace(/\r\n?/g, '\n').trim();
  if (!rawText) {
    topic.title = c.label ? String(c.label).trim() : (c.url ? String(c.url).trim() : 'Topic');
    return topic;
  }

  const allLines = rawText.split('\n');
  let firstIdx = allLines.findIndex((l) => l.trim().length > 0);
  if (firstIdx === -1) firstIdx = 0;

  let firstLine = allLines[firstIdx].trim();
  firstLine = firstLine.replace(/^#{1,6}\s+/, '').replace(/^(?:[-*+])\s+/, '').trim();

  const cbMatch = firstLine.match(/^\[([ xX\/-])\]\s+([\s\S]*)$/);
  if (cbMatch) {
    const state = cbMatch[1].toLowerCase();
    if (state === 'x') markers.push('task-done');
    else if (state === '/' || state === '-') markers.push('task-half');
    else markers.push('task-start');
    firstLine = cbMatch[2].trim();
  }

  const prioMatch = firstLine.match(/^\[P([0-4])\]\s+([\s\S]*)$/i);
  if (prioMatch) {
    const pNum = parseInt(prioMatch[1], 10);
    const mappedNum = pNum === 0 ? 1 : Math.min(4, Math.max(1, pNum));
    markers.push(`priority-${mappedNum}`);
    firstLine = prioMatch[2].trim();
  }

  if (firstLine.startsWith('🚩')) {
    markers.push('flag-red');
    firstLine = firstLine.replace(/^🚩\s*/, '');
  }
  if (firstLine.startsWith('⭐')) {
    markers.push('star-orange');
    firstLine = firstLine.replace(/^⭐\s*/, '');
  }

  topic.title = cleanInlineMarkdown(firstLine) || 'Topic';

  const extraLines = Number.isSafeInteger(c.xmindTitleLines) ? Math.max(0, c.xmindTitleLines - 1) : 0;
  const restLines = allLines.slice(firstIdx + 1);
  if (extraLines) topic.title = [topic.title, ...restLines.splice(0, extraLines)].join('\n');
  if (c.xmindCollapsed === true) topic.collapsed = true;
  if (c.xmindDetached === true) topic._detached = true;
  while (restLines.length > 0 && !restLines[0].trim()) restLines.shift();
  if (restLines.length > 0) {
    const labelLineMatch = restLines[0].trim().match(/^Labels:\s*(.+)$/i);
    if (labelLineMatch) {
      labels = labelLineMatch[1]
        .split(',')
        .map((s) => s.trim().replace(/^`|`$/g, '').trim())
        .filter(Boolean);
      restLines.shift();
      while (restLines.length > 0 && !restLines[0].trim()) restLines.shift();
    }
  }

  const link = restLines.at(-1)?.match(/^\[Link\]\((.+)\)$/);
  if (link && sanitizeHref(link[1])) {
    topic.href = sanitizeHref(link[1]);
    restLines.pop();
  }
  const body = restLines.join('\n').trim();
  if (body) topic.notes = body;
  if (markers.length) topic.markers = markers;
  if (Array.isArray(c.xmindMarkers) && c.xmindMarkers.every(m => typeof m === 'string')) {
    const title = { title: 'test' };
    const render = ids => formatTopicForCanvasCard({ ...title, markers: ids }, 0);
    if (render(markers) === render(c.xmindMarkers)) topic.markers = c.xmindMarkers;
  }
  if (labels.length) topic.labels = labels;
  return topic;
}

/**
 * Parses an Obsidian JSON Canvas 1.0 (`.canvas`) file into normalized Xmind `sheets`.
 */
export function parseJsonCanvasToSheets(jsonText, fallbackTitle = 'Canvas Map') {
  const data = typeof jsonText === 'string' ? JSON.parse(String(jsonText).replace(/^\uFEFF/, '')) : (jsonText || {});
  const rawNodes = Array.isArray(data.nodes) ? data.nodes : [];
  const rawEdges = Array.isArray(data.edges) ? data.edges : [];

  // Separate sheets by their card IDs, not by overlapping bounding boxes.
  // If an external editor removed ownership information, keep every new card.
  if (Array.isArray(data.xmindSheets) && data.xmindSheets.length) {
    const groups = data.xmindSheets.map(s => ({ id: String(s.id || newId()), title: String(s.title || fallbackTitle), nodes: [], edges: [] }));
    const unknown = { id: newId(), title: fallbackTitle, nodes: [], edges: [] };
    const owner = new Map();
    const known = new Set();
    for (const node of rawNodes) {
      if (owner.has(node.id)) throw new Error(`Duplicate Canvas node ID: ${node.id}`);
      const group = Number.isInteger(node.xmindSheet) ? groups[node.xmindSheet] : undefined;
      owner.set(node.id, group || unknown);
      if (group) known.add(node.id);
    }
    for (const edge of rawEdges) {
      if (!owner.has(edge.fromNode) || !owner.has(edge.toNode)) throw new Error('Canvas edge references a missing node.');
    }
    // Cards added in Obsidian carry no sheet; adopt the sheet of a connected card.
    for (let changed = true; changed;) {
      changed = false;
      for (const edge of rawEdges) {
        const [a, b] = [edge.fromNode, edge.toNode];
        if (known.has(a) && !known.has(b)) { owner.set(b, owner.get(a)); known.add(b); changed = true; }
        else if (known.has(b) && !known.has(a)) { owner.set(a, owner.get(b)); known.add(a); changed = true; }
      }
    }
    for (const node of rawNodes) owner.get(node.id).nodes.push(node);
    for (const edge of rawEdges) {
      const group = owner.get(edge.fromNode);
      if (group !== owner.get(edge.toNode)) throw new Error('A cross-sheet Canvas edge needs a single sheet before import.');
      group.edges.push(edge);
    }
    return [...groups, unknown].filter(g => g.nodes.length).map(g => {
      const [sheet] = parseJsonCanvasToSheets({ nodes: g.nodes, edges: g.edges }, g.title);
      return { ...sheet, id: g.id, title: g.title };
    });
  }

  if (rawNodes.length === 0) {
    return [{ id: newId(), title: fallbackTitle, rootTopic: { id: newId(), title: fallbackTitle, children: [] } }];
  }

  const groupNodes = [];
  const contentNodes = [];
  for (const n of rawNodes) {
    if (!n || typeof n !== 'object') continue;
    if (n.type === 'group') groupNodes.push(n);
    else contentNodes.push(n);
  }

  if (contentNodes.length === 0) {
    const groupTopics = groupNodes.map((g) => ({
      id: String(g.id || newId()),
      title: String(g.label || '').trim() || 'Group',
      children: [],
    }));
    const rootTopic =
      groupTopics.length === 1
        ? groupTopics[0]
        : { id: newId(), title: fallbackTitle, children: groupTopics };
    return [{ id: newId(), title: rootTopic.title || fallbackTitle, rootTopic }];
  }

  const coordMap = new Map();
  const topicMap = new Map();
  for (const c of contentNodes) {
    const topic = parseCanvasCardToTopic(c);
    topicMap.set(topic.id, topic);
    const x = Number(c.x) || 0;
    const y = Number(c.y) || 0;
    const w = Number(c.width) || 0;
    const h = Number(c.height) || 0;
    coordMap.set(topic.id, { x, y, w, h, cx: x + w / 2, cy: y + h / 2 });
  }

  // Tightest (smallest-area) enclosing group for each content node
  const parsedGroups = groupNodes
    .map((g, idx) => {
      const gx = Number(g.x) || 0;
      const gy = Number(g.y) || 0;
      const gw = Math.max(0, Number(g.width) || 0);
      const gh = Math.max(0, Number(g.height) || 0);
      return {
        id: String(g.id || `group_${idx}`),
        label: String(g.label || '').trim() || 'Group',
        gx,
        gy,
        gw,
        gh,
        area: gw * gh,
      };
    })
    .sort((a, b) => (a.gy - b.gy) || (a.gx - b.gx));

  const enclosingGroupByNodeId = new Map();
  for (const [nodeId, pt] of coordMap.entries()) {
    let bestGroup = null;
    for (const g of parsedGroups) {
      if (pt.cx >= g.gx && pt.cx <= g.gx + g.gw && pt.cy >= g.gy && pt.cy <= g.gy + g.gh) {
        if (!bestGroup || g.area < bestGroup.area) {
          bestGroup = g;
        }
      }
    }
    if (bestGroup) enclosingGroupByNodeId.set(nodeId, bestGroup);
  }

  const compareNodeIdsYX = (aId, bId) => {
    const pa = coordMap.get(aId) || { x: 0, y: 0 };
    const pb = coordMap.get(bId) || { x: 0, y: 0 };
    return (pa.y - pb.y) || (pa.x - pb.x);
  };

  // Build adjacency over content nodes
  const outAdj = new Map();
  const inDegree = new Map();
  const outDegree = new Map();
  for (const id of topicMap.keys()) {
    outAdj.set(id, []);
    inDegree.set(id, 0);
    outDegree.set(id, 0);
  }

  const validEdges = [];
  for (const e of rawEdges) {
    if (!e || !topicMap.has(e.fromNode) || !topicMap.has(e.toNode)) continue;
    validEdges.push(e);
    if (e.xmindRelationship === true) continue;
    outAdj.get(e.fromNode).push({ to: e.toNode, edge: e });
    outDegree.set(e.fromNode, (outDegree.get(e.fromNode) || 0) + 1);
    inDegree.set(e.toNode, (inDegree.get(e.toNode) || 0) + 1);
  }

  const connectedIds = [];
  const edgelessIds = [];
  for (const id of topicMap.keys()) {
    if ((inDegree.get(id) || 0) + (outDegree.get(id) || 0) > 0) connectedIds.push(id);
    else edgelessIds.push(id);
  }
  edgelessIds.sort(compareNodeIdsYX);

  const relationships = [];
  const treeRootIds = [];

  if (validEdges.length > 0) {
    const reachCache = new Map();
    const getReachCount = (startId) => {
      if (reachCache.has(startId)) return reachCache.get(startId);
      const seen = new Set([startId]);
      const q = [startId];
      while (q.length > 0) {
        const cur = q.shift();
        for (const { to } of outAdj.get(cur) || []) {
          if (!seen.has(to)) {
            seen.add(to);
            q.push(to);
          }
        }
      }
      reachCache.set(startId, seen.size);
      return seen.size;
    };

    const visited = new Set();
    const usedTreeEdges = new Set();

    while (visited.size < connectedIds.length) {
      const unvisited = connectedIds.filter((id) => !visited.has(id));
      let candidates = unvisited.filter((id) => (inDegree.get(id) || 0) === 0);
      if (candidates.length === 0) candidates = unvisited;

      candidates.sort((a, b) => {
        const rDiff = getReachCount(b) - getReachCount(a);
        if (rDiff !== 0) return rDiff;
        return compareNodeIdsYX(a, b);
      });

      const rootCand = candidates[0];
      visited.add(rootCand);
      treeRootIds.push(rootCand);

      const queue = [rootCand];
      while (queue.length > 0) {
        const u = queue.shift();
        const uTopic = topicMap.get(u);
        const outgoing = [...(outAdj.get(u) || [])].sort((a, b) => compareNodeIdsYX(a.to, b.to));
        for (const { to: v, edge } of outgoing) {
          if (!visited.has(v) && v !== u) {
            visited.add(v);
            usedTreeEdges.add(edge);
            uTopic.children.push(topicMap.get(v));
            queue.push(v);
          }
        }
      }
    }

    for (const edge of validEdges) {
      if (!usedTreeEdges.has(edge)) {
        relationships.push({
          id: edge.id || newId(),
          end1Id: edge.fromNode,
          end2Id: edge.toNode,
          ...(edge.label ? { title: String(edge.label) } : {}),
        });
      }
    }
  }

  // Cluster edgeless nodes enclosed inside spatial groups
  const syntheticGroupIds = new Set();
  const edgelessGroupBranches = [];
  const looseEdgelessTopics = [];

  if (edgelessIds.length === 1 && connectedIds.length === 0 && parsedGroups.length === 0) {
    // Single standalone card canvas -> direct rootTopic
    const onlyTopic = topicMap.get(edgelessIds[0]);
    return [{ id: newId(), title: onlyTopic.title || fallbackTitle, rootTopic: onlyTopic }];
  }

  const groupedEdgeless = new Map();
  for (const id of edgelessIds) {
    const g = enclosingGroupByNodeId.get(id);
    if (g) {
      if (!groupedEdgeless.has(g.id)) groupedEdgeless.set(g.id, []);
      groupedEdgeless.get(g.id).push(topicMap.get(id));
    } else {
      looseEdgelessTopics.push(topicMap.get(id));
    }
  }

  for (const g of parsedGroups) {
    const members = groupedEdgeless.get(g.id);
    if (members && members.length > 0) {
      const branchId = !topicMap.has(g.id) ? g.id : newId();
      const groupBranch = { id: branchId, title: g.label || 'Group', children: members };
      syntheticGroupIds.add(branchId);
      enclosingGroupByNodeId.set(branchId, g);
      edgelessGroupBranches.push(groupBranch);
    }
  }

  let rootTopic;
  if (treeRootIds.length === 1) {
    rootTopic = topicMap.get(treeRootIds[0]);
    rootTopic.children.push(...edgelessGroupBranches, ...looseEdgelessTopics);
  } else {
    const topChildren = [
      ...treeRootIds.map((id) => topicMap.get(id)),
      ...edgelessGroupBranches,
      ...looseEdgelessTopics,
    ];
    rootTopic = { id: newId(), title: fallbackTitle, children: topChildren };
  }

  // Emit boundaries on parents where contiguous sibling children share an enclosing group
  function annotateGroupBoundaries(parent) {
    const children = parent.children || [];
    if (children.length === 0) return;

    if (!syntheticGroupIds.has(parent.id)) {
      const parentGroup = enclosingGroupByNodeId.get(parent.id) || null;
      const boundaries = [];
      let runStart = -1;
      let runGroup = null;

      const flushRun = (endIdx) => {
        if (runGroup && runStart !== -1 && endIdx >= runStart) {
          // Emit boundary when contiguous siblings share an enclosing group (either >=2 siblings, or 1 sibling inside a group outside parent)
          if (endIdx > runStart || !parentGroup || parentGroup.id !== runGroup.id) {
            boundaries.push({
              id: newId(),
              title: runGroup.label || 'Group',
              range: `(${runStart},${endIdx})`,
            });
          }
        }
        runStart = -1;
        runGroup = null;
      };

      for (let i = 0; i < children.length; i++) {
        const ch = children[i];
        const chGroup = syntheticGroupIds.has(ch.id) ? null : (enclosingGroupByNodeId.get(ch.id) || null);
        const effGroup = chGroup && (!parentGroup || chGroup.id !== parentGroup.id) ? chGroup : null;

        if (effGroup && runGroup && effGroup.id === runGroup.id) {
          // Continue run
        } else {
          if (runGroup) flushRun(i - 1);
          if (effGroup) {
            runStart = i;
            runGroup = effGroup;
          }
        }
      }
      if (runGroup) flushRun(children.length - 1);
      if (boundaries.length > 0) {
        parent.boundaries = [...(parent.boundaries || []), ...boundaries];
      }
    }

    for (const ch of children) annotateGroupBoundaries(ch);
  }

  annotateGroupBoundaries(rootTopic);

  return [
    {
      id: newId(),
      title: rootTopic.title || fallbackTitle,
      rootTopic,
      ...(relationships.length ? { relationships } : {}),
    },
  ];
}

function parseBoundaryRange(b, childCount) {
  if (!b || childCount <= 0) return null;
  let start = null;
  let end = null;
  if (typeof b.range === 'string') {
    const m = b.range.match(/^\(?\s*(\d+)\s*,\s*(\d+)\s*\)?$/);
    if (m) {
      start = parseInt(m[1], 10);
      end = parseInt(m[2], 10);
    }
  }
  if (start === null && typeof (b.startIndex ?? b.start_index ?? b.start) === 'number') {
    start = b.startIndex ?? b.start_index ?? b.start;
    end = b.endIndex ?? b.end_index ?? b.end ?? start;
  }
  if (start === null || end === null || Number.isNaN(start) || Number.isNaN(end)) return null;
  const s = Math.max(0, Math.min(childCount - 1, start));
  const e = Math.max(s, Math.min(childCount - 1, end));
  return [s, e];
}

function formatTopicForCanvasCard(node, depth) {
  const mIds = getMarkerIds(node);
  let taskPrefix = '';
  if (mIds.includes('task-done')) taskPrefix = '[x] ';
  else if (mIds.some((m) => m.startsWith('task-') && m !== 'task-start')) taskPrefix = '[/] ';
  else if (mIds.includes('task-start')) taskPrefix = '[ ] ';

  let prioBadge = '';
  const pm = mIds.find((m) => /^priority-[1-4]$/.test(m));
  if (pm) prioBadge = `[P${pm.slice(-1)}] `;

  let iconPrefix = '';
  if (mIds.some((m) => m.startsWith('flag-'))) iconPrefix += '🚩 ';
  if (mIds.some((m) => m.startsWith('star-'))) iconPrefix += '⭐ ';

  const headingHashes = depth === 0 ? '# ' : depth === 1 ? '## ' : '### ';
  const lines = [`${headingHashes}${taskPrefix}${prioBadge}${iconPrefix}${node.title || 'Topic'}`];

  if (Array.isArray(node.labels) && node.labels.length > 0) {
    lines.push(`Labels: ${node.labels.map((l) => `\`${l}\``).join(', ')}`);
  }
  if (node.notes) {
    lines.push('', String(node.notes).trim());
  }
  if (node.href && !/^https?:\/\//i.test(node.href)) {
    lines.push('', `[Link](${node.href})`);
  }
  return lines.join('\n');
}

// Canvas stores fixed pixel dimensions. Obsidian wraps whole words before
// breaking oversized runs. Counting characters alone underestimates e.g.
// repeated "DOCUMENT" headings where only one full word fits per line.
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });
const cardWords = new Intl.Segmenter('en', { granularity: 'word' });
function canvasRows(line, size, available) {
  const width = ch => {
    if (/^\s+$/u.test(ch)) return 0.33;
    if (/^[MW@#%&]$/.test(ch)) return 1;
    if (/^[ilI|.,:;!'"]$/.test(ch)) return 0.35;
    if (/^[A-Z]$/.test(ch)) return 0.76;
    return /^[\x00-\x7f]$/.test(ch) ? 0.63 : 1.03;
  };
  const limit = available / size;
  let rows = 1, used = 0, gap = 0;
  const place = advance => {
    if (used && used + gap + advance > limit) { rows++; used = 0; }
    used += (used ? gap : 0) + advance;
    gap = 0;
  };
  for (const { segment } of cardWords.segment(line)) {
    if (/^\s+$/u.test(segment)) { gap = 0.33; continue; }
    const units = Array.from(graphemes.segment(segment), item => width(item.segment));
    const advance = units.reduce((sum, w) => sum + w, 0);
    if (advance > limit || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(segment)) {
      for (const unit of units) place(unit);
    } else place(advance);
  }
  return rows;
}

function canvasHeight(text, width, depth) {
  let total = 44;
  for (const [i, line] of text.split('\n').entries()) {
    const heading = i === 0;
    const size = heading ? [27, 24, 22][Math.min(depth, 2)] : 17;
    const content = heading ? line.replace(/^#{1,3} /, '') : line;
    const rows = canvasRows(content, size, width - 48);
    total += Math.ceil(rows * size * (heading ? 1.36 : 1.65));
  }
  return Math.max(96, total);
}

export function sheetsToJsonCanvas(sheets) {
  const output = { nodes: [], edges: [], xmindSheets: [] };
  let y = 0;
  for (const [i, sheet] of sheets.entries()) {
    if (!sheet?.rootTopic) throw new Error(`Missing root on Canvas sheet ${i}`);
    const { nodes, edges } = layoutCanvasSheet(sheet);
    const top = nodes.reduce((value, card) => Math.min(value, card.y), Infinity);
    let bottom = y;
    for (const card of nodes) {
      card.y += y - top;
      card.xmindSheet = i;
      output.nodes.push(card);
      bottom = Math.max(bottom, card.y + card.height);
    }
    y = bottom + 200;
    output.edges.push(...edges);
    output.xmindSheets.push({ id: sheet.id, title: sheet.title || sheet.rootTopic.title });
  }
  return JSON.stringify(output, null, 2);
}

function layoutCanvasSheet(sheet) {
  const H_GAP = 120;
  const V_GAP = 32;
  const BOUNDARY_TOP_PAD = 44;
  const BOUNDARY_BOTTOM_PAD = 28;

  const usedIds = new Set();
  const layoutMeta = new WeakMap();

  function prepareLayout(node, depth) {
    let id = String(node.id || '').trim();
    if (!id || usedIds.has(id)) id = newId();
    usedIds.add(id);

    const cardText = formatTopicForCanvasCard(node, depth);
    const width = depth === 0 ? 340 : 300;
    const height = canvasHeight(cardText, width, depth);

    const children = node.children || [];
    const parsedBoundaries = (node.boundaries || [])
      .map((b) => {
        const range = parseBoundaryRange(b, children.length);
        return range ? { id: b.id || newId(), title: b.title || 'Group', start: range[0], end: range[1] } : null;
      })
      .filter(Boolean);

    const boundaryStarts = new Set(parsedBoundaries.map((b) => b.start));
    const boundaryEnds = new Set(parsedBoundaries.map((b) => b.end));

    let childrenSpan = 0;
    children.forEach((ch, idx) => {
      const chMeta = prepareLayout(ch, depth + 1);
      if (idx > 0) childrenSpan += V_GAP;
      if (boundaryStarts.has(idx)) childrenSpan += BOUNDARY_TOP_PAD;
      childrenSpan += chMeta.subtreeSpan;
      if (boundaryEnds.has(idx)) childrenSpan += BOUNDARY_BOTTOM_PAD;
    });

    const subtreeSpan = Math.max(height, childrenSpan);
    const meta = {
      id,
      depth,
      cardText,
      width,
      height,
      childrenSpan,
      subtreeSpan,
      parsedBoundaries,
      boundaryStarts,
      boundaryEnds,
      x: 0,
      y: 0,
    };
    layoutMeta.set(node, meta);
    return meta;
  }

  prepareLayout(sheet.rootTopic, 0);

  const cardNodes = [];
  const treeEdges = [];
  const cardById = new Map();

  function placeLayout(node, x, topY) {
    const meta = layoutMeta.get(node);
    meta.x = Math.round(x);
    meta.y = Math.round(topY + (meta.subtreeSpan - meta.height) / 2);

    const isWebLink = Boolean(node.href && /^https?:\/\//i.test(node.href));
    const cardObj = isWebLink
      ? {
          id: meta.id,
          type: 'link',
          x: meta.x,
          y: meta.y,
          width: meta.width,
          height: meta.height,
          url: node.href,
          text: meta.cardText,
        }
      : {
          id: meta.id,
          type: 'text',
          x: meta.x,
          y: meta.y,
          width: meta.width,
          height: meta.height,
          text: meta.cardText,
        };
    if (node.title?.includes('\n')) cardObj.xmindTitleLines = node.title.split('\n').length;
    if (node.collapsed) cardObj.xmindCollapsed = true;
    if (node._detached) cardObj.xmindDetached = true;
    if (getMarkerIds(node).length) cardObj.xmindMarkers = getMarkerIds(node);
    cardNodes.push(cardObj);
    cardById.set(meta.id, cardObj);

    const children = node.children || [];
    let curY = topY + (meta.subtreeSpan - meta.childrenSpan) / 2;
    const childX = x + meta.width + H_GAP;

    children.forEach((ch, idx) => {
      const chMeta = layoutMeta.get(ch);
      if (idx > 0) curY += V_GAP;
      if (meta.boundaryStarts.has(idx)) curY += BOUNDARY_TOP_PAD;
      placeLayout(ch, childX, curY);
      curY += chMeta.subtreeSpan;
      if (meta.boundaryEnds.has(idx)) curY += BOUNDARY_BOTTOM_PAD;

      treeEdges.push({
        id: newId(),
        fromNode: meta.id,
        fromSide: 'right',
        toNode: chMeta.id,
        toSide: 'left',
      });
    });
  }

  placeLayout(sheet.rootTopic, 0, 0);

  // Compute group nodes (post-order so outer boundaries enclose inner group boxes cleanly)
  const groupNodes = [];
  function collectBoundaryGroups(node) {
    const children = node.children || [];
    const childSubtreeBounds = children.map((ch) => collectBoundaryGroups(ch));

    const meta = layoutMeta.get(node);
    let minX = meta.x;
    let minY = meta.y;
    let maxX = meta.x + meta.width;
    let maxY = meta.y + meta.height;
    for (const cb of childSubtreeBounds) {
      minX = Math.min(minX, cb.minX);
      minY = Math.min(minY, cb.minY);
      maxX = Math.max(maxX, cb.maxX);
      maxY = Math.max(maxY, cb.maxY);
    }

    for (const b of meta.parsedBoundaries) {
      let bMinX = Infinity;
      let bMinY = Infinity;
      let bMaxX = -Infinity;
      let bMaxY = -Infinity;
      for (let i = b.start; i <= b.end; i++) {
        const cb = childSubtreeBounds[i];
        if (!cb) continue;
        bMinX = Math.min(bMinX, cb.minX);
        bMinY = Math.min(bMinY, cb.minY);
        bMaxX = Math.max(bMaxX, cb.maxX);
        bMaxY = Math.max(bMaxY, cb.maxY);
      }
      if (Number.isFinite(bMinX)) {
        const gx = Math.round(bMinX - 24);
        const gy = Math.round(bMinY - 36);
        const gw = Math.round(bMaxX - bMinX + 48);
        const gh = Math.round(bMaxY - bMinY + 56);
        let gid = String(b.id || newId());
        if (usedIds.has(gid)) gid = newId();
        usedIds.add(gid);
        groupNodes.push({
          id: gid,
          type: 'group',
          x: gx,
          y: gy,
          width: gw,
          height: gh,
          label: b.title || 'Group',
        });
        minX = Math.min(minX, gx);
        minY = Math.min(minY, gy);
        maxX = Math.max(maxX, gx + gw);
        maxY = Math.max(maxY, gy + gh);
      }
    }

    return { minX, minY, maxX, maxY };
  }

  collectBoundaryGroups(sheet.rootTopic);
  // Reverse so outer enclosing groups appear before inner nested groups in z-order
  groupNodes.reverse();

  const relEdges = [];
  for (const rel of sheet.relationships || []) {
    const src = cardById.get(rel?.end1Id);
    const dst = cardById.get(rel?.end2Id);
    if (!src || !dst) continue;
    const dx = (dst.x + dst.width / 2) - (src.x + src.width / 2);
    const dy = (dst.y + dst.height / 2) - (src.y + src.height / 2);
    let fromSide = 'bottom';
    let toSide = 'top';
    if (Math.abs(dx) > Math.abs(dy)) {
      fromSide = dx >= 0 ? 'right' : 'left';
      toSide = dx >= 0 ? 'left' : 'right';
    } else {
      fromSide = dy >= 0 ? 'bottom' : 'top';
      toSide = dy >= 0 ? 'top' : 'bottom';
    }
    let eid = String(rel.id || newId());
    if (usedIds.has(eid)) eid = newId();
    usedIds.add(eid);
    relEdges.push({
      id: eid,
      xmindRelationship: true,
      fromNode: src.id,
      fromSide,
      toNode: dst.id,
      toSide,
      ...(rel.title ? { label: String(rel.title) } : {}),
    });
  }

  return { nodes: [...groupNodes, ...cardNodes], edges: [...treeEdges, ...relEdges] };
}

// ============================================================================
// Action Checklist (`tasks_md`) & Enterprise QA Exports (`testlink_xml`, `zentao_csv`, `metersphere`, `tapd`)
// ============================================================================

function decodeVscodeFileLine(href) {
  if (!href) return null;
  const m = String(href).trim().match(/^vscode:\/\/file(\/.+)$/i);
  if (!m) return null;
  const raw = m[1].replace(/:\d+(?::\d+)?$/, (pos) => pos);
  // Keep the UNC authority (`//wsl.localhost/...`, `//server/share/...`).
  let decoded = safeDecodeUri(raw);
  decoded = /^\/\/[^/]/.test(decoded) ? decoded : decoded.replace(/^\/+/, '/');
  if (/^\/[A-Za-z]:\//.test(decoded)) decoded = decoded.slice(1);
  return decoded;
}

/**
 * Extracts actionable tasks across Xmind `sheets`, grouped by Level-1 branch and sorted `P1` -> `P4`.
 */
export function sheetsToTasksMarkdown(sheets, { lang = 'auto' } = {}) {
  const list = Array.isArray(sheets) ? sheets.filter((s) => s && s.rootTopic) : [];
  const isZh = lang === 'zh' || (lang === 'auto' && detectCjkInSheets(list));
  const sectionsOut = [];

  for (const sheet of list) {
    const root = sheet.rootTopic;
    const nodeTitleById = new Map();
    const indexNodes = (n) => {
      if (n.id) nodeTitleById.set(n.id, n.title || 'Topic');
      for (const ch of n.children || []) indexNodes(ch);
    };
    indexNodes(root);

    const incomingRels = new Map();
    const outgoingRels = new Map();
    for (const rel of sheet.relationships || []) {
      if (!rel?.end1Id || !rel?.end2Id) continue;
      if (!incomingRels.has(rel.end2Id)) incomingRels.set(rel.end2Id, []);
      incomingRels.get(rel.end2Id).push(rel);
      if (!outgoingRels.has(rel.end1Id)) outgoingRels.set(rel.end1Id, []);
      outgoingRels.get(rel.end1Id).push(rel);
    }

    const branchGroups = new Map();
    let orderSeq = 0;

    function inspectNode(node, ancestors) {
      const mIds = getMarkerIds(node);
      const rawTitle = String(node.title || '').trim();
      const cbMatch = rawTitle.match(/^\s*(?:[-*+]\s*)?\[([ xX\/-])\]\s+([\s\S]*)$/);
      const todoMatch = rawTitle.match(/^\s*(?:TODO|FIXME|ACTION|TASK|待办)\b[:：\s-]*([\s\S]*)$/i);

      const prioMarker = mIds.find((m) => /^priority-[1-4]$/.test(m));
      const hasTaskMarker = mIds.some((m) => m.startsWith('task-'));
      const hasFlagRed = mIds.includes('flag-red') || mIds.some((m) => m.startsWith('flag-'));
      const hasStarOrange = mIds.includes('star-orange') || mIds.some((m) => m.startsWith('star-'));

      const isActionable = Boolean(prioMarker || hasTaskMarker || hasFlagRed || hasStarOrange || cbMatch || todoMatch);

      if (isActionable) {
        let checkbox = '- [ ]';
        if (mIds.includes('task-done') || (cbMatch && cbMatch[1].toLowerCase() === 'x')) {
          checkbox = '- [x]';
        } else if (
          mIds.some((m) => m.startsWith('task-') && m !== 'task-done' && m !== 'task-start') ||
          (cbMatch && (cbMatch[1] === '/' || cbMatch[1] === '-'))
        ) {
          checkbox = '- [/]';
        }

        let prioNum = prioMarker ? parseInt(prioMarker.slice(-1), 10) : 99;
        if (prioNum === 99) {
          const titlePrio = rawTitle.match(/(?:^|[\s[【(])P([1-4])(?:[\]】)\s:]|$)/i);
          const labelPrio = (node.labels || [])
            .map((l) => String(l).trim().match(/^P([1-4])$/i))
            .find(Boolean);
          if (titlePrio) prioNum = parseInt(titlePrio[1], 10);
          else if (labelPrio) prioNum = parseInt(labelPrio[1], 10);
        }

        const sortWeight = prioNum <= 4 ? prioNum : hasFlagRed ? 5 : hasStarOrange ? 6 : 7;
        let displayTitle = cbMatch ? cbMatch[2].trim() : rawTitle;
        displayTitle = displayTitle.replace(/^(?:\[P[1-4]\]|【P[1-4]】)\s*/i, '').trim() || rawTitle || 'Task';

        const level1Branch = ancestors.length >= 2 ? ancestors[1].title : (ancestors[0]?.title || root.title || 'General');
        const breadcrumbAncestors = ancestors.length >= 2 ? ancestors.slice(1) : [];
        const breadcrumb = breadcrumbAncestors.map((a) => a.title).filter(Boolean).join(' › ');

        const vscodeLoc = decodeVscodeFileLine(node.href);

        const blockerDetails = [];
        if (node.id) {
          for (const rel of incomingRels.get(node.id) || []) {
            const srcTitle = nodeTitleById.get(rel.end1Id) || rel.end1Id;
            const relLabel = rel.title ? ` (${rel.title})` : '';
            blockerDetails.push(
              isZh ? `前置依赖: ${srcTitle}${relLabel}` : `Blocked by: ${srcTitle}${relLabel}`
            );
          }
          for (const rel of outgoingRels.get(node.id) || []) {
            const dstTitle = nodeTitleById.get(rel.end2Id) || rel.end2Id;
            const relLabel = rel.title ? ` (${rel.title})` : '';
            blockerDetails.push(
              isZh ? `阻塞/关联: ${dstTitle}${relLabel}` : `Blocks: ${dstTitle}${relLabel}`
            );
          }
        }

        if (!branchGroups.has(level1Branch)) branchGroups.set(level1Branch, []);
        branchGroups.get(level1Branch).push({
          seq: orderSeq++,
          checkbox,
          prioNum,
          sortWeight,
          hasFlagRed,
          hasStarOrange,
          displayTitle,
          breadcrumb,
          vscodeLoc,
          href: node.href || '',
          labels: node.labels || [],
          notes: node.notes || '',
          blockerDetails,
        });
      }

      const nextAncestors = [...ancestors, node];
      for (const ch of node.children || []) {
        inspectNode(ch, nextAncestors);
      }
    }

    inspectNode(root, []);

    const headingTitle = root.title || sheet.title || (isZh ? '行动清单' : 'Action Checklist');
    const lines = [`# ${headingTitle}`];

    if (branchGroups.size === 0) {
      lines.push('', isZh ? '_未检测到包含优先级或任务标记的待办节点。_' : '_No actionable tasks found._');
      sectionsOut.push(lines.join('\n'));
      continue;
    }

    for (const [branchName, items] of branchGroups.entries()) {
      lines.push('', `## ${branchName}`);
      items.sort((a, b) => (a.sortWeight - b.sortWeight) || (a.seq - b.seq));
      for (const it of items) {
        const badges = [];
        if (it.prioNum >= 1 && it.prioNum <= 4) badges.push(`[P${it.prioNum}]`);
        if (it.hasFlagRed) badges.push('🚩');
        if (it.hasStarOrange) badges.push('⭐');

        const badgeStr = badges.length ? `${badges.join(' ')} ` : '';
        const crumbStr = it.breadcrumb ? ` _(${it.breadcrumb})_` : '';
        let linkStr = '';
        if (it.vscodeLoc) {
          linkStr = ` — [\`${it.vscodeLoc}\`](${it.href})`;
        } else if (it.href) {
          linkStr = ` — [Link](${it.href})`;
        }
        const labelStr = it.labels.length ? ` ${it.labels.map((l) => `\`${l}\``).join(' ')}` : '';

        lines.push(`${it.checkbox} ${badgeStr}**${it.displayTitle}**${crumbStr}${linkStr}${labelStr}`);
        for (const blk of it.blockerDetails) {
          lines.push(`  - ⚠️ ${blk}`);
        }
        if (it.notes) {
          for (const nl of String(it.notes).replace(/\r\n?/g, '\n').split('\n')) {
            if (nl.trim()) lines.push(`  > ${nl.trim()}`);
          }
        }
      }
    }

    sectionsOut.push(lines.join('\n'));
  }

  return (sectionsOut.join('\n\n---\n\n').trimEnd() || '# Action Checklist') + '\n';
}

/**
 * Converts a supported file on disk into normalized Xmind `sheets`.
 */
export function convertFileToSheets(sourceFilepath) {
  if (!existsSync(sourceFilepath)) {
    throw new Error(`Source file not found: ${sourceFilepath}`);
  }
  const resolvedSource = resolvePath(sourceFilepath);
  const baseDir = dirname(resolvedSource);
  const ext = extname(resolvedSource).toLowerCase();
  const baseTitle = basename(resolvedSource, ext) || 'Mind Map';

  if (ext === '.md' || ext === '.markdown') {
    const text = readFileSync(resolvedSource, 'utf8');
    const headers = [...text.matchAll(/^<!-- xmind-sheet (\S+) -->\s*$/gm)];
    if (headers.length && !text.slice(0, headers[0].index).trim()) {
      return headers.map((match, i) => {
        const sheet = parseToken(match[1]);
        const section = text.slice(match.index + match[0].length, headers[i + 1]?.index ?? text.length);
        return { id: String(sheet.id || newId()), title: String(sheet.title || 'Sheet ' + (i + 1)),
          rootTopic: parseMarkdownToTopic(section, baseTitle, { baseDir }) };
      });
    }
    return [{ id: newId(), title: 'Sheet 1', rootTopic: parseMarkdownToTopic(text, baseTitle, { baseDir }) }];
  }
  if (ext === '.txt' || ext === '.text') {
    const text = readFileSync(resolvedSource, 'utf8');
    return [{ id: newId(), title: 'Sheet 1', rootTopic: parseTextOutlineToTopic(text, baseTitle) }];
  }
  if (ext === '.html' || ext === '.htm') {
    const text = readFileSync(resolvedSource, 'utf8');
    return [{ id: newId(), title: 'Sheet 1', rootTopic: parseHtmlToTopic(text, baseTitle, { baseDir }) }];
  }
  if (ext === '.csv' || ext === '.tsv') {
    const text = readFileSync(resolvedSource, 'utf8');
    const rows = parseDelimitedRows(text, ext === '.tsv' ? '\t' : ',');
    return [{ id: newId(), title: baseTitle, rootTopic: rowsToTopicTree(rows, baseTitle) }];
  }
  if (ext === '.docx') {
    return [{ id: newId(), title: 'Sheet 1', rootTopic: parseDocxBuffer(readFileSync(resolvedSource), baseTitle) }];
  }
  if (ext === '.xlsx') {
    return parseXlsxBuffer(readFileSync(resolvedSource), baseTitle);
  }
  if (ext === '.opml') {
    return parseOpmlToSheets(readFileSync(resolvedSource, 'utf8'), baseTitle);
  }
  if (ext === '.mm') {
    return parseFreemindToSheets(readFileSync(resolvedSource, 'utf8'), baseTitle);
  }
  if (ext === '.canvas') {
    return parseJsonCanvasToSheets(readFileSync(resolvedSource, 'utf8'), baseTitle);
  }

  throw new Error(
    `Unsupported source format "${ext}". Supported formats: .md, .txt, .html, .docx, .xlsx, .csv, .tsv, .opml, .mm, .canvas.`
  );
}

export function topicToMarkdown(node, depth = 0) {
  const pad = '  '.repeat(Math.max(0, depth - 2));
  const prefix = depth < 2 ? '#'.repeat(depth + 1) + ' ' : pad + '- ';
  const markers = getMarkerIds(node);
  const task = markers.includes('task-done') ? '[x] ' : markers.some(m => m.startsWith('task-')) ? '[ ] ' : '';
  const title = String(node.title ?? '').replace(/\r\n?|\n/g, '<br>');
  const href = sanitizeHref(node.href);
  const link = href && !/[\s)]/.test(href) && !title.includes(']');
  const meta = {
    id: node.id, labels: node.labels, markers: markers.length ? markers : undefined,
    ...(href && !link ? { href } : {}), collapsed: node.collapsed, detached: node._detached,
    ...(/[\r\n]/.test(node.title || '') ? { multiline: node.title } : {}),
  };
  const bodyIndent = depth >= 2 ? pad + '  ' : '';
  const lines = [prefix + task + (link ? `[${title}](${href})` : title)];
  lines.push(`${bodyIndent}<!-- xmind-topic ${metadataToken(meta)} -->`);
  if (node.notes) for (const line of node.notes.split(/\r\n?|\n/)) lines.push(bodyIndent + '> ' + line);
  for (const child of node.children || []) lines.push(topicToMarkdown(child, depth + 1));
  return lines.join('\n') + (depth ? '' : '\n');
}

export function topicToMermaid(node) {
  const safe = s => String(s || 'Topic').replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r\n?|\n/g, '<br/>');
  const lines = ['mindmap', `  root(("${safe(node.title)}"))`];
  let i = 0;
  function walk(children, indent) {
    const pad = '  '.repeat(indent);
    for (const ch of children || []) {
      lines.push(`${pad}n${++i}["${safe(ch.title)}"]`);
      walk(ch.children, indent + 1);
    }
  }
  walk(node.children, 2);
  return lines.join('\n') + '\n';
}

export function exportSheets(sheets, format = 'markdown', options = {}) {
  const fmt = String(format || 'markdown').toLowerCase();
  if (fmt === 'json') {
    return JSON.stringify(
      sheets.map((s) => ({
        id: s.id,
        title: s.title,
        rootTopic: stripInternalTopicMeta(s.rootTopic),
        ...(s.theme ? { theme: s.theme } : {}),
        ...(Array.isArray(s.relationships) && s.relationships.length ? { relationships: s.relationships } : {}),
      })),
      null,
      2
    );
  }
  if (fmt === 'mermaid' || fmt === 'mmd') {
    // A Mermaid file holds exactly one diagram. Nest additional sheets under one root.
    if (sheets.length <= 1) return topicToMermaid(sheets[0]?.rootTopic || { title: 'Mind Map' });
    return topicToMermaid({ title: 'Workbook', children: sheets.map((s) => ({ ...s.rootTopic, title: s.title || s.rootTopic?.title })) });
  }
  if (fmt === 'opml') {
    return sheetsToOpml(sheets);
  }
  if (fmt === 'mm' || fmt === 'freemind') {
    return sheetsToFreemind(sheets);
  }
  if (fmt === 'canvas' || fmt === 'jsoncanvas') {
    return sheetsToJsonCanvas(sheets);
  }
  if (fmt === 'tasks_md' || fmt === 'tasks') {
    return sheetsToTasksMarkdown(sheets, options);
  }
  if (fmt === 'testlink_xml' || fmt === 'testlink') {
    return sheetsToTestLinkXml(sheets);
  }
  if (fmt === 'zentao_csv') {
    return sheetsToZenTaoCsv(sheets);
  }
  if (!['markdown', 'md'].includes(fmt)) throw new Error(`Unsupported export format: ${format}`);
  return sheets.map(s => `<!-- xmind-sheet ${metadataToken({ id: s.id, title: s.title })} -->\n${topicToMarkdown(s.rootTopic)}`).join('\n\n---\n\n');
}

function indexToColLetters(idx) {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function sanitizeExcelSheetName(rawName, usedSet, idx) {
  const clean = (v) => {
    let t = String(v ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/[\\/?*[\]:]/g, '_').replace(/\s+/g, ' ').trim();
    if (typeof t.toWellFormed === 'function') t = t.toWellFormed();
    // Excel rejects names that start or end with an apostrophe.
    return t.replace(/^'+|'+$/g, '').trim();
  };
  const cut = (v, n) => clean(Array.from(v).slice(0, n).join(''));
  let s = cut(clean(rawName || `Sheet ${idx + 1}`), 28);
  if (!s) s = `Sheet_${idx + 1}`;
  if (/^history$/i.test(s)) s = `${s}_1`;
  let cand = s;
  let n = 2;
  while (usedSet.has(cand.toLowerCase())) {
    cand = `${cut(s, 25)}_${n++}`;
  }
  usedSet.add(cand.toLowerCase());
  return cand;
}

function detectCjkInSheets(sheets) {
  const sample = (sheets || [])
    .slice(0, 2)
    .map((s) => `${s?.title || ''} ${s?.rootTopic?.title || ''} ${(s?.rootTopic?.children || []).map((c) => c.title).join(' ')}`)
    .join(' ');
  return /[\u4e00-\u9fff]/.test(sample);
}

function extractPriorityFromChain(nodes) {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    const markers = (n.markers || []).map((m) => String(typeof m === 'string' ? m : m?.markerId || ''));
    if (markers.includes('priority-1')) return 'P0';
    if (markers.includes('priority-2')) return 'P1';
    if (markers.includes('priority-3')) return 'P2';
    if (markers.includes('priority-4')) return 'P3';
    for (const lb of n.labels || []) {
      const m = String(lb).trim().match(/^(P[0-3])$/i);
      if (m) return m[1].toUpperCase();
    }
    const tm = String(n.title || '').match(/(?:^|[\s[【(])(P[0-3])(?:[\]】)\s:]|$)/i);
    if (tm) return tm[1].toUpperCase();
  }
  return '';
}

function extractStatusFromMarkers(nodes, isZh) {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const markers = (nodes[i].markers || []).map((m) => String(typeof m === 'string' ? m : m?.markerId || ''));
    if (markers.includes('task-done')) return isZh ? '已完成' : 'Done';
    if (markers.some((m) => m.startsWith('task-') && m !== 'task-start')) return isZh ? '进行中' : 'In Progress';
    if (markers.includes('flag-red')) return isZh ? '阻塞/风险' : 'Blocked';
  }
  return '';
}

const PRECOND_RE = /^(?:前置(?:条件)?|前提|pre-?conditions?)\s*(?:[:：]\s*|(?=$))([\s\S]*)$/i;
const STEP_RE = /^(?:(?:操作)?步骤|测试步骤|steps?)\s*(?:[:：]\s*|(?=$))([\s\S]*)$/i;
const EXPECT_RE = /^(?:预期(?:结果)?|期望(?:结果)?|expected(?:\s+results?)?)\s*(?:[:：]\s*|(?=$))([\s\S]*)$/i;

function parseQaNotesStructured(notesText) {
  const fields = { pre: [], steps: [], exp: [], rest: [] };
  let current = 'rest';
  for (const rawLine of String(notesText || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(PRECOND_RE) || line.match(STEP_RE) || line.match(EXPECT_RE);
    if (match) {
      current = PRECOND_RE.test(line) ? 'pre' : STEP_RE.test(line) ? 'steps' : 'exp';
      if (match[1]) fields[current].push(match[1]);
    } else {
      // Stay in the open section: `前置条件：\n用户已绑定邮箱` is a precondition, not a remark.
      fields[current].push(line);
    }
  }
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.join('\n')]));
}

const STEP_NUMBER = /^(?:(\d+)[.)、．](?!\d)|[（(](\d+)[）)])\s*/;
function stripLeadingStepNumber(line) {
  return String(line || '').trim().replace(STEP_NUMBER, '').trim();
}

function splitNumberedItems(multilineText) {
  return String(multilineText || '').replace(/\r\n?/g, '\n')
    .split(/\n|[;；]\s*(?=(?:\d+[.)、．](?!\d)|[（(]\d+[）)]))/)
    .map(s => s.trim()).filter(Boolean);
}

function pairQaSteps(steps, expected) {
  const number = s => {
    const m = STEP_NUMBER.exec(s);
    return m ? Number(m[1] || m[2]) : null;
  };
  const ids = steps.map(number), expIds = expected.map(number);
  let results = expected;
  if (ids.every(n => n !== null) && expIds.every(n => n !== null) && expected.length &&
      new Set(ids).size === ids.length && new Set(expIds).size === expIds.length &&
      expIds.every(n => ids.includes(n))) {
    const byNumber = new Map(expected.map(s => [number(s), s]));
    results = ids.map(id => byNumber.get(id) || '');
  }
  return { stepItems: steps.map(stripLeadingStepNumber), expItems: results.map(stripLeadingStepNumber) };
}

function formatNumberedLines(items) {
  if (!items || items.length === 0) return '';
  return items.map((it, idx) => `${idx + 1}. ${stripLeadingStepNumber(it)}`).join('\n');
}

/**
 * Extracts structured enterprise QA test cases from a sheet's `rootTopic` while preserving
 * full slash module paths, step lists, expectation lists, preconditions, labels, and notes.
 */
function extractEnterpriseQaCases(rootTopic, isZh = true) {
  const cases = [];
  if (!rootTopic) return cases;

  const cleanTitle = (t) => String(t || '').replace(/^(?:\[P[0-3]\]|【P[0-3]】)\s*/i, '').trim();

  function emit(chainNodes, { pre = '', stepItems = [], expItems = [], includeNoteRestInExp = false } = {}) {
    const nonRoot = chainNodes.slice(1);
    if (nonRoot.length === 0) return;

    const moduleSegments =
      nonRoot.length >= 2
        ? nonRoot.slice(0, -1).map((n) => cleanTitle(n.title)).filter(Boolean)
        : [cleanTitle(rootTopic.title) || '默认模块'];

    const leaf = chainNodes[chainNodes.length - 1];
    const caseTitle = cleanTitle(leaf.title) || moduleSegments[moduleSegments.length - 1] || 'Test Case';
    const prio = extractPriorityFromChain(chainNodes) || 'P2';
    const status = extractStatusFromMarkers(chainNodes, isZh);
    const labels = [
      ...new Set(chainNodes.flatMap((n) => n.labels || []).filter((l) => !/^P[0-3]$/i.test(String(l).trim()))),
    ];

    const noteFields = parseQaNotesStructured(leaf.notes);
    const finalPre = [pre, noteFields.pre].filter(Boolean).join('\n');
    const mergedSteps = [...stepItems, ...splitNumberedItems(noteFields.steps)];
    if (mergedSteps.length === 0) mergedSteps.push(caseTitle);

    const mergedExps = [...expItems, ...splitNumberedItems(noteFields.exp)];
    if (includeNoteRestInExp && noteFields.rest) {
      mergedExps.push(...splitNumberedItems(noteFields.rest));
    }

    cases.push({
      moduleSegments,
      moduleSlashPath: '/' + moduleSegments.map((s) => s.replace(/\//g, '／')).join('/'),
      caseTitle,
      prio,
      status,
      labels,
      preconditions: finalPre,
      ...pairQaSteps(mergedSteps, mergedExps),
      notesRest: noteFields.rest || '',
    });
  }

  function walk(node, chain) {
    const curChain = [...chain, node];
    const children = node.children || [];
    if (children.length === 0) {
      if (curChain.length > 1) emit(curChain, { includeNoteRestInExp: true });
      return;
    }

    const hasSemanticChildren = children.some(
      (c) => PRECOND_RE.test(c.title) || STEP_RE.test(c.title) || EXPECT_RE.test(c.title)
    );
    if (hasSemanticChildren) {
      const preList = [];
      const stepItems = [];
      const expItems = [];
      for (const c of children) {
        let m;
        if ((m = String(c.title).match(PRECOND_RE))) {
          const inline = m[1].trim();
          const sub = (c.children || []).map((x) => x.title.trim()).filter(Boolean).join('; ');
          if (inline) preList.push(inline);
          if (sub) preList.push(sub);
        } else if ((m = String(c.title).match(STEP_RE))) {
          const inline = m[1].trim();
          if (inline) stepItems.push(...splitNumberedItems(inline));
          for (const subCh of c.children || []) {
            if (subCh.title?.trim()) stepItems.push(...splitNumberedItems(subCh.title));
          }
        } else if ((m = String(c.title).match(EXPECT_RE))) {
          const inline = m[1].trim();
          if (inline) expItems.push(...splitNumberedItems(inline));
          for (const subCh of c.children || []) {
            if (subCh.title?.trim()) expItems.push(...splitNumberedItems(subCh.title));
          }
        } else {
          if (c.title?.trim()) stepItems.push(stripLeadingStepNumber(c.title));
          if (c.children?.length) {
            expItems.push(c.children.map((x) => x.title.trim()).filter(Boolean).join('; '));
          }
        }
      }
      emit(curChain, {
        pre: preList.filter(Boolean).join('\n'),
        stepItems,
        expItems,
      });
      return;
    }

    if (curChain.length >= 4 && children.length === 1 && (!children[0].children || children[0].children.length === 0)) {
      emit(curChain, {
        stepItems: [stripLeadingStepNumber(node.title)],
        expItems: [stripLeadingStepNumber(children[0].title)],
      });
      return;
    }

    for (const ch of children) {
      walk(ch, curChain);
    }
  }

  walk(rootTopic, []);
  return cases;
}

function wrapCdata(text) {
  return `<![CDATA[${stripXmlIllegal(text).replace(/\]\]>/g, ']]]]><![CDATA[>')}]]>`;
}

/**
 * Exports normalized Xmind `sheets` to TestLink XML (`<testsuite>` nested modules + `<testcase>`).
 */
export function sheetsToTestLinkXml(sheets) {
  const list = Array.isArray(sheets) ? sheets.filter((s) => s && s.rootTopic) : [];
  const isZh = detectCjkInSheets(list);

  function prioToImportance(prio) {
    if (prio === 'P0' || prio === 'P1') return '3';
    if (prio === 'P3') return '1';
    return '2';
  }

  function buildSuiteXmlForSheet(sheet, baseIndent) {
    const cases = extractEnterpriseQaCases(sheet.rootTopic, isZh);
    const rootSuiteName = sheet.rootTopic?.title || sheet.title || 'Test Suite';

    // Build nested module tree: { name, childrenMap: Map<string, SuiteNode>, cases: [] }
    const rootSuite = { name: rootSuiteName, childrenMap: new Map(), cases: [] };
    for (const tc of cases) {
      let cur = rootSuite;
      for (const seg of tc.moduleSegments) {
        if (!cur.childrenMap.has(seg)) {
          cur.childrenMap.set(seg, { name: seg, childrenMap: new Map(), cases: [] });
        }
        cur = cur.childrenMap.get(seg);
      }
      cur.cases.push(tc);
    }

    function renderTestCase(tc, indent) {
      const pad = '  '.repeat(indent);
      const imp = prioToImportance(tc.prio);
      const stepCount = Math.max(1, tc.stepItems.length);
      const stepXmlLines = [];
      for (let i = 0; i < stepCount; i++) {
        const actionText = tc.stepItems[i] || tc.caseTitle;
        let expectedText = '';
        if (tc.expItems.length === stepCount) {
          expectedText = tc.expItems[i] || '';
        } else if (tc.expItems.length > 0) {
          if (stepCount === 1) {
            expectedText = tc.expItems.join('\n');
          } else if (i < tc.expItems.length) {
            expectedText =
              i === stepCount - 1 ? tc.expItems.slice(i).join('\n') : tc.expItems[i];
          }
        }
        stepXmlLines.push(
          `${pad}    <step>\n` +
            `${pad}      <step_number>${i + 1}</step_number>\n` +
            `${pad}      <actions>${wrapCdata(actionText)}</actions>\n` +
            `${pad}      <expectedresults>${wrapCdata(expectedText)}</expectedresults>\n` +
            `${pad}      <execution_type>${wrapCdata('1')}</execution_type>\n` +
            `${pad}    </step>`
        );
      }

      const lines = [
        `${pad}<testcase name="${escapeXmlAttr(tc.caseTitle)}" importance="${imp}">`,
        `${pad}  <summary>${wrapCdata(tc.notesRest || tc.caseTitle)}</summary>`,
        `${pad}  <preconditions>${wrapCdata(tc.preconditions)}</preconditions>`,
        `${pad}  <execution_type>${wrapCdata('1')}</execution_type>`,
        `${pad}  <importance>${wrapCdata(imp)}</importance>`,
        `${pad}  <steps>`,
        ...stepXmlLines,
        `${pad}  </steps>`,
        `${pad}</testcase>`,
      ];
      return lines.join('\n');
    }

    function renderSuite(suiteNode, indent) {
      const pad = '  '.repeat(indent);
      const inner = [];
      for (const childSuite of suiteNode.childrenMap.values()) {
        inner.push(renderSuite(childSuite, indent + 1));
      }
      for (const tc of suiteNode.cases) {
        inner.push(renderTestCase(tc, indent + 1));
      }
      if (inner.length === 0) {
        return `${pad}<testsuite name="${escapeXmlAttr(suiteNode.name)}"/>`;
      }
      return `${pad}<testsuite name="${escapeXmlAttr(suiteNode.name)}">\n${inner.join('\n')}\n${pad}</testsuite>`;
    }

    return renderSuite(rootSuite, baseIndent);
  }

  if (list.length === 0) {
    return '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="Test Suite"/>\n';
  }
  if (list.length === 1) {
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + buildSuiteXmlForSheet(list[0], 0) + '\n';
  }
  const childrenSuites = list.map((s) => buildSuiteXmlForSheet(s, 1)).join('\n');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<testsuite name="${escapeXmlAttr(list[0].title || 'Test Suites')}">\n` +
    `${childrenSuites}\n` +
    '</testsuite>\n'
  );
}

function escapeCsvCell(val) {
  let s = String(val ?? '');
  // Neutralize spreadsheet formula injection (CWE-1236).
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Exports normalized Xmind `sheets` to ZenTao (禅道) UTF-8 BOM CSV format.
 */
export function sheetsToZenTaoCsv(sheets) {
  const list = Array.isArray(sheets) ? sheets.filter((s) => s && s.rootTopic) : [];
  const header = ['所属模块', '用例标题', '前置条件', '步骤', '预期', '关键词', '优先级', '用例类型', '适用阶段'];
  const csvLines = [header.map(escapeCsvCell).join(',')];

  const prioMap = { P0: '1', P1: '2', P2: '3', P3: '4' };

  for (const sheet of list) {
    const cases = extractEnterpriseQaCases(sheet.rootTopic, true);
    for (const tc of cases) {
      const stepsStr = formatNumberedLines(tc.stepItems);
      const expStr = formatNumberedLines(tc.expItems);
      const keywords = tc.labels.join(',');
      const prioNum = prioMap[tc.prio] || '3';
      const row = [
        tc.moduleSlashPath,
        tc.caseTitle,
        tc.preconditions,
        stepsStr,
        expStr,
        keywords,
        prioNum,
        '功能测试',
        '功能测试阶段',
      ];
      csvLines.push(row.map(escapeCsvCell).join(','));
    }
  }

  return '\uFEFF' + csvLines.join('\n') + '\n';
}

function buildMeterSphereRowsForSheet(rootTopic) {
  const headers = [
    '用例名称',
    '所属模块',
    '维护人',
    '用例等级',
    '标签',
    '前置条件',
    '备注',
    '步骤描述',
    '预期结果',
    '编辑模式',
  ];
  const rows = [headers];
  const cases = extractEnterpriseQaCases(rootTopic, true);
  for (const tc of cases) {
    rows.push([
      tc.caseTitle,
      tc.moduleSlashPath,
      '',
      tc.prio || 'P2',
      tc.labels.join(', '),
      tc.preconditions,
      tc.notesRest,
      formatNumberedLines(tc.stepItems),
      formatNumberedLines(tc.expItems),
      'STEP',
    ]);
  }
  return rows;
}

function buildTapdRowsForSheet(rootTopic) {
  const headers = [
    '用例目录',
    '用例名称',
    '需求ID',
    '前置条件',
    '用例步骤',
    '预期结果',
    '用例类型',
    '用例状态',
    '用例等级',
  ];
  const rows = [headers];
  const cases = extractEnterpriseQaCases(rootTopic, true);
  for (const tc of cases) {
    rows.push([
      tc.moduleSlashPath,
      tc.caseTitle,
      '',
      tc.preconditions,
      formatNumberedLines(tc.stepItems),
      formatNumberedLines(tc.expItems),
      '功能测试',
      '正常',
      tc.prio || 'P2',
    ]);
  }
  return rows;
}

function buildTestCaseRowsForSheet(rootTopic, isZh) {
  const headers = isZh
    ? ['用例编号', '所属模块', '子模块', '用例标题', '优先级', '前置条件', '操作步骤', '预期结果', '标签/状态']
    : ['Case ID', 'Module', 'Submodule', 'Test Case Title', 'Priority', 'Preconditions', 'Steps', 'Expected Result', 'Labels / Status'];
  const rows = [headers];
  const cases = extractEnterpriseQaCases(rootTopic, isZh);
  for (const [index, entry] of cases.entries()) {
    const caseId = `TC-${String(index + 1).padStart(3, '0')}`;
    const [moduleName, ...rest] = entry.moduleSegments;
    const tags = [entry.status, ...entry.labels].filter(Boolean).join(', ');
    rows.push([caseId, moduleName, rest.join('/'), entry.caseTitle, entry.prio,
      entry.preconditions, formatNumberedLines(entry.stepItems), formatNumberedLines(entry.expItems), tags]);
  }
  return rows;
}

function buildHierarchyRowsForSheet(rootTopic, isZh) {
  let maxDepth = 0;
  const checkDepth = (n, d) => {
    if (d > maxDepth) maxDepth = d;
    for (const c of n.children || []) checkDepth(c, d + 1);
  };
  checkDepth(rootTopic, 0);
  const levelCols = Math.max(1, maxDepth + 1);
  const headers = [];
  for (let i = 0; i < levelCols; i++) {
    headers.push(isZh ? (i === 0 ? '中心主题' : `${i}级分支`) : (i === 0 ? 'Central Topic' : `Level ${i}`));
  }
  headers.push(
    isZh ? '优先级/标记' : 'Priority / Markers',
    isZh ? '标签' : 'Labels',
    isZh ? '备注' : 'Notes',
    isZh ? '链接' : 'Link'
  );

  headers.push('Xmind ID', 'Xmind parent ID', 'Xmind level', 'Xmind labels', 'Xmind markers', 'Xmind detached', 'Xmind collapsed');
  const rows = [headers];
  const walk = (node, path, parentId) => {
    const titles = [...path, node.title ?? ''];
    const row = new Array(levelCols).fill('');
    titles.forEach((t, i) => { row[i] = t; });
    const id = node.id || newId();
    const markers = getMarkerIds(node);
    const labels = node.labels || [];
    row.push(markers.join(', '), labels.join(', '), node.notes || '', node.href || '',
      id, parentId, String(path.length), JSON.stringify(labels), JSON.stringify(markers),
      node._detached ? '1' : '0', node.collapsed ? '1' : '0');
    rows.push(row);
    for (const child of node.children || []) walk(child, titles, id);
  };
  walk(rootTopic, [], '');
  return rows;
}

function buildWorksheetXml(rows) {
  const colCount = rows.reduce((m, r) => Math.max(m, r.length), 1);
  const colWidths = new Array(colCount).fill(14);
  for (const r of rows) {
    for (let c = 0; c < r.length; c++) {
      const cellStr = String(r[c] ?? '');
      const firstLine = cellStr.split('\n')[0] || '';
      let visualLen = 0;
      for (const ch of firstLine) visualLen += ch.charCodeAt(0) > 0x2e7f ? 2.1 : 1.05;
      colWidths[c] = Math.min(54, Math.max(colWidths[c], Math.ceil(visualLen + 4)));
    }
  }

  const hiddenStart = rows[0].indexOf('Xmind ID');
  const colsXml =
    '<cols>' +
    colWidths.map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"${hiddenStart >= 0 && idx >= hiddenStart ? ' hidden="1"' : ''}/>`).join('') +
    '</cols>';

  const rowsXml = rows
    .map((r, rIdx) => {
      const rowNum = rIdx + 1;
      const isHeader = rIdx === 0;
      const cellsXml = r
        .map((val, cIdx) => {
          const str = String(val ?? '');
          const ref = `${indexToColLetters(cIdx)}${rowNum}`;
          if (str.length > 32767) throw new Error(`Excel cell ${ref} exceeds the 32,767 character limit.`);
          const isPrioHigh = !isHeader && /^P[01]$/i.test(str.trim());
          const styleIdx = isHeader ? 1 : isPrioHigh ? 2 : 0;
          return `<c r="${ref}" s="${styleIdx}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(stripXmlIllegal(str))}</t></is></c>`;
        })
        .join('');
      const htAttr = isHeader ? ' ht="24" customHeight="1"' : '';
      return `<row r="${rowNum}"${htAttr}>${cellsXml}</row>`;
    })
    .join('');

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    colsXml +
    `<sheetData>${rowsXml}</sheetData>` +
    '</worksheet>'
  );
}

/**
 * Exports normalized Xmind `sheets` into a zero-dependency OOXML `.xlsx` workbook `Buffer`.
 * @param {Array} sheets Normalized Xmind sheets
 * @param {{ mode?: 'hierarchy' | 'testcase' | 'metersphere' | 'tapd', platform?: 'generic' | 'metersphere' | 'tapd', lang?: 'auto' | 'en' | 'zh' }} options
 * @returns {Buffer}
 */
export function exportSheetsToXlsxBuffer(sheets, { mode = 'hierarchy', platform = 'generic', lang = 'auto' } = {}) {
  const isZh = lang === 'zh' || (lang === 'auto' && detectCjkInSheets(sheets));
  const normMode = String(mode || 'hierarchy').toLowerCase();
  const normPlatform = String(platform || 'generic').toLowerCase();
  const effectiveMode =
    normMode === 'metersphere' || normPlatform === 'metersphere'
      ? 'metersphere'
      : normMode === 'tapd' || normPlatform === 'tapd'
        ? 'tapd'
        : normMode;

  const usedNames = new Set();
  const filesMap = {
    '[Content_Types].xml': '',
    '_rels/.rels':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>',
    'xl/styles.xml':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="3">' +
      '<font><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FFD9381E"/><name val="Calibri"/></font>' +
      '</fonts>' +
      '<fills count="4">' +
      '<fill><patternFill patternType="none"/></fill>' +
      '<fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF1ED"/></patternFill></fill>' +
      '</fills>' +
      '<borders count="2">' +
      '<border><left/><right/><top/><bottom/><diagonal/></border>' +
      '<border>' +
      '<left style="thin"><color rgb="FFE2E8F0"/></left>' +
      '<right style="thin"><color rgb="FFE2E8F0"/></right>' +
      '<top style="thin"><color rgb="FFE2E8F0"/></top>' +
      '<bottom style="thin"><color rgb="FFE2E8F0"/></bottom>' +
      '<diagonal/>' +
      '</border>' +
      '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="3">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
      '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>' +
      '</cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>',
  };

  const wbSheetsXml = [];
  const wbRelsXml = [
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
  ];
  const ctOverrides = [
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
  ];

  (sheets || []).forEach((s, idx) => {
    const sheetNum = idx + 1;
    const safeName = sanitizeExcelSheetName(s?.title, usedNames, idx);
    let rows;
    if (effectiveMode === 'metersphere') {
      rows = buildMeterSphereRowsForSheet(s.rootTopic);
    } else if (effectiveMode === 'tapd') {
      rows = buildTapdRowsForSheet(s.rootTopic);
    } else if (effectiveMode === 'testcase') {
      rows = buildTestCaseRowsForSheet(s.rootTopic, isZh);
    } else {
      rows = buildHierarchyRowsForSheet(s.rootTopic, isZh);
    }
    filesMap[`xl/worksheets/sheet${sheetNum}.xml`] = buildWorksheetXml(rows);
    wbSheetsXml.push(`<sheet name="${escapeXml(safeName)}" sheetId="${sheetNum}" r:id="rIdSheet${sheetNum}"/>`);
    wbRelsXml.push(
      `<Relationship Id="rIdSheet${sheetNum}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheetNum}.xml"/>`
    );
    ctOverrides.push(
      `<Override PartName="/xl/worksheets/sheet${sheetNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    );
  });

  filesMap['xl/workbook.xml'] =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${wbSheetsXml.join('')}</sheets>` +
    '</workbook>';

  filesMap['xl/_rels/workbook.xml.rels'] =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    wbRelsXml.join('') +
    '</Relationships>';

  filesMap['[Content_Types].xml'] =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    ctOverrides.join('') +
    '</Types>';

  return buildZipBuffer(filesMap);
}
