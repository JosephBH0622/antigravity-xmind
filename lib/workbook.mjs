// Also embedded in both viewers by tools/build.mjs. Keep these functions portable.
export function checkedIndex(value, length, label = 'Sheet index') {
  if ((typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value.trim()))) ||
      !Number.isSafeInteger(Number(value)) || Number(value) < 0 || Number(value) >= length) {
    throw new Error(`${label} out of range: ${String(value)} (expected 0..${length - 1}).`);
  }
  return Number(value);
}

export function groupRange(range, first = 0, last = first, length = Number.MAX_SAFE_INTEGER) {
  if (range != null) {
    const text = String(range).trim();
    const match = /^(?:\(\s*(\d+)\s*,\s*(\d+)\s*\)|(\d+)\s*,\s*(\d+))$/.exec(text);
    if (!match) throw new Error(`Invalid group range: ${text}`);
    first = match[1] ?? match[3];
    last = match[2] ?? match[4];
  }
  const a = checkedIndex(first, length, 'Group start index');
  const b = checkedIndex(last, length, 'Group end index');
  if (a > b) throw new Error(`Reversed group range: (${a},${b})`);
  return [a, b];
}

export function attachedTopics(parent) {
  return (parent.children || []).filter(topic => !topic._detached);
}

// Never clamp numeric endpoints after editing a list: a valid new index can
// point at a completely different topic. Follow surviving members by ID.
export function rememberGroups(parent) {
  if (!parent?.boundaries?.length && !parent?.summaries?.length) return null;
  const prior = attachedTopics(parent);
  const groups = new Map();
  for (const key of ['boundaries', 'summaries']) {
    for (const item of parent[key] || []) {
      const [a, b] = groupRange(item.range, item.start_index, item.end_index, prior.length);
      groups.set(item, prior.slice(a, b + 1).map(t => t.id));
    }
  }
  return groups;
}

export function restoreGroups(parent, groups) {
  if (!groups) return;
  const index = new Map(attachedTopics(parent).map((topic, i) => [topic.id, i]));
  for (const key of ['boundaries', 'summaries']) {
    if (!parent[key]) continue;
    parent[key] = parent[key].filter(item => {
      const previous = groups.get(item);
      if (!previous) return true;
      const indices = previous.filter(id => index.has(id)).map(id => index.get(id)).sort((a, b) => a - b);
      if (!indices.length) return false;
      const end = indices[indices.length - 1];
      if (end - indices[0] + 1 !== indices.length) {
        throw new Error(`This edit would split ${key} "${item.title || item.id}". Move the group together or remove the group first.`);
      }
      item.range = `(${indices[0]},${end})`;
      return true;
    });
    if (!parent[key].length) delete parent[key];
  }
}

export function removeDeadReferences(sheets, removed) {
  if (!removed.size) return;
  const visit = node => {
    if (/^xmind:#/i.test(node.href || '') && removed.has(node.href.slice(7))) delete node.href;
    (node.children || []).forEach(visit);
  };
  for (const sheet of sheets) {
    if (sheet.relationships) {
      sheet.relationships = sheet.relationships.filter(r => !removed.has(r.end1Id) && !removed.has(r.end2Id));
    }
    visit(sheet.rootTopic);
  }
}

// Encode only path components, keeping drive letters and line/column delimiters.
export function codeJumpUri(filePath, line, column) {
  const path = String(filePath || '').trim().replace(/\\/g, '/');
  if (!path || /[\0\r\n]/.test(path) || path.split('/').includes('..')) return '';
  const lead = path.startsWith('/') ? path : '/' + path;
  let uri = 'vscode://file' + lead.split('/').map(part =>
    /^[a-z]:$/i.test(part) ? part : encodeURIComponent(part).replace(/'/g, '%27')
  ).join('/');
  if (Number.isSafeInteger(Number(line)) && Number(line) > 0) {
    uri += ':' + Number(line);
    if (Number.isSafeInteger(Number(column)) && Number(column) > 0) uri += ':' + Number(column);
  }
  return uri;
}
