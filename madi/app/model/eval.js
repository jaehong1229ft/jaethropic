// 어느 순간에 무엇이 보이고 들리는지 계산한다. 파일을 읽거나 그리지 않는 순수한 계산이라 시험하기 쉽다.
//
// stack()  그 순간의 그림을 아래층부터 위층까지: { k:'item', it, t } 클립  { k:'trans', tr, p, a, b } 트랜지션  { k:'adj', it, t } 조정 클립.  t는 클립 안의 시간
// sounds() 어떤 구간에 소리가 나는 클립들과 그 끝의 크로스페이드
// near()   곧 필요할 클립들(미리 열어 두려고)

import { layout, rows } from './seq.js';
import { toSrc, range } from './speed.js';
import { srcDur, hasAudio } from './doc.js';
import { SEC } from './time.js';

const index = new WeakMap();
/** 층별로 나눈 자리표. { prim:[…], tops:[{ row, items:[…] }], caps:[…] } */
export function tracks(S) {
  const L = layout(S); if (index.has(L)) return index.get(L); const R = rows(L), prim = [], caps = [], tops = new Map();
  for (const e of L.all) { if (!e.owner) prim.push(e); else if (e.it.type === 'cap') caps.push(e); else if (e.story) tops.get(e.story.id).items.push(e); else tops.set(e.it.id, { row: R.get(e.it.id), abs: e.abs, end: e.end, one: e.it.type !== 'story', items: e.it.type === 'story' ? [] : [e] }); }
  const r = { L, prim, caps: caps.sort((a, b) => a.abs - b.abs), tops: [...tops.values()].sort((a, b) => a.row - b.row || a.abs - b.abs) }; index.set(L, r); return r;
}
const blank = (it, lib) => !it || it.off || it.type === 'gap' || it.type === 'cap' || it.only === 'a' || (it.media && lib?.media[it.media]?.kind === 'audio');
const layer = (e, t, lib) => blank(e?.it, lib) ? null : { k: 'item', it: e.it, t: e.it.start + t - e.abs, abs: e.abs };
/** 한 줄로 이어진 클립들에서 시각 t에 보이는 것 */
function lineAt(E, t, one, lib) {
  let i = 0; if (E.length > 24) { let lo = 0, hi = E.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (E[m].end > t) hi = m; else lo = m + 1; } i = lo; } else while (i < E.length && E[i].end <= t) i++;
  const e = E[i]; if (!e || t < e.abs) return null; const p = one ? null : E[i - 1], n = one ? null : E[i + 1], tin = e.it.tin, nt = n?.it.tin;
  if (tin) { const D = tin.dur; if (p ? t < e.abs + D / 2 : t < e.abs + D) return trans(tin, p ? (t - e.abs + D / 2) / D : (t - e.abs) / D, layer(p, t, lib), layer(e, t, lib)); }
  if (nt && t >= e.end - nt.dur / 2) return trans(nt, (t - e.end + nt.dur / 2) / nt.dur, layer(e, t, lib), layer(n, t, lib));
  const o = e.it.tout; if (o && t >= e.end - o.dur) return trans(o, (t - e.end + o.dur) / o.dur, layer(e, t, lib), null);
  return layer(e, t, lib);
}
const trans = (tr, p, a, b) => a || b ? { k: 'trans', tr, p: Math.min(1, Math.max(0, p)), a, b } : null;
/** 시각 t의 그림. 자막은 caps로 따로 준다 */
export function stack(S, t, lib) {
  const T = tracks(S), out = [], add = l => { if (l) out.push(l.k === 'item' && l.it.type === 'adj' ? { ...l, k: 'adj' } : l); };
  for (const g of T.tops) if (g.row < 0 && t >= g.abs && t < g.end) add(lineAt(g.items, t, g.one, lib)); add(lineAt(T.prim, t, false, lib)); for (const g of T.tops) if (g.row > 0 && t >= g.abs && t < g.end) add(lineAt(g.items, t, g.one, lib));
  return { layers: out, caps: T.caps.filter(e => t >= e.abs && t < e.end && !e.it.off).map(e => e.it) };
}
/** 클립 안의 시간 t에 보여 줄 원본의 시각. 여분이 모자라면 양 끝 화면에서 멈춘다 */
export function srcAt(it, t, lib, fd) { const [lo, hi] = range(it, lib); let s = toSrc(it, Math.min(Math.max(t, lo), hi)); const D = srcDur(it, lib); if (D !== Infinity) s = Math.min(Math.max(0, s), Math.max(0, D - Math.min(fd, D) / 2)); return s; }

/** [a, b)에 걸치는 클립들. 곧 보일 클립의 파일을 미리 여는 데 쓴다. { it, abs, end, t: 처음 필요한 클립 안의 시간 } */
export function near(S, a, b, lib) {
  const T = tracks(S), out = [], line = (E, one) => E.forEach((e, i) => { if (blank(e.it, lib)) return; const pre = one ? 0 : e.it.tin && E[i - 1] ? e.it.tin.dur / 2 : 0, post = one ? 0 : E[i + 1]?.it.tin ? E[i + 1].it.tin.dur / 2 : 0, s = e.abs - pre, z = e.end + post; if (s < b && z > a) out.push({ it: e.it, abs: e.abs, from: s, to: z, t: e.it.start + Math.max(a, s) - e.abs }); });
  line(T.prim); for (const g of T.tops) line(g.items, g.one); return out;
}

/** 소리가 나는 클립들. 양 끝에는 페이드와 트랜지션이 만드는 크로스페이드가 붙는다.
 *  { it, abs, from, to, xin:[시작, 끝]|null, xout:[시작, 끝]|null, row }  from과 to는 소리가 나는 구간(그림보다 길거나 짧을 수 있다) */
export function sounds(S, lib) {
  const T = tracks(S), key = T; let c = heard.get(key); if (c && c.lib.media === lib.media && c.lib.clips === lib.clips) return c.out; const out = [];
  const line = (E, one, row) => E.forEach((e, i) => {
    const it = e.it; if (it.off || !hasAudio(it, lib)) return; const p = one ? null : E[i - 1], n = one ? null : E[i + 1], [ol, or] = it.a?.off || [0, 0], tin = it.tin, nt = n?.it.tin, tout = it.tout; let from = e.abs + ol, to = e.end + or, xin = null, xout = null;
    if (tin && !ol && !tin.mute) { if (p) { from = e.abs - tin.dur / 2; xin = [from, e.abs + tin.dur / 2]; } else xin = [e.abs, e.abs + tin.dur]; }
    if (nt && !or && !nt.mute) { to = e.end + nt.dur / 2; xout = [e.end - nt.dur / 2, to]; } else if (tout && !or && !tout.mute) xout = [e.end - tout.dur, e.end];
    out.push({ it, abs: e.abs, from, to, xin, xout, row, cutL: !(p && same(p.it, it)), cutR: !(n && same(it, n.it)) });
  });
  line(T.prim, false, 0); for (const g of T.tops) line(g.items, g.one, g.row); out.sort((a, b) => a.from - b.from); heard.set(key, { lib: { media: lib.media, clips: lib.clips }, out }); return out;
}
const heard = new WeakMap();
/** 이어진 소리인지. 자르기만 한 자리에는 딸깍 소리를 막는 짧은 페이드를 넣지 않는다 */
const same = (a, b) => a.media && a.media === b.media && !a.ret && !b.ret && a.start + a.dur === b.start && a.only !== 'v' && b.only !== 'v' && !a.off && !b.off && JSON.stringify(a.a || 0) === JSON.stringify(b.a || 0) && JSON.stringify(a.afx || 0) === JSON.stringify(b.afx || 0);
export { SEC };
