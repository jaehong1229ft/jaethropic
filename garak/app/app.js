// 앱의 중심. 열린 프로젝트, 고른 것, 설정을 들고 있고 명령을 실행한다.

import { mapOf, load, blank, trackOf, findRegion, uid } from './model/project.js';
import { COMMANDS, Ctx } from './commands.js';
import { toast } from './ui/pop.js';

/** 열린 프로젝트 하나. 상태(Project)는 고치지 않고 통째로 바꾸므로 기록은 옛 상태를 모아 둔 것이다 */
export class Doc {
  constructor(P, { id = uid('p'), file = null, label = '새 프로젝트' } = {}) { this.id = id; this.file = file; this.history = [{ state: P, label, by: 'me', t: Date.now(), n: 0 }]; this.hi = 0; this.savedAt = this.history[0]; this.actors = {}; this.fns = new Set(); this.n = 0; }
  get state() { return this.history[this.hi].state; } get name() { return this.state.name; } get dirty() { return this.savedAt !== this.history[this.hi]; }
  on(fn) { this.fns.add(fn); return () => this.fns.delete(fn); } emit(...a) { for (const f of this.fns) f(...a); }
  /** merge가 같은 연속 변화는 기록 하나로 합친다(손잡이 끌기) */
  push(label, state, { by = 'me', merge = null } = {}) { const was = this.state, top = this.history[this.hi]; if (state === was) return; const e = { state, label, by, t: Date.now(), n: ++this.n, merge }; if (merge && top.merge === merge && top.by === by && this.hi === this.history.length - 1 && top !== this.savedAt && this.hi > 0) { e.n = top.n; this.history[this.hi] = e; } else { this.history.length = this.hi + 1; this.history.push(e); if (this.history.length > 300) this.history.shift(); this.hi = this.history.length - 1; } this.emit('state', was); }
  go(i) { if (i < 0 || i >= this.history.length || i === this.hi) return null; const was = this.state; this.hi = i; this.history[i].merge = null; this.emit('state', was); return this.history[i]; }
}

const KEY = 'garak-prefs';
const PREFS = {
  theme: 'dark', autosave: true, snap: 'smart', follow: true, latency: 0, input: '', output: '', chatW: 356, sideL: 'inspector', library: false, sideLW: 236, sideR: '', bottom: '', bottomH: 300, global: true, editor: 'notes', scopeView: false, countIn: 1, keysOct: 60, keysVel: 100, zoom: { x: 26, y: 74 }, folder: '', wide: false, tips: {},
  ai: { mode: { claude: 'cli', gpt: 'cli' }, model: {}, effort: {}, ask: false, see: true },
};
export class App {
  constructor(bridge) {
    this.bridge = bridge; this.doc = null; this.listeners = {}; this.holds = new Map(); this.waiters = []; this.clip = null; this.tool = 'pointer'; this.tool2 = 'marquee'; this.sel = { tracks: [], regions: [], notes: new Set(), edit: null, cells: [] };
    let p = {}; try { p = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* 깨진 설정은 버린다 */ } this.prefs = { ...PREFS, ...p, ai: { ...PREFS.ai, ...p.ai } };
  }
  get docs() { return this.doc ? [this.doc] : []; }
  get P() { return this.doc?.state; } get map() { return mapOf(this.P); }
  on(names, fn) { for (const n of names.split(' ')) (this.listeners[n] ||= new Set()).add(fn); return () => { for (const n of names.split(' ')) this.listeners[n].delete(fn); }; }
  emit(name, ...a) { for (const fn of this.listeners[name] || []) fn(...a); }
  setPref(k, v) { this.prefs[k] = v; this.savePrefs(); this.emit('prefs', k); }
  savePrefs() { clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(this.prefs)); } catch { /* 공간 부족 */ } }, 250); }

  /* ---------- 프로젝트 ---------- */
  open(doc) {
    const old = this.doc; this.off?.(); this.doc = doc; this.sel = { tracks: [], regions: [], notes: new Set(), edit: null, cells: [] }; const t = doc?.state.tracks.find(t => !['bus', 'master'].includes(t.kind)); if (t) this.sel.tracks = [t.id];
    this.off = doc?.on((k, was) => { this.tidy(); this.emit(k, doc, was); }); if (old && old !== doc) this.emit('closed', old); this.emit('doc', doc); this.emit('sel'); return doc;
  }
  fresh(o) { return new Doc(blank(o)); } from(json, o) { return new Doc(load(json), o); }
  /** 없어진 것을 고른 목록에서 뺀다 */
  tidy() { const s = this.sel, P = this.P, T = s.tracks.filter(id => trackOf(P, id)), R = s.regions.filter(id => findRegion(P, id)); let ch = T.length !== s.tracks.length || R.length !== s.regions.length; s.tracks = T; s.regions = R; if (s.edit && !findRegion(P, s.edit)) { s.edit = null; s.notes = new Set(); ch = true; } if (!s.tracks.length) { const t = P.tracks.find(t => !['bus', 'master'].includes(t.kind)); if (t) { s.tracks = [t.id]; ch = true; } } if (ch) this.emit('sel'); }
  pick(o) { const s = this.sel; if (o.regions && !('edit' in o)) { const r = o.regions.at(-1); if (r && r !== s.edit) { s.edit = r; s.notes = new Set(); } if (o.regions.length && !o.tracks) { const T = new Set(o.regions.map(id => findRegion(this.P, id)?.t.id).filter(Boolean)); o.tracks = [...T]; } } if (o.edit !== undefined && o.edit !== s.edit) s.notes = new Set(); Object.assign(s, o); this.emit('sel'); }
  get track() { return this.P && trackOf(this.P, this.sel.tracks[0]); }
  get region() { return this.sel.edit && this.P ? findRegion(this.P, this.sel.edit) : null; }

  /* ---------- 명령 ---------- */
  ctx(by = 'me', o = {}) { return new Ctx(this, by, o); }
  /** 명령을 실행한다. 사람은 조용히 실패를 알림으로 보고, AI는 오류를 그대로 받는다 */
  async run(id, p = {}, { by = 'me', merge = null, quiet = false } = {}) {
    const C = COMMANDS[id]; try { if (!C) throw new Error(`'${id}' 명령이 없습니다.`); if (C.doc && !this.doc) throw Object.assign(new Error('먼저 프로젝트를 여세요.'), { soft: true }); return await C.run(this.ctx(by, { merge }), p); } catch (e) { if (by !== 'me' || quiet) throw e; this.fail(e); return undefined; }
  }
  /** 끄는 동안 이어지는 변화: 같은 이름이면 기록 하나 */
  slide(id, p, key) { return this.run(id, p, { merge: 'drag:' + id + ':' + key + ':' + this.dragNo }); }
  get dragNo() { return this._drag || 0; } newDrag() { this._drag = (this._drag || 0) + 1; }
  fail(e) { if (!e?.soft && !/[가-힣]/.test(e?.message || '')) console.error(e); toast(e?.message || String(e), { kind: 'warn', ms: 5200, action: e?.fix ? { label: e.fix.label, on: () => this.run(e.fix.id, e.fix.p || {}) } : undefined }); }
  undo() { const d = this.doc; if (!d || d.hi === 0) return toast('되돌릴 것이 없습니다'); const l = d.history[d.hi].label; d.go(d.hi - 1); toast(`되돌림: ${l}`, { ms: 1500 }); }
  redo() { const d = this.doc; if (!d || d.hi >= d.history.length - 1) return toast('다시 실행할 것이 없습니다'); const e = d.go(d.hi + 1); toast(`다시 실행: ${e.label}`, { ms: 1500 }); }

  /* ---------- 사용자가 끌고 있는 동안 AI를 기다리게 한다 ---------- */
  hold(k, why) { this.holds.set(k, why); } release(k) { this.holds.delete(k); if (!this.holds.size) { this.waiters.splice(0).forEach(f => f()); } }
  idle(signal) { return this.holds.size ? new Promise((ok, no) => { this.waiters.push(ok); signal?.addEventListener('abort', () => no(new Error('멈춤')), { once: true }); }) : Promise.resolve(); }
}
