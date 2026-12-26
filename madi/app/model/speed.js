// 속도(리타이밍). 클립 안의 시간과 원본의 시각을 이어 주는 표를 다룬다.
//   it.ret = { seg:[{ a, b, d, e }, …], smooth, pitch }   원본의 a에서 b까지를 d 동안 보여 준다. a > b면 거꾸로, a = b면 멈춘 화면.
//   e가 있거나 smooth면 다음 칸으로 넘어갈 때 빠르기를 부드럽게 잇는다
// 표는 원본 전체를 덮는다. 그래서 속도를 바꾼 뒤에도 양 끝을 늘일 수 있다.

import { mapKeys, eachVal } from './keys.js';
import { srcDur } from './doc.js';
import { SEC, snapF } from './time.js';

export const speedOf = s => s.d ? (s.b - s.a) / s.d : 0;
/** 클립 안의 시간 t가 원본의 어느 시각인지 */
export function toSrc(it, t) {
  const R = it.ret; if (!R) return t; const S = R.seg; let p = 0, i = 0;
  if (t < 0) return S[0].a + t * speedOf(S[0]);
  while (i < S.length - 1 && t >= p + S[i].d) p += S[i++].d;
  const s = S[i], v = speedOf(s), x = t - p, base = s.a + v * x;
  // 속도가 바뀌는 자리 앞뒤 w 동안 속도를 곧게 이어 준다. 지나간 거리는 그대로라 다른 자리는 바뀌지 않는다
  const ease = (k, u) => { if (!R.smooth && !S[k].e) return null; const A = S[k], B = S[k + 1], w = Math.min(A.d, B.d, SEC) / 2; if (Math.abs(u) >= w || Math.abs(A.b - B.a) > 1) return null; const v1 = speedOf(A), v2 = speedOf(B), q = u + w; return A.b - v1 * w + v1 * q + (v2 - v1) * q * q / (4 * w); };
  return (i < S.length - 1 && x > s.d / 2 ? ease(i, x - s.d) : i ? ease(i - 1, x) : null) ?? base;
}
/** 그 시각의 빠르기. 1이 보통, 0은 멈춤, 음수는 거꾸로 */
export const rateAt = (it, t) => { if (!it.ret) return 1; const e = SEC / 200; return (toSrc(it, t + e) - toSrc(it, t - e)) / (2 * e); };
/** 클립 안에서 쓸 수 있는 시간의 양 끝 */
export const range = (it, lib) => { if (it.ret) return [0, it.ret.seg.reduce((s, x) => s + x.d, 0)]; const d = srcDur(it, lib); return d === Infinity ? [-Infinity, Infinity] : [0, d]; };
/** 원본 시각 s가 보이는 클립 안의 시간. 없으면 null */
export function fromSrc(it, s) { if (!it.ret) return s; let p = 0; for (const g of it.ret.seg) { const lo = Math.min(g.a, g.b), hi = Math.max(g.a, g.b); if (s >= lo && s <= hi && g.a !== g.b) return p + (s - g.a) / speedOf(g); p += g.d; } return null; }

const segs = (it, lib) => it.ret ? it.ret.seg.map(s => ({ ...s })) : [{ a: 0, b: srcDur(it, lib), d: srcDur(it, lib) }];
/** 표를 새것으로 바꾸고, 클립 안의 시간으로 적힌 것(양 끝, 매달린 자리, 키프레임, 마커)을 모두 옮긴다. map은 [예전 시간, 새 시간] 짝 */
function apply(it, seg, map, fd) {
  const f = t => { let i = 0; while (i < map.length - 2 && t > map[i + 1][0]) i++; const [a, x] = map[i], [b, y] = map[i + 1]; return Math.round(b > a ? x + (t - a) * (y - x) / (b - a) : x); };
  const s = f(it.start), e = f(it.start + it.dur); it.start = s; it.dur = Math.max(fd, snapF(e - s, fd));
  const total = seg.reduce((q, x) => q + x.d, 0); if (it.dur > total) it.dur = Math.max(fd, Math.floor(total / fd) * fd); if (it.start + it.dur > total) it.start = Math.max(0, total - it.dur);
  for (const k of it.kids || []) k.at = it.start + snapF(f(k.at) - it.start, fd);
  for (const m of it.markers || []) m.t = f(m.t); for (const k in it) if (it[k]?.k) it[k] = mapKeys(it[k], f); for (const n of ['x', 'a']) if (it[n]) it[n] = eachVal(it[n], v => mapKeys(v, f)); for (const n of ['fx', 'afx']) for (const x of it[n] || []) x.p = eachVal(x.p, v => mapKeys(v, f));
  if (seg.length === 1 && seg[0].a === 0 && seg[0].b === seg[0].d) delete it.ret; else it.ret = { ...it.ret, seg };
}
const cuts = S => { let p = 0; return [0, ...S.map(s => p += s.d)]; };
/** 클립 안의 시간 t에서 표를 둘로 나눈다. 나눈 뒤 t에서 시작하는 칸의 번호 */
function split(S, t) { let p = 0; for (let i = 0; i < S.length; i++) { const s = S[i]; if (t <= p) return i; if (t < p + s.d) { const m = Math.round(s.a + speedOf(s) * (t - p)); S.splice(i, 1, { a: s.a, b: m, d: t - p }, { a: m, b: s.b, d: p + s.d - t }); return i + 1; } p += s.d; } return S.length; }

/** 빠르기를 k배로(2면 두 배 빠르게). [t0, t1]을 주면 그 사이만 */
export function setSpeed(it, lib, fd, k, t0, t1) {
  if (srcDur(it, lib) === Infinity || !(k > 0)) return false; const S = segs(it, lib); let i = 0, j = S.length; if (t0 != null) { i = split(S, t0); j = split(S, t1); }
  const old = cuts(S); for (let n = i; n < j; n++) { const s = S[n], len = Math.abs(s.b - s.a); if (len) s.d = Math.max(1, Math.round(len / k)); } apply(it, S, old.map((t, n) => [t, cuts(S)[n]]), fd); return true;
}
/** 보이는 부분이 dur 길이가 되도록 */
export const fitSpeed = (it, lib, fd, dur) => { const S = segs(it, lib), k = it.dur / dur, old = cuts(S); if (srcDur(it, lib) === Infinity) return false; for (const s of S) s.d = Math.max(1, Math.round(s.d / k)); apply(it, S, old.map((t, n) => [t, cuts(S)[n]]), fd); it.dur = snapF(dur, fd); return true; };
/** i번째 칸의 길이를 d로. 멈춘 칸이면 멈춰 있는 시간이, 아니면 그 칸의 빠르기가 바뀐다 */
export function setSeg(it, lib, fd, i, d) { if (!it.ret?.seg[i] || srcDur(it, lib) === Infinity) return false; const S = segs(it, lib), old = cuts(S); S[i].d = Math.max(fd, snapF(d, fd)); apply(it, S, old.map((t, n) => [t, cuts(S)[n]]), fd); return true; }
/** 거꾸로. 보이는 부분이 그대로 뒤집힌다 */
export function reverse(it, lib) {
  if (srcDur(it, lib) === Infinity) return false; const S = segs(it, lib), T = S.reduce((q, s) => q + s.d, 0); it.ret = { ...it.ret, seg: S.reverse().map(s => ({ a: s.b, b: s.a, d: s.d })) };
  it.start = T - it.start - it.dur; if (it.ret.seg.length === 1 && it.ret.seg[0].a === 0 && it.ret.seg[0].b === it.ret.seg[0].d) delete it.ret; return true;
}
/** t에서 dur 동안 화면을 멈춘다 */
export function hold(it, lib, fd, t, dur) { if (srcDur(it, lib) === Infinity) return false; const S = segs(it, lib), i = split(S, t), m = i < S.length ? S[i].a : S[i - 1].b, old = cuts(S); S.splice(i, 0, { a: m, b: m, d: dur }); const now = cuts(S); apply(it, S, old.flatMap((x, n) => n === i ? [[x, now[i]], [x, now[i + 1]]] : [[x, now[n > i ? n + 1 : n]]]), fd); return true; }
/** 빠르기를 따로 고칠 수 있게 t에서 나눈다 */
export function bladeSpeed(it, lib, t) { if (srcDur(it, lib) === Infinity) return false; const S = segs(it, lib); split(S, t); it.ret = { ...it.ret, seg: S }; return true; }
export function resetSpeed(it, lib, fd) {
  if (!it.ret) return false; const a = toSrc(it, it.start), b = toSrc(it, it.start + it.dur), lo = Math.max(0, Math.min(a, b)), hi = Math.max(a, b), kids = (it.kids || []).map(k => toSrc(it, k.at)); delete it.ret;
  it.start = Math.round(lo); it.dur = Math.max(fd, Math.min(snapF(hi - lo, fd), Math.floor((srcDur(it, lib) - it.start) / fd) * fd)); (it.kids || []).forEach((k, i) => { k.at = it.start + Math.min(Math.max(0, snapF(kids[i] - it.start, fd)), it.dur - fd); }); return true;
}
/** 점점 느려지거나(0까지) 점점 빨라지게. 여러 칸으로 나누어 곧게 잇는다 */
export function ramp(it, lib, fd, to = 0, n = 6) {
  if (srcDur(it, lib) === Infinity) return false; const S = segs(it, lib), i = split(S, it.start), j = split(S, it.start + it.dur); if (j - i !== 1) return false; const s = S[i], v = speedOf(s), w = s.d / n, old = cuts(S), P = []; let a = s.a;
  for (let k = 0; k < n; k++) { const q = v * (to < 1 ? 1 - (1 - to) * (k + .5) / n : to + (1 - to) * (k + .5) / n), b = Math.round(a + (s.b - s.a) / n); P.push({ a, b: k === n - 1 ? s.b : b, d: Math.max(1, Math.round(w * v / Math.max(.05, q))), ...(k < n - 1 ? { e: 1 } : {}) }); a = b; }
  const oldIn = P.map((_, k) => old[i] + w * k); S.splice(i, 1, ...P); const now = cuts(S); apply(it, S, [...old.slice(0, i).map((t, k) => [t, now[k]]), ...oldIn.map((t, k) => [t, now[i + k]]), ...old.slice(i + 1).map((t, k) => [t, now[i + n + k]])], fd); return true;
}
