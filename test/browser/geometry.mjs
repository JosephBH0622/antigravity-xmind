// Runs inside Chromium. Read both the live stage and the parsed standalone SVG.
export function checkGeometry() {
  const doc = document,
    q = (e, s) => e.querySelector(s),
    all = (e, s) => [...e.querySelectorAll(s)];
  const box = (e, screen = false) => {
    const r = screen ? e.getBoundingClientRect() : e.getBBox();
    return [r.x, r.y, r.width, r.height];
  };
  const contains = (a, b, p = 0) =>
    b[0] >= a[0] + p && b[1] >= a[1] + p && b[0] + b[2] <= a[0] + a[2] - p && b[1] + b[3] <= a[1] + a[3] - p;
  const overlaps = (a, b) =>
    Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]) > 0.1 &&
    Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]) > 0.1;
  const stage = q(doc, '#mindmap-stage'),
    vp = box(q(doc, '#canvas-viewport'), true);
  function rgb(str) {
    // color-mix(in srgb, …) is returned with 0..1 channels, unlike rgb().
    if (str.startsWith('color(srgb ')) {
      return str.slice('color(srgb '.length, -1).trim().split(/\s+/).slice(0, 3).map(v => Number(v) * 255);
    }
    if (str.startsWith('#'))
      return str.length === 7
        ? str
            .slice(1)
            .match(/../g)
            .map((x) => parseInt(x, 16))
        : null;
    return str
      .match(/\d+(?:\.\d+)?/g)
      ?.map(Number)
      .slice(0, 3);
  }
  const lum = (s) => {
    let v = Array.isArray(s) ? s : rgb(s);
    if (/^rgba/.test(s)) {
      const alpha = Number(s.match(/[\d.]+/g)[3]),
        base = rgb(getComputedStyle(q(doc, '#canvas-viewport')).backgroundColor);
      v = v.map((x, i) => alpha * x + (1 - alpha) * base[i]);
    }
    if (v?.length !== 3 || !v.every(Number.isFinite)) throw new Error('Color ' + s);
    return v
      .map((n) => n / 255)
      .map((u) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4))
      .reduce((a, b, i) => a + b * [0.2126, 0.7152, 0.0722][i], 0);
  };
  const ratio = (s1, s2) => {
    const a = lum(s1),
      b = lum(s2);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  const ctx = document.createElement('canvas').getContext('2d');
  const check = (g, screen, vb) => {
    let headings = 0,
      labels = 0,
      lines = 0,
      minPad = Infinity,
      minContrast = Infinity;
    const allRects = [],
      problems = [];
    for (const t of all(g, 'text:has(tspan)')) {
      const parent = t.parentElement,
        topic = parent.classList.contains('topic-node');
      const r = q(parent, ':scope > rect:not(.sel-halo)'),
        a = box(r),
        b = box(t);
      const id = parent.dataset.nodeId || t.dataset.textRole || parent.classList[0];
      if (topic) headings++;
      else labels++;
      lines += all(t, 'tspan').length;
      const report = (msg, v = null) => problems.push([id, msg, v]);
      if (screen && !contains(vp, box(r, true), -1)) report('outside');
      if (!contains(a, b, -0.75)) report('bbox', [a, b]);
      if (vb && (!contains(vb, a) || !contains(vb, b))) report('cropped');
      if (t.textContent.includes('\ufffd') || !t.textContent.isWellFormed()) report('broken grapheme');
      if (
        t.querySelector('tspan') &&
        all(t, 'tspan').length > 1 &&
        all(t, 'tspan').some((l) => /^[。、！？，：]/u.test(l.textContent))
      )
        report('punctuation');
      for (const [id2, other] of allRects) if (overlaps(a, other)) report('collision', id2);
      allRects.push([id, a]);
      // Compare the real SVG advance to the browser's CSS-size text metrics.
      // A magnified font can use different optical sizing on macOS.
      const style = getComputedStyle(t);
      ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      ctx.textRendering = 'geometricPrecision';
      const spans = all(t, 'tspan');
      for (const span of spans) {
        if (!span.textContent.trim()) continue;
        const measured = span.getComputedTextLength();
        if (Math.abs(measured - ctx.measureText(span.textContent).width) > 0.75)
          report('advance', [measured, span.textContent.slice(0, 35)]);
        if (!screen && (!(Number(span.getAttribute('textLength')) > 0) ||
            span.getAttribute('lengthAdjust') !== 'spacingAndGlyphs')) report('portable width');
      }
      if (topic) {
        const img = q(parent, ':scope > image');
        const band = img ? box(img)[3] + 8 : 0;
        for (const span of spans) {
          if (!span.textContent.trim()) continue;
          const m = ctx.measureText(span.textContent);
          const centerX = Number(span.getAttribute('x')) + (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2;
          const centerY = Number(span.getAttribute('y')) + (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2;
          if (Math.abs(centerX - a[0] - a[2] / 2) > 1) report('horizontal center', centerX - a[0] - a[2] / 2);
          if (spans.length === 1 && Math.abs(centerY - a[1] - (a[3] + band) / 2) > 1)
            report('vertical center', centerY - a[1] - (a[3] + band) / 2);
        }
        for (const badge of all(parent, '.badge-action')) if (overlaps(b, box(badge))) report('badge collision');
      }
      const pad = Math.min(b[0] - a[0], a[0] + a[2] - b[0] - b[2]);
      if (topic) minPad = Math.min(minPad, pad);
      if (pad < (topic ? 10 : 5)) report('padding', pad);
      const fg = getComputedStyle(t).fill;
      let bg = getComputedStyle(r).fill;
      const wash = topic && q(parent, ':scope > rect.topic-tint');
      if (wash) {
        const tint = getComputedStyle(wash), alpha = Number(tint.fillOpacity), overlay = rgb(tint.fill);
        bg = rgb(bg).map((v, i) => v * (1 - alpha) + overlay[i] * alpha);
      }
      const contrast = ratio(fg, bg);
      if (contrast < 4.5) report('contrast', [fg, bg, contrast]);
      minContrast = Math.min(minContrast, contrast);
    }
    return { headings, labels, lines, minPad, minContrast, problems };
  };
  const live = check(stage, true);
  const result = { live };
  if (window.probe) {
    const { svgDoc } = window.probe.buildStandaloneSvgString();
    const svg = new DOMParser().parseFromString(svgDoc, 'image/svg+xml').documentElement;
    if (svg.tagName !== 'svg') throw new Error('invalid export xml ' + svg.tagName);
    const view = svg.getAttribute('viewBox').split(' ').map(Number);
    const host = doc.createElement('div');
    host.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden';
    doc.body.append(host);
    const root = host.attachShadow({ mode: 'open' });
    root.appendChild(svg);
    result.output = check(svg, false, view);
    host.remove();
  }
  return result;
}
