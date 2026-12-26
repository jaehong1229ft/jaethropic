// AI가 한 번에 한 일을 통째로 되돌린다. 그 사이 사용자가 고친 것은 건드리지 않는다.
//
// AI가 남긴 기록마다 세 가지를 견준다: 손대기 전(a), 손댄 뒤(b), 지금(now). 마지막 기록부터 거꾸로 한다.
//   지금 값이 b와 같다  → AI가 만든 값 그대로다      → a로 되돌린다
//   지금 값이 b와 다르다 → 그 뒤에 사용자가 바꾸었다 → 그대로 두고 알려 준다
// 클립, 효과, 마커, 매달린 클립은 번호(id)로 짝을 짓는다.
//
// 자르기나 지우기처럼 타임라인의 뼈대를 바꾼 일은 값마다 따로 되돌리면 같은 장면이 두 번 나올 수 있다.
// 그래서 사용자가 그 뒤에 같은 곳의 뼈대를 또 고쳤으면 섞지 않고, 하기 전 모습을 새 프로젝트로 만들어 준다.

import { uid } from '../model/doc.js';
import { edit, layout } from '../model/seq.js';
import { NAME } from './names.js';

const WORD = { name: '이름', start: '쓰는 부분', dur: '길이', at: '자리', lane: '층', x: '자리와 크기', a: '소리', fx: '효과', afx: '소리 효과', p: '값', m: '마스크', off: '켜고 끄기', ret: '속도', tin: '트랜지션', tout: '트랜지션', markers: '마커', kids: '매달린 클립', items: '스토리라인', spine: '타임라인', role: '역할', arole: '역할', note: '메모', rate: '평점', kw: '키워드', clips: '클립', projects: '프로젝트', events: '이벤트', cap: '자막 모양', w: '크기', h: '크기', fd: '프레임 수', beat: '박자 눈금', kind: '종류' };
const obj = v => v && typeof v === 'object', keyed = L => { if (!Array.isArray(L) || !L.length) return Array.isArray(L) ? 'any' : null; return L.every(x => obj(x) && x.id != null) ? 'id' : null; };
export function same(a, b) { if (a === b) return true; if (!obj(a) || !obj(b) || Array.isArray(a) !== Array.isArray(b)) return a === b || (a == null && b == null); const A = Object.keys(a), B = Object.keys(b); for (const k of new Set([...A, ...B])) if (!same(a[k], b[k])) return false; return true; }

/** now에서 a→b의 변화만 걷어 낸 값. at은 알림에 쓸 이름들, left에 남겨 둔 까닭을 모은다 */
function back(now, a, b, at, left, cnt) {
  if (same(a, b)) return now; if (same(now, b)) { cnt.n++; return a; } if (same(now, a)) return now;
  const K = [now, a, b].map(v => v == null ? 'any' : keyed(v)); if (K.includes('id') && K.every(Boolean)) { const r = rows(now || [], a || [], b || [], 'id', at, left, cnt); return r.length || a ? r : undefined; }
  if ([now, a, b].every(v => obj(v) && !Array.isArray(v))) { const out = { ...now }; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { if (same(a[k], b[k])) continue; const v = back(now[k], a[k], b[k], [...at, k], left, cnt); if (v === undefined) delete out[k]; else out[k] = v; } return out; }
  left.push(at); return now;
}
function rows(now, a, b, key, at, left, cnt) {
  const A = new Map(a.map(x => [x[key], x])), B = new Map(b.map(x => [x[key], x])), had = new Set(now.map(x => x[key])); let out = [];
  for (const x of now) { const k = x[key], p = A.get(k), q = B.get(k), here = [...at, x]; if (!p && q) { if (same(x, q)) cnt.n++; else { out.push(x); left.push([...here, '']); } } else out.push(p && q ? back(x, p, q, here, left, cnt) : x); }
  // AI가 지운 것을 원래 이웃 옆에 되살린다
  a.forEach((x, i) => { const k = x[key]; if (B.has(k) || had.has(k)) return; let j = -1; for (let q = i - 1; q >= 0 && j < 0; q--) j = out.findIndex(y => y[key] === a[q][key]); out.splice(j + 1, 0, x); cnt.n++; });
  // AI가 순서만 바꾸었고 사용자가 그 뒤로 건드리지 않았으면 순서도 되돌린다
  const both = L => L.map(x => x[key]).filter(k => A.has(k) && B.has(k)), o = both(out).join('\n'); if (key === 'id' && both(b).join('\n') !== both(a).join('\n') && o === both(b).join('\n')) { const rank = new Map(a.map((x, i) => [x[key], i])), mine = out.filter(x => A.has(x[key]) && B.has(x[key])).sort((x, y) => rank.get(x[key]) - rank.get(y[key])); out = out.map(x => A.has(x[key]) && B.has(x[key]) ? mine.shift() : x); cnt.n++; }
  return out;
}
/* ---------- 타임라인 하나 ---------- */
/** 타임라인의 뼈대: 어느 클립이 어디에 얼마나 놓였는지. 색이나 음량 같은 값은 넣지 않는다 */
function shape(S) { const L = layout(S), M = new Map(); for (const e of L.all) M.set(e.it.id, { it: e.it, k: [e.owner?.it?.id ?? e.owner?.id ?? '', e.story?.id ?? '', e.it.start, e.it.dur, e.it.at ?? '', e.it.lane ?? '', JSON.stringify(e.it.ret?.seg ?? '')].join('|') }); return { M, order: S.spine.map(x => x.id) }; }
const kept = (A, B) => { const a = A.order.filter(id => B.M.has(id)).join(), b = B.order.filter(id => A.M.has(id)).join(); return a === b; };
/** 되돌린 타임라인. 섞을 수 없으면 null */
function undoSeq(now, a, b, at, left, cnt) {
  if (same(now, b)) { cnt.n++; return a; } const A = shape(a), B = shape(b), N = shape(now), bone = [...A.M].filter(([id, x]) => B.M.get(id)?.k !== x.k).map(([id]) => id), born = [...B.M.keys()].filter(id => !A.M.has(id));
  if (bone.length || !kept(A, B)) {
    const spine = new Set(B.order), moved = !kept(B, N) || N.order.some(id => !B.M.has(id)) || [...B.M].some(([id, x]) => (spine.has(id) || bone.includes(id) || born.includes(id)) && N.M.get(id)?.k !== x.k); if (moved || born.some(id => !same(N.M.get(id).it, B.M.get(id).it))) return null;
  }
  return edit(back(now, a, b, at, left, cnt), () => {})[0];
}

/* ---------- 보관함 ---------- */
const FORMER = who => ` (${NAME[who] || who} 작업 전)`;
/** steps: AI가 남긴 기록들 [{a: 직전, b: 직후}] (일어난 순서) → { state, left: [까닭], n, copies: [새 프로젝트] }. 파일 정보(media)는 사실이라 되돌리지 않는다 */
export function unwind(now, steps, who = '') {
  let P = now; const left = [], notes = [], copies = [], cnt = { n: 0 }, stuck = new Set(), first = new Map(); for (const { a, b } of steps) for (const k of ['projects', 'clips']) for (const id in a[k]) if (!first.has(id) && a[k][id].spine && !same(a[k][id], b[k][id])) first.set(id, { S: a[k][id], lib: a });
  for (const { a, b } of [...steps].reverse()) {
    const out = { ...P }; for (const k of ['projects', 'clips']) {
      const D = { ...P[k] }; for (const id of new Set([...Object.keys(a[k]), ...Object.keys(b[k])])) {
        const x = a[k][id], y = b[k][id], z = P[k][id]; if (stuck.has(id) || same(x, y)) continue; if (!x) { if (!z) continue; if (same(z, y) && !used(out, id, k)) { delete D[id]; cnt.n++; } else if (!same(z, y)) left.push([z, '']); continue; } if (!y) { if (!z) { D[id] = x; cnt.n++; } continue; } if (!z) continue;
        if (x.spine) { const c = { n: 0 }, l = [], r = undoSeq(z, x, y, [z], l, c); if (!r) { stuck.add(id); continue; } cnt.n += c.n; left.push(...l); D[id] = r; } else D[id] = back(z, x, y, [z], left, cnt);
      } out[k] = D;
    } out.events = undoEvents(P.events, a.events, b.events, left, cnt); for (const k of ['name', 'cap']) if (!same(a[k], b[k])) out[k] = back(P[k], a[k], b[k], [k], left, cnt); P = out;
  }
  for (const id of stuck) { const f = first.get(id), cur = P.projects[id] || P.clips[id]; if (!f || !cur) continue; const p = { ...f.S, id: uid('p'), name: f.S.name + FORMER(who), made: Date.now() }; for (const x of ['kind', 'media', 'added', 'rate', 'kw', 'note', 'markers', 'sync']) delete p[x]; const need = {}, go = S => { for (const e of layout(S).all) { const c = e.it.comp; if (c && !P.clips[c] && f.lib.clips[c] && !need[c]) { need[c] = f.lib.clips[c]; go(need[c]); } } }; go(p); P = { ...P, clips: { ...P.clips, ...need }, projects: { ...P.projects, [p.id]: p } }; copies.push(p.id); cnt.n++; notes.push(`'${cur.name}'은(는) 그 뒤에 직접 고치신 곳과 겹쳐서 그대로 두고, 하기 전 모습을 새 프로젝트 '${p.name}'(으)로 만들었습니다.`); }
  const state = sweep(P, now), moved = !same(state.events, now.events), n = cnt.n || +moved; return { state: n ? state : now, left: [...new Set([...notes, ...left.map(tell)])].slice(0, 12), n, copies };
}
/** 이벤트: 이름은 값으로 되돌리고, 안에 든 클립과 프로젝트는 AI가 옮긴 것만 원래 이벤트로 돌려놓는다 */
function undoEvents(now, a, b, left, cnt) {
  if (same(a, b)) return now; const LISTS = ['clips', 'projects'], home = E => new Map(E.flatMap(e => LISTS.flatMap(k => e[k].map(id => [id, e.id])))), by = E => new Map(E.map(e => [e.id, e])), bare = ({ clips: _, projects: __, ...r }) => r, A = by(a), B = by(b), HA = home(a), HB = home(b), HN = home(now);
  const out = now.filter(e => A.has(e.id) || !B.has(e.id) || !same(e, B.get(e.id))).map(e => { const x = A.get(e.id), y = B.get(e.id); return x && y ? { ...e, ...back(bare(e), bare(x), bare(y), [e], left, cnt) } : e; }); for (const [i, e] of a.entries()) if (!B.has(e.id) && !out.some(x => x.id === e.id)) { out.splice(i, 0, { ...e, clips: [], projects: [] }); cnt.n++; }
  if (out.length < now.length) cnt.n++; const live = new Set(out.map(e => e.id)), want = new Map([...new Set([...HA.keys(), ...HN.keys()])].map(id => { const x = HA.get(id), n = HN.get(id); return [id, x && live.has(x) && x !== HB.get(id) && n === HB.get(id) ? x : live.has(n) ? n : x && live.has(x) ? x : out[0].id]; }));
  return out.map(e => { const n = now.find(x => x.id === e.id), r = { ...e }; for (const k of LISTS) { const base = [...(n && same(n[k], B.get(e.id)?.[k]) ? A.get(e.id)?.[k] || n[k] : n?.[k] || A.get(e.id)?.[k] || []), ...(n?.[k] || [])], all = [...A.values(), ...now].flatMap(x => x[k]), L = [...new Set([...base, ...all])].filter(id => want.get(id) === e.id); r[k] = same([...L].sort(), [...e[k]].sort()) ? e[k] : L; } return r; });
}
/** 어딘가에서 이 컴파운드 클립을 쓰고 있는가 */
function used(lib, id, k) { if (k !== 'clips') return false; for (const D of [lib.projects, lib.clips]) for (const s in D) if (D[s].spine && s !== id && layout(D[s]).all.some(e => e.it.comp === id)) return true; return false; }
/** 이벤트의 목록과 실제로 있는 것을 맞춘다. 없는 컴파운드 클립을 가리키는 데가 있으면 되살린다 */
function sweep(lib, was) {
  let clips = lib.clips; for (const D of [lib.projects, lib.clips]) for (const s in D) if (D[s].spine) for (const e of layout(D[s]).all) if (e.it.comp && !clips[e.it.comp] && was.clips[e.it.comp]) clips = { ...clips, [e.it.comp]: was.clips[e.it.comp] };
  const seen = new Set(), only = (L, D) => { const r = L.filter(id => D[id] && !seen.has(id) && seen.add(id)); return r.length === L.length ? L : r; }, E = lib.events.map(e => { const c = only(e.clips, clips), p = only(e.projects, lib.projects); return c === e.clips && p === e.projects ? e : { ...e, clips: c, projects: p }; }), C = Object.keys(clips).filter(id => !seen.has(id)), Q = Object.keys(lib.projects).filter(id => !seen.has(id));
  if (E[0] && C.length + Q.length) E[0] = { ...E[0], clips: [...E[0].clips, ...C], projects: [...E[0].projects, ...Q] }; return { ...lib, clips, events: E };
}
const tell = at => { const named = at.filter(x => obj(x) && x.name).map(x => `'${x.name}'`), last = at.at(-1), w = [...at].reverse().find(x => typeof x === 'string' && WORD[x]); return last === '' ? `${named.at(-1) || '새로 만든 것'}은(는) 그 뒤에 직접 고치셔서 남겼습니다.` : `${named[0] ? named[0] + ': ' : ''}그 뒤에 직접 고치신 ${WORD[w] || '값'}은(는) 그대로 두었습니다.`; };

/** AI의 작업 기록을 모으고 되돌린다 */
export class Trail {
  constructor(who) { this.who = who; this.log = []; this.doc = null; }
  /** 도구를 하나 실행할 때마다 부른다: 새로 생긴 이 AI의 기록을 적어 둔다 */
  gather(doc, from) {
    if (!doc) return; if (this.doc !== doc) { this.doc = doc; this.log = []; } while (from?.next) from = from.next; const H = doc.history, i0 = Math.max(1, from ? H.indexOf(from) + 1 : 1);
    for (let i = i0; i <= doc.hi; i++) if (H[i].by === this.who && !this.log.some(s => s.cur === H[i])) this.log.push({ prev: H[i - 1], cur: H[i] });
  }
  /** 아직 살아 있는 기록만. 사용자가 실행 취소로 이미 되돌린 것은 뺀다 */
  get live() { const H = this.doc?.history || []; return this.log.filter(({ cur }) => !cur.dead && H.indexOf(cur) <= this.doc.hi); }
  get before() { return this.live[0]?.prev.state; }
  get gone() { return !this.live.length; }
  undo() { const d = this.doc; if (this.gone) return { n: 0, left: [], gone: true }; const r = unwind(d.state, this.live.map(s => ({ a: s.prev.state, b: s.cur.state })), this.who); if (r.n) { d.push(`${NAME[this.who] || this.who} 작업 되돌리기`, r.state); this.done = true; } return r; }
}
