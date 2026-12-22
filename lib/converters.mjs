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
import { buildZipBuffer, escapeXml, newId, readZipEntries, stripInternalTopicMeta, unescapeXml } from './xmind_codec.mjs';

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
      sheets.map((s) => ({
        id: s.id,
        title: s.title,
        rootTopic: stripInternalTopicMeta(s.rootTopic),
        ...(Array.isArray(s.relationships) && s.relationships.length ? { relationships: s.relationships } : {}),
      })),
      null,
      2
    );
  }
  if (fmt === 'mermaid' || fmt === 'mmd') {
    return sheets.map((s) => topicToMermaid(s.rootTopic)).join('\n---\n');
  }
  return sheets.map((s) => topicToMarkdown(s.rootTopic)).join('\n\n---\n\n');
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
  let s = String(rawName || `Sheet ${idx + 1}`)
    .replace(/[\\/?*[\]:]/g, '_')
    .trim()
    .slice(0, 28);
  if (!s) s = `Sheet_${idx + 1}`;
  let cand = s;
  let n = 2;
  while (usedSet.has(cand.toLowerCase())) {
    cand = `${s.slice(0, 25)}_${n++}`;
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

const PRECOND_RE = /^(?:前置(?:条件)?|前提|pre-?conditions?)\s*[:：]\s*(.*)$/i;
const STEP_RE = /^(?:(?:操作)?步骤|测试步骤|steps?)\s*[:：]\s*(.*)$/i;
const EXPECT_RE = /^(?:预期(?:结果)?|期望(?:结果)?|expected(?:\s+results?)?)\s*[:：]\s*(.*)$/i;

function buildTestCaseRowsForSheet(rootTopic, isZh) {
  const headers = isZh
    ? ['用例编号', '所属模块', '子模块', '用例标题', '优先级', '前置条件', '操作步骤', '预期结果', '标签/状态']
    : ['Case ID', 'Module', 'Submodule', 'Test Case Title', 'Priority', 'Preconditions', 'Steps', 'Expected Result', 'Labels / Status'];
  const rows = [headers];
  let seq = 1;

  function parseNotesStructured(notesText) {
    let pre = '', steps = '', exp = '';
    if (!notesText) return { pre, steps, exp, rest: '' };
    const restLines = [];
    for (const rawLine of String(notesText).split('\n')) {
      const line = rawLine.trim();
      if (!line) continue;
      let m;
      if ((m = line.match(PRECOND_RE))) pre = pre ? `${pre}\n${m[1]}` : m[1];
      else if ((m = line.match(STEP_RE))) steps = steps ? `${steps}\n${m[1]}` : m[1];
      else if ((m = line.match(EXPECT_RE))) exp = exp ? `${exp}\n${m[1]}` : m[1];
      else restLines.push(line);
    }
    return { pre, steps, exp, rest: restLines.join('\n') };
  }

  function emitCase(chainNodes, { pre = '', steps = '', exp = '' } = {}) {
    // chainNodes[0] is rootTopic; chainNodes[1] = Module; chainNodes[2] = Submodule (if depth >= 4)
    const nonRoot = chainNodes.slice(1);
    if (nonRoot.length === 0) return;
    const moduleName = nonRoot[0]?.title || rootTopic.title;
    const subModule = nonRoot.length >= 3 ? nonRoot[1].title : '';
    const titleStartIdx = nonRoot.length >= 3 ? 2 : nonRoot.length >= 2 ? 1 : 0;
    const caseTitle = nonRoot
      .slice(titleStartIdx)
      .map((n) => String(n.title || '').replace(/^(?:\[P[0-3]\]|【P[0-3]】)\s*/i, '').trim())
      .join(' - ') || moduleName;

    const prio = extractPriorityFromChain(chainNodes) || 'P2';
    const status = extractStatusFromMarkers(chainNodes, isZh);
    const allLabels = [...new Set(chainNodes.flatMap((n) => n.labels || []).filter((l) => !/^P[0-3]$/i.test(l)))];
    const tagStatus = [status, ...allLabels].filter(Boolean).join(', ');

    const leaf = chainNodes[chainNodes.length - 1];
    const noteFields = parseNotesStructured(leaf.notes);
    const finalPre = [pre, noteFields.pre].filter(Boolean).join('\n');
    const finalSteps = [steps, noteFields.steps].filter(Boolean).join('\n') || caseTitle;
    const finalExp = [exp, noteFields.exp, noteFields.rest].filter(Boolean).join('\n');

    const caseId = `TC-${String(seq++).padStart(3, '0')}`;
    rows.push([caseId, moduleName, subModule, caseTitle, prio, finalPre, finalSteps, finalExp, tagStatus]);
  }

  function walk(node, chain) {
    const curChain = [...chain, node];
    const children = node.children || [];
    if (children.length === 0) {
      if (curChain.length > 1) emitCase(curChain);
      return;
    }

    // Check if direct children use semantic prefixes (`前置:`, `步骤:`, `预期:`)
    const hasSemanticChildren = children.some(
      (c) => PRECOND_RE.test(c.title) || STEP_RE.test(c.title) || EXPECT_RE.test(c.title)
    );
    if (hasSemanticChildren) {
      const preList = [];
      const stepList = [];
      const expList = [];
      for (const c of children) {
        let m;
        if ((m = String(c.title).match(PRECOND_RE))) {
          preList.push(m[1] || (c.children || []).map((x) => x.title).join('; '));
        } else if ((m = String(c.title).match(STEP_RE))) {
          const sub = (c.children || []).map((x, idx) => `${idx + 1}. ${x.title}`).join('\n');
          stepList.push([m[1], sub].filter(Boolean).join('\n'));
        } else if ((m = String(c.title).match(EXPECT_RE))) {
          const sub = (c.children || []).map((x) => x.title).join('; ');
          expList.push([m[1], sub].filter(Boolean).join('\n'));
        } else {
          stepList.push(c.title);
          if (c.children?.length) {
            expList.push(c.children.map((x) => x.title).join('; '));
          }
        }
      }
      emitCase(curChain, {
        pre: preList.filter(Boolean).join('\n'),
        steps: stepList.filter(Boolean).join('\n'),
        exp: expList.filter(Boolean).join('\n'),
      });
      return;
    }

    // If depth >= 3 and every child is a single leaf (common Xmind pattern: Case Node -> Expected Result leaf)
    if (curChain.length >= 4 && children.length === 1 && (!children[0].children || children[0].children.length === 0)) {
      emitCase(curChain, { steps: node.title, exp: children[0].title });
      return;
    }

    for (const ch of children) {
      walk(ch, curChain);
    }
  }

  walk(rootTopic, []);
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

  const rows = [headers];
  const walk = (node, titlesChain, nodesChain) => {
    const curTitles = [...titlesChain, node.title || ''];
    const curNodes = [...nodesChain, node];
    const ch = node.children || [];
    if (ch.length === 0) {
      const row = new Array(levelCols).fill('');
      for (let i = 0; i < curTitles.length && i < levelCols; i++) row[i] = curTitles[i];
      const prio = extractPriorityFromChain([node]);
      const rawMarkers = (node.markers || [])
        .map((m) => String(typeof m === 'string' ? m : m?.markerId || ''))
        .filter(Boolean);
      const markerText = [prio, ...rawMarkers.filter((m) => !m.startsWith('priority-'))].filter(Boolean).join(', ');
      row.push(
        markerText,
        (node.labels || []).join(', '),
        node.notes || '',
        node.href || ''
      );
      rows.push(row);
      return;
    }
    for (const child of ch) walk(child, curTitles, curNodes);
  };
  walk(rootTopic, [], []);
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

  const colsXml =
    '<cols>' +
    colWidths.map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`).join('') +
    '</cols>';

  const rowsXml = rows
    .map((r, rIdx) => {
      const rowNum = rIdx + 1;
      const isHeader = rIdx === 0;
      const cellsXml = r
        .map((val, cIdx) => {
          const str = String(val ?? '');
          const ref = `${indexToColLetters(cIdx)}${rowNum}`;
          const isPrioHigh = !isHeader && /^P[01]$/i.test(str.trim());
          const styleIdx = isHeader ? 1 : isPrioHigh ? 2 : 0;
          return `<c r="${ref}" s="${styleIdx}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(str)}</t></is></c>`;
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
 * @param {{ mode?: 'hierarchy' | 'testcase', lang?: 'auto' | 'en' | 'zh' }} options
 * @returns {Buffer}
 */
export function exportSheetsToXlsxBuffer(sheets, { mode = 'hierarchy', lang = 'auto' } = {}) {
  const isZh = lang === 'zh' || (lang === 'auto' && detectCjkInSheets(sheets));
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
    const rows =
      mode === 'testcase'
        ? buildTestCaseRowsForSheet(s.rootTopic, isZh)
        : buildHierarchyRowsForSheet(s.rootTopic, isZh);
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
