// 캔버스 화면. 확대·이동·회전, 자와 안내선, 마우스·펜·트랙패드 입력을 도구에 전한다.

import { M3 } from '../engine/gl.js';
import { interRect, unionRect } from '../engine/tiles.js';
import { findLayer } from '../engine/doc.js';
import { fxMargin } from '../engine/render.js';
import { solo } from '../commands.js';
import { h, render, clamp, icon, editable } from './dom.js';
import { popsOpen, closePops } from './pop.js';

const hex = s => { const n = parseInt(s.trim().slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
export const WHO = { me: '나', claude: 'Claude', gpt: 'GPT' };

export class View {
  constructor(app, host, canvas) {
    this.app = app; this.host = host; this.gl = canvas; app.view = this;
    this.ov = document.createElement('canvas'); this.ov.className = 'ov'; this.ov.tabIndex = 0; this.ov.setAttribute('role', 'application'); this.ov.setAttribute('aria-label', '캔버스');
    this.top = document.createElement('div'); this.top.className = 'ontop'; host.append(this.ov, this.top); this.g = this.ov.getContext('2d');
    this.insets = { l: 0, t: 0, r: 0, b: 0 }; this.mouse = null; this.space = false; this.cursors = {}; this.t0 = performance.now(); this.force = false; this.dirtyRect = null;
    new ResizeObserver(() => this.resize()).observe(host); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.theme());
    this.bind(); this.resize(); this.theme();
    app.on('doc', d => { this.force = true; if (d?.view.fresh) this.fit(); else this.draw(); app.emit('view'); });
    // 화면에 맞춰 보던 그림은 크기가 달라져도 맞춰 둔다. 자르기를 되돌렸을 때 확대된 채 남지 않게 한다
    app.on('state', () => { const d = app.doc, k = d && d.state.w + 'x' + d.state.h; if (!d || d.view.size === k) return; const was = d.view.size; d.view.size = k; if (was && d.view.fit) this.fit(); });
    app.on('state live actor color opts tool', () => this.draw()); app.on('prefs', () => { this.theme(); this.draw(); });
    app.comp.onrestore = () => { this.force = true; this.draw(); };
  }

  /* ---------- 좌표 ---------- */
  get v() { return this.app.doc?.view; }
  get zoom() { return this.v?.zoom || 1; }
  /** 화면 px → 문서 px */
  doc(x, y) { const v = this.v, dx = (x - this.w / 2) / v.zoom, dy = (y - this.h / 2) / v.zoom, c = Math.cos(v.rot), s = Math.sin(v.rot); return [v.cx + dx * c + dy * s, v.cy - dx * s + dy * c]; }
  /** 문서 px → 화면 px */
  scr(x, y) { const v = this.v, dx = (x - v.cx) * v.zoom, dy = (y - v.cy) * v.zoom, c = Math.cos(v.rot), s = Math.sin(v.rot); return [this.w / 2 + dx * c - dy * s, this.h / 2 + dx * s + dy * c]; }
  center() { return this.doc((this.insets.l + this.w - this.insets.r) / 2, (this.insets.t + this.h - this.insets.b) / 2).map(Math.round); }
  /** 지금 화면에 보이는 문서 범위 */
  visible() { const s = this.app.doc.state, i = this.insets, p = [[i.l, i.t], [this.w - i.r, i.t], [this.w - i.r, this.h - i.b], [i.l, this.h - i.b]].map(q => this.doc(...q)), xs = p.map(q => q[0]), ys = p.map(q => q[1]), x = Math.min(...xs), y = Math.min(...ys); return interRect({ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }, { x: 0, y: 0, w: s.w, h: s.h }); }

  resize() {
    const r = this.host.getBoundingClientRect(); this.dpr = devicePixelRatio || 1; this.w = Math.max(1, r.width); this.h = Math.max(1, r.height); this.x0 = r.left; this.y0 = r.top;
    for (const c of [this.gl, this.ov]) { const w = Math.round(this.w * this.dpr), H = Math.round(this.h * this.dpr); if (c.width !== w || c.height !== H) { c.width = w; c.height = H; } }
    if (this.v?.fit) this.fit(); else this.draw(true);
  }
  theme() {
    const p = this.app.prefs, dark = p.theme === 'dark' || (p.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches); document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const c = getComputedStyle(document.documentElement), v = n => c.getPropertyValue(n); this.dark = dark; this.c = { board: hex(v('--board')), ck1: hex(v('--ck1')), ck2: hex(v('--ck2')), me: v('--me').trim(), claude: v('--claude').trim(), gpt: v('--gpt').trim(), ink: v('--ink').trim(), panel: v('--panel').trim(), muted: v('--muted').trim() }; this.app.emit('theme'); this.draw();
  }

  /* ---------- 확대와 이동 ---------- */
  setZoom(z, at) {
    const v = this.v; if (!v) return; z = clamp(z, .02, 64); at ||= [(this.insets.l + this.w - this.insets.r) / 2, (this.insets.t + this.h - this.insets.b) / 2]; const [dx, dy] = this.doc(...at); v.zoom = z; v.fit = false;
    const [nx, ny] = this.doc(...at); v.cx += dx - nx; v.cy += dy - ny; this.moved();
  }
  /** 확대 비율(기기 픽셀 기준 %) */
  get percent() { return this.zoom * this.dpr * 100; }
  step(d, at) { const L = [2, 3, 5, 7, 10, 15, 20, 25, 33.33, 50, 66.67, 75, 100, 125, 150, 200, 300, 400, 600, 800, 1200, 1600, 3200, 6400], p = this.percent, n = d > 0 ? L.find(x => x > p * 1.01) : L.findLast(x => x < p / 1.01); if (n) this.setZoom(n / 100 / this.dpr, at); }
  fit(r, room = 28) {
    const d = this.app.doc; if (!d) return; const { w, h: H } = d.state, i = this.insets, v = d.view, a = this.w - i.l - i.r - room * 2, b = this.h - i.t - i.b - room * 2, whole = !r; r ||= { x: 0, y: 0, w, h: H };
    const c = Math.abs(Math.cos(v.rot)), s = Math.abs(Math.sin(v.rot)); v.zoom = clamp(Math.min(a / (r.w * c + r.h * s), b / (r.w * s + r.h * c)), .02, whole ? 8 / this.dpr : 64); v.fresh = false; v.fit = whole;
    v.cx = r.x + r.w / 2; v.cy = r.y + r.h / 2; const [x, y] = this.doc(this.w / 2 + (i.l - i.r) / 2, this.h / 2 + (i.t - i.b) / 2); v.cx += v.cx - x; v.cy += v.cy - y; this.moved();
  }
  /** 크기가 바뀐 문서를 다음 화면에서 다시 맞춘다 */
  fitSoon() { this.v && (this.v.fresh = true); requestAnimationFrame(() => this.app.doc?.view.fresh && this.fit()); }
  pan(dx, dy) { const v = this.v; if (!v) return; const c = Math.cos(v.rot), s = Math.sin(v.rot); v.cx -= (dx * c + dy * s) / v.zoom; v.cy -= (-dx * s + dy * c) / v.zoom; v.fit = false; this.moved(); }
  rotate(a, at) { const v = this.v; if (!v) return; at ||= [this.w / 2, this.h / 2]; const [x, y] = this.doc(...at); v.rot = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(v.rot) < .01) v.rot = 0; const [p, q] = this.doc(...at); v.cx += x - p; v.cy += y - q; v.fit = false; this.moved(); }
  moved() { this.draw(); this.app.emit('view'); }

  /* ---------- 그리기 ---------- */
  draw(force) { if (force) this.force = true; if (this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); }); }
  /** 붓질처럼 일부만 바뀌었을 때 */
  touch(rect) { this.dirtyRect = rect ? unionRect(this.dirtyRect, rect) : null; this.force = true; this.partial = !!rect && this.partial !== false; if (!rect) this.partial = false; this.draw(); }
  shown(d) {
    const L = d.live?.layers || d.state.layers, s = d.view.solo && findLayer(L, d.view.solo); if (!s) return L; if (this.soloOf !== s) { this.soloOf = s; this.soloList = [solo(s)]; } return this.soloList;
  }
  paint() {
    const { app } = this, d = app.doc, g = this.g, w = this.w, H = this.h; this.host.classList.toggle('empty', !d);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.ov.width, this.ov.height);
    if (!d) return;
    const t = app.toolDef, live = d.live, layers = this.shown(d), sel = live && 'sel' in live ? live.sel : d.state.sel, m = d.state.target === 'mask' && d.view.showMask ? d.active?.mask : null; let margin = 0;
    if (this.partial && live?.id) { let L = findLayer(layers, live.id); for (const l of [L]) if (l?.fx) margin += fxMargin(l.fx.filter(f => f.on)); }
    app.comp.present({
      state: d.state, view: d.view, vw: this.gl.width, vh: this.gl.height, dpr: this.dpr, layers, force: this.force, dirty: this.partial ? this.dirtyRect : null, dirtyMargin: margin, time: (performance.now() - this.t0) / 1000,
      grid: app.prefs.pixelGrid, chan: d.view.chan || 0, bg: this.c.board, ck1: this.c.ck1, ck2: this.c.ck2, sel: m ? { r: live?.maskR || m.r } : sel, selKey: m ? 'maskview' : 'sel', selOff: m ? [m.x, m.y] : null, quick: !!m || !!d.view.quick, ants: !t?.hideAnts?.(),
    });
    this.force = false; this.dirtyRect = null; this.partial = undefined;
    clearTimeout(this.antsTimer); if (sel && !m && !d.view.quick && !document.hidden) this.antsTimer = setTimeout(() => this.draw(), 125);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.lineJoin = 'round'; g.lineCap = 'round';
    if (app.prefs.guidesOn) this.drawGuides(g, d);
    t?.overlay?.(g, this); if (this.over) this.over(g, this);
    if (app.prefs.rulers) this.drawRulers(g, d); this.placeCursors();
  }
  /** 배경이 밝든 어둡든 보이는 두 겹 선 */
  line(g, pts, { close = false, dash = null, color = '#fff', w = 1, under = 'rgba(20,22,26,.65)' } = {}) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); if (close) g.closePath(); this.two(g, { dash, color, w, under }); }
  two(g, { dash = null, color = '#fff', w = 1, under = 'rgba(20,22,26,.65)' } = {}) { if (under) { g.setLineDash([]); g.lineWidth = w + 1.6; g.strokeStyle = under; g.stroke(); } g.setLineDash(dash || []); g.lineWidth = w; g.strokeStyle = color; g.stroke(); g.setLineDash([]); }
  knob(g, x, y, { r = 4, round = false, on = false, color = this.c.me } = {}) { g.beginPath(); if (round) g.arc(x, y, r, 0, 7); else g.rect(x - r, y - r, r * 2, r * 2); g.fillStyle = on ? color : '#fff'; g.fill(); g.lineWidth = 1.25; g.strokeStyle = on ? '#fff' : color; g.stroke(); }
  drawGuides(g, d) { const { h: hs, v: vs } = d.state.guides, live = this.guide, D = d.state; g.strokeStyle = this.c.me; g.lineWidth = 1; for (const [list, k] of [[hs, 'h'], [vs, 'v']]) list.forEach((p, i) => { if (live && live.k === k && live.i === i) return; this.guideLine(g, k, p, D); }); if (live && live.p != null) this.guideLine(g, live.k, live.p, D); }
  guideLine(g, k, p) { const a = this.doc(0, 0), b = this.doc(this.w, 0), c = this.doc(this.w, this.h), e = this.doc(0, this.h), lo = i => Math.min(a[i], b[i], c[i], e[i]), hi = i => Math.max(a[i], b[i], c[i], e[i]); const q = k === 'h' ? [this.scr(lo(0), p), this.scr(hi(0), p)] : [this.scr(p, lo(1)), this.scr(p, hi(1))]; g.beginPath(); g.moveTo(...q[0].map(Math.round)); g.lineTo(...q[1].map(Math.round)); g.stroke(); }
  drawRulers(g) {
    const i = this.insets, S = 18, v = this.v, z = v.zoom, bg = this.c.panel, ink = this.c.muted, step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find(s => s * z >= 58) || 10000; g.font = '10px "Pretendard Variable",sans-serif'; g.textBaseline = 'top'; if (v.rot) return;
    g.fillStyle = bg; g.fillRect(i.l, i.t, this.w - i.l - i.r, S); g.fillRect(i.l, i.t, S, this.h - i.t - i.b); g.fillStyle = ink; g.strokeStyle = ink; g.lineWidth = 1; g.beginPath();
    const [x0, y0] = this.doc(i.l + S, i.t + S), [x1, y1] = this.doc(this.w - i.r, this.h - i.b);
    for (let x = Math.ceil(x0 / step * 5) * step / 5; x < x1; x += step / 5) { const [sx] = this.scr(x, 0), big = Math.abs(x / step - Math.round(x / step)) < 1e-6; g.moveTo(Math.round(sx) + .5, i.t + S); g.lineTo(Math.round(sx) + .5, i.t + (big ? 4 : 13)); if (big) g.fillText(String(Math.round(x)), sx + 3, i.t + 3); }
    for (let y = Math.ceil(y0 / step * 5) * step / 5; y < y1; y += step / 5) { const [, sy] = this.scr(0, y), big = Math.abs(y / step - Math.round(y / step)) < 1e-6; g.moveTo(i.l + S, Math.round(sy) + .5); g.lineTo(i.l + (big ? 4 : 13), Math.round(sy) + .5); if (big) { g.save(); g.translate(i.l + 3, sy + 3); g.rotate(Math.PI / 2); g.fillText(String(Math.round(y)), 0, -8); g.restore(); } } g.globalAlpha = .55; g.stroke(); g.globalAlpha = 1;
    if (this.mouse) { g.strokeStyle = this.c.me; g.beginPath(); g.moveTo(this.mouse[0], i.t); g.lineTo(this.mouse[0], i.t + S); g.moveTo(i.l, this.mouse[1]); g.lineTo(i.l + S, this.mouse[1]); g.stroke(); } g.fillStyle = bg; g.fillRect(i.l, i.t, S, S);
  }

  /* ---------- 함께 작업하는 AI의 커서 ---------- */
  cursor(by, x, y, text) { if (x == null) delete this.cursors[by]; else this.cursors[by] = { x, y, text: text ?? this.cursors[by]?.text, t: Date.now() }; this.placeCursors(); }
  placeCursors() {
    const list = this.app.doc ? Object.entries(this.cursors) : []; render(this.top, list.map(([by, c]) => { const [x, y] = this.scr(c.x, c.y); return h('div.aicur', { key: by, class: by, style: { transform: `translate(${Math.round(clamp(x, 4, this.w - 20))}px,${Math.round(clamp(y, 4, this.h - 20))}px)` } }, h('i', { html: '<svg width="18" height="20" viewBox="0 0 18 20"><path d="M2 1.5 15.5 11l-6 1.2L6.4 18z" fill="currentColor" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>' }), h('span', c.text || WHO[by])); }));
  }

  /* ---------- 입력 ---------- */
  event(e) { const x = e.clientX - this.x0, y = e.clientY - this.y0, [dx, dy] = this.v ? this.doc(x, y) : [0, 0]; return { e, sx: x, sy: y, x: dx, y: dy, p: e.pointerType === 'pen' ? e.pressure || .5 : 1, pen: e.pointerType === 'pen', shift: e.shiftKey, alt: e.altKey, cmd: e.metaKey || e.ctrlKey, button: e.button, n: 1, view: this }; }
  get gesture() { return !!this.act; }
  bind() {
    const o = this.ov, { app } = this;
    o.addEventListener('pointerdown', e => {
      o.focus({ preventScroll: true }); if (popsOpen()) closePops(); if (!app.doc || this.act) return; const ev = this.event(e), i = this.insets, q = this.tap; e.preventDefault();
      this.tap = { t: e.timeStamp, x: ev.sx, y: ev.sy, n: q && e.timeStamp - q.t < 500 && Math.hypot(ev.sx - q.x, ev.sy - q.y) < 5 ? q.n + 1 : 1 }; ev.n = this.tap.n;   // 포인터 신호의 detail은 늘 0이라 몇 번째 누름인지 직접 센다
      if (e.button === 2 || (e.button === 0 && e.ctrlKey && app.bridge.mac)) { app.context?.(ev); return; }
      try { o.setPointerCapture(e.pointerId); } catch { /* 만들어 낸 이벤트 */ }
      const S = 18, onR = app.prefs.rulers && !this.v.rot && ev.sx > i.l && ev.sy > i.t && ev.sx < this.w - i.r && ev.sy < this.h - i.b && (ev.sy < i.t + S || ev.sx < i.l + S);
      if (onR) { this.act = this.dragGuide(ev.sy < i.t + S ? 'h' : 'v', -1); return; }
      if (e.button === 1 || this.space) { this.act = this.dragPan(ev, this.space && ev.cmd); this.cursorCss(); return; }
      if (app.tool === 'move' && app.prefs.guidesOn) { const k = this.guideAt(ev); if (k) { this.act = this.dragGuide(k.k, k.i); return; } }
      const t = app.toolDef; app.hold('gesture', '그리는'); this.act = { move: (m, pts) => t.move?.(m, pts), up: m => { app.release('gesture'); t.up?.(m); } }; this.last = ev;
      try { if (t.down?.(ev) === false) { this.act = null; app.release('gesture'); } } catch (x) { this.act = null; app.release('gesture'); this.failed(x); }
    });
    o.addEventListener('pointermove', e => {
      const ev = this.event(e); this.mouse = [ev.sx, ev.sy]; app.emit('mouse', ev); if (!app.doc) return;
      if (this.act) { const c = e.getCoalescedEvents?.() || []; try { this.act.move?.(ev, (c.length ? c : [e]).map(q => this.event(q))); } catch (x) { this.failed(x); } this.last = ev; } else { app.toolDef?.hover?.(ev); this.cursorCss(ev); }
      if (app.prefs.rulers || app.toolDef?.follow) this.draw();
    });
    const up = e => { if (!this.act) return; const a = this.act; this.act = null; try { a.up?.(this.event(e)); } catch (x) { this.failed(x); } app.release('gesture'); this.cursorCss(); this.draw(); };
    o.addEventListener('pointerup', up); o.addEventListener('pointercancel', up);
    o.addEventListener('pointerleave', () => { this.mouse = null; app.emit('mouse', null); this.draw(); });
    o.addEventListener('dblclick', e => app.doc && app.toolDef?.dbl?.(this.event(e))); o.addEventListener('contextmenu', e => e.preventDefault());
    this.host.addEventListener('wheel', e => {
      if (!app.doc || !(e.target === o || this.top.contains(e.target))) return; e.preventDefault(); const at = [e.clientX - this.x0, e.clientY - this.y0], k = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey || e.altKey) this.setZoom(this.zoom * Math.exp(-clamp((e.deltaY || e.deltaX) * k, -160, 160) * (e.ctrlKey && Math.abs(e.deltaY) < 40 ? .012 : .004)), at); else this.pan(e.shiftKey && !e.deltaX ? -e.deltaY * k : -e.deltaX * k, e.shiftKey && !e.deltaX ? 0 : -e.deltaY * k);
    }, { passive: false });
    // 스페이스를 누르는 동안 손이 된다. macOS는 ⌘를 누른 채 스페이스를 떼면 알려 주지 않으므로, ⌘를 뗄 때 함께 놓은 것으로 본다. 계속 누르고 있으면 반복 신호가 다시 잡는다
    let held = false; const drop = () => { if (!held) return; held = false; app.toolDef?.space?.(false); this.space = false; this.cursorCss(); }, mods = e => { if (['Alt', 'Shift', 'Meta', 'Control'].includes(e.key)) { app.toolDef?.mod?.(e); this.cursorCss(); this.draw(); } };
    addEventListener('keydown', e => {
      if (e.code === 'Space' && !editable(e.target) && !e.target.closest?.('button')) { e.preventDefault(); if (!held && app.doc && !e.target.closest?.('[role=slider]')) { held = true; if (!app.toolDef?.space?.(true)) { this.space = true; this.cursorCss(); } } }
      mods(e);
    });
    addEventListener('keyup', e => { if (e.code === 'Space' || e.key === 'Meta') drop(); mods(e); }); addEventListener('blur', e => { if (e.target === window) drop(); });
    document.addEventListener('visibilitychange', () => this.draw());
  }
  failed(x) { this.app.fail(x); }
  /** 끌던 작업을 취소한다(esc) */
  cancelGesture() { if (!this.act) return false; const t = this.app.toolDef; this.act = null; t.abort?.(); this.app.release('gesture'); this.draw(); return true; }
  dragPan(s, zoom) { let last = [s.sx, s.sy], z = this.zoom; return { move: e => { if (zoom) this.setZoom(z * Math.exp((e.sx - s.sx) * .008), [s.sx, s.sy]); else { this.pan(e.sx - last[0], e.sy - last[1]); last = [e.sx, e.sy]; } } }; }
  guideAt(e) { const d = this.app.doc, r = 4 / this.zoom; for (const [k, v] of [['h', e.y], ['v', e.x]]) { const i = d.state.guides[k].findIndex(p => Math.abs(p - v) < r); if (i >= 0) return { k, i }; } return null; }
  dragGuide(k, i) {
    const d = this.app.doc; this.guide = { k, i, p: null }; return { move: e => { this.guide.p = Math.round(k === 'h' ? e.y : e.x); this.draw(); }, up: e => { const q = this.guide, G = d.state.guides, list = G[k].filter((_, j) => j !== i), S = this.insets, out = e.sx < S.l + 18 || e.sy < S.t + 18 || e.sx > this.w - S.r || e.sy > this.h - S.b; this.guide = null; if (q.p == null) return; if (!out) list.push(q.p); d.push(i < 0 ? '안내선' : out ? '안내선 지우기' : '안내선 옮기기', { guides: { ...G, [k]: list.sort((a, b) => a - b) } }); } };
  }
  cursorCss(ev) {
    const t = this.app.toolDef; let c = 'default';
    if (this.app.doc) c = this.space ? this.act ? 'grabbing' : 'grab' : typeof t?.cursor === 'function' ? t.cursor(ev || this.last, this) : t?.cursor || 'default';
    if (this.ov.style.cursor !== c) this.ov.style.cursor = c;
  }

  /* ---------- 자석: 캔버스 가장자리, 가운데, 안내선, 다른 레이어에 붙인다 ---------- */
  snapLines(skip = []) {
    const d = this.app.doc, s = d.state, X = [0, s.w / 2, s.w, ...s.guides.v], Y = [0, s.h / 2, s.h, ...s.guides.h], ids = new Set(skip); let n = 0;
    for (const L of s.layers) { if (ids.has(L.id) || !L.vis || n > 40 || L.type === 'adjust' || L.type === 'fill' || (L.kids && L.kids.some(k => ids.has(k.id)))) continue; const b = this.app.comp.bounds(L); if (!b || (b.w >= s.w && b.h >= s.h)) continue; n++; X.push(b.x, b.x + b.w / 2, b.x + b.w); Y.push(b.y, b.y + b.h / 2, b.y + b.h); }
    return { X, Y };
  }
  /** 사각형의 세 줄(시작, 가운데, 끝)을 가까운 줄에 붙이고, 붙은 줄을 기억해 그린다 */
  snapRect(b, S, off) {
    if (!this.app.prefs.snap || off) { this.snapped = null; return { x: 0, y: 0 }; } const r = 6 / this.zoom, go = (a, len, L) => { let m = r, at = null; for (const p of [a, a + len / 2, a + len]) for (const q of L) if (Math.abs(q - p) < m) { m = Math.abs(q - p); at = [q - p, q]; } return at; }, x = go(b.x, b.w, S.X), y = go(b.y, b.h, S.Y);
    this.snapped = x || y ? { x: x?.[1], y: y?.[1] } : null; return { x: x ? x[0] : 0, y: y ? y[0] : 0 };
  }
  snapPoint(x, y, S, off) { if (!this.app.prefs.snap || off || !S) { this.snapped = null; return [x, y]; } const r = 6 / this.zoom, go = (p, L) => { let m = r, at = null; for (const q of L) if (Math.abs(q - p) < m) { m = Math.abs(q - p); at = q; } return at; }, a = go(x, S.X), b = go(y, S.Y); this.snapped = a != null || b != null ? { x: a ?? undefined, y: b ?? undefined } : null; return [a ?? x, b ?? y]; }
  drawSnap(g) { const s = this.snapped, d = this.app.doc?.state; if (!s || !d) return; g.strokeStyle = '#e0608f'; g.lineWidth = 1; g.beginPath(); const L = (a, b) => { g.moveTo(...this.scr(...a)); g.lineTo(...this.scr(...b)); }; if (s.x != null) L([s.x, -d.h], [s.x, d.h * 2]); if (s.y != null) L([-d.w, s.y], [d.w * 2, s.y]); g.stroke(); }
}
export { icon, M3 };
