// 선택 도구와 자르기.

import { M3 } from '../../engine/gl.js';
import { interRect } from '../../engine/tiles.js';
import * as S from '../../engine/select.js';
import { objectAt } from '../../engine/subject.js';
import { h, clamp } from '../dom.js';
import { check, field, ib, numBox, pick, seg, slider } from '../controls.js';
import { grips, gripAt, gripCursor, corners, tag } from './move.js';

const OPS = [['new', '', 'square', '새로 선택'], ['add', '', 'plus', '더하기 (⇧)'], ['sub', '', 'minus', '빼기 (⌥)'], ['inter', '', 'half', '겹친 곳만 (⇧⌥)']];
const opSeg = (app, o) => seg({ v: o.op || 'new', options: OPS, label: '선택 방식', on: v => app.setOpt({ op: v }) });
/** 누를 때의 ⇧·⌥가 더하기·빼기를 정한다 */
export const opOf = (app, e, o) => { const has = !!app.doc.state.sel; if (has && e.shift && e.alt) return 'inter'; if (has && e.shift) return 'add'; if (has && e.alt) return 'sub'; return o.op || 'new'; };
const inSel = (app, e) => { const s = app.doc.state.sel; return s && s.r.pixel(Math.floor(e.x), Math.floor(e.y)) > 100; };
const selCursor = (app, e, o) => { if (!e) return 'crosshair'; const op = opOf(app, e, o); return op === 'new' && inSel(app, e) ? 'move' : 'crosshair'; };

/** 선택 영역 자체를 옮긴다 */
const moveSel = (app, tool) => ({
  start(e) { tool.shift = { x: e.x, y: e.y, s: app.doc.state.sel }; },
  move(e) { const q = tool.shift, dx = Math.round(e.x - q.x), dy = Math.round(e.y - q.y); q.d = [dx, dy]; const r = q.s.r.shifted(dx, dy); app.doc.setLive({ layers: app.doc.state.layers, sel: { r, b: { ...q.s.b, x: q.s.b.x + dx, y: q.s.b.y + dy } } }); },
  up() { const q = tool.shift; tool.shift = null; app.doc.setLive(null); if (!q.d || (!q.d[0] && !q.d[1])) return false; const { w, h: H } = app.doc.state, n = S.makeSel(q.s.r.shifted(...q.d).cropped(0, 0, w, H)); app.ctx().commit('선택 옮기기', { sel: n }); return true; },
});
const refineBtn = app => h('button.btn.sm', { disabled: !app.doc?.state.sel, onclick: () => app.open('refine') }, '가장자리 다듬기');

const marquee = (app, id, name, icon) => ({
  id, group: 'marquee', icon, name, key: 'M', hint: '끌어서 선택합니다. 끄는 중에 ⇧는 정사각형, ⌥는 가운데부터.', opts: { op: 'new', feather: 0, style: 'free', rw: 1, rh: 1 },
  options() { const o = app.opt(id); return [opSeg(app, o), field('흐리기', numBox({ v: o.feather, min: 0, max: 250, unit: 'px', w: 52, label: '가장자리 흐리기', on: v => app.setOpt({ feather: v }) })), field('모양', pick({ v: o.style, options: [['free', '자유롭게'], ['ratio', '비율 고정'], ['size', '크기 고정']], label: '모양', on: v => app.setOpt({ style: v }) })), o.style !== 'free' ? h('div.row', numBox({ v: o.rw, min: 1, max: 16000, step: o.style === 'ratio' ? .1 : 1, w: 52, label: '가로', on: v => app.setOpt({ rw: v }) }), h('span.x', '×'), numBox({ v: o.rh, min: 1, max: 16000, step: o.style === 'ratio' ? .1 : 1, w: 52, label: '세로', on: v => app.setOpt({ rh: v }) })) : null, h('i.vr'), refineBtn(app)]; },
  cursor: e => selCursor(app, e, app.opt(id)),
  down(e) { const o = app.opt(id); this.op = opOf(app, e, o); if (this.op === 'new' && inSel(app, e)) { this.mv ||= moveSel(app, this); this.mv.start(e); return; } this.s = e; this.r = null; this.had = e.shift || e.alt; this.lines = app.view.snapLines(); },
  move(e) {
    if (this.shift) return this.mv.move(e); const s = this.s, o = app.opt(id); if (!s) return; if (this.had && !e.shift && !e.alt) this.had = false; const mod = !this.had; if (this.pan) { s.x += e.x - this.pan[0]; s.y += e.y - this.pan[1]; this.pan = [e.x, e.y]; }
    const [ex, ey] = app.view.snapPoint(e.x, e.y, this.lines, e.cmd); let w = ex - s.x, H = ey - s.y; if (o.style === 'size') { this.r = { x: Math.round(ex - o.rw), y: Math.round(ey - o.rh), w: o.rw, h: o.rh }; return app.view.draw(); }
    const k = o.style === 'ratio' ? o.rw / o.rh : mod && e.shift ? 1 : 0; if (k) { const m = Math.max(Math.abs(w), Math.abs(H) * k); w = Math.sign(w || 1) * m; H = Math.sign(H || 1) * m / k; }
    let r = mod && e.alt ? { x: s.x - Math.abs(w), y: s.y - Math.abs(H), w: Math.abs(w) * 2, h: Math.abs(H) * 2 } : { x: Math.min(s.x, s.x + w), y: Math.min(s.y, s.y + H), w: Math.abs(w), h: Math.abs(H) }; const x = Math.round(r.x), y = Math.round(r.y); this.r = { x, y, w: Math.round(r.x + r.w) - x, h: Math.round(r.y + r.h) - y }; app.view.draw();
  },
  space(on) { if (!this.s || !this.r) return false; this.pan = on ? app.view.mouse && app.view.doc(...app.view.mouse) : null; return true; },
  up(e) { if (this.shift) { if (!this.mv.up()) app.run('select.none'); return; } const r = this.r, o = app.opt(id); app.view.snapped = null; this.s = this.r = null; this.pan = null; if (!r || r.w < 1 || r.h < 1) { if (this.op === 'new' && app.doc.state.sel) app.run('select.none'); return; } app.run(id === 'select' ? 'select.rect' : 'select.ellipse', { ...r, op: this.op, feather: o.feather }); },
  abort() { this.s = this.r = this.shift = null; app.view.snapped = null; app.doc.setLive(null); },
  overlay(g, v) { v.drawSnap(g); const r = this.r; if (!r) return; if (id === 'select') v.line(g, corners(r).map(p => v.scr(...p)), { close: true, dash: [4, 4] }); else { const L = []; for (let i = 0; i <= 64; i++) { const a = i / 32 * Math.PI; L.push(v.scr(r.x + r.w / 2 + Math.cos(a) * r.w / 2, r.y + r.h / 2 + Math.sin(a) * r.h / 2)); } v.line(g, L, { close: true, dash: [4, 4] }); } const m = v.mouse || [0, 0]; tag(g, v, m[0] + 14, m[1] + 14, `${r.w} × ${r.h}`); },
});

const lasso = (app, id) => ({
  id, group: 'lasso', icon: id, name: id === 'lasso' ? '올가미' : '다각형 올가미', key: 'L', hint: id === 'lasso' ? '손으로 그려서 선택합니다.' : '모서리를 차례로 누르고, 처음 점을 누르거나 Enter로 닫습니다.', opts: { op: 'new', feather: 0 },
  options() { const o = app.opt(id); return [opSeg(app, o), field('흐리기', numBox({ v: o.feather, min: 0, max: 250, unit: 'px', w: 52, label: '가장자리 흐리기', on: v => app.setOpt({ feather: v }) })), h('i.vr'), refineBtn(app)]; },
  menu() { return id === 'polylasso' && this.pts ? [{ label: '여기까지로 닫기', key: '↩', off: this.pts.length < 3, on: () => this.close() }, { label: '마지막 점 지우기', key: '⌫', on: () => this.press({ key: 'Backspace' }) }, { label: '취소', key: 'esc', on: () => this.abort() }] : null; },
  cursor: e => selCursor(app, e, app.opt(id)), follow: id !== 'lasso',
  down(e) {
    if (id === 'polylasso') { if (!this.pts) { this.op = opOf(app, e, app.opt(id)); this.pts = [[e.x, e.y]]; app.hold('poly', '선택'); } else { const a = app.view.scr(...this.pts[0]); if (this.pts.length > 2 && Math.hypot(a[0] - e.sx, a[1] - e.sy) < 9) return this.close(); this.pts.push(this.snap(e)); } return app.view.draw(); }
    this.op = opOf(app, e, app.opt(id)); if (this.op === 'new' && inSel(app, e)) { this.mv ||= moveSel(app, this); this.mv.start(e); return; } this.pts = [[e.x, e.y]];
  },
  snap(e) { const p = this.pts?.at(-1); if (!e.shift || !p) return [e.x, e.y]; const a = Math.round(Math.atan2(e.y - p[1], e.x - p[0]) / (Math.PI / 4)) * Math.PI / 4, d = Math.hypot(e.x - p[0], e.y - p[1]); return [p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d]; },
  move(e, list) { if (this.shift) return this.mv.move(e); if (id === 'polylasso' || !this.pts) return; for (const q of list) this.pts.push([q.x, q.y]); app.view.draw(); },
  hover(e) { if (this.pts) this.at = this.snap(e); },
  up() { if (this.shift) { if (!this.mv.up()) app.run('select.none'); return; } if (id === 'lasso') this.close(); },
  close() { const p = this.pts, o = app.opt(id); this.pts = this.at = null; app.release('poly'); app.view.draw(); if (!p || p.length < 3) { if (this.op === 'new' && app.doc.state.sel) app.run('select.none'); return; } app.run('select.polygon', { points: p.map(q => [+q[0].toFixed(1), +q[1].toFixed(1)]), op: this.op, feather: o.feather }); },
  press(e) { if (!this.pts || id === 'lasso') return false; if (e.key === 'Enter') { this.close(); return true; } if (e.key === 'Backspace') { this.pts.pop(); if (!this.pts.length) this.abort(); app.view.draw(); return true; } if (e.key === 'Escape') { this.abort(); return true; } return false; },
  dbl() { if (id === 'polylasso' && this.pts?.length > 2) { this.pts.pop(); this.close(); } }, leave() { this.abort(); }, abort() { this.pts = this.at = this.shift = null; app.release('poly'); app.doc?.setLive(null); app.view.draw(); },
  overlay(g, v) { if (!this.pts) return; const L = this.pts.map(p => v.scr(...p)); if (this.at) L.push(v.scr(...this.at)); v.line(g, L, { dash: id === 'lasso' ? null : [4, 4] }); if (id === 'polylasso') v.knob(g, ...L[0], { round: true, r: 4 }); },
});

/** 화면에 보이는 그림을 문서 상태마다 한 번만 읽어 둔다 */
export const picture = app => { const st = app.doc.state; if (app.pic?.layers !== st.layers || app.pic.w !== st.w) app.pic = { layers: st.layers, ...app.ctx().image() }; return app.pic; };

const objectTool = app => ({
  id: 'object', group: 'object', icon: 'object', name: '물체 선택', key: 'W', hint: '물체를 누르거나, 물체를 감싸도록 네모를 끕니다.', opts: { op: 'new' },
  options() { return [opSeg(app, app.opt('object')), h('button.btn.sm', { disabled: !app.doc, onclick: () => app.run('select.subject') }, '주인공 한 번에 선택'), h('i.vr'), refineBtn(app)]; }, cursor: e => e ? 'crosshair' : 'default',
  down(e) { this.s = e; this.r = null; this.op = opOf(app, e, app.opt('object')); },
  move(e) { const s = this.s; if (!s || Math.hypot(e.sx - s.sx, e.sy - s.sy) < 5) return; this.r = { x: Math.min(s.x, e.x), y: Math.min(s.y, e.y), w: Math.abs(e.x - s.x), h: Math.abs(e.y - s.y) }; app.view.draw(); },
  up(e) { const r = this.r && interRect(this.r, { x: 0, y: 0, ...app.ctx().size }); this.r = this.s = null; app.run('select.object', r ? { area: r, op: this.op } : { x: e.x, y: e.y, op: this.op }); }, abort() { this.r = this.s = null; },
  overlay(g, v) { if (this.r) v.line(g, corners(this.r).map(p => v.scr(...p)), { close: true, dash: [5, 4] }); },
});
const quickTool = app => ({
  id: 'quick', group: 'object', icon: 'quick', name: '빠른 선택 붓', key: 'W', hint: '칠한 곳과 비슷한 이웃으로 번지며 선택합니다. ⌥를 누르면 뺍니다.', brush: { size: 40 }, opts: {}, follow: true, sizes: true,
  options() { const b = app.brushFor('quick'); return [h('div.w190', slider({ label: '크기', v: b.size, min: 2, max: 400, unit: 'px', log: true, on: v => app.setBrush({ size: v }) })), h('i.vr'), refineBtn(app)]; }, cursor: () => 'crosshair',
  down(e) { this.sub = e.alt; const st = app.doc.state, m = this.m = picture(app); this.acc = st.sel ? st.sel.r.read(0, 0, m.w, m.h).slice() : new Uint8ClampedArray(m.w * m.h); if (this.sub && !st.sel) { this.acc = null; return; } this.dab(e); },
  dab(e) { const m = this.m, r = app.brushFor('quick').size / 2, g = S.growFrom(m.data, m.w, m.h, e.x, e.y, r); if (!g || !this.acc) return; for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.d[y * g.w + x]) this.acc[(y + g.y) * m.w + x + g.x] = this.sub ? 0 : 255; this.lx = e.x; this.ly = e.y; const s = S.selFrom(this.acc.slice(), m.w, m.h); app.doc.setLive({ layers: app.doc.state.layers, sel: s }); },
  move(e) { if (!this.acc || Math.hypot(e.x - this.lx, e.y - this.ly) < app.brushFor('quick').size * .28) return; this.dab(e); },
  up() { const s = app.doc.live?.sel; this.acc = null; if (app.doc.live) app.ctx().commit('빠른 선택', { sel: s || null }); }, abort() { this.acc = null; app.doc.setLive(null); }, overlay(g, v) { ring(g, v, app.brushFor('quick').size); },
});
const wandTool = app => ({
  id: 'wand', group: 'object', icon: 'wand', name: '마법봉', key: 'W', hint: '누른 곳과 비슷한 색을 선택합니다.', opts: { op: 'new', tol: 32, near: true, all: true, aa: true },
  options() { const o = app.opt('wand'); return [opSeg(app, o), h('div.w190', slider({ label: '허용 오차', v: o.tol, min: 0, max: 255, def: 32, on: v => app.setOpt({ tol: v }) })), check({ label: '이어진 곳만', v: o.near, on: v => app.setOpt({ near: v }) }), check({ label: '모든 레이어 보기', v: o.all, on: v => app.setOpt({ all: v }) }), h('i.vr'), refineBtn(app)]; }, cursor: () => 'crosshair',
  down(e) { const o = app.opt('wand'); app.run('select.wand', { x: Math.floor(e.x), y: Math.floor(e.y), tol: o.tol, near: o.near, all: o.all, aa: o.aa, op: opOf(app, e, o) }); return false; },
});
export function ring(g, v, size, { hard = null, round = 1, angle = 0 } = {}) { if (!v.mouse) return; const [x, y] = v.mouse, r = Math.max(1.5, size / 2 * v.zoom), a = angle * Math.PI / 180 + v.v.rot; g.beginPath(); g.ellipse(x, y, r, Math.max(1, r * round), a, 0, 7); v.two(g, { color: '#fff', under: 'rgba(20,22,26,.7)' }); if (r < 5 || r > 900) { g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x + 6, y); g.moveTo(x, y - 6); g.lineTo(x, y + 6); v.two(g); } }

/* ---------- 자르기 ---------- */
export const RATIOS = [['free', '자유롭게', 0], ['orig', '원본 비율', -1], ['1:1', '1:1 정사각형', 1], ['4:5', '4:5 세로 게시물', .8], ['2:3', '2:3', 2 / 3], ['3:2', '3:2 사진', 1.5], ['4:3', '4:3', 4 / 3], ['16:9', '16:9 영상', 16 / 9], ['9:16', '9:16 세로 영상', 9 / 16], ['a4', 'A4', 1 / Math.SQRT2]];
const cropTool = app => ({
  id: 'crop', group: 'crop', icon: 'crop', name: '자르기', key: 'C', hint: '모서리를 끌고 Enter를 누르면 잘립니다. 바깥을 끌면 기울기가 바뀝니다.', opts: { ratio: 'free', trim: true, thirds: true },
  options() {
    const o = app.opt('crop'), r = this.rect(); if (!r) return []; return [field('비율', pick({ v: o.ratio, options: RATIOS.map(x => [x[0], x[1]]), label: '자르기 비율', on: v => { app.setOpt({ ratio: v }); this.fitRatio(); } })), ib('rotate', '가로세로 바꾸기', () => { this.flipped = !this.flipped; const q = this.rect(), c = [q.x + q.w / 2, q.y + q.h / 2]; this.r = this.inside({ x: c[0] - q.h / 2, y: c[1] - q.w / 2, w: q.h, h: q.w }); app.emit('opts'); }, { size: 17 }),
      field('너비', numBox({ v: Math.round(r.w), min: 1, max: 16000, w: 54, label: '자를 너비', on: v => { this.r = { ...r, w: v }; app.emit('opts'); } })), field('높이', numBox({ v: Math.round(r.h), min: 1, max: 16000, w: 54, label: '자를 높이', on: v => { this.r = { ...r, h: v }; app.emit('opts'); } })), h('div.w170', slider({ label: '기울기', v: +(this.a || 0).toFixed(1), min: -45, max: 45, step: .1, def: 0, unit: '°', on: v => { this.a = v; app.emit('opts'); } })),
      check({ label: '잘린 부분 버리기', v: o.trim, on: v => app.setOpt({ trim: v }), hint: '끄면 잘린 부분을 숨겨만 둡니다. 나중에 캔버스를 늘리면 다시 나옵니다.' }), h('span.grow'), this.changed() ? h('div.row.done', h('button.btn', { onclick: () => this.reset() }, '취소'), h('button.btn.pri', { onclick: () => this.go() }, '자르기')) : null];
  },
  menu() { const o = app.opt('crop'); return [...(this.changed() ? [{ label: '자르기', key: '↩', on: () => this.go() }, { label: '취소', key: 'esc', on: () => this.reset() }, '-'] : []), ...RATIOS.map(([k, n]) => ({ label: n, check: o.ratio === k, on: () => { app.setOpt({ ratio: k }, 'crop'); this.fitRatio(); } }))]; },
  rect() { const d = app.doc; if (!d) return null; if (this.of !== d.state.layers || this.dk !== d) { this.of = d.state.layers; this.dk = d; this.r = null; this.a = 0; } return this.r || { x: 0, y: 0, w: d.state.w, h: d.state.h }; },
  changed() { const s = app.doc.state, r = this.rect(); return !!this.a || r.x !== 0 || r.y !== 0 || r.w !== s.w || r.h !== s.h; },
  inside(r) { const s = app.doc.state, k = Math.min(1, s.w / r.w, s.h / r.h), w = r.w * k, H = r.h * k, cx = r.x + r.w / 2, cy = r.y + r.h / 2; return { x: clamp(cx - w / 2, 0, s.w - w), y: clamp(cy - H / 2, 0, s.h - H), w, h: H }; },
  ratio() { const o = app.opt('crop'), s = app.doc.state; let k = RATIOS.find(x => x[0] === o.ratio)?.[2] || 0; if (k < 0) k = s.w / s.h; return k && this.flipped ? 1 / k : k; },
  fitRatio() { const k = this.ratio(), r = this.rect(); if (k) { const s = app.doc.state; let w = s.w, H = w / k; if (H > s.h) { H = s.h; w = H * k; } this.r = this.inside({ x: r.x + r.w / 2 - w / 2, y: r.y + r.h / 2 - H / 2, w, h: H }); } app.view.draw(); app.emit('opts'); },
  get T() { const r = this.rect(); return M3.about(M3.rot((this.a || 0) * Math.PI / 180), r.x + r.w / 2, r.y + r.h / 2); },
  cursor(e, v) { if (!e || !app.doc) return 'default'; const r = this.rect(); return gripCursor(gripAt(v, this.T, r, e.sx, e.sy), v, this.T, r); },
  down(e) { this.rect(); this.g = gripAt(app.view, this.T, this.rect(), e.sx, e.sy); this.s = e; this.r0 = this.rect(); this.a0 = this.a || 0; this.fresh = !this.changed() && this.g.kind === 'in'; this.lines = app.view.snapLines(); },
  move(e) {
    const g = this.g, s = this.s, r = this.r0, k = this.ratio(); if (!g || Math.hypot(e.sx - s.sx, e.sy - s.sy) < 3) return;
    if (this.fresh) { let w = e.x - s.x, H = e.y - s.y; const q = k || (e.shift ? 1 : 0); if (q) { const m = Math.max(Math.abs(w), Math.abs(H) * q); w = Math.sign(w || 1) * m; H = Math.sign(H || 1) * m / q; } this.r = this.round({ x: Math.min(s.x, s.x + w), y: Math.min(s.y, s.y + H), w: Math.max(1, Math.abs(w)), h: Math.max(1, Math.abs(H)) }); }
    else if (g.kind === 'in') { const n = { ...r, x: r.x + e.x - s.x, y: r.y + e.y - s.y }, q = app.view.snapRect(n, this.lines, e.cmd); this.r = this.round({ ...n, x: n.x + q.x, y: n.y + q.y }); }
    else if (g.kind === 'out') { const cx = r.x + r.w / 2, cy = r.y + r.h / 2; let a = this.a0 + (Math.atan2(e.y - cy, e.x - cx) - Math.atan2(s.y - cy, s.x - cx)) * 180 / Math.PI; a = ((a + 540) % 360) - 180; this.a = clamp(e.shift ? Math.round(a / 15) * 15 : Math.abs(a) < .6 ? 0 : +a.toFixed(1), -45, 45); }
    else {
      const inv = M3.inv(M3.about(M3.rot(this.a0 * Math.PI / 180), r.x + r.w / 2, r.y + r.h / 2)), p = M3.at(inv, ...(this.a0 ? [e.x, e.y] : app.view.snapPoint(e.x, e.y, this.lines, e.cmd))); let x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h; if (g.u === 0) x0 = Math.min(p[0], x1 - 1); if (g.u === 1) x1 = Math.max(p[0], x0 + 1); if (g.v === 0) y0 = Math.min(p[1], y1 - 1); if (g.v === 1) y1 = Math.max(p[1], y0 + 1); if (e.alt) { const cx = r.x + r.w / 2, cy = r.y + r.h / 2; if (g.u !== .5) { const m = g.u ? x1 - cx : cx - x0; x0 = cx - m; x1 = cx + m; } if (g.v !== .5) { const m = g.v ? y1 - cy : cy - y0; y0 = cy - m; y1 = cy + m; } }
      const q = k || (e.shift ? r.w / r.h : 0); if (q) { let w = x1 - x0, H = y1 - y0; if (g.u === .5) w = H * q; else if (g.v === .5) H = w / q; else if (w / H > q) H = w / q; else w = H * q; if (e.alt || g.u === .5) { const c = (x0 + x1) / 2; x0 = c - w / 2; x1 = c + w / 2; } else if (g.u === 0) x0 = x1 - w; else x1 = x0 + w; if (e.alt || g.v === .5) { const c = (y0 + y1) / 2; y0 = c - H / 2; y1 = c + H / 2; } else if (g.v === 0) y0 = y1 - H; else y1 = y0 + H; }
      const n = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; if (this.a0) { const R = M3.rot(this.a0 * Math.PI / 180), o = [r.x + r.w / 2, r.y + r.h / 2], c = [n.x + n.w / 2 - o[0], n.y + n.h / 2 - o[1]], q = M3.at(R, ...c); this.r = { ...n, x: o[0] + q[0] - n.w / 2, y: o[1] + q[1] - n.h / 2 }; } else this.r = this.round(n);
    }
    app.view.draw(); app.emit('opts');
  },
  round: r => { const x = Math.round(r.x), y = Math.round(r.y); return { x, y, w: Math.max(1, Math.round(r.x + r.w) - x), h: Math.max(1, Math.round(r.y + r.h) - y) }; },
  up() { this.g = null; app.view.snapped = null; }, abort() { this.r = this.r0; this.a = this.a0; }, dbl() { this.go(); }, reset() { this.r = null; this.a = 0; app.view.draw(); app.emit('opts'); }, leave() { this.reset(); },
  activate() { const s = app.doc?.state.sel; this.rect(); if (s) { this.r = { ...s.b }; app.emit('opts'); } },
  go() { if (!this.changed()) return; const r = this.rect(); app.run('image.crop', { x: +r.x.toFixed(2), y: +r.y.toFixed(2), w: r.w, h: r.h, angle: this.a || 0, trim: app.opt('crop').trim }); },
  press(e) { if (e.key === 'Enter') { this.go(); return true; } if (e.key === 'Escape' && this.changed()) { this.reset(); return true; } const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (k && this.changed()) { const n = e.shiftKey ? 10 : 1, r = this.rect(); this.r = { ...r, x: r.x + k[0] * n, y: r.y + k[1] * n }; app.view.draw(); return true; } return false; },
  overlay(g, v) {
    if (!app.doc) return; const r = this.rect(), T = this.T, q = corners(r).map(p => v.scr(...M3.at(T, ...p))); g.beginPath(); g.rect(0, 0, v.w, v.h); g.moveTo(...q[0]); for (const p of [q[3], q[2], q[1]]) g.lineTo(...p); g.closePath(); g.fillStyle = v.dark ? 'rgba(24,25,27,.62)' : 'rgba(217,218,220,.74)'; g.fill('evenodd');
    if (this.g) { const at = (a, b) => v.scr(...M3.at(T, r.x + r.w * a, r.y + r.h * b)); for (const t of this.g.kind === 'out' ? [1 / 6, 2 / 6, .5, 4 / 6, 5 / 6] : [1 / 3, 2 / 3]) { v.line(g, [at(t, 0), at(t, 1)], { color: 'rgba(255,255,255,.75)', under: 'rgba(20,22,26,.25)' }); v.line(g, [at(0, t), at(1, t)], { color: 'rgba(255,255,255,.75)', under: 'rgba(20,22,26,.25)' }); } }
    v.line(g, q, { close: true, w: 1.25 }); g.lineCap = 'round'; const L = 15; for (const p of grips(T, r)) { const [x, y] = v.scr(...p.at), dir = (a, b) => { const o = v.scr(...M3.at(T, r.x + r.w * a, r.y + r.h * b)), n = Math.hypot(o[0] - x, o[1] - y) || 1, m = Math.min(L, n / 3); return [x + (o[0] - x) / n * m, y + (o[1] - y) / n * m]; }; g.beginPath(); if (p.kind === 'corner') { g.moveTo(...dir(1 - p.u, p.v)); g.lineTo(x, y); g.lineTo(...dir(p.u, 1 - p.v)); } else { const a = p.u === .5 ? [dir(0, p.v), dir(1, p.v)] : [dir(p.u, 0), dir(p.u, 1)]; g.moveTo(...a[0]); g.lineTo(...a[1]); } v.two(g, { w: 3, under: 'rgba(20,22,26,.55)' }); }
    if (this.g) { const m = v.mouse || [0, 0]; tag(g, v, m[0] + 16, m[1] + 16, this.g.kind === 'out' ? `${(this.a || 0).toFixed(1)}°` : `${Math.round(r.w)} × ${Math.round(r.h)}`); }
  },
});
export const selectTools = app => [marquee(app, 'select', '네모 선택', 'select'), marquee(app, 'ellipse', '원 선택', 'ellipse'), lasso(app, 'lasso'), lasso(app, 'polylasso'), objectTool(app), quickTool(app), wandTool(app), cropTool(app)];
export { objectAt };
