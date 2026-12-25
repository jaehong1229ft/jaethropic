// AI가 한 번에 한 일을 통째로 되돌린다. 그 사이 사용자가 고친 것은 건드리지 않는다.
//
// AI가 남긴 기록마다 세 가지를 견준다: 손대기 전(a), 손댄 뒤(b), 지금(now).
//   지금 값이 b와 같다  → AI가 만든 값 그대로다      → a로 되돌린다
//   지금 값이 b와 다르다 → 그 뒤에 사용자가 바꾸었다 → 그대로 두고 알려 준다
// 트랙, 조각, 효과, 음은 번호(id 또는 i)로 짝을 짓는다. 기록이 여럿이면 마지막 것부터 거꾸로 되돌린다.

import { NAME } from './names.js';

const WORD = { vol: '음량', pan: '팬', mute: '음소거', solo: '솔로', name: '이름', color: '색', inst: '악기', fx: '효과', mfx: '음 효과', p: '값', sends: '보내기', auto: '오토메이션', regions: '조각', notes: '음', b: '자리', len: '길이', lp: '되풀이', tempo: '빠르기', sig: '박자표', key: '조', chords: '화음 진행', markers: '구간 이름표', cycle: '되풀이 구간', cells: '라이브 루프', player: '연주자 값', steps: '스텝', tune: '음정', warp: '박자 맞춤', tracks: '트랙', scenes: '장면', out: '출력', metro: '메트로놈', tr: '반음 옮김', q: '자리 맞춤' };
const obj = v => v && typeof v === 'object', keyed = L => { if (!Array.isArray(L) || !L.length) return Array.isArray(L) ? 'any' : null; for (const k of ['id', 'i']) if (L.every(x => obj(x) && x[k] != null)) return k; return null; };
export function same(a, b) { if (a === b) return true; if (!obj(a) || !obj(b) || Array.isArray(a) !== Array.isArray(b)) return a === b || (a == null && b == null); const A = Object.keys(a), B = Object.keys(b); for (const k of new Set([...A, ...B])) if (!same(a[k], b[k])) return false; return true; }

/** now에서 a→b의 변화만 걷어 낸 값. at은 알림에 쓸 이름들, left에 남겨 둔 까닭을 모은다 */
function back(now, a, b, at, left, cnt) {
  if (same(a, b)) return now; if (same(now, b)) { cnt.n++; return a; } if (same(now, a)) return now;
  const K = [now, a, b].map(keyed), kind = K.find(k => k && k !== 'any'); if (K.every(Boolean) && kind && K.every(k => k === 'any' || k === kind)) return rows(now, a, b, kind, at, left, cnt);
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
/** 되돌린 뒤 없어진 버스나 묶음을 가리키는 곳을 정리한다 */
function sweep(P) { const ids = new Set(P.tracks.map(t => t.id)); let ch = false; const T = P.tracks.map(t => { const o = {}; if (t.out && !ids.has(t.out)) o.out = 'master'; if (t.in && !ids.has(t.in)) o.in = null; if (t.sends?.some(s => !ids.has(s.to))) o.sends = t.sends.filter(s => ids.has(s.to)); if (!Object.keys(o).length) return t; ch = true; return { ...t, ...o }; }); return ch ? { ...P, tracks: T } : P; }
const tell = at => { const named = at.filter(x => obj(x) && x.name).map(x => `'${x.name}'`), last = at.at(-1), w = [...at].reverse().find(x => typeof x === 'string' && WORD[x]); return last === '' ? `${named.at(-1) || '새로 만든 것'}은(는) 그 뒤에 직접 고치셔서 남겼습니다.` : `${named[0] ? named[0] + ': ' : ''}그 뒤에 직접 고치신 ${WORD[w] || '값'}은(는) 그대로 두었습니다.`; };

/** steps: AI가 남긴 기록들 [{a: 직전, b: 직후}] (일어난 순서) → { state, left: [까닭], n } */
export function unwind(now, steps) {
  let P = now; const left = [], cnt = { n: 0 }; for (const { a, b } of [...steps].reverse()) { const { assets: x, ...A } = a, { assets: y, ...B } = b, { assets, ...N } = P; void x; void y; P = { ...back(N, A, B, [], left, cnt), assets }; }
  return { state: cnt.n ? sweep(P) : now, left: [...new Set(left.map(tell))].slice(0, 12), n: cnt.n };
}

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
  undo() { const d = this.doc; if (this.gone) return { n: 0, left: [], gone: true }; const r = unwind(d.state, this.live.map(s => ({ a: s.prev.state, b: s.cur.state }))); if (r.n) { d.push(`${NAME[this.who] || this.who} 작업 되돌리기`, r.state); this.done = true; } return r; }
}
