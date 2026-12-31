// Shared browser geometry. The caller supplies a CanvasRenderingContext2D with
// the same font, spacing, kerning and direction as the SVG text.
export const MAP_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
const wordBreak = typeof Intl?.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;
const clusterBreak = wordBreak && new Intl.Segmenter('zh', { granularity: 'grapheme' });
const closes = /^[\p{Pe}\p{Pf}，。、：；？！…·,.!?;:%]/u;
const opens = /[\p{Ps}\p{Pi}]$/u;

function* clusters(text) {
  if (clusterBreak) {
    for (const part of clusterBreak.segment(text)) yield part.segment;
  } else {
    // Keep combining marks, variation selectors, flags and ZWJ sequences together.
    yield* text.match(/\p{Regional_Indicator}{2}|.[\p{M}\p{Emoji_Modifier}]*(?:\u200d.[\p{M}\p{Emoji_Modifier}]*)*/gsu) || [];
  }
}

function* words(text) {
  const parts = wordBreak ? wordBreak.segment(text) : text.match(/[a-zA-Z0-9_]+|\s+|[^\s\w]+/gu) || [];
  let pending = '';
  for (const part of parts) {
    const token = part.segment ?? part;
    // Segmenter treats each separator in dates and shortcuts as a break.
    // Keep short compounds such as 2026-12-22 or Ctrl+S on one line.
    const compound = (/[A-Za-z0-9]$/.test(pending) && /^[-+/]$/.test(token)) ||
      (/[A-Za-z0-9][-+/]$/.test(pending) && /^[A-Za-z0-9]/.test(token));
    if (pending && !compound && !closes.test(token) && !opens.test(pending)) {
      yield pending;
      pending = '';
    }
    pending += token;
  }
  if (pending) yield pending;
}

export function measureTextBlock(ctx, text, fontSize, fontWeight, maxWidth, singleLineSlack = 0) {
  // At 13–16 px, rounding an ascender or bearing to a whole pixel visibly
  // offsets the label. Measure at quarter-pixel resolution before SVG zoom.
  const scale = 4;
  ctx.font = `${fontWeight} ${fontSize * scale}px ${MAP_FONT}`;
  ctx.textRendering = 'geometricPrecision';
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const measure = str => ctx.measureText(str);
  const extent = m => Math.max(m.width, m.actualBoundingBoxLeft + m.actualBoundingBoxRight || 0);
  const fits = (str, slack = 0) => extent(measure(str)) <= (maxWidth + slack) * scale;
  const lines = [];
  for (const rawLine of String(text).split(/\r\n?|\n/)) {
    const raw = rawLine.replace(/\t/g, '    ');
    // Let a topic grow by up to one em before putting a single glyph on
    // its own line. Wrapped paragraphs and auxiliary labels keep their limit.
    if (!raw || fits(raw, singleLineSlack)) { lines.push(raw); continue; }
    let line = '';
    for (const token of words(raw)) {
      if (fits(line + token) || /^\s+$/u.test(token)) {
        line += token;
        continue;
      }
      if (fits(token)) {
        if (line) lines.push(line);
        line = token;
        continue;
      }
      // A token wider than the whole column is the only reason to split a word.
      for (const glyph of clusters(token)) {
        if (line && !fits(line + glyph) && !closes.test(glyph) && !opens.test(line)) {
          lines.push(line);
          line = '';
        }
        line += glyph;
      }
    }
    lines.push(line);
  }
  const lineH = Math.round(fontSize * 1.38);
  let width = 0, top = Infinity, bottom = -Infinity;
  const rows = lines.map((line, index) => {
    const m = measure(line);
    const left = (m.actualBoundingBoxLeft || 0) / scale;
    const right = (m.actualBoundingBoxRight ?? m.width) / scale;
    const ink = (m.actualBoundingBoxAscent || m.actualBoundingBoxDescent) && line.trim();
    const ascent = ink ? m.actualBoundingBoxAscent / scale : fontSize * 0.8;
    const descent = ink ? m.actualBoundingBoxDescent / scale : fontSize * 0.2;
    const y = lineH * index;
    top = Math.min(top, y - ascent);
    bottom = Math.max(bottom, y + descent);
    // The glyphs, not the advance (including trailing space), define the center.
    // Reserve enough room for both the painted ink and SVG's advance box.
    const dx = (left - right) / 2;
    width = Math.max(width, right + left, 2 * Math.abs(dx), 2 * (dx + m.width / scale));
    return { text: line, dx, y };
  });
  for (const row of rows) row.y -= (top + bottom) / 2;
  return {
    lines, rows, fontSize, fontWeight, width: Math.ceil(width),
    height: Math.ceil(Math.max(lines.length * lineH, bottom - top)),
  };
}

// Place a label at the nearest clear position on the edges of the obstacles.
// A free position above the entire drawing always exists, even for dense maps.
export function placeLabel(cx, cy, w, h, occupied, gap = 6) {
  const x0 = cx - w / 2, y0 = cy - h / 2;
  const free = (x, y) => !occupied.some(r =>
    x + w + gap > r.x && r.x + r.w + gap > x && y + h + gap > r.y && r.y + r.h + gap > y);
  let x = x0, y = y0;
  if (!free(x, y)) {
    const candidates = [];
    for (const r of occupied) {
      const edgeX = [r.x - w - gap, r.x + r.w + gap];
      const edgeY = [r.y - h - gap, r.y + r.h + gap];
      for (const a of edgeX) candidates.push([a, y0]);
      for (const b of edgeY) candidates.push([x0, b]);
      for (const a of edgeX) for (const b of edgeY) candidates.push([a, b]);
    }
    const distance = ([a, b]) => (a - x0) ** 2 + (b - y0) ** 2;
    candidates.sort((a, b) => distance(a) - distance(b));
    [x, y] = candidates.find(([a, b]) => free(a, b)) || [x0, occupied.reduce((min, r) => Math.min(min, r.y), y0) - h - gap - 1];
  }
  const rect = { x, y, w, h };
  occupied.push(rect);
  return rect;
}
