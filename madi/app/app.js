// 앱의 중심. 열린 보관함과 타임라인, 고른 것, 재생선, 설정을 들고 있고 명령을 실행한다.

import { seqDur } from './model/doc.js';
import { layout, edit } from './model/seq.js';
import { seqOf } from './model/view.js';
import { snapF, floorF } from './model/time.js';
import { COMMANDS, Ctx } from './commands.js';
import { toast } from './ui/pop.js';

const KEY = 'madi-prefs', NONE = { v: 1, id: '', name: '', events: [], media: {}, clips: {}, projects: {} }; // 보관함을 열기 전의 빈 보관함
const PREFS = {
  still: 4, only: 'all', trans: 'dissolve', transDur: 1, skim: true, skimSound: false, snap: true, vol: 1, quality: 'best', caps: true, over: { title: false, action: false, grid: false },
  sidebar: true, sideTab: 'lib', browser: true, inspector: true, timeline: true, index: false, indexTab: 'clips', fx: '', meters: true, scope: '', sideW: 208, inW: 318, tlH: 372, brW: 0, chatW: 356, indexW: 250, fxW: 300,
  film: 'film', thumbH: 84, thumbSec: 0, waves: true, sortBy: 'date', filter: 'keep', clipH: 82, clipMode: 2, names: true, inTab: {}, ask: true, exp: {}, myFx: [], last: {},
  ai: { mode: { claude: 'cli', gpt: 'cli' }, model: {}, effort: {}, ask: false, see: true },
};
export class App {
  constructor(bridge) {
    this.bridge = bridge; this.doc = null; this.subs = {}; this.holds = new Map(); this.waiters = []; this.tasks = new Map(); this.logos = {}; this.clipboard = null; this.looks = null; this.none();
    let p = {}; try { p = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* 깨진 설정은 버린다 */ } this.prefs = { ...PREFS, ...p, over: { ...PREFS.over, ...p.over }, ai: { ...PREFS.ai, ...p.ai } };
  }
  none() { this.view = null; this.path = []; this.hist = []; this.hpos = -1; this.show = { kind: 'tl' }; this.sel = { items: [], clips: [], project: null, range: null, edge: null, marker: null }; this.ranges = new Map(); this.mem = new Map(); this.eventId = null; this.focus = 'tl'; this.head = 0; this.skim = null; this.bhead = new Map(); this.bskim = null; this.off = []; this.solo = false; this.tool = 'select'; }
  on(names, fn) { for (const n of names.split(' ')) (this.subs[n] ||= new Set()).add(fn); return () => { for (const n of names.split(' ')) this.subs[n].delete(fn); }; }
  emit(name, ...a) { for (const fn of this.subs[name] || []) fn(...a); }
  setPref(k, v) { this.prefs[k] = v; this.savePrefs(); this.emit('prefs', k); }
  savePrefs() { clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(this.prefs)); } catch { /* 공간 부족 */ } }, 250); }

  /* ---------- 보관함 ---------- */
  get lib() { return this.doc?.state || NONE; }
  open(doc) {
    this.halt(); this.offDoc?.(); this.none(); this.doc = doc; this.eventId = doc.state.events[0]?.id; this.offDoc = doc.on((k, was) => { this.sync(); this.tidy(); this.emit(k, was); }); this.sync(); this.emit('lib'); this.emit('sel');
    const m = this.prefs.last[doc.state.id]; if (m?.view && seqOf(doc.state, m.view)) { this.eventId = doc.state.events.find(e => e.id === m.event)?.id || this.eventId; this.openView(m.view, { t: m.head }); } else { const p = Object.values(doc.state.projects)[0]; if (p) this.openView({ kind: 'project', id: p.id }); else this.openView(null); }
  }
  sync() { const f = this.peek; let L = this.lib; if (f) try { L = f(L) || L; } catch (e) { console.error(e); } this.player?.setLib(L); this.scan?.setLib(this.lib); }
  /** 뷰어에만 다른 모습을 잠깐 보인다(효과 미리 보기, 크롭 전 그림, 전 모습 비교). 저장되는 것은 바뀌지 않는다 */
  setPeek(fn, who) { if (!fn && this.peekWho !== who) return; this.peek = fn; this.peekWho = fn ? who : null; this.sync(); if (who === 'ai') this.emit('peek'); }
  /** 지금 타임라인의 클립들을 fn으로 바꾼 보관함. 미리 보기에만 쓴다 */
  tweak(lib, ids, fn) { const v = this.view, k = v?.kind === 'project' ? 'projects' : 'clips', S = v && lib[k][v.id]; if (!S) return lib; const [T] = edit(S, D => { const L = layout(D, true); for (const id of ids) { const e = L.by.get(id); if (e) fn(e.it, e, D); } }); return T === S ? lib : { ...lib, [k]: { ...lib[k], [v.id]: T } }; }
  bare(lib, id) { return this.tweak(lib, [id], it => { for (const k of ['crop', 'cl', 'cr', 'ct', 'cb', 'ken']) if (it.x) delete it.x[k]; }); }
  /** 없어진 것을 고른 목록에서 뺀다 */
  tidy() {
    const s = this.sel, lib = this.lib; if (this.view && !seqOf(lib, this.view)) { this.path = this.path.filter(v => seqOf(lib, v)); this.openView(this.path.at(-1) || null, { push: false }); } if (this.show.kind === 'br' && !lib.clips[this.show.id]) this.showTl();
    const L = this.L, I = L ? s.items.filter(id => L.by.has(id) || this.isTrans(id)) : [], C = s.clips.filter(id => lib.clips[id]); let ch = I.length !== s.items.length || C.length !== s.clips.length; s.items = I; s.clips = C; if (s.edge && !L?.by.has(s.edge.id)) { s.edge = null; ch = true; } if (s.project && !lib.projects[s.project]) { s.project = null; ch = true; } if (!lib.events.some(e => e.id === this.eventId)) { this.eventId = lib.events[0]?.id; this.emit('event'); } if (ch) this.emit('sel'); if (this.S && this.head > this.end) this.head = this.end;
  }
  isTrans(id) { return !!this.L?.all.some(e => e.it.tin?.id === id || e.it.tout?.id === id); }
  setEvent(id) { this.eventId = id; this.emit('event'); }

  /* ---------- 열린 타임라인 ---------- */
  get S() { return this.view ? seqOf(this.lib, this.view) : null; }
  get L() { const S = this.S; return S ? layout(S) : null; }
  get end() { const S = this.S; return S ? seqDur(S) : 0; }
  get fd() { return this.S?.fd || 23520000; }
  /** 프로젝트나 컴파운드 클립을 타임라인에 연다. deep이면 지금 것 안으로 들어간다 */
  openView(v, { push = true, deep = false, t } = {}) {
    if (this.view) this.mem.set(this.view.id, { ...this.mem.get(this.view.id), head: this.head }); this.halt(); const same = v && this.view?.id === v.id; this.view = v; if (v) { if (deep) this.path = [...this.path, v]; else { const i = this.path.findIndex(x => x.id === v.id); this.path = i >= 0 ? this.path.slice(0, i + 1) : [v]; } } else this.path = []; if (push && v && !same) { this.hist = [...this.hist.slice(0, this.hpos + 1), { view: v, path: this.path }]; this.hpos = this.hist.length - 1; }
    this.head = Math.min(t ?? this.mem.get(v?.id)?.head ?? 0, v ? this.end : 0); this.skim = null; if (!same) this.sel = { ...this.sel, items: [], range: null, edge: null, marker: null }; this.show = { kind: 'tl' }; this.player?.setView(v, this.head); this.remember(); this.emit('view'); this.emit('sel'); this.emit('show'); this.emit('head');
  }
  step(k) { const h = this.hist[this.hpos + k]; if (!h || !seqOf(this.lib, h.view)) return; this.hpos += k; this.path = h.path.filter(v => seqOf(this.lib, v)); this.openView(h.view, { push: false }); }
  remember() { if (!this.doc) return; clearTimeout(this.lastTimer); this.lastTimer = setTimeout(() => { if (!this.doc) return; this.prefs.last = { ...Object.fromEntries(Object.entries(this.prefs.last).slice(-8)), [this.lib.id]: { view: this.view, head: this.head, event: this.eventId } }; this.savePrefs(); }, 500); }

  /* ---------- 고르기 ---------- */
  pick(o) { const s = this.sel, n = { ...s, ...o }; if (o.items && !('edge' in o)) n.edge = null; if (o.items && !('marker' in o)) n.marker = null; if (o.items?.length || o.edge || o.range) this.setFocus('tl'); else if (o.clips?.length || o.project) this.setFocus('br'); if (o.clips && !('project' in o)) n.project = null; if (o.project) n.clips = []; this.sel = n; if (o.clips) { for (const id of this.ranges.keys()) if (!o.clips.includes(id)) this.ranges.delete(id); } this.emit('sel'); }
  setFocus(f) { if (this.focus === f) return; this.focus = f; this.emit('focus'); }

  /* ---------- 뷰어와 재생선 ---------- */
  /** 명령이 쓰는 자리. 스키머가 있으면 스키머, 없으면 재생선 */
  get now() { return this.skim ?? this.head; }
  /** 뷰어에 나오고 있는 것: { view, S, t, end } */
  get shown() { if (this.show.kind === 'br') { const v = { kind: 'clip', id: this.show.id }, S = seqOf(this.lib, v); return { view: v, S, t: this.player?.on ? this.player.t : this.bskim ?? this.bhead.get(this.show.id) ?? 0, end: S ? seqDur(S) : 0, br: true }; } const S = this.S; return { view: this.view, S, t: this.player?.on ? this.player.t : this.now, end: S ? seqDur(S) : 0, br: false }; }
  showTl() { if (this.show.kind === 'tl') return; this.halt(); this.show = { kind: 'tl' }; this.bskim = null; this.player?.setView(this.view, this.now); this.emit('show'); this.emit('head'); }
  /** 브라우저 클립을 뷰어에 보인다 */
  showClip(id, t) { if (this.show.kind !== 'br' || this.show.id !== id) { this.halt(); this.show = { kind: 'br', id }; this.skim = null; this.bskim = null; if (t != null) this.bhead.set(id, t); this.player?.setView({ kind: 'clip', id }, this.bhead.get(id) ?? 0); this.emit('show'); this.emit('head'); } else if (t != null) { this.halt(); this.bhead.set(id, t); this.player?.seek(t); this.emit('head'); } }
  /** 타임라인의 재생선을 옮긴다 */
  goto(t, { sound = false, keep = false } = {}) { const S = this.S; if (!S) return; this.showTl(); if (this.player?.on && !keep) this.halt(); this.head = Math.max(0, Math.min(snapF(t, S.fd), this.end)); this.skim = null; if (this.player?.on) this.player.play({ t: this.head, rate: this.player.rate }); else this.player?.seek(this.head, { sound }); this.remember(); this.emit('head'); }
  /** 마우스를 올려 훑는다. null이면 재생선으로 돌아간다 */
  skimTl(t) { if (this.player?.on || (t != null && !this.prefs.skim) || !this.S) return; if (t == null) { if (this.skim == null) return; this.skim = null; if (this.show.kind === 'tl') this.player?.seek(this.head); return this.emit('head'); } this.showTl(); t = Math.max(0, Math.min(floorF(t, this.fd), this.end)); if (t === this.skim) return; this.skim = t; this.player?.seek(t, { sound: this.prefs.skimSound }); this.emit('head'); }
  skimBr(id, t) { if (this.player?.on || (t != null && !this.prefs.skim)) return; if (t == null) { if (this.bskim == null) return; this.bskim = null; if (this.focus === 'tl' && this.view) this.showTl(); else if (this.sel.clips[0] && this.sel.clips[0] !== this.show.id) this.showClip(this.sel.clips[0]); else this.player?.seek(this.bhead.get(this.show.id) ?? 0); return this.emit('head'); } this.showClip(id); if (t === this.bskim) return; this.bskim = t; this.player?.seek(t, { sound: this.prefs.skimSound }); this.emit('head'); }
  /** 지금 보이는 쪽의 재생선을 옮긴다(방향키, 뷰어 막대) */
  seekShown(t, o = {}) { const s = this.shown; if (!s.S) return; if (!s.br) return this.goto(t, o); if (this.player?.on) this.halt(); t = Math.max(0, Math.min(snapF(t, s.S.fd), s.end)); this.bhead.set(this.show.id, t); this.bskim = null; this.player?.seek(t, o); this.emit('head'); }
  nudge(frames) { const s = this.shown; if (s.S) this.seekShown(s.t + frames * s.S.fd, { sound: this.prefs.skimSound }); }
  start(t, o = {}) { const s = this.shown; if (!s.S || !this.player) return; if ((o.rate ?? 1) > 0 && t >= (o.end ?? s.end)) t = o.loop?.[0] ?? 0; this.player.play({ t, ...o }); }
  toggle() { const p = this.player; if (!p) return; if (p.on) return this.halt(); const s = this.shown; this.start(s.t, { loop: this.loop ? [0, s.end] : undefined }); }
  halt() { const p = this.player; if (!p?.on) return; p.stop(); }
  playFrom(a, b) { this.showTl(); this.start(a ?? this.now, { ...(b != null ? { end: b } : {}) }); }
  /** J K L. 거듭 누르면 두 배씩 빨라진다 */
  jkl(k) { const p = this.player; if (!p) return; if (!k) return this.halt(); const now = p.on ? p.rate : 0, r = now * k > 0 ? Math.sign(now) * Math.min(8, Math.abs(now) * 2) : k; this.start(this.shown.t, { rate: r }); }
  /** 재생 작업자의 소식 */
  wire(player) {
    this.player = player; player.volume(this.prefs.vol); const put = t => { if (this.show.kind === 'br') this.bhead.set(this.show.id, t); else this.head = t; };
    player.listen('time', m => { put(m.t); this.emit('head'); }); player.listen('state', m => { this.skim = this.bskim = null; if (!m.on) { put(m.t); this.remember(); } this.bridge.awake?.(m.on); this.emit('play'); this.emit('head'); }); player.listen('ended', m => { player.on = false; put(m.t); this.emit('play'); this.emit('head'); });
    player.listen('bad', m => this.emit('bad', m)); player.listen('fault', m => { console.error('재생 작업자', m.text); if (/WebGL2/.test(m.text) && !this.noGpu) { this.noGpu = true; this.fail(new Error('그래픽 장치를 쓸 수 없어 영상을 그리지 못합니다. 맥을 다시 켜 보세요.')); } });
  }
  setRoles(off, solo) { this.off = off; this.solo = solo; const L = this.L; this.player?.roles(off, solo && L ? this.sel.items.filter(id => L.by.has(id)) : []); this.emit('roles'); }

  /* ---------- 명령 ---------- */
  ctx(by = 'me', o = {}) { return new Ctx(this, by, o); }
  /** 명령을 실행한다. 사람은 실패를 알림으로 보고, AI는 오류를 그대로 받는다 */
  async run(id, p = {}, { by = 'me', merge = null, quiet = false } = {}) {
    const C = COMMANDS[id]; try { if (!C) throw new Error(`'${id}' 명령이 없습니다.`); const cx = this.ctx(by, { merge }), r = await C.run(cx, p); if (r?.note && by === 'me') toast(r.note, { ms: 6000 }); return r; } catch (e) { if (by !== 'me' || quiet) throw e; if (!e?.halt) this.fail(e); return undefined; }
  }
  /** 끄는 동안 이어지는 변화: 같은 이름이면 기록 하나 */
  slide(id, p, key = '') { return this.run(id, p, { merge: 'drag:' + id + ':' + key + ':' + this.dragNo }); }
  /** 끌어서 고치기. 시작할 때의 타임라인에서 매번 새로 계산하므로, 오래 끌어도 오차가 쌓이지 않는다 */
  live(label) {
    const S0 = this.S, k = this.lib.projects[S0.id] ? 'projects' : 'clips', merge = 'live:' + this.newDrag(), view = this.view, put = S => { if (this.lib[k][S0.id] !== S) this.doc.push(label, { ...this.lib, [k]: { ...this.lib[k], [S0.id]: S } }, { merge, view }); }; this.hold('live', '타임라인을 끄는 중');
    return { S0, set: fn => { const [T, out] = edit(S0, fn); put(T); return out; }, end: ok => { if (!ok) put(S0); if (this.lib[k][S0.id] === S0) this.doc.drop(merge); else if (this.doc.history[this.doc.hi].merge === merge) this.doc.history[this.doc.hi].merge = null; this.release('live'); } };
  }
  get dragNo() { return this._drag || 0; } newDrag() { return this._drag = (this._drag || 0) + 1; }
  fail(e) { if (!e?.soft && !/[가-힣]/.test(e?.message || '')) console.error(e); const f = e?.fix; toast(e?.message || String(e), { kind: 'warn', ms: 5200, action: f ? { label: f.label, on: () => f.open ? this.dlg(f.open, f.opts) : this.run(f.id, f.p || {}) } : undefined }); }
  undo() { this.time(-1); } redo() { this.time(1); }
  time(k) { const d = this.doc, i = d.hi + k; if (i < 0 || i >= d.history.length) return toast(k < 0 ? '되돌릴 것이 없습니다' : '다시 실행할 것이 없습니다'); const e = d.history[k < 0 ? d.hi : i]; this.halt(); d.go(i); if (e.view && this.view?.id !== e.view.id && seqOf(this.lib, e.view)) this.openView(e.view); toast((k < 0 ? '되돌림: ' : '다시 실행: ') + e.label, { ms: 1500 }); }

  /* ---------- 오래 걸리는 일 ---------- */
  /** 진행 막대와 함께 한다. 멈추면 undefined. back이면 창 아래에 띄우지 않고 위쪽 작업 단추에만 보인다 */
  async work(title, fn, { back = false, by = 'me' } = {}) {
    const ac = new AbortController(), id = ++this._drag0 || (this._drag0 = 1), T = { id, title, at: 0, note: '', back, by, stop: () => ac.abort() }, off = by === 'me' ? undefined : () => { throw Object.assign(new Error('이 일을 중간에 멈췄습니다.'), { soft: true }); }; this.tasks.set(id, T); this.emit('tasks');
    try { const r = await fn((at, note) => { T.at = Math.max(0, Math.min(1, at || 0)); if (note !== undefined) T.note = note; this.emit('tasks'); }, ac.signal); if (ac.signal.aborted) off?.(); return r; } catch (e) { if (ac.signal.aborted || e?.halt) return off?.(); throw e; } finally { this.tasks.delete(id); this.emit('tasks'); }
  }

  /* ---------- 사용자가 끌고 있는 동안 AI를 기다리게 한다 ---------- */
  hold(k, why) { this.holds.set(k, why); } release(k) { this.holds.delete(k); if (!this.holds.size) this.waiters.splice(0).forEach(f => f()); }
  idle(signal) { return this.holds.size ? new Promise((ok, no) => { this.waiters.push(ok); signal?.addEventListener('abort', () => no(new Error('멈춤')), { once: true }); }) : Promise.resolve(); }
}
