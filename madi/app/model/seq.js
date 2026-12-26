// 타임라인 편집. 스토리라인(spine을 가진 프로젝트나 컴파운드 클립)을 받아 고친다.
//
// 자석처럼 붙는 타임라인: 기본 스토리라인의 클립에는 "몇 초 자리"가 없다. 앞에 놓인 것들의 길이를 더한 값이 자리다.
// 그래서 하나를 지우거나 줄이면 뒤가 저절로 당겨지고, 매달린 클립은 부모를 따라간다.
//
// 아래 함수는 모두 초안 S를 직접 고친다. 바깥에서는 edit()로 감싸 부른다.

import { uid, share, gap, durOf, source, hasVideo } from './doc.js';
import { range, toSrc } from './speed.js';
import { snapF } from './time.js';

/** 깊은 사본을 fn이 고치게 하고, 정리한 새 스토리라인을 돌려준다. [새 스토리라인, fn의 답] */
export function edit(seq, fn) { const S = structuredClone(seq); draft.add(S); const out = fn(S); clean(S); draft.delete(S); return [share(seq, S), out]; }
const draft = new WeakSet();                                               // 고치는 중인 초안. 자리 계산을 기억해 두지 않는다

export const freshId = it => uid(it.id[0]), hole = d => gap(d);

/* ---------- 자리 계산 ---------- */
const memo = new WeakMap();
/** 모든 항목의 자리. { dur, end, all:[{ it, abs, end, arr, i, owner, story, lane }], by:번호로 찾기 } */
export function layout(S, fresh = draft.has(S)) {
  if (!fresh && memo.has(S.spine)) return memo.get(S.spine);
  const all = [], by = new Map(); let t = 0, end = 0;
  const put = (it, abs, o) => { const e = { it, abs, end: abs + durOf(it), owner: null, story: null, lane: 0, ...o }; all.push(e); by.set(it.id, e); if (e.end > end && it.type !== 'cap') end = e.end; return e; };
  S.spine.forEach((it, i) => {
    put(it, t, { arr: S.spine, i });
    (it.kids || []).forEach((k, n) => { const a = t + k.at - it.start; put(k, a, { arr: it.kids, i: n, owner: it, lane: k.lane }); if (k.type === 'story') { let u = a; k.items.forEach((q, j) => { put(q, u, { arr: k.items, i: j, owner: it, story: k, lane: k.lane }); u += q.dur; }); } });
    t += it.dur;
  });
  const r = { dur: t, end: Math.max(end, t), all, by }; if (!fresh) memo.set(S.spine, r); return r;
}
/** 기본 스토리라인에서 t를 덮는 항목. 끝을 넘으면 null */
export const primAt = (S, t) => layout(S, true).all.find(e => !e.owner && t >= e.abs && t < e.end) || null;
/** 화면에 그릴 줄 번호. 겹치지 않으면 아래로 내려 붙인다 { 번호: 줄 }. 위는 1부터, 아래는 -1부터 */
export function rows(L) {
  const R = new Map(), top = L.all.filter(e => e.owner && !e.story && e.it.type !== 'cap');
  for (const s of [1, -1]) { const done = []; for (const e of top.filter(e => Math.sign(e.lane) === s).sort((a, b) => Math.abs(a.lane) - Math.abs(b.lane) || a.abs - b.abs)) { let r = 1; for (const d of done) if (d.abs < e.end && e.abs < d.end) r = Math.max(r, d.r + 1); done.push({ abs: e.abs, end: e.end, r }); R.set(e.it.id, r * s); } }
  return R;
}
/** 모든 컷의 시각(붙임 기능에 쓴다) */
export const edges = S => { const E = new Set([0]); for (const e of layout(S).all) { E.add(e.abs); E.add(e.end); } return [...E].sort((a, b) => a - b); };

/* ---------- 기본 손질 ---------- */
/** 항목을 클립 안의 시간 L에서 둘로 나눈다. 매달린 것은 붙은 자리를 따라 나뉜다 */
export function cleave(it, L) {
  const r = structuredClone(it); r.id = uid(it.id[0]); r.start = L; r.dur = it.start + it.dur - L; it.dur = L - it.start;
  if (it.kids) { r.kids = r.kids.filter(k => k.at >= L); it.kids = it.kids.filter(k => k.at < L); } if (it.markers) { r.markers = r.markers.filter(m => m.t >= L); it.markers = it.markers.filter(m => m.t < L); }
  delete r.tin; delete it.tout; if (it.a) { delete it.a.fo; delete r.a.fi; if (it.a.off) { it.a.off = [it.a.off[0], 0]; r.a.off = [0, r.a.off[1]]; } } return r;
}
/** 기본 스토리라인의 t 자리에 컷을 만들고, t에서 시작하는 항목의 번호를 준다. 끝을 넘으면 빈 클립을 덧댄다 */
export function cutAt(S, t, pad = true) {
  let a = 0; for (let i = 0; i < S.spine.length; i++) { const it = S.spine[i]; if (t <= a) return i; if (t < a + it.dur) { S.spine.splice(i + 1, 0, cleave(it, it.start + t - a)); return i + 1; } a += it.dur; }
  if (pad && t > a) S.spine.push(gap(t - a)); return S.spine.length;
}
/** 매달린 것들 가운데 [a, b]와 겹치지 않는 층 */
export function freeLane(S, a, b, dir = 1, skip) { let m = 0; for (const e of layout(S, true).all) if (e.owner && !e.story && e.it.type !== 'cap' && !skip?.has(e.it.id) && Math.sign(e.lane) === dir && e.abs < b && a < e.end) m = Math.max(m, Math.abs(e.lane)); return (m + 1) * dir; }
/** 항목을 기본 스토리라인의 abs 자리에 매단다. 끝을 넘으면 빈 클립을 덧대 매달 자리를 만든다 */
export function attach(S, it, abs, lane = 1) {
  abs = Math.max(0, abs); let o = primAt(S, abs);
  if (!o) { const end = S.spine.reduce((s, x) => s + x.dur, 0), last = S.spine.at(-1), more = abs + Math.max(durOf(it), S.fd) - end; if (last?.type === 'gap' && last.auto) last.dur += more; else S.spine.push(gap(more, 0, { auto: 1 })); o = primAt(S, abs); }
  it.at = o.it.start + abs - o.abs; it.lane = lane; (o.it.kids ||= []).push(it); return it;
}
const bare = it => { delete it.at; delete it.lane; return it; };
/** 두 항목이 서로 같은 원본의 이어진 앞뒤인지 */
export const joined = (a, b) => a && b && a.type === b.type && a.type !== 'gap' && a.media === b.media && a.comp === b.comp && (a.media || a.comp) && a.start + a.dur === b.start && JSON.stringify(a.ret) === JSON.stringify(b.ret);

/** 어떤 편집 뒤에도 지켜야 할 것을 맞춘다 */
export function clean(S) {
  const fix = (arr, prim) => {
    for (let i = arr.length - 1; i >= 0; i--) if (!(arr[i].dur > 0)) { const x = arr[i]; arr.splice(i, 1); if (x.kids?.length && prim) { const to = arr[i] || arr[i - 1]; if (to) for (const k of x.kids) { k.at = to === arr[i] ? to.start : to.start + to.dur - S.fd; (to.kids ||= []).push(k); } } }
    for (let i = arr.length - 2; i >= 0; i--) { const a = arr[i], b = arr[i + 1]; if (a.type === 'gap' && b.type === 'gap' && !b.tin) { if (b.kids) { for (const k of b.kids) k.at = k.at - b.start + a.start + a.dur; a.kids = [...(a.kids || []), ...b.kids]; } a.dur += b.dur; if (!a.auto || !b.auto) delete a.auto; if (b.tout) a.tout = b.tout; arr.splice(i + 1, 1); } }
    arr.forEach((it, i) => { const n = arr[i + 1]; if (it.tout && n) { n.tin ||= it.tout; delete it.tout; } });
    // 트랜지션이 양쪽 클립보다 길 수는 없다
    const room = it => it.dur - (it.tin && it !== arr[0] ? it.tin.dur / 2 : it.tin ? it.tin.dur : 0);
    arr.forEach((it, i) => { if (it.tin) { const most = i ? 2 * Math.floor(Math.min(arr[i - 1].dur - (arr[i - 1].tin ? arr[i - 1].tin.dur / 2 : 0), it.dur) / S.fd) * S.fd : it.dur; if (it.tin.dur > most) it.tin.dur = most; if (it.tin.dur < S.fd) delete it.tin; } });
    const z = arr.at(-1); if (z?.tout) { if (z.tout.dur > room(z)) z.tout.dur = Math.floor(room(z) / S.fd) * S.fd; if (z.tout.dur < S.fd) delete z.tout; }
  };
  fix(S.spine, true);
  for (const it of S.spine) if (it.kids) { for (const k of it.kids) if (k.type === 'story') fix(k.items); it.kids = it.kids.filter(k => durOf(k) > 0 && (k.type !== 'story' || k.items.some(x => x.type !== 'gap'))); for (const k of it.kids) k.at = Math.min(Math.max(k.at, it.start), it.start + Math.max(0, it.dur - S.fd)); if (!it.kids.length) delete it.kids; }
  // 저절로 덧댄 마지막 빈 클립은 매달린 것이 없어지면 함께 없앤다
  const z = S.spine.at(-1); if (z?.type === 'gap' && z.auto) { const need = Math.max(0, ...(z.kids || []).map(k => k.at - z.start + durOf(k))); if (need) z.dur = need; else S.spine.pop(); }
}

/* ---------- 더하기 ---------- */
/** 맨 뒤에 잇는다(E). story를 주면 그 스토리라인 뒤에 */
export function append(S, items, story) { const arr = story ? layout(S, true).by.get(story)?.it.items : S.spine; if (!story) { const z = arr.at(-1); if (z?.type === 'gap' && z.auto) { let t = durOf0(S) - z.dur; const K = z.kids || []; arr.pop(); arr.push(...items.map(bare)); for (const k of K) attach(S, k, t + k.at - z.start, k.lane); return items.map(x => x.id); } } arr.push(...items.map(bare)); return items.map(x => x.id); }
const durOf0 = S => S.spine.reduce((s, x) => s + x.dur, 0);
/** t에 끼워 넣고 뒤를 민다(W) */
export function insert(S, t, items) { const i = cutAt(S, t); if (S.spine[i]?.tin && i) delete S.spine[i].tin; S.spine.splice(i, 0, ...items.map(bare)); return items.map(x => x.id); }
/** t에 매단다(Q). 소리만 있는 것은 아래에 */
export function connect(S, t, items, lib, lane) { let a = t; const out = []; const dir = lane ? Math.sign(lane) : items.every(x => x.type === 'clip' && !hasVideo(x, lib)) ? -1 : 1; for (const it of items) { attach(S, it, a, it.type === 'cap' ? 0 : lane || freeLane(S, a, a + durOf(it), dir)); out.push(it.id); a += durOf(it); } return out; }
/** t부터 그 길이만큼 덮어쓴다(D). 뒤는 움직이지 않는다 */
export function overwrite(S, t, items) {
  const n = items.reduce((s, x) => s + x.dur, 0), i = cutAt(S, t), j = Math.max(i, cutAt(S, t + n, false)), P = layout(S, true), gone = S.spine.slice(i, j), K = gone.flatMap(g => (g.kids || []).map(k => [k, P.by.get(k.id).abs]));
  S.spine.splice(i, j - i, ...items.map(bare)); for (const [k, abs] of K) attach(S, k, abs, k.lane); return items.map(x => x.id);
}

/* ---------- 빼기 ---------- */
/** 골라낸 항목을 떼어 낸다. 기본 스토리라인에서는 뒤가 당겨진다. hole이면 그 자리에 빈 클립을 남긴다.
 *  돌려주는 것: [{ it, abs }] 매달린 것은 기본 스토리라인 클립에 그대로 붙어 있다 */
export function take(S, ids, { hole = false } = {}) {
  const set = new Set(ids), P = layout(S, true), out = [];
  for (const e of P.all) if (e.it.type === 'story' && set.has(e.it.id)) for (const q of e.it.items) set.delete(q.id);
  for (const e of P.all) { if (!set.has(e.it.id)) continue; if (e.owner && !e.story && set.has(e.owner.id)) continue; out.push({ it: e.it, abs: e.abs, lane: e.lane, prim: !e.owner, story: e.story?.id }); }
  for (const o of out) {
    const e = layout(S, true).by.get(o.it.id); if (!e) continue; const i = e.arr.indexOf(e.it);
    if (hole && (o.prim || e.story)) { const g = gap(e.it.dur, e.it.start); if (o.prim && e.it.kids) { g.kids = e.it.kids; delete e.it.kids; } e.arr.splice(i, 1, g); } else { if (e.arr[i + 1]?.tin && o.prim && !i) delete e.arr[i + 1].tin; e.arr.splice(i, 1); }
    if (!o.prim) bare(e.it);
  }
  return out;
}
/** 지운다. gapped면 빈 클립으로 바꾸고, keep이면 매달린 클립을 제자리에 남긴다 */
export function remove(S, ids, { gapped = false, keep = false } = {}) {
  const P = layout(S, true), set = new Set(ids), stay = []; if (keep && !gapped) for (const e of P.all) if (e.owner && !e.story && set.has(e.owner.id) && !set.has(e.it.id)) stay.push([e.it, e.abs]);
  for (const id of ids) for (const e of P.all) for (const k of ['tin', 'tout']) if (e.it[k]?.id === id) delete e.it[k];
  take(S, ids, { hole: gapped }); for (const [k, abs] of stay) attach(S, k, abs, k.lane);
}
/** [a, b] 사이를 잘라 낸다. gapped면 빈 클립을 남긴다. 그 안에서 시작한 매달린 클립은 keep이면 남긴다 */
export function cutOut(S, a, b, { gapped = false, keep = false } = {}) {
  const end = durOf0(S); b = Math.min(b, end); if (!(b > a)) return; const i = cutAt(S, a), j = cutAt(S, b, false), P = layout(S, true), gone = S.spine.slice(i, j), K = gone.flatMap(g => (g.kids || []).map(k => [k, P.by.get(k.id).abs])), tin = i ? null : null;
  S.spine.splice(i, j - i, ...(gapped ? [gap(b - a)] : [])); if (S.spine[i]?.tin && !gapped) delete S.spine[i].tin; void tin;
  if (keep) for (const [k, abs] of K) attach(S, k, gapped ? abs : a, k.lane);
}

/* ---------- 자르기와 다듬기 ---------- */
/** t에서 자른다. ids가 없으면 기본 스토리라인만, 'all'이면 겹친 것을 모두 */
export function blade(S, t, ids) {
  const P = layout(S, true), made = []; const hit = e => t > e.abs && t < e.end && e.it.type !== 'story' && (ids === 'all' ? true : ids?.length ? ids.includes(e.it.id) : !e.owner);
  for (const e of P.all.filter(hit)) { const r = cleave(e.it, e.it.start + t - e.abs); if (e.owner && !e.story) { r.at = e.it.at + t - e.abs; e.owner.kids.push(r); } else e.arr.splice(e.arr.indexOf(e.it) + 1, 0, r); made.push(r.id); }
  return made;
}
/** 앞이나 뒤 끝을 d만큼 옮긴다. 실제로 옮긴 만큼을 돌려준다. 기본 스토리라인과 이차 스토리라인에서는 뒤가 따라 움직인다(리플) */
export function trim(S, id, side, d, lib) {
  const e = layout(S, true).by.get(id); if (!e) return 0; const it = e.it, [lo, hi] = range(it, lib), fd = S.fd;
  if (it.type === 'story') return trim(S, (side === 'l' ? it.items[0] : it.items.at(-1)).id, side, d, lib);
  if (side === 'l') {
    d = Math.max(Math.min(d, it.dur - fd), Math.ceil((lo - it.start) / fd) * fd); if (e.owner && !e.story) d = Math.max(d, -e.abs); it.start += d; it.dur -= d;
    if (e.owner && !e.story) { const L = e.owner; it.at += d; if (it.at < L.start || it.at >= L.start + L.dur) { const abs = e.abs + d; e.arr.splice(e.arr.indexOf(it), 1); attach(S, it, abs, it.lane); } } else if (e.story && !e.i) { e.story.at += d; const abs = layout(S, true).by.get(e.story.id).abs; const L = e.owner; if (e.story.at < L.start || e.story.at >= L.start + L.dur) { L.kids.splice(L.kids.indexOf(e.story), 1); attach(S, e.story, abs, e.story.lane); } }
    for (const k of it.kids || []) if (k.at < it.start) k.at = it.start;
  } else { d = Math.min(Math.max(d, fd - it.dur), Math.floor((hi - it.start - it.dur) / fd) * fd); it.dur += d; for (const k of it.kids || []) k.at = Math.min(k.at, it.start + it.dur - fd); if (it.type === 'gap') delete it.auto; }
  return d;
}
/** 컷만 옮긴다(롤). id는 컷 오른쪽 클립. 전체 길이는 그대로 */
export function roll(S, id, d, lib) {
  const e = layout(S, true).by.get(id), b = e?.it, a = e?.arr[e.i - 1]; if (!a || (e.owner && !e.story)) return 0; const fd = S.fd, [, hi] = range(a, lib), [lo] = range(b, lib);
  d = Math.max(Math.min(d, b.dur - fd, Math.floor((hi - a.start - a.dur) / fd) * fd), fd - a.dur, Math.ceil((lo - b.start) / fd) * fd); const A = new Map((b.kids || []).map(k => [k, k.at - b.start]));
  a.dur += d; b.start += d; b.dur -= d; if (!e.owner) reseat(S, [[a, -d], [b, d]], A, e.abs); return d;
}
/** 롤이나 슬라이드로 컷이 지나간 매달린 클립을 새 주인에게 옮겨 붙인다(화면에서는 제자리) */
function reseat(S, pairs, A, cut) {
  const P = layout(S, true), move = []; for (const [it] of pairs) for (const k of [...(it.kids || [])]) { const abs = A.has(k) ? cut + A.get(k) : P.by.get(k.id).abs, me = P.by.get(it.id); if (abs < me.abs || abs >= me.end) { it.kids.splice(it.kids.indexOf(k), 1); move.push([k, abs]); } else k.at = it.start + abs - me.abs; }
  for (const [k, abs] of move) attach(S, k, abs, k.lane);
}
/** 자리와 길이는 두고 보이는 부분만 바꾼다(슬립) */
export function slip(S, id, d, lib) { const e = layout(S, true).by.get(id), it = e?.it; if (!it) return 0; const [lo, hi] = range(it, lib); d = Math.max(Math.min(d, hi - it.dur - it.start), lo - it.start); if (!Number.isFinite(d)) return 0; it.start += d; for (const k of it.kids || []) k.at += d; return d; }
/** 클립을 양옆 클립 사이에서 밀고, 양옆이 늘고 준다(슬라이드) */
export function slide(S, id, d, lib) {
  const e = layout(S, true).by.get(id), a = e?.arr[e.i - 1], b = e?.arr[e.i + 1]; if (!e || !a || !b || (e.owner && !e.story)) return 0; const fd = S.fd, [, hi] = range(a, lib), [lo] = range(b, lib), P = layout(S, true), K = new Map([a, b].flatMap(x => (x.kids || []).map(k => [k, P.by.get(k.id).abs])));
  d = Math.max(Math.min(d, b.dur - fd, Math.floor((hi - a.start - a.dur) / fd) * fd), fd - a.dur, Math.ceil((lo - b.start) / fd) * fd); a.dur += d; b.start += d; b.dur -= d;
  if (!e.owner) for (const x of [a, b]) for (const k of [...(x.kids || [])]) { x.kids.splice(x.kids.indexOf(k), 1); attach(S, k, K.get(k), k.lane); } return d;
}

/* ---------- 옮기기 ---------- */
/** 고른 것을 기본 스토리라인의 before 앞으로 옮긴다(before가 없으면 맨 뒤). story를 주면 그 이차 스토리라인으로 */
export function moveInto(S, ids, before, story) {
  const P = layout(S, true); let arr = story ? P.by.get(story)?.it.items : S.spine; if (!arr) return []; const set = new Set(ids); let at = before ? arr.findIndex(x => x.id === before) : arr.length; while (at < arr.length && at >= 0 && set.has(arr[at].id)) at++; const anchor = arr[at]?.id;
  const got = take(S, ids), left = [], put = [];
  for (const o of got) { if (o.it.type === 'story') put.push(...o.it.items); else if (o.it.type !== 'cap') put.push(bare(o.it)); else left.push(o); }
  arr = story ? layout(S, true).by.get(story)?.it.items : S.spine; if (!arr) return []; const i = anchor ? arr.findIndex(x => x.id === anchor) : arr.length;
  if (story) for (const it of put) if (it.kids) { const K = it.kids; delete it.kids; for (const k of K) left.push({ it: k, abs: (got.find(g => g.it === it)?.abs || 0) + k.at - it.start, lane: k.lane }); }
  for (const it of put) delete it.tin; arr.splice(i < 0 ? arr.length : i, 0, ...put); for (const o of left) attach(S, o.it, o.abs, o.lane); return put.map(x => x.id);
}
/** 고른 것을 매달린 클립으로 옮긴다. to: { 번호: { abs, lane } }. 기본 스토리라인에서 떼면 뒤가 당겨지고, hole이면 빈 클립이 남는다 */
export function moveOut(S, ids, to, { hole = false } = {}) {
  const got = take(S, ids, { hole }), P = []; for (const o of got) { const w = to[o.it.id] || { abs: o.abs, lane: 1 }, K = o.it.kids; delete o.it.kids; delete o.it.tin; if (o.prim || o.story) delete o.it.tout; P.push([o.it, w]); for (const k of K || []) P.push([k, { abs: w.abs + k.at - o.it.start, lane: k.lane }]); }
  for (const [it, w] of P) attach(S, it, w.abs, w.lane || (it.type === 'cap' ? 0 : freeLane(S, w.abs, w.abs + durOf(it), 1))); return got.map(o => o.it.id);
}
/** 자리를 지키며 옮긴다(위치 도구, P). 떠난 자리에는 빈 클립이 남고 도착한 자리는 덮인다 */
export function place(S, ids, d) {
  const P = layout(S, true), prim = ids.filter(id => P.by.get(id) && !P.by.get(id).owner), rest = ids.filter(id => !prim.includes(id)), K = [];
  if (rest.length) moveOut(S, rest, Object.fromEntries(rest.map(id => { const e = P.by.get(id); return [id, { abs: Math.max(0, e.abs + d), lane: e.lane }]; })));
  const got = take(S, prim, { hole: true }).sort((a, b) => a.abs - b.abs); for (const o of got) { const n = Math.max(0, o.abs + d); overwrite(S, n, [o.it]); void K; } return ids;
}
/** 고른 클립을 d만큼 민다(, .). 매달린 것은 그 자리로, 기본 스토리라인은 위치 도구처럼 */
export const nudge = (S, ids, d) => place(S, ids, d);

/* ---------- 묶기와 풀기 ---------- */
/** 매달린 클립들을 이차 스토리라인으로 묶는다(⌘G) */
export function makeStory(S, ids) {
  const P = layout(S, true), E = ids.map(id => P.by.get(id)).filter(e => e?.owner && !e.story && !['cap', 'story'].includes(e.it.type)).sort((a, b) => a.abs - b.abs); if (!E.length) return null;
  const at = E[0].abs, lane = E[0].lane, items = []; let t = at; take(S, E.map(e => e.it.id)); for (const e of E) { let it = e.it; if (e.abs > t) { items.push(gap(e.abs - t)); t = e.abs; } if (e.abs < t) { const cut = t - e.abs; if (cut >= it.dur) continue; it.start += cut; it.dur -= cut; } items.push(bare(it)); t = Math.max(t, e.end); }
  const s = { id: uid('s'), type: 'story', name: '스토리라인', start: 0, dur: 0, items }; attach(S, s, at, lane); return s.id;
}
/** 이차 스토리라인을 낱개로 푼다(⇧⌘G) */
export function breakStory(S, id) { const e = layout(S, true).by.get(id); if (e?.it.type !== 'story') return []; const L = []; let t = e.abs; for (const q of e.it.items) { if (q.type !== 'gap') L.push([q, t]); t += q.dur; } take(S, [id]); for (const [q, abs] of L) { delete q.tin; delete q.tout; attach(S, q, abs, e.lane); } return L.map(x => x[0].id); }
/** 기본 스토리라인에서 들어 올린다(⌥⌘↑). 자리에는 빈 클립 */
export function lift(S, ids) { const P = layout(S, true), prim = ids.filter(id => P.by.get(id) && !P.by.get(id).owner && P.by.get(id).it.type !== 'gap'); const to = {}; for (const id of prim) { const e = P.by.get(id); to[id] = { abs: e.abs, lane: freeLane(S, e.abs, e.end, 1) }; } return moveOut2(S, prim, to); }
function moveOut2(S, ids, to) { const got = take(S, ids, { hole: true }); for (const o of got) { delete o.it.tin; delete o.it.tout; attach(S, o.it, to[o.it.id].abs, to[o.it.id].lane); } return ids; }
/** 매달린 클립으로 기본 스토리라인을 덮어쓴다(⌥⌘↓) */
export function sink(S, ids) { const P = layout(S, true), E = ids.map(id => P.by.get(id)).filter(e => e?.owner && e.it.type !== 'cap').sort((a, b) => a.abs - b.abs); take(S, E.map(e => e.it.id)); for (const e of E) overwrite(S, e.abs, e.it.type === 'story' ? e.it.items : [e.it]); return E.map(e => e.it.id); }
/** 고른 항목들로 새 스토리라인(컴파운드 클립의 속)을 만든다. 원래 자리에는 mk(속의 길이)가 돌려준 항목이 들어간다 */
export function compound(S, ids, mk) {
  const P = layout(S, true), E = ids.map(id => P.by.get(id)).filter(e => e && !(e.owner && ids.includes(e.owner.id)) && !(e.story && ids.includes(e.story.id))); if (!E.length) return null; const prim = E.filter(e => !e.owner).sort((a, b) => a.i - b.i), t0 = Math.min(...E.map(e => e.abs)), sub = { fd: S.fd, spine: [] }, first = prim[0], before = first && S.spine[prim.at(-1).i + 1]?.id;
  if (prim.length) { const lo = first.i, hi = prim.at(-1).i; if (hi - lo + 1 !== prim.length) { for (let i = lo; i <= hi; i++) if (!prim.some(e => e.i === i)) return null; } }
  take(S, E.map(e => e.it.id)); const rest = [], others = E.filter(e => e.owner); for (const e of prim) sub.spine.push(e.it); const base = first ? first.abs : t0;
  if (first) delete first.it.tin; for (const e of others) { const it = bare(e.it); attach(sub, it, e.abs - base, e.lane); } if (!prim.length && others.length === 1 && others[0].it.type === 'story') { sub.spine = others[0].it.items; } clean(sub);
  const dur = layout(sub, true).end, it = mk(sub.spine, dur); void rest; if (prim.length) { it.dur = prim.reduce((s, e) => s + e.it.dur, 0); const i = before ? S.spine.findIndex(x => x.id === before) : S.spine.length; S.spine.splice(i, 0, it); } else { it.dur = dur; attach(S, it, t0, others[0].lane); } return it.id;
}

/* ---------- 트랜지션 ---------- */
/** 컷에 트랜지션을 넣는다. id는 컷 오른쪽 클립, end면 마지막 클립의 끝 */
export function addTrans(S, id, make, end = false) {
  const e = layout(S, true).by.get(id); if (!e || e.it.type === 'story' || e.it.type === 'cap') return null; const t = { id: uid('t'), ...make }; if (end && e.arr[e.i + 1] && (!e.owner || e.story)) e.arr[e.i + 1].tin = t; else e.it[end ? 'tout' : 'tin'] = t; return t.id;
}
/** 번호로 트랜지션을 찾는다. { tr, it, key, e, a, b } a는 왼쪽 클립, b는 오른쪽 클립. abs, end는 걸친 시간 */
export function findTrans(S, id, L = layout(S)) {
  for (const e of L.all) for (const key of ['tin', 'tout']) { const tr = e.it[key]; if (tr?.id !== id) continue; const chain = !e.owner || e.story, prev = chain ? e.arr[e.i - 1] : null, D = tr.dur; return key === 'tin' ? { tr, it: e.it, key, e, a: prev || null, b: e.it, abs: prev ? e.abs - D / 2 : e.abs, end: prev ? e.abs + D / 2 : e.abs + D } : { tr, it: e.it, key, e, a: e.it, b: null, abs: e.end - D, end: e.end }; }
  return null;
}
/** 컷 양쪽에 트랜지션에 쓸 여분이 얼마나 있는지(한쪽 길이) */
export function handles(S, id, lib) { const e = layout(S).by.get(id), b = e?.it, a = e?.arr[e.i - 1]; if (!a) return Infinity; const ra = range(a, lib), rb = range(b, lib); return Math.max(0, Math.min(ra[1] - a.start - a.dur, b.start - rb[0])); }

/* ---------- 정보 ---------- */
export { toSrc, source, snapF };
