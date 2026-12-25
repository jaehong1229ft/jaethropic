// 글자와 모양. 글 내용, 글꼴, 점 위치를 값으로 보관하고 바뀔 때마다 픽셀로 다시 그린다.
// 좌표는 레이어 안쪽 좌표다. 레이어를 옮기면 L.x, L.y만 바뀐다.

import { Raster, interRect, outRect, growRect } from './tiles.js';
import { hexToRgb } from './adjust.js';
import { namedWarp } from './ops.js';

export const APP_FONT = 'Pretendard Variable';
const FALLBACK = `"${APP_FONT}","Apple SD Gothic Neo","Noto Sans KR",sans-serif`;
export const TEXT_DEFAULT = {
  str: '', font: APP_FONT, weight: 600, italic: false, size: 72, color: '#1f2226', lead: 1.3, track: 0, align: 'left', dir: 'h',
  box: null, under: false, strike: false, sx: 1, m: [1, 0, 0, 1], x: 0, y: 0, warp: null,
};
const meas = new OffscreenCanvas(8, 8).getContext('2d');
const seg = new Intl.Segmenter('ko', { granularity: 'grapheme' });
/** 눈에 보이는 글자로 나눈다. 치는 중인 글에 섞이는 자리만 채우는 글자(U+2060, ui/hangul.js)는 앞 글자에 붙인다. 따로 두면 세로쓰기에서 빈칸이 된다 */
export const graphemes = s => [...seg.segment(s)].reduce((L, { segment: g }) => { if (g === '\u2060' && L.length) L[L.length - 1] += g; else L.push(g); return L; }, []);
export const fontCss = t => `${t.italic ? 'italic ' : ''}${t.weight} ${t.size}px "${String(t.font).replaceAll('"', '')}",${FALLBACK}`;

/** 줄을 나누고 각 줄의 위치를 정한다. 기준점(0,0)은 첫 줄의 밑줄 자리, 글상자는 왼쪽 위 */
export function layoutText(t) {
  const g = meas; g.font = fontCss(t); g.letterSpacing = t.track / 1000 * t.size + 'px'; g.wordSpacing = '0px';
  const f = g.measureText('가Ag'), asc = f.fontBoundingBoxAscent, desc = f.fontBoundingBoxDescent, step = t.size * t.lead, sp = t.track / 1000 * t.size;
  const width = s => Math.max(0, g.measureText(s).width - (s ? sp : 0)), rows = [];
  if (t.dir === 'v') {                    // 세로쓰기: 오른쪽 줄부터 한 글자씩 내려쓴다
    const cell = t.size * (1 + t.track / 1000), max = t.box ? Math.max(1, Math.floor(t.box.h / cell)) : Infinity, cols = [];
    let P = 0; const at = [];
    for (const p of t.str.split('\n')) { const c = graphemes(p); let k = P; if (!c.length) { cols.push([]); at.push(k); } for (let i = 0; i < c.length; i += max === Infinity ? c.length : max) { const q = c.slice(i, i + (max === Infinity ? c.length : max)); cols.push(q); at.push(k); k += q.join('').length; } P += p.length + 1; }
    const W = t.box ? t.box.w : 0, H = Math.max(0, ...cols.map(c => c.length * cell));
    cols.forEach((c, i) => {
      const h = c.length * cell, room = t.box ? t.box.h : H, y = t.align === 'center' ? (room - h) / 2 : t.align === 'right' ? room - h : 0;
      rows.push({ chars: c, i: at[i], x: (t.box ? W - step / 2 : 0) - i * step, y, h });
    });
    const x1 = (t.box ? W : step / 2), x0 = x1 - Math.max(1, cols.length) * step;
    return { rows, asc, desc, step, cell, box: t.box ? { x: 0, y: 0, w: t.box.w, h: t.box.h } : { x: x0, y: 0, w: x1 - x0, h: H || t.size } };
  }
  const push = (s, end, i) => rows.push({ s, w: width(s), end, i });   // i: 줄이 시작하는 글자 번호
  let P = 0;
  for (const p of t.str.split('\n')) {
    if (!t.box) { push(p, true, P); P += p.length + 1; continue; }
    let cur = '', cs = 0, k = 0;
    const long = w => { for (const c of graphemes(w)) { if (cur && width(cur + c) > t.box.w) { push(cur, false, P + cs); cs += cur.length; cur = ''; } cur += c; } };   // 상자보다 긴 낱말은 글자 단위로 끊는다
    for (const w of p.match(/\s+|[^\s]+/g) || ['']) {
      if (!cur || width(cur + w.trimEnd()) <= t.box.w) { if (!cur) cs = k; if (!cur && width(w) > t.box.w) long(w); else cur += w; }
      else if (/^\s/.test(w)) cur += w;
      else { push(cur.trimEnd(), false, P + cs); cur = ''; cs = k; if (width(w) > t.box.w) long(w); else cur = w; }
      k += w.length;
    }
    push(cur.trimEnd(), true, P + cs); P += p.length + 1;
  }
  const W = t.box ? t.box.w : Math.max(0, ...rows.map(r => r.w)), y0 = t.box ? asc : 0;
  rows.forEach((r, i) => {
    r.y = y0 + i * step;
    r.x = t.box ? t.align === 'center' ? (W - r.w) / 2 : t.align === 'right' ? W - r.w : 0 : t.align === 'center' ? -r.w / 2 : t.align === 'right' ? -r.w : 0;
    if (t.align === 'justify' && t.box && !r.end) { const n = (r.s.match(/ /g) || []).length; if (n) { r.word = (W - r.w) / n; r.w = W; } }
  });
  const left = t.box ? 0 : t.align === 'center' ? -W / 2 : t.align === 'right' ? -W : 0;
  return { rows, asc, desc, step, box: t.box ? { x: 0, y: 0, w: t.box.w, h: t.box.h } : { x: left, y: -asc, w: W, h: asc + desc + (rows.length - 1) * step } };
}
/* 글자를 고칠 때 쓰는 자리 계산. 모두 글상자 안쪽 좌표다 */
const rowOf = (L, n) => { let k = 0; L.rows.forEach((r, i) => { if (r.i <= n) k = i; }); return k; };
const upTo = (t, r, k) => { const g = meas; g.font = fontCss(t); g.letterSpacing = t.track / 1000 * t.size + 'px'; const s = r.s.slice(0, k); return g.measureText(s).width + (r.word || 0) * (s.match(/ /g) || []).length; };
/** n번째 글자 앞의 커서 자리: 선분 [x0, y0, x1, y1] */
export function caretAt(t, L, n) {
  const k = rowOf(L, n), r = L.rows[k]; if (!r) return [0, -L.asc, 0, L.desc];
  if (t.dir === 'v') { let m = 0, q = r.i; while (m < r.chars.length && q < n) q += r.chars[m++].length; const y = r.y + m * L.cell; return [r.x - t.size * .55, y, r.x + t.size * .55, y]; }
  const x = r.x + upTo(t, r, n - r.i); return [x, r.y - L.asc, x, r.y + L.desc];
}
/** 안쪽 좌표에서 가장 가까운 글자 사이 */
export function indexAt(t, L, x, y) {
  if (!L.rows.length) return 0;
  if (t.dir === 'v') { let k = 0, m = 1e9; L.rows.forEach((r, i) => { const d = Math.abs(r.x - x); if (d < m) { m = d; k = i; } }); const r = L.rows[k], j = Math.max(0, Math.min(r.chars.length, Math.round((y - r.y) / L.cell))); return r.i + r.chars.slice(0, j).join('').length; }
  const r = L.rows[Math.max(0, Math.min(L.rows.length - 1, Math.floor((y - L.rows[0].y + L.asc) / L.step)))]; let n = 0, best = 1e9, at = 0; for (const c of ['', ...graphemes(r.s)]) { n += c.length; const d = Math.abs(r.x + upTo(t, r, n) - x); if (d < best) { best = d; at = n; } } return r.i + at;
}
/** 선택한 글자 범위를 덮는 네모들 */
export function rangeRects(t, L, a, b) {
  const o = []; if (a > b) [a, b] = [b, a]; if (a === b) return o;
  for (const r of L.rows) { const len = r.chars ? r.chars.join('').length : r.s.length, s = Math.max(a, r.i), e = Math.min(b, r.i + len); if (e < s || (e === s && !(b > r.i + len && a <= r.i + len))) continue; const p = caretAt(t, { ...L, rows: [r] }, s), q = caretAt(t, { ...L, rows: [r] }, e); if (t.dir === 'v') o.push({ x: p[0], y: p[1], w: p[2] - p[0], h: Math.max(4, q[1] - p[1]) }); else o.push({ x: p[0], y: p[1], w: Math.max(t.size * .12, q[0] - p[0]), h: p[3] - p[1] }); }
  return o;
}
/** 글자 안쪽 좌표 → 레이어 좌표 행렬 [a, b, c, d, e, f] */
export const textMatrix = t => [...mat(t), t.x, t.y];
const mat = t => [t.m[0] * (t.sx || 1), t.m[1] * (t.sx || 1), t.m[2], t.m[3]];
/** 글상자 네 모서리(레이어 안쪽 좌표) */
export function textQuad(t, L = layoutText(t)) {
  const [a, b, c, d] = mat(t), { x, y, w, h } = L.box;
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([u, v]) => [a * u + c * v + t.x, b * u + d * v + t.y]);
}

function canvasRaster(box, draw, color) {
  const b = outRect(box); b.w = Math.min(b.w, 16000); b.h = Math.min(b.h, 16000);
  if (b.w < 1 || b.h < 1) return new Raster(4);
  const c = new OffscreenCanvas(b.w, b.h), g = c.getContext('2d', { willReadFrequently: true });
  g.translate(-b.x, -b.y); draw(g, b);
  const d = g.getImageData(0, 0, b.w, b.h).data;
  if (color) { const [R, G, B] = hexToRgb(color); for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { d[i] = R; d[i + 1] = G; d[i + 2] = B; } } // 가장자리 색 번짐 방지
  return Raster.fromData(d, b.w, b.h, 4, b.x, b.y);
}

export function renderText(t, ops) {
  if (!t.str) return new Raster(4);
  const L = layoutText(t), q = textQuad(t, L), pad = t.size * .6 * Math.max(1, Math.hypot(t.m[0], t.m[1]) * (t.sx || 1), Math.hypot(t.m[2], t.m[3])) + 4;
  const xs = q.map(p => p[0]), ys = q.map(p => p[1]), low = L.rows.length ? Math.max(0, (L.rows.at(-1).y || 0) + L.desc - L.box.y - L.box.h) : 0;
  const bx = growRect({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) + (t.box ? low : 0) }, pad), [a, b, c, d] = mat(t);
  const r = canvasRaster(bx, (g, o) => {
    g.setTransform(a, b, c, d, t.x - o.x, t.y - o.y); g.font = fontCss(t); g.fillStyle = t.color; g.letterSpacing = t.track / 1000 * t.size + 'px'; g.textBaseline = 'alphabetic';
    const bar = Math.max(1, t.size / 18);
    if (t.dir === 'v') {
      g.letterSpacing = '0px'; g.textAlign = 'center';
      for (const c of L.rows) c.chars.forEach((s, i) => g.fillText(s, c.x, c.y + i * L.cell + (L.cell + L.asc - L.desc) / 2));
    } else for (const k of L.rows) {
      g.wordSpacing = (k.word || 0) + 'px'; g.fillText(k.s, k.x, k.y);
      if (t.under) g.fillRect(k.x, k.y + t.size * .12, k.w, bar); if (t.strike) g.fillRect(k.x, k.y - t.size * .3, k.w, bar);
    }
  }, t.color);
  if (!t.warp || t.warp.style === 'none' || !ops) return r;
  const b0 = r.bounds(); if (!b0) return r;
  const res = ops.warp({ id: 'textwarp', type: 'raster', r, x: 0, y: 0 }, b0, namedWarp(t.warp.style, b0, t.warp.bend), { n: 60 }), out = ops.bake({ r: new Raster(4), x: 0, y: 0 }, res);
  ops.g.drop('textwarp'); return out;
}

/* ---------- 경로 ----------
   path = { closed, pts: [[x, y, 들어오는 손잡이 x, y, 나가는 손잡이 x, y], ...] } */
const corner = (x, y) => [x, y, x, y, x, y];
export function trace(g, paths) {
  for (const p of paths) {
    if (!p.pts.length) continue;
    const n = p.pts.length; g.moveTo(p.pts[0][0], p.pts[0][1]);
    for (let i = 1; i < n + (p.closed ? 1 : 0); i++) {
      const a = p.pts[i - 1], b = p.pts[i % n];
      if (a[4] === a[0] && a[5] === a[1] && b[2] === b[0] && b[3] === b[1]) g.lineTo(b[0], b[1]); else g.bezierCurveTo(a[4], a[5], b[2], b[3], b[0], b[1]);
    }
    if (p.closed) g.closePath();
  }
}
export function pathBounds(paths) {      // 손잡이까지 포함해 넉넉하게 잡는다
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of paths) for (let i = 0; i < p.pts.length; i++) {
    const a = p.pts[i], b = p.pts[(i + 1) % p.pts.length]; if (i === p.pts.length - 1 && !p.closed && p.pts.length > 1) { x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); y0 = Math.min(y0, a[1]); y1 = Math.max(y1, a[1]); continue; }
    for (let k = 0; k <= 16; k++) { const t = k / 16, u = 1 - t, c = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t], x = c[0] * a[0] + c[1] * a[4] + c[2] * b[2] + c[3] * b[0], y = c[0] * a[1] + c[1] * a[5] + c[2] * b[3] + c[3] * b[1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  return x1 < x0 ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
export const mapPath = (paths, fn) => paths.map(p => ({ ...p, pts: p.pts.map(a => [...fn(a[0], a[1]), ...fn(a[2], a[3]), ...fn(a[4], a[5])]) }));

const K = .5522847;
export function rectPath(x, y, w, h, r = 0) {
  r = Math.max(0, Math.min(r, w / 2, h / 2)); const X = x + w, Y = y + h;
  if (!r) return [{ closed: true, pts: [corner(x, y), corner(X, y), corner(X, Y), corner(x, Y)] }];
  const c = r * (1 - K);
  return [{ closed: true, pts: [[x, y + r, x, y + r, x, y + c], [x + r, y, x + c, y, x + r, y], [X - r, y, X - r, y, X - c, y], [X, y + r, X, y + c, X, y + r], [X, Y - r, X, Y - r, X, Y - c], [X - r, Y, X - c, Y, X - r, Y], [x + r, Y, x + r, Y, x + c, Y], [x, Y - r, x, Y - c, x, Y - r]] }];
}
export function ellipsePath(x, y, w, h) {
  const a = w / 2, b = h / 2, cx = x + a, cy = y + b;
  return [{ closed: true, pts: [[cx, y, cx - a * K, y, cx + a * K, y], [x + w, cy, x + w, cy - b * K, x + w, cy + b * K], [cx, y + h, cx + a * K, y + h, cx - a * K, y + h], [x, cy, x, cy + b * K, x, cy - b * K]] }];
}
export function polyPath(x, y, w, h, n = 5, star = 0) {
  const pts = [], cx = x + w / 2, cy = y + h / 2, m = star ? n * 2 : n;
  for (let i = 0; i < m; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / m, k = star && i % 2 ? 1 - star : 1; pts.push(corner(cx + Math.cos(a) * w / 2 * k, cy + Math.sin(a) * h / 2 * k)); }
  return [{ closed: true, pts }];
}
export function linePath(x0, y0, x1, y1, width, head = 0) {   // head: 화살촉 크기(선 두께의 배수)
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, u = dx / L, v = dy / L, h = width / 2, H = Math.min(L, head * width), W = head * width * .5, at = (t, s) => corner(x0 + u * t - v * s, y0 + v * t + u * s);
  return [{ closed: true, pts: head ? [at(0, -h), at(L - H, -h), at(L - H, -W), at(L, 0), at(L - H, W), at(L - H, h), at(0, h)] : [at(0, -h), at(L, -h), at(L, h), at(0, h)] }];
}
/** SVG 경로 문자열을 읽는다(M L H V C S Q T A Z) */
export function parsePath(d) {
  const tk = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) || [], out = []; let i = 0, c = '', x = 0, y = 0, sx = 0, sy = 0, px = 0, py = 0, cur = null, prev = '';
  const n = () => +tk[i++], add = (x1, y1, x2, y2, X, Y) => { const a = cur.pts.at(-1); a[4] = x1; a[5] = y1; cur.pts.push([X, Y, x2, y2, X, Y]); px = x2; py = y2; x = X; y = Y; };
  while (i < tk.length) {
    if (/[a-zA-Z]/.test(tk[i])) c = tk[i++]; const R = c === c.toLowerCase(), C = c.toUpperCase(), ox = R ? x : 0, oy = R ? y : 0;
    if (C === 'M') { x = ox + n(); y = oy + n(); sx = x; sy = y; cur = { closed: false, pts: [corner(x, y)] }; out.push(cur); c = R ? 'l' : 'L'; }
    else if (C === 'L' || C === 'H' || C === 'V') { const X = C === 'V' ? x : ox + n(), Y = C === 'H' ? y : oy + n(); add(x, y, X, Y, X, Y); }
    else if (C === 'C') { const a = [n(), n(), n(), n(), n(), n()]; add(a[0] + ox, a[1] + oy, a[2] + ox, a[3] + oy, a[4] + ox, a[5] + oy); }
    else if (C === 'S') { const a = [n(), n(), n(), n()], s = 'CS'.includes(prev); add(s ? 2 * x - px : x, s ? 2 * y - py : y, a[0] + ox, a[1] + oy, a[2] + ox, a[3] + oy); }
    else if (C === 'Q' || C === 'T') { let qx, qy; if (C === 'Q') { qx = ox + n(); qy = oy + n(); } else { qx = 'QT'.includes(prev) ? 2 * x - px : x; qy = 'QT'.includes(prev) ? 2 * y - py : y; } const X = ox + n(), Y = oy + n(); add(x + (qx - x) * 2 / 3, y + (qy - y) * 2 / 3, X + (qx - X) * 2 / 3, Y + (qy - Y) * 2 / 3, X, Y); px = qx; py = qy; }
    else if (C === 'A') { let rx = n(), ry = n(); const ph = n() * Math.PI / 180, fa = n(), fs = n(), X = ox + n(), Y = oy + n(); arc(x, y, rx, ry, ph, fa, fs, X, Y, add); }
    else if (C === 'Z') { cur.closed = true; const a = cur.pts[0], b = cur.pts.at(-1); if (cur.pts.length > 1 && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1e-6) { a[2] = b[2]; a[3] = b[3]; cur.pts.pop(); } x = sx; y = sy; }
    else i++;
    prev = C;
  }
  return out;
}
function arc(x0, y0, rx, ry, ph, fa, fs, x, y, add) {
  const c = Math.cos(ph), s = Math.sin(ph), dx = (x0 - x) / 2, dy = (y0 - y) / 2, a = c * dx + s * dy, b = c * dy - s * dx; let k = a * a / rx / rx + b * b / ry / ry;
  if (k > 1) { rx *= Math.sqrt(k); ry *= Math.sqrt(k); k = 1; }
  const q = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, (1 - k) / k)), u = q * rx * b / ry, v = -q * ry * a / rx, cx = c * u - s * v + (x0 + x) / 2, cy = s * u + c * v + (y0 + y) / 2;
  const t0 = Math.atan2((b - v) / ry, (a - u) / rx); let dt = Math.atan2((-b - v) / ry, (-a - u) / rx) - t0; if (fs && dt < 0) dt += 2 * Math.PI; if (!fs && dt > 0) dt -= 2 * Math.PI;
  const m = Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-6), h = dt / m, w = 4 / 3 * Math.tan(h / 4), P = (p, r) => [cx + c * p * rx - s * r * ry, cy + s * p * rx + c * r * ry];
  for (let i = 0; i < m; i++) { const A = t0 + i * h, B = A + h, p1 = P(Math.cos(A) - w * Math.sin(A), Math.sin(A) + w * Math.cos(A)), p2 = P(Math.cos(B) + w * Math.sin(B), Math.sin(B) - w * Math.cos(B)), p = i === m - 1 ? [x, y] : P(Math.cos(B), Math.sin(B)); add(...p1, ...p2, ...p); }
}
export const toSvg = paths => paths.map(p => p.pts.map((a, i) => i ? `C${p.pts[i - 1][4]} ${p.pts[i - 1][5]} ${a[2]} ${a[3]} ${a[0]} ${a[1]}` : `M${a[0]} ${a[1]}`).join('') + (p.closed ? `C${p.pts.at(-1)[4]} ${p.pts.at(-1)[5]} ${p.pts[0][2]} ${p.pts[0][3]} ${p.pts[0][0]} ${p.pts[0][1]}Z` : '')).join('');

/** 직접 그린 사용자 모양 모음(0~100 좌표) */
export const SHAPES = [
  ['heart', '하트', 'M50 91C22 70 4 53 4 32C4 16 16 6 29 6C38 6 46 11 50 20C54 11 62 6 71 6C84 6 96 16 96 32C96 53 78 70 50 91Z'],
  ['bubble', '말풍선', 'M14 8H86A12 12 0 0 1 98 20V62A12 12 0 0 1 86 74H46L24 94V74H14A12 12 0 0 1 2 62V20A12 12 0 0 1 14 8Z'],
  ['drop', '물방울', 'M50 3C66 28 84 46 84 64A34 34 0 0 1 16 64C16 46 34 28 50 3Z'],
  ['check', '체크', 'M6 54L20 40L40 60L80 18L94 32L40 88Z'],
  ['cross', '십자', 'M36 4H64V36H96V64H64V96H36V64H4V36H36Z'],
  ['arrow', '화살표', 'M4 38H56V14L96 50L56 86V62H4Z'],
  ['chevron', '꺾쇠', 'M24 4H50L82 50L50 96H24L56 50Z'],
  ['moon', '초승달', 'M66 6A46 46 0 1 0 94 74A38 38 0 0 1 66 6Z'],
  ['cloud', '구름', 'M26 82A22 22 0 0 1 22 38A28 28 0 0 1 74 30A26 26 0 0 1 76 82Z'],
  ['bolt', '번개', 'M58 2L16 56H44L36 98L84 40H54Z'],
  ['leaf', '잎', 'M8 92C4 40 34 8 94 6C96 62 62 92 22 84Z'],
  ['ring', '고리', 'M50 4A46 46 0 1 0 50 96A46 46 0 1 0 50 4ZM50 26A24 24 0 1 1 50 74A24 24 0 1 1 50 26Z'],
  ['burst', '반짝임', 'M50 2C54 32 68 46 98 50C68 54 54 68 50 98C46 68 32 54 2 50C32 46 46 32 50 2Z'],
  ['tag', '이름표', 'M4 12H50L96 58A6 6 0 0 1 96 66L66 96A6 6 0 0 1 58 96L4 42ZM22 22A8 8 0 1 0 22 38A8 8 0 1 0 22 22Z'],
];
export function customPath(id, x, y, w, h) {
  const p = parsePath((SHAPES.find(s => s[0] === id) || SHAPES[0])[2]), b = pathBounds(p);
  return mapPath(p, (u, v) => [x + (u - b.x) / b.w * w, y + (v - b.y) / b.h * h]);
}

export function renderShape(s) {
  const b = pathBounds(s.paths); if (!b) return new Raster(4);
  const st = s.stroke && s.stroke.width > 0 ? s.stroke : null, m = st ? st.width * (st.pos === 'out' ? 1 : st.pos === 'in' ? 0 : .5) * (st.join === 'miter' ? 3 : 1.05) + 2 : 2, rule = s.rule || 'evenodd';
  const flat = !st && s.fill?.kind === 'solid' ? s.fill.color : st && !s.fill ? st.color : null;
  return canvasRaster(growRect(b, m), g => {
    g.beginPath(); trace(g, s.paths);
    if (s.fill) { g.fillStyle = paintOf(g, s.fill, b); g.fill(rule); }
    if (!st) return;
    const line = (c, w) => { c.lineWidth = w; c.strokeStyle = st.color; c.lineCap = st.cap || 'butt'; c.lineJoin = st.join || 'miter'; c.setLineDash((st.dash || []).map(v => v * st.width)); c.stroke(); };
    if ((st.pos || 'mid') === 'mid') return line(g, st.width);
    const t = g.getTransform(), o = new OffscreenCanvas(g.canvas.width, g.canvas.height), q = o.getContext('2d');   // 안쪽·바깥쪽 획은 두 배로 그린 뒤 필요 없는 쪽을 지운다
    q.setTransform(t); q.beginPath(); trace(q, s.paths); if (st.pos === 'in') q.clip(rule); line(q, st.width * 2);
    if (st.pos === 'out') { q.globalCompositeOperation = 'destination-out'; q.fill(rule); }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(o, 0, 0); g.restore();
  }, flat);
}
function paintOf(g, f, b) {
  if (f.kind !== 'gradient') return f.color;
  const a = (f.angle ?? 90) * Math.PI / 180, cx = b.x + b.w / 2, cy = b.y + b.h / 2, R = (Math.abs(Math.cos(a)) * b.w + Math.abs(Math.sin(a)) * b.h) / 2, dx = Math.cos(a) * R, dy = -Math.sin(a) * R;
  const q = f.style === 'radial' ? g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(b.w, b.h) / 2) : g.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  for (const [t, c, o = 1] of f.stops) { const [r, gg, bb] = hexToRgb(c); q.addColorStop(f.reverse ? 1 - t : t, `rgba(${r},${gg},${bb},${o})`); }
  return q;
}
/** geo(네모, 원 같은 원래 모양 정보)로 경로를 다시 만든다 */
export function geoPath(g) {
  switch (g.kind) {
    case 'ellipse': return ellipsePath(g.x, g.y, g.w, g.h);
    case 'poly': return polyPath(g.x, g.y, g.w, g.h, g.sides || 5, g.star || 0);
    case 'line': return linePath(g.x, g.y, g.x2, g.y2, g.width || 4, g.head || 0);
    case 'custom': return customPath(g.shape, g.x, g.y, g.w, g.h);
  }
  return rectPath(g.x, g.y, g.w, g.h, g.r || 0);
}

/** 글자·모양 레이어의 픽셀을 다시 만든다 */
export function redraw(L, ops) {
  if (L.type === 'text') return { ...L, r: renderText(L.text, ops) };
  if (L.type === 'shape') return { ...L, r: renderShape(L.shape) };
  return L;
}
/** 문서 좌표 변형 T(행렬)를 값에 반영한다. 원근 변형이면 null을 돌려줘 픽셀로 바꾸게 한다 */
export function transformVector(L, T, ops) {
  const [a, b, c, d, e, f, g, h] = T; if (Math.abs(g) > 1e-9 || Math.abs(h) > 1e-9) return null;
  const at = (x, y) => [a * (x + L.x) + b * (y + L.y) + c - L.x, d * (x + L.x) + e * (y + L.y) + f - L.y];
  if (L.type === 'text') {
    const t = L.text, m = t.m, p = at(t.x, t.y); let M = [a * m[0] + b * m[1], d * m[0] + e * m[1], a * m[2] + b * m[3], d * m[2] + e * m[3]], n = { ...t, x: p[0], y: p[1] };
    const s = Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2]));   // 고르게 커진 만큼은 글자 크기로 바꾼다
    if (s > 1e-4) { M = M.map(v => v / s); n.size = t.size * s; if (n.box) n.box = { w: n.box.w * s, h: n.box.h * s }; }
    n.m = M.map(v => Math.abs(v) < 1e-9 ? 0 : v); return redraw({ ...L, text: n }, ops);
  }
  const s = L.shape, k = Math.sqrt(Math.abs(a * e - b * d)), flat = Math.abs(b) < 1e-9 && Math.abs(d) < 1e-9 && a > 0 && e > 0, g0 = s.geo;
  const geo = g0 && flat && g0.kind !== 'line' && (g0.kind !== 'rect' || !g0.r || Math.abs(a - e) < 1e-6) ? (() => { const [x, y] = at(g0.x, g0.y); return { ...g0, x, y, w: g0.w * a, h: g0.h * e, ...(g0.r ? { r: g0.r * a } : {}) }; })() : null;
  return redraw({ ...L, shape: { ...s, geo, paths: geo ? geoPath(geo) : mapPath(s.paths, at), stroke: s.stroke && { ...s.stroke, width: s.stroke.width * k } } }, ops);
}
/** 경로를 선택 영역 계산에 쓰는 그리기 함수로 */
export const pathDraw = paths => g => trace(g, paths);
export const clampRect = interRect;
