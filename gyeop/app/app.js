// 앱의 중심. 열린 문서, 고른 도구, 색, 설정을 들고 있고 명령을 실행한다.

import { Compositor } from './engine/render.js';
import { Ops } from './engine/ops.js';
import { BRUSH_DEFAULT } from './engine/paint.js';
import { encodeImage, decodeImage } from './engine/io.js';
import { Raster } from './engine/tiles.js';
import { COMMANDS, Ctx } from './commands.js';
import { toast } from './ui/pop.js';
import { RECENT, remember } from './ui/controls.js';

const KEY = 'gyeop-prefs';
const PREFS = {
  theme: 'system', board: 'mid', pixelGrid: true, rulers: false, snap: true, autosave: true, panelW: 288, split: .46, chatW: 348,
  top: 'prop', bottom: 'layers', tool: 'move', brushes: {}, opts: {}, groups: {}, colors: [], recent: [], macros: [], showPanels: true, guidesOn: true,
  ai: { mode: { claude: 'cli', gpt: 'cli' }, model: {}, effort: {}, ask: false, see: true },
};

export class App {
  constructor(canvas, bridge) {
    this.bridge = bridge; this.docs = []; this.doc = null;
    this.comp = new Compositor(canvas); this.ops = new Ops(this.comp);
    this.listeners = {}; this.holds = new Map(); this.waiters = [];
    this.fg = '#1f2226'; this.bg = '#ffffff'; this.clip = null; this.fxClip = null; this.rec = null; this.work = null;
    let p = {}; try { p = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* 깨진 설정은 버린다 */ }
    this.prefs = { ...PREFS, ...p, ai: { ...PREFS.ai, ...p.ai } };
    RECENT.push(...(this.prefs.recent || []).slice(0, 14));
    this.tools = {}; this.tool = this.prefs.tool;
  }

  /* ---------- 소식 전하기 ---------- */
  on(names, fn) { for (const n of names.split(' ')) (this.listeners[n] ||= new Set()).add(fn); return () => { for (const n of names.split(' ')) this.listeners[n].delete(fn); }; }
  emit(name, ...a) { for (const fn of this.listeners[name] || []) fn(...a); }

  /* ---------- 설정 ---------- */
  setPref(k, v) { this.prefs[k] = v; this.savePrefs(); this.emit('prefs', k); }
  savePrefs() { clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => { this.prefs.recent = RECENT.slice(0, 14); try { localStorage.setItem(KEY, JSON.stringify(this.prefs)); } catch { /* 공간 부족 */ } }, 300); }

  /* ---------- 문서 ---------- */
  add(doc) {
    this.docs.push(doc);
    doc.on(kind => { if (kind === 'state' || kind === 'actor') this.drop(doc); if (doc === this.doc) this.emit(kind === 'live' ? 'live' : kind === 'actor' ? 'actor' : 'state', doc); });
    this.show(doc); return doc;
  }
  show(doc) {
    if (this.doc === doc) return; this.leave(); this.doc = doc; this.comp.cache && (this.comp.cache.layers = null); this.emit('doc', doc); this.toolDef?.activate?.();
  }
  /** 문서를 바꾸거나 닫기 전에, 진행 중인 도구 작업을 마무리한다 */
  leave() { this.finish(true); this.toolDef?.leave?.(); if (this.doc?.live) this.doc.setLive(null); }
  remove(doc) {
    const i = this.docs.indexOf(doc); if (i < 0) return; if (this.doc === doc) this.leave();
    this.docs.splice(i, 1); this.emit('closed', doc); if (this.doc !== doc) this.emit('shell'); else { this.doc = null; const n = this.docs[Math.min(i, this.docs.length - 1)] || null; if (n) this.show(n); else this.emit('doc', null); }
  }
  /** 잠시 쉬면 계산용 임시 화면을 비운다 */
  drop() { clearTimeout(this.gcTimer); this.gcTimer = setTimeout(() => this.comp.g.sweep(0), 5000); }
  get title() { return this.doc ? this.doc.name + (this.doc.dirty ? ' •' : '') : '겹'; }

  /* ---------- 색 ---------- */
  setFg(c, done = true) { this.fg = c; if (done) { remember(c); this.savePrefs(); } this.emit('color'); }
  setBg(c, done = true) { this.bg = c; if (done) { remember(c); this.savePrefs(); } this.emit('color'); }
  swapColors() { [this.fg, this.bg] = [this.bg, this.fg]; this.emit('color'); }
  resetColors() { this.fg = '#000000'; this.bg = '#ffffff'; this.emit('color'); }
  /** 'fg', 'bg', '#hex', 'rgb(…)', 색 이름을 #rrggbb로 */
  color(v) {
    if (v == null || v === 'fg') return this.fg; if (v === 'bg') return this.bg; v = String(v).trim();
    if (/^#[\da-f]{6}$/i.test(v)) return v.toLowerCase();
    const g = this.cx ||= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }); g.fillStyle = '#010203'; g.fillStyle = v; if (g.fillStyle === '#010203' && v !== '#010203') throw Object.assign(new Error(`'${v}'는 색으로 읽을 수 없습니다. #rrggbb로 적으세요.`), { soft: true });
    if (/^#[\da-f]{6}$/i.test(g.fillStyle)) return g.fillStyle; g.clearRect(0, 0, 1, 1); g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return '#' + [d[0], d[1], d[2]].map(x => x.toString(16).padStart(2, '0')).join('');
  }

  /* ---------- 도구 ---------- */
  /** 지금 입력을 받는 도구. 변형처럼 끝을 맺어야 하는 작업 중에는 그 작업이 대신 받는다 */
  get toolDef() { return this.modal || this.tools[this.tool]; }
  enter(m) { if (this.modal) this.finish(true); this.modal = m; this.hold('modal', m.name); m.enter?.(); this.emit('tool'); this.emit('opts'); return m; }
  finish(ok = true) {
    const m = this.modal; if (!m) return; this.modal = null; this.release('modal');
    try { ok ? m.commit?.() : m.cancel?.(); } catch (e) { this.run('app.fail', { e }, { quiet: true }); } m.exit?.(); if (this.doc?.live) this.doc.setLive(null); this.emit('tool'); this.emit('opts');
  }
  setTool(id) {
    const t = this.tools[id]; if (!t) return; if (this.modal) this.finish(true); const old = this.toolDef; if (old && id !== this.tool) old.leave?.();
    this.tool = id; this.prefs.groups[t.group] = id; this.setPref('tool', id); if (id !== old?.id) t.activate?.(); this.emit('tool');
  }
  /** 도구마다 따로 기억하는 붓 설정 */
  brushFor(id) { const t = this.tools[id]; return { ...BRUSH_DEFAULT, ...(t?.brush || {}), ...(this.prefs.brushes[id] || {}) }; }
  setBrush(patch, id = this.tool) { this.prefs.brushes[id] = { ...(this.prefs.brushes[id] || {}), ...patch }; this.savePrefs(); this.emit('opts'); }
  opt(id = this.tool) { return { ...(this.tools[id]?.opts || {}), ...(this.prefs.opts[id] || {}) }; }
  setOpt(patch, id = this.tool) { this.prefs.opts[id] = { ...(this.prefs.opts[id] || {}), ...patch }; this.savePrefs(); this.emit('opts'); }

  /* ---------- 명령 ---------- */
  ctx(by = 'me', o = {}) { return new Ctx(this, o.doc || this.doc, by, o); }
  /** 명령 하나를 실행한다. 사람이 실행하면 문제를 알림으로 보여 주고, AI가 실행하면 오류를 그대로 돌려준다 */
  run(id, p = {}, o = {}) {
    const C = COMMANDS[id], by = o.by || 'me', doc = o.doc || this.doc;
    const fail = e => { this.busy(null); if (by !== 'me' || o.raise) throw e; if (!e?.soft) console.error(e); const f = e?.fix; toast(e?.message || String(e), { kind: 'warn', ms: f ? 6000 : 3600, action: f && { label: f.label, on: () => this.run(f.id, f.p || {}) } }); this.emit('failed', id, e); return undefined; };
    if (id === 'app.fail') return fail(p.e);
    if (!C) return fail(Object.assign(new Error(`'${id}' 명령은 없습니다.`), { soft: true }));
    if (C.doc && !doc) return fail(Object.assign(new Error('먼저 사진을 열거나 새로 만드세요.'), { soft: true }));
    if (by === 'me' && this.modal && C.doc && C.group !== 'view') { if (id === 'edit.undo') { this.finish(false); return; } this.finish(true); }
    const rec = by === 'me' ? this.rec : null, mark = rec?.begin(id, p, o, doc), done = r => { if (mark && this.rec === rec) rec.end(mark); this.emit('ran', { id, p, by, r }); return r; };
    try { const r = C.run(o.ctx || new Ctx(this, doc, by, o), p); return r && typeof r.then === 'function' ? r.then(done, fail) : done(r); } catch (e) { return fail(e); }
  }
  /** 막대를 끄는 동안 이어지는 변화를 한 기록으로 합친다. 손을 떼면(done) 그 기록을 닫아서, 다음에 끄는 것은 새 기록이 된다 */
  slide(id, p, key, done = true) { const r = this.run(id, p, { merge: key, quiet: !done }); if (done) this.doc?.closeMerge(); return r; }
  /** esc나 창 닫기로 하던 일을 놓는다. 변형과 자르기는 취소하고, 쓰던 글은 남긴다 */
  drop() { this.finish(!!this.modal?.isText); }
  has(id) { return !!COMMANDS[id]; }
  /** 도구 안에서 생긴 문제를 알린다. fix가 있으면 바로 고칠 수 있는 단추를 붙인다 */
  fail(e) { this.run('app.fail', { e }, { quiet: true }); }

  /* ---------- 진행 중인 작업 ---------- */
  busy(label, t) { this.work = label ? { label, t } : null; this.emit('busy'); }
  /** 사용자가 끌거나 입력하는 동안 AI가 끼어들지 않도록 잡아 둔다 */
  hold(k, why = '작업') { this.holds.set(k, why); }
  release(k) { this.holds.delete(k); if (!this.holds.size) { const w = this.waiters.splice(0); for (const f of w) f(); } }
  idle(signal) { if (!this.holds.size) return Promise.resolve(); return new Promise((ok, no) => { this.waiters.push(ok); signal?.addEventListener('abort', () => no(new DOMException('취소', 'AbortError')), { once: true }); }); }

  /* ---------- 클립보드 ---------- */
  async shareClip(k) {
    if (!this.bridge.clipWrite) return; try { const R = { x: 0, y: 0, ...this.ctx().size }; let r = k.r; if (!r) r = this.ops.flatten(k.layers, R); const b = r.bounds(); if (!b) return; const png = await encodeImage({ data: r.read(b.x, b.y, b.w, b.h), w: b.w, h: b.h }, 'png', {}); await this.bridge.clipWrite(png); } catch (e) { console.warn('클립보드에 쓰지 못함', e); }
  }
  /** 붙여 넣을 것을 찾는다: 이 앱에서 복사한 레이어, 파인더에서 복사한 사진 파일, 다른 앱에서 복사한 그림 순서 */
  async readClip() {
    const c = await this.bridge.clipRead?.(!this.clip).catch(() => null); if (c?.own) return this.clip;
    const F = await this.pasted(), files = F.map(f => ({ f, path: this.bridge.pathOf?.(f) })).filter(x => x.path); if (files.length) return { files };
    const f = F.find(f => f.type.startsWith('image/')), png = f ? new Uint8Array(await f.arrayBuffer()) : c?.png && new Uint8Array(c.png); if (!png) return this.clip;
    const m = await decodeImage(png, 'clipboard.png', this.comp.g); return { r: Raster.fromData(m.data, m.w, m.h), name: '붙인 그림', png };
  }
  /** 붙여넣기 이벤트를 한 번 일으켜 그 안의 파일을 받는다. 파인더에서 복사한 파일은 이 길로만 온전히 온다(그냥 읽으면 파일 아이콘이 나온다) */
  pasted() {
    return new Promise(ok => {
      const end = L => { removeEventListener('paste', got, true); clearTimeout(t); ok(L); }, got = e => { e.preventDefault(); e.stopImmediatePropagation(); end([...e.clipboardData.files]); };
      const t = setTimeout(end, 1200, []); addEventListener('paste', got, true); if (this.bridge.editRole) this.bridge.editRole('paste'); else end([]);
    });
  }
}
