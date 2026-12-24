// 이동 도구와 자유 변형.

import { M3 } from '../../engine/gl.js';
import { unionRect, growRect, Raster } from '../../engine/tiles.js';
import { findLayer, updateLayer, mapLayers, topMost, insertAbove, makeLayer, parentOf, uid } from '../../engine/doc.js';
import { RESAMPLES, WARPS, namedWarp, bezierPatch, patchPoints } from '../../engine/ops.js';
import { warpLayer, solo } from '../../commands.js';
import * as LY from '../../layers.js';
import { h, icon, clamp } from '../dom.js';
import { check, ib, numBox, pick, seg, field, slider } from '../controls.js';

/** 문서의 한 점에 그림이 있는 레이어를 위에서부터 하나씩 */
export function* layersAt(app, x, y, list = app.doc.state.layers) {
  for (const L of list.toReversed()) {
    if (!L.vis || !L.op) continue; if (L.mask?.on && L.mask.r.pixel(Math.floor(x - L.mask.x), Math.floor(y - L.mask.y)) < 12) continue;
    if (L.kids) { yield* layersAt(app, x, y, L.kids); continue; } if (!L.r || !LY.hasPixels(L)) continue;
    const [u, v] = L.smart ? M3.at(M3.inv(L.smart.H), x, y) : [x - L.x, y - L.y]; if (L.r.pixel(Math.floor(u), Math.floor(v))[3] > 10) yield L;
  }
}
/** 문서의 한 점에 보이는 가장 위 레이어. whole이면 그 레이어를 담은 가장 바깥 그룹 */
export function hitLayer(app, x, y, whole = false) { const L = layersAt(app, x, y).next().value || null; return L && whole ? app.doc.state.layers.find(t => t.id === L.id || (t.kids && findLayer(t.kids, L.id))) : L; }
export const boundsOf = (app, list) => list.reduce((a, l) => unionRect(a, app.comp.bounds(l)), null);
const corners = b => [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];

const aligns = [['left', '왼쪽 맞춤', 'oleft'], ['center', '가로 가운데', 'ocenter'], ['right', '오른쪽 맞춤', 'oright'], ['top', '위쪽 맞춤', 'otop'], ['middle', '세로 가운데', 'omiddle'], ['bottom', '아래쪽 맞춤', 'obottom']];
export const alignRow = app => { const many = app.doc && app.doc.state.active.length > 1; return h('div.row.al', aligns.map(([id, label, ic]) => h('span', { key: id }, ib(ic, label + (many ? ' (서로)' : ' (캔버스)'), () => app.run('layer.align', { edge: id }), { size: 17 }))), h('i.vr'), ib('dhor', '가로 간격 고르게', () => app.run('layer.distribute', { axis: 'h' }), { size: 17, off: !app.doc || app.doc.state.active.length < 3 }), ib('dver', '세로 간격 고르게', () => app.run('layer.distribute', { axis: 'v' }), { size: 17, off: !app.doc || app.doc.state.active.length < 3 })); };

export const moveTool = app => ({
  id: 'move', group: 'move', icon: 'move', name: '이동', key: 'V', hint: '레이어나 선택한 부분을 옮깁니다. ⌥를 누르고 끌면 복제합니다.',
  opts: { auto: true, whole: false, box: true },
  options: () => { const o = app.opt('move'); return [check({ label: '누른 레이어 자동 선택', v: o.auto, on: v => app.setOpt({ auto: v }) }), o.auto ? check({ label: '그룹째', v: o.whole, on: v => app.setOpt({ whole: v }) }) : null, check({ label: '변형 상자', v: o.box, on: v => app.setOpt({ box: v }) }), h('i.vr'), alignRow(app)]; },
  cursor(e) { if (!e) return 'default'; const g = this.grip?.(e); if (g) return gripCursor(g, app.view, this.T0 || M3.id(), this.bx); return e.alt ? 'copy' : 'default'; },
  targets() { const d = app.doc; return topMost(d.state.layers, d.state.active); },
  boxOf() { const d = app.doc; if (!d || d.live) return null; const L = this.targets(); if (!L.length || L.some(l => l.lock.all || l.lock.pos)) return null; if (d.state.sel && L.length === 1 && L[0].type === 'raster') return null; const k = d.state; if (this.bk === k) return this.bx; this.bk = k; return this.bx = boundsOf(app, L); },
  grip(e) { if (!app.opt('move').box || app.view.act) return null; const b = this.boxOf(); if (!b || b.w * app.view.zoom < 14 || b.h * app.view.zoom < 14) return null; const g = gripAt(app.view, M3.id(), b, e.sx, e.sy); return g && g.kind !== 'in' && g.kind !== 'out' ? g : null; },
  down(e) {
    const d = app.doc, o = app.opt('move'), g = this.grip(e); if (g) { const t = new Transform(app, {}); app.enter(t); t.down(e, g); this.via = t; return; }
    this.via = null; let L = this.targets(); const sel = d.state.sel; this.mode = 'layer'; this.moved = false; this.start = e;
    if (sel && L.length === 1 && L[0].type === 'raster' && sel.r.pixel(Math.floor(e.x), Math.floor(e.y)) > 20) this.mode = 'sel';
    else if (o.auto !== e.cmd) { const hit = hitLayer(app, e.x, e.y, o.whole); if (hit && !L.some(l => l.id === hit.id || (l.kids && findLayer(l.kids, hit.id)))) { app.run('layer.select', { layers: e.shift ? [...d.state.active, hit.id] : [hit.id] }, { quiet: true }); L = this.targets(); } }
    if (!L.length) { this.mode = null; return; }
    this.lock = L.find(l => l.lock.all || l.lock.pos); this.ids = L.map(l => l.id); this.box = this.mode === 'sel' ? sel.b : boundsOf(app, L); this.dup = e.alt; this.lines = app.view.snapLines(this.ids); this.base = d.state.layers; this.d = [0, 0];
  },
  move(e) {
    if (this.via) return this.via.move(e); if (!this.mode) return; const d = app.doc, s = this.start; let dx = e.x - s.x, dy = e.y - s.y; if (!this.moved && Math.hypot(e.sx - s.sx, e.sy - s.sy) < 3) return;
    if (!this.moved) { if (this.lock) { this.mode = null; app.ctx().free(this.lock, 'pos'); } this.moved = true; this.prepare(); }
    if (e.shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; } dx = Math.round(dx); dy = Math.round(dy);
    if (this.box) { const q = app.view.snapRect({ ...this.box, x: this.box.x + dx, y: this.box.y + dy }, this.lines, e.cmd); if (!(e.shift && dx === 0)) dx += Math.round(q.x); if (!(e.shift && dy === 0)) dy += Math.round(q.y); }
    this.d = [dx, dy]; d.setLive(this.liveAt(dx, dy));
  },
  /** 끄는 동안 보여 줄 임시 레이어를 한 번만 만들어 둔다 */
  prepare() {
    const d = app.doc, st = d.state; if (this.mode === 'sel') { const L = findLayer(st.layers, this.ids[0]), { rest, piece } = cutOut(L, st.sel, this.dup); this.rest = rest; this.piece = piece; this.sel = st.sel; return; }
    if (this.dup) { this.clones = this.ids.map(id => LY.cloneLayer(findLayer(st.layers, id), 'me')); }
  },
  liveAt(dx, dy) {
    if (this.mode === 'sel') { const L = findLayer(this.base, this.ids[0]), p = { ...this.piece, x: this.piece.x + dx, y: this.piece.y + dy }; return { layers: updateLayer(this.base, L.id, floatGroup(L, this.rest, p)), sel: null, note: { dx, dy } }; }
    if (this.dup) { let list = this.base; this.ids.forEach((id, i) => { list = insertAbove(list, id, LY.moveLayer(this.clones[i], dx, dy)); }); return { layers: list }; }
    const s = new Set(this.ids); return { layers: mapLayers(this.base, l => s.has(l.id) ? LY.moveLayer(l, dx, dy) : l) };
  },
  up(e) {
    if (this.via) { this.via.up(e); this.via = null; return; } app.view.snapped = null; const [dx, dy] = this.d || [0, 0], m = this.mode, was = this.moved; this.mode = null; this.moved = false; this.piece = this.rest = this.clones = null; if (!was || !m) return; app.doc.setLive(null); if (!dx && !dy) return;
    if (m === 'sel') app.run('edit.matrix', { m: M3.move(dx, dy), layers: this.ids, sel: true, dup: this.dup, label: this.dup ? '복제해 옮기기' : '선택 이동' }); else if (this.dup) app.run('edit.matrix', { m: M3.move(dx, dy), layers: this.ids, dup: true, label: '복제' }); else app.run('layer.move', { dx, dy, layers: this.ids });
  },
  abort() { if (this.via) { app.finish(false); this.via = null; } this.mode = null; this.moved = false; app.view.snapped = null; app.doc.setLive(null); },
  press(e) { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!k || !app.doc?.state.active.length) return false; const n = e.shiftKey ? 10 : 1, s = app.doc.state.sel, L = this.targets(); if (s && L.length === 1 && L[0].type === 'raster') app.run('edit.transform', { dx: k[0] * n, dy: k[1] * n }); else app.run('layer.move', { dx: k[0] * n, dy: k[1] * n, nudge: true }); return true; },
  dbl(e) { const L = hitLayer(app, e.x, e.y); if (L?.type === 'text') { app.run('layer.select', { layers: [L.id] }, { quiet: true }); app.setTool('text'); app.tools.text.edit(L); } },
  overlay(g, v) {
    v.drawSnap(g); const d = app.doc; if (this.mode && this.moved) { const b = this.box; if (b) { const [dx, dy] = this.d, p = v.scr(b.x + dx + b.w, b.y + dy + b.h); tag(g, v, p[0] + 10, p[1] + 10, `${dx > 0 ? '+' : ''}${dx}, ${dy > 0 ? '+' : ''}${dy}`); } return; }
    const b = app.opt('move').box && this.boxOf(); if (b) { const L = this.targets(), c = v.c[L.length === 1 ? L[0].by : 'me'] || v.c.me; v.line(g, corners(b).map(p => v.scr(...p)), { close: true, color: c, under: 'rgba(255,255,255,.55)' }); if (b.w * v.zoom > 14 && b.h * v.zoom > 14) for (const p of grips(M3.id(), b)) v.knob(g, ...v.scr(...p.at), { r: 3.5, color: c }); }
    if (d.live) return;
  },
});
/** 선택한 부분을 레이어에서 떼어 낸다 */
export function cutOut(L, sel, keep) { const cut = LY.maskPixels(L.r, L.x, L.y, sel, true); if (!cut.bounds()) throw Object.assign(new Error('선택한 곳에 픽셀이 없습니다.'), { soft: true }); const plain = { ...solo(L), mask: null, fx: null }; return { rest: { ...plain, id: uid(), r: keep ? L.r : LY.maskPixels(L.r, L.x, L.y, sel, false) }, piece: { ...plain, id: uid(), r: cut } }; }
export const floatGroup = (L, rest, piece) => ({ ...makeLayer('group'), id: L.id, name: L.name, by: L.by, op: L.op, fill: L.fill, mode: L.mode, clip: L.clip, mask: L.mask, fx: L.fx, kids: [rest, piece] });
export function tag(g, v, x, y, s) { g.font = '600 11px "Pretendard Variable",sans-serif'; const w = g.measureText(s).width + 12; x = clamp(x, 2, v.w - w - 2); y = clamp(y, 2, v.h - 22); g.fillStyle = 'rgba(31,34,38,.88)'; g.beginPath(); g.roundRect(x, y, w, 20, 5); g.fill(); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(s, x + 6, y + 10.5); }

/* ---------- 변형 손잡이 ---------- */
const GRIPS = [[0, 0], [.5, 0], [1, 0], [1, .5], [1, 1], [.5, 1], [0, 1], [0, .5]];
export const grips = (T, b) => GRIPS.map(([u, v], i) => ({ kind: i % 2 ? 'edge' : 'corner', u, v, i, at: M3.at(T, b.x + b.w * u, b.y + b.h * v) }));
export function gripAt(view, T, b, sx, sy) {
  let best = null, m = 9; for (const g of grips(T, b)) { const [x, y] = view.scr(...g.at), d = Math.hypot(x - sx, y - sy); if (d < m) { m = d; best = g; } } if (best) return best;
  const q = corners(b).map(p => view.scr(...M3.at(T, ...p))); let inside = false; for (let i = 0, j = 3; i < 4; j = i++) { const [xi, yi] = q[i], [xj, yj] = q[j]; if ((yi > sy) !== (yj > sy) && sx < (xj - xi) * (sy - yi) / (yj - yi) + xi) inside = !inside; } return { kind: inside ? 'in' : 'out' };
}
const ROT = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#fff" stroke-width="4"><path d="M5 14a7.5 7.5 0 0 1 14 0"/><path d="M2 11l3 3.6L9 12M22 11l-3 3.6L15 12"/></g><g stroke="#1f2226" stroke-width="1.8"><path d="M5 14a7.5 7.5 0 0 1 14 0"/><path d="M2 11l3 3.6L9 12M22 11l-3 3.6L15 12"/></g></svg>')}") 12 12, crosshair`;
export function gripCursor(g, view, T, b) { if (g.kind === 'in') return 'move'; if (g.kind === 'out') return ROT; if (!b) return 'pointer'; const c = view.scr(...M3.at(T, b.x + b.w / 2, b.y + b.h / 2)), p = view.scr(...g.at), a = (Math.atan2(p[1] - c[1], p[0] - c[0]) * 180 / Math.PI + 360) % 180, dir = g.kind === 'edge' && g.u === .5 ? (Math.abs(a - 90) < 22 ? 90 : a) : a; return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][Math.round(dir / 45) % 4]; }

/* ---------- 자유 변형 ---------- */
export class Transform {
  /** start: 'warp'면 휘기로 시작한다 */
  constructor(app, { warp = false } = {}) {
    this.app = app; this.name = '변형'; this.icon = 'transform'; this.hint = '모서리를 끌면 크기, 바깥을 끌면 회전. ⌘를 누르고 모서리를 끌면 원근, ⌥를 누르고 안쪽을 누르면 회전 중심.'; const d = app.doc, L = topMost(d.state.layers, d.state.active), c = app.ctx();
    if (!L.length) throw Object.assign(new Error('먼저 레이어를 고르세요.'), { soft: true }); for (const l of L) c.free(l, 'pos');
    this.ids = L.map(l => l.id); this.sel = d.state.sel && L.length === 1 && L[0].type === 'raster' ? d.state.sel : null; this.base = d.state.layers; this.T = M3.id(); this.pv = null; this.resample = 'auto'; this.linked = true; this.mode = 'free'; this.style = 'custom'; this.bend = .5;
    if (this.sel) { const f = cutOut(L[0], this.sel, false); this.rest = f.rest; this.piece = f.piece; this.box = f.piece.r.bounds(); this.box = { ...this.box, x: this.box.x + L[0].x, y: this.box.y + L[0].y }; } else this.box = boundsOf(app, L);
    if (!this.box) throw Object.assign(new Error('변형할 내용이 없습니다.'), { soft: true }); this.lines = app.view.snapLines(this.ids); if (warp) this.setMode('warp'); this.dirty = false;
  }
  get pivot() { const b = this.box, p = this.pv || [b.x + b.w / 2, b.y + b.h / 2]; return M3.at(this.T, ...p); }
  cursor(e, v) { if (!e) return 'default'; if (this.mode === 'warp') return this.warpAt(e) >= 0 ? 'pointer' : 'move'; return gripCursor(gripAt(v, this.T, this.box, e.sx, e.sy), v, this.T, this.box); }
  /** 행렬을 위치·크기·각도로 풀어 본다 */
  parts() { const m = this.T, a = Math.atan2(m[3], m[0]), sx = Math.hypot(m[0], m[3]), det = m[0] * m[4] - m[1] * m[3], sy = det / (sx || 1), sk = Math.atan2(m[0] * m[1] + m[3] * m[4], det); return { sx, sy, a: a * 180 / Math.PI, sk: sk * 180 / Math.PI, c: M3.at(m, this.box.x + this.box.w / 2, this.box.y + this.box.h / 2) }; }
  setParts(p) { const b = this.box, r = Math.PI / 180, S = M3.mul([1, Math.tan(p.sk * r), 0, 0, 1, 0, 0, 0, 1], M3.scale(p.sx, p.sy)); this.T = M3.mul(M3.move(...p.c), M3.mul(M3.rot(p.a * r), M3.mul(S, M3.move(-b.x - b.w / 2, -b.y - b.h / 2)))); this.show(); }
  options() {
    const p = this.parts(), b = this.box, q = M3.box(this.T, b), set = o => this.setParts({ ...p, ...o }), pc = v => +(v * 100).toFixed(1);
    if (this.mode === 'warp') return [this.modeSeg(), pick({ v: this.style, label: '휘기 모양', options: [['custom', '직접 끌기'], ...WARPS.slice(1)], on: v => { this.style = v; this.show(); } }), this.style !== 'custom' ? h('div.w190', slider({ label: '정도', v: Math.round(this.bend * 100), min: -100, max: 100, def: 50, unit: '%', on: v => { this.bend = v / 100; this.show(); } })) : h('span.tip', '점을 끌어 모양을 잡습니다'), h('span.grow'), this.buttons()];
    return [this.modeSeg(), field('X', numBox({ v: Math.round(q.x), label: '가로 위치', w: 52, on: v => { this.T = M3.mul(M3.move(v - q.x, 0), this.T); this.show(); } })), field('Y', numBox({ v: Math.round(q.y), label: '세로 위치', w: 52, on: v => { this.T = M3.mul(M3.move(0, v - q.y), this.T); this.show(); } })),
      field('너비', numBox({ v: pc(p.sx), step: .1, unit: '%', w: 62, label: '너비 비율', on: v => set({ sx: v / 100 || .001, ...(this.linked ? { sy: v / 100 * (p.sy / p.sx || 1) || .001 } : {}) }) })), ib(this.linked ? 'link' : 'unlink', '가로세로 비율 유지', () => { this.linked = !this.linked; this.app.emit('opts'); }, { on: this.linked, size: 15 }), field('높이', numBox({ v: pc(p.sy), step: .1, unit: '%', w: 62, label: '높이 비율', on: v => set({ sy: v / 100 || .001, ...(this.linked ? { sx: v / 100 * (p.sx / p.sy || 1) || .001 } : {}) }) })),
      field('각도', numBox({ v: +p.a.toFixed(1), step: .1, unit: '°', w: 56, label: '각도', on: v => set({ a: v }) })), h('span', ib('fliph', '좌우 뒤집기', () => { this.T = M3.mul(this.T, M3.about(M3.scale(-1, 1), b.x + b.w / 2, b.y + b.h / 2)); this.show(); }, { size: 17 }), ib('flipv', '위아래 뒤집기', () => { this.T = M3.mul(this.T, M3.about(M3.scale(1, -1), b.x + b.w / 2, b.y + b.h / 2)); this.show(); }, { size: 17 })),
      pick({ v: this.resample, options: RESAMPLES, label: '보간 방식', on: v => { this.resample = v; this.app.emit('opts'); } }), h('span.grow'), this.buttons()];
  }
  /** 오른쪽을 누르면 나오는 메뉴 */
  menu() {
    const b = this.box, put = T => { this.T = T; this.show(); }, turn = a => () => put(M3.mul(M3.about(M3.rot(a * Math.PI / 180), ...this.pivot), this.T)), flip = (x, y) => () => put(M3.mul(this.T, M3.about(M3.scale(x, y), b.x + b.w / 2, b.y + b.h / 2))), free = this.mode === 'free';
    return [{ label: '자유 변형', check: free, on: () => this.setMode('free') }, { label: '휘기', check: !free, on: () => this.setMode('warp') }, '-', ...(free ? [{ label: '시계 방향 90°', on: turn(90) }, { label: '반시계 방향 90°', on: turn(-90) }, { label: '180°', on: turn(180) }, { label: '좌우 뒤집기', on: flip(-1, 1) }, { label: '위아래 뒤집기', on: flip(1, -1) }, '-'] : [])];
  }
  modeSeg() { return seg({ v: this.mode, label: '변형 방식', options: [['free', '자유'], ['warp', '휘기']], on: v => this.setMode(v) }); }
  buttons() { return h('div.row.done', h('button.btn', { onclick: () => this.app.finish(false) }, '취소'), h('button.btn.pri', { onclick: () => this.app.finish(true) }, '적용')); }
  setMode(m) {
    if (m === 'warp' && (this.ids.length > 1 || !LY.hasPixels(this.app.doc.layer(this.ids[0])))) return this.app.fail(Object.assign(new Error('휘기는 픽셀이 있는 레이어 하나에만 쓸 수 있습니다.'), { soft: true }));
    this.mode = m; if (m === 'warp') this.pts = patchPoints(this.box).map(p => M3.at(this.T, ...p)); this.show();
  }
  /** 휘기 함수: 상자 안의 비율 (u, v) → 문서 좌표 */
  warpFn() { if (this.style === 'custom') return bezierPatch(this.pts); const f = namedWarp(this.style, this.box, this.bend), T = this.T; return (u, v) => M3.at(T, ...f(u, v)); }
  show() {
    const d = this.app.doc, { ops } = this.app; this.dirty = true;
    if (this.mode === 'warp') { const L = this.sel ? this.piece : findLayer(this.base, this.ids[0]), k = clamp(this.app.view.zoom * this.app.view.dpr, .1, 1), s = Math.pow(2, Math.ceil(Math.log2(k))), res = ops.warp({ ...L, mask: null, fx: null }, this.box, this.warpFn(), { n: 32, scale: s }), P = { ...ops.preview({ ...L, ...(L.type === 'raster' ? {} : { type: 'raster', smart: null }), mask: this.sel ? null : L.mask }, res) }; d.setLive({ layers: updateLayer(this.base, this.ids[0], this.sel ? floatGroup(findLayer(this.base, this.ids[0]), this.rest, P) : P), sel: this.sel ? null : d.state.sel }); }
    else { ops.drop(); const s = new Set(this.ids), T = this.T; d.setLive(this.sel ? { layers: updateLayer(this.base, this.ids[0], floatGroup(findLayer(this.base, this.ids[0]), this.rest, { ...this.piece, T })), sel: null } : { layers: mapLayers(this.base, l => s.has(l.id) ? { ...l, T } : l) }); }
    this.app.emit('opts');
  }
  warpAt(e) { if (this.style !== 'custom') return -1; let m = 11, k = -1; this.pts.forEach((p, i) => { const [x, y] = this.app.view.scr(...p), q = Math.hypot(x - e.sx, y - e.sy); if (q < m) { m = q; k = i; } }); return k; }
  down(e, g) {
    const v = this.app.view; if (this.mode === 'warp') { this.wi = this.warpAt(e); this.w0 = this.pts.map(p => [...p]); this.s = e; return; }
    const pv = v.scr(...this.pivot); this.g = g || (this.pv && Math.hypot(pv[0] - e.sx, pv[1] - e.sy) < 8 ? { kind: 'pivot' } : gripAt(v, this.T, this.box, e.sx, e.sy)); this.T0 = this.T; this.s = e; this.moved = false;
    if (e.alt && this.g.kind === 'in') { this.g = { kind: 'pivot' }; this.pv = M3.at(M3.inv(this.T), e.x, e.y); v.draw(); }   // ⌥를 누르고 안쪽을 누르면 그 자리가 회전 중심이 된다
  }
  move(e) {
    const s = this.s, v = this.app.view; if (this.mode === 'warp') { if (this.style !== 'custom') return; const dx = e.x - s.x, dy = e.y - s.y; this.pts = this.w0.map((p, i) => { if (this.wi < 0) return [p[0] + dx, p[1] + dy]; const lock = near16(this.wi, i); return lock ? [p[0] + dx, p[1] + dy] : p; }); return this.show(); }
    const g = this.g, b = this.box; if (!g || (!this.moved && Math.hypot(e.sx - s.sx, e.sy - s.sy) < 2)) return; this.moved = true; let T = this.T0; v.snapped = null;
    if (g.kind === 'pivot') { this.pv = M3.at(M3.inv(T), e.x, e.y); return v.draw(); }
    if (g.kind === 'in') { let dx = e.x - s.x, dy = e.y - s.y; if (e.shift) Math.abs(dx) > Math.abs(dy) ? dy = 0 : dx = 0; const q = M3.box(T, b), k = v.snapRect({ ...q, x: q.x + dx, y: q.y + dy }, this.lines, e.cmd); T = M3.mul(M3.move(Math.round(dx + k.x), Math.round(dy + k.y)), T); }
    else if (g.kind === 'out') { const [px, py] = M3.at(T, ...(this.pv || [b.x + b.w / 2, b.y + b.h / 2])); let a = Math.atan2(e.y - py, e.x - px) - Math.atan2(s.y - py, s.x - px); const now = Math.atan2(T[3], T[0]), to = now + a, st = Math.PI / (e.shift ? 12 : 180), near = Math.round(to / (Math.PI / 2)) * Math.PI / 2; a = (e.shift ? Math.round(to / st) * st : Math.abs(to - near) < .02 ? near : to) - now; T = M3.mul(M3.about(M3.rot(a), px, py), T); }
    else if (e.cmd && g.kind === 'corner') { const q = corners(b).map(p => M3.at(T, ...p)), i = g.i / 2, dx = e.x - s.x, dy = e.y - s.y; q[i] = [q[i][0] + dx, q[i][1] + dy]; if (e.alt || e.shift) { const j = [1, 0, 3, 2][i], k = [3, 2, 1, 0][i]; if (Math.abs(dx) > Math.abs(dy)) q[j] = [q[j][0] - dx, q[j][1]], q[i][1] -= dy; else q[k] = [q[k][0], q[k][1] - dy], q[i][0] -= dx; } if (convex(q)) T = M3.quad(b, q); else return; }
    else {                                 // 크기: 손잡이가 닿는 자리를 상자 안 좌표로 바꿔 배율을 구한다
      const inv = M3.inv(T), at = v.snapPoint(e.x, e.y, this.lines, e.cmd || Math.abs(T[1]) > 1e-6), p = M3.at(inv, ...(e.cmd ? [e.x, e.y] : at)), from = [b.x + b.w * g.u, b.y + b.h * g.v], c = [b.x + b.w / 2, b.y + b.h / 2], ax = e.alt ? c[0] : b.x + b.w * (1 - g.u), ay = e.alt ? c[1] : b.y + b.h * (1 - g.v);
      if (e.cmd && g.kind === 'edge') { const dx = p[0] - from[0], dy = p[1] - from[1], K = g.u === .5 ? [1, dx / (from[1] - ay || 1), 0, 0, 1, 0, 0, 0, 1] : [1, 0, 0, dy / (from[0] - ax || 1), 1, 0, 0, 0, 1]; T = M3.mul(T, M3.about(K, ax, ay)); }
      else { let sx = g.u === .5 ? 1 : (p[0] - ax) / (from[0] - ax), sy = g.v === .5 ? 1 : (p[1] - ay) / (from[1] - ay); if (g.kind === 'corner' && !e.shift) { const k = ((p[0] - ax) * (from[0] - ax) + (p[1] - ay) * (from[1] - ay)) / ((from[0] - ax) ** 2 + (from[1] - ay) ** 2); sx = sy = k; } const lim = (k, n) => Math.abs(k * n) < 1 ? (k < 0 ? -1 : 1) / n : k; T = M3.mul(T, M3.about(M3.scale(lim(sx, b.w), lim(sy, b.h)), ax, ay)); }
    }
    this.T = T; this.show();
  }
  up() { this.app.view.snapped = null; this.g = null; }
  dbl(e) { if (this.mode === 'free' && gripAt(this.app.view, this.T, this.box, e.sx, e.sy).kind === 'in') this.app.finish(true); }
  press(e) { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!k) return false; const n = e.shiftKey ? 10 : 1; if (this.mode === 'warp') this.pts = this.pts?.map(p => [p[0] + k[0] * n, p[1] + k[1] * n]); this.T = M3.mul(M3.move(k[0] * n, k[1] * n), this.T); this.show(); return true; }
  overlay(g, v) {
    const c = v.c.me; if (this.mode === 'warp') { const f = this.warpFn(), n = 24, L = []; for (const t of [0, 1 / 3, 2 / 3, 1]) { L.push(Array.from({ length: n + 1 }, (_, i) => v.scr(...f(i / n, t)))); L.push(Array.from({ length: n + 1 }, (_, i) => v.scr(...f(t, i / n)))); } for (const l of L) v.line(g, l, { color: '#fff', under: 'rgba(20,22,26,.4)' }); if (this.style === 'custom') this.pts.forEach((p, i) => v.knob(g, ...v.scr(...p), { round: true, r: [0, 3, 12, 15].includes(i) ? 5 : 3.5, color: c })); return; }
    v.drawSnap(g); v.line(g, corners(this.box).map(p => v.scr(...M3.at(this.T, ...p))), { close: true, color: c, under: 'rgba(255,255,255,.6)', w: 1.25 }); for (const p of grips(this.T, this.box)) v.knob(g, ...v.scr(...p.at), { color: c }); const p = v.scr(...this.pivot); g.beginPath(); g.arc(...p, 4, 0, 7); g.moveTo(p[0] - 8, p[1]); g.lineTo(p[0] + 8, p[1]); g.moveTo(p[0], p[1] - 8); g.lineTo(p[0], p[1] + 8); v.two(g, { color: c, under: 'rgba(255,255,255,.7)' });
    if (this.g && this.moved) { const q = this.parts(), m = v.mouse || [0, 0]; tag(g, v, m[0] + 16, m[1] + 16, this.g.kind === 'out' ? `${q.a.toFixed(1)}°` : this.g.kind === 'in' ? `${Math.round(M3.box(this.T, this.box).x)}, ${Math.round(M3.box(this.T, this.box).y)}` : `${Math.round(Math.abs(q.sx) * this.box.w)} × ${Math.round(Math.abs(q.sy) * this.box.h)}`); }
  }
  commit() {
    if (!this.dirty) return; const { app } = this, c = app.ctx(), L = c.find(this.ids[0]); app.doc.live = null; app.ops.drop();
    if (this.mode === 'warp') { if (this.style !== 'custom' && L.type === 'text' && M3.isMove(this.T)) return app.run('edit.warp', { style: this.style, bend: this.bend }); if (this.sel) { const res = app.ops.warp(this.piece, this.box, this.warpFn(), { n: 60 }), r = app.ops.bake({ r: new Raster(4), x: 0, y: 0 }, res), all = LY.bakeList([this.rest, { ...this.piece, r, x: 0, y: 0 }], app.ops, c.size); c.commit('휘기', { layers: updateLayer(c.s.layers, L.id, { r: all, x: 0, y: 0 }), sel: null }); } else { const base = L.type === 'raster' ? L : { ...LY.toRaster(L, app.ops, c.size) }; if (L.type !== 'raster') { const res = app.ops.warp({ ...L, mask: null, fx: null }, this.box, this.warpFn(), { n: 60 }), r = app.ops.bake({ r: new Raster(4), x: 0, y: 0 }, res); c.patch('휘기', L, { ...base, r, x: 0, y: 0 }); } else warpLayer(c, L, this.warpFn(), this.box); } return; }
    app.run('edit.matrix', { m: this.T, layers: this.ids, sel: !!this.sel, ...(this.resample === 'auto' ? {} : { resample: this.resample }) });
  }
  cancel() { this.app.ops.drop(); }
  exit() { this.app.view.snapped = null; this.app.ops.g.drop('sel:cut'); }
}
/** 휘기에서 모서리 점을 끌면 옆의 손잡이도 함께 움직인다 */
const near16 = (i, j) => i === j || ({ 0: [1, 4, 5], 3: [2, 7, 6], 12: [8, 13, 9], 15: [11, 14, 10] }[i] || []).includes(j);
function convex(q) { let s = 0; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4], k = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(k) < 1) return false; if (s && Math.sign(k) !== s) return false; s = Math.sign(k); } return true; }
export { corners, parentOf, growRect, icon };
