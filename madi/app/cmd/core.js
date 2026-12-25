// 명령의 뼈대. 메뉴, 단축키, 화면, Claude·GPT가 모두 같은 명령을 통해 보관함과 타임라인을 바꾼다.
// 설명 문자열 형식: "이름:종류=기본값 설명; ..."  이 문자열이 AI에게 주는 사용 설명서이기도 하다. 이름 뒤의 !는 꼭 있어야 한다는 뜻이다.
//
// 시간은 초(숫자)로 받는다. "00:01:12:05"처럼 타임코드로 적거나 'playhead', 'start', 'end'라고 적어도 된다.

import { uid, seqDur, durOf, source, srcDur, hasVideo } from '../model/doc.js';
import { layout, edit } from '../model/seq.js';
import { seqOf } from '../model/view.js';
import { SEC, flick, snapF, floorF, parseTc, nearestRate } from '../model/time.js';

export const COMMANDS = {};
export const GROUPS = [['lib', '보관함'], ['project', '프로젝트'], ['clip', '브라우저 클립'], ['edit', '편집'], ['item', '타임라인 클립'], ['pose', '자리와 크기'], ['fx', '효과'], ['color', '색'], ['trans', '트랜지션'], ['title', '타이틀과 생성기'], ['cap', '자막'], ['speed', '속도'], ['sound', '소리'], ['key', '키프레임'], ['mark', '마커'], ['auto', '자동'], ['play', '재생']];
const TYPES = { num: 1, int: 1, bool: 1, str: 1, time: 1, dur: 1, item: 1, items: 1, clip: 1, clips: 1, event: 1, project: 1, json: 1, color: 1, point: 1 };
export const parseSpec = s => (s || '').split(';').map(x => x.trim()).filter(Boolean).map(x => { const m = /^([\w]+)(!?):([^\s=]+)(?:=(\S+))?\s*(.*)$/.exec(x), t = m[3]; return { key: m[1], need: !!m[2], type: TYPES[t] ? t : 'enum', options: TYPES[t] ? null : t.split('|'), def: m[4], desc: m[5] }; });
/** def(번호, 이름, 받는 값 설명, 실행, 옵션). 옵션: ai=false면 AI에게 보이지 않는다. seq=true면 열린 타임라인이 있어야 한다 */
export function def(id, name, spec, run, o = {}) { COMMANDS[id] = { id, name, spec, params: parseSpec(spec), run, group: id.split('.')[0], ai: true, ...o }; }

export const err = (m, fix) => Object.assign(new Error(m), { fix, soft: true });
export const has = v => v !== undefined && v !== null && v !== '', lim = (v, a, b) => Math.max(a, Math.min(b, +v)), list = v => v == null || v === '' ? [] : Array.isArray(v) ? v : String(v).includes(',') ? String(v).split(',').map(x => x.trim()) : [v];
/** 새 물건으로 바꿔 끼운 사본 */
export const swap = (o, k, v) => ({ ...o, [k]: v });
export const without = (o, ...k) => { const r = { ...o }; for (const x of k) delete r[x]; return r; };

export class Ctx {
  constructor(app, by = 'me', o = {}) { this.app = app; this.by = by; this.o = o; }
  get lib() { return this.app.lib; } get sel() { return this.app.sel; } get ai() { return this.by !== 'me'; }
  get view() { return this.app.view; }
  /** 지금 열린 타임라인(프로젝트나 컴파운드 클립) */
  get S() { const S = seqOf(this.lib, this.view); if (!S) throw err('먼저 프로젝트를 만들거나 여세요.', { label: '새 프로젝트', open: 'newProject' }); return S; }
  get L() { return layout(this.S); }
  push(label, lib, o = {}) { this.app.doc.push(label, lib, { by: this.by, merge: this.o.merge || o.merge || null, view: this.view }); return lib; }
  /** 타임라인을 고친다. fn(초안) */
  edit(label, fn, o) { const S = this.S; if (this.base && this.base !== S) throw err('기다리는 동안 타임라인이 바뀌어 멈췄습니다. 다시 실행하세요.'); const [T, out] = edit(S, fn); if (T !== S) { this.put(label, T, o); if (this.base) this.base = this.S; } return out; }
  /** 오래 걸리는 분석을 시작하기 전에 부른다. 끝났을 때 타임라인이 그대로인지 확인한다 */
  watch() { this.base = this.S; }
  put(label, S, o) { const k = this.lib.projects[S.id] ? 'projects' : 'clips'; this.push(label, { ...this.lib, [k]: { ...this.lib[k], [S.id]: S } }, o); }
  /** 항목들의 설정만 바꾼다. fn(항목 초안, 자리) */
  change(label, ids, fn, o) { const set = new Set(ids); return this.edit(label, S => { for (const e of layout(S, true).all) if (set.has(e.it.id)) fn(e.it, e, S); }, o); }

  /* ---------- 값 읽기 ---------- */
  /** 타임라인의 자리. 숫자는 초 */
  time(v, d) {
    const S = this.S, fd = S.fd; if (!has(v)) { if (d === undefined) return snapF(this.app.now, fd); return typeof d === 'function' ? d() : d; } if (typeof v === 'number') return Math.max(0, snapF(flick(v), fd)); const s = String(v).trim();
    if (s === 'playhead') return snapF(this.app.now, fd); if (s === 'start') return 0; if (s === 'end') return seqDur(S); if (/^\d*\.?\d+$/.test(s)) return Math.max(0, snapF(flick(+s), fd)); const t = parseTc(s, fd, this.app.now); if (t == null) throw err(`'${v}'는 시각으로 읽을 수 없습니다. 초(예: 12.5)나 타임코드(예: 00:00:12:15)로 적으세요.`); return Math.max(0, t);
  }
  dur(v, d) { const fd = this.S.fd; if (!has(v)) return d; const t = typeof v === 'number' || /^\d*\.?\d+$/.test(v) ? flick(+v) : parseTc(String(v), fd, 0); if (t == null || !(t > 0)) throw err(`'${v}'는 길이로 읽을 수 없습니다. 초(예: 2.5)로 적으세요.`); return Math.max(fd, snapF(t, fd)); }
  /** 움직인 양. 음수도 된다. "3프레임"도 읽는다 */
  by_(v) { const fd = this.S.fd; if (typeof v === 'number') return snapF(flick(v), fd); const s = String(v).trim(), m = /^(-?)(.+)$/.exec(s), t = /^\d*\.?\d+$/.test(m[2]) ? flick(+m[2]) : parseTc(m[2], fd, 0); if (t == null) throw err(`'${v}'는 길이로 읽을 수 없습니다.`); return snapF(t, fd) * (m[1] ? -1 : 1); }
  /** 항목 하나의 자리 */
  item(ref) { const L = this.L; if (!has(ref)) { const E = this.items({}); return E[0]; } const e = L.by.get(ref) || L.all.find(x => x.it.name === ref); if (!e) throw err(`타임라인에 '${ref}' 클립이 없습니다.`); return e; }
  /** 고른 항목들. 고른 것이 없으면 재생선에 걸친 맨 위 클립. fit을 주면 그 일을 할 수 있는 것 가운데 맨 위(타이틀에 덮인 영상도 찾는다) */
  items(p, { gaps = false, near = true, fit } = {}) {
    const L = this.L, R = list(p.items ?? p.item); if (R.length === 1 && R[0] === 'all') return L.all.filter(e => e.it.type !== 'story' && (gaps || e.it.type !== 'gap')); if (R.length) return R.map(r => this.item(r)); const E = this.sel.items.map(id => L.by.get(id)).filter(e => e && (gaps || e.it.type !== 'gap')); if (E.length) return E;
    if (near) { const e = (fit && this.under(undefined, fit)) || this.under(); if (e) return [e]; } throw err('먼저 타임라인에서 클립을 고르세요.');
  }
  /** 시각 t에 보이는 맨 위 항목 */
  under(t = this.app.now, f = () => true) { const L = this.L, E = L.all.filter(e => t >= e.abs && t < e.end && !['gap', 'story', 'cap'].includes(e.it.type) && !e.it.off && f(e.it)); const v = E.filter(e => hasVideo(e.it, this.lib) && e.it.type !== 'adj'); return (v.length ? v : E).sort((a, b) => b.lane - a.lane)[0] || null; }
  clip(ref) { const C = this.lib.clips, r = has(ref) ? ref : this.sel.clips[0]; if (!has(r)) throw err('먼저 브라우저에서 클립을 고르세요.'); const c = C[r] || Object.values(C).find(c => c.name === r) || Object.values(C).find(c => c.media === r); if (!c) throw err(`브라우저에 '${r}' 클립이 없습니다.`); return c; }
  clips(p) { const R = list(p.clips ?? p.clip); if (R.length) return R.map(r => this.clip(r)); if (!this.sel.clips.length) throw err('먼저 브라우저에서 클립을 고르세요.'); return this.sel.clips.map(id => this.clip(id)); }
  event(ref) { const E = this.lib.events; const id = has(ref) ? ref : this.app.eventId; return E.find(e => e.id === id) || E.find(e => e.name === id) || E[0]; }
  project(ref) { const P = this.lib.projects; if (!has(ref)) { if (this.view?.kind === 'project') return P[this.view.id]; throw err('먼저 프로젝트를 고르세요.'); } const p = P[ref] || Object.values(P).find(p => p.name === ref); if (!p) throw err(`'${ref}' 프로젝트가 없습니다.`); return p; }
  /** 오래 걸리는 일. 누가 시켰는지 적어 두어, AI를 멈추면 그 AI가 시킨 일만 멈춘다 */
  work(title, fn, o) { return this.app.work(title, fn, { ...o, by: this.by }); }
  /** 고른 것으로 만든다. AI가 한 일은 화면에서 고른 것을 바꾸지 않는다 */
  pick(o) { if (!this.ai) this.app.pick(o); }

  /** 브라우저의 클립을 타임라인 항목으로. from과 to는 원본의 시각(초) */
  make(c, S, { from, to, only } = {}) {
    const fd = S.fd, m = c.kind === 'media' ? this.lib.media[c.media] : null; if (c.kind === 'media' && !m) throw err('이 클립의 파일 정보가 없습니다.'); const full = c.kind === 'comp' ? seqDur(c) : m.kind === 'image' ? flick(this.app.prefs.still || 4) : m.dur, sfd = c.kind === 'comp' ? c.fd : m.video && m.kind === 'video' ? nearestRate(m.video.fps) : 1;
    let a = has(from) ? lim(flick(from), 0, full) : 0, b = has(to) ? (m?.kind === 'image' ? flick(to) : lim(flick(to), 0, full)) : full; if (sfd > 1) a = snapF(a, sfd); const dur = Math.max(fd, floorF(b - a + fd * .02, fd)); return { id: uid('c'), type: 'clip', name: c.name, ...(c.kind === 'comp' ? { comp: c.id } : { media: m.id }), start: m?.kind === 'image' ? 0 : a, dur, ...(only ? { only } : {}) };
  }
}
/** 항목 안의 시간. abs는 타임라인의 시각 */
export const inner = (e, t) => e.it.start + Math.min(Math.max(0, t - e.abs), Math.max(0, e.end - e.abs - 1));
export { uid, durOf, source, srcDur, SEC, flick, snapF, floorF, layout, edit, seqDur, seqOf };
/** 속성 붙이기(⇧⌘V)에서 쓸 모양 */
export const lookOf = it => structuredClone({ x: it.x, fx: it.fx, afx: it.afx, a: it.a, start: it.start, name: it.name });
