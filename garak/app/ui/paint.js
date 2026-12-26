// 캔버스 그리기 도구: 테마 색, 색 섞기, 자리 맞춤, 눈금, 파형과 음 그림

import { notesOf } from '../engine/compile.js';
import { mapOf, span, isDrum } from '../model/project.js';
import { srcAt } from '../commands.js';
import { SR } from '../music/time.js';

/** CSS 변수의 색을 캔버스에서도 쓴다 */
export const C = {};
export function readColors() { const s = getComputedStyle(document.documentElement); for (const k of ['board', 'lane', 'lane2', 'grid1', 'grid2', 'grid3', 'bar', 'panel', 'raised', 'well', 'ink', 'soft', 'muted', 'line', 'edge', 'hover', 'track', 'me', 'claude', 'gpt', 'pick', 'rec', 'solo', 'cyc', 'head', 'good', 'warn']) C[k] = s.getPropertyValue('--' + k).trim(); C.dark = document.documentElement.dataset.theme !== 'light'; }
const cache = new Map(), rgb = h => { let c = cache.get(h); if (!c) { const s = h.replace('#', ''), q = s.length === 3 ? [...s].map(x => x + x).join('') : s; c = [0, 2, 4].map(i => parseInt(q.slice(i, i + 2), 16)); cache.set(h, c); } return c; };
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join()})`; };
export const alpha = (a, t) => `rgba(${rgb(a).join()},${t})`;
export const FONT = '"Pretendard Variable",-apple-system,"Apple SD Gothic Neo",sans-serif';
export const font = (g, px, w = 500) => { g.font = `${w} ${px}px ${FONT}`; };
export const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, Math.max(0, w), Math.max(0, h), r); };

/** 화면 배율에 맞춰 캔버스 크기를 잡는다 */
export function fit(cv, w, h) { const d = devicePixelRatio || 1, W = Math.round(w * d), H = Math.round(h * d); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.width = w + 'px'; cv.style.height = h + 'px'; } const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); return g; }

/* ── 자리 맞춤 ── */
export const SNAPS = [['smart', '알아서'], ['bar', '마디'], ['1', '박(1/4)'], ['.5', '1/8'], ['.25', '1/16'], ['.125', '1/32'], ['.3333333', '1/8 셋잇단'], ['.1666667', '1/16 셋잇단'], ['off', '끔']];
/** 지금 배율에서 쓸 칸(박) */
export function gridOf(app, zx, b = 0, snap = app.prefs.snap) { const bar = app.map.barLen(b); if (snap === 'bar') return bar; if (snap === 'off') return 0; if (snap !== 'smart') return +snap; for (const q of [.0625, .125, .25, .5, 1]) if (q * zx >= 13) return q; return bar * (zx * bar >= 14 ? 1 : 4); }
export function snapTo(app, b, zx, o = {}) { const q = o.grid ?? gridOf(app, zx, b); if (!q || o.free) return b; const s = app.map.barStart(Math.max(0, b)), v = s + Math.round((b - s) / q) * q; return Math.max(0, Math.round(v * 1e6) / 1e6); }

/** 눈금 세로줄. top~bottom 사이에 마디, 박, 칸을 다른 세기로 긋는다 */
export function vgrid(g, app, zx, x0, w, top, bottom, o = {}) {
  const m = app.map, a = Math.max(0, x0 / zx), z = (x0 + w) / zx, L = [[], [], []]; let b = m.barStart(a), n = 0; const bar = m.barLen(b), skip = bar * zx < 9 ? Math.ceil(9 / (bar * zx) / 4) * 4 : 1;
  while (b < z && n++ < 4000) { const s = m.sigAt(b), k = Math.round((b - s.b) / s.len) + s.bar; if (k % skip === 0) L[0].push(b); if (s.beat * zx >= 7) for (let q = 1; q < s.n; q++) L[1].push(b + q * s.beat); const sub = o.sub ?? (zx >= 160 ? .0625 : zx >= 80 ? .125 : zx >= 36 ? .25 : zx >= 18 ? .5 : 0); if (sub && sub * zx >= 5) for (let q = sub; q < s.len - 1e-6; q += sub) if (Math.abs(q / s.beat - Math.round(q / s.beat)) > 1e-4) L[2].push(b + q); b += s.len; }
  [C.grid3, C.grid2, C.grid1].forEach((c, i) => { const l = L[2 - i]; if (!l.length) return; g.fillStyle = c; for (const q of l) g.fillRect(Math.round(q * zx - x0), top, 1, bottom - top); });
}

/* ── 조각 속 그림 ── */
/** 파형. rect 안에 [a,b](조각 안의 박)를 그린다 */
export function wavePic(g, app, r, P, x, y, w, h, color, clipL = -1e9, clipR = 1e9, full = false) {
  const seg = r.comp?.length && r.takes ? r.comp : [{ e: 1e9, k: -1 }], m = mapOf(P), sec = m.sec(r.b + r.len) - m.sec(r.b), k = sec / Math.max(1, w), A = app.assets, gain = Math.pow(10, (r.g || 0) / 20); let s0 = 0; g.fillStyle = color;
  for (const c of seg) { const T = c.k >= 0 ? r.takes[c.k] : { a: r.a, off: 0 }, s1 = Math.min(sec, c.e); if (!T || s1 <= s0) continue; const W = A.wave(T.a, r, P); if (!W) { s0 = s1; continue; } const pk = A.peaks(W.key); if (!pk) { s0 = s1; continue; } const o = W.map((T.off || 0) + (r.off || 0)), X0 = Math.max(clipL, x + s0 / k), X1 = Math.min(clipR, x + s1 / k), n = pk.length > 1 && h > 60 ? 2 : 1, hh = h / n, B = pk.B / SR;
    for (let ch = 0; ch < n; ch++) { const d = pk[ch], e = n === 1 && pk[1], mid = y + hh * (ch + .5), amp = hh * .47 * gain * (full ? 1 : 1); for (let px = Math.floor(X0); px < X1; px++) { const t = o + (px - x) * k, i0 = Math.max(0, Math.floor(t / B)), i1 = Math.max(i0 + 1, Math.ceil((t + k) / B)); if (i0 * 2 >= d.length || t < -B) continue; let lo = 1, hi = -1; for (let i = i0; i < i1 && i * 2 < d.length; i++) { if (d[i * 2] < lo) lo = d[i * 2]; if (d[i * 2 + 1] > hi) hi = d[i * 2 + 1]; if (e) { if (e[i * 2] < lo) lo = e[i * 2]; if (e[i * 2 + 1] > hi) hi = e[i * 2 + 1]; } } if (hi < lo) continue; const a = Math.min(hh / 2, Math.max(.5, hi * amp)), b = Math.min(hh / 2, Math.max(.5, -lo * amp)); g.fillRect(px, mid - a, 1, a + b); } }
    s0 = s1; }
}
/** 음을 작은 막대로 */
export function notePic(g, r, P, x, y, w, h, color, clipL = -1e9, clipR = 1e9) {
  const N = notesOf(r, P); if (!N.length) return; let lo = 127, hi = 0; for (const n of N) { if (n.p < lo) lo = n.p; if (n.p > hi) hi = n.p; } const range = Math.max(12, hi - lo + 1), mid = (hi + lo) / 2, k = w / r.len, u = Math.max(1.4, Math.min(5, h / range)); g.fillStyle = color; for (const n of N) { if (n.m) continue; const X = x + n.b * k, W = Math.max(1.5, n.l * k - .8); if (X > clipR || X + W < clipL) continue; g.globalAlpha = .5 + n.v / 254; g.fillRect(X, y + h / 2 - (n.p - mid) / range * (h - u) - u / 2, W, u); } g.globalAlpha = 1;
}
export { mapOf, span, isDrum, srcAt };
/** 데시벨 ↔ 페이더 자리(0~1). 0 dB 근처를 넓게 쓴다 */
export const fader = { to: db => db <= -90 ? 0 : db >= 0 ? .75 + db / 6 * .25 : db >= -12 ? .5 + (db + 12) / 12 * .25 : db >= -30 ? .25 + (db + 30) / 18 * .25 : Math.max(0, .25 * (db + 72) / 42), from: t => t <= .003 ? -96 : t >= .75 ? (t - .75) / .25 * 6 : t >= .5 ? -12 + (t - .5) / .25 * 12 : t >= .25 ? -30 + (t - .25) / .25 * 18 : -72 + t / .25 * 42 };
export const dbText = v => v <= -90 ? '-∞' : (v > 0 ? '+' : '') + (Math.round(v * 10) / 10);
