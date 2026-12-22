/**
 * @fileoverview Bilingual structural mind-map analyzer & surgical topic mutation engine.
 *
 * v2.0.1 Bug Fixes:
 * - `locateTargetInTree` now supports topic titles containing slashes (`/`) or arrows (`→`), e.g.
 *   `"核心逻辑 > 女性角色的拆解（捐卵者/代孕者/委托者）"`, via exact unsplit lookup, `target_path` arrays,
 *   and backtracking greedy child segment matching.
 */

import {
  countTopicStats,
  formatCodeJumpHref,
  newId,
  normalizeRangeString,
  normalizeTopicInput,
  sanitizeHref,
} from './xmind_codec.mjs';

const CJK_RE = /[\u4e00-\u9fff]/;

export function detectLanguage(sheets, preferred = 'auto') {
  if (preferred === 'zh' || preferred === 'zh-CN') return 'zh';
  if (preferred === 'en') return 'en';
  const sample = (sheets || [])
    .slice(0, 2)
    .map((s) => `${s?.title || ''} ${s?.rootTopic?.title || ''} ${(s?.rootTopic?.children || []).map((c) => c.title).join(' ')}`)
    .join(' ');
  return CJK_RE.test(sample) ? 'zh' : 'en';
}

export function analyzeSheetsStructure(sheets, langPref = 'auto') {
  const lang = detectLanguage(sheets, langPref);
  const depthDistribution = {};
  const denseTopics = [];
  const longTitles = [];
  let totalNodes = 0;
  let totalLeaves = 0;
  let maxDepth = 0;
  let notesCount = 0;
  let labelsCount = 0;
  let markersCount = 0;
  let imagesCount = 0;
  let codeLinksCount = 0;
  let relationshipsCount = 0;

  function walk(node, depth, pathStr) {
    totalNodes++;
    depthDistribution[depth] = (depthDistribution[depth] || 0) + 1;
    if (depth > maxDepth) maxDepth = depth;
    if (node.notes) notesCount++;
    if (node.labels?.length) labelsCount += node.labels.length;
    if (node.markers?.length) markersCount += node.markers.length;
    if (node.image?.src) imagesCount++;
    if (typeof node.href === 'string' && node.href.toLowerCase().startsWith('vscode://file/')) codeLinksCount++;
    if ((node.title || '').length > 60) {
      longTitles.push({ id: node.id, title: node.title.slice(0, 64) + '…', path: pathStr });
    }
    const ch = node.children || [];
    if (ch.length === 0) {
      totalLeaves++;
      return;
    }
    if (ch.length > 9) {
      denseTopics.push({ id: node.id, title: node.title, children_count: ch.length, path: pathStr });
    }
    for (const c of ch) {
      walk(c, depth + 1, `${pathStr} > ${c.title}`);
    }
  }

  const branchSizes = [];
  for (const s of sheets) {
    if (!s?.rootTopic) continue;
    if (Array.isArray(s.relationships)) relationshipsCount += s.relationships.length;
    walk(s.rootTopic, 0, s.rootTopic.title);
    for (const topBranch of s.rootTopic.children || []) {
      branchSizes.push({
        title: topBranch.title,
        nodes: countTopicStats(topBranch, 0).total,
      });
    }
  }

  const suggestions = [];
  const isZh = lang === 'zh';

  if (branchSizes.length === 1) {
    suggestions.push(
      isZh
        ? '中心主题下目前只有 1 个一级分支，建议拆分为 3–7 个并列核心维度以增强全局视野。'
        : 'The central topic currently has only 1 main branch; consider splitting into 3–7 parallel top-level branches.'
    );
  } else if (branchSizes.length > 9) {
    suggestions.push(
      isZh
        ? `一级分支数量较多（${branchSizes.length} 个），建议按主题聚类收敛至 5–8 个核心模块。`
        : `There are ${branchSizes.length} top-level branches; consider grouping them into 5–8 core pillars for readability.`
    );
  }

  if (branchSizes.length >= 2) {
    const counts = branchSizes.map((b) => b.nodes);
    const maxB = Math.max(...counts);
    const minB = Math.max(1, Math.min(...counts));
    if (maxB >= 6 && maxB / minB >= 4) {
      suggestions.push(
        isZh
          ? `分支体量不均衡（最大分支 ${maxB} 节点，最小 ${minB} 节点），可补充薄弱分支或将大分支拆为独立画布（Sheet）。`
          : `Branch sizes are imbalanced (largest has ${maxB} nodes vs. smallest ${minB}); consider expanding thin branches or splitting heavy ones into a new sheet.`
      );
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
      sheets_count: sheets.length,
      total_nodes: totalNodes,
      leaf_nodes: totalLeaves,
      max_depth: maxDepth,
      notes_count: notesCount,
      labels_count: labelsCount,
      markers_count: markersCount,
      images_count: imagesCount,
      code_links_count: codeLinksCount,
      relationships_count: relationshipsCount,
    },
    depth_distribution: depthDistribution,
    main_branches: branchSizes,
    dense_topics: denseTopics.slice(0, 10),
    long_titles: longTitles.slice(0, 10),
    suggestions,
  };
}

function normTitle(s) {
  return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function titleMatches(nodeTitle, query, fuzzy = false) {
  const nt = normTitle(nodeTitle);
  const qt = normTitle(query);
  if (!qt) return false;
  return fuzzy ? nt.includes(qt) : nt === qt;
}

function findExactTitleAnywhere(node, query, parent = null, index = -1) {
  const hits = [];
  function walk(n, p, idx) {
    if (titleMatches(n.title, query, false)) hits.push({ node: n, parent: p, index: idx });
    (n.children || []).forEach((c, i) => walk(c, n, i));
  }
  walk(node, parent, index);
  return hits.length === 1 ? hits[0] : null;
}

function matchSegmentArray(root, segments, delimiter = '/') {
  if (segments.length === 0) return { node: root, parent: null, index: -1 };

  function walkFrom(cur, parent, indexInParent, startIdx, fuzzy) {
    if (startIdx >= segments.length) {
      return { node: cur, parent, index: indexInParent };
    }
    const children = cur.children || [];
    // Greedy longest-prefix match so a child whose title contains `/` (e.g. "A/B") matches ["A", "B"]
    for (let end = segments.length; end > startIdx; end--) {
      const candidateTitle = segments.slice(startIdx, end).join(delimiter).trim();
      for (let cIdx = 0; cIdx < children.length; cIdx++) {
        if (titleMatches(children[cIdx].title, candidateTitle, fuzzy)) {
          const res = walkFrom(children[cIdx], cur, cIdx, end, fuzzy);
          if (res) return res;
        }
      }
    }
    return null;
  }

  // Optionally strip leading root title segment if present
  let rootSkippedStart = 0;
  for (let end = segments.length; end >= 1; end--) {
    const cand = segments.slice(0, end).join(delimiter).trim();
    if (titleMatches(root.title, cand, false)) {
      if (end === segments.length) return { node: root, parent: null, index: -1 };
      rootSkippedStart = end;
      break;
    }
  }

  return (
    (rootSkippedStart > 0 && walkFrom(root, null, -1, rootSkippedStart, false)) ||
    walkFrom(root, null, -1, 0, false) ||
    (rootSkippedStart > 0 && walkFrom(root, null, -1, rootSkippedStart, true)) ||
    walkFrom(root, null, -1, 0, true)
  );
}

function locateTargetInTree(root, { targetId, targetPath }) {
  if (targetId) {
    function byId(node, parent = null, index = -1) {
      if (node.id === targetId) return { node, parent, index };
      for (let i = 0; i < (node.children || []).length; i++) {
        const hit = byId(node.children[i], node, i);
        if (hit) return hit;
      }
      return null;
    }
    return byId(root);
  }

  if (Array.isArray(targetPath)) {
    const clean = targetPath.map((s) => String(s).trim()).filter(Boolean);
    return matchSegmentArray(root, clean, '/');
  }

  if (typeof targetPath === 'string' && targetPath.trim()) {
    const raw = targetPath.trim();
    // 1. Unique exact whole-string match anywhere in tree (handles standalone titles containing `/` or `>`)
    const directHit = findExactTitleAnywhere(root, raw);
    if (directHit) return directHit;

    // 2. Prefer explicit `>` delimiter first (preserves `/` and `→` inside topic titles!)
    if (raw.includes('>')) {
      const gtParts = raw.split(/\s*>\s*/).filter(Boolean);
      const gtHit = matchSegmentArray(root, gtParts, ' > ');
      if (gtHit) return gtHit;
    }

    // 3. Slash-delimited path with greedy segment re-joining for titles containing `/`
    if (raw.includes('/')) {
      const slashParts = raw.split('/').map((s) => s.trim()).filter(Boolean);
      const slashHit = matchSegmentArray(root, slashParts, '/');
      if (slashHit) return slashHit;
    }

    // 4. Arrow-delimited path (`→`)
    if (raw.includes('→')) {
      const arrowParts = raw.split(/\s*→\s*/).filter(Boolean);
      const arrowHit = matchSegmentArray(root, arrowParts, ' → ');
      if (arrowHit) return arrowHit;
    }

    // 5. Single-segment match
    return matchSegmentArray(root, [raw], '/');
  }

  return { node: root, parent: null, index: -1 };
}

function collectSubtreeIds(node, set = new Set()) {
  if (!node || typeof node !== 'object') return set;
  if (node.id) set.add(node.id);
  for (const ch of node.children || []) collectSubtreeIds(ch, set);
  return set;
}

function clampParentRanges(parentNode) {
  const len = (parentNode?.children || []).length;
  if (len === 0) {
    delete parentNode.boundaries;
    delete parentNode.summaries;
    return;
  }
  const maxIdx = len - 1;
  const clampList = (arr) =>
    arr.map((item) => {
      const m = String(item.range || '').match(/\(?\s*(\d+)\s*,\s*(\d+)\s*\)?/);
      const a = m ? Math.min(Number(m[1]), maxIdx) : 0;
      const b = m ? Math.max(a, Math.min(Number(m[2]), maxIdx)) : a;
      return { ...item, range: `(${a},${b})` };
    });
  if (Array.isArray(parentNode.boundaries)) parentNode.boundaries = clampList(parentNode.boundaries);
  if (Array.isArray(parentNode.summaries)) parentNode.summaries = clampList(parentNode.summaries);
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

export function applyTopicOperations(sheets, operations, sheetIndex = 0) {
  const sheet = sheets[Math.max(0, Math.min(sheetIndex, sheets.length - 1))];
  if (!sheet?.rootTopic) {
    throw new Error('Target sheet has no rootTopic.');
  }
  if (!Array.isArray(operations) || operations.length === 0) {
    throw new Error('operations must be a non-empty array.');
  }

  const applied = [];
  for (const op of operations) {
    const action = String(op?.action || '').trim().toLowerCase();

    // Sheet-level relationship operations do not require target_id / target_path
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

    const loc = locateTargetInTree(sheet.rootTopic, {
      targetId: op?.target_id,
      targetPath: op?.target_path,
    });
    if (!loc) {
      throw new Error(
        `Target topic not found (target_id=${op?.target_id || ''}, target_path=${JSON.stringify(op?.target_path || '')}).`
      );
    }

    if (action === 'add_child') {
      const resolvedHref = resolveOpHref(op);
      const items = Array.isArray(op.topics)
        ? op.topics.map((t) => normalizeTopicInput(t))
        : [
            normalizeTopicInput(
              op.topic || {
                title: op.title,
                notes: op.notes,
                labels: op.labels,
                markers: op.markers,
                href: resolvedHref,
                children: op.children,
              }
            ),
          ];
      loc.node.children = loc.node.children || [];
      if (Number.isInteger(op.index) && op.index >= 0 && op.index <= loc.node.children.length) {
        loc.node.children.splice(op.index, 0, ...items);
      } else {
        loc.node.children.push(...items);
      }
      applied.push({ action, parent: loc.node.title, added: items.map((x) => ({ id: x.id, title: x.title })) });
    } else if (action === 'add_sibling') {
      if (!loc.parent) throw new Error('Cannot add_sibling to rootTopic; use add_child instead.');
      const resolvedHref = resolveOpHref(op);
      const newTopic = normalizeTopicInput(
        op.topic || {
          title: op.title,
          notes: op.notes,
          labels: op.labels,
          markers: op.markers,
          href: resolvedHref,
          children: op.children,
        }
      );
      loc.parent.children.splice(loc.index + 1, 0, newTopic);
      applied.push({ action, sibling_of: loc.node.title, added: { id: newTopic.id, title: newTopic.title } });
    } else if (action === 'rename') {
      if (!op.title || !String(op.title).trim()) throw new Error('rename requires a non-empty title.');
      const oldTitle = loc.node.title;
      loc.node.title = String(op.title).trim();
      applied.push({ action, id: loc.node.id, from: oldTitle, to: loc.node.title });
    } else if (action === 'set_notes') {
      const txt = String(op.notes ?? '').trim();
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
      oldParent.children.splice(loc.index, 1);
      clampParentRanges(oldParent);
      destLoc.node.children = destLoc.node.children || [];
      let insertIdx = destLoc.node.children.length;
      if (Number.isInteger(op.index)) {
        insertIdx = Math.max(0, Math.min(op.index, destLoc.node.children.length));
      } else if (sameParent) {
        insertIdx = Math.min(loc.index, destLoc.node.children.length);
      }
      destLoc.node.children.splice(insertIdx, 0, loc.node);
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
      if (Number.isInteger(op.index)) {
        targetIdx = Math.max(0, Math.min(op.index, sibs.length - 1));
      } else if (Number.isFinite(Number(op.offset))) {
        targetIdx = Math.max(0, Math.min(loc.index + Number(op.offset), sibs.length - 1));
      }
      if (targetIdx !== loc.index) {
        sibs.splice(loc.index, 1);
        sibs.splice(targetIdx, 0, loc.node);
      }
      applied.push({ action, id: loc.node.id, title: loc.node.title, from_index: loc.index, to_index: targetIdx });
    } else if (action === 'add_boundary') {
      const childLen = (loc.node.children || []).length;
      if (childLen === 0) throw new Error('add_boundary requires a parent topic with at least one child.');
      const range = normalizeRangeString(op.range, op.start_index ?? 0, op.end_index ?? childLen - 1);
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
      const childLen = (loc.node.children || []).length;
      if (childLen === 0) throw new Error('add_summary requires a parent topic with at least one child.');
      const range = normalizeRangeString(op.range, op.start_index ?? 0, op.end_index ?? childLen - 1);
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
      clampParentRanges(loc.parent);
      if (Array.isArray(sheet.relationships)) {
        sheet.relationships = sheet.relationships.filter(
          (r) => !removedIds.has(r.end1Id) && !removedIds.has(r.end2Id)
        );
      }
      applied.push({ action, deleted_id: loc.node.id, deleted_title: loc.node.title });
    } else {
      throw new Error(
        `Unknown operation action "${action}". Supported: add_child, add_sibling, rename, set_notes, set_labels, set_markers, set_href, move, reorder, add_relationship, remove_relationship, add_boundary, clear_boundaries, add_summary, clear_summaries, delete.`
      );
    }
  }
  return applied;
}
