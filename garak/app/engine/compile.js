// 프로젝트를 엔진이 읽는 strip으로 푼다. 박을 표본으로, 연주자와 되풀이를 음으로, 화면의 조각을 소리 조각으로 바꾼다.
import { SR } from '../music/time.js';
import { PLAYERS } from '../music/players.js';
import { mapOf, isDrum, span } from '../model/project.js';
import { samplerZones } from './inst.js';

/** 음 자리 맞추기. grid는 박 단위(0.25 = 16분), 스윙은 짝수째 칸을 늦춘다 */
export const quant = (b, grid, s = 100, sw = 0) => { if (!grid) return b; const k = Math.round(b / grid), t = k * grid + (Math.abs(k) % 2 ? grid * sw / 100 * .66 : 0); return b + (t - b) * s / 100; };

const cache = new WeakMap();
/** 조각 하나가 내는 음들(조각 안의 박). 되풀이는 아직 풀지 않는다 */
export function notesOf(r, P) {
  if (r.kind === 'midi') { const o = r.off || 0; if (!o && !r.q && !r.tr && !r.vo && !r.notes.some(n => n.b + n.l > r.len || n.b < 0)) return r.notes; const out = []; for (const n of r.notes) { const b = quant(n.b, r.q, r.qs, r.sw) - o; if (b + n.l <= .001 || b >= r.len - .001) continue; const s = Math.max(0, b); out.push({ ...n, b: s, l: Math.min(b + n.l, r.len) - s, p: n.p + (r.tr || 0), v: Math.max(1, Math.min(127, n.v + (r.vo || 0))) }); } return out; }
  if (r.kind === 'player') { let c = cache.get(r); if (!c || c.ch !== P.chords || c.k !== P.key || c.s !== P.sig) { c = { ch: P.chords, k: P.key, s: P.sig, N: PLAYERS[r.player.role].run(r.player, r.len, mapOf(P).barLen(r.b), { chords: P.chords, key: P.key, b: r.b }) }; cache.set(r, c); } return c.N; }
  if (r.kind === 'steps') { const S = r.steps, out = [], n = Math.max(1, Math.round(r.len / S.rate)); for (const w of S.rows) if (!w.mute) for (let i = 0; i < n; i++) { const v = w.on[i % S.n]; if (!v) continue; const b = i * S.rate + (i % 2 ? S.rate * (S.sw || 0) / 100 * .66 : 0); out.push({ b, l: S.rate * (S.gate || 80) / 100, p: w.p, v }); } return out; }
  return [];
}
/** strip으로 바꾼 조각들. at은 조각이 놓인 자리를 표본으로 바꾸는 함수 */
function pour(r, P, smp, drum, out, ctx) {
  if (r.mute) return; const tot = span(r), N = r.kind === 'audio' ? null : notesOf(r, P);
  for (let k = 0; k * r.len < tot - 1e-6; k++) {
    const o = r.b + k * r.len, lim = Math.min(r.len, tot - k * r.len); if (r.kind === 'audio') { audio(r, P, smp(o), smp(o + lim) - smp(o), out.clips, ctx, k > 0 || lim < r.len, lim >= r.len - 1e-6 && (k + 1) * r.len < tot - 1e-6); continue; }
    // 연주자의 음은 놓인 자리의 화음에 따라 달라서, 되풀이마다 새로 만든다
    const L = r.kind === 'player' && k > 0 && r.player.role !== 'drums' && P.chords.length ? PLAYERS[r.player.role].run(r.player, r.len, mapOf(P).barLen(r.b), { chords: P.chords, key: P.key, b: o }) : N;
    for (const n of L) { if (n.b >= lim - 1e-6 || n.m) continue; const t = smp(o + n.b), e = smp(o + Math.min(n.b + n.l, lim)); out.notes.push({ t, d: Math.max(64, e - t), p: n.p, v: n.v }); }
    if (r.cc?.length) { for (const c of r.cc) { const b = c.b - (r.off || 0); if (b >= 0 && b < lim) out.cc.push({ t: smp(o + b), k: c.k, v: c.v }); } for (const k of new Set(r.cc.map(c => c.k))) out.cc.push({ t: smp(o + lim) - 1, k, v: 0 }); }
  }
}
function audio(r, P, t, n, out, ctx, inner, more) {
  const seg = r.comp?.length && r.takes ? r.comp : null, fi = Math.round((inner ? 0 : r.fi || 0) * SR), fo = Math.round((more ? 0 : r.fo || 0) * SR);
  const put = (a, off, t, n, fi, fo, cf) => { const w = ctx.wave(a, r, P); if (!w) return; const o = Math.round(w.map(off) * SR); out.push({ a: w.key, t, n, off: o, rate: 1, g: Math.pow(10, (r.g || 0) / 20), fi: Math.max(48, fi), fo: Math.max(48, fo), cf }); };
  if (!seg) return put(r.a, r.off || 0, t, n, fi, fo, false); const X = Math.round(.012 * SR); let s0 = 0; seg.forEach((c, i) => { const s1 = i === seg.length - 1 ? n : Math.min(n, Math.round(c.e * SR)), T = r.takes[c.k]; if (T && s1 > s0) { const a = i ? Math.max(0, s0 - X) : 0, b = i < seg.length - 1 ? Math.min(n, s1 + X) : n; put(T.a, (T.off || 0) + (r.off || 0) + a / SR, t + a, b - a, i ? X * 2 : fi, i < seg.length - 1 ? X * 2 : fo, i > 0 || i < seg.length - 1); } s0 = Math.max(s0, s1); });
}
const sortT = L => L.sort((a, b) => a.t - b.t);
/** 이어 붙은 조각(가위로 자르기만 한 것) 사이의 짧은 페이드를 없앤다 */
function join(C) { sortT(C); for (let i = 1; i < C.length; i++) { const a = C[i - 1], b = C[i]; if (a.a === b.a && a.t + a.n === b.t && Math.abs(a.off + a.n - b.off) < 2 && a.g === b.g && a.fo <= 48 && b.fi <= 48) { a.fo = 0; b.fi = 0; } } return C; }

/** 트랙 하나 → strip의 음악 부분 */
export function song(t, P, ctx) { const m = mapOf(P), out = { notes: [], cc: [], clips: [] }, smp = b => m.smp(b), dr = isDrum(t); for (const r of t.regions) pour(r, P, smp, dr, out, ctx); out.notes.sort((a, b) => a.t - b.t || a.p - b.p); sortT(out.cc); join(out.clips); return out; }
export function cells(t, P, ctx) { const spb = SR * 60 / P.tempo[0].bpm, out = {}; for (const s in t.cells) { const r = { ...t.cells[s], b: 0, lp: null }, o = { notes: [], cc: [], clips: [], n: Math.round(r.len * spb) }; pour(r, P, b => Math.round(b * spb), isDrum(t), o, ctx); sortT(o.notes); sortT(o.cc); out[s] = o; } return out; }
export function auto(t, P) { const m = mapOf(P); return t.amode === 'off' ? [] : Object.entries(t.auto || {}).filter(([, a]) => a.pts.length).map(([to, a]) => ({ to, step: a.step || false, pts: a.pts.map(p => [m.smp(p.b), p.v, p.c || 0]) })); }
/** 다른 트랙의 솔로 때문에 소리가 꺼지는가 */
export function silent(t, P) { if (t.kind === 'master') return !!t.mute; if (t.mute) return true; const up = id => P.tracks.find(x => x.id === id); let p = t; while (p.in) { p = up(p.in); if (!p) break; if (p.mute) return true; } const any = P.tracks.some(x => x.solo); if (!any || t.solo || t.kind === 'bus') return false; p = t; while (p?.in) { p = up(p.in); if (p?.solo) return false; } return !(t.kind === 'stack' && P.tracks.some(x => x.in === t.id && (x.solo || P.tracks.some(y => y.in === x.id && y.solo)))); }
/** 악기의 소리 조각(샘플러와 사운드폰트) */
export function zonesOf(t, ctx) { const I = t.inst; if (!I) return null; if (I.type === 'sf') { const Z = ctx.sf(I.p.bank, I.p.prog); return !Z ? [] : I.p.atk || I.p.rel ? Z.map(z => ({ ...z, env: [z.env[0], z.env[1] + I.p.atk, z.env[2], z.env[3], z.env[4], z.env[5] + I.p.rel] })) : Z; } if (I.type === 'sampler') return samplerZones(I.p, ctx.raw(I.p.asset), SR); return null; }
/** 채널(악기, 효과, 음량, 보내기) */
export const channel = (t, P) => ({ id: t.id, kind: t.kind, name: t.name, vol: t.vol, pan: t.pan, hush: silent(t, P), mon: !!t.mon, drum: isDrum(t), mfx: t.mfx, fx: t.fx, out: t.kind === 'master' ? null : t.in || t.out || 'master', sends: t.sends, inst: t.inst ? { type: t.inst.type, p: t.inst.p } : null });
/** 곡 전체를 한 번에(내보내기와 시험) */
export function whole(P, ctx) { return P.tracks.map((t, i) => ({ ...channel(t, P), slot: i, zones: zonesOf(t, ctx), ...song(t, P, ctx), auto: auto(t, P), cells: cells(t, P, ctx) })); }
export const tempoMsg = P => { const m = mapOf(P); return { do: 'tempo', tempo: m.T.map(e => ({ s: Math.round(e.s * SR), b: e.b, bpm: e.bpm })), sig: m.S.map(e => ({ b: e.b, len: e.len, beat: e.beat, n: e.n })) }; };

/** 처음부터 끝까지 계산한다. to는 박. prog(0~1)로 진행을 알린다 */
export async function* render(Core, P, strips, assets, { from = 0, to, tail = 4, sum = false } = {}) {
  const m = mapOf(P), a = m.smp(from), b = m.smp(to), core = new Core(SR); core.sum = sum; for (const [id, ch] of assets) core.msg({ do: 'asset', id, ch }); core.msg(tempoMsg(P)); for (const s of strips) core.msg({ do: 'strip', s }); core.msg({ do: 'play', pos: a }); const skip = core.lat || 0, N = b - a + skip, B = 4096, T = tail * SR; let L = new Float32Array(B), R = new Float32Array(B), at = 0, quiet = 0;
  for (let i = 0; i < N + T; i += B) { L.fill(0); R.fill(0); let n = Math.min(B, N + T - i); if (i < N && i + n > N) n = N - i; core.process(null, [L, R], n); if (i + n >= N && core.playing) { for (const s of core.S.values()) core.release(s); core.playing = false; } core.out.length = 0; const s0 = Math.max(0, skip - i); if (n > s0) yield { L: L.slice(s0, n), R: R.slice(s0, n), p: Math.min(1, i / N), core }; if (i >= N) { let k = 0; for (let j = 0; j < n; j++) k = Math.max(k, Math.abs(L[j]), Math.abs(R[j])); quiet = k < 3e-5 ? quiet + n : 0; if (quiet > SR * .3) break; } if (n < B) i -= B - n; }
}
