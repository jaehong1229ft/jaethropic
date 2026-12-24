// 프로젝트의 모양. 고칠 때는 늘 새 객체를 만든다(그래서 되돌리기는 옛 객체를 다시 쓰는 것으로 끝난다).
//
// Project { v, name, tempo:[{b,bpm}], sig:[{b,n,d}], key:{root,scale}, cycle:{on,a,b}, metro:{on,count,vol}, tracks, chords, markers, scenes, assets }
// Track { id, kind: audio|inst|stack|bus|master, name, color, icon, vol, pan, mute, solo, arm, mon, input, out, in(묶음 id), sends:[{to,vol,pre}], patch,
//         inst:{type,p}, mfx:[{id,type,on,p}], fx:[{id,type,on,p,sc}], auto:{자리:{pts:[{b,v,c}]}}, amode, regions, cells:{장면:region} }
// Region 공통 { id, kind, b(박), len(박), lp(되풀이까지 더한 길이, 없으면 null), name, color, mute, by }
//   midi   { notes:[{i,b,l,p,v}], cc:[{b,k,v}], off, q, qs, sw, tr, vo }
//   player { player:{role,style,…} }        steps { steps:{n, rate, rows:[{p,name,on:[…]}]} }
//   audio  { a, off(초, 바꾸기 전 원본의 자리), g(dB), fi, fo(초), rev, st(반음), ct(센트), r(빠르기 배), follow, sb(원래 빠르기), warp:[[원본초,새초]], tune:[…], takes, comp }

import { TempoMap } from '../music/time.js';
import { patch, fullInst, fullFx } from '../music/patches.js';

export const VERSION = 1;
let seq = 0; const stamp = Date.now().toString(36);
export const uid = (p = 'x') => p + stamp + (seq++).toString(36);
/** 파스텔 트랙 색 */
export const COLORS = ['#B9A7E6', '#9FB6EE', '#94CDE6', '#92D6CB', '#A6D8A0', '#CFDB95', '#EFD68C', '#F3BE93', '#F0A79C', '#EBA6C1', '#D5A8DE', '#B4BCC9'];
const pick = () => COLORS[Math.floor(Math.random() * COLORS.length)];

export const fxOf = list => list.map(f => ({ id: uid('f'), on: true, ...fullFx(f), ...(f.sc ? { sc: f.sc } : {}) }));
export function track(kind, o = {}) {
  const t = { id: uid('t'), kind, name: { audio: '오디오', inst: '악기', stack: '묶음', bus: '버스' }[kind] || kind, color: pick(), icon: { audio: 'mic', inst: 'keys', stack: 'stack', bus: 'bus' }[kind] || 'master', vol: 0, pan: 0, mute: false, solo: false, arm: false, mon: false, input: 0, out: 'master', in: null, sends: [], patch: '', mfx: [], fx: [], auto: {}, amode: 'read', regions: [], cells: {}, ...o };
  if (kind === 'inst' && !t.inst) usePatch(t, patch('빈티지 틴')); return t;
}
/** 라이브러리의 소리를 트랙에 건다(새 트랙 객체를 돌려준다) */
export function usePatch(t, p) { if (p.inst) t.inst = fullInst(p.inst); t.fx = fxOf(p.fx); t.patch = p.name; t.icon = p.icon; return t; }
export const isDrum = t => !!(t.inst && ((t.inst.type === 'sf' && t.inst.p.bank >= 120) || t.inst.type === 'drums' || (t.inst.type === 'sampler' && t.inst.p.mode === 'slice')));
export const region = (kind, o) => ({ id: uid('r'), kind, b: 0, len: 4, lp: null, name: '', mute: false, ...(kind === 'midi' ? { notes: [], cc: [], off: 0, q: 0, qs: 100, sw: 0, tr: 0, vo: 0 } : kind === 'audio' ? { off: 0, g: 0, fi: 0, fo: 0, rev: false, st: 0, ct: 0, r: 1, follow: false, sb: 0, warp: null, tune: null, takes: null, comp: null } : {}), ...o });

/** 처음부터 걸어 두는 리미터: 소리가 0 dB를 넘어 찌그러지는 것을 막는다. 마스터링을 하면 새 효과로 바뀐다 */
export const guard = () => fxOf([{ type: 'limiter', p: { gain: 0, ceil: -1 } }]).map(f => ({ ...f, auto: true }));
export function blank(o = {}) {
  const rev = track('bus', { id: 'bus-room', name: '공간(리버브)', color: '#B4BCC9', icon: 'bus', fx: fxOf([{ type: 'reverb', p: { type: 'hall', decay: 2.4, mix: 100 } }]) }), dly = track('bus', { id: 'bus-echo', name: '메아리(딜레이)', color: '#B4BCC9', icon: 'bus', fx: fxOf([{ type: 'delay', p: { rate: '0.75', ping: true, mix: 100 } }]) });
  return { v: VERSION, name: '제목 없음', tempo: [{ b: 0, bpm: 120 }], sig: [{ b: 0, n: 4, d: 4 }], key: { root: 0, scale: 'major' }, cycle: { on: false, a: 0, b: 16 }, metro: { on: false, rec: true, count: 1, vol: -8 }, tracks: [rev, dly, track('master', { id: 'master', name: '스테레오 출력', color: '#B4BCC9', out: null, fx: guard() })], chords: [], markers: [], scenes: [1, 2, 3, 4, 5, 6].map(i => ({ id: 's' + i, name: '장면 ' + i })), assets: {}, ...o };
}
const maps = new WeakMap();
export const mapOf = P => { let m = maps.get(P.tempo); if (!m || m.sig !== P.sig) { m = new TempoMap(P.tempo, P.sig); m.sig = P.sig; maps.set(P.tempo, m); } return m; };
export const span = r => Math.max(r.len, r.lp || 0);
export const endOf = P => { const m = mapOf(P); let e = 0; for (const t of P.tracks) for (const r of t.regions) e = Math.max(e, r.b + span(r)); return e; };
/** 곡 길이(박): 마지막 조각까지, 적어도 32마디 */
export const lengthOf = P => { const m = mapOf(P), e = endOf(P), min = m.bar(33); return Math.max(min, m.barStart(e) + m.barLen(e) * 8); };
export const trackOf = (P, id) => P.tracks.find(t => t.id === id);
export const findRegion = (P, id) => { for (const t of P.tracks) { const r = t.regions.find(r => r.id === id); if (r) return { t, r }; } for (const t of P.tracks) for (const s in t.cells) if (t.cells[s].id === id) return { t, r: t.cells[s], cell: s }; return null; };

/** 저장된 파일을 읽어 지금 형식으로 맞춘다. 빠진 값은 기본값으로 채운다 */
export function load(j) {
  if (!j || typeof j !== 'object' || !Array.isArray(j.tracks)) throw new Error('가락 프로젝트 파일이 아닙니다'); if (j.v > VERSION) throw new Error('더 새로운 가락에서 만든 파일입니다. 앱을 새 판으로 바꿔 주세요');
  const B = blank(), P = { ...B, ...j, v: VERSION }; P.tracks = j.tracks.map(t => { const n = { ...track(t.kind === 'inst' ? 'inst' : t.kind, {}), ...t }; if (n.inst) n.inst = fullInst(n.inst); n.fx = (n.fx || []).map(f => ({ ...f, p: fullFx(f).p })); n.regions = (n.regions || []).map(r => ({ ...region(r.kind, {}), ...r })); n.cells = Object.fromEntries(Object.entries(n.cells || {}).map(([k, r]) => [k, { ...region(r.kind, {}), ...r }])); return n; });
  if (!P.tracks.some(t => t.id === 'master')) P.tracks.push(B.tracks.find(t => t.id === 'master')); return P;
}
/** 저장할 때 화면에만 쓰는 값을 뺀다 */
export const dump = P => JSON.stringify({ ...P, tracks: P.tracks.map(t => ({ ...t, arm: false, mon: false })) });
