// AI가 한 번에 한 일을 통째로 되돌린다. 그 사이 사용자가 고친 것은 건드리지 않는다.
//
// 세 가지 상태를 견주어 정한다: AI가 손대기 전(a), AI가 마지막으로 손댄 뒤(b), 지금(now).
//   지금 값이 b와 같다  → AI가 만든 값 그대로다     → a로 되돌린다
//   지금 값이 b와 다르다 → 그 뒤에 사용자가 바꾸었다 → 그대로 두고 알려 준다

import { findLayer, parentOf, updateLayer, walk } from '../engine/doc.js';

const SKIP = new Set(['kids', 'open', 'id']), NAME = { r: '픽셀', x: '위치', y: '위치', op: '불투명도', fill: '칠 불투명도', mode: '혼합 모드', name: '이름', vis: '보이기', mask: '마스크', fx: '효과', adj: '조정 값', fillDef: '칠', text: '글자', shape: '모양', smart: '원본', filters: '필터', clip: '자르기', lock: '잠금', tag: '색 표시' };
const keysOf = (...L) => new Set(L.flatMap(l => Object.keys(l || {})).filter(k => !SKIP.has(k))), sameOwn = (a, b) => { for (const k of keysOf(a, b)) if (a[k] !== b[k]) return false; return true; };
const flat = s => new Map([...walk(s.layers)].map(e => [e.layer.id, e.layer]));
const where = (s, id) => { const at = parentOf(s.layers, id); return { parent: at.parent?.id || null, below: at.list.slice(0, at.index).map(l => l.id).reverse() }; };
const order = (s, ids) => [...walk(s.layers)].filter(e => ids.has(e.layer.id)).map(e => (e.parent?.id || '') + '/' + e.layer.id).join();
function place(list, L, at) {               // 원래 있던 자리(같은 그룹, 같은 레이어 바로 위)에 다시 넣는다
  const host = at.parent && findLayer(list, at.parent)?.kids ? at.parent : null, put = arr => { const i = at.below.map(id => arr.findIndex(l => l.id === id)).find(i => i >= 0) ?? -1; return [...arr.slice(0, i + 1), L, ...arr.slice(i + 1)]; };
  return host ? updateLayer(list, host, g => ({ ...g, kids: put(g.kids) })) : put(list);
}
const drop = (list, id, keep) => list.flatMap(l => l.id === id ? (l.kids || []).filter(k => keep(k.id)) : l.kids ? [{ ...l, kids: drop(l.kids, id, keep) }] : [l]);

/**
 * steps: AI가 남긴 기록들 [{a: 직전 상태, b: 직후 상태}] (일어난 순서대로)
 * 돌려주는 값: { patch: 문서에 넣을 새 값 | null, left: [남겨 둔 까닭], n: 되돌린 수, blocked: 막힌 까닭 }
 */
export function unwind(now, steps) {
  if (steps.some(({ a, b }) => a.w !== b.w || a.h !== b.h || a.dpi !== b.dpi)) return { patch: null, left: [], n: 0, blocked: '캔버스 크기가 바뀐 작업이라, 그 뒤에 한 작업과 따로 떼어 되돌릴 수 없습니다.' };
  const seen = new Map(), left = []; let n = 0, L = now.layers, moved = false;
  for (const { a, b } of steps) {
    const A = flat(a), B = flat(b), both = new Set([...A.keys()].filter(id => B.has(id))); if (order(a, both) !== order(b, both)) moved = true;
    for (const id of new Set([...A.keys(), ...B.keys()])) {
      const x = A.get(id), y = B.get(id); if (x === y || (x && y && sameOwn(x, y))) continue; const s = seen.get(id);
      if (!s) seen.set(id, { a: x || null, b: y || null, at: x ? where(a, id) : null, with: y ? null : [...B.keys()].filter(k => !A.has(k)) }); else { s.b = y || null; if (!y) s.with = [...B.keys()].filter(k => !A.has(k)); }
    }
  }
  const made = new Set([...seen].filter(([, s]) => !s.a).map(([id]) => id)), kept = new Set(), title = l => `'${l.name}'`;
  for (const [id, s] of [...seen].reverse()) {                    // AI가 만든 레이어를 걷어 낸다
    if (s.a || !s.b) continue; const cur = findLayer(L, id); if (!cur) continue;
    if (!sameOwn(cur, s.b)) { kept.add(id); left.push(`${title(cur)} 레이어는 그 뒤에 직접 고치셔서 남겼습니다.`); continue; }
    const stay = [...walk(cur.kids || [])].some(e => made.has(e.layer.id) && !sameOwn(e.layer, seen.get(e.layer.id).b)); if (stay) { kept.add(id); continue; } L = drop(L, id, k => !made.has(k)); n++;
  }
  for (const [id, s] of seen) {
    if (!s.a) continue; const cur = findLayer(L, id);
    if (!s.b) {                                                   // AI가 지우거나 합친 레이어를 되살린다
      if (cur) continue; if (s.with?.some(k => kept.has(k))) { left.push(`${title(s.a)} 레이어는 합친 결과를 직접 고치셔서 되살리지 않았습니다.`); continue; }
      const kids = s.a.kids && s.a.kids.filter(k => !findLayer(L, k.id)); L = place(L, kids ? { ...s.a, kids } : s.a, s.at); n++; continue;
    }
    if (!cur) continue; const patch = {}, no = new Set();
    for (const k of keysOf(s.a, s.b)) { if (s.a[k] === s.b[k]) continue; if (cur[k] === s.b[k]) patch[k] = s.a[k]; else if (cur[k] !== s.a[k]) no.add(NAME[k] || k); }
    if (Object.keys(patch).length) { L = updateLayer(L, id, patch); n++; } if (no.size) left.push(`${title(cur)}의 ${[...no].join(', ')}은(는) 그 뒤에 직접 고치셔서 그대로 두었습니다.`);
  }
  const patch = L !== now.layers ? { layers: L } : {}, first = steps[0].a, last = steps.at(-1).b;
  for (const k of ['guides', 'paths', 'path', 'saved', 'sel']) if (first[k] !== last[k] && now[k] === last[k]) { patch[k] = first[k]; if (k !== 'path') n++; }
  if (moved) left.push('레이어 순서를 바꾼 것은 되돌리지 않았습니다. 레이어 패널에서 끌어 옮기세요.');
  return { patch: Object.keys(patch).length ? patch : null, left, n };
}

/** AI의 작업 기록을 모으고 되돌린다 */
export class Trail {
  constructor(who) { this.who = who; this.log = []; this.doc = null; }
  /** 도구를 하나 실행할 때마다 부른다: 새로 생긴 이 AI의 기록을 적어 둔다 */
  gather(doc, from) {
    if (!doc) return; if (this.doc !== doc) { this.doc = doc; this.log = []; } const H = doc.history, i0 = Math.max(1, from ? H.indexOf(from) + 1 : 1);
    for (let i = i0; i <= doc.hi; i++) if (H[i].by === this.who && !this.log.some(s => s.cur === H[i])) this.log.push({ prev: H[i - 1], cur: H[i] });
  }
  /** 아직 문서에 살아 있는 기록만. 사용자가 실행 취소로 이미 되돌린 것은 뺀다 */
  get live() { const H = this.doc?.history || []; return this.log.filter(({ cur }) => !cur.dead && H.indexOf(cur) <= this.doc.hi); }
  get before() { return this.live[0]?.prev.state; }
  get gone() { return !this.live.length; }
  /** 이 AI의 작업 뒤로 아무도 손대지 않았는가 */
  get clean() { const H = this.doc.history, L = this.live, a = H.indexOf(L[0].cur), b = H.indexOf(L.at(-1).cur); return a > 0 && b === this.doc.hi && b - a + 1 === L.length; }
  undo({ all = false } = {}) {
    const d = this.doc, name = { claude: 'Claude', gpt: 'GPT' }[this.who] || this.who, label = `${name} 작업 되돌리기`;
    if (this.gone) return { n: 0, left: [], gone: true };
    if (all || this.clean) { const n = this.live.length, { active, sel, target, ...rest } = this.before; void target; const have = id => findLayer(rest.layers, id), now = d.state.active.filter(have); d.push(label, { ...rest, sel, active: now.length ? now : active, target: 'px' }); this.done = true; return { n, left: [] }; }
    const r = unwind(d.state, this.live.map(s => ({ a: s.prev.state, b: s.cur.state }))); if (r.blocked) return r;
    if (r.patch) { const ids = r.patch.layers ? d.state.active.filter(id => findLayer(r.patch.layers, id)) : d.state.active; d.push(label, { ...r.patch, active: ids.length ? ids : [r.patch.layers.at(-1)?.id].filter(Boolean), target: 'px' }); this.done = true; } return r;
  }
}
