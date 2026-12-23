// 선택 영역. 1채널 Raster(0~255)와 경계 사각형으로 다룬다. 좌표는 문서 기준이다.

import { Raster, interRect, unionRect, growRect, outRect } from './tiles.js';

export function makeSel(r) {
  const b = r.bounds();
  return b ? { r, b } : null;
}
export const selFrom = (data, w, h, x = 0, y = 0) => makeSel(Raster.fromData(data, w, h, 1, x, y));
export const selAll = (w, h) => selFrom(new Uint8ClampedArray(w * h).fill(255), w, h);

/** 경로를 그려 넣는 방식으로 선택 영역을 만든다(가장자리가 매끄럽다) */
export function selPath(W, H, draw, { aa = true } = {}, box = { x: 0, y: 0, w: W, h: H }) {
  const b = interRect(outRect(growRect(box, 1)), { x: 0, y: 0, w: W, h: H });
  if (!b) return null;
  const c = new OffscreenCanvas(b.w, b.h), g = c.getContext('2d', { willReadFrequently: true });
  g.translate(-b.x, -b.y); g.fillStyle = '#fff'; g.beginPath(); draw(g); g.fill('evenodd');
  const d = g.getImageData(0, 0, b.w, b.h).data, out = new Uint8ClampedArray(b.w * b.h);
  for (let i = 0; i < out.length; i++) out[i] = aa ? d[i * 4 + 3] : d[i * 4 + 3] >= 128 ? 255 : 0;
  return selFrom(out, b.w, b.h, b.x, b.y);
}
export function selRect(W, H, r) {
  const x0 = Math.max(0, Math.round(r.x)), y0 = Math.max(0, Math.round(r.y)), x1 = Math.min(W, Math.round(r.x + r.w)), y1 = Math.min(H, Math.round(r.y + r.h));
  if (x1 <= x0 || y1 <= y0) return null;
  return selFrom(new Uint8ClampedArray((x1 - x0) * (y1 - y0)).fill(255), x1 - x0, y1 - y0, x0, y0);
}
export const selEllipse = (W, H, r, o) => selPath(W, H, g => g.ellipse(r.x + r.w / 2, r.y + r.h / 2, Math.abs(r.w / 2), Math.abs(r.h / 2), 0, 0, 7), o, r);
export function selPolygon(W, H, pts, o) {
  if (pts.length < 3) return null;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys);
  return selPath(W, H, g => { pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); }, o, { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y });
}

/** op: new | add | sub | inter */
export function combine(a, b, op) {
  if (op === 'new' || (!a && op === 'add')) return b;
  if (!b) return op === 'inter' ? null : a;
  if (!a) return null;
  const box = op === 'add' ? unionRect(a.b, b.b) : op === 'sub' ? a.b : interRect(a.b, b.b);
  if (!box) return null;
  const A = a.r.read(box.x, box.y, box.w, box.h), B = b.r.read(box.x, box.y, box.w, box.h);
  if (op === 'add') for (let i = 0; i < A.length; i++) A[i] = Math.max(A[i], B[i]);
  else if (op === 'sub') for (let i = 0; i < A.length; i++) A[i] = Math.min(A[i], 255 - B[i]);
  else for (let i = 0; i < A.length; i++) A[i] = Math.min(A[i], B[i]);
  return selFrom(A, box.w, box.h, box.x, box.y);
}
export function invertSel(s, W, H) {
  if (!s) return selAll(W, H);
  const d = s.r.read(0, 0, W, H);
  for (let i = 0; i < d.length; i++) d[i] = 255 - d[i];
  return selFrom(d, W, H);
}

/* ---------- 배열 단위 계산 ---------- */
export function blurGray(d, w, h, sigma) {
  if (sigma < .3) return d;
  const r = Math.max(1, Math.round(Math.sqrt(sigma * sigma * 12 / 3 + 1) / 2 - .5)); // 상자 흐림 세 번 = 가우시안에 가깝다
  let a = Float32Array.from(d), b = new Float32Array(d.length);
  const pass = (s, t, W, H) => {
    const k = 1 / (2 * r + 1);
    for (let y = 0; y < H; y++) {
      let sum = 0; const o = y * W;
      for (let i = -r; i <= r; i++) sum += s[o + Math.max(0, Math.min(W - 1, i))];
      for (let x = 0; x < W; x++) { t[x * H + y] = sum * k; sum += s[o + Math.min(W - 1, x + r + 1)] - s[o + Math.max(0, x - r)]; }
    }
  };
  for (let i = 0; i < 3; i++) { pass(a, b, w, h); pass(b, a, h, w); }
  const out = new Uint8ClampedArray(d.length);
  for (let i = 0; i < out.length; i++) out[i] = a[i];
  return out;
}

/** 값이 128 이상인 곳까지의 거리(px). 정확한 유클리드 거리 */
export function distanceTo(d, w, h, test) {
  const INF = 1e12, f = new Float64Array(w * h), m = Math.max(w, h), v = new Int32Array(m), z = new Float64Array(m + 1), g = new Float64Array(m), o = new Float64Array(m);
  for (let i = 0; i < f.length; i++) f[i] = test(d[i]) ? 0 : INF;
  const line = n => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = ((g[q] + q * q) - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((g[q] + q * q) - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; o[q] = (q - v[k]) * (q - v[k]) + g[v[k]]; }
  };
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) g[y] = f[y * w + x]; line(h); for (let y = 0; y < h; y++) f[y * w + x] = o[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) g[x] = f[y * w + x]; line(w); for (let x = 0; x < w; x++) f[y * w + x] = o[x]; }
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(f[i]);
  return out;
}

export function feather(s, px, W, H) {
  if (!s || px <= 0) return s;
  const b = interRect(growRect(s.b, Math.ceil(px * 2.5)), { x: 0, y: 0, w: W, h: H });
  // 캔버스 가장자리에 닿은 쪽은 흐려지지 않게 한다
  return selFrom(blurGray(s.r.read(b.x, b.y, b.w, b.h), b.w, b.h, px), b.w, b.h, b.x, b.y);
}
/** px가 양수면 넓히고 음수면 좁힌다 */
export function resizeSel(s, px, W, H) {
  if (!s || !px) return s;
  const m = Math.ceil(Math.abs(px)) + 2, b = interRect(growRect(s.b, m), { x: 0, y: 0, w: W, h: H });
  const d = s.r.read(b.x, b.y, b.w, b.h), dist = px > 0 ? distanceTo(d, b.w, b.h, v => v >= 128) : distanceTo(d, b.w, b.h, v => v < 128);
  const out = new Uint8ClampedArray(d.length);
  for (let i = 0; i < out.length; i++) out[i] = px > 0 ? 255 * Math.max(0, Math.min(1, px - dist[i] + 1)) : 255 * Math.max(0, Math.min(1, dist[i] + px + (d[i] >= 128 ? 0 : -1)));
  if (px > 0) for (let i = 0; i < out.length; i++) out[i] = Math.max(out[i], d[i]);
  return selFrom(out, b.w, b.h, b.x, b.y);
}
export function borderSel(s, px, W, H) {
  const a = resizeSel(s, px / 2, W, H), b = resizeSel(s, -px / 2, W, H);
  return b ? combine(a, b, 'sub') : a;
}
export function smoothSel(s, px, W, H) {
  const f = feather(s, px, W, H); if (!f) return null;
  const { x, y, w, h } = f.b, d = f.r.read(x, y, w, h);
  for (let i = 0; i < d.length; i++) d[i] = Math.max(0, Math.min(255, (d[i] - 128) * 6 + 128));
  return selFrom(d, w, h, x, y);
}

/* ---------- 색으로 고르기 ---------- */
/** 마법봉: (x,y)와 비슷한 색을 고른다. img는 w×h RGBA */
export function wand(img, w, h, x, y, tol, contiguous = true, aa = true) {
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return null;
  const j = (y * w + x) * 4, r = img[j], g = img[j + 1], b = img[j + 2], a = img[j + 3], out = new Uint8ClampedArray(w * h);
  const hit = i => { const k = i * 4, q = img[k + 3]; if (a === 0 || q === 0) return a === q; return Math.abs(img[k] - r) <= tol && Math.abs(img[k + 1] - g) <= tol && Math.abs(img[k + 2] - b) <= tol && Math.abs(q - a) <= tol; };
  if (!contiguous) { for (let i = 0; i < out.length; i++) if (hit(i)) out[i] = 255; }
  else {
    const st = [y * w + x];
    while (st.length) {                  // 한 줄씩 채워 나간다
      let i = st.pop(); if (out[i]) continue;
      const row = i - i % w; let l = i, q = i;
      while (l > row && !out[l - 1] && hit(l - 1)) l--;
      while (q < row + w - 1 && !out[q + 1] && hit(q + 1)) q++;
      let up = false, dn = false;
      for (let k = l; k <= q; k++) {
        out[k] = 255;
        if (row > 0) { const u = k - w, v = !out[u] && hit(u); if (v && !up) st.push(u); up = v; }
        if (row < w * (h - 1)) { const u = k + w, v = !out[u] && hit(u); if (v && !dn) st.push(u); dn = v; }
      }
    }
  }
  return aa ? softEdge(out, w, h) : out;
}
function softEdge(m, w, h) {             // 경계 픽셀에만 중간값을 준다
  const o = m.slice();
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, v = m[i];
    if (m[i - 1] !== v || m[i + 1] !== v || m[i - w] !== v || m[i + w] !== v)
      o[i] = (m[i - w - 1] + 2 * m[i - w] + m[i - w + 1] + 2 * m[i - 1] + 4 * v + 2 * m[i + 1] + m[i + w - 1] + 2 * m[i + w] + m[i + w + 1]) / 16;
  }
  return o;
}
/** 색 범위: 기준 색들과의 거리에 따라 부드럽게 고른다 */
export function colorRange(img, w, h, colors, fuzz) {
  const out = new Uint8ClampedArray(w * h), F = Math.max(1, fuzz);
  for (let i = 0, k = 0; i < out.length; i++, k += 4) {
    let m = 1e9;
    for (const [r, g, b] of colors) { const x = img[k] - r, y = img[k + 1] - g, z = img[k + 2] - b, d = Math.sqrt(.3 * x * x + .59 * y * y + .11 * z * z); if (d < m) m = d; }
    out[i] = 255 * Math.max(0, Math.min(1, 1.5 - m / F)) * (img[k + 3] / 255);
  }
  return out;
}
/** 밝기 구간: shadows | mids | highlights */
export function toneRange(img, w, h, kind) {
  const out = new Uint8ClampedArray(w * h), ss = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
  for (let i = 0, k = 0; i < out.length; i++, k += 4) {
    const l = (.3 * img[k] + .59 * img[k + 1] + .11 * img[k + 2]) / 255;
    const v = kind === 'shadows' ? 1 - ss(.2, .45, l) : kind === 'highlights' ? ss(.55, .8, l) : ss(.2, .4, l) * (1 - ss(.6, .8, l));
    out[i] = v * img[k + 3];
  }
  return out;
}

/** 빠른 선택 붓: 붓 아래 색들과 비슷하고 윤곽을 넘지 않는 곳으로 번진다 */
export function growFrom(img, w, h, cx, cy, r, reach = 2.6) {
  const R = Math.ceil(r * reach), x0 = Math.max(0, Math.floor(cx - R)), y0 = Math.max(0, Math.floor(cy - R)), x1 = Math.min(w, Math.ceil(cx + R)), y1 = Math.min(h, Math.ceil(cy + R));
  const W = x1 - x0, H = y1 - y0; if (W <= 0 || H <= 0) return null;
  let n = 0; const m = [0, 0, 0], v = [0, 0, 0], seeds = [];
  const step = Math.max(1, Math.floor(r / 12));
  for (let y = Math.max(y0, Math.floor(cy - r)); y < Math.min(y1, cy + r); y += step) for (let x = Math.max(x0, Math.floor(cx - r)); x < Math.min(x1, cx + r); x += step) {
    if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
    const k = (y * w + x) * 4; n++; seeds.push([x, y]);
    for (let c = 0; c < 3; c++) { const q = img[k + c]; m[c] += q; v[c] += q * q; }
  }
  if (!n) return null;
  let sd = 0; for (let c = 0; c < 3; c++) { m[c] /= n; sd += Math.max(0, v[c] / n - m[c] * m[c]); }
  const tol = Math.min(70, 14 + 2.1 * Math.sqrt(sd / 3)), edge = 26 + Math.sqrt(sd / 3) * .9, out = new Uint8ClampedArray(W * H), q = [];
  const ok = (k, p) => {
    const a = img[k] - m[0], b = img[k + 1] - m[1], c = img[k + 2] - m[2]; if (Math.sqrt((a * a + b * b + c * c) / 3) > tol) return false;
    return Math.abs(img[k] - img[p]) + Math.abs(img[k + 1] - img[p + 1]) + Math.abs(img[k + 2] - img[p + 2]) < edge * 3 * .55;
  };
  for (const [x, y] of seeds) { const i = (y - y0) * W + x - x0; if (!out[i] && ok((y * w + x) * 4, (y * w + x) * 4)) { out[i] = 255; q.push(i); } }
  while (q.length) {
    const i = q.pop(), x = i % W, y = (i - x) / W, k = ((y + y0) * w + x + x0) * 4;
    if (x > 0 && !out[i - 1] && ok(k - 4, k)) { out[i - 1] = 255; q.push(i - 1); }
    if (x < W - 1 && !out[i + 1] && ok(k + 4, k)) { out[i + 1] = 255; q.push(i + 1); }
    if (y > 0 && !out[i - W] && ok(k - w * 4, k)) { out[i - W] = 255; q.push(i - W); }
    if (y < H - 1 && !out[i + W] && ok(k + w * 4, k)) { out[i + W] = 255; q.push(i + W); }
  }
  // 작은 구멍을 메운다
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!out[i] && out[i - 1] + out[i + 1] + out[i - W] + out[i + W] >= 765) out[i] = 255; }
  return { d: out, x: x0, y: y0, w: W, h: H };
}

/** 가이드 필터: 거친 마스크의 가장자리를 사진의 윤곽에 맞춘다 */
export function guidedRefine(mask, img, w, h, r = 8, eps = 1e-3) {
  const n = w * h, I = new Float32Array(n), p = new Float32Array(n);
  for (let i = 0, k = 0; i < n; i++, k += 4) { I[i] = (.3 * img[k] + .59 * img[k + 1] + .11 * img[k + 2]) / 255; p[i] = mask[i] / 255; }
  const box = s => {
    const t = new Float32Array(n), o = new Float32Array(n);
    for (let y = 0; y < h; y++) { let a = 0; for (let x = -r; x < w; x++) { if (x + r < w) a += s[y * w + x + r]; if (x - r - 1 >= 0) a -= s[y * w + x - r - 1]; if (x >= 0) t[y * w + x] = a / (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1); } }
    for (let x = 0; x < w; x++) { let a = 0; for (let y = -r; y < h; y++) { if (y + r < h) a += t[(y + r) * w + x]; if (y - r - 1 >= 0) a -= t[(y - r - 1) * w + x]; if (y >= 0) o[y * w + x] = a / (Math.min(h - 1, y + r) - Math.max(0, y - r) + 1); } }
    return o;
  };
  const mul = (a, b) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = a[i] * b[i]; return o; };
  const mI = box(I), mp = box(p), cII = box(mul(I, I)), cIp = box(mul(I, p)), a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { a[i] = (cIp[i] - mI[i] * mp[i]) / (cII[i] - mI[i] * mI[i] + eps); b[i] = mp[i] - a[i] * mI[i]; }
  const ma = box(a), mb = box(b), out = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) out[i] = 255 * Math.max(0, Math.min(1, (ma[i] * I[i] + mb[i] - .5) * 1.5 + .5));
  return out;
}
