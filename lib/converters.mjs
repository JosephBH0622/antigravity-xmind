/**
 * @fileoverview Zero-dependency multi-format document ↔ Xmind converters.
 *
 * Inbound (`convertFileToSheets`):
 *   - Markdown (`.md`, `.markdown`): `#`–`######` headings + nested bullet/numbered lists + `>` blockquotes as notes
 *   - Plain Text (`.txt`, `.text`): Tab / space indented outlines
 *   - HTML (`.html`, `.htm`): `<h1>`–`<h6>` headings + `<ul>`/`<ol>`/`<li>` lists
 *   - CSV / TSV (`.csv`, `.tsv`): Hierarchical columns (row path grouping)
 *   - Word (`.docx`): Pure-Node OOXML (`word/document.xml`) heading styles & list levels
 *   - Excel (`.xlsx`): Pure-Node OOXML (`xl/sharedStrings.xml` + `xl/worksheets/sheet*.xml`) multi-sheet converter
 *
 * Outbound (`exportSheets`):
 *   - Markdown (`md` / `markdown`)
 *   - Mermaid Mindmap (`mermaid` / `mmd`)
 *   - Clean JSON (`json`)
 */

import { existsSync, readFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { newId, readZipEntries, stripInternalTopicMeta, unescapeXml } from './xmind_codec.mjs';

function cleanInlineMarkdown(text) {
  return String(text || '')
    .replace(/^\s*\[[ xX]\]\s+/, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

export function parseMarkdownToTopic(mdText, fallbackRootTitle = 'Mind Map') {
  // Strip optional leading YAML frontmatter (`---\n...\n---`) so frontmatter tags/lists do not pollute the mind map
  const withoutFrontmatter = String(mdText || '')
    .replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
  const lines = withoutFrontmatter.replace(/\r\n/g, '\n').split('\n');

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

  function attachAtLevel(level, title) {
    const node = { id: newId(), title: cleanInlineMarkdown(title) || 'Topic', children: [] };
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
      continue;
    }
    if (inCodeBlock || !trimmed || /^---+$/.test(trimmed)) continue;

    const headingMatch = rawLine.match(/^\s*(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const hLevel = headingMatch[1].length;
      const hText = cleanInlineMarkdown(headingMatch[2]);
      if (hLevel === 1 && h1Count === 1 && rootTitle === null && root.children.length === 0) {
        rootTitle = hText;
        root.title = hText;
        stack.length = 1;
        currentHeadingLevel = 1;
        lastCreatedNode = root;
      } else {
        const effLevel = rootTitle !== null ? Math.max(1, hLevel - 1) : hLevel;
        currentHeadingLevel = effLevel;
        attachAtLevel(currentHeadingLevel, hText);
      }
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
      attachAtLevel(currentHeadingLevel + 10 + indentDepth, listMatch[2]);
      continue;
    }

    // Plain paragraph fallback if file is an unbulleted outline
    if (lines.length <= 200) {
      const indentSpaces = (rawLine.match(/^(\s*)/)?.[1] || '').replace(/\t/g, '  ').length;
      if (indentSpaces > 0) {
        attachAtLevel(currentHeadingLevel + 10 + Math.floor(indentSpaces / 2), trimmed);
      }
    }
  }

  // If only 1 top-level child and root kept fallback title, promote that child to root
  if (rootTitle === null && root.children.length === 1 && root.children[0].children.length > 0) {
    return root.children[0];
  }
  return root;
}

export function parseTextOutlineToTopic(txt, fallbackRootTitle = 'Mind Map') {
  const lines = String(txt || '')
    .replace(/\r\n/g, '\n')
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

export function parseHtmlToTopic(htmlText, fallbackRootTitle = 'Mind Map') {
  const cleaned = String(htmlText || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const titleMatch = cleaned.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const docTitle = titleMatch ? unescapeXml(titleMatch[1].replace(/<[^>]+>/g, '')).trim() : '';
  const root = { id: newId(), title: docTitle || fallbackRootTitle, children: [] };

  const tokenRe = /<\/?(h[1-6]|ul|ol|li)\b[^>]*>/gi;
  const stack = [{ level: 0, node: root }];
  let listDepth = 0;
  let headingBase = 1;
  let captureTag = null;
  let captureStart = 0;
  let captureLevel = 1;
  let hasUsedH1Root = Boolean(docTitle);
  let m;

  function attach(level, rawInner) {
    const text = unescapeXml(rawInner.replace(/<(?:ul|ol)[\s\S]*$/i, '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (level === 1 && !hasUsedH1Root && root.children.length === 0) {
      root.title = text;
      hasUsedH1Root = true;
      return;
    }
    const node = { id: newId(), title: text, children: [] };
    while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop();
    stack[stack.length - 1].node.children.push(node);
    stack.push({ level, node });
  }

  while ((m = tokenRe.exec(cleaned)) !== null) {
    const full = m[0];
    const tag = m[1].toLowerCase();
    const isClose = full.startsWith('</');

    if (tag === 'ul' || tag === 'ol') {
      if (!isClose) {
        if (captureTag === 'li') {
          attach(captureLevel, cleaned.slice(captureStart, m.index));
          captureTag = null;
        }
        listDepth++;
      } else {
        listDepth = Math.max(0, listDepth - 1);
      }
    } else if (/^h[1-6]$/.test(tag)) {
      const hNum = parseInt(tag[1], 10);
      if (!isClose) {
        captureTag = tag;
        captureLevel = hNum;
        headingBase = hNum;
        captureStart = tokenRe.lastIndex;
      } else if (captureTag === tag) {
        attach(captureLevel, cleaned.slice(captureStart, m.index));
        captureTag = null;
      }
    } else if (tag === 'li') {
      if (!isClose) {
        captureTag = 'li';
        captureLevel = headingBase + 10 + listDepth;
        captureStart = tokenRe.lastIndex;
      } else if (captureTag === 'li') {
        attach(captureLevel, cleaned.slice(captureStart, m.index));
        captureTag = null;
      }
    }
  }
  return root;
}

function parseDelimitedRows(text, sep = ',') {
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === sep) { row.push(cur.trim()); cur = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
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

function rowsToTopicTree(rows, rootTitle = 'Table') {
  const root = { id: newId(), title: rootTitle, children: [] };
  if (!rows.length) return root;

  // Treat hierarchical columns left-to-right as path levels (with fill-down on blank parent cells)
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

function parseDocxBuffer(buf, fallbackTitle) {
  const entries = readZipEntries(buf);
  if (!entries.has('word/document.xml')) {
    throw new Error('Invalid .docx file: word/document.xml missing.');
  }
  const xml = entries.get('word/document.xml').toString('utf8');
  const pRe = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi;
  const lines = [];
  let pm;
  while ((pm = pRe.exec(xml)) !== null) {
    const pXml = pm[1];
    const styleMatch = pXml.match(/<w:pStyle\s+w:val="([^"]+)"/i);
    const ilvlMatch = pXml.match(/<w:ilvl\s+w:val="(\d+)"/i);
    const texts = [];
    const tRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/gi;
    let tm;
    while ((tm = tRe.exec(pXml)) !== null) {
      texts.push(unescapeXml(tm[1]));
    }
    const text = texts.join('').trim();
    if (!text) continue;

    const style = styleMatch ? styleMatch[1] : '';
    const hMatch = style.match(/^(?:Heading|标题)\s*([1-6])$/i) || (/^[1-6]$/.test(style) ? [null, style] : null);
    if (hMatch) {
      lines.push(`${'#'.repeat(parseInt(hMatch[1], 10))} ${text}`);
    } else if (ilvlMatch) {
      const lvl = parseInt(ilvlMatch[1], 10);
      lines.push(`${'  '.repeat(lvl)}- ${text}`);
    } else if (/^Title$/i.test(style)) {
      lines.push(`# ${text}`);
    } else {
      lines.push(`- ${text}`);
    }
  }
  return parseMarkdownToTopic(lines.join('\n'), fallbackTitle);
}

function colLettersToIndex(letters) {
  let n = 0;
  for (const ch of letters.toUpperCase()) {
    n = n * 26 + (ch.charCodeAt(0) - 64);
  }
  return Math.max(0, n - 1);
}

function parseXlsxBuffer(buf, fallbackTitle) {
  const entries = readZipEntries(buf);
  const sharedStrings = [];
  if (entries.has('xl/sharedStrings.xml')) {
    const ssXml = entries.get('xl/sharedStrings.xml').toString('utf8');
    const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/gi;
    let sm;
    while ((sm = siRe.exec(ssXml)) !== null) {
      const parts = [];
      const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gi;
      let tm;
      while ((tm = tRe.exec(sm[1])) !== null) parts.push(unescapeXml(tm[1]));
      sharedStrings.push(parts.join(''));
    }
  }

  // Resolve sheet names from xl/workbook.xml if available
  const sheetTitles = [];
  if (entries.has('xl/workbook.xml')) {
    const wbXml = entries.get('xl/workbook.xml').toString('utf8');
    const sRe = /<sheet\b[^>]*\bname="([^"]+)"/gi;
    let wm;
    while ((wm = sRe.exec(wbXml)) !== null) sheetTitles.push(unescapeXml(wm[1]));
  }

  const sheetFiles = [...entries.keys()]
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (sheetFiles.length === 0) {
    throw new Error('Invalid .xlsx file: no worksheet XML found.');
  }

  return sheetFiles.map((sf, idx) => {
    const xml = entries.get(sf).toString('utf8');
    const rows = [];
    const rRe = /<row\b[^>]*>([\s\S]*?)<\/row>/gi;
    let rm;
    while ((rm = rRe.exec(xml)) !== null) {
      const rowArr = [];
      const cRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
      let cm;
      while ((cm = cRe.exec(rm[1])) !== null) {
        const attrs = cm[1];
        const inner = cm[2];
        const refMatch = attrs.match(/\br="([A-Z]+)\d+"/i);
        const colIdx = refMatch ? colLettersToIndex(refMatch[1]) : rowArr.length;
        const typeMatch = attrs.match(/\bt="([^"]+)"/);
        const cType = typeMatch ? typeMatch[1] : '';
        let val = '';
        if (cType === 'inlineStr') {
          const tMatch = inner.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/i);
          val = tMatch ? unescapeXml(tMatch[1]) : '';
        } else {
          const vMatch = inner.match(/<v>([\s\S]*?)<\/v>/i);
          const rawV = vMatch ? unescapeXml(vMatch[1]) : '';
          val = cType === 's' ? (sharedStrings[parseInt(rawV, 10)] ?? rawV) : rawV;
        }
        rowArr[colIdx] = String(val).trim();
      }
      for (let i = 0; i < rowArr.length; i++) if (rowArr[i] === undefined) rowArr[i] = '';
      if (rowArr.some((x) => x.length > 0)) rows.push(rowArr);
    }
    const sName = sheetTitles[idx] || (idx === 0 ? fallbackTitle : `Sheet ${idx + 1}`);
    return {
      id: newId(),
      title: sName,
      rootTopic: rowsToTopicTree(rows, sName),
    };
  });
}

/**
 * Converts a supported file on disk into normalized Xmind `sheets`.
 */
export function convertFileToSheets(sourceFilepath) {
  if (!existsSync(sourceFilepath)) {
    throw new Error(`Source file not found: ${sourceFilepath}`);
  }
  const ext = extname(sourceFilepath).toLowerCase();
  const baseTitle = basename(sourceFilepath, ext) || 'Mind Map';

  if (ext === '.md' || ext === '.markdown') {
    const text = readFileSync(sourceFilepath, 'utf8');
    return [{ id: newId(), title: 'Sheet 1', rootTopic: parseMarkdownToTopic(text, baseTitle) }];
  }
  if (ext === '.txt' || ext === '.text') {
    const text = readFileSync(sourceFilepath, 'utf8');
    return [{ id: newId(), title: 'Sheet 1', rootTopic: parseTextOutlineToTopic(text, baseTitle) }];
  }
  if (ext === '.html' || ext === '.htm') {
    const text = readFileSync(sourceFilepath, 'utf8');
    return [{ id: newId(), title: 'Sheet 1', rootTopic: parseHtmlToTopic(text, baseTitle) }];
  }
  if (ext === '.csv' || ext === '.tsv') {
    const text = readFileSync(sourceFilepath, 'utf8');
    const rows = parseDelimitedRows(text, ext === '.tsv' ? '\t' : ',');
    return [{ id: newId(), title: baseTitle, rootTopic: rowsToTopicTree(rows, baseTitle) }];
  }
  if (ext === '.docx') {
    return [{ id: newId(), title: 'Sheet 1', rootTopic: parseDocxBuffer(readFileSync(sourceFilepath), baseTitle) }];
  }
  if (ext === '.xlsx') {
    return parseXlsxBuffer(readFileSync(sourceFilepath), baseTitle);
  }

  throw new Error(
    `Unsupported source format "${ext}". Supported formats: .md, .txt, .html, .docx, .xlsx, .csv, .tsv.`
  );
}

export function topicToMarkdown(node, depth = 0) {
  if (depth === 0) {
    let md = `# ${node.title}\n`;
    if (node.notes) md += `\n> ${node.notes.replace(/\n/g, '\n> ')}\n`;
    for (const ch of node.children || []) md += '\n' + topicToMarkdown(ch, 1);
    return md.trimEnd() + '\n';
  }
  if (depth === 1) {
    let md = `## ${node.title}`;
    if (node.labels?.length) md += ` \`${node.labels.join(', ')}\``;
    if (node.notes) md += `\n> ${node.notes.replace(/\n/g, '\n> ')}`;
    for (const ch of node.children || []) md += '\n' + topicToMarkdown(ch, 2);
    return md;
  }
  const pad = '  '.repeat(depth - 2);
  let md = `${pad}- ${node.title}`;
  if (node.labels?.length) md += ` [${node.labels.join(', ')}]`;
  if (node.notes) md += `\n${pad}  > ${node.notes.replace(/\n/g, `\n${pad}  > `)}`;
  for (const ch of node.children || []) md += '\n' + topicToMarkdown(ch, depth + 1);
  return md;
}

export function topicToMermaid(node) {
  const safe = (s) => String(s || 'Topic').replace(/[()[\]{}"`]/g, ' ').replace(/\s+/g, ' ').trim();
  const lines = ['mindmap', `  root((${safe(node.title)}))`];
  function walk(children, indent) {
    const pad = '  '.repeat(indent);
    for (const ch of children || []) {
      lines.push(`${pad}${safe(ch.title)}`);
      walk(ch.children, indent + 1);
    }
  }
  walk(node.children, 2);
  return lines.join('\n') + '\n';
}

export function exportSheets(sheets, format = 'markdown') {
  const fmt = String(format || 'markdown').toLowerCase();
  if (fmt === 'json') {
    return JSON.stringify(
      sheets.map((s) => ({ id: s.id, title: s.title, rootTopic: stripInternalTopicMeta(s.rootTopic) })),
      null,
      2
    );
  }
  if (fmt === 'mermaid' || fmt === 'mmd') {
    return sheets.map((s) => topicToMermaid(s.rootTopic)).join('\n---\n');
  }
  return sheets.map((s) => topicToMarkdown(s.rootTopic)).join('\n\n---\n\n');
}
