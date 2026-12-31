/**
 * @fileoverview Bilingual structural mind-map analyzer, 3-pass structural diff engine,
 * multi-criteria cross-file search / TODO rollup, subtree extractor, and surgical/batch mutation engine.
 *
 * v2.2.0 Upgrades:
 * - `diffSheets`: 3-pass tree alignment (exact ID -> normalized fullPath -> unique sheet title / Dice >= 0.78
 *   under paired parent), LIS-based sibling reorder detection, metadata & relationship diffing, bilingual
 *   Markdown report, and optional `buildDiffSheets` visual annotation for Xmind Viewer.
 * - `extractSubtreeTopic`: subtree zoom lookup with full `ancestor_path`.
 * - `searchSheetsNodes`: multi-criteria keyword/safe-regex search and actionable `todo_only` rollup.
 * - `applyTopicOperations`: multi-sheet CRUD (`add_sheet`, `rename_sheet`, `delete_sheet`, `duplicate_sheet`),
 *   `set_theme`, images (`attach_image`/`set_image`, `remove_image`/`clear_image`), layouts (`set_structure`),
 *   callouts (`add_callout`, `remove_callout`, `clear_callouts`), floating topics (`add_detached`/`add_floating`),
 *   `search_and_replace` (with `sanitizeHref` scheme protection), and `batch_update`.
 * - `analyzeSheetsStructure`: extended `stats` with `callouts_count`, `boundaries_count`, `summaries_count`,
 *   and `structures_used`.
 */

import { isDeepStrictEqual } from 'node:util';
import { checkedIndex, attachedTopics, rememberGroups, restoreGroups, removeDeadReferences } from './workbook.mjs';
import * as codec from './xmind_codec.mjs';
import {
  countTopicStats,
  formatCodeJumpHref,
  newId,
  normalizeRangeString,
  normalizeTopicInput,
  sanitizeHref,
} from './xmind_codec.mjs';

const CJK_RE = /[\u4e00-\u9fff]/;

// ---------------------------------------------------------------------------
// Safe Codec Bridges & Built-in Fallbacks (zero race condition across modules)
// ---------------------------------------------------------------------------

const STRUCTURE_ALIASES = {
  map: 'org.xmind.ui.map.unbalanced',
  'mind-map': 'org.xmind.ui.map.unbalanced',
  mindmap: 'org.xmind.ui.map.unbalanced',
  'map-unbalanced': 'org.xmind.ui.map.unbalanced',
  unbalanced: 'org.xmind.ui.map.unbalanced',
  'map-clockwise': 'org.xmind.ui.map.clockwise',
  clockwise: 'org.xmind.ui.map.clockwise',
  logic: 'org.xmind.ui.logic.right',
  'logic-right': 'org.xmind.ui.logic.right',
  'logic-left': 'org.xmind.ui.logic.left',
  org: 'org.xmind.ui.org-chart.down',
  'org-chart': 'org.xmind.ui.org-chart.down',
  'org-down': 'org.xmind.ui.org-chart.down',
  'org-chart-down': 'org.xmind.ui.org-chart.down',
  'org-up': 'org.xmind.ui.org-chart.up',
  'org-chart-up': 'org.xmind.ui.org-chart.up',
  tree: 'org.xmind.ui.tree.right',
  'tree-right': 'org.xmind.ui.tree.right',
  'tree-left': 'org.xmind.ui.tree.left',
  timeline: 'org.xmind.ui.timeline.horizontal',
  'timeline-horizontal': 'org.xmind.ui.timeline.horizontal',
  'timeline-vertical': 'org.xmind.ui.timeline.vertical',
  fishbone: 'org.xmind.ui.fishbone.leftHeaded',
  'fishbone-left': 'org.xmind.ui.fishbone.leftHeaded',
  'fishbone-right': 'org.xmind.ui.fishbone.rightHeaded',
  matrix: 'org.xmind.ui.spreadsheet',
  spreadsheet: 'org.xmind.ui.spreadsheet',
  'spreadsheet-column': 'org.xmind.ui.spreadsheet.column',
  brace: 'org.xmind.ui.brace.right',
  'brace-right': 'org.xmind.ui.brace.right',
  'brace-left': 'org.xmind.ui.brace.left',
};

function fallbackNormalizeStructureClass(raw) {
  if (raw === null || raw === undefined) return '';
  const s = String(raw).trim();
  if (!s) return '';
  if (s.startsWith('org.xmind.ui.')) return s;
  const key = s.toLowerCase().replace(/[_\s]+/g, '-');
  return STRUCTURE_ALIASES[key] || '';
}

function normalizeStructureClassSafe(raw) {
  if (typeof codec.normalizeStructureClass === 'function') {
    return codec.normalizeStructureClass(raw) || '';
  }
  return fallbackNormalizeStructureClass(raw);
}

function fallbackBuildXmindTheme(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'object') return structuredClone(raw);
  const name = String(raw).trim();
  if (!name) return null;
  return { id: newId(), name };
}

function buildThemeSafe(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof codec.buildXmindTheme === 'function') {
    return codec.buildXmindTheme(raw);
  }
  return fallbackBuildXmindTheme(raw);
}

function fallbackSanitizeResourceSrc(raw) {
  if (typeof raw !== 'string') return '';
  const s = raw.trim();
  if (!s.startsWith('xap:resources/')) return '';
  const rel = s.slice('xap:resources/'.length);
  if (!rel || rel.includes('..') || rel.includes('\\') || rel.startsWith('/')) return '';
  return s;
}

function sanitizeResourceSrcSafe(raw) {
  if (typeof codec.sanitizeResourceSrc === 'function') {
    return codec.sanitizeResourceSrc(raw);
  }
  return fallbackSanitizeResourceSrc(raw);
}

function normalizeCalloutEntry(c) {
  if (typeof c === 'string') {
    return { id: newId(), title: c.trim() || 'Callout' };
  }
  return {
    id: String(c?.id || newId()),
    title: String(c?.title || c?.text || '').trim() || 'Callout',
    ...(c?.notes && String(c.notes).trim() ? { notes: String(c.notes).trim() } : {}),
  };
}

function applyExtraTopicFields(node, raw) {
  if (!node || !raw || typeof raw !== 'object') return node;

  const rawImgPath = raw.image_path ?? raw._pendingImage?.path;
  if (rawImgPath && String(rawImgPath).trim() && !node._pendingImage) {
    const pending = { path: String(rawImgPath).trim() };
    const w = Number(raw.width ?? raw._pendingImage?.width);
    const h = Number(raw.height ?? raw._pendingImage?.height);
    const align = raw.align ?? raw._pendingImage?.align;
    if (Number.isFinite(w) && w > 0) pending.width = Math.round(w);
    if (Number.isFinite(h) && h > 0) pending.height = Math.round(h);
    if (align && String(align).trim()) pending.align = String(align).trim();
    node._pendingImage = pending;
  }

  const rawStruct = raw.structure_class ?? raw.structure ?? raw.structureClass;
  if (rawStruct && String(rawStruct).trim() && !node.structureClass) {
    const norm = normalizeStructureClassSafe(rawStruct);
    if (norm) node.structureClass = norm;
  }

  if (Array.isArray(raw.callouts) && raw.callouts.length > 0 && (!Array.isArray(node.callouts) || node.callouts.length === 0)) {
    node.callouts = raw.callouts.map(normalizeCalloutEntry);
  }

  if (raw._detached || raw.detached) {
    node._detached = true;
  }

  const rawChildren = Array.isArray(raw.children)
    ? raw.children
    : Array.isArray(raw.topics)
      ? raw.topics
      : Array.isArray(raw.subtopics)
        ? raw.subtopics
        : null;
  if (rawChildren && Array.isArray(node.children) && rawChildren.length === node.children.length) {
    for (let i = 0; i < rawChildren.length; i++) {
      applyExtraTopicFields(node.children[i], rawChildren[i]);
    }
  }

  return node;
}

function normalizeTopicWithExtras(raw) {
  const normalized = normalizeTopicInput(raw);
  return applyExtraTopicFields(normalized, raw);
}

// ---------------------------------------------------------------------------
// Language Detection & Structural Analysis
// ---------------------------------------------------------------------------

export function detectLanguage(sheets, preferred = 'auto') {
  if (preferred === 'zh' || preferred === 'zh-CN') return 'zh';
  if (preferred === 'en') return 'en';
  const sample = (sheets || [])
    .slice(0, 4)
    .map((s) => `${s?.title || ''} ${s?.rootTopic?.title || ''} ${(s?.rootTopic?.children || []).map((c) => c?.title || '').join(' ')}`)
    .join(' ');
  return CJK_RE.test(sample) ? 'zh' : 'en';
}

export function analyzeSheetsStructure(sheets, langPref = 'auto') {
  const safeSheets = Array.isArray(sheets) ? sheets : [];
  const lang = detectLanguage(safeSheets, langPref);
  const depthDistribution = {};
  const denseTopics = [];
  const longTitles = [];
  const structuresSet = new Set();
  let totalNodes = 0;
  let totalLeaves = 0;
  let maxDepth = 0;
  let notesCount = 0;
  let labelsCount = 0;
  let markersCount = 0;
  let imagesCount = 0;
  let codeLinksCount = 0;
  let relationshipsCount = 0;
  let calloutsCount = 0;
  let boundariesCount = 0;
  let summariesCount = 0;

  function walk(node, depth, pathStr) {
    totalNodes++;
    depthDistribution[depth] = (depthDistribution[depth] || 0) + 1;
    if (depth > maxDepth) maxDepth = depth;
    if (node.notes) notesCount++;
    if (node.labels?.length) labelsCount += node.labels.length;
    if (node.markers?.length) markersCount += node.markers.length;
    if (node.image?.src) imagesCount++;
    if (typeof node.href === 'string' && node.href.toLowerCase().startsWith('vscode://file/')) codeLinksCount++;
    if (Array.isArray(node.callouts) && node.callouts.length) calloutsCount += node.callouts.length;
    if (Array.isArray(node.boundaries) && node.boundaries.length) boundariesCount += node.boundaries.length;
    if (Array.isArray(node.summaries) && node.summaries.length) summariesCount += node.summaries.length;
    if (typeof node.structureClass === 'string' && node.structureClass.trim()) {
      structuresSet.add(node.structureClass.trim());
    }
    if (Array.from(node.title || '').length > 60) {
      longTitles.push({ id: node.id, title: Array.from(node.title).slice(0, 64).join('') + '…', path: pathStr });
    }
    const ch = node.children || [];
    if (ch.length === 0) {
      totalLeaves++;
      return;
    }
    const attachedCh = ch.filter((c) => !c?._detached);
    if (attachedCh.length > 9) {
      denseTopics.push({ id: node.id, title: node.title, children_count: attachedCh.length, path: pathStr });
    }
    for (const c of ch) {
      walk(c, depth + 1, `${pathStr} > ${c.title}`);
    }
  }

  const branchSizes = [];
  const perSheetBranches = [];
  for (const s of safeSheets) {
    if (!s?.rootTopic) continue;
    if (Array.isArray(s.relationships)) relationshipsCount += s.relationships.length;
    walk(s.rootTopic, 0, s.rootTopic.title);
    const sheetBranches = [];
    for (const topBranch of (s.rootTopic.children || []).filter((c) => !c?._detached)) {
      const item = {
        title: topBranch.title,
        nodes: countTopicStats(topBranch, 0).total,
      };
      branchSizes.push(item);
      sheetBranches.push(item);
    }
    perSheetBranches.push({ title: s.title, branches: sheetBranches });
  }

  const suggestions = [];
  const isZh = lang === 'zh';

  const singleBranchSheet = perSheetBranches.find((sb) => sb.branches.length === 1);
  const denseBranchSheet = perSheetBranches.find((sb) => sb.branches.length > 9);
  if (denseBranchSheet) {
    const n = denseBranchSheet.branches.length;
    suggestions.push(
      isZh
        ? `一级分支数量较多（${n} 个），建议按主题聚类收敛至 5–8 个核心模块。`
        : `There are ${n} top-level branches; consider grouping them into 5–8 core pillars for readability.`
    );
  } else if (singleBranchSheet && safeSheets.length === 1) {
    suggestions.push(
      isZh
        ? '中心主题下目前只有 1 个一级分支，建议拆分为 3–7 个并列核心维度以增强全局视野。'
        : 'The central topic currently has only 1 main branch; consider splitting into 3–7 parallel top-level branches.'
    );
  }

  for (const sb of perSheetBranches) {
    if (sb.branches.length >= 2) {
      const counts = sb.branches.map((b) => b.nodes);
      const maxB = Math.max(...counts);
      const minB = Math.max(1, Math.min(...counts));
      if (maxB >= 6 && maxB / minB >= 4) {
        suggestions.push(
          isZh
            ? `分支体量不均衡（最大分支 ${maxB} 节点，最小 ${minB} 节点），可补充薄弱分支或将大分支拆为独立画布（Sheet）。`
            : `Branch sizes are imbalanced (largest has ${maxB} nodes vs. smallest ${minB}); consider expanding thin branches or splitting heavy ones into a new sheet.`
        );
        break;
      }
    }
  }

  if (denseTopics.length > 0) {
    suggestions.push(
      isZh
        ? `发现 ${denseTopics.length} 个直接子节点超过 9 个的密集节点（如「${denseTopics[0].title}」），建议增加中间归纳层级。`
        : `Found ${denseTopics.length} dense topic(s) with >9 direct children (e.g. "${denseTopics[0].title}"); consider introducing intermediate grouping topics.`
    );
  }

  if (maxDepth > 6) {
    suggestions.push(
      isZh
        ? `导图最大层级达到 ${maxDepth} 层，过深的链条适合提炼上移或将细节移入节点「备注（Notes）」。`
        : `Maximum hierarchy depth is ${maxDepth}; consider flattening deep chains or moving prose details into topic Notes.`
    );
  }

  if (longTitles.length > 0) {
    suggestions.push(
      isZh
        ? `有 ${longTitles.length} 个节点标题超过 60 字，建议提炼为短语关键词并将长段落放入备注。`
        : `${longTitles.length} topic(s) exceed 60 characters; consider shortening titles to concise phrases and placing long text in Notes.`
    );
  }

  if (suggestions.length === 0) {
    suggestions.push(
      isZh
        ? '导图层级与分支密度均衡，结构清晰良好。'
        : 'Mind map hierarchy depth and branch density are well-balanced.'
    );
  }

  return {
    language: lang,
    stats: {
      sheets_count: safeSheets.length,
      total_nodes: totalNodes,
      leaf_nodes: totalLeaves,
      max_depth: maxDepth,
      notes_count: notesCount,
      labels_count: labelsCount,
      markers_count: markersCount,
      images_count: imagesCount,
      code_links_count: codeLinksCount,
      relationships_count: relationshipsCount,
      callouts_count: calloutsCount,
      boundaries_count: boundariesCount,
      summaries_count: summariesCount,
      structures_used: Array.from(structuresSet),
    },
    depth_distribution: depthDistribution,
    main_branches: branchSizes,
    dense_topics: denseTopics.slice(0, 10),
    long_titles: longTitles.slice(0, 10),
    suggestions,
  };
}

// ---------------------------------------------------------------------------
// Tree Target Location & Subtree Extraction
// ---------------------------------------------------------------------------

function normTitle(s) {
  return String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
}

function normExactText(s) {
  return String(s ?? '').normalize('NFC').replace(/\r\n?|\n/g, '\n').trim();
}

// A plain string can be a literal title or a path. When both interpretations
// exist we require an ID or an explicit array of complete title components.
function locateTargetInTree(root, { targetId, targetPath }) {
  const id = String(targetId ?? '').trim();
  const segments = Array.isArray(targetPath) ? targetPath.map(t => normExactText(t)) : null;
  const query = typeof targetPath === 'string' ? normExactText(targetPath) : '';
  if (!id && !segments && query === '/') return { node: root, parent: null, index: -1 };
  if (!id && (segments ? !segments.length || segments.some(t => !t) : !query)) {
    throw new Error('Specify a target ID or an exact topic path. Use "/" for the root.');
  }
  const matches = [], suggestions = [];
  const delimiters = ['>', '/', '→'].filter(sep => query.includes(sep));
  const canonical = (value, sep) => value.split(sep).map(s => s.trim()).join(sep);
  function exact(cmpPath) {
    if (segments) return cmpPath.length >= segments.length && segments.every((s, i) => s === cmpPath[cmpPath.length - segments.length + i]);
    if (cmpPath.at(-1) === query) return true;
    return delimiters.some(sep => {
      const target = canonical(query, sep);
      let suffix = '';
      for (let i = cmpPath.length - 1; i >= 0; i--) {
        suffix = canonical(cmpPath[i], sep) + (suffix ? sep + suffix : '');
        if (suffix === target) return true;
        if (suffix.length >= target.length) return false;
      }
      return false;
    });
  }
  function visit(node, parent, index, ancestors, cmpAncestors) {
    const path = [...ancestors, String(node.title ?? '').trim()];
    const cmpPath = [...cmpAncestors, normExactText(node.title)];
    if (id ? node.id === id : exact(cmpPath)) {
      matches.push({ node, parent, index, path });
    } else if (!id && query && suggestions.length < 12 && normTitle(node.title).includes(normTitle(query))) {
      suggestions.push({ node, path });
    }
    (node.children || []).forEach((child, i) => visit(child, node, i, path, cmpPath));
  }
  visit(root, null, -1, [], []);
  if (matches.length === 1) return matches[0];
  if (matches.length || suggestions.length) {
    const candidates = (matches.length ? matches : suggestions).slice(0, 20)
      .map(m => ({ id: m.node.id, path: m.path }));
    const reason = matches.length ? 'Ambiguous target' : 'No exact match';
    throw Object.assign(new Error(`${reason}. Specify an ID. Candidates: ${JSON.stringify(candidates)}`), {
      candidates,
      ambiguous: matches.length > 1,
    });
  }
  return null;
}

export function extractSubtreeTopic(rootTopic, { subtreeId = '', subtreePath = '' } = {}) {
  if (!rootTopic || typeof rootTopic !== 'object') {
    throw new Error('extractSubtreeTopic requires a valid rootTopic object.');
  }
  const cleanId = typeof subtreeId === 'string' ? subtreeId.trim() : String(subtreeId || '').trim();
  const hasPath = Array.isArray(subtreePath)
    ? subtreePath.some((s) => String(s || '').trim().length > 0)
    : typeof subtreePath === 'string' && subtreePath.trim().length > 0;

  if (!cleanId && !hasPath) {
    throw new Error('extractSubtreeTopic requires a non-empty subtreeId or subtreePath.');
  }

  const loc = locateTargetInTree(rootTopic, {
    targetId: cleanId || undefined,
    targetPath: hasPath ? subtreePath : undefined,
  });
  if (!loc || !loc.node) {
    throw new Error(
      `Subtree topic not found (subtreeId=${cleanId}, subtreePath=${JSON.stringify(subtreePath || '')}).`
    );
  }

  function findAncestorPath(cur, targetNode, trail = []) {
    const nextTrail = [...trail, String(cur.title || '')];
    if (cur === targetNode) return nextTrail;
    for (const ch of cur.children || []) {
      const hit = findAncestorPath(ch, targetNode, nextTrail);
      if (hit) return hit;
    }
    return null;
  }

  const ancestor_path = findAncestorPath(rootTopic, loc.node) || [String(loc.node.title || '')];
  return {
    node: loc.node,
    parent_id: loc.parent?.id || null,
    ancestor_path,
  };
}

// ---------------------------------------------------------------------------
// Structural Mind Map Diff Engine (3-Pass Tree Alignment)
// ---------------------------------------------------------------------------

function diceBigramSimilarity(aRaw, bRaw) {
  const a = normTitle(aRaw);
  const b = normTitle(bRaw);
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;

  const counts = new Map();
  const aLen = a.length - 1;
  const bLen = b.length - 1;
  for (let i = 0; i < aLen; i++) {
    const bg = a.slice(i, i + 2);
    counts.set(bg, (counts.get(bg) || 0) + 1);
  }
  let intersection = 0;
  for (let j = 0; j < bLen; j++) {
    const bg = b.slice(j, j + 2);
    const c = counts.get(bg) || 0;
    if (c > 0) {
      intersection++;
      counts.set(bg, c - 1);
    }
  }
  return (2 * intersection) / (aLen + bLen);
}

function flattenTopicTree(rootTopic) {
  const flat = [];
  if (!rootTopic) return flat;

  function walk(node, parentFlatIdx, parentId, parentPath, parentNormPath, siblingIndex, depth) {
    const title = String(node.title ?? '');
    const nt = normTitle(title);
    const fullPath = parentPath ? `${parentPath} > ${title}` : title;
    const normFullPath = parentNormPath ? `${parentNormPath}\u0000${nt}` : nt;
    const flatIdx = flat.length;
    flat.push({
      flatIdx,
      node,
      id: String(node.id || ''),
      title,
      normTitle: nt,
      parentId: parentId ?? null,
      parentFlatIdx,
      parentPath,
      fullPath,
      normFullPath,
      siblingIndex,
      depth,
    });
    const children = node.children || [];
    for (let i = 0; i < children.length; i++) {
      walk(children[i], flatIdx, node.id || null, fullPath, normFullPath, i, depth + 1);
    }
  }

  walk(rootTopic, null, null, '', '', 0, 0);
  return flat;
}

function extractMarkerList(node) {
  return (node?.markers || [])
    .map((m) => String(typeof m === 'string' ? m : m?.markerId || '').trim())
    .filter(Boolean);
}

function extractLabelList(node) {
  return (node?.labels || []).map((l) => String(l).trim()).filter(Boolean);
}

function compareNodeMetadata(baseNode, targetNode) {
  const fields_changed = [];
  const details = {};

  // 1. notes
  const bNotes = String(baseNode.notes || '').replace(/\r\n?|\n/g, '\n').normalize('NFC').trim();
  const tNotes = String(targetNode.notes || '').replace(/\r\n?|\n/g, '\n').normalize('NFC').trim();
  if (bNotes !== tNotes) {
    fields_changed.push('notes');
    details.notes = { from: bNotes || null, to: tNotes || null };
  }

  // 2. markers
  const bMarkers = extractMarkerList(baseNode);
  const tMarkers = extractMarkerList(targetNode);
  const bMarkersSorted = [...bMarkers].sort().join('\u0000');
  const tMarkersSorted = [...tMarkers].sort().join('\u0000');
  if (bMarkersSorted !== tMarkersSorted) {
    fields_changed.push('markers');
    details.markers = { from: bMarkers, to: tMarkers };
  }

  // 3. labels
  const bLabels = extractLabelList(baseNode);
  const tLabels = extractLabelList(targetNode);
  const bLabelsSorted = [...bLabels].sort().join('\u0000');
  const tLabelsSorted = [...tLabels].sort().join('\u0000');
  if (bLabelsSorted !== tLabelsSorted) {
    fields_changed.push('labels');
    details.labels = { from: bLabels, to: tLabels };
  }

  // 4. href
  const bHref = String(baseNode.href || '').trim();
  const tHref = String(targetNode.href || '').trim();
  if (bHref !== tHref) {
    fields_changed.push('href');
    details.href = { from: bHref || null, to: tHref || null };
  }

  // 5. image
  const normImg = (n) =>
    n?.image?.src
      ? {
          src: String(n.image.src),
          width: n.image.width ?? null,
          height: n.image.height ?? null,
          align: n.image.align ?? null,
        }
      : null;
  const bImg = normImg(baseNode);
  const tImg = normImg(targetNode);
  if (JSON.stringify(bImg) !== JSON.stringify(tImg)) {
    fields_changed.push('image');
    details.image = { from: bImg, to: tImg };
  }

  // 6. structureClass
  const bStruct = String(baseNode.structureClass || '').trim();
  const tStruct = String(targetNode.structureClass || '').trim();
  if (bStruct !== tStruct) {
    fields_changed.push('structureClass');
    details.structureClass = { from: bStruct || null, to: tStruct || null };
  }

  // 7. callouts (ignore transient IDs)
  const normCallouts = (n) =>
    (n?.callouts || []).map((c) => ({
      title: String(c?.title || '').trim(),
      notes: String(c?.notes || '').trim(),
    }));
  const bCallouts = normCallouts(baseNode);
  const tCallouts = normCallouts(targetNode);
  if (JSON.stringify(bCallouts) !== JSON.stringify(tCallouts)) {
    fields_changed.push('callouts');
    details.callouts = { from: bCallouts, to: tCallouts };
  }

  // 8. boundaries (ignore transient IDs)
  const normBoundaries = (n) =>
    (n?.boundaries || []).map((b) => ({
      range: String(b?.range || '').trim(),
      title: String(b?.title || '').trim(),
    }));
  const bBoundaries = normBoundaries(baseNode);
  const tBoundaries = normBoundaries(targetNode);
  if (JSON.stringify(bBoundaries) !== JSON.stringify(tBoundaries)) {
    fields_changed.push('boundaries');
    details.boundaries = { from: bBoundaries, to: tBoundaries };
  }

  // 9. summaries (ignore transient IDs)
  const normSummaries = (n) =>
    (n?.summaries || []).map((s) => ({
      range: String(s?.range || '').trim(),
      title: String(s?.title || '').trim(),
    }));
  const bSummaries = normSummaries(baseNode);
  const tSummaries = normSummaries(targetNode);
  if (JSON.stringify(bSummaries) !== JSON.stringify(tSummaries)) {
    fields_changed.push('summaries');
    details.summaries = { from: bSummaries, to: tSummaries };
  }

  for (const [key, value] of [
    ['collapsed', n => Boolean(n.collapsed || n.branch === 'folded')],
    ['detached', n => Boolean(n._detached)],
    ['style', n => n.style ?? n._extra?.style ?? null],
    ['position', n => n.position ?? n._extra?.position ?? null],
    ['image_content', n => n._imageDigest ?? null],
  ]) {
    const from = value(baseNode), to = value(targetNode);
    if (!isDeepStrictEqual(from, to)) {
      fields_changed.push(key);
      details[key] = { from, to };
    }
  }
  return { fields_changed, details };
}

/**
 * Returns the set of indices (0..arr.length-1) that are NOT in the Longest Increasing Subsequence
 * of `ranks` (strictly increasing). Used to identify only the siblings whose relative order changed.
 */
function findReorderedIndices(ranks) {
  const n = ranks.length;
  if (n <= 1) return new Set();

  // Check fast path: already strictly increasing
  let sorted = true;
  for (let i = 1; i < n; i++) {
    if (ranks[i] <= ranks[i - 1]) {
      sorted = false;
      break;
    }
  }
  if (sorted) return new Set();

  const tails = []; // indices in `ranks`
  const prev = new Array(n).fill(-1);

  for (let i = 0; i < n; i++) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ranks[tails[mid]] < ranks[i]) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[i] = tails[lo - 1];
    tails[lo] = i;
  }

  const inLis = new Set();
  let cur = tails[tails.length - 1];
  while (cur !== -1 && cur !== undefined) {
    inLis.add(cur);
    cur = prev[cur];
  }

  const movedIndices = new Set();
  for (let i = 0; i < n; i++) {
    if (!inLis.has(i)) movedIndices.add(i);
  }
  return movedIndices;
}

function diffRelationshipsOnSheet(sheetTitle, baseSheet, targetSheet, baseIdToTargetId, baseTitleById, targetTitleById) {
  const bRels = Array.isArray(baseSheet?.relationships) ? baseSheet.relationships : [];
  const tRels = Array.isArray(targetSheet?.relationships) ? targetSheet.relationships : [];

  const matchedBase = new Set();
  const matchedTarget = new Set();
  const added = [];
  const removed = [];
  const modified = [];

  const pairedTargetIds = new Set(baseIdToTargetId.values());
  const endpointsMatch = (bEpId, tEpId) => {
    if (baseIdToTargetId.has(bEpId)) {
      return baseIdToTargetId.get(bEpId) === tEpId;
    }
    return !pairedTargetIds.has(tEpId) && bEpId === tEpId;
  };

  // Pass 1: exact relationship id
  for (let ti = 0; ti < tRels.length; ti++) {
    const tr = tRels[ti];
    if (!tr?.id) continue;
    const bi = bRels.findIndex((br, idx) => !matchedBase.has(idx) && br?.id === tr.id);
    if (bi !== -1) {
      matchedBase.add(bi);
      matchedTarget.add(ti);
      const br = bRels[bi];
      const sameEnds = endpointsMatch(br.end1Id, tr.end1Id) && endpointsMatch(br.end2Id, tr.end2Id);
      const bTitle = String(br.title || '').trim();
      const tTitle = String(tr.title || '').trim();
      if (!sameEnds || bTitle !== tTitle || !isDeepStrictEqual(br._extra, tr._extra)) {
        modified.push({
          sheet_title: sheetTitle,
          id: tr.id,
          end1Id: tr.end1Id,
          end2Id: tr.end2Id,
          old_title: bTitle,
          new_title: tTitle,
          properties_changed: !isDeepStrictEqual(br._extra, tr._extra),
          endpoints_changed: !sameEnds,
        });
      }
    }
  }

  // Pass 2: aligned endpoints match
  for (let ti = 0; ti < tRels.length; ti++) {
    if (matchedTarget.has(ti)) continue;
    const tr = tRels[ti];
    const bi = bRels.findIndex(
      (br, idx) =>
        !matchedBase.has(idx) &&
        endpointsMatch(br.end1Id, tr.end1Id) &&
        endpointsMatch(br.end2Id, tr.end2Id)
    );
    if (bi !== -1) {
      matchedBase.add(bi);
      matchedTarget.add(ti);
      const br = bRels[bi];
      const bTitle = String(br.title || '').trim();
      const tTitle = String(tr.title || '').trim();
      if (bTitle !== tTitle || !isDeepStrictEqual(br._extra, tr._extra)) {
        modified.push({
          sheet_title: sheetTitle,
          id: tr.id || br.id || '',
          end1Id: tr.end1Id,
          end2Id: tr.end2Id,
          old_title: bTitle,
          new_title: tTitle,
          properties_changed: !isDeepStrictEqual(br._extra, tr._extra),
          endpoints_changed: false,
        });
      }
    }
  }

  for (let ti = 0; ti < tRels.length; ti++) {
    if (matchedTarget.has(ti)) continue;
    const tr = tRels[ti];
    added.push({
      sheet_title: sheetTitle,
      id: tr.id || '',
      end1Id: tr.end1Id,
      end2Id: tr.end2Id,
      from_title: targetTitleById.get(tr.end1Id) || tr.end1Id,
      to_title: targetTitleById.get(tr.end2Id) || tr.end2Id,
      title: String(tr.title || '').trim(),
    });
  }

  for (let bi = 0; bi < bRels.length; bi++) {
    if (matchedBase.has(bi)) continue;
    const br = bRels[bi];
    removed.push({
      sheet_title: sheetTitle,
      id: br.id || '',
      end1Id: br.end1Id,
      end2Id: br.end2Id,
      from_title: baseTitleById.get(br.end1Id) || br.end1Id,
      to_title: baseTitleById.get(br.end2Id) || br.end2Id,
      title: String(br.title || '').trim(),
    });
  }

  return { added, removed, modified };
}

function pairWorkbookSheets(baseSheets, targetSheets) {
  const bList = Array.isArray(baseSheets) ? baseSheets : [];
  const tList = Array.isArray(targetSheets) ? targetSheets : [];
  const pairedBase = new Set();
  const pairedTarget = new Set();
  const pairs = []; // { bIdx, tIdx, status: 'paired' | 'added' | 'removed' }

  // 1. Exact sheet.id
  for (let ti = 0; ti < tList.length; ti++) {
    const tid = tList[ti]?.id;
    if (!tid) continue;
    const bi = bList.findIndex((bs, idx) => !pairedBase.has(idx) && bs?.id === tid);
    if (bi !== -1) {
      pairedBase.add(bi);
      pairedTarget.add(ti);
      pairs.push({ bIdx: bi, tIdx: ti, status: 'paired', order: ti });
    }
  }

  // 2. Normalized sheet.title
  for (let ti = 0; ti < tList.length; ti++) {
    if (pairedTarget.has(ti)) continue;
    const nt = normTitle(tList[ti]?.title);
    if (!nt) continue;
    const bi = bList.findIndex((bs, idx) => !pairedBase.has(idx) && normTitle(bs?.title) === nt);
    if (bi !== -1) {
      pairedBase.add(bi);
      pairedTarget.add(ti);
      pairs.push({ bIdx: bi, tIdx: ti, status: 'paired', order: ti });
    }
  }

  // 3. Positional fallback (same sheet slot index when both remain unmatched)
  const maxCommon = Math.min(bList.length, tList.length);
  for (let idx = 0; idx < maxCommon; idx++) {
    if (!pairedBase.has(idx) && !pairedTarget.has(idx)) {
      pairedBase.add(idx);
      pairedTarget.add(idx);
      pairs.push({ bIdx: idx, tIdx: idx, status: 'paired', order: idx });
    }
  }

  // Remaining target sheets -> added sheets
  for (let ti = 0; ti < tList.length; ti++) {
    if (!pairedTarget.has(ti)) {
      pairs.push({ bIdx: null, tIdx: ti, status: 'added', order: ti });
    }
  }

  // Remaining base sheets -> removed sheets
  for (let bi = 0; bi < bList.length; bi++) {
    if (!pairedBase.has(bi)) {
      pairs.push({ bIdx: bi, tIdx: null, status: 'removed', order: tList.length + bi });
    }
  }

  pairs.sort((a, b) => a.order - b.order);
  return pairs;
}

function diffPairedSheet(baseSheet, targetSheet) {
  const sheetTitle = String(targetSheet?.title || baseSheet?.title || 'Sheet 1');
  const baseFlat = flattenTopicTree(baseSheet?.rootTopic);
  const targetFlat = flattenTopicTree(targetSheet?.rootTopic);

  const baseToTarget = new Map(); // bFlatIdx -> tFlatIdx
  const targetToBase = new Map(); // tFlatIdx -> bFlatIdx

  const linkPair = (bi, ti) => {
    baseToTarget.set(bi, ti);
    targetToBase.set(ti, bi);
  };

  // Pass 1: Exact topic ID match
  const baseById = new Map();
  for (const b of baseFlat) {
    if (b.id && !baseById.has(b.id)) baseById.set(b.id, b.flatIdx);
  }
  for (const t of targetFlat) {
    if (t.id && baseById.has(t.id)) {
      const bi = baseById.get(t.id);
      if (!baseToTarget.has(bi) && !targetToBase.has(t.flatIdx)) {
        linkPair(bi, t.flatIdx);
      }
    }
  }

  // Pass 2: Exact normalized fullPath match among remaining unmatched nodes
  const unmatchedBaseByPath = new Map();
  for (const b of baseFlat) {
    if (baseToTarget.has(b.flatIdx) || !b.normFullPath) continue;
    const list = unmatchedBaseByPath.get(b.normFullPath) || [];
    list.push(b.flatIdx);
    unmatchedBaseByPath.set(b.normFullPath, list);
  }
  for (const t of targetFlat) {
    if (targetToBase.has(t.flatIdx) || !t.normFullPath) continue;
    const list = unmatchedBaseByPath.get(t.normFullPath);
    if (list && list.length > 0) {
      const bi = list.shift();
      linkPair(bi, t.flatIdx);
    }
  }

  // Precompute whole-sheet normalized title frequencies for Pass 3A uniqueness
  const baseTitleFreq = new Map();
  const targetTitleFreq = new Map();
  for (const b of baseFlat) {
    if (b.normTitle) baseTitleFreq.set(b.normTitle, (baseTitleFreq.get(b.normTitle) || 0) + 1);
  }
  for (const t of targetFlat) {
    if (t.normTitle) targetTitleFreq.set(t.normTitle, (targetTitleFreq.get(t.normTitle) || 0) + 1);
  }

  // Pass 3: Iterative alignment
  //   3A: Unique normalized title across the sheet (handles cross-branch moves with fresh UUIDs)
  //   Root fallback: if both sheet roots remain unmatched after 3A, pair roots so top-level branches align
  //   3B: Dice character-bigram similarity >= 0.78 under an already-paired parent
  let progress = true;
  let rootFallbackChecked = false;
  while (progress) {
    progress = false;

    // 3A: Unique normalized title on sheet among remaining unmatched nodes
    const uniqueBaseByTitle = new Map();
    for (const b of baseFlat) {
      if (baseToTarget.has(b.flatIdx) || !b.normTitle) continue;
      if (baseTitleFreq.get(b.normTitle) === 1 && targetTitleFreq.get(b.normTitle) === 1) {
        uniqueBaseByTitle.set(b.normTitle, b.flatIdx);
      }
    }
    for (const t of targetFlat) {
      if (targetToBase.has(t.flatIdx) || !t.normTitle) continue;
      if (uniqueBaseByTitle.has(t.normTitle)) {
        const bi = uniqueBaseByTitle.get(t.normTitle);
        if (!baseToTarget.has(bi)) {
          linkPair(bi, t.flatIdx);
          progress = true;
        }
      }
    }

    // Root fallback if neither root matched anywhere else
    if (!rootFallbackChecked) {
      rootFallbackChecked = true;
      if (baseFlat.length > 0 && targetFlat.length > 0 && !baseToTarget.has(0) && !targetToBase.has(0)) {
        linkPair(0, 0);
        progress = true;
      }
    }

    // 3B: Dice >= 0.78 under an already-paired parent
    const unmatchedTargetByPairedParent = new Map(); // targetParentFlatIdx -> [tFlatIdx]
    for (const t of targetFlat) {
      if (targetToBase.has(t.flatIdx)) continue;
      if (t.parentFlatIdx !== null && targetToBase.has(t.parentFlatIdx)) {
        const list = unmatchedTargetByPairedParent.get(t.parentFlatIdx) || [];
        list.push(t.flatIdx);
        unmatchedTargetByPairedParent.set(t.parentFlatIdx, list);
      }
    }

    const candidates = [];
    for (const b of baseFlat) {
      if (baseToTarget.has(b.flatIdx)) continue;
      if (b.parentFlatIdx === null || !baseToTarget.has(b.parentFlatIdx)) continue;
      const pairedTargetParentIdx = baseToTarget.get(b.parentFlatIdx);
      const tCandidates = unmatchedTargetByPairedParent.get(pairedTargetParentIdx);
      if (!tCandidates || tCandidates.length === 0) continue;

      for (const ti of tCandidates) {
        const t = targetFlat[ti];
        const score = diceBigramSimilarity(b.normTitle, t.normTitle);
        if (score >= 0.78) {
          candidates.push({
            bi: b.flatIdx,
            ti,
            score,
            dist: Math.abs(b.siblingIndex - t.siblingIndex),
          });
        }
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score || a.dist - b.dist || a.bi - b.bi);
      for (const cand of candidates) {
        if (!baseToTarget.has(cand.bi) && !targetToBase.has(cand.ti)) {
          linkPair(cand.bi, cand.ti);
          progress = true;
        }
      }
    }
  }

  // Classify differences
  const added = [];
  const removed = [];
  const moved = [];
  const renamed = [];
  const metadata_changed = [];

  const addedTargetIndices = new Set();
  const renamedTargetIndices = new Set();
  const metaChangedTargetIndices = new Set();
  const movedByTargetIndex = new Map();
  const renameByTargetIndex = new Map();
  const metaByTargetIndex = new Map();

  for (const t of targetFlat) {
    if (!targetToBase.has(t.flatIdx)) {
      added.push({
        sheet_title: sheetTitle,
        id: t.id,
        title: t.title,
        path: t.fullPath,
      });
      addedTargetIndices.add(t.flatIdx);
    }
  }

  for (const b of baseFlat) {
    if (!baseToTarget.has(b.flatIdx)) {
      removed.push({
        sheet_title: sheetTitle,
        id: b.id,
        title: b.title,
        old_path: b.fullPath,
      });
    }
  }

  // Detect relative sibling reorders under each paired parent using LIS
  const reorderedTargetIndices = new Set();
  const sameParentGroups = new Map(); // pairedTargetParentIdx -> [{ bItem, tItem }]
  for (const [bi, ti] of baseToTarget.entries()) {
    const b = baseFlat[bi];
    const t = targetFlat[ti];
    if (b.parentFlatIdx !== null && t.parentFlatIdx !== null && baseToTarget.get(b.parentFlatIdx) === t.parentFlatIdx) {
      const list = sameParentGroups.get(t.parentFlatIdx) || [];
      list.push({ b, t });
      sameParentGroups.set(t.parentFlatIdx, list);
    }
  }

  for (const group of sameParentGroups.values()) {
    if (group.length <= 1) continue;
    const byBaseOrder = [...group].sort((x, y) => x.b.siblingIndex - y.b.siblingIndex);
    const baseRankMap = new Map();
    byBaseOrder.forEach((entry, rank) => baseRankMap.set(entry.t.flatIdx, rank));

    const byTargetOrder = [...group].sort((x, y) => x.t.siblingIndex - y.t.siblingIndex);
    const ranks = byTargetOrder.map((entry) => baseRankMap.get(entry.t.flatIdx));
    const movedPosSet = findReorderedIndices(ranks);
    for (const pos of movedPosSet) {
      reorderedTargetIndices.add(byTargetOrder[pos].t.flatIdx);
    }
  }

  // Evaluate paired nodes in target pre-order
  for (const t of targetFlat) {
    if (!targetToBase.has(t.flatIdx)) continue;
    const b = baseFlat[targetToBase.get(t.flatIdx)];

    // Parent change vs sibling reorder
    const parentChanged =
      (b.parentFlatIdx === null) !== (t.parentFlatIdx === null) ||
      (b.parentFlatIdx !== null && baseToTarget.get(b.parentFlatIdx) !== t.parentFlatIdx);
    const siblingReordered = !parentChanged && reorderedTargetIndices.has(t.flatIdx);

    if (parentChanged || siblingReordered) {
      const mvEntry = {
        sheet_title: sheetTitle,
        id: t.id,
        title: t.title,
        from_path: b.fullPath,
        to_path: t.fullPath,
        reordered_only: siblingReordered,
      };
      moved.push(mvEntry);
      movedByTargetIndex.set(t.flatIdx, mvEntry);
    }

    if (b.title.replace(/\r\n?|\n/g, '\n').normalize('NFC') !== t.title.replace(/\r\n?|\n/g, '\n').normalize('NFC')) {
      const renEntry = {
        sheet_title: sheetTitle,
        id: t.id,
        old_title: b.title,
        new_title: t.title,
        path: t.fullPath,
      };
      renamed.push(renEntry);
      renamedTargetIndices.add(t.flatIdx);
      renameByTargetIndex.set(t.flatIdx, renEntry);
    }

    const metaCmp = compareNodeMetadata(b.node, t.node);
    if (metaCmp.fields_changed.length > 0) {
      const metaEntry = {
        sheet_title: sheetTitle,
        id: t.id,
        title: t.title,
        path: t.fullPath,
        fields_changed: metaCmp.fields_changed,
        details: metaCmp.details,
      };
      metadata_changed.push(metaEntry);
      metaChangedTargetIndices.add(t.flatIdx);
      metaByTargetIndex.set(t.flatIdx, metaEntry);
    }
  }

  // Relationship diff
  const baseIdToTargetId = new Map();
  const baseTitleById = new Map();
  const targetTitleById = new Map();
  for (const b of baseFlat) {
    if (b.id) baseTitleById.set(b.id, b.title);
  }
  for (const t of targetFlat) {
    if (t.id) targetTitleById.set(t.id, t.title);
  }
  for (const [bi, ti] of baseToTarget.entries()) {
    const bId = baseFlat[bi].id;
    const tId = targetFlat[ti].id;
    if (bId && tId) baseIdToTargetId.set(bId, tId);
  }

  const relationships_diff = diffRelationshipsOnSheet(
    sheetTitle,
    baseSheet,
    targetSheet,
    baseIdToTargetId,
    baseTitleById,
    targetTitleById
  );

  return {
    sheetDiff: {
      sheet_id: targetSheet?.id || baseSheet?.id || '',
      sheet_title: sheetTitle,
      status: 'paired',
      ...(baseSheet?.title && targetSheet?.title && baseSheet.title !== targetSheet.title
        ? { old_sheet_title: baseSheet.title, new_sheet_title: targetSheet.title }
        : {}),
      added,
      removed,
      moved,
      renamed,
      metadata_changed,
      relationships_diff,
    },
    annotationPlan: {
      addedTargetIndices,
      renamedTargetIndices,
      metaChangedTargetIndices,
      movedByTargetIndex,
      renameByTargetIndex,
      metaByTargetIndex,
      removed,
    },
  };
}

function addMarkerOnce(node, markerId) {
  const existing = extractMarkerList(node);
  if (!existing.includes(markerId)) {
    existing.push(markerId);
  }
  node.markers = existing;
}

function appendNoteLine(node, line) {
  const cur = String(node.notes || '').trim();
  node.notes = cur ? `${cur}\n${line}` : line;
}

function annotateClonedDiffSheet(clonedSheet, annotationPlan, isZh) {
  if (!clonedSheet?.rootTopic || !annotationPlan) return clonedSheet;
  const clonedFlat = flattenTopicTree(clonedSheet.rootTopic);
  for (const change of annotationPlan.sheetChanges || []) {
    appendNoteLine(clonedSheet.rootTopic, `${change.field} · ${change.from ?? '—'} → ${change.to ?? '—'}`);
  }

  const addPrefix = isZh ? '[+新增] ' : '[+ADDED] ';
  const modPrefix = isZh ? '[~修改] ' : '[~CHANGED] ';
  const movPrefix = isZh ? '[⇄迁移] ' : '[⇄MOVED] ';

  for (const item of clonedFlat) {
    const idx = item.flatIdx;
    const node = item.node;
    let prefixed = false;

    if (annotationPlan.addedTargetIndices.has(idx)) {
      node.title = `${addPrefix}${node.title}`;
      addMarkerOnce(node, 'star-orange');
      prefixed = true;
    }

    const isRenamed = annotationPlan.renamedTargetIndices.has(idx);
    const isMeta = annotationPlan.metaChangedTargetIndices.has(idx);
    if (isRenamed || isMeta) {
      if (!prefixed) {
        node.title = `${modPrefix}${node.title}`;
        prefixed = true;
      }
      addMarkerOnce(node, 'task-half');
      if (isRenamed) {
        const ren = annotationPlan.renameByTargetIndex.get(idx);
        appendNoteLine(
          node,
          isZh ? `[变更] 原标题: ${ren.old_title}` : `Previous title: ${ren.old_title}`
        );
      }
      if (isMeta) {
        const meta = annotationPlan.metaByTargetIndex.get(idx);
        appendNoteLine(
          node,
          isZh
            ? `[变更] 属性修改: ${meta.fields_changed.join(', ')}`
            : `Metadata changed: ${meta.fields_changed.join(', ')}`
        );
      }
    }

    if (annotationPlan.movedByTargetIndex.has(idx)) {
      const mv = annotationPlan.movedByTargetIndex.get(idx);
      if (!prefixed) {
        node.title = `${movPrefix}${node.title}`;
        prefixed = true;
      }
      appendNoteLine(
        node,
        mv.reordered_only
          ? isZh
            ? `同级顺序调整 (Moved from: ${mv.from_path})`
            : `Reordered (Moved from: ${mv.from_path})`
          : `Moved from: ${mv.from_path}`
      );
    }
  }

  if (annotationPlan.removed.length > 0) {
    clonedSheet.rootTopic.children = Array.isArray(clonedSheet.rootTopic.children)
      ? clonedSheet.rootTopic.children
      : [];
    clonedSheet.rootTopic.children.push({
      id: newId(),
      title: isZh
        ? `🗑️ 已删除节点 (${annotationPlan.removed.length})`
        : `🗑️ Removed Topics (${annotationPlan.removed.length})`,
      markers: ['flag-red'],
      children: annotationPlan.removed.map((rem) => ({
        id: newId(),
        title: rem.title,
        markers: ['flag-red'],
        notes: isZh ? `原路径 (Old path): ${rem.old_path}` : `Old path: ${rem.old_path}`,
        children: [],
      })),
    });
  }

  return clonedSheet;
}

function buildDiffMarkdownReport(lang, summaryCounts, perSheetDiffs) {
  const isZh = lang === 'zh';
  const lines = [];
  lines.push(isZh ? '# 思维导图结构差异报告' : '# Mind Map Structural Diff Report');
  lines.push('');

  lines.push(isZh
    ? '比较画布顺序、标题、主题、节点层级与属性、折叠、样式、位置、关联线和节点图片内容。未比较缓存、无关附件、富文本排版、标注与概要的嵌套扩展或其他未识别字段。'
    : 'Compares sheet order, titles, themes, topic structure and attributes, folding, style, position, relationships and topic image contents. Excludes caches, unrelated attachments, rich text formatting, nested callout and summary extensions, and other unknown fields.');
  lines.push('');
  if (summaryCounts.total_changes === 0) {
    lines.push(isZh ? '> 已比较的字段未发现差异。' : '> No differences in the compared fields.');
    return lines.join('\n');
  }

  if (isZh) {
    lines.push('## 变更总览');
    lines.push(`- **总变更数**: ${summaryCounts.total_changes}`);
    if (summaryCounts.sheets_added || summaryCounts.sheets_removed) {
      lines.push(`- **画布变更**: 新增 ${summaryCounts.sheets_added} / 删除 ${summaryCounts.sheets_removed}`);
    }
    lines.push(`- **新增节点**: ${summaryCounts.added}`);
    lines.push(`- **删除节点**: ${summaryCounts.removed}`);
    lines.push(`- **迁移/重排节点**: ${summaryCounts.moved}`);
    lines.push(`- **重命名节点**: ${summaryCounts.renamed}`);
    lines.push(`- **属性变更节点**: ${summaryCounts.metadata_changed}`);
    lines.push(`- **关联线变更**: ${summaryCounts.relationships_changed}`);
  } else {
    lines.push('## Summary');
    lines.push(`- **Total Changes**: ${summaryCounts.total_changes}`);
    if (summaryCounts.sheets_added || summaryCounts.sheets_removed) {
      lines.push(`- **Sheets**: +${summaryCounts.sheets_added} added / -${summaryCounts.sheets_removed} removed`);
    }
    lines.push(`- **Added Topics**: ${summaryCounts.added}`);
    lines.push(`- **Removed Topics**: ${summaryCounts.removed}`);
    lines.push(`- **Moved / Reordered Topics**: ${summaryCounts.moved}`);
    lines.push(`- **Renamed Topics**: ${summaryCounts.renamed}`);
    lines.push(`- **Metadata Changed**: ${summaryCounts.metadata_changed}`);
    lines.push(`- **Relationships Changed**: ${summaryCounts.relationships_changed}`);
  }

  const MAX_ITEMS = 15;
  for (const sd of perSheetDiffs) {
    const sheetChanges =
      (sd.sheet_changes?.length || 0) +
      sd.added.length +
      sd.removed.length +
      sd.moved.length +
      sd.renamed.length +
      sd.metadata_changed.length +
      sd.relationships_diff.added.length +
      sd.relationships_diff.removed.length +
      sd.relationships_diff.modified.length;
    if (sheetChanges === 0 && sd.status === 'paired') continue;

    lines.push('');
    const statusTag =
      sd.status === 'added'
        ? isZh
          ? '（新增画布）'
          : ' (Added Sheet)'
        : sd.status === 'removed'
          ? isZh
            ? '（已删除画布）'
            : ' (Removed Sheet)'
          : '';
    lines.push(`## ${isZh ? '画布' : 'Sheet'}: ${sd.sheet_title}${statusTag}`);

    for (const change of sd.sheet_changes || []) {
      lines.push(`- ${change.field} · ${change.from ?? '—'} → ${change.to ?? '—'}`);
    }
    if (sd.added.length > 0) {
      lines.push(`### ${isZh ? `新增节点 (${sd.added.length})` : `Added (${sd.added.length})`}`);
      for (const item of sd.added.slice(0, MAX_ITEMS)) {
        lines.push(`- \`+\` **${item.title}** — \`${item.path}\``);
      }
      if (sd.added.length > MAX_ITEMS) lines.push(`- _...+${sd.added.length - MAX_ITEMS} more_`);
    }

    if (sd.removed.length > 0) {
      lines.push(`### ${isZh ? `已删除节点 (${sd.removed.length})` : `Removed (${sd.removed.length})`}`);
      for (const item of sd.removed.slice(0, MAX_ITEMS)) {
        lines.push(`- \`-\` **${item.title}** — \`${item.old_path}\``);
      }
      if (sd.removed.length > MAX_ITEMS) lines.push(`- _...+${sd.removed.length - MAX_ITEMS} more_`);
    }

    if (sd.moved.length > 0) {
      lines.push(`### ${isZh ? `迁移与顺序调整 (${sd.moved.length})` : `Moved & Reordered (${sd.moved.length})`}`);
      for (const item of sd.moved.slice(0, MAX_ITEMS)) {
        const tag = item.reordered_only ? (isZh ? '[同级重排]' : '[reordered]') : isZh ? '[跨分支迁移]' : '[moved]';
        lines.push(`- \`⇄\` ${tag} **${item.title}**: \`${item.from_path}\` → \`${item.to_path}\``);
      }
      if (sd.moved.length > MAX_ITEMS) lines.push(`- _...+${sd.moved.length - MAX_ITEMS} more_`);
    }

    if (sd.renamed.length > 0) {
      lines.push(`### ${isZh ? `重命名节点 (${sd.renamed.length})` : `Renamed (${sd.renamed.length})`}`);
      for (const item of sd.renamed.slice(0, MAX_ITEMS)) {
        lines.push(`- \`~\` **${item.old_title}** → **${item.new_title}** (\`${item.path}\`)`);
      }
      if (sd.renamed.length > MAX_ITEMS) lines.push(`- _...+${sd.renamed.length - MAX_ITEMS} more_`);
    }

    if (sd.metadata_changed.length > 0) {
      lines.push(`### ${isZh ? `属性变更 (${sd.metadata_changed.length})` : `Metadata Changed (${sd.metadata_changed.length})`}`);
      for (const item of sd.metadata_changed.slice(0, MAX_ITEMS)) {
        lines.push(`- \`~\` **${item.title}** [${item.fields_changed.join(', ')}] — \`${item.path}\``);
      }
      if (sd.metadata_changed.length > MAX_ITEMS) lines.push(`- _...+${sd.metadata_changed.length - MAX_ITEMS} more_`);
    }

    const relCount =
      sd.relationships_diff.added.length +
      sd.relationships_diff.removed.length +
      sd.relationships_diff.modified.length;
    if (relCount > 0) {
      lines.push(`### ${isZh ? `关联线变更 (${relCount})` : `Relationships (${relCount})`}`);
      for (const r of sd.relationships_diff.added.slice(0, MAX_ITEMS)) {
        lines.push(`- \`+\` ${r.from_title} → ${r.to_title}${r.title ? ` (${r.title})` : ''}`);
      }
      for (const r of sd.relationships_diff.removed.slice(0, MAX_ITEMS)) {
        lines.push(`- \`-\` ${r.from_title} → ${r.to_title}${r.title ? ` (${r.title})` : ''}`);
      }
      for (const r of sd.relationships_diff.modified.slice(0, MAX_ITEMS)) {
        lines.push(`- \`~\` ${r.old_title || '(untitled)'} → ${r.new_title || '(untitled)'}`);
      }
    }
  }

  return lines.join('\n');
}

export function diffSheets(baseSheets, targetSheets, { lang = 'auto', buildDiffSheets = false } = {}) {
  const bList = Array.isArray(baseSheets) ? baseSheets : [];
  const tList = Array.isArray(targetSheets) ? targetSheets : [];
  const detectedLang = detectLanguage([...bList, ...tList], lang);
  const isZh = detectedLang === 'zh';

  const sheetPairs = pairWorkbookSheets(bList, tList);

  let sheetsAdded = 0;
  let sheetsRemoved = 0;
  let sheetChanges = 0;
  let totalAdded = 0;
  let totalRemoved = 0;
  let totalMoved = 0;
  let totalRenamed = 0;
  let totalMetaChanged = 0;
  let totalRelsChanged = 0;

  const perSheetDiffs = [];
  const annotationByTargetSheetIdx = new Map();
  const removedWholeSheets = [];

  for (const pair of sheetPairs) {
    if (pair.status === 'paired') {
      const { sheetDiff, annotationPlan } = diffPairedSheet(bList[pair.bIdx], tList[pair.tIdx]);
      const before = bList[pair.bIdx], after = tList[pair.tIdx];
      sheetDiff.sheet_changes = [];
      const describe = t => (t && typeof t === 'object') ? (t.name || t.id || 'Custom') : (t ?? null);
      for (const [field, from, to] of [
        ['sheet_title', before.title, after.title],
        ['sheet_order', pair.bIdx, pair.tIdx],
        ['theme', before.theme ?? null, after.theme ?? null],
      ]) {
        if (!isDeepStrictEqual(from, to)) {
          sheetDiff.sheet_changes.push({ field, from: describe(from), to: describe(to) });
        }
      }
      sheetChanges += sheetDiff.sheet_changes.length;
      annotationPlan.sheetChanges = sheetDiff.sheet_changes;
      perSheetDiffs.push(sheetDiff);
      annotationByTargetSheetIdx.set(pair.tIdx, annotationPlan);

      totalAdded += sheetDiff.added.length;
      totalRemoved += sheetDiff.removed.length;
      totalMoved += sheetDiff.moved.length;
      totalRenamed += sheetDiff.renamed.length;
      totalMetaChanged += sheetDiff.metadata_changed.length;
      totalRelsChanged +=
        sheetDiff.relationships_diff.added.length +
        sheetDiff.relationships_diff.removed.length +
        sheetDiff.relationships_diff.modified.length;
    } else if (pair.status === 'added') {
      sheetsAdded++;
      const ts = tList[pair.tIdx];
      const sheetTitle = String(ts?.title || `Sheet ${pair.tIdx + 1}`);
      const tFlat = flattenTopicTree(ts?.rootTopic);
      const addedNodes = tFlat.map((t) => ({
        sheet_title: sheetTitle,
        id: t.id,
        title: t.title,
        path: t.fullPath,
      }));
      const titleById = new Map(tFlat.filter((t) => t.id).map((t) => [t.id, t.title]));
      const addedRels = (ts?.relationships || []).map((r) => ({
        sheet_title: sheetTitle,
        id: r.id || '',
        end1Id: r.end1Id,
        end2Id: r.end2Id,
        from_title: titleById.get(r.end1Id) || r.end1Id,
        to_title: titleById.get(r.end2Id) || r.end2Id,
        title: String(r.title || '').trim(),
      }));

      const sheetDiff = {
        sheet_id: ts?.id || '',
        sheet_title: sheetTitle,
        status: 'added',
        added: addedNodes,
        removed: [],
        moved: [],
        renamed: [],
        metadata_changed: [],
        relationships_diff: { added: addedRels, removed: [], modified: [] },
      };
      perSheetDiffs.push(sheetDiff);
      annotationByTargetSheetIdx.set(pair.tIdx, {
        addedTargetIndices: new Set(tFlat.map((t) => t.flatIdx)),
        renamedTargetIndices: new Set(),
        metaChangedTargetIndices: new Set(),
        movedByTargetIndex: new Map(),
        renameByTargetIndex: new Map(),
        metaByTargetIndex: new Map(),
        removed: [],
      });

      totalAdded += addedNodes.length;
      totalRelsChanged += addedRels.length;
    } else if (pair.status === 'removed') {
      sheetsRemoved++;
      const bs = bList[pair.bIdx];
      const sheetTitle = String(bs?.title || `Sheet ${pair.bIdx + 1}`);
      const bFlat = flattenTopicTree(bs?.rootTopic);
      const removedNodes = bFlat.map((b) => ({
        sheet_title: sheetTitle,
        id: b.id,
        title: b.title,
        old_path: b.fullPath,
      }));
      const titleById = new Map(bFlat.filter((b) => b.id).map((b) => [b.id, b.title]));
      const removedRels = (bs?.relationships || []).map((r) => ({
        sheet_title: sheetTitle,
        id: r.id || '',
        end1Id: r.end1Id,
        end2Id: r.end2Id,
        from_title: titleById.get(r.end1Id) || r.end1Id,
        to_title: titleById.get(r.end2Id) || r.end2Id,
        title: String(r.title || '').trim(),
      }));

      const sheetDiff = {
        sheet_id: bs?.id || '',
        sheet_title: sheetTitle,
        status: 'removed',
        added: [],
        removed: removedNodes,
        moved: [],
        renamed: [],
        metadata_changed: [],
        relationships_diff: { added: [], removed: removedRels, modified: [] },
      };
      perSheetDiffs.push(sheetDiff);
      removedWholeSheets.push(sheetDiff);

      totalRemoved += removedNodes.length;
      totalRelsChanged += removedRels.length;
    }
  }

  const totalChanges =
    sheetsAdded +
    sheetsRemoved +
    sheetChanges +
    totalAdded +
    totalRemoved +
    totalMoved +
    totalRenamed +
    totalMetaChanged +
    totalRelsChanged;

  const summary_counts = {
    sheets_added: sheetsAdded,
    sheets_removed: sheetsRemoved,
    sheet_fields_changed: sheetChanges,
    added: totalAdded,
    removed: totalRemoved,
    moved: totalMoved,
    renamed: totalRenamed,
    metadata_changed: totalMetaChanged,
    relationships_changed: totalRelsChanged,
    total_changes: totalChanges,
  };

  const markdown_report = buildDiffMarkdownReport(detectedLang, summary_counts, perSheetDiffs);

  let diff_sheets;
  if (buildDiffSheets) {
    diff_sheets = tList.map((ts, tIdx) => {
      const cloned = structuredClone(ts);
      return annotateClonedDiffSheet(cloned, annotationByTargetSheetIdx.get(tIdx), isZh);
    });
    if (removedWholeSheets.length > 0 && diff_sheets.length > 0 && diff_sheets[0]?.rootTopic) {
      diff_sheets[0].rootTopic.children = Array.isArray(diff_sheets[0].rootTopic.children)
        ? diff_sheets[0].rootTopic.children
        : [];
      for (const rs of removedWholeSheets) {
        diff_sheets[0].rootTopic.children.push({
          id: newId(),
          title: isZh
            ? `🗑️ 已删除画布: ${rs.sheet_title} (${rs.removed.length})`
            : `🗑️ Removed Sheet: ${rs.sheet_title} (${rs.removed.length})`,
          markers: ['flag-red'],
          children: rs.removed.map((rem) => ({
            id: newId(),
            title: rem.title,
            markers: ['flag-red'],
            notes: isZh ? `原路径 (Old path): ${rem.old_path}` : `Old path: ${rem.old_path}`,
            children: [],
          })),
        });
      }
    }
  }

  return {
    language: detectedLang,
    identical: totalChanges === 0,
    comparison_scope: {
      sheets: ['title', 'order', 'theme'],
      topics: ['tree', 'title', 'notes', 'markers', 'labels', 'href', 'image', 'image_content',
        'structureClass', 'callouts', 'boundaries', 'summaries', 'collapsed', 'detached', 'style', 'position', 'relationships'],
      excludes: ['cache', 'unrelated_attachments', 'rich_text_formatting', 'nested_auxiliary_extensions', 'unknown_fields'],
    },
    summary_counts,
    sheets: perSheetDiffs,
    markdown_report,
    ...(buildDiffSheets ? { diff_sheets } : {}),
  };
}

// ---------------------------------------------------------------------------
// Multi-Criteria Cross-File Search & Actionable TODO Rollup
// ---------------------------------------------------------------------------

// Reject nested-quantifier and overlapping-alternation ReDoS constructs (e.g. `(a+)+`, `((a)+)+`, `(a|aa)+`)
function hasUnsafeRegexQuantifier(pattern) {
  const stack = [];
  let inCharClass = false;
  const isFollowedByRepeat = (idx) => {
    let k = idx;
    while (k < pattern.length && /\s/.test(pattern[k])) k++;
    if (k >= pattern.length) return false;
    const ch = pattern[k];
    if (ch === '+' || ch === '*') return true;
    if (ch === '{') {
      const m = /^\{(\d+)(?:,(\d*))?\}/.exec(pattern.slice(k));
      if (m) {
        const max = m[2] === undefined ? Number(m[1]) : m[2] === '' ? Infinity : Number(m[2]);
        return max > 1;
      }
    }
    return false;
  };
  const branchHeadKey = (branch) => {
    const b = branch.replace(/^(?:\^|\\b)+/, '');
    if (!b) return '*EMPTY*';
    if (b[0] === '.' || b.startsWith('\\w') || b.startsWith('\\W') || b.startsWith('\\s') || b.startsWith('\\S') || b.startsWith('\\d')) {
      return '*WILD*';
    }
    if (b[0] === '[') {
      const end = b.indexOf(']');
      return end > 0 ? b.slice(0, end + 1) : '*CLASS*';
    }
    if (b[0] === '\\' && b.length > 1) return b.slice(0, 2);
    if (b.length > 1 && (b[1] === '?' || b[1] === '*')) return '*OPT*';
    return b[0];
  };

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (inCharClass) {
      if (ch === ']') inCharClass = false;
      continue;
    }
    if (ch === '[') {
      inCharClass = true;
      continue;
    }
    if (ch === '(') {
      let startBody = i + 1;
      if (pattern[startBody] === '?') {
        if (pattern[startBody + 1] === ':' || pattern[startBody + 1] === '=' || pattern[startBody + 1] === '!') startBody += 2;
        else if (pattern.slice(startBody + 1, startBody + 3) === '<=' || pattern.slice(startBody + 1, startBody + 3) === '<!') startBody += 3;
      }
      stack.push({ hasQuantifier: false, branches: [], branchStart: startBody });
      continue;
    }
    if (ch === '|' && stack.length > 0) {
      const top = stack[stack.length - 1];
      top.branches.push(pattern.slice(top.branchStart, i));
      top.branchStart = i + 1;
      continue;
    }
    if ((ch === '+' || ch === '*') && stack.length > 0) {
      stack[stack.length - 1].hasQuantifier = true;
      continue;
    }
    if (ch === '{' && stack.length > 0 && /^\{\d+(?:,\d*)?\}/.test(pattern.slice(i))) {
      const m = /^\{(\d+)(?:,(\d*))?\}/.exec(pattern.slice(i));
      const max = m[2] === undefined ? Number(m[1]) : m[2] === '' ? Infinity : Number(m[2]);
      if (max > 1) stack[stack.length - 1].hasQuantifier = true;
      continue;
    }
    if (ch === ')' && stack.length > 0) {
      const finished = stack.pop();
      finished.branches.push(pattern.slice(finished.branchStart, i));
      const repeated = isFollowedByRepeat(i + 1);
      if (repeated) {
        if (finished.hasQuantifier) return true;
        if (finished.branches.length > 1) {
          const heads = finished.branches.map(branchHeadKey);
          if (
            heads.includes('*EMPTY*') ||
            heads.includes('*WILD*') ||
            heads.includes('*OPT*') ||
            new Set(heads).size < heads.length
          ) {
            return true;
          }
        }
      }
      if (stack.length > 0 && (finished.hasQuantifier || repeated)) {
        stack[stack.length - 1].hasQuantifier = true;
      }
    }
  }
  return false;
}

function compileSafeSearchRegex(pattern, flags = '') {
  const raw = String(pattern).normalize('NFC');
  if (raw.length > 200) {
    throw new Error('Regular expression / query length exceeds maximum limit of 200 characters.');
  }
  if (hasUnsafeRegexQuantifier(raw)) {
    throw new Error('Unsafe regular expression with nested or ambiguous quantifiers rejected to prevent ReDoS.');
  }
  const uFlags = flags.includes('u') ? flags : flags + 'u';
  try {
    return new RegExp(raw, uFlags);
  } catch (uErr) {
    if (!/[\uD800-\uDFFF]/.test(raw)) {
      try {
        return new RegExp(raw, flags);
      } catch {}
    }
    throw new Error(`Invalid regular expression "${raw}": ${uErr.message}`);
  }
}

function parseListFilter(val) {
  if (val === undefined || val === null) return [];
  if (Array.isArray(val)) return val.map((x) => String(x).trim()).filter(Boolean);
  return String(val)
    .split(/[,，]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function matchesMarkerPattern(nodeMarkers, filterMarkers) {
  if (filterMarkers.length === 0) return true;
  const lowerNode = nodeMarkers.map((m) => m.toLowerCase());
  return filterMarkers.some((fm) => {
    const f = fm.toLowerCase();
    if (f.endsWith('*')) {
      const prefix = f.slice(0, -1);
      return lowerNode.some((nm) => nm.startsWith(prefix));
    }
    return lowerNode.includes(f);
  });
}

function isActionableTodoNode(node, nodeMarkers) {
  const lowerMarkers = nodeMarkers.map((m) => m.toLowerCase());
  const isDone = lowerMarkers.includes('task-done');
  if (isDone) return false;

  const hasUnfinishedTaskMarker = lowerMarkers.some((m) => m.startsWith('task-') && m !== 'task-done');
  if (hasUnfinishedTaskMarker) return true;

  const hasPriorityWithoutDone = lowerMarkers.some((m) => m.startsWith('priority-'));
  if (hasPriorityWithoutDone) return true;

  const trimmedTitle = String(node.title || '').trim();
  if (/^(?:\[\s*\]|todo(?:\s*[:：]|\s+|$)|待办)/i.test(trimmedTitle)) {
    return true;
  }
  return false;
}

export const SEARCH_FIELDS = [
  'query', 'use_regex', 'case_sensitive', 'search_in', 'markers', 'labels', 'todo_only',
  'has_code_link', 'has_image', 'min_depth', 'max_depth', 'title_contains', 'leaf_only',
];

export function validateSearchFilter(filter) {
  for (const [key, value] of Object.entries(filter)) {
    if (value === undefined || value === null) continue;
    if (![...SEARCH_FIELDS, 'sheet_index', 'limit', 'offset'].includes(key)) throw new Error(`Unknown search filter: ${key}`);
    if (['has_code_link','has_image','todo_only','use_regex','case_sensitive','leaf_only'].includes(key) &&
        typeof value !== 'boolean') throw new Error(`${key} must be a boolean.`);
    if (['min_depth','max_depth','sheet_index','limit','offset'].includes(key)) {
      const n = checkedIndex(value, Number.MAX_SAFE_INTEGER, key);
      if (key === 'limit' && n === 0) throw new Error('limit must be positive.');
    }
    if (['markers','labels','search_in'].includes(key) &&
        (typeof value !== 'string' && (!Array.isArray(value) || value.some(v => typeof v !== 'string')) ||
         !parseListFilter(value).length)) throw new Error(`Invalid or empty list: ${key}`);
    if (['query', 'title_contains'].includes(key) && typeof value !== 'string') throw new Error(`${key} must be text.`);
  }
  if (filter.min_depth != null && filter.max_depth != null && Number(filter.min_depth) > Number(filter.max_depth)) {
    throw new Error('min_depth exceeds max_depth.');
  }
  for (const field of parseListFilter(filter.search_in)) {
    if (!['title','notes','labels','href','callouts'].includes(field.toLowerCase())) throw new Error(`Unknown search field: ${field}`);
  }
  if (filter.use_regex && !filter.query) throw new Error('Regex requires a non-empty query.');
}

export function searchSheetsNodes(sheets, filter = {}, fileMeta = {}, onMatch = null) {
  const safeSheets = Array.isArray(sheets) ? sheets : [];
  const f = filter && typeof filter === 'object' ? filter : {};
  const meta = fileMeta && typeof fileMeta === 'object' ? fileMeta : {};
  validateSearchFilter(f);
  const offset = Number(f.offset || 0);
  const titleContains = String(f.title_contains || '').normalize('NFC');

  const hasQuery = f.query !== undefined && f.query !== null && String(f.query) !== '';
  const rawQuery = hasQuery ? String(f.query).normalize('NFC') : '';
  if (rawQuery.length > 200) {
    throw new Error('Search query exceeds maximum length of 200 characters.');
  }
  const caseSensitive = Boolean(f.case_sensitive);
  const queryRegex =
    hasQuery && f.use_regex === true
      ? compileSafeSearchRegex(rawQuery, caseSensitive ? '' : 'i')
      : null;
  const needle = hasQuery && !queryRegex ? (caseSensitive ? rawQuery : rawQuery.toLowerCase()) : '';

  const searchInRaw = f.search_in
    ? parseListFilter(f.search_in).map((s) => s.toLowerCase())
    : ['title', 'notes', 'labels', 'href', 'callouts'];
  const searchInSet = new Set(searchInRaw);

  const filterMarkers = parseListFilter(f.markers);
  const filterLabels = parseListFilter(f.labels).map((l) => l.normalize('NFC').toLowerCase());
  const todoOnly = f.todo_only === true;
  const checkCodeLink = typeof f.has_code_link === 'boolean';
  const checkHasImage = typeof f.has_image === 'boolean';
  const hasMinDepth = f.min_depth !== undefined && f.min_depth !== null && Number.isFinite(Number(f.min_depth));
  const hasMaxDepth = f.max_depth !== undefined && f.max_depth !== null && Number.isFinite(Number(f.max_depth));
  const minDepth = hasMinDepth ? Number(f.min_depth) : 0;
  const maxDepth = hasMaxDepth ? Number(f.max_depth) : Infinity;

  const rawLimit = Number(f.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(500, Math.floor(rawLimit)) : 100;

  const hasSheetIdx = f.sheet_index !== undefined && f.sheet_index !== null && f.sheet_index !== '';
  const targetSheetIdx = hasSheetIdx ? checkedIndex(f.sheet_index, safeSheets.length) : null;

  let total_matched = 0;
  const matches = [];

  function textMatchesQuery(text) {
    if (!text) return false;
    const s = String(text).normalize('NFC');
    if (queryRegex) return queryRegex.test(s);
    return (caseSensitive ? s : s.toLowerCase()).includes(needle);
  }

  function nodeMatchesQuery(node, nodeLabels) {
    if (!hasQuery) return true;
    if (searchInSet.has('title') && textMatchesQuery(node.title)) return true;
    if (searchInSet.has('notes') && textMatchesQuery(node.notes)) return true;
    if (searchInSet.has('href') && textMatchesQuery(node.href)) return true;
    if (searchInSet.has('labels') && nodeLabels.some((lbl) => textMatchesQuery(lbl))) return true;
    if (searchInSet.has('callouts') && Array.isArray(node.callouts)) {
      for (const c of node.callouts) {
        if (textMatchesQuery(c?.title) || textMatchesQuery(c?.notes)) return true;
      }
    }
    return false;
  }

  for (let sIdx = 0; sIdx < safeSheets.length; sIdx++) {
    if (targetSheetIdx !== null && sIdx !== targetSheetIdx) continue;
    const sheet = safeSheets[sIdx];
    if (!sheet?.rootTopic) continue;
    const sheetTitle = String(sheet.title || `Sheet ${sIdx + 1}`);

    function walk(node, depth, pathStr) {
      if (depth <= maxDepth) {
        if (depth >= minDepth) {
          const nodeMarkers = extractMarkerList(node);
          const nodeLabels = extractLabelList(node);
          const hasImage = Boolean(node.image?.src || node._pendingImage);
          const isCodeLink = typeof node.href === 'string' && node.href.toLowerCase().startsWith('vscode://file/');

          let ok = true;
          if (typeof f.leaf_only === 'boolean' && !node.children?.length !== f.leaf_only) ok = false;
          const normNodeTitle = String(node.title || '').normalize('NFC');
          if (titleContains && !(caseSensitive ? normNodeTitle.includes(titleContains)
            : normNodeTitle.toLowerCase().includes(titleContains.toLowerCase()))) ok = false;
          if (ok && todoOnly && !isActionableTodoNode(node, nodeMarkers)) ok = false;
          if (ok && checkCodeLink && isCodeLink !== f.has_code_link) ok = false;
          if (ok && checkHasImage && hasImage !== f.has_image) ok = false;
          if (ok && filterMarkers.length > 0 && !matchesMarkerPattern(nodeMarkers, filterMarkers)) ok = false;
          if (
            ok &&
            filterLabels.length > 0 &&
            !nodeLabels.some((nl) => filterLabels.includes(nl.normalize('NFC').toLowerCase()))
          ) {
            ok = false;
          }
          if (ok && hasQuery && !nodeMatchesQuery(node, nodeLabels)) ok = false;

          if (ok) {
            total_matched++;
            if (onMatch) onMatch(node, pathStr, sIdx);
            if (!onMatch && total_matched > offset && matches.length < limit) {
              const rawNotes = typeof node.notes === 'string' ? node.notes.trim() : '';
              matches.push({
                ...(meta.file_path ? { file_path: meta.file_path, filename: meta.filename } : {}),
                sheet_index: sIdx,
                sheet_title: sheetTitle,
                topic_id: node.id,
                title: String(node.title || ''),
                path: pathStr,
                depth,
                markers: nodeMarkers,
                labels: nodeLabels,
                href: node.href || null,
                has_image: hasImage,
                notes_preview: rawNotes ? (rawNotes.length > 160 ? `${rawNotes.slice(0, 160)}…` : rawNotes) : null,
              });
            }
          }
        }

        if (depth < maxDepth) {
          for (const ch of node.children || []) {
            walk(ch, depth + 1, `${pathStr} > ${ch.title}`);
          }
        }
      }
    }

    walk(sheet.rootTopic, 0, String(sheet.rootTopic.title || ''));
  }

  return {
    total_matched,
    truncated: total_matched > offset + matches.length,
    matches,
  };
}

// ---------------------------------------------------------------------------
// Surgical & Batch Topic / Sheet Mutation Engine
// ---------------------------------------------------------------------------

function collectSubtreeIds(node, set = new Set()) {
  if (!node || typeof node !== 'object') return set;
  if (node.id) set.add(node.id);
  for (const ch of node.children || []) collectSubtreeIds(ch, set);
  return set;
}

function resolveOpHref(op) {
  if (op?.code_file) {
    return formatCodeJumpHref(op.code_file, op.code_line, op.code_column);
  }
  if (op?.href !== undefined) {
    return sanitizeHref(op.href);
  }
  return undefined;
}

function resolveTargetSheetIndex(sheets, op, currentSheet, allowTitleLookup = false) {
  const selectors = [];
  for (const key of ['target_sheet_index', 'sheet_index']) {
    if (op[key] !== undefined) selectors.push(checkedIndex(op[key], sheets.length));
  }
  function unique(field, value) {
    const indices = sheets.flatMap((s, i) => s[field] === String(value).trim() ? [i] : []);
    if (indices.length !== 1) throw new Error(`Unknown or ambiguous sheet ${field}: ${value}. Specify sheet_index.`);
    selectors.push(indices[0]);
  }
  if (op.sheet_id !== undefined) unique('id', op.sheet_id);
  if (op.sheet_title !== undefined) unique('title', op.sheet_title);
  if (op.old_title !== undefined) unique('title', op.old_title);
  if (!selectors.length && allowTitleLookup && op.title !== undefined) unique('title', op.title);
  if (new Set(selectors).size > 1) throw new Error('Conflicting sheet selectors.');
  if (selectors.length && (op.all_sheets === true || op.filter?.all_sheets === true)) {
    throw new Error('Choose a single sheet or all_sheets, not both.');
  }
  return selectors[0] ?? checkedIndex(sheets.indexOf(currentSheet), sheets.length);
}

function cloneSheetWithFreshIds(srcSheet, newTitle) {
  const clone = structuredClone(srcSheet);
  const ids = new Map();
  function collect(obj) {
    if (!obj || typeof obj !== 'object') return;
    // ID values in cached original topics must map to the very same new ID
    // as their editable counterparts. Unrelated external references stay put.
    for (const key of ['id', 'topicId']) {
      if (typeof obj[key] === 'string' && !ids.has(obj[key])) ids.set(obj[key], newId());
    }
    Object.values(obj).forEach(collect);
  }
  function rewrite(obj) {
    if (!obj || typeof obj !== 'object') return;
    for (const [key, val] of Object.entries(obj)) {
      if (['id', 'topicId', 'end1Id', 'end2Id', 'parentId', 'sheetId', 'styleId'].includes(key) && ids.has(val)) {
        obj[key] = ids.get(val);
      } else if (key === 'href' && /^xmind:#/i.test(val) && ids.has(val.slice(7))) {
        obj[key] = 'xmind:#' + ids.get(val.slice(7));
      } else rewrite(val);
    }
  }
  collect(clone);
  rewrite(clone);
  clone.title = newTitle;
  return clone;
}

function buildTopicInputFromOp(op, resolvedHref) {
  if (op.topic && typeof op.topic === 'object') {
    return {
      ...op.topic,
      ...Object.fromEntries(['image_width', 'image_height', 'image_align'].filter(k =>
        op[k] !== undefined && op.topic[k] === undefined).map(k => [k, op[k]])),
      ...(resolvedHref !== undefined && op.topic.href === undefined ? { href: resolvedHref } : {}),
      ...(op.image_path !== undefined && op.topic.image_path === undefined ? { image_path: op.image_path } : {}),
      ...(op.width !== undefined && op.topic.width === undefined ? { width: op.width } : {}),
      ...(op.height !== undefined && op.topic.height === undefined ? { height: op.height } : {}),
      ...(op.align !== undefined && op.topic.align === undefined ? { align: op.align } : {}),
      ...((op.structure_class ?? op.structure ?? op.structureClass) !== undefined &&
      op.topic.structure_class === undefined &&
      op.topic.structure === undefined &&
      op.topic.structureClass === undefined
        ? { structure_class: op.structure_class ?? op.structure ?? op.structureClass }
        : {}),
      ...(op.callouts !== undefined && op.topic.callouts === undefined ? { callouts: op.callouts } : {}),
    };
  }
  return {
    title: op.title,
    notes: op.notes,
    labels: op.labels,
    markers: op.markers,
    href: resolvedHref,
    image_path: op.image_path,
    width: op.image_width ?? op.width,
    height: op.image_height ?? op.height,
    align: op.image_align ?? op.align,
    structure_class: op.structure_class ?? op.structure ?? op.structureClass,
    callouts: op.callouts,
    children: op.children,
  };
}

// Reject misplaced selectors before walking the tree. Ignoring an invalid
// scope or a misspelled filter can silently turn a targeted edit into a bulk edit.
function validateBulkOperation(op, options) {
  const allowed = new Set([
    'action', 'sheet_index', 'target_sheet_index', 'sheet_id', 'sheet_title', 'old_title',
    'all_sheets', 'scope_id', 'scope_path', ...options,
  ]);
  for (const key of Object.keys(op)) {
    if (!allowed.has(key)) throw new Error(`Unsupported ${op.action} option: ${key}`);
  }
  for (const key of ['scope_id', 'scope_path']) {
    if (op[key] !== undefined && op.filter?.[key] !== undefined) throw new Error(`Duplicate ${key}.`);
    for (const v of [op[key], op.filter?.[key]]) {
      if (v === undefined) continue;
      const part = s => typeof s === 'string' && s.trim();
      if (!part(v) && !(key === 'scope_path' && Array.isArray(v) && v.length && v.every(part))) {
        throw new Error(`Invalid ${key}.`);
      }
    }
  }
}

function executeSearchAndReplace(sheets, currentSheet, op) {
  validateBulkOperation(op, ['find', 'replace', 'fields', 'use_regex', 'case_sensitive']);
  for (const key of ['use_regex', 'case_sensitive']) {
    if (op[key] !== undefined && typeof op[key] !== 'boolean') throw new Error(`${key} must be a boolean.`);
  }
  if (op.fields !== undefined && (!Array.isArray(op.fields) || !op.fields.length)) {
    throw new Error('fields must be a non-empty array.');
  }
  const findStr = op?.find !== undefined && op?.find !== null ? String(op.find).normalize('NFC') : '';
  if (!findStr) {
    throw new Error('search_and_replace requires a non-empty "find" string.');
  }
  if (findStr.length > 200) {
    throw new Error('search_and_replace "find" exceeds maximum length of 200 characters.');
  }
  const replaceStr = op?.replace !== undefined && op?.replace !== null ? String(op.replace) : '';
  const useRegex = Boolean(op?.use_regex);
  const caseSensitive = op?.case_sensitive !== undefined ? Boolean(op.case_sensitive) : true;
  const flags = caseSensitive ? 'g' : 'gi';

  const regex = useRegex
    ? compileSafeSearchRegex(findStr, flags)
    : new RegExp(findStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags + 'u');

  const rawFields = Array.isArray(op?.fields) && op.fields.length > 0 ? op.fields : ['title'];
  const fieldsSet = new Set(rawFields.map((f) => String(f).trim().toLowerCase()));
  for (const field of fieldsSet) {
    if (!['title', 'notes', 'href', 'labels'].includes(field)) throw new Error(`Unknown replacement field: ${field}`);
  }

  const isMultiSheet = op?.all_sheets === true;
  const targetSheets = isMultiSheet ? sheets : [sheets[resolveTargetSheetIndex(sheets, op, currentSheet)]];
  const scopeId = op?.scope_id ? String(op.scope_id).trim() : '';
  const hasScopePath = Array.isArray(op?.scope_path)
    ? op.scope_path.length > 0
    : typeof op?.scope_path === 'string' && op.scope_path.trim().length > 0;

  const rootsToWalk = [];
  let deferredScopeErr = null;
  for (const s of targetSheets) {
    if (!s?.rootTopic) continue;
    if (scopeId || hasScopePath) {
      let scopeLoc = null;
      try {
        scopeLoc = locateTargetInTree(s.rootTopic, {
          targetId: scopeId || undefined,
          targetPath: hasScopePath ? op.scope_path : undefined,
        });
      } catch (err) {
        if (!isMultiSheet || err?.ambiguous) throw err;
        deferredScopeErr ??= err;
      }
      if (scopeLoc?.node) rootsToWalk.push(scopeLoc.node);
    } else {
      rootsToWalk.push(s.rootTopic);
    }
  }

  if ((scopeId || hasScopePath) && rootsToWalk.length === 0) {
    if (deferredScopeErr) throw deferredScopeErr;
    throw new Error('Scoped target topic not found for search_and_replace.');
  }

  function applyReplace(str) {
    const src = str.normalize('NFC');
    regex.lastIndex = 0;
    const matches = src.match(regex);
    if (!matches || matches.length === 0) return { changed: false, count: 0, value: str };
    regex.lastIndex = 0;
    const next = useRegex ? src.replace(regex, replaceStr) : src.replace(regex, () => replaceStr);
    return { changed: next !== str, count: matches.length, value: next };
  }

  // Collect all candidate nodes first & pre-validate href replacements atomically
  const nodes = [];
  function collect(n) {
    nodes.push(n);
    for (const ch of n.children || []) collect(ch);
  }
  for (const r of rootsToWalk) collect(r);

  if (fieldsSet.has('href')) {
    for (const node of nodes) {
      if (typeof node.href === 'string' && node.href) {
        const res = applyReplace(node.href);
        if (res.count > 0) {
          const trimmed = res.value.trim();
          if (trimmed && !sanitizeHref(trimmed)) {
            throw new Error(
              `search_and_replace produced disallowed or invalid href "${trimmed}". Allowed schemes: http://, https://, mailto:, xmind:#id, vscode://file/...`
            );
          }
        }
      }
    }
  }

  let modifiedTopicsCount = 0;
  let replacementsCount = 0;

  for (const node of nodes) {
    let topicModified = false;

    if (fieldsSet.has('title') && typeof node.title === 'string') {
      const res = applyReplace(node.title);
      if (res.count > 0 && res.changed) {
        node.title = res.value;
        replacementsCount += res.count;
        topicModified = true;
      }
    }

    if (fieldsSet.has('notes') && typeof node.notes === 'string') {
      const res = applyReplace(node.notes);
      if (res.count > 0 && res.changed) {
        if (res.value.trim()) node.notes = res.value;
        else delete node.notes;
        replacementsCount += res.count;
        topicModified = true;
      }
    }

    if (fieldsSet.has('labels') && Array.isArray(node.labels) && node.labels.length > 0) {
      let labelChanged = false;
      const nextLabels = [];
      for (const lbl of node.labels) {
        const res = applyReplace(String(lbl));
        if (res.count > 0 && res.changed) {
          replacementsCount += res.count;
          labelChanged = true;
        }
        if (res.value.trim()) nextLabels.push(res.value.trim());
      }
      if (labelChanged) {
        if (nextLabels.length) node.labels = nextLabels;
        else delete node.labels;
        topicModified = true;
      }
    }

    if (fieldsSet.has('href') && typeof node.href === 'string' && node.href) {
      const res = applyReplace(node.href);
      if (res.count > 0 && res.changed) {
        const trimmed = res.value.trim();
        if (!trimmed) {
          delete node.href;
        } else {
          node.href = sanitizeHref(trimmed);
        }
        replacementsCount += res.count;
        topicModified = true;
      }
    }

    if (topicModified) modifiedTopicsCount++;
  }

  return {
    action: 'search_and_replace',
    modified_topics_count: modifiedTopicsCount,
    replacements_count: replacementsCount,
  };
}

function executeBatchUpdate(sheets, currentSheet, op) {
  const edits = ['set_markers', 'add_markers', 'remove_markers', 'set_labels', 'add_labels', 'remove_labels'];
  validateBulkOperation(op, ['filter', ...edits, 'set_collapsed', 'prepend_title', 'append_title']);
  for (const key of edits) {
    const value = op[key];
    if (value !== undefined && typeof value !== 'string' &&
        !(Array.isArray(value) && value.every(v => typeof v === 'string'))) {
      throw new Error(`${key} must be a string or list of strings.`);
    }
  }
  if (op.filter === null) throw new Error('filter must be an object.');
  const f = op.filter ?? {};
  if (typeof f !== 'object' || Array.isArray(f)) throw new Error('filter must be an object.');
  const filter = {};
  for (const [key, value] of Object.entries(f)) {
    if (['all_sheets', 'scope_id', 'scope_path', 'all'].includes(key)) continue;
    const name = ({ has_marker: 'markers', has_label: 'labels' })[key] ?? key;
    if (!SEARCH_FIELDS.includes(name) || Object.hasOwn(filter, name)) throw new Error(`Unknown or duplicate batch filter: ${key}`);
    filter[name] = value;
  }
  for (const value of [op.all_sheets, f.all_sheets, f.all, op.set_collapsed]) {
    if (value !== undefined && typeof value !== 'boolean') throw new Error('Batch flags must be boolean.');
  }
  if (op.all_sheets != null && f.all_sheets != null && op.all_sheets !== f.all_sheets) throw new Error('Conflicting all_sheets options.');
  const allSheets = op.all_sheets ?? f.all_sheets ?? false;
  const targetSheets = allSheets ? sheets : [currentSheet];
  const scopeId = op.scope_id ?? f.scope_id;
  const scopePath = op.scope_path ?? f.scope_path;
  const scoped = scopeId !== undefined || scopePath !== undefined;
  validateSearchFilter(filter);
  if (['title_contains','query'].some(k => filter[k] !== undefined && !filter[k].trim())) {
    throw new Error('Empty batch text filter.');
  }
  const hasSelector = scoped || Object.keys(filter).some(key =>
    !['case_sensitive','use_regex','search_in'].includes(key) && !(key === 'todo_only' && !filter[key]));
  if (!hasSelector && f.all !== true) throw new Error('No batch selector. Use filter: {"all":true} to modify every topic.');
  if (f.all === true && hasSelector) throw new Error('Cannot combine all:true with other batch selectors.');
  if (filter.search_in && !filter.query) throw new Error('search_in requires query.');
  let foundScope = false;
  let deferredScopeErr = null;
  const matchedNodes = [], sample = [];
  for (const sheet of targetSheets) {
    let scope = null;
    if (scoped) {
      try {
        scope = locateTargetInTree(sheet.rootTopic, { targetId: scopeId, targetPath: scopePath });
      } catch (err) {
        if (!allSheets || err?.ambiguous) throw err;
        deferredScopeErr ??= err;
      }
      if (!scope) continue;
    }
    foundScope = true;
    const allowed = scope ? collectSubtreeIds(scope.node) : null;
    searchSheetsNodes([sheet], filter, {}, (node, path) => {
      if (allowed && !allowed.has(node.id)) return;
      matchedNodes.push(node);
      if (sample.length < 20) sample.push({ sheet_id: sheet.id, id: node.id, path });
    });
  }
  if (!foundScope) {
    if (deferredScopeErr) throw deferredScopeErr;
    throw new Error('Scoped target topic not found for batch_update.');
  }

  const setMarkers = op.set_markers !== undefined ? parseListFilter(op.set_markers) : null;
  const addMarkers = op.add_markers !== undefined ? parseListFilter(op.add_markers) : null;
  const removeMarkers = op.remove_markers !== undefined ? new Set(parseListFilter(op.remove_markers)) : null;

  const setLabels = op.set_labels !== undefined ? parseListFilter(op.set_labels) : null;
  const addLabels = op.add_labels !== undefined ? parseListFilter(op.add_labels) : null;
  const removeLabels = op.remove_labels !== undefined ? new Set(parseListFilter(op.remove_labels)) : null;

  const hasCollapsed = op.set_collapsed !== undefined && op.set_collapsed !== null;
  const prependTitle = typeof op.prepend_title === 'string' ? op.prepend_title : '';
  const appendTitle = typeof op.append_title === 'string' ? op.append_title : '';

  for (const node of matchedNodes) {
    if (setMarkers !== null) {
      if (setMarkers.length > 0) node.markers = [...setMarkers];
      else delete node.markers;
    }
    if (addMarkers && addMarkers.length > 0) {
      const cur = extractMarkerList(node);
      for (const m of addMarkers) {
        if (!cur.includes(m)) cur.push(m);
      }
      if (cur.length > 0) node.markers = cur;
    }
    if (removeMarkers && removeMarkers.size > 0 && node.markers) {
      const next = extractMarkerList(node).filter((m) => !removeMarkers.has(m));
      if (next.length > 0) node.markers = next;
      else delete node.markers;
    }

    if (setLabels !== null) {
      if (setLabels.length > 0) node.labels = [...setLabels];
      else delete node.labels;
    }
    if (addLabels && addLabels.length > 0) {
      const cur = extractLabelList(node);
      for (const l of addLabels) {
        if (!cur.includes(l)) cur.push(l);
      }
      if (cur.length > 0) node.labels = cur;
    }
    if (removeLabels && removeLabels.size > 0 && node.labels) {
      const next = extractLabelList(node).filter((l) => !removeLabels.has(l));
      if (next.length > 0) node.labels = next;
      else delete node.labels;
    }

    if (hasCollapsed) {
      if (Boolean(op.set_collapsed)) {
        node.branch = 'folded';
        node.collapsed = true;
      } else {
        if (node.branch === 'folded') delete node.branch;
        delete node.collapsed;
      }
    }

    if (prependTitle) {
      node.title = `${prependTitle}${node.title || ''}`;
    }
    if (appendTitle) {
      node.title = `${node.title || ''}${appendTitle}`;
    }
  }

  return {
    action: 'batch_update',
    matched_count: matchedNodes.length,
    sample,
  };
}

function cloneSheetsWithHiddenMeta(inputSheets) {
  const cloned = structuredClone(inputSheets);
  const copyMeta = (srcNode, dstNode) => {
    if (!srcNode || !dstNode || typeof srcNode !== 'object' || typeof dstNode !== 'object') return;
    if (Object.hasOwn(srcNode, '_imageDigest')) {
      Object.defineProperty(dstNode, '_imageDigest', { value: srcNode._imageDigest, configurable: true });
    }
    const srcCh = srcNode.children || [];
    const dstCh = dstNode.children || [];
    for (let i = 0; i < srcCh.length && i < dstCh.length; i++) copyMeta(srcCh[i], dstCh[i]);
  };
  for (let i = 0; i < inputSheets.length && i < cloned.length; i++) {
    copyMeta(inputSheets[i]?.rootTopic, cloned[i]?.rootTopic);
  }
  return cloned;
}

export function applyTopicOperations(sheets, operations, sheetIndex = 0) {
  if (!Array.isArray(sheets) || sheets.length === 0) {
    throw new Error('sheets must be a non-empty array.');
  }
  // Stage the whole operation list so a failed validation cannot leak partial
  // edits to the caller or become the basis for a later save.
  const output = sheets;
  sheets = cloneSheetsWithHiddenMeta(sheets);
  let currentSheet = sheets[checkedIndex(sheetIndex, sheets.length)];
  if (!currentSheet?.rootTopic) {
    throw new Error('Target sheet has no rootTopic.');
  }
  if (!Array.isArray(operations) || operations.length === 0) {
    throw new Error('operations must be a non-empty array.');
  }

  const applied = [];
  for (const op of operations) {
    const action = String(op?.action || '').trim().toLowerCase();
    const allowTitleSelector =
      action === 'delete_sheet' ||
      ((action === 'rename_sheet' || action === 'duplicate_sheet') && op?.new_title !== undefined);
    const sheet = action === 'add_sheet'
      ? currentSheet
      : sheets[resolveTargetSheetIndex(sheets, op, currentSheet, allowTitleSelector)];
    if (op.all_sheets !== undefined && (!['batch_update','search_and_replace'].includes(action) || typeof op.all_sheets !== 'boolean')) {
      throw new Error('all_sheets is supported only for batch_update and search_and_replace.');
    }

    // -----------------------------------------------------------------------
    // 1. Multi-Sheet CRUD & Sheet-Level Theme Styling
    // -----------------------------------------------------------------------
    if (action === 'add_sheet') {
      const sheetTitle = String(op.title ?? op.sheet_title ?? `Sheet ${sheets.length + 1}`).trim() || `Sheet ${sheets.length + 1}`;
      const newSheet = {
        id: String(op.id || newId()),
        title: sheetTitle,
        ...(op.theme ? { theme: buildThemeSafe(op.theme) } : {}),
        rootTopic: normalizeTopicWithExtras(
          op.rootTopic || {
            title: op.root_title || op.title || op.sheet_title || 'Central Topic',
            structure_class: op.structure_class || op.structure,
            children: op.topics || op.children || [],
          }
        ),
      };
      sheets.push(newSheet);
      if (op.activate === true) currentSheet = newSheet;
      applied.push({ action, sheet_id: newSheet.id, title: newSheet.title, sheet_index: sheets.length - 1 });
      continue;
    }

    if (action === 'rename_sheet') {
      const targetIdx = sheets.indexOf(sheet);
      const nextTitle = String(op.new_title ?? op.title ?? '').trim();
      if (!nextTitle) throw new Error('rename_sheet requires a non-empty title (or new_title).');
      const oldTitle = sheets[targetIdx].title;
      sheets[targetIdx].title = nextTitle;
      applied.push({ action, sheet_id: sheets[targetIdx].id, from: oldTitle, to: nextTitle, sheet_index: targetIdx });
      continue;
    }

    if (action === 'delete_sheet') {
      if (sheets.length <= 1) {
        throw new Error('Cannot delete the last remaining sheet in an Xmind workbook.');
      }
      const targetIdx = sheets.indexOf(sheet);
      const [removedSheet] = sheets.splice(targetIdx, 1);
      removeDeadReferences(sheets, collectSubtreeIds(removedSheet.rootTopic));
      if (removedSheet === currentSheet) {
        currentSheet = sheets[Math.min(targetIdx, sheets.length - 1)];
      }
      applied.push({ action, deleted_sheet_id: removedSheet.id, deleted_title: removedSheet.title });
      continue;
    }

    if (action === 'duplicate_sheet') {
      const targetIdx = sheets.indexOf(sheet);
      const srcSheet = sheets[targetIdx];
      if (!srcSheet?.rootTopic) throw new Error('Source sheet for duplicate_sheet has no rootTopic.');
      const dupTitle = String(op.new_title || op.title || `${srcSheet.title || 'Sheet'} (Copy)`).trim();
      const clonedSheet = cloneSheetWithFreshIds(srcSheet, dupTitle);
      if (op.insert_index !== undefined) {
        const insIdx = checkedIndex(op.insert_index, sheets.length + 1, 'Insert index');
        sheets.splice(insIdx, 0, clonedSheet);
        applied.push({
          action,
          source_sheet_id: srcSheet.id,
          sheet_id: clonedSheet.id,
          title: clonedSheet.title,
          sheet_index: insIdx,
        });
      } else {
        sheets.push(clonedSheet);
        applied.push({
          action,
          source_sheet_id: srcSheet.id,
          sheet_id: clonedSheet.id,
          title: clonedSheet.title,
          sheet_index: sheets.length - 1,
        });
      }
      continue;
    }

    if (action === 'set_theme') {
      const targetIdx = resolveTargetSheetIndex(sheets, op, sheet, false);
      const targetSheet = sheets[targetIdx];
      if (op.theme === undefined) throw new Error('set_theme requires a theme or null to clear.');
      targetSheet.theme = op.theme === null || op.theme === '' ? null : buildThemeSafe(op.theme);
      applied.push({ action, sheet_id: targetSheet.id, theme: targetSheet.theme });
      continue;
    }

    // -----------------------------------------------------------------------
    // 2. Batch Refactoring Actions (`search_and_replace`, `batch_update`)
    // -----------------------------------------------------------------------
    if (action === 'search_and_replace') {
      applied.push(executeSearchAndReplace(sheets, sheet, op));
      continue;
    }

    if (action === 'batch_update') {
      applied.push(executeBatchUpdate(sheets, sheet, op));
      continue;
    }

    // -----------------------------------------------------------------------
    // 3. Sheet-Level Detached / Floating Topics & Relationships
    // -----------------------------------------------------------------------
    if (action === 'add_detached' || action === 'add_floating') {
      const resolvedHref = resolveOpHref(op);
      const floatingInput = buildTopicInputFromOp(op, resolvedHref);
      const floatingTopic = normalizeTopicWithExtras({ ...floatingInput, _detached: true });
      floatingTopic._detached = true;
      sheet.rootTopic.children = sheet.rootTopic.children || [];
      sheet.rootTopic.children.push(floatingTopic);
      applied.push({ action, added: { id: floatingTopic.id, title: floatingTopic.title, detached: true } });
      continue;
    }

    if (action === 'add_relationship') {
      const e1Id = op?.end1_id || op?.from_id || op?.source_id;
      const e1Path = op?.end1_path || op?.from_path || op?.source_path;
      const e2Id = op?.end2_id || op?.to_id || op?.target_id;
      const e2Path = op?.end2_path || op?.to_path || op?.target_path;
      const end1Loc = e1Id || e1Path ? locateTargetInTree(sheet.rootTopic, { targetId: e1Id, targetPath: e1Path }) : null;
      const end2Loc = e2Id || e2Path ? locateTargetInTree(sheet.rootTopic, { targetId: e2Id, targetPath: e2Path }) : null;
      if (!end1Loc || !end2Loc) {
        throw new Error('add_relationship requires valid source (end1_id/source_id or end1_path/source_path) and target (end2_id/target_id or end2_path/target_path).');
      }
      if (end1Loc.node.id === end2Loc.node.id) {
        throw new Error('add_relationship endpoints must be two distinct topics.');
      }
      sheet.relationships = Array.isArray(sheet.relationships) ? sheet.relationships : [];
      const rel = {
        id: String(op.id || newId()),
        end1Id: end1Loc.node.id,
        end2Id: end2Loc.node.id,
        ...(op.title && String(op.title).trim() ? { title: String(op.title).trim() } : {}),
      };
      sheet.relationships.push(rel);
      applied.push({ action, relationship_id: rel.id, from: end1Loc.node.title, to: end2Loc.node.title, title: rel.title || null });
      continue;
    }

    if (action === 'remove_relationship') {
      const before = Array.isArray(sheet.relationships) ? sheet.relationships.length : 0;
      if (before > 0) {
        if (op.relationship_id || op.id) {
          const targetRelId = String(op.relationship_id || op.id);
          sheet.relationships = sheet.relationships.filter((r) => r.id !== targetRelId);
        } else {
          const e1Id = op?.end1_id || op?.from_id || op?.source_id;
          const e1Path = op?.end1_path || op?.from_path || op?.source_path;
          const e2Id = op?.end2_id || op?.to_id || op?.target_id;
          const e2Path = op?.end2_path || op?.to_path || op?.target_path;
          const end1Loc = e1Id || e1Path ? locateTargetInTree(sheet.rootTopic, { targetId: e1Id, targetPath: e1Path }) : null;
          const end2Loc = e2Id || e2Path ? locateTargetInTree(sheet.rootTopic, { targetId: e2Id, targetPath: e2Path }) : null;
          if (end1Loc && end2Loc) {
            sheet.relationships = sheet.relationships.filter(
              (r) => !(r.end1Id === end1Loc.node.id && r.end2Id === end2Loc.node.id)
            );
          }
        }
      }
      const after = Array.isArray(sheet.relationships) ? sheet.relationships.length : 0;
      applied.push({ action, removed_count: before - after });
      continue;
    }

    // -----------------------------------------------------------------------
    // 4. Targeted Topic Operations
    // -----------------------------------------------------------------------
    const loc = locateTargetInTree(sheet.rootTopic, {
      targetId: op?.target_id,
      targetPath: op?.target_path ?? (action === 'add_child' ? '/' : undefined),
    });
    if (!loc) {
      throw new Error(
        `Target topic not found (target_id=${op?.target_id || ''}, target_path=${JSON.stringify(op?.target_path || '')}).`
      );
    }

    const groupOwner = action === 'add_child' ? loc.node :
      ['add_sibling', 'move', 'move_topic', 'delete', 'reorder'].includes(action) ? loc.parent : null;
    const groups = rememberGroups(groupOwner);
    if (action === 'add_child') {
      const resolvedHref = resolveOpHref(op);
      const items = Array.isArray(op.topics)
        ? op.topics.map((t) => normalizeTopicWithExtras(t))
        : [normalizeTopicWithExtras(buildTopicInputFromOp(op, resolvedHref))];
      loc.node.children = loc.node.children || [];
      if (op.index !== undefined) {
        loc.node.children.splice(checkedIndex(op.index, loc.node.children.length + 1, 'Insert index'), 0, ...items);
      } else {
        loc.node.children.push(...items);
      }
      applied.push({ action, parent: loc.node.title, added: items.map((x) => ({ id: x.id, title: x.title })) });
    } else if (action === 'add_sibling') {
      if (!loc.parent) throw new Error('Cannot add_sibling to rootTopic; use add_child instead.');
      const resolvedHref = resolveOpHref(op);
      const newTopic = normalizeTopicWithExtras(buildTopicInputFromOp(op, resolvedHref));
      loc.parent.children.splice(loc.index + 1, 0, newTopic);
      applied.push({ action, sibling_of: loc.node.title, added: { id: newTopic.id, title: newTopic.title } });
    } else if (action === 'rename') {
      if (!op.title || !String(op.title).trim()) throw new Error('rename requires a non-empty title.');
      const oldTitle = loc.node.title;
      loc.node.title = String(op.title);
      applied.push({ action, id: loc.node.id, from: oldTitle, to: loc.node.title });
    } else if (action === 'set_notes') {
      const txt = String(op.notes ?? '');
      if (txt) loc.node.notes = txt;
      else delete loc.node.notes;
      applied.push({ action, id: loc.node.id, title: loc.node.title });
    } else if (action === 'set_labels') {
      const arr = Array.isArray(op.labels)
        ? op.labels.map((s) => String(s).trim()).filter(Boolean)
        : String(op.labels || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean);
      if (arr.length) loc.node.labels = arr;
      else delete loc.node.labels;
      applied.push({ action, id: loc.node.id, labels: arr });
    } else if (action === 'set_markers') {
      const arr = Array.isArray(op.markers)
        ? op.markers.map((m) => String(typeof m === 'string' ? m : m?.markerId || '').trim()).filter(Boolean)
        : String(op.markers || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean);
      if (arr.length) loc.node.markers = arr;
      else delete loc.node.markers;
      applied.push({ action, id: loc.node.id, markers: arr });
    } else if (action === 'set_href') {
      const rawInput = op.code_file ? formatCodeJumpHref(op.code_file, op.code_line, op.code_column) : String(op.href ?? '').trim();
      if (!rawInput) {
        delete loc.node.href;
        applied.push({ action, id: loc.node.id, href: null });
      } else {
        const clean = sanitizeHref(rawInput);
        if (!clean) {
          throw new Error(`Disallowed or invalid href "${rawInput}". Allowed schemes: http://, https://, mailto:, xmind:#id, vscode://file/...`);
        }
        loc.node.href = clean;
        applied.push({ action, id: loc.node.id, href: clean });
      }
    } else if (action === 'attach_image' || action === 'set_image') {
      const width = op.image_width ?? op.width, height = op.image_height ?? op.height, align = op.image_align ?? op.align;
      for (const value of [width, height]) {
        if (value != null && (!Number.isFinite(Number(value)) || Number(value) <= 0)) throw new Error('Image dimensions must be positive.');
      }
      const rawImgPath = op.image_path !== undefined && op.image_path !== null ? String(op.image_path).trim() : '';
      const rawSrc = op.src !== undefined && op.src !== null ? String(op.src).trim() : '';
      if (rawImgPath) {
        loc.node._pendingImage = { path: rawImgPath, width, height, align };
        applied.push({ action, id: loc.node.id, title: loc.node.title, image_path: rawImgPath });
      } else if (rawSrc) {
        const cleanSrc = sanitizeResourceSrcSafe(rawSrc);
        if (!cleanSrc) {
          throw new Error(`Disallowed or invalid image resource src "${rawSrc}". Expected "xap:resources/<file>".`);
        }
        const imgObj = { src: cleanSrc };
        if (width != null) imgObj.width = Math.round(Number(width));
        if (height != null) imgObj.height = Math.round(Number(height));
        if (align && String(align).trim()) imgObj.align = String(align).trim();
        loc.node.image = imgObj;
        delete loc.node._pendingImage;
        applied.push({ action, id: loc.node.id, title: loc.node.title, src: cleanSrc });
      } else {
        throw new Error(`${action} requires a non-empty image_path or valid xap:resources/... src.`);
      }
    } else if (action === 'remove_image' || action === 'clear_image') {
      delete loc.node.image;
      delete loc.node._pendingImage;
      applied.push({ action, id: loc.node.id, title: loc.node.title });
    } else if (action === 'set_structure' || action === 'set_structure_class') {
      const rawStruct = op.structure_class ?? op.structure ?? op.structureClass;
      if (rawStruct === null || rawStruct === undefined || String(rawStruct).trim() === '') {
        delete loc.node.structureClass;
        applied.push({ action, id: loc.node.id, title: loc.node.title, structureClass: null });
      } else {
        const norm = normalizeStructureClassSafe(rawStruct);
        if (!norm) {
          throw new Error(`Unsupported or invalid structure_class "${rawStruct}".`);
        }
        loc.node.structureClass = norm;
        applied.push({ action, id: loc.node.id, title: loc.node.title, structureClass: norm });
      }
    } else if (action === 'add_callout') {
      const calloutItem = {
        id: String(op.id || newId()),
        title: String(op.title || op.text || '').trim() || 'Callout',
        ...(op.notes && String(op.notes).trim() ? { notes: String(op.notes).trim() } : {}),
      };
      loc.node.callouts = Array.isArray(loc.node.callouts) ? loc.node.callouts : [];
      loc.node.callouts.push(calloutItem);
      applied.push({ action, id: loc.node.id, title: loc.node.title, callout: calloutItem });
    } else if (action === 'remove_callout' || action === 'clear_callouts') {
      const before = Array.isArray(loc.node.callouts) ? loc.node.callouts.length : 0;
      const targetCalloutId = op.callout_id || op.id ? String(op.callout_id || op.id).trim() : '';
      const targetCalloutTitle = op.title || op.text ? normTitle(op.title || op.text) : '';
      if (action === 'remove_callout' && !targetCalloutId &&
          (!targetCalloutTitle || (loc.node.callouts || []).filter(c => normTitle(c.title) === targetCalloutTitle).length !== 1)) {
        throw new Error('Specify a unique callout_id or use clear_callouts.');
      }
      if (action === 'clear_callouts') {
        delete loc.node.callouts;
        applied.push({ action, id: loc.node.id, title: loc.node.title, removed_count: before });
      } else if (before > 0) {
        const next = loc.node.callouts.filter((c) => {
          if (targetCalloutId && c.id === targetCalloutId) return false;
          if (!targetCalloutId && targetCalloutTitle && normTitle(c.title) === targetCalloutTitle) return false;
          return true;
        });
        if (next.length > 0) loc.node.callouts = next;
        else delete loc.node.callouts;
        applied.push({ action, id: loc.node.id, title: loc.node.title, removed_count: before - next.length });
      } else {
        applied.push({ action, id: loc.node.id, title: loc.node.title, removed_count: 0 });
      }
    } else if (action === 'move' || action === 'move_topic') {
      if (!loc.parent) throw new Error('Cannot move rootTopic.');
      const destId = op.new_parent_id ?? op.parent_id ?? op.to_parent_id ?? op.dest_id;
      const destPath = op.new_parent_path ?? op.parent_path ?? op.to_parent_path ?? op.dest_path;
      const hasDestPath =
        Array.isArray(destPath) ? destPath.length > 0 : typeof destPath === 'string' && destPath.trim().length > 0;
      if (!destId && !hasDestPath) {
        throw new Error('move operation requires new_parent_id or new_parent_path.');
      }
      const destLoc =
        !destId && typeof destPath === 'string' && destPath.trim() === '/'
          ? { node: sheet.rootTopic, parent: null, index: -1 }
          : locateTargetInTree(sheet.rootTopic, { targetId: destId, targetPath: destPath });
      if (!destLoc) {
        throw new Error('Destination parent topic not found for move operation.');
      }
      const subtreeIds = collectSubtreeIds(loc.node);
      if (subtreeIds.has(destLoc.node.id)) {
        throw new Error('Cannot move a topic into itself or one of its own descendants.');
      }
      const oldParent = loc.parent;
      const sameParent = oldParent.id === destLoc.node.id;
      const destinationGroups = sameParent ? null : rememberGroups(destLoc.node);
      oldParent.children.splice(loc.index, 1);
      destLoc.node.children = destLoc.node.children || [];
      let insertIdx = destLoc.node.children.length;
      if (op.index !== undefined) {
        insertIdx = checkedIndex(op.index, destLoc.node.children.length + 1, 'Move index');
      } else if (sameParent) {
        insertIdx = Math.min(loc.index, destLoc.node.children.length);
      }
      if (op.detached === true && destLoc.node === sheet.rootTopic) {
        loc.node._detached = true;
      } else {
        delete loc.node._detached;
        if (loc.node._extra) delete loc.node._extra._detached;
      }
      destLoc.node.children.splice(insertIdx, 0, loc.node);
      restoreGroups(destLoc.node, destinationGroups);
      applied.push({
        action: 'move',
        id: loc.node.id,
        title: loc.node.title,
        from_parent: oldParent.title,
        to_parent: destLoc.node.title,
        index: insertIdx,
      });
    } else if (action === 'reorder') {
      if (!loc.parent) throw new Error('Cannot reorder rootTopic.');
      const sibs = loc.parent.children;
      let targetIdx = loc.index;
      if (op.index !== undefined) {
        targetIdx = checkedIndex(op.index, sibs.length, 'Reorder index');
      } else if (Number.isSafeInteger(op.offset)) {
        targetIdx = checkedIndex(loc.index + op.offset, sibs.length, 'Reorder index');
      } else {
        throw new Error('reorder requires an index or integer offset.');
      }
      if (targetIdx !== loc.index) {
        sibs.splice(loc.index, 1);
        sibs.splice(targetIdx, 0, loc.node);
      }
      applied.push({ action, id: loc.node.id, title: loc.node.title, from_index: loc.index, to_index: targetIdx });
    } else if (action === 'add_boundary') {
      const childLen = attachedTopics(loc.node).length;
      if (childLen === 0) throw new Error('add_boundary requires a parent topic with at least one child.');
      const range = normalizeRangeString(op.range, op.start_index ?? 0, op.end_index ?? childLen - 1, childLen);
      loc.node.boundaries = Array.isArray(loc.node.boundaries) ? loc.node.boundaries : [];
      const bItem = {
        id: String(op.id || newId()),
        range,
        ...(op.title && String(op.title).trim() ? { title: String(op.title).trim() } : {}),
      };
      loc.node.boundaries.push(bItem);
      applied.push({ action, parent: loc.node.title, boundary: bItem });
    } else if (action === 'clear_boundaries') {
      delete loc.node.boundaries;
      applied.push({ action, parent: loc.node.title });
    } else if (action === 'add_summary') {
      const childLen = attachedTopics(loc.node).length;
      if (childLen === 0) throw new Error('add_summary requires a parent topic with at least one child.');
      const range = normalizeRangeString(op.range, op.start_index ?? 0, op.end_index ?? childLen - 1, childLen);
      const sumTitle = String(op.summary_title || op.title || 'Summary').trim() || 'Summary';
      loc.node.summaries = Array.isArray(loc.node.summaries) ? loc.node.summaries : [];
      const sItem = {
        id: String(op.id || newId()),
        range,
        topicId: String(op.topic_id || newId()),
        title: sumTitle,
      };
      loc.node.summaries.push(sItem);
      applied.push({ action, parent: loc.node.title, summary: sItem });
    } else if (action === 'clear_summaries') {
      delete loc.node.summaries;
      applied.push({ action, parent: loc.node.title });
    } else if (action === 'delete') {
      if (!loc.parent) throw new Error('Cannot delete rootTopic.');
      const removedIds = collectSubtreeIds(loc.node);
      loc.parent.children.splice(loc.index, 1);
      removeDeadReferences(sheets, removedIds);
      applied.push({ action, deleted_id: loc.node.id, deleted_title: loc.node.title });
    } else {
      throw new Error(
        `Unknown operation action "${action}". Supported: add_sheet, rename_sheet, delete_sheet, duplicate_sheet, set_theme, add_child, add_sibling, add_detached, rename, set_notes, set_labels, set_markers, set_href, attach_image, remove_image, set_structure, add_callout, remove_callout, clear_callouts, move, reorder, add_relationship, remove_relationship, add_boundary, clear_boundaries, add_summary, clear_summaries, search_and_replace, batch_update, delete.`
      );
    }
    restoreGroups(groupOwner, groups);
  }
  output.splice(0, output.length, ...sheets);
  return applied;
}
