// 손떨림 보정. 이웃한 두 화면 사이에 카메라가 얼마나 움직였는지(옮김, 돌림, 크기) 재고, 이어 붙인 길을 매끄럽게 만든 뒤 그 차이만큼 화면을 되돌린다.
// 재는 법: 작게 줄인 회색 그림에서 무늬가 뚜렷한 점을 골라, 앞 화면의 점이 다음 화면의 어디로 갔는지 거친 그림부터 고운 그림까지 차례로 맞춘다.
// 혼자 다르게 움직이는 점(지나가는 사람)은 무게를 줄여서 배경의 움직임만 남긴다.

import { mat } from '../model/pose.js';
import { SEC } from '../model/time.js';

/* ---------- 두 화면 사이의 움직임 재기 ---------- */
const LV = 4, CELL = [4, 3, 2, 1], PASS = [5, 5, 6, 8];
/** 재는 데 쓸 그림 크기. 네 번 반으로 줄일 수 있게 8의 배수로 맞춘다 */
export const grid = (w, h) => { const k = 320 / Math.max(w, h); return [Math.max(32, Math.round(w * k / 8) * 8), Math.max(32, Math.round(h * k / 8) * 8)]; };
/** 회색 그림(0~255)으로 거친 그림들을 만든다 */
export function pyramid(g, w, h) {
  const a = new Float32Array(w * h), b = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; a[i] = (g[x ? i - 1 : i] + 2 * g[i] + g[x < w - 1 ? i + 1 : i]) * .25; } for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; b[i] = (a[y ? i - w : i] + 2 * a[i] + a[y < h - 1 ? i + w : i]) * .25; }
  const L = [{ w, h, d: b }]; for (let l = 1; l < LV; l++) { const p = L[l - 1], W = p.w >> 1, H = p.h >> 1, d = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 2 * y * p.w + 2 * x; d[y * W + x] = (p.d[i] + p.d[i + 1] + p.d[i + p.w] + p.d[i + p.w + 1]) * .25; } L.push({ w: W, h: H, d }); } return L;
}
/** 칸마다 무늬가 가장 뚜렷한 점 하나. 점마다 [x, y, 밝기, 그 점이 옮김·크기·돌림에 얼마나 민감한지] */
function points({ w, h, d }, c) {
  const n = Math.ceil(w / c) * Math.ceil(h / c), P = new Float32Array(n * 7), cx = (w - 1) / 2, cy = (h - 1) / 2; let k = 0;
  for (let Y = 1; Y < h - 1; Y += c) for (let X = 1; X < w - 1; X += c) { let best = 4, bi = -1, bx = 0, by = 0; for (let y = Y; y < Math.min(h - 1, Y + c); y++) for (let x = X; x < Math.min(w - 1, X + c); x++) { const i = y * w + x, gx = (d[i + 1] - d[i - 1]) * .5, gy = (d[i + w] - d[i - w]) * .5, m = gx * gx + gy * gy; if (m > best) { best = m; bi = i; bx = gx; by = gy; } } if (bi < 0) continue; const x = bi % w - cx, y = (bi / w | 0) - cy; P.set([x, y, d[bi], bx, by, bx * x + by * y, by * x - bx * y], k * 7); k++; } let m = 0, v = 0; for (let i = 0; i < k; i++) m += P[i * 7 + 2]; m /= k || 1; for (let i = 0; i < k; i++) v += Math.abs(P[i * 7 + 2] - m); return { P, n: k, spread: v / (k || 1) };
}
function solve5(H, g) { for (let i = 0; i < 5; i++) { let p = i; for (let r = i + 1; r < 5; r++) if (Math.abs(H[r * 5 + i]) > Math.abs(H[p * 5 + i])) p = r; if (Math.abs(H[p * 5 + i]) < 1e-9) return null; if (p !== i) { for (let c = 0; c < 5; c++) { const t = H[i * 5 + c]; H[i * 5 + c] = H[p * 5 + c]; H[p * 5 + c] = t; } const t = g[i]; g[i] = g[p]; g[p] = t; } for (let r = i + 1; r < 5; r++) { const f = H[r * 5 + i] / H[i * 5 + i]; if (!f) continue; for (let c = i; c < 5; c++) H[r * 5 + c] -= f * H[i * 5 + c]; g[r] -= f * g[i]; } } for (let i = 4; i >= 0; i--) { let s = g[i]; for (let c = i + 1; c < 5; c++) s -= H[i * 5 + c] * g[c]; g[i] = s / H[i * 5 + i]; } return g; }
/** 가장 거친 그림에서 통째로 밀어 보며 대강의 옮김을 찾는다 */
function rough(A, B, bx, by) { const { w, h } = A, mx = Math.round(w * .3), my = Math.round(h * .3); let best = Infinity, r = [0, 0]; const ma = mean(A.d), mb = mean(B.d); for (let dy = -my; dy <= my; dy++) for (let dx = -mx; dx <= mx; dx++) { let s = 0, n = 0; for (let y = Math.max(0, -dy); y < Math.min(h, h - dy); y += 1) for (let x = Math.max(0, -dx); x < Math.min(w, w - dx); x += 1) { const q = A.d[y * w + x] - ma - B.d[(y + dy) * w + x + dx] + mb; s += q < 0 ? -q : q; n++; } s = s / n + Math.hypot(dx - bx, dy - by) * .02; if (s < best) { best = s; r = [dx, dy]; } } return r; }
const mean = d => { let s = 0; for (let i = 0; i < d.length; i++) s += d[i]; return s / d.length; };
/** A에서 B로 가는 움직임 {x, y(아래가 +, 재는 그림의 화소), a(라디안), s(크기의 자연로그), ok}. was는 바로 앞의 움직임 */
export function motion(A, B, was) {
  A.pts ||= A.map((l, i) => points(l, CELL[i])); let ar = 1, ai = 0, bias = 0, [tx, ty] = rough(A[LV - 1], B[LV - 1], (was?.x || 0) / 8, (was?.y || 0) / 8), good = 0, miss = 1; const hist = new Uint32Array(256);
  for (let l = LV - 1; l >= 0; l--) {
    const { P, n } = A.pts[l], { w, h, d } = B[l], cx = (w - 1) / 2, cy = (h - 1) / 2, R = new Float32Array(n); if (n < 24) { if (l) { tx *= 2; ty *= 2; } continue; }
    for (let it = 0; it < PASS[l]; it++) {
      hist.fill(0); let m = 0; for (let k = 0, j = 0; k < n; k++, j += 7) { const x = P[j], y = P[j + 1], u = ar * x - ai * y + tx + cx, v = ai * x + ar * y + ty + cy; if (!(u >= 0 && v >= 0 && u < w - 1 && v < h - 1)) { R[k] = NaN; continue; } const U = u | 0, V = v | 0, f = u - U, g = v - V, i = V * w + U, r = (d[i] * (1 - f) + d[i + 1] * f) * (1 - g) + (d[i + w] * (1 - f) + d[i + w + 1] * f) * g + bias - P[j + 2]; R[k] = r; m++; hist[Math.min(255, Math.abs(r) * 4 | 0)]++; } if (m < 24) return { x: 0, y: 0, a: 0, s: 0, ok: false };
      let half = 0, q = 0; while (q < 255 && (half += hist[q]) < m / 2) q++; miss = q / 4 / Math.max(1, A.pts[l].spread); const c = Math.max(3, (q + 1) / 4 * 1.4826 * (it || l < LV - 1 ? 3.2 : 6)), H = new Float64Array(25), g = new Float64Array(5); let inl = 0;
      for (let k = 0, j = 0; k < n; k++, j += 7) { const r = R[k]; if (!(r < c && r > -c)) continue; let W = 1 - r / c * (r / c); W *= W; if (W > .25) inl++; const a = P[j + 3], b = P[j + 4], e = P[j + 5], f = P[j + 6]; H[0] += W * a * a; H[1] += W * a * b; H[2] += W * a * e; H[3] += W * a * f; H[4] += W * a; H[6] += W * b * b; H[7] += W * b * e; H[8] += W * b * f; H[9] += W * b; H[12] += W * e * e; H[13] += W * e * f; H[14] += W * e; H[18] += W * f * f; H[19] += W * f; H[24] += W; g[0] += W * a * r; g[1] += W * b * r; g[2] += W * e * r; g[3] += W * f * r; g[4] += W * r; }
      for (let r = 1; r < 5; r++) for (let e = 0; e < r; e++) H[r * 5 + e] = H[e * 5 + r]; good = inl / m; const D = solve5(H, g); if (!D) break; const er = 1 + D[2], ei = D[3], z = er * er + ei * ei, nr = (ar * er + ai * ei) / z, ni = (ai * er - ar * ei) / z; ar = nr; ai = ni; tx -= nr * D[0] - ni * D[1]; ty -= ni * D[0] + nr * D[1]; bias -= D[4]; if (Math.abs(D[0]) + Math.abs(D[1]) < .003 && Math.abs(D[2]) + Math.abs(D[3]) < 2e-5) break;
    }
    if (l) { tx *= 2; ty *= 2; }
  }
  const a = Math.atan2(ai, ar), s = Math.log(Math.hypot(ar, ai)), w = A[0].w, h = A[0].h, ok = good > .3 && miss < .55 && Math.abs(tx) < w * .45 && Math.abs(ty) < h * .45 && Math.abs(a) < .5 && Math.abs(s) < .3; return ok ? { x: tx, y: ty, a, s, ok, good, miss } : { x: 0, y: 0, a: 0, s: 0, ok: false, good, miss };
}

/* ---------- 보관함에 적는 모양 ---------- */
// 원본의 [a, b]초에 있는 화면마다 [앞 화면과의 시간(0.1밀리초), 옮김 x, y(너비·높이의 5만분의 1), 돌림, 크기]를 16비트로 적어 글자로 바꾼다
const Q = 5e4, lim = v => Math.max(-32767, Math.min(32767, Math.round(v)));
export function pack(T, M, [w, h]) { const d = new Int16Array(T.length * 5); let at = Math.round(T[0] * 1e4); for (let i = 0; i < T.length; i++) { const t = Math.round(T[i] * 1e4), m = M[i]; d[i * 5] = lim(t - at); at += d[i * 5]; d[i * 5 + 1] = lim(m.x / w * Q); d[i * 5 + 2] = lim(m.y / h * Q); d[i * 5 + 3] = lim(m.a * Q); d[i * 5 + 4] = lim(m.s * Q); } const u = new Uint8Array(d.buffer); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return { t0: Math.round(T[0] * 1e4) / 1e4, n: T.length, d: btoa(s) }; }
const opened = new WeakMap();
/** 적어 둔 것을 풀어 이어 붙인 길로 */
export function unpack(g) {
  let P = opened.get(g); if (P) return P; const s = atob(g.d), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); const d = new Int16Array(u.buffer), n = g.n, t = new Float64Array(n), c = [0, 1, 2, 3].map(() => new Float64Array(n)); let at = Math.round(g.t0 * 1e4), v = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) { at += d[i * 5]; t[i] = at / 1e4; for (let k = 0; k < 4; k++) { if (i) v[k] += d[i * 5 + 1 + k] / Q; c[k][i] = v[k]; } } P = { n, t, c, fps: n > 1 ? (n - 1) / Math.max(1e-3, t[n - 1] - t[0]) : 30 }; opened.set(g, P); return P;
}
const at = (P, t) => { let a = 0, b = P.n - 1; while (a < b) { const m = (a + b + 1) >> 1; if (P.t[m] <= t + 2e-3) a = m; else b = m - 1; } return a; };

/* ---------- 매끄러운 길과 되돌릴 양 ---------- */
const MOST = 1.35, pad = (x, r) => { const n = x.length, o = new Float64Array(n + 2 * r); for (let i = 0; i < n; i++) o[i + r] = x[i]; for (let k = 1; k <= r; k++) { o[r - k] = 2 * x[0] - x[Math.min(n - 1, k)]; o[r + n - 1 + k] = 2 * x[n - 1] - x[Math.max(0, n - 1 - k)]; } return o; };
const box = (x, r) => { const n = x.length, o = new Float64Array(n); let s = 0, c = 0; for (let i = 0; i < Math.min(n, r); i++) { s += x[i]; c++; } for (let i = 0; i < n; i++) { if (i + r < n) { s += x[i + r]; c++; } if (i - r - 1 >= 0) { s -= x[i - r - 1]; c--; } o[i] = s / c; } return o; };
/** 가우시안과 거의 같은 흐림(네모 평균 세 번). 양 끝은 길의 기울기를 이어서 늘려 놓고 계산한다 */
function calm(x, sg) { const r = Math.max(1, Math.round((Math.sqrt(4 * sg * sg + 1) - 1) / 2)), p = 3 * r + 1; let y = pad(x, p); for (let k = 0; k < 3; k++) y = box(y, r); return y.slice(p, p + x.length); }
/** 되돌린 화면이 틀을 빈틈없이 채우려면 얼마나 키워야 하는지. asp는 가로/세로 */
export function need(dx, dy, a, s, asp) { const w = asp / 2, h = .5, c = Math.cos(a), z = Math.sin(a), X = dx * asp, Y = dy, bx = Math.abs(c * X + z * Y), by = Math.abs(-z * X + c * Y), k = Math.exp(s); let u = Infinity; for (const [qx, qy] of [[w, h], [w, -h]]) { const ax = Math.abs(c * qx + z * qy), ay = Math.abs(-z * qx + c * qy); u = Math.min(u, (k * w - bx) / ax, (k * h - by) / ay); } return u > .02 ? 1 / u : 50; }
const plans = new Map(); let ids = 0; const num = new WeakMap(), idOf = g => { if (!num.has(g)) num.set(g, ++ids); return num.get(g); };
/** 원본의 [lo, hi]초를 쓰는 클립이 화면마다 되돌릴 양과, 전체를 키울 배율 */
export function plan(g, lo, hi, amt, asp) {
  const P = unpack(g), i0 = at(P, lo), i1 = Math.max(i0, at(P, hi)), key = [idOf(g), i0, i1, amt, asp.toFixed(3)].join(); let r = plans.get(key); if (r) { plans.delete(key); plans.set(key, r); return r; }
  const sg = .1 * 20 ** (amt / 100) * P.fps, D = P.c.map(x => { const y = calm(x, sg), o = new Float64Array(i1 - i0 + 1); for (let i = i0; i <= i1; i++) o[i - i0] = y[i] - x[i]; return o; }), n = i1 - i0 + 1; let W = new Float64Array(n).fill(1), cut = false;
  for (let i = 0; i < n; i++) if (need(D[0][i], D[1][i], D[2][i], D[3][i], asp) > MOST) { let a = 0, b = 1; for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (need(D[0][i] * m, D[1][i] * m, D[2][i] * m, D[3][i] * m, asp) > MOST) b = m; else a = m; } W[i] = a; cut = true; }
  if (cut) { const r2 = Math.max(1, Math.round(P.fps * .25)), M = new Float64Array(n); for (let i = 0; i < n; i++) { let v = 1; for (let k = Math.max(0, i - 2 * r2); k <= Math.min(n - 1, i + 2 * r2); k++) if (W[k] < v) v = W[k]; M[i] = v; } W = box(box(M, r2), r2); }
  let z = 1; for (let i = 0; i < n; i++) { for (const d of D) d[i] *= W[i]; z = Math.max(z, need(D[0][i], D[1][i], D[2][i], D[3][i], asp)); } r = { i0, n, D, zoom: z > 1.0005 ? z * 1.003 : 1, cut }; plans.set(key, r); if (plans.size > 60) plans.delete(plans.keys().next().value); return r;
}
/** 클립이 쓰는 원본의 처음과 끝(초) */
export function used(it) { if (!it.ret) return [it.start / SEC, (it.start + it.dur) / SEC]; let p = 0, lo = Infinity, hi = -Infinity; const a = it.start, b = it.start + it.dur; for (const g of it.ret.seg) { const x = Math.max(p, a), y = Math.min(p + g.d, b); if (y > x || (g === it.ret.seg.at(-1) && lo === Infinity)) { const f = t => g.a + (g.b - g.a) * (g.d ? (t - p) / g.d : 0), u = f(x), v = f(y); lo = Math.min(lo, u, v); hi = Math.max(hi, u, v); } p += g.d; } return lo === Infinity ? [0, 0] : [lo / SEC, hi / SEC]; }
/** 클립이 쓰는 곳을 재 둔 조각. 다 덮지 못하면 가장 많이 덮는 것 */
export function part(m, it) { const [lo, hi] = used(it); let best = null, most = 0; for (const g of m?.stab || []) { const P = unpack(g), c = Math.min(hi, P.t[P.n - 1] + 1.5 / P.fps) - Math.max(lo, P.t[0]); if (c > most) { most = c; best = g; } } return best && { g: best, lo, hi, full: most >= hi - lo - 2.5 / unpack(best).fps }; }
const aspect = m => (m.video?.w || 16) / (m.video?.h || 9);
/** 인스펙터에 보일 것: 키운 배율, 재지 않은 곳이 있는지, 흔들림이 커서 덜 보정한 곳이 있는지 */
export function state(m, it) { const p = part(m, it); if (!p) return null; const r = plan(p.g, p.lo, p.hi, it.stab?.amt ?? 50, aspect(m)); return { zoom: r.zoom, full: p.full, cut: r.cut }; }
/** 시각 sec에 나온 화면을 옮길 행렬(클립을 화면에 맞춘 크기 dw×dh의 좌표, 위가 +) */
export function fix(m, it, sec, dw, dh) { const p = part(m, it); if (!p) return null; const r = plan(p.g, p.lo, p.hi, it.stab.amt ?? 50, aspect(m)), i = Math.min(r.n - 1, Math.max(0, at(unpack(p.g), sec) - r.i0)), [x, y, a, s] = r.D.map(d => d[i]); return mat.chain(mat.scale(r.zoom), mat.move(x * dw, -y * dh), mat.rot(-a * 180 / Math.PI), mat.scale(Math.exp(s))); }
