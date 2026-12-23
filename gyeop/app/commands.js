// 편집 명령 모음. 메뉴, 단축키, 패널, 매크로, Claude·GPT가 모두 이 목록을 통해 문서를 바꾼다.
// 설명 문자열 형식: "이름:종류=기본값 설명; ..."  이 문자열이 AI에게 주는 사용 설명서이기도 하다.

import { Raster, interRect, unionRect, growRect, outRect } from './engine/tiles.js';
import { M3 } from './engine/gl.js';
import { makeLayer, makeMask, findLayer, parentOf, mapLayers, updateLayer, removeLayers, insertAbove, insertInto, topMost, walk, flatLayers, uid, TYPE_NAMES } from './engine/doc.js';
import { MODE_NAME, MODE_IDS } from './engine/blend.js';
import { ADJUSTMENTS, adjustDefaults, hexToRgb } from './engine/adjust.js';
import { FILTERS, filterDefaults } from './engine/filters.js';
import { namedWarp, WARPS, Field } from './engine/ops.js';
import { Stroke, Smudge, blurAux } from './engine/paint.js';
import * as S from './engine/select.js';
import * as V from './engine/vector.js';
import { healer } from './engine/worker.js';
import { objectAt, mainSubject } from './engine/subject.js';
import * as LY from './layers.js';

export const COMMANDS = {};
export const GROUPS = [['file', '파일'], ['edit', '편집'], ['image', '이미지'], ['layer', '레이어'], ['select', '선택'], ['filter', '필터'], ['paint', '그리기'], ['path', '패스'], ['view', '보기']];
const TYPES = { num: 1, int: 1, bool: 1, str: 1, color: 1, layer: 1, layers: 1, points: 1, rect: 1, json: 1 };
export function parseSpec(s) {
  return (s || '').split(';').map(x => x.trim()).filter(Boolean).map(x => { const m = /^([\w]+)(!?):([^\s=]+)(?:=(\S+))?\s*(.*)$/.exec(x), t = m[3]; return { key: m[1], need: !!m[2], type: TYPES[t] ? t : 'enum', options: TYPES[t] ? null : t.split('|'), def: m[4], desc: m[5] }; });
}
/** def(번호, 이름, 받는 값 설명, 실행, 옵션). 옵션: ai=false면 AI에게 보이지 않는다 */
export function def(id, name, spec, run, o = {}) { COMMANDS[id] = { id, name, spec, params: parseSpec(spec), run, group: id.split('.')[0], ai: true, doc: true, ...o }; }

const err = (m, fix) => Object.assign(new Error(m), { fix, soft: true });
const has = v => v !== undefined && v !== null && v !== '';
const OP = 'new|add|sub|inter';

/* ---------- 명령이 문서를 다루는 창구 ----------
   사람과 AI는 같은 문서를 고치지만 '고른 레이어'와 '선택 영역'은 각자 따로 가진다 */
export class Ctx {
  constructor(app, doc, by = 'me', o = {}) { this.app = app; this.doc = doc; this.by = by; this.o = o; }
  get s() { return this.doc.state; }
  get ops() { return this.app.ops; }
  get size() { return { w: this.s.w, h: this.s.h }; }
  get own() { return this.by === 'me' ? null : this.doc.actor(this.by); }
  get sel() { return this.own ? this.own.sel : this.s.sel; }
  get ids() { const a = this.own ? this.own.active : this.s.active; return a.filter(id => findLayer(this.s.layers, id)); }
  find(ref) {
    if (ref && typeof ref === 'object' && ref.id) ref = ref.id; const L = findLayer(this.s.layers, ref) || flatLayers(this.s.layers).find(l => l.name === ref);
    if (!L) throw err(`레이어 '${ref}'를 찾을 수 없습니다.`); return L;
  }
  list(p = {}) { const r = p.layers || (has(p.layer) ? [p.layer] : this.ids); const L = topMost(this.s.layers, [].concat(r).map(x => this.find(x).id)); if (!L.length) throw err('먼저 레이어를 고르세요.'); return L; }
  one(p = {}) { if (has(p.layer)) return this.find(p.layer); const id = this.ids.at(-1); if (!id) throw err('먼저 레이어를 고르세요.'); return this.find(id); }
  free(L, kind = 'all') { if (L.lock.all || (kind !== 'all' && L.lock[kind])) throw err(`'${L.name}' 레이어가 잠겨 있습니다.`, { label: '잠금 풀기', id: 'layer.lock', p: { layer: L.id, on: false } }); return L; }
  onMask(L, p = {}) { return !!L.mask && (has(p.target) ? p.target === 'mask' : this.by === 'me' && this.s.target === 'mask'); }
  /** 픽셀을 고칠 레이어. 글자나 모양이면 어떻게 하면 되는지 알려 준다 */
  px(p = {}) { const L = this.free(this.one(p), 'px'); if (this.onMask(L, p)) return L; if (L.type !== 'raster') throw err(`'${L.name}' 레이어는 ${TYPE_NAMES[L.type]} 레이어라 바로 칠하거나 지울 수 없습니다.`, L.type === 'adjust' || L.type === 'group' ? { label: '새 픽셀 레이어', id: 'layer.new', p: {} } : { label: '픽셀로 바꾸기', id: 'layer.raster', p: { layer: L.id } }); return L; }
  commit(label, patch, o = {}) {
    const q = { ...patch }, own = this.own;
    if (own) { if ('sel' in q) { own.sel = q.sel; delete q.sel; } if (q.active) { own.active = q.active; delete q.active; } delete q.target; if (!Object.keys(q).length) { this.doc.emit('actor'); return; } }
    if (q.layers) { const live = id => findLayer(q.layers, id); let a = (q.active || this.s.active).filter(live); if (!a.length) { const t = near(this.s.layers, q.layers, this.s.active[0]); a = t ? [t] : []; } q.active = a; if ((q.target || this.s.target) === 'mask' && !live(a[0])?.mask) q.target = 'px'; }
    this.doc.push(label, q, { by: this.by, merge: this.o.merge || o.merge || null });
  }
  patch(label, L, change, o) { this.commit(label, { layers: updateLayer(this.s.layers, L.id, change) }, o); return { layer: L.id }; }
  add(label, L, o = {}) {                 // 고른 레이어 바로 위에 넣는다
    const list = [].concat(L).map(l => ({ ...l, by: this.by })), at = has(o.above) ? this.find(o.above).id : this.ids.at(-1), a = at && findLayer(this.s.layers, at); let layers;
    if (a?.type === 'group' && a.open && !o.above && this.by === 'me' && o.inside !== false) layers = insertInto(this.s.layers, a.id, list); else { let t = at; if (t && !list[0].clip) t = clipTop(this.s.layers, t); layers = insertAbove(this.s.layers, t, list); }
    this.commit(label, { layers, active: list.map(l => l.id), target: 'px', ...(o.patch || {}) }); return { layer: list[0].id };
  }
  setSel(sel, op = 'new', label = '선택') { const n = S.combine(this.sel, sel, op || 'new'); this.commit(label, { sel: n }); return n ? { area: rectOut(n.b) } : { area: null, note: '선택된 곳이 없습니다.' }; }
  /** 일부 값(선택 영역 등)만 바꾼 창구 */
  with(o) { const k = Object.create(this); for (const n in o) Object.defineProperty(k, n, { value: o[n] }); return k; }
  /** 보이는 그대로의 픽셀(또는 한 레이어만) */
  image(L) { const R = { x: 0, y: 0, ...this.size }; return this.ops.c.pixels(L ? [solo(L)] : this.s.layers, R); }
}
export const solo = L => ({ ...L, vis: true, op: 1, fill: 1, clip: false, mode: L.type === 'group' ? 'pass' : 'normal' });
const rectOut = b => b && { x: b.x, y: b.y, w: b.w, h: b.h };
const clipTop = (list, id) => { const at = parentOf(list, id); let i = at.index; while (at.list[i + 1]?.clip) i++; return at.list[i].id; };
function near(old, now, id) { if (!id) return now.at(-1)?.id; const at = parentOf(old, id); if (!at) return now.at(-1)?.id; for (const j of [at.index - 1, at.index + 1, at.index - 2]) { const l = at.list[j]; if (l && findLayer(now, l.id)) return l.id; } return (at.parent && findLayer(now, at.parent.id)?.id) || flatLayers(now).at(-1)?.id; }
const num = (v, d) => { const n = Number(v); return has(v) && Number.isFinite(n) ? n : d; };
const lim = (v, a, b) => Math.max(a, Math.min(b, v));

/** 픽셀 계산 결과를 레이어나 마스크에 굽는다 */
function bakeTo(c, L, p, label, calc) {
  const { ops } = c, doc = c.size;
  if (c.onMask(L, p)) { const res = calc(ops.maskLayer(L.mask, doc), true); if (!res) throw err('바꿀 픽셀이 없습니다.'); const r = ops.bakeMask(L.mask, res); return c.patch(label, L, { mask: { ...L.mask, r } }); }
  const res = calc(L, false); if (!res) throw err('바꿀 픽셀이 없습니다.'); const r = ops.bake(L, res); return c.patch(label, L, { r });
}
/** 조정·필터의 값 확인: 모르는 이름이 오면 알려 준다 */
export function checkParams(defs, given, base, what) {
  const out = { ...base }, keys = new Set(defs.map(d => d.key));
  for (const k in given || {}) { if (!keys.has(k)) throw err(`${what}에 '${k}' 값은 없습니다. 쓸 수 있는 값: ${[...keys].join(', ') || '없음'}`); const d = defs.find(x => x.key === k); let v = given[k]; if (d.type === 'range' || d.type === 'angle') { v = Number(v); if (!Number.isFinite(v)) throw err(`${k}는 숫자여야 합니다.`); v = lim(v, d.min ?? -360, d.max ?? 360); } if (d.type === 'bool') v = v === true || v === 'true' || v === 1; out[k] = v; }
  return out;
}

/* ---------- 편집 ---------- */
def('edit.undo', '실행 취소', '', c => { const { doc } = c; if (c.own && doc.history[doc.hi].by !== c.by) throw err('마지막 작업이 네 것이 아니라서 되돌릴 수 없습니다.'); if (!doc.undo()) throw err('더 되돌릴 작업이 없습니다.'); });
def('edit.redo', '다시 실행', '', c => { if (!c.doc.redo()) throw err('다시 실행할 작업이 없습니다.'); }, { ai: false });
def('edit.fill', '칠하기', 'color!:color 색; op:num=1 불투명도 0~1; mode:str=normal 혼합 모드; layer:layer; target:px|mask', (c, p) => {
  const L = c.px(p), col = c.app.color(p.color); return bakeTo(c, L, p, '칠하기', (T, mask) => fillWith(c, T, { uSrcKind: 1, uColor: [...hexToRgb(col).map(v => v / 255), 1] }, p, !mask && L.lock.alpha));
});
function fillWith(c, T, src, p, keepAlpha) { const { ops } = c; return ops.process(T, { doc: c.size, sel: c.sel, fills: true, keepAlpha }, (x, t) => { const o = ops.g.acquire(t.w, t.h, t.fmt); ops.g.copy(t, o); ops.c.paint(o, x.V, src, { mode: MODE_IDS.includes(p.mode) ? p.mode : 'normal', op: lim(num(p.op, 1), 0, 1) }); return o; }); }
def('edit.gradient', '그레이디언트 칠하기', 'from!:points 시작점 [x,y]; to!:points 끝점 [x,y]; stops:json 색 [[0,"#hex",알파],...]; style:linear|radial|angle|reflected|diamond=linear; reverse:bool; op:num=1; mode:str=normal; live:bool=true 나중에 고칠 수 있는 칠 레이어로; layer:layer; target:px|mask', (c, p) => {
  const stops = p.stops || [[0, c.app.fg], [1, c.app.bg]], d = { kind: 'gradient', stops, style: p.style || 'linear', reverse: !!p.reverse, p0: p.from.map(Number), p1: p.to.map(Number) };
  const a = c.ids.length || has(p.layer) ? c.one(p) : null, onMask = a && c.onMask(a, p);
  if (p.live !== false && !onMask) return c.add('그레이디언트', makeLayer('fill', { name: '그레이디언트', fillDef: d, op: lim(num(p.op, 1), 0, 1), mode: MODE_IDS.includes(p.mode) ? p.mode : 'normal', mask: c.sel ? LY.maskFromSel(c.sel) : null }));
  const L = c.px(p); return bakeTo(c, L, p, '그레이디언트', (T, m) => { let src; return c.ops.process(T, { doc: c.size, sel: c.sel, fills: true, keepAlpha: !m && L.lock.alpha }, (x, t) => { src = c.ops.c.source({ type: 'fill', fillDef: d }, x.V); const o = c.ops.g.acquire(t.w, t.h, t.fmt); c.ops.g.copy(t, o); c.ops.c.paint(o, x.V, src, { mode: p.mode || 'normal', op: lim(num(p.op, 1), 0, 1) }); return o; }); });
});
def('edit.clear', '지우기', 'layer:layer; target:px|mask', (c, p) => {
  if (!c.sel) return COMMANDS['layer.delete'].run(c, p); const L = c.px(p);
  if (c.onMask(L, p)) return bakeTo(c, L, p, '지우기', T => fillWith(c, T, { uSrcKind: 1, uColor: [0, 0, 0, 1] }, {}));
  return c.patch('지우기', L, { r: LY.maskPixels(L.r, L.x, L.y, c.sel, false) });
});
def('edit.stroke', '선택 영역에 획', 'size:num=3 두께(px); color!:color; pos:in|mid|out=mid; op:num=1; layer:layer', (c, p) => {
  if (!c.sel) throw err('먼저 선택 영역을 만드세요.'); const L = c.px(p), n = Math.max(1, num(p.size, 3)), { w, h } = c.size, s = c.sel, pos = p.pos || 'mid';
  const a = S.resizeSel(s, pos === 'in' ? 0 : pos === 'out' ? n : n / 2, w, h) || s, b = S.resizeSel(s, pos === 'out' ? 0 : pos === 'in' ? -n : -n / 2, w, h), ring = b ? S.combine(a, b, 'sub') : a, k = c.with({ sel: ring });
  return bakeTo(k, L, p, '획', T => fillWith(k, T, { uSrcKind: 1, uColor: [...hexToRgb(c.app.color(p.color)).map(v => v / 255), 1] }, p));
});
def('edit.copy', '복사', 'merged:bool 보이는 그대로', (c, p) => {
  const s = c.sel, D = { x: 0, y: 0, ...c.size };
  if (p.merged) { const R = s ? s.b : D, r = c.ops.flatten(c.s.layers, R); c.app.clip = { r: s ? LY.maskPixels(r, 0, 0, s, true) : r, name: '붙인 그림' }; }
  else if (s) { const L = c.one(), base = L.type === 'raster' ? L : LY.toRaster(L, c.ops, c.size); if (!base.r) throw err('복사할 픽셀이 없습니다.'); const r = LY.maskPixels(base.r, base.x, base.y, s, true); if (!r.bounds()) throw err('선택한 곳이 비어 있습니다.'); c.app.clip = { r: base.x || base.y ? r.shifted(base.x, base.y) : r, name: L.name }; }
  else c.app.clip = { layers: c.list(), name: '레이어' };
  c.app.clip.size = c.size; return c.app.shareClip?.(c.app.clip);
}, { ai: false });
def('edit.cut', '잘라내기', '', c => { COMMANDS['edit.copy'].run(c, {}); return COMMANDS['edit.clear'].run(c, {}); }, { ai: false });
def('edit.paste', '붙여넣기', 'place:bool 원래 자리에', async (c, p) => {
  const k = await c.app.readClip(); if (!k) throw err('클립보드에 붙여 넣을 그림이 없습니다.');
  if (k.files) { for (const { f } of k.files) await c.app.place(new Uint8Array(await f.arrayBuffer()), f.name); return; }
  if (k.layers) return c.add('붙여넣기', k.layers.map(l => LY.cloneLayer(l, 'me')));
  const b = k.r.bounds(), v = c.app.view?.center?.() || [c.s.w / 2, c.s.h / 2], same = p.place || (k.size && k.size.w === c.s.w && k.size.h === c.s.h);
  return c.add('붙여넣기', makeLayer('raster', { name: k.name || '붙인 그림', r: k.r, x: same ? 0 : Math.round(v[0] - b.x - b.w / 2), y: same ? 0 : Math.round(v[1] - b.y - b.h / 2) }), { patch: c.sel ? { sel: null } : {} });
}, { ai: false });
def('edit.contentFill', '내용 인식 채우기', 'layer:layer; sample:bool=false 모든 레이어를 보고 새 레이어에; seed:int', async (c, p) => {
  if (!c.sel) throw err('지울 곳을 먼저 선택하세요.'); return fillHole(c, c.sel, p);
}, { hint: '선택한 물체를 지우고 주변 무늬로 메운다' });
export async function fillHole(c, sel, p = {}, label = '내용 인식 채우기') {
  const D = { x: 0, y: 0, ...c.size }, fresh = p.sample === true, L = fresh ? null : c.px({ ...p, target: 'px' }), hole = sel.b, side = Math.max(hole.w, hole.h), R = interRect(outRect(growRect(hole, Math.max(90, Math.min(900, side * (p.near || 1.1))))), D);
  const d0 = sel.r.read(hole.x, hole.y, hole.w, hole.h); let n = 0; for (const v of d0) if (v > 8) n++; const k = Math.min(1, Math.sqrt(230000 / Math.max(1, n)), Math.sqrt(2.6e6 / (R.w * R.h)));
  const w = Math.max(8, Math.round(R.w * k)), h = Math.max(8, Math.round(R.h * k)), src = c.ops.c.pixels(fresh ? c.s.layers : [{ ...solo(L), mask: null, fx: null }], R, k), m = grayAt(sel.r, R, w, h);
  c.app.busy?.(label, 0); let out; try { out = await healer.run('fill', { img: src.data, mask: m, w: src.w, h: src.h, seed: num(p.seed, 7), adapt: true }, { progress: t => c.app.busy?.(label, t) }); } finally { c.app.busy?.(null); }
  if (!out) throw err('주변에 참고할 픽셀이 부족합니다.');
  const big = k < 1 ? scaleUp(out, src.w, src.h, R.w, R.h) : out, s = sel.r.read(R.x, R.y, R.w, R.h);
  if (fresh || (L && L.type !== 'raster')) { for (let i = 0; i < s.length; i++) big[i * 4 + 3] = big[i * 4 + 3] * s[i] / 255; return c.add(label, makeLayer('raster', { name: '채운 부분', r: Raster.fromData(big, R.w, R.h, 4, R.x, R.y) })); }
  const now = findLayer(c.s.layers, L.id); if (!now) throw err('채우는 동안 레이어가 없어졌습니다.'); const old = now.r.read(R.x - now.x, R.y - now.y, R.w, R.h); blendIn(old, big, s); return c.patch(label, now, { r: now.r.withRegion(R.x - now.x, R.y - now.y, R.w, R.h, old) });
}
function blendIn(a, b, s) { for (let i = 0, j = 0; i < s.length; i++, j += 4) { const t = s[i] / 255; if (!t) continue; const x = a[j + 3] * (1 - t), y = b[j + 3] * t, z = x + y; if (!z) { a[j + 3] = 0; continue; } for (let k = 0; k < 3; k++) a[j + k] = (a[j + k] * x + b[j + k] * y) / z; a[j + 3] = z; } }
function grayAt(r, R, w, h) { const d = r.read(R.x, R.y, R.w, R.h); if (w === R.w && h === R.h) return d; const o = new Uint8ClampedArray(w * h); for (let y = 0; y < R.h; y++) for (let x = 0; x < R.w; x++) { const v = d[y * R.w + x]; if (v > 8) { const i = Math.min(h - 1, Math.floor(y * h / R.h)) * w + Math.min(w - 1, Math.floor(x * w / R.w)); if (v > o[i]) o[i] = v; } } return o; }
export function scaleUp(d, w, h, W, H) { const a = new OffscreenCanvas(w, h); a.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(d.buffer, d.byteOffset, w * h * 4), w, h), 0, 0); const b = new OffscreenCanvas(W, H), g = b.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(a, 0, 0, W, H); return g.getImageData(0, 0, W, H).data; }
/** 주변과 어울리게 고치기: 지운 자리(sel)에 원본 위치 dx, dy만큼 떨어진 픽셀을 옮겨 심는다 */
export async function healFrom(c, sel, dx, dy, p = {}, label = '복원') {
  const L = c.px(p), D = { x: 0, y: 0, ...c.size }, R = interRect(outRect(growRect(sel.b, 12)), D), T = { ...solo(L), mask: null, fx: null }, dst = c.ops.c.pixels([T], R).data, src = c.ops.c.pixels([T], { x: R.x + dx, y: R.y + dy, w: R.w, h: R.h }).data, m = sel.r.read(R.x, R.y, R.w, R.h);
  const out = await healer.run('heal', { dst, src, mask: m, w: R.w, h: R.h, keep: 1 }); if (!out) throw err('원본 위치에 픽셀이 없습니다.');
  const now = c.find(L.id), old = now.r.read(R.x - now.x, R.y - now.y, R.w, R.h); blendIn(old, out, m); return c.patch(label, now, { r: now.r.withRegion(R.x - now.x, R.y - now.y, R.w, R.h, old) });
}
/** 자유 변형: 레이어(선택 영역이 있으면 그 부분만)를 행렬로 옮긴다 */
export function applyTransform(c, ids, T, { sel = null, label = '변형', resample, dup = false } = {}) {
  const { ops } = c, doc = c.size, o = { resample }; let layers = c.s.layers, active = null; const patch = {};
  for (const id of ids) {
    const L = c.free(c.find(id), 'pos');
    if (sel && L.type === 'raster') {
      const cut = LY.maskPixels(L.r, L.x, L.y, sel, true); if (!cut.bounds()) throw err('선택한 곳에 옮길 픽셀이 없습니다.'); const rest = dup ? L.r : LY.maskPixels(L.r, L.x, L.y, sel, false), q = ops.transform(id + ':cut', cut, L.x, L.y, T, { resample, clip: growRect({ x: 0, y: 0, ...doc }, Math.max(doc.w, doc.h)) }); ops.g.drop(id + ':cut');
      const base = { ...L, id: uid(), r: rest, mask: null }, piece = { ...L, id: uid(), r: q.r, x: q.x, y: q.y, mask: null }, r = LY.bakeList([{ ...solo(base), fx: null }, { ...solo(piece), fx: null }], ops, doc); ops.g.drop(base.id); ops.g.drop(piece.id);
      layers = updateLayer(layers, id, { r, x: 0, y: 0 });
    } else if (dup) { const n = LY.cloneLayer(L, c.by); layers = insertAbove(layers, id, LY.transformLayer(n, T, ops, doc, o)); (active ||= []).push(n.id); }
    else layers = updateLayer(layers, id, l => LY.transformLayer(l, T, ops, doc, o));
  }
  if (sel) { const q = ops.transform('selT', sel.r, 0, 0, T, { clip: { x: 0, y: 0, ...doc } }); ops.g.drop('selT'); patch.sel = S.makeSel(q.x || q.y ? q.r.shifted(q.x, q.y) : q.r); }
  c.commit(label, { layers, ...(active ? { active } : {}), ...patch }); return { layer: (active || ids)[0] };
}
def('edit.transform', '변형', 'x:num 왼쪽 위 새 가로 위치; y:num 왼쪽 위 새 세로 위치; dx:num 가로 이동; dy:num 세로 이동; scale:num 배율(1=그대로); sx:num 가로 배율; sy:num 세로 배율; w:num 새 너비(px); h:num 새 높이(px); rotate:num 시계 방향 각도; skew:num 가로 기울기(도); quad:json 네 모서리 [[x,y]x4] 왼쪽위부터 시계 방향; layer:layer; layers:layers', (c, p) => {
  const L = c.list(p), sel = c.sel && L.length === 1 && L[0].type === 'raster' ? c.sel : null; let b = sel ? sel.b : null; if (!b) for (const l of L) { const q = c.ops.c.bounds(l); if (q) b = unionRect(b, q); } if (!b) throw err('변형할 내용이 없습니다.');
  if (p.quad) return applyTransform(c, L.map(l => l.id), M3.quad(b, p.quad), { sel });
  let sx = num(p.sx, num(p.scale, 1)), sy = num(p.sy, num(p.scale, 1)); if (has(p.w)) { sx = num(p.w) / b.w; if (!has(p.h) && !has(p.sy)) sy = sx; } if (has(p.h)) { sy = num(p.h) / b.h; if (!has(p.w) && !has(p.sx)) sx = sy; }
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2; let T = M3.about(M3.scale(sx, sy), cx, cy); if (p.skew) T = M3.mul(M3.about([1, -Math.tan(num(p.skew) * Math.PI / 180), 0, 0, 1, 0, 0, 0, 1], cx, cy), T); if (p.rotate) T = M3.mul(M3.about(M3.rot(num(p.rotate) * Math.PI / 180), cx, cy), T);
  const q = M3.box(T, b); T = M3.mul(M3.move((has(p.x) ? num(p.x) - q.x : 0) + num(p.dx, 0), (has(p.y) ? num(p.y) - q.y : 0) + num(p.dy, 0)), T); return applyTransform(c, L.map(l => l.id), T, { sel });
});
def('edit.flip', '뒤집기', 'dir!:h|v h는 좌우, v는 위아래; layer:layer; layers:layers', (c, p) => { const L = c.list(p), sel = c.sel && L[0].type === 'raster' ? c.sel : null, b = sel ? sel.b : L.reduce((a, l) => unionRect(a, c.ops.c.bounds(l)), null); if (!b) throw err('뒤집을 내용이 없습니다.'); return applyTransform(c, L.map(l => l.id), M3.about(p.dir === 'v' ? M3.scale(1, -1) : M3.scale(-1, 1), b.x + b.w / 2, b.y + b.h / 2), { sel, label: p.dir === 'v' ? '위아래 뒤집기' : '좌우 뒤집기', resample: 'nearest' }); });
def('edit.turn', '레이어 90도 회전', 'deg!:90|-90|180 시계 방향; layer:layer; layers:layers', (c, p) => { const L = c.list(p), sel = c.sel && L[0].type === 'raster' ? c.sel : null, b = sel ? sel.b : L.reduce((a, l) => unionRect(a, c.ops.c.bounds(l)), null); if (!b) throw err('돌릴 내용이 없습니다.'); const d = +p.deg, odd = d !== 180 && (b.w + b.h) % 2 ? .5 : 0; return applyTransform(c, L.map(l => l.id), M3.mul(M3.move(odd, odd), M3.about(quarter(d), b.x + b.w / 2, b.y + b.h / 2)), { sel, label: '회전', resample: 'nearest' }); });
const quarter = d => { const [a, b] = { 90: [0, 1], '-90': [0, -1], 270: [0, -1], 180: [-1, 0], '-180': [-1, 0] }[d]; return [a, -b, 0, b, a, 0, 0, 0, 1]; };
def('edit.warp', '휘기', `style!:${WARPS.slice(1).map(w => w[0]).join('|')} 모양; bend:num=0.5 휘는 정도 -1~1; layer:layer`, (c, p) => { const L = c.free(c.one(p)); if (L.type === 'text') return c.patch('글자 휘기', L, l => LY.rebuild({ ...l, text: { ...l.text, warp: { style: p.style, bend: lim(num(p.bend, .5), -1, 1) } } }, c.ops, c.size)); const b = c.ops.c.bounds(c.px(p)); if (!b) throw err('휠 내용이 없습니다.'); return warpLayer(c, L, namedWarp(p.style, b, lim(num(p.bend, .5), -1, 1)), b); });
export function warpLayer(c, L, at, box, label = '휘기') { const res = c.ops.warp({ ...L, mask: null, fx: null }, box, at, { n: 60 }), r = c.ops.bake({ r: new Raster(4), x: 0, y: 0 }, res); return c.patch(label, L, { r, x: 0, y: 0 }); }

/* ---------- 이미지 ---------- */
def('image.adjust', '레이어에 바로 조정', `type!:${Object.keys(ADJUSTMENTS).join('|')}; params:json 조정 값; op:num=1; layer:layer; target:px|mask`, (c, p) => { const a = ADJUSTMENTS[p.type]; if (!a) throw err(`'${p.type}' 조정은 없습니다. 쓸 수 있는 조정: ${Object.keys(ADJUSTMENTS).join(', ')}`); const L = c.px(p), v = checkParams(a.params, p.params, adjustDefaults(p.type), a.name); return bakeTo(c, L, p, a.name, T => c.ops.adjust(T, p.type, v, { doc: c.size, sel: c.sel, op: num(p.op, 1) })); });
def('image.auto', '자동 보정', 'kind:tone|contrast|color=tone tone은 채널마다 밝기 범위를 맞추고, contrast는 색을 유지한 채 대비만, color는 색 치우침까지 고친다', (c, p) => { const L = autoLevels(histogram(c.image()), p.kind || 'tone'); return c.add({ tone: '자동 톤', contrast: '자동 대비', color: '자동 색상' }[p.kind || 'tone'], makeLayer('adjust', { name: { tone: '자동 톤', contrast: '자동 대비', color: '자동 색상' }[p.kind || 'tone'], adj: { type: 'levels', params: { ...adjustDefaults('levels'), ...L } } })); });
export function histogram({ data: d }) { const o = { r: new Float64Array(256), g: new Float64Array(256), b: new Float64Array(256), rgb: new Float64Array(256), n: 0 }; const st = Math.max(1, Math.floor(d.length / 4 / 1.5e6)) * 4; for (let i = 0; i < d.length; i += st) { if (d[i + 3] < 8) continue; o.r[d[i]]++; o.g[d[i + 1]]++; o.b[d[i + 2]]++; o.rgb[Math.round(.3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2])]++; o.n++; } return o; }
function autoLevels(H, kind) {
  const cut = h => { const t = H.n * .001; let a = 0, b = 255, s = 0; while (a < 254 && (s += h[a]) < t) a++; s = 0; while (b > a + 1 && (s += h[b]) < t) b--; return [a, b]; }, mean = (h, a, b) => { let s = 0, n = 0; for (let i = 0; i < 256; i++) { s += lim((i - a) / (b - a), 0, 1) * h[i]; n += h[i]; } return n ? s / n : .5; };
  if (kind === 'contrast') { const a = Math.min(...['r', 'g', 'b'].map(k => cut(H[k])[0])), b = Math.max(...['r', 'g', 'b'].map(k => cut(H[k])[1])); return { rgb: [a, 1, b, 0, 255] }; }
  const o = {}, m = {}; for (const k of ['r', 'g', 'b']) { const [a, b] = cut(H[k]); o[k] = [a, 1, b, 0, 255]; m[k] = mean(H[k], a, b); }
  if (kind === 'color') { const t = (m.r + m.g + m.b) / 3; for (const k of ['r', 'g', 'b']) if (m[k] > .02 && m[k] < .98) o[k][1] = +lim(Math.log(m[k]) / Math.log(m[k] + (t - m[k]) * .7), .5, 2).toFixed(2); } return o;
}
def('image.size', '이미지 크기', 'w:int 새 너비; h:int 새 높이; scale:num 배율; dpi:num 해상도; resample:auto|nearest|bilinear|bicubic|lanczos=auto', (c, p) => {
  const { s } = c, k = num(p.scale); let w = num(p.w), h = num(p.h); if (k) { w = s.w * k; h = s.h * k; } if (!w && !h) { w = s.w; h = s.h; } if (!w) w = s.w * h / s.h; if (!h) h = s.h * w / s.w; w = lim(Math.round(w), 1, 16000); h = lim(Math.round(h), 1, 16000); const dpi = num(p.dpi, s.dpi);
  if (w === s.w && h === s.h) { c.commit('해상도', { dpi }); return { w, h }; } const sx = w / s.w, sy = h / s.h;
  c.commit('이미지 크기', { w, h, dpi, sel: null, guides: { h: s.guides.h.map(v => v * sy), v: s.guides.v.map(v => v * sx) }, paths: s.paths.map(q => ({ ...q, paths: V.mapPath(q.paths, (x, y) => [x * sx, y * sy]) })), layers: s.layers.map(L => LY.scaleLayer(L, sx, sy, c.ops, { w, h }, p.resample || 'auto')) }); c.app.view?.fitSoon?.(); return { w, h };
});
def('image.canvas', '캔버스 크기', 'w!:int; h!:int; anchor:str=mm 기준 자리: lt mt rt lm mm rm lb mb rb; color:color 늘어난 곳의 색(없으면 투명)', (c, p) => {
  const { s } = c, w = lim(Math.round(num(p.w, s.w)), 1, 16000), h = lim(Math.round(num(p.h, s.h)), 1, 16000), a = String(p.anchor || 'mm'), dx = Math.round((w - s.w) * ({ l: 0, m: .5, r: 1 }[a[0]] ?? .5)), dy = Math.round((h - s.h) * ({ t: 0, m: .5, b: 1 }[a[1]] ?? .5)); let layers = shiftAll(c, dx, dy);
  if (has(p.color)) { const rgb = hexToRgb(c.app.color(p.color)), g = layers[0], old = { x: dx, y: dy, w: s.w, h: s.h }, d = new Uint8ClampedArray(w * h * 4); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (x < old.x || y < old.y || x >= old.x + old.w || y >= old.y + old.h) { d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255; } const r = Raster.fromData(d, w, h); if (g?.type === 'raster' && !g.mask) layers = updateLayer(layers, g.id, l => ({ ...l, r: LY.bakeList([{ ...solo(l), fx: null }, makeLayer('raster', { r })], c.ops, { w, h }), x: 0, y: 0 })); else layers = [makeLayer('raster', { name: '늘어난 부분', r, by: c.by }), ...layers]; }
  c.commit('캔버스 크기', { w, h, sel: null, layers, ...shiftMarks(s, dx, dy) }); c.app.view?.fitSoon?.(); return { w, h };
});
const shiftAll = (c, dx, dy) => c.s.layers.map(L => LY.moveLayer(L, dx, dy)), shiftMarks = (s, dx, dy) => ({ guides: { h: s.guides.h.map(v => v + dy), v: s.guides.v.map(v => v + dx) }, paths: s.paths.map(q => ({ ...q, paths: V.mapPath(q.paths, (x, y) => [x + dx, y + dy]) })) });
def('image.crop', '자르기', 'x!:num; y!:num; w!:num; h!:num; angle:num=0 시계 방향 기울기(도); trim:bool=true 잘린 픽셀 버리기', (c, p) => {
  const { s } = c, w = lim(Math.round(num(p.w)), 1, 16000), h = lim(Math.round(num(p.h)), 1, 16000), a = num(p.angle, 0) * Math.PI / 180; if (!(w > 0 && h > 0)) throw err('자를 크기가 올바르지 않습니다.'); let layers, m = {};
  if (Math.abs(a) < 1e-6) { const dx = -Math.round(num(p.x)), dy = -Math.round(num(p.y)); layers = shiftAll(c, dx, dy); m = shiftMarks(s, dx, dy); }
  else { const cx = num(p.x) + num(p.w) / 2, cy = num(p.y) + num(p.h) / 2, T = M3.mul(M3.move(w / 2, h / 2), M3.mul(M3.rot(-a), M3.move(-cx, -cy))); layers = s.layers.map(L => LY.transformLayer(L, T, c.ops, { w, h }, { all: true })); m = { paths: s.paths.map(q => ({ ...q, paths: V.mapPath(q.paths, (x, y) => M3.at(T, x, y)) })) }; }
  if (p.trim !== false) layers = layers.map(L => LY.trimLayer(L, { x: 0, y: 0, w, h })); c.commit('자르기', { w, h, sel: null, layers, ...m }); c.app.view?.fitSoon?.(); return { w, h };
});
def('image.cropToSel', '선택 영역으로 자르기', '', c => { if (!c.sel) throw err('먼저 선택 영역을 만드세요.'); return COMMANDS['image.crop'].run(c, c.sel.b); });
def('image.trim', '빈 가장자리 자르기', 'by:alpha|corner=alpha alpha는 투명한 곳, corner는 왼쪽 위 픽셀과 같은 색', (c, p) => { const { data: d, w, h } = c.image(), q = p.by === 'corner' ? [d[0], d[1], d[2], d[3]] : null; let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { if (q ? Math.abs(d[i] - q[0]) + Math.abs(d[i + 1] - q[1]) + Math.abs(d[i + 2] - q[2]) + Math.abs(d[i + 3] - q[3]) < 12 : d[i + 3] < 3) continue; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (x1 < 0) throw err('남길 내용이 없습니다.'); if (!x0 && !y0 && x1 === w - 1 && y1 === h - 1) throw err('잘라 낼 빈 가장자리가 없습니다.'); return COMMANDS['image.crop'].run(c, { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }); });
def('image.reveal', '숨은 부분까지 캔버스 늘리기', '', c => { let b = { x: 0, y: 0, ...c.size }; for (const L of c.s.layers) { const q = c.ops.c.bounds(L); if (q) b = unionRect(b, q); } if (b.w === c.s.w && b.h === c.s.h) throw err('캔버스 밖에 숨은 내용이 없습니다.'); return COMMANDS['image.crop'].run(c, { ...b, trim: false }); });
def('image.rotate', '이미지 회전', 'deg!:num 시계 방향 각도', (c, p) => { const { s } = c, d = ((num(p.deg, 90) % 360) + 360) % 360; if (!d) return; const q = d % 90 === 0, a = d * Math.PI / 180, w = q ? (d === 180 ? s.w : s.h) : Math.ceil(Math.abs(s.w * Math.cos(a)) + Math.abs(s.h * Math.sin(a)) - 1e-6), h = q ? (d === 180 ? s.h : s.w) : Math.ceil(Math.abs(s.w * Math.sin(a)) + Math.abs(s.h * Math.cos(a)) - 1e-6), T = M3.mul(M3.move(w / 2, h / 2), M3.mul(q ? quarter(d) : M3.rot(a), M3.move(-s.w / 2, -s.h / 2))); whole(c, '이미지 회전', T, w, h, q); return { w, h }; });
def('image.flip', '이미지 뒤집기', 'dir!:h|v', (c, p) => { const { s } = c; whole(c, '이미지 뒤집기', p.dir === 'v' ? [1, 0, 0, 0, -1, s.h, 0, 0, 1] : [-1, 0, s.w, 0, 1, 0, 0, 0, 1], s.w, s.h, true); });
function whole(c, label, T, w, h, exact) { const { s } = c; c.commit(label, { w, h, sel: null, guides: { h: [], v: [] }, paths: s.paths.map(q => ({ ...q, paths: V.mapPath(q.paths, (x, y) => M3.at(T, x, y)) })), layers: s.layers.map(L => LY.transformLayer(L, T, c.ops, { w, h }, { all: true, resample: exact ? 'nearest' : undefined })) }); c.app.view?.fitSoon?.(); }

/* ---------- 레이어 ---------- */
def('layer.new', '새 레이어', 'name:str; above:layer 이 레이어 위에', (c, p) => c.add('새 레이어', makeLayer('raster', { name: p.name || nextName(c, '레이어') }), p));
const nextName = (c, base) => { const s = new Set(flatLayers(c.s.layers).map(l => l.name)); let i = 1; while (s.has(`${base} ${i}`)) i++; return `${base} ${i}`; };
def('layer.select', '레이어 고르기', 'layers:layers; layer:layer', (c, p) => { const a = [].concat(p.layers || p.layer).map(x => c.find(x).id); if (c.own) { c.own.active = a; c.doc.emit('actor'); } else c.doc.soft({ active: a, target: p.target || 'px' }); return { layers: a }; });
def('layer.set', '레이어 속성', 'op:num 불투명도 0~1; fill:num 칠 불투명도 0~1(효과는 그대로); mode:str 혼합 모드; vis:bool 보이기; name:str; clip:bool 아래 레이어 모양으로 자르기; tag:str 색 표시; layer:layer; layers:layers', (c, p) => {
  const q = {}; for (const k of ['op', 'fill']) if (has(p[k])) q[k] = lim(num(p[k], 1), 0, 1); if (has(p.mode)) { if (!MODE_IDS.includes(p.mode) && p.mode !== 'pass') throw err(`혼합 모드 '${p.mode}'는 없습니다. ${MODE_IDS.join(', ')}`); q.mode = p.mode; } for (const k of ['vis', 'clip']) if (has(p[k])) q[k] = !!p[k]; if (has(p.name)) q.name = String(p.name).slice(0, 200); if ('tag' in p) q.tag = p.tag || null;
  const L = c.list(p), ids = new Set(L.map(l => l.id)), label = 'op' in q ? '불투명도' : 'fill' in q ? '칠 불투명도' : 'mode' in q ? '혼합 모드: ' + (MODE_NAME[q.mode] || '통과') : 'vis' in q ? q.vis ? '보이기' : '숨기기' : 'name' in q ? '이름 바꾸기' : 'clip' in q ? q.clip ? '아래에 맞춰 자르기' : '자르기 해제' : '색 표시'; c.commit(label, { layers: mapLayers(c.s.layers, l => ids.has(l.id) ? { ...l, ...q, ...(q.mode === 'pass' && l.type !== 'group' ? { mode: 'normal' } : {}) } : l) }); return { layers: [...ids] };
});
def('layer.lock', '레이어 잠금', 'on:bool=true; kind:all|px|alpha|pos=all all 전부, px 픽셀, alpha 투명도, pos 위치; layer:layer; layers:layers', (c, p) => { const ids = new Set(c.list(p).map(l => l.id)), on = p.on !== false; c.commit(on ? '잠그기' : '잠금 풀기', { layers: mapLayers(c.s.layers, l => ids.has(l.id) ? { ...l, lock: on ? { ...l.lock, [p.kind || 'all']: true } : p.kind ? { ...l.lock, [p.kind]: false } : { all: false, px: false, alpha: false, pos: false } } : l) }); });
def('layer.duplicate', '레이어 복제', 'layer:layer; layers:layers; name:str', (c, p) => { const L = c.list(p), n = L.map(l => ({ ...LY.cloneLayer(l, c.by), name: p.name || l.name + ' 복사본' })); c.commit('레이어 복제', { layers: insertAbove(c.s.layers, clipTop(c.s.layers, L.at(-1).id), n), active: n.map(l => l.id) }); return { layer: n[0].id, layers: n.map(l => l.id) }; });
def('layer.viaCopy', '복사한 레이어', 'layer:layer', (c, p) => { if (!c.sel) return COMMANDS['layer.duplicate'].run(c, p); const L = c.one(p), b = L.type === 'raster' ? L : LY.toRaster(L, c.ops, c.size), r = LY.maskPixels(b.r, b.x, b.y, c.sel, true); if (!r.bounds()) throw err('선택한 곳이 비어 있습니다.'); return c.add('복사한 레이어', makeLayer('raster', { name: L.name + ' 일부', r, x: b.x, y: b.y }), { above: L.id, patch: { sel: null } }); }, { hint: '선택한 부분만 새 레이어로 복사한다' });
def('layer.viaCut', '오려낸 레이어', 'layer:layer', (c, p) => { if (!c.sel) throw err('먼저 선택 영역을 만드세요.'); const L = c.px({ ...p, target: 'px' }), r = LY.maskPixels(L.r, L.x, L.y, c.sel, true); if (!r.bounds()) throw err('선택한 곳이 비어 있습니다.'); const n = makeLayer('raster', { name: L.name + ' 일부', r, x: L.x, y: L.y, by: c.by }); c.commit('오려낸 레이어', { sel: null, active: [n.id], layers: insertAbove(updateLayer(c.s.layers, L.id, { r: LY.maskPixels(L.r, L.x, L.y, c.sel, false) }), L.id, n) }); return { layer: n.id }; });
def('layer.delete', '레이어 삭제', 'layer:layer; layers:layers', (c, p) => { const L = c.list(p); for (const l of L) c.free(l); c.commit('레이어 삭제', { layers: removeLayers(c.s.layers, L.map(l => l.id)) }); return { deleted: L.map(l => l.name) }; });
def('layer.group', '그룹으로 묶기', 'layers:layers; name:str', (c, p) => { const L = c.list(p), ids = L.map(l => l.id), g = makeLayer('group', { name: p.name || nextName(c, '그룹'), kids: L, by: c.by }), layers = regroup(c.s.layers, ids, g); c.commit('그룹', { layers, active: [g.id] }); return { layer: g.id }; });
function regroup(list, ids, g) { const s = new Set(ids), top = ids.at(-1); const go = arr => arr.flatMap(l => { if (l.id === top) return [g]; if (s.has(l.id)) return []; return l.kids ? [{ ...l, kids: go(l.kids) }] : [l]; }); return go(list); }
def('layer.ungroup', '그룹 풀기', 'layer:layer', (c, p) => { const G = c.list(p).filter(l => l.type === 'group'); if (!G.length) throw err('그룹이 아닙니다.'); const ids = new Set(G.map(g => g.id)); c.commit('그룹 풀기', { layers: mapLayers(c.s.layers, l => ids.has(l.id) ? l.kids : l), active: G.flatMap(g => g.kids.map(k => k.id)) }); });
def('layer.order', '레이어 순서', 'to:front|forward|backward|back 맨 위, 한 칸 위, 한 칸 아래, 맨 아래; above:layer 이 레이어 바로 위로; below:layer 이 레이어 바로 아래로; into:layer 이 그룹 안으로; layer:layer; layers:layers', (c, p) => {
  const L = c.list(p), ids = L.map(l => l.id); let layers = c.s.layers;
  if (has(p.above) || has(p.below) || has(p.into)) { const t = c.find(p.above ?? p.below ?? p.into); if (ids.includes(t.id) || L.some(l => l.kids && findLayer(l.kids, t.id))) throw err('자기 자신 안으로는 옮길 수 없습니다.'); layers = removeLayers(layers, ids); layers = has(p.above) ? insertAbove(layers, t.id, L) : has(p.into) ? insertInto(layers, t.id, L) : mapLayers(layers, l => l.id === t.id ? [...L, l] : l); }
  else { const at = parentOf(layers, ids[0]), list = at.list.filter(l => !ids.includes(l.id)), i0 = at.list.findIndex(l => l.id === ids[0]), i1 = at.list.findIndex(l => l.id === ids.at(-1)); const pos = { front: list.length, back: 0, forward: Math.min(list.length, i1 - L.length + 2), backward: Math.max(0, i0 - 1) }[p.to || 'forward']; const kids = [...list.slice(0, pos), ...L, ...list.slice(pos)]; layers = at.parent ? updateLayer(layers, at.parent.id, { kids }) : kids; }
  c.commit('순서 바꾸기', { layers }); return { layers: ids };
});
def('layer.move', '레이어 옮기기', 'dx:num 가로 이동(px); dy:num 세로 이동(px); layer:layer; layers:layers', (c, p) => { const L = c.list(p); for (const l of L) c.free(l, 'pos'); const ids = new Set(L.map(l => l.id)); c.commit('이동', { layers: mapLayers(c.s.layers, l => ids.has(l.id) ? LY.moveLayer(l, num(p.dx, 0), num(p.dy, 0)) : l) }, { merge: c.by === 'me' && p.nudge ? 'nudge' : null }); });
def('layer.align', '맞추기', 'edge!:left|center|right|top|middle|bottom; to:canvas|layers|selection=canvas 기준; layer:layer; layers:layers', (c, p) => {
  const L = c.list(p), B = L.map(l => c.ops.c.bounds(l)); let R = p.to === 'selection' || (c.sel && !p.to) ? c.sel?.b : p.to === 'layers' || (!p.to && L.length > 1) ? B.reduce((a, b) => b ? unionRect(a, b) : a, null) : null; R ||= { x: 0, y: 0, ...c.size }; let layers = c.s.layers;
  L.forEach((l, i) => { const b = B[i]; if (!b) return; c.free(l, 'pos'); const dx = { left: R.x - b.x, center: R.x + R.w / 2 - b.x - b.w / 2, right: R.x + R.w - b.x - b.w }[p.edge] || 0, dy = { top: R.y - b.y, middle: R.y + R.h / 2 - b.y - b.h / 2, bottom: R.y + R.h - b.y - b.h }[p.edge] || 0; layers = updateLayer(layers, l.id, x => LY.moveLayer(x, dx, dy)); }); c.commit('맞추기', { layers });
});
def('layer.distribute', '간격 고르게', 'axis!:h|v; layers:layers', (c, p) => { const L = c.list(p).map(l => ({ l, b: c.ops.c.bounds(l) })).filter(e => e.b), k = p.axis === 'v' ? ['y', 'h'] : ['x', 'w']; if (L.length < 3) throw err('레이어를 셋 이상 고르세요.'); L.sort((a, b) => a.b[k[0]] - b.b[k[0]]); const a = L[0].b[k[0]], z = L.at(-1).b[k[0]] + L.at(-1).b[k[1]], gap = (z - a - L.reduce((s, e) => s + e.b[k[1]], 0)) / (L.length - 1); let at = a, layers = c.s.layers; for (const { l, b } of L) { const d = at - b[k[0]]; layers = updateLayer(layers, l.id, x => LY.moveLayer(x, k[0] === 'x' ? d : 0, k[0] === 'y' ? d : 0)); at += b[k[1]] + gap; } c.commit('간격 고르게', { layers }); });
def('layer.merge', '아래와 합치기', 'layers:layers 여러 개면 그것끼리 합친다', (c, p) => { let L = c.list(p); if (L.length === 1 && L[0].type !== 'group') { const at = parentOf(c.s.layers, L[0].id), b = at.list[at.index - 1]; if (!b) throw err('아래에 합칠 레이어가 없습니다.'); L = [b, L[0]]; } const base = L[0], r = LY.bakeList(L.length === 1 ? L : [{ ...base, op: 1, mode: base.type === 'group' ? 'pass' : 'normal' }, ...L.slice(1)], c.ops, c.size), n = makeLayer('raster', { name: base.name, r, op: L.length > 1 ? base.op : 1, mode: L.length > 1 && base.mode !== 'pass' ? base.mode : 'normal', clip: base.clip, by: c.by }); c.commit('합치기', { layers: regroup(c.s.layers, L.map(l => l.id), n), active: [n.id] }); return { layer: n.id }; });
def('layer.mergeVisible', '보이는 레이어 합치기', '', c => { const vis = c.s.layers.filter(l => l.vis), n = makeLayer('raster', { name: '합친 레이어', r: LY.bakeList(vis, c.ops, c.size), by: c.by }); c.commit('보이는 레이어 합치기', { layers: regroup(c.s.layers, vis.map(l => l.id), n), active: [n.id] }); return { layer: n.id }; });
def('layer.flatten', '모두 한 장으로', '', c => { const n = makeLayer('raster', { name: '배경', r: c.ops.flatten(c.s.layers, { x: 0, y: 0, ...c.size }), by: c.by }); c.commit('모두 한 장으로', { layers: [n], active: [n.id] }); return { layer: n.id }; });
def('layer.stamp', '보이는 그대로 새 레이어', '', c => { const n = makeLayer('raster', { name: '합쳐 찍은 레이어', r: c.ops.flatten(c.s.layers, { x: 0, y: 0, ...c.size }), by: c.by }); c.commit('합쳐 찍기', { layers: [...c.s.layers, n], active: [n.id] }); return { layer: n.id }; }, { hint: '아래 레이어는 그대로 두고 합친 결과를 맨 위에 만든다' });
def('layer.raster', '픽셀로 바꾸기', 'layer:layer; layers:layers', (c, p) => { const ids = new Set(c.list(p).map(l => l.id)); c.commit('픽셀로 바꾸기', { layers: mapLayers(c.s.layers, l => ids.has(l.id) && l.type !== 'adjust' ? LY.toRaster(l, c.ops, c.size) : l) }); });
def('layer.smart', '원본 유지 레이어로', 'layer:layer; layers:layers', (c, p) => { const L = c.list(p), n = { ...LY.toSmart(L, c.ops, c.size), by: c.by }; c.commit('원본 유지로 바꾸기', { layers: L.length === 1 && n.id === L[0].id ? updateLayer(c.s.layers, n.id, n) : regroup(c.s.layers, L.map(l => l.id), n), active: [n.id] }); return { layer: n.id }; }, { hint: '여러 번 줄이고 늘려도 화질이 유지된다' });
def('layer.mask', '레이어 마스크', 'from:reveal|hide|sel|hidesel 전부 보이기, 전부 숨기기, 선택한 곳만 보이기, 선택한 곳만 숨기기(기본은 선택 영역이 있으면 sel); layer:layer', (c, p) => { const L = c.free(c.one(p)), f = p.from || (c.sel ? 'sel' : 'reveal'), m = f === 'sel' ? LY.maskFromSel(c.sel) : f === 'hidesel' ? LY.maskFromSel(c.sel, true) : makeMask(new Raster(1, f === 'hide' ? 0 : 255)); c.commit('마스크', { layers: updateLayer(c.s.layers, L.id, { mask: m }), active: [L.id], target: 'mask', sel: null }); return { layer: L.id }; });
def('layer.maskSet', '마스크 속성', 'on:bool 켜기; link:bool 레이어와 함께 움직이기; density:num 진하기 0~1; layer:layer', (c, p) => { const L = c.one(p); if (!L.mask) throw err('마스크가 없습니다.'); const q = {}; for (const k of ['on', 'link']) if (has(p[k])) q[k] = !!p[k]; if (has(p.density)) q.density = lim(num(p.density, 1), 0, 1); return c.patch('마스크 속성', L, { mask: { ...L.mask, ...q } }); });
def('layer.maskEdit', '마스크 다듬기', 'feather:num 가장자리 흐리기(px); grow:num 넓히기(음수는 좁히기, px); invert:bool 반전; layer:layer', (c, p) => { const L = c.one(p), m = L.mask, { w, h } = c.size; if (!m) throw err('마스크가 없습니다.'); let s = S.makeSel(Raster.fromData(m.r.read(-m.x, -m.y, w, h), w, h, 1)); if (p.invert) s = S.invertSel(s, w, h); if (num(p.grow, 0)) s = S.resizeSel(s, num(p.grow), w, h); if (num(p.feather, 0)) s = S.feather(s, num(p.feather), w, h); return c.patch(p.invert ? '마스크 반전' : '마스크 다듬기', L, { mask: { ...m, r: s ? s.r : new Raster(1, 0), x: 0, y: 0 } }); });
def('layer.maskApply', '마스크 적용', 'layer:layer', (c, p) => { const L = c.free(c.one(p)); if (!L.mask) throw err('마스크가 없습니다.'); if (['group', 'adjust'].includes(L.type)) throw err('이 레이어의 마스크는 적용할 수 없습니다.'); return c.patch('마스크 적용', L, LY.applyMask(L, c.ops, c.size)); });
def('layer.maskDelete', '마스크 삭제', 'layer:layer', (c, p) => { const L = c.one(p); if (!L.mask) throw err('마스크가 없습니다.'); return c.patch('마스크 삭제', L, { mask: null }); });
def('layer.adjust', '조정 레이어', `type!:${Object.keys(ADJUSTMENTS).join('|')}; params:json 조정 값; clip:bool 바로 아래 레이어에만; name:str; above:layer`, (c, p) => { const a = ADJUSTMENTS[p.type]; if (!a) throw err(`'${p.type}' 조정은 없습니다. 쓸 수 있는 조정: ${Object.keys(ADJUSTMENTS).join(', ')}`); return c.add(a.name, makeLayer('adjust', { name: p.name || a.name, clip: !!p.clip, adj: { type: p.type, params: checkParams(a.params, p.params, adjustDefaults(p.type), a.name) }, mask: c.sel ? LY.maskFromSel(c.sel) : null }), { above: p.above, inside: true, patch: c.sel ? { sel: null } : {} }); }, { hint: '원본 픽셀을 바꾸지 않는다. 선택 영역이 있으면 마스크가 된다' });
def('layer.setAdjust', '조정 값 바꾸기', 'params!:json 바꿀 값만; layer:layer', (c, p) => { const L = c.one(p); if (L.type !== 'adjust') throw err('조정 레이어가 아닙니다.'); const a = ADJUSTMENTS[L.adj.type]; return c.patch(a.name + ' 조정', L, { adj: { type: L.adj.type, params: checkParams(a.params, p.params, L.adj.params, a.name) } }); });
def('layer.fill', '칠 레이어', 'color!:color; name:str', (c, p) => c.add('칠 레이어', makeLayer('fill', { name: p.name || '칠', fillDef: { kind: 'solid', color: c.app.color(p.color) }, mask: c.sel ? LY.maskFromSel(c.sel) : null }), { patch: c.sel ? { sel: null } : {} }));
def('layer.setFill', '칠 바꾸기', 'color:color; stops:json; style:linear|radial|angle|reflected|diamond; reverse:bool; from:points; to:points; layer:layer', (c, p) => { const L = c.one(p); if (L.type !== 'fill') throw err('칠 레이어가 아닙니다.'); const f = { ...L.fillDef }; if (has(p.color)) { f.kind = 'solid'; f.color = c.app.color(p.color); } if (p.stops) f.stops = p.stops; if (p.style) f.style = p.style; if (has(p.reverse)) f.reverse = !!p.reverse; if (p.from) f.p0 = p.from; if (p.to) f.p1 = p.to; return c.patch('칠 바꾸기', L, { fillDef: f }); });

export const FX = {
  shadow: { name: '그림자', def: { color: '#1a1d2b', op: .35, mode: 'multiply', angle: 120, dist: 14, size: 24, spread: 0 } }, innerShadow: { name: '안쪽 그림자', def: { color: '#1a1d2b', op: .4, mode: 'multiply', angle: 120, dist: 6, size: 10, spread: 0 } },
  glow: { name: '바깥 빛', def: { color: '#fff2c9', op: .7, mode: 'screen', size: 24, spread: 0 } }, innerGlow: { name: '안쪽 빛', def: { color: '#fff2c9', op: .6, mode: 'screen', size: 14, spread: 0, from: 'edge' } },
  bevel: { name: '입체', def: { mode: 'normal', op: 1, size: 6, depth: 1, angle: 120, altitude: 30, hi: '#ffffff', hiOp: .7, sh: '#1a1d2b', shOp: .5 } }, overlay: { name: '색 덮기', def: { color: '#8fa8ff', op: 1, mode: 'normal' } },
  gradient: { name: '그레이디언트 덮기', def: { stops: [[0, '#cfcdf3'], [1, '#f3d6ea']], op: 1, mode: 'normal', angle: 90, scale: 1, style: 'linear', reverse: false } }, stroke: { name: '테두리', def: { color: '#ffffff', op: 1, mode: 'normal', size: 4, pos: 'out' } },
};
def('layer.fx', '레이어 효과', `type!:${Object.keys(FX).join('|')}; params:json 효과 값(color, op 0~1, mode, angle, dist, size, spread 0~1, pos in|mid|out ...); on:bool=true; layer:layer; layers:layers`, (c, p) => { const F = FX[p.type]; if (!F) throw err(`'${p.type}' 효과는 없습니다.`); for (const k in p.params || {}) if (!(k in F.def) && k !== 'on') throw err(`${F.name}에 '${k}' 값은 없습니다. 쓸 수 있는 값: ${Object.keys(F.def).join(', ')}`); const ids = new Set(c.list(p).map(l => l.id)); c.commit(F.name, { layers: mapLayers(c.s.layers, l => { if (!ids.has(l.id)) return l; const fx = [...(l.fx || [])], i = fx.findIndex(f => f.type === p.type), n = { ...F.def, ...(i >= 0 ? fx[i] : {}), ...p.params, type: p.type, on: p.on !== false }; if (i >= 0) fx[i] = n; else fx.push(n); return { ...l, fx }; }) }); });
def('layer.fxRemove', '효과 지우기', `type:${Object.keys(FX).join('|')} 없으면 모두; layer:layer; layers:layers`, (c, p) => { const ids = new Set(c.list(p).map(l => l.id)); c.commit('효과 지우기', { layers: mapLayers(c.s.layers, l => ids.has(l.id) ? { ...l, fx: p.type ? (l.fx || []).filter(f => f.type !== p.type) : null } : l) }); });
def('layer.fxCopy', '효과 복사', '', c => { const L = c.one(); if (!L.fx?.length) throw err('복사할 효과가 없습니다.'); c.app.fxClip = L.fx; }, { ai: false });
def('layer.fxPaste', '효과 붙여넣기', '', c => { if (!c.app.fxClip) throw err('먼저 효과를 복사하세요.'); const ids = new Set(c.list().map(l => l.id)); c.commit('효과 붙여넣기', { layers: mapLayers(c.s.layers, l => ids.has(l.id) ? { ...l, fx: c.app.fxClip } : l) }); }, { ai: false });

const textProps = (c, p, t) => { const n = { ...t }; if (has(p.text)) n.str = String(p.text); for (const k of ['size', 'lead', 'track', 'weight', 'sx']) if (has(p[k])) n[k] = num(p[k], n[k]); n.size = lim(n.size, 1, 4000); if (has(p.color)) n.color = c.app.color(p.color); if (has(p.font)) n.font = p.font; if (has(p.align)) n.align = p.align; if (has(p.dir)) n.dir = p.dir; for (const k of ['italic', 'under', 'strike']) if (has(p[k])) n[k] = !!p[k]; if (has(p.width)) n.box = num(p.width) ? { w: num(p.width), h: num(p.height, n.box?.h || n.size * n.lead * 4) } : null; if ('warp' in p) n.warp = !p.warp || p.warp.style === 'none' ? null : p.warp; if (p.box === null) n.box = null; return n; };
def('layer.text', '글자 레이어', 'text!:str 내용(줄바꿈 가능); x:num 기준점 가로; y:num 첫 줄 밑줄 자리 세로(width를 주면 상자의 위쪽); size:num=72 글자 크기(px); color:color; font:str 글꼴 이름; weight:int=600 굵기 100~900; align:left|center|right|justify=left; lead:num=1.3 줄 간격 배수; track:num=0 자간(1/1000 글자 폭); italic:bool; under:bool; strike:bool; dir:h|v=h v는 세로쓰기; width:num 글상자 너비; height:num 글상자 높이; name:str', (c, p) => { const t = textProps(c, p, { ...V.TEXT_DEFAULT, color: c.app.fg, x: num(p.x, c.s.w / 2), y: num(p.y, c.s.h / 2), ...(has(p.x) || has(p.align) ? {} : { align: 'center' }) }); if (!t.str.trim()) throw err('글 내용이 비어 있습니다.'); const L = V.redraw(makeLayer('text', { name: p.name || t.str.split('\n')[0].slice(0, 24), text: t }), c.ops), o = c.add('글자', L); return { ...o, box: rectOut(c.ops.c.bounds(L)) }; });
def('layer.setText', '글자 고치기', 'text:str; x:num; y:num; size:num; color:color; font:str; weight:int; align:left|center|right|justify; lead:num; track:num; italic:bool; under:bool; strike:bool; dir:h|v; width:num 0이면 상자 없애기; height:num; warp:json {style, bend -1~1}; layer:layer', (c, p) => { const L = c.free(c.one(p)); if (L.type !== 'text') throw err('글자 레이어가 아닙니다.'); const t = textProps(c, p, L.text); if (has(p.x)) t.x = num(p.x) - L.x; if (has(p.y)) t.y = num(p.y) - L.y; const auto = L.name === L.text.str.split('\n')[0].slice(0, 24), n = LY.rebuild({ ...L, name: auto && t.str.trim() ? t.str.split('\n')[0].slice(0, 24) : L.name, text: t }, c.ops, c.size); c.patch('글자 고치기', L, n); return { layer: L.id, box: rectOut(c.ops.c.bounds(n)) }; });
export const shapeFill = (c, v) => v === null || v === 'none' ? null : typeof v === 'object' ? v : { kind: 'solid', color: c.app.color(v) };
def('layer.shape', '모양 레이어', `kind!:rect|ellipse|poly|line|custom|path; x:num; y:num; w:num; h:num; r:num 네모 모서리 둥글기; sides:int 다각형 변 수; star:num 별 모양 0~0.9; shape:${V.SHAPES.map(s => s[0]).join('|')} custom일 때; x2:num 선 끝; y2:num; width:num 선 두께; head:num 화살촉 크기(두께의 배수); d:str SVG 경로(path일 때, 문서 좌표); fill:color none이면 칠 없음; stroke:color; strokeWidth:num; strokePos:in|mid|out; name:str`, (c, p) => {
  const k = p.kind, g = k === 'path' ? null : { kind: k, x: num(p.x, 0), y: num(p.y, 0), w: num(p.w, 100), h: num(p.h, 100), ...(k === 'rect' && p.r ? { r: num(p.r) } : {}), ...(k === 'poly' ? { sides: lim(num(p.sides, 5), 3, 60), star: lim(num(p.star, 0), 0, .95) } : {}), ...(k === 'line' ? { x2: num(p.x2, 100), y2: num(p.y2, 100), width: num(p.width, 6), head: num(p.head, 0) } : {}), ...(k === 'custom' ? { shape: p.shape || 'heart' } : {}) };
  const paths = g ? V.geoPath(g) : p.paths || V.parsePath(String(p.d || '')); if (!paths.length) throw err('경로가 비어 있습니다.'); const st = has(p.stroke) && p.stroke !== 'none' ? { color: c.app.color(p.stroke), width: num(p.strokeWidth, 4), pos: p.strokePos || 'mid', dash: p.dash || null } : null;
  const L = V.redraw(makeLayer('shape', { name: p.name || { rect: '네모', ellipse: '원', poly: '다각형', line: '선', path: '패스 모양', custom: V.SHAPES.find(s => s[0] === g?.shape)?.[1] }[k] || '모양', shape: { paths, fill: 'fill' in p ? shapeFill(c, p.fill) : { kind: 'solid', color: c.app.fg }, stroke: st, geo: g, ...(k === 'path' ? { rule: 'evenodd' } : {}) } }), c.ops); return { ...c.add('모양', L), box: rectOut(c.ops.c.bounds(L)) };
});
def('layer.setShape', '모양 고치기', 'fill:color; stroke:color; strokeWidth:num; strokePos:in|mid|out; dash:json; x:num; y:num; w:num; h:num; r:num; sides:int; star:num; width:num; head:num; shape:str; layer:layer', (c, p) => { const L = c.free(c.one(p)); if (L.type !== 'shape') throw err('모양 레이어가 아닙니다.'); const s = { ...L.shape }; if ('fill' in p) s.fill = shapeFill(c, p.fill); if (['stroke', 'strokeWidth', 'strokePos', 'dash'].some(k => k in p)) { const o = s.stroke || { color: '#1f2226', width: 4, pos: 'mid' }; s.stroke = p.stroke === null || p.stroke === 'none' ? null : { ...o, ...(has(p.stroke) ? { color: c.app.color(p.stroke) } : {}), ...(has(p.strokeWidth) ? { width: num(p.strokeWidth) } : {}), ...(has(p.strokePos) ? { pos: p.strokePos } : {}), ...('dash' in p ? { dash: p.dash } : {}) }; } if (s.geo && ['x', 'y', 'w', 'h', 'r', 'sides', 'star', 'width', 'head', 'shape'].some(k => has(p[k]))) { const g = { ...s.geo }; for (const k of ['w', 'h', 'r', 'sides', 'star', 'width', 'head']) if (has(p[k])) g[k] = num(p[k]); if (has(p.x)) g.x = num(p.x) - L.x; if (has(p.y)) g.y = num(p.y) - L.y; if (has(p.shape)) g.shape = p.shape; s.geo = g; s.paths = V.geoPath(g); } if (p.paths) { s.paths = p.paths; s.geo = null; } return c.patch('모양 고치기', L, LY.rebuild({ ...L, shape: s }, c.ops, c.size)); });

/** 한 번에 넣는 보정 모음. 값은 직접 만들었다 */
export const LOOKS = [
  ['clear', '맑게', [['light', { contrast: 12, highlights: -28, shadows: 26, vibrance: 22, whites: 8 }]]], ['warm', '늦은 오후', [['light', { exposure: .1, temp: 26, tint: 4, highlights: -18, shadows: 14, vibrance: 10 }], ['photo', { color: '#f3b27a', density: 14 }]]], ['cool', '이른 아침', [['light', { exposure: .12, temp: -22, contrast: -6, shadows: 18, saturation: -8 }]]],
  ['film', '필름', [['curves', { rgb: [[0, 20], [62, 60], [188, 200], [255, 244]], r: [[0, 4], [255, 252]], b: [[0, 14], [255, 236]] }], ['vibrance', { saturation: -12 }]]], ['pastel', '파스텔', [['light', { exposure: .3, contrast: -26, shadows: 34, blacks: 20, saturation: -14, vibrance: 12 }], ['photo', { color: '#f7cfd8', density: 12 }]]], ['mono', '또렷한 흑백', [['bw', { reds: 62, yellows: 74, greens: 30, cyans: 40, blues: 4, magentas: 60 }], ['curves', { rgb: [[0, 0], [64, 50], [190, 206], [255, 255]] }]]],
  ['softmono', '부드러운 흑백', [['bw', {}], ['curves', { rgb: [[0, 24], [128, 134], [255, 240]] }]]], ['cinema', '영화', [['balance', { sr: -14, sg: -2, sb: 18, hr: 14, hg: 4, hb: -16 }], ['light', { contrast: 14, highlights: -22, saturation: -8 }]]], ['dusk', '노을', [['gradmap', { gradient: [[0, '#2a1f4a'], [.5, '#c7657a'], [1, '#ffdca8']] }, { op: .32, mode: 'softLight' }], ['light', { temp: 18, vibrance: 18 }]]], ['fade', '바랜 사진', [['curves', { rgb: [[0, 42], [128, 132], [255, 228]] }], ['vibrance', { saturation: -28 }]]],
];
def('layer.look', '보정 모음', `name!:${LOOKS.map(l => l[0]).join('|')} ${LOOKS.map(l => l[0] + '=' + l[1]).join(', ')}`, (c, p) => { const k = LOOKS.find(l => l[0] === p.name); if (!k) throw err('그런 보정 모음은 없습니다.'); return c.add(k[1], makeLayer('group', { name: k[1], open: false, kids: k[2].map(([t, v, o = {}]) => makeLayer('adjust', { name: ADJUSTMENTS[t].name, by: c.by, adj: { type: t, params: { ...adjustDefaults(t), ...v } }, ...o })), mask: c.sel ? LY.maskFromSel(c.sel) : null }), { patch: c.sel ? { sel: null } : {} }); });

/* ---------- 선택 ---------- */
def('select.all', '모두 선택', '', c => c.setSel(S.selAll(c.s.w, c.s.h), 'new', '모두 선택'));
def('select.none', '선택 해제', '', c => { if (c.sel) c.doc.lastSel = c.sel; c.commit('선택 해제', { sel: null }); });
def('select.again', '다시 선택', '', c => { if (!c.doc.lastSel) throw err('다시 불러올 선택 영역이 없습니다.'); return c.setSel(c.doc.lastSel, 'new', '다시 선택'); }, { ai: false });
def('select.invert', '선택 반전', '', c => c.setSel(S.invertSel(c.sel, c.s.w, c.s.h), 'new', '선택 반전'));
def('select.rect', '네모 선택', `x!:num; y!:num; w!:num; h!:num; op:${OP}=new new 새로, add 더하기, sub 빼기, inter 겹친 곳; feather:num=0`, (c, p) => c.setSel(soft(c, S.selRect(c.s.w, c.s.h, box(p)), p), p.op, '네모 선택'));
def('select.ellipse', '원 선택', `x!:num; y!:num; w!:num; h!:num; op:${OP}=new; feather:num=0`, (c, p) => c.setSel(soft(c, S.selEllipse(c.s.w, c.s.h, box(p)), p), p.op, '원 선택'));
def('select.polygon', '다각형 선택', `points!:points [[x,y],...]; op:${OP}=new; feather:num=0`, (c, p) => c.setSel(soft(c, S.selPolygon(c.s.w, c.s.h, p.points, { aa: p.aa !== false }), p), p.op, '올가미'));
const box = p => { const w = num(p.w, 0), h = num(p.h, 0); return { x: num(p.x, 0) + Math.min(0, w), y: num(p.y, 0) + Math.min(0, h), w: Math.abs(w), h: Math.abs(h) }; }, soft = (c, s, p) => num(p.feather, 0) > 0 ? S.feather(s, num(p.feather), c.s.w, c.s.h) : s;
const picImg = (c, p) => { const L = p.all === false ? c.one(p) : null; return c.image(L ? { ...L, mask: null, fx: null } : null); };
def('select.wand', '비슷한 색 선택', `x!:num; y!:num; tol:num=32 허용 오차 0~255; near:bool=true 이어진 곳만; all:bool=true 모든 레이어 보기; op:${OP}=new; aa:bool=true`, (c, p) => { const m = picImg(c, p), d = S.wand(m.data, m.w, m.h, num(p.x), num(p.y), num(p.tol, 32), p.near !== false, p.aa !== false); if (!d) throw err('캔버스 안쪽을 찍으세요.'); return c.setSel(S.selFrom(d, m.w, m.h), p.op, '마법봉'); });
def('select.color', '색 범위', `colors!:json 고를 색들 ["#hex",...]; fuzz:num=40 허용 범위 1~200; op:${OP}=new`, (c, p) => { const m = c.image(); return c.setSel(S.selFrom(S.colorRange(m.data, m.w, m.h, [].concat(p.colors).map(x => hexToRgb(c.app.color(x))), num(p.fuzz, 40)), m.w, m.h), p.op, '색 범위'); });
def('select.tone', '밝기로 선택', `kind!:shadows|mids|highlights 어두운 곳, 중간, 밝은 곳; op:${OP}=new`, (c, p) => { const m = c.image(); return c.setSel(S.selFrom(S.toneRange(m.data, m.w, m.h, p.kind), m.w, m.h), p.op, '밝기로 선택'); });
def('select.object', '물체 선택', `x:num 물체 위의 한 점; y:num; points:points 물체 위에 그은 선; area:json 물체를 감싸는 네모 {x,y,w,h}; op:${OP}=new`, async (c, p) => { const m = picImg(c, { all: true }), a = p.area ? box(p.area) : null, pts = p.points || (has(p.x) ? [[num(p.x), num(p.y)]] : a ? [[a.x + a.w / 2, a.y + a.h / 2]] : null); if (!pts) throw err('물체 위의 점이나 네모를 알려 주세요.'); c.app.busy?.('물체 찾는 중'); try { const o = await objectAt(m, pts, a); if (!o) throw err('물체를 찾지 못했습니다. 다른 곳을 찍어 보세요.'); let s = S.selFrom(o.d, o.w, o.h, o.x, o.y); if (a) s = S.combine(s, S.selRect(c.s.w, c.s.h, growRect(a, Math.max(a.w, a.h) * .04)), 'inter'); return c.setSel(s, p.op, '물체 선택'); } finally { c.app.busy?.(null); } });
def('select.subject', '주인공 선택', `op:${OP}=new`, async (c, p) => { c.app.busy?.('주인공 찾는 중'); try { const o = await mainSubject(c.image()); if (!o) throw err('주인공을 찾지 못했습니다. 물체 선택으로 직접 찍어 보세요.'); return { ...c.setSel(S.selFrom(o.d, o.w, o.h, o.x, o.y), p.op, '주인공 선택'), found: o.name }; } finally { c.app.busy?.(null); } });
def('select.layer', '레이어 모양으로 선택', `layer:layer; from:alpha|mask=alpha; op:${OP}=new`, (c, p) => { const L = c.one(p), { w, h } = c.size; if (p.from === 'mask') { if (!L.mask) throw err('마스크가 없습니다.'); return c.setSel(S.makeSel(Raster.fromData(L.mask.r.read(-L.mask.x, -L.mask.y, w, h), w, h, 1)), p.op, '마스크로 선택'); } const m = c.image({ ...L, fx: null }), d = new Uint8ClampedArray(w * h); for (let i = 0; i < d.length; i++) d[i] = m.data[i * 4 + 3]; return c.setSel(S.selFrom(d, w, h), p.op, '레이어 모양으로 선택'); });
const needSel = c => { if (!c.sel) throw err('먼저 선택 영역을 만드세요.'); return c.sel; };
def('select.grow', '선택 넓히기', 'px!:num 음수면 좁히기', (c, p) => c.setSel(S.resizeSel(needSel(c), num(p.px, 5), c.s.w, c.s.h), 'new', num(p.px, 5) > 0 ? '선택 넓히기' : '선택 좁히기'));
def('select.feather', '선택 가장자리 흐리기', 'px!:num', (c, p) => c.setSel(S.feather(needSel(c), num(p.px, 5), c.s.w, c.s.h), 'new', '가장자리 흐리기'));
def('select.border', '선택 테두리만', 'px!:num 테두리 두께', (c, p) => c.setSel(S.borderSel(needSel(c), num(p.px, 5), c.s.w, c.s.h), 'new', '테두리만'));
def('select.smooth', '선택 매끄럽게', 'px!:num', (c, p) => c.setSel(S.smoothSel(needSel(c), num(p.px, 5), c.s.w, c.s.h), 'new', '매끄럽게'));
def('select.refine', '가장자리 다듬기', 'radius:num=8 사진의 윤곽에 맞출 범위(px); smooth:num=0; feather:num=0; shift:num=0 넓히기/좁히기(px)', (c, p) => c.setSel(refineSel(c, needSel(c), p), 'new', '가장자리 다듬기'), { hint: '머리카락이나 털처럼 복잡한 경계를 사진의 윤곽에 맞춘다' });
export function refineSel(c, s, p) {
  const { w, h } = c.size, r = num(p.radius, 8), D = { x: 0, y: 0, w, h };
  if (r > 0) { const b = interRect(outRect(growRect(s.b, r * 3)), D), k = Math.min(1, 1800 / Math.max(b.w, b.h)), m = c.ops.c.pixels(c.s.layers, b, k), a = s.r.read(b.x, b.y, b.w, b.h), W = m.w, H = m.h, q = new Uint8ClampedArray(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) q[y * W + x] = a[Math.min(b.h - 1, Math.floor((y + .5) / k)) * b.w + Math.min(b.w - 1, Math.floor((x + .5) / k))]; const g = S.guidedRefine(q, m.data, W, H, Math.max(2, Math.round(r * k)), 2e-4); let o = g; if (k < 1) { const e = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < g.length; i++) e[i * 4 + 3] = g[i]; const f = scaleUp(e, W, H, b.w, b.h); o = new Uint8ClampedArray(b.w * b.h); for (let i = 0; i < o.length; i++) o[i] = f[i * 4 + 3]; } s = S.selFrom(o, b.w, b.h, b.x, b.y) || s; }
  if (num(p.smooth, 0) > 0) s = S.smoothSel(s, num(p.smooth), w, h) || s; if (num(p.shift, 0)) s = S.resizeSel(s, num(p.shift), w, h) || s; if (num(p.feather, 0) > 0) s = S.feather(s, num(p.feather), w, h); return s;
}
def('select.save', '선택 영역 저장', 'name:str', (c, p) => { const s = needSel(c), n = p.name || '선택 ' + ((c.s.saved?.length || 0) + 1); c.commit('선택 저장', { saved: [...(c.s.saved || []).filter(x => x.name !== n), { name: n, r: s.r }] }); return { name: n }; });
def('select.load', '선택 영역 불러오기', `name:str 비우면 마지막에 저장한 것; op:${OP}=new`, (c, p) => { const L = c.s.saved || [], s = has(p.name) ? L.find(x => x.name === p.name) : L.at(-1); if (!s) throw err('저장된 선택 영역이 없습니다.'); return c.setSel(S.makeSel(s.r), p.op, '선택 불러오기'); });
def('select.give', '내 선택 영역을 사용자에게 넘기기', '', c => { const s = needSel(c); c.doc.push('선택', { sel: s }, { by: c.by }); return { area: rectOut(s.b) }; });
def('select.take', '사용자의 선택 영역 가져오기', '', c => { if (c.own) c.own.sel = c.s.sel; c.doc.emit('actor'); return { area: rectOut(c.s.sel?.b) }; });

/* ---------- 필터 ---------- */
def('filter.apply', '필터', `id!:${Object.keys(FILTERS).join('|')}; params:json 필터 값; live:bool 나중에 고칠 수 있게(원본 유지); layer:layer; target:px|mask`, (c, p) => {
  const f = FILTERS[p.id]; if (!f) throw err(`'${p.id}' 필터는 없습니다. 쓸 수 있는 필터: ${Object.keys(FILTERS).join(', ')}`); const L = c.free(c.one(p), 'px'), v = checkParams(f.params, p.params, filterDefaults(p.id), f.name);
  if (!c.onMask(L, p) && (p.live || ['smart', 'text', 'shape'].includes(L.type))) { if (!LY.hasPixels(L)) throw err('이 레이어에는 필터를 쓸 수 없습니다.', { label: '합쳐 찍은 레이어 만들기', id: 'layer.stamp', p: {} }); return c.patch(f.name, L, l => LY.addFilter(l, { id: p.id, params: v }, c.ops, c.size)); }
  c.px(p); return bakeTo(c, L, p, f.name, T => c.ops.filter(T, p.id, v, { doc: c.size, sel: c.sel, keepAlpha: L.lock.alpha }));
});
def('filter.set', '라이브 필터 고치기', 'index!:int 몇 번째 필터(0부터); params:json; on:bool; remove:bool; layer:layer', (c, p) => { const L = c.one(p), i = num(p.index, 0), F = L.filters || []; if (!F[i]) throw err('그 번호의 라이브 필터가 없습니다.'); const d = FILTERS[F[i].id], n = p.remove ? F.filter((_, j) => j !== i) : F.map((f, j) => j === i ? { ...f, ...(has(p.on) ? { on: !!p.on } : {}), ...(p.params ? { params: checkParams(d.params, p.params, f.params, d.name) } : {}) } : f); return c.patch(p.remove ? '필터 지우기' : d.name, L, l => LY.rebuild({ ...l, filters: n }, c.ops, c.size)); });
def('filter.liquify', '픽셀유동화', 'strokes!:json [{mode:"push|bloat|pinch|twirl|twirl2|restore", points:[[x,y],...], size, strength 0~1}]; layer:layer', (c, p) => { const L = c.px({ ...p, target: 'px' }), D = c.size, F = new Field(D.w, D.h); for (const s of p.strokes) { const pts = s.points, r = num(s.size, 120) / 2; for (let i = 0; i < Math.max(1, pts.length - 1); i++) { const a = pts[i], b = pts[i + 1] || a, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(2, r * .15))); for (let k = 1; k <= n; k++) F.dab(s.mode || 'push', a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, r, num(s.strength, .6), (b[0] - a[0]) / n, (b[1] - a[1]) / n); } } return bakeLiquify(c, L, F); });
/** 픽셀유동화 격자를 레이어에 굽는다. 선택 영역이 있으면 그 밖은 움직이지 않는다 */
export function bakeLiquify(c, L, F) {
  const { w, h } = c.size, t = c.ops.g.field(null, F.w, F.h, F.d);
  const res = c.ops.liquify({ ...L, mask: null, fx: null }, t, { doc: c.size, sel: c.sel || S.selAll(w, h), fills: true, reach: Math.max(w, h) }), r = c.ops.bake(L, res);
  c.ops.g.free(t); return c.patch('픽셀유동화', L, { r });
}

/* ---------- 그리기 ---------- */
const KINDS = { brush: 'paint', erase: 'erase', dodge: 'dodge', burn: 'burn', sponge: 'sponge', blur: 'blur', sharpen: 'sharpen', tint: 'tint', smudge: 'smudge' };
export function strokeFor(c, L, kind, b, o = {}) {
  const m = c.onMask(L, o), t = m ? L.mask : L, base = { ox: t.x, oy: t.y, base: t.r, sel: c.sel, brush: b, room: c.size, ...o }; if (kind === 'smudge') { if (m) throw err('손가락 도구는 마스크에 쓸 수 없습니다.'); return new Smudge(base); }
  if (m) { const g = hexToRgb(b.color || '#000000'); base.gray = Math.round(.3 * g[0] + .59 * g[1] + .11 * g[2]); base.eraseTo = 0; if (!['paint', 'erase'].includes(kind)) throw err('마스크에는 붓과 지우개만 쓸 수 있습니다.'); }
  if ((kind === 'blur' || kind === 'sharpen') && !m) base.aux = blurAux(L.r, Math.max(2, Math.round((b.size || 40) / 24))); return new Stroke({ kind, color: hexToRgb(b.color || '#000000'), lockAlpha: !m && L.lock.alpha, symmetry: null, ...base });
}
def('paint.stroke', '붓질', `tool:${Object.keys(KINDS).join('|')}=brush; points!:points [[x,y,필압0~1],...] 이어진 한 획; size:num=40; color:color; hard:num=0.8 단단함 0~1; op:num=1; flow:num=1; mode:str=normal; amount:num=0.5 닷지·번·흐림 등의 세기; range:str 닷지·번은 shadows|mid|highlights, 스펀지는 more|less; layer:layer; target:px|mask`, (c, p) => {
  const L = c.px(p), kind = KINDS[p.tool || 'brush']; if (!kind) throw err('그런 붓은 없습니다.'); if (!p.points?.length) throw err('점이 필요합니다.'); const b = { ...c.app.brushFor?.('brush'), size: lim(num(p.size, 40), 1, 4000), hard: lim(num(p.hard, .8), 0, 1), op: lim(num(p.op, 1), 0, 1), flow: lim(num(p.flow, 1), .01, 1), mode: MODE_IDS.includes(p.mode) ? p.mode : 'normal', color: c.app.color(p.color || c.app.fg), smooth: 0, pSize: p.points.some(q => q.length > 2), tip: 'round', scatter: 0, sizeJitter: 0 };
  const s = strokeFor(c, L, kind, b, { target: p.target, amount: num(p.amount, .5), range: p.range || (kind === 'sponge' ? 'more' : 'mid'), strength: num(p.amount, .5) }), [a, ...rest] = p.points; s.start(a[0], a[1], a[2] ?? 1); for (const q of rest) s.to(q[0], q[1], q[2] ?? 1, true); const r = s.end(), m = c.onMask(L, p); return c.patch(p.tool === 'erase' ? '지우개' : '붓', L, m ? { mask: { ...L.mask, r } } : { r });
});
def('paint.bucket', '페인트 통', 'x!:num; y!:num; color!:color; tol:num=32; near:bool=true; all:bool=false 모든 레이어 보기; op:num=1; layer:layer', (c, p) => { const L = c.px(p), m = picImg(c, { ...p, all: !!p.all }), d = S.wand(m.data, m.w, m.h, num(p.x), num(p.y), num(p.tol, 32), p.near !== false); if (!d) throw err('캔버스 안쪽을 찍으세요.'); let s = S.selFrom(d, m.w, m.h); if (c.sel) s = S.combine(c.sel, s, 'inter'); if (!s) throw err('선택 영역 안쪽을 찍으세요.'); const k = c.with({ sel: s }); return bakeTo(k, L, p, '페인트 통', T => fillWith(k, T, { uSrcKind: 1, uColor: [...hexToRgb(c.app.color(p.color)).map(v => v / 255), 1] }, p, L.lock.alpha)); });
def('paint.heal', '잡티 제거', 'points!:points 지울 곳을 따라 그은 선; size:num=30; layer:layer; sample:bool=false', async (c, p) => fillHole(c, strokeSel(c, p.points, num(p.size, 30)), { ...p, near: 1.6 }, '잡티 제거'));
export function strokeSel(c, pts, size, hard = .8) { const s = new Stroke({ base: new Raster(1, 0), kind: 'paint', gray: 255, brush: { size, hard, smooth: 0, pSize: false, spacing: .12 }, room: c.size }); s.start(pts[0][0], pts[0][1]); for (const q of pts.slice(1)) s.to(q[0], q[1], 1, true); let m = S.makeSel(s.end()); if (c.sel) m = S.combine(c.sel, m, 'inter'); if (!m) throw err('칠한 곳이 없습니다.'); return m; }
def('paint.clone', '복제 도장', 'points!:points 칠할 선; from!:points 가져올 위치 [x,y](첫 점에 대응); size:num=60; hard:num=0.5; op:num=1; heal:bool=false 주변 색에 맞추기; layer:layer', async (c, p) => { const L = c.px({ ...p, target: 'px' }), dx = Math.round(p.from[0] - p.points[0][0]), dy = Math.round(p.from[1] - p.points[0][1]); if (p.heal) return healFrom(c, strokeSel(c, p.points, num(p.size, 60), .7), dx, dy, p); const s = strokeFor(c, L, 'clone', { size: num(p.size, 60), hard: num(p.hard, .5), op: num(p.op, 1), smooth: 0, pSize: false }, { target: 'px', aux: (x, y, n) => L.r.read(x + dx, y + dy, n, n) }); s.start(p.points[0][0], p.points[0][1]); for (const q of p.points.slice(1)) s.to(q[0], q[1], 1, true); return c.patch('복제 도장', L, { r: s.end() }); });
def('paint.redeye', '적목 제거', 'x!:num 눈동자 위치; y!:num; size:num=40; layer:layer', (c, p) => { const L = c.px({ ...p, target: 'px' }), r = num(p.size, 40) / 2, R = interRect(outRect({ x: num(p.x) - r, y: num(p.y) - r, w: r * 2, h: r * 2 }), { x: 0, y: 0, ...c.size }); if (!R) throw err('캔버스 안쪽을 찍으세요.'); const d = L.r.read(R.x - L.x, R.y - L.y, R.w, R.h); let n = 0; for (let y = 0; y < R.h; y++) for (let x = 0; x < R.w; x++) { const i = (y * R.w + x) * 4, a = Math.hypot(x + R.x + .5 - p.x, y + R.y + .5 - p.y) / r; if (a > 1) continue; const g = Math.max(d[i + 1], d[i + 2]), k = lim((d[i] - g * 1.35) / 60, 0, 1) * (1 - a * a * a); if (k > 0) { const v = Math.min(d[i + 1], d[i + 2]) * .75; d[i] += (v - d[i]) * k; d[i + 1] += (v - d[i + 1]) * k * .5; d[i + 2] += (v - d[i + 2]) * k * .5; n++; } } if (!n) throw err('붉은 부분을 찾지 못했습니다. 눈동자 가운데를 찍으세요.'); return c.patch('적목 제거', L, { r: L.r.withRegion(R.x - L.x, R.y - L.y, R.w, R.h, d) }); });

/* ---------- 패스 ---------- */
const pathOf = (c, p) => { const q = has(p.path) ? c.s.paths.find(x => x.id === p.path || x.name === p.path) : c.s.paths.find(x => x.id === c.s.path) || c.s.paths.at(-1); if (!q) throw err('패스가 없습니다.'); return q; };
def('path.new', '새 패스', 'd:str SVG 경로(문서 좌표); name:str', (c, p) => { const q = { id: uid('P'), name: p.name || '패스 ' + (c.s.paths.length + 1), paths: p.paths || V.parsePath(String(p.d || '')) }; c.commit('패스', { paths: [...c.s.paths, q], path: q.id }); return { path: q.id }; });
def('path.set', '패스 고치기', 'path:str; name:str; d:str', (c, p) => { const q = pathOf(c, p); c.commit('패스 고치기', { paths: c.s.paths.map(x => x === q ? { ...x, ...(p.name ? { name: p.name } : {}), ...(p.paths || p.d ? { paths: p.paths || V.parsePath(p.d) } : {}) } : x) }); });
def('path.delete', '패스 삭제', 'path:str', (c, p) => { const q = pathOf(c, p); c.commit('패스 삭제', { paths: c.s.paths.filter(x => x !== q) }); });
def('path.toSel', '패스를 선택 영역으로', `path:str; op:${OP}=new; feather:num=0`, (c, p) => { const q = pathOf(c, p), b = V.pathBounds(q.paths); if (!b) throw err('빈 패스입니다.'); return c.setSel(soft(c, S.selPath(c.s.w, c.s.h, V.pathDraw(q.paths.map(x => ({ ...x, closed: true }))), {}, b), p), p.op, '패스로 선택'); });
def('path.fromSel', '선택 영역을 패스로', 'detail:num=1.5 단순화 정도(px)', (c, p) => { const q = { id: uid('P'), name: '패스 ' + (c.s.paths.length + 1), paths: contour(needSel(c), num(p.detail, 1.5)) }; if (!q.paths.length) throw err('윤곽을 찾지 못했습니다.'); c.commit('선택을 패스로', { paths: [...c.s.paths, q], path: q.id, sel: null }); return { path: q.id }; });
def('path.toShape', '패스를 모양 레이어로', 'path:str; fill:color', (c, p) => COMMANDS['layer.shape'].run(c, { kind: 'path', paths: pathOf(c, p).paths.map(x => ({ ...x, closed: true })), fill: p.fill || c.app.fg, name: pathOf(c, p).name }));
def('path.stroke', '패스 따라 그리기', 'path:str; size:num=6; color:color; tool:brush|erase=brush; taper:bool=false 양 끝을 가늘게; layer:layer', (c, p) => { let o; for (const x of pathOf(c, p).paths) { const pts = flattenPath(x, 3), n = pts.length - 1; if (n < 1) continue; o = COMMANDS['paint.stroke'].run(c, { ...p, tool: p.tool || 'brush', hard: .95, points: p.taper ? pts.map((q, i) => [...q, Math.max(.05, Math.sin(Math.PI * i / n))]) : pts }); } return o; });
export function flattenPath(p, step = 4) { const out = []; const n = p.pts.length; if (n) out.push([p.pts[0][0], p.pts[0][1]]); for (let i = 1; i < n + (p.closed ? 1 : 0); i++) { const a = p.pts[i - 1], b = p.pts[i % n], L = Math.hypot(a[4] - a[0], a[5] - a[1]) + Math.hypot(b[2] - a[4], b[3] - a[5]) + Math.hypot(b[0] - b[2], b[1] - b[3]), m = Math.max(1, Math.ceil(L / step)); for (let k = 1; k <= m; k++) { const t = k / m, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; out.push([w[0] * a[0] + w[1] * a[4] + w[2] * b[2] + w[3] * b[0], w[0] * a[1] + w[1] * a[5] + w[2] * b[3] + w[3] * b[1]]); } } return out; }
/** 선택 영역의 윤곽을 따라가 점으로 만들고, 곧은 부분의 점을 줄인다 */
export function contour(sel, eps = 1.5) {
  const b = sel.b, W = b.w + 2, H = b.h + 2, d = new Uint8Array(W * H), src = sel.r.read(b.x, b.y, b.w, b.h); for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) d[(y + 1) * W + x + 1] = src[y * b.w + x] > 127 ? 1 : 0;
  const next = new Map(), key = (x, y) => y * (W + 1) + x, put = (x0, y0, x1, y1) => { const k = key(x0, y0), a = next.get(k); if (a) a.push([x1, y1]); else next.set(k, [[x1, y1]]); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (!d[y * W + x]) continue; if (!d[(y - 1) * W + x]) put(x, y, x + 1, y); if (!d[y * W + x + 1]) put(x + 1, y, x + 1, y + 1); if (!d[(y + 1) * W + x]) put(x + 1, y + 1, x, y + 1); if (!d[y * W + x - 1]) put(x, y + 1, x, y); }
  const out = []; for (const [k0] of next) { while (next.get(k0)?.length) { let x = k0 % (W + 1), y = Math.floor(k0 / (W + 1)); const pts = [], x0 = x, y0 = y; do { const a = next.get(key(x, y)); if (!a?.length) break; pts.push([x, y]); [x, y] = a.pop(); } while (x !== x0 || y !== y0); if (pts.length < 8) continue; const s = simplify(pts, eps); if (s.length < 3) continue; out.push({ closed: true, pts: s.map((p, i) => { const a = s[(i + s.length - 1) % s.length], c = s[(i + 1) % s.length], X = p[0] + b.x - 1, Y = p[1] + b.y - 1, la = Math.hypot(p[0] - a[0], p[1] - a[1]), lc = Math.hypot(c[0] - p[0], c[1] - p[1]), dot = ((p[0] - a[0]) * (c[0] - p[0]) + (p[1] - a[1]) * (c[1] - p[1])) / (la * lc || 1); if (dot < .55) return [X, Y, X, Y, X, Y]; const tx = (c[0] - a[0]) / (la + lc), ty = (c[1] - a[1]) / (la + lc); return [X, Y, X - tx * la / 3, Y - ty * la / 3, X + tx * lc / 3, Y + ty * lc / 3]; }) }); } }
  return out;
}
function simplify(p, eps) { const n = p.length, far = p.reduce((m, q, i) => { const e = Math.hypot(q[0] - p[0][0], q[1] - p[0][1]); return e > m[0] ? [e, i] : m; }, [0, 0])[1], keep = new Uint8Array(n + 1), P = [...p, p[0]]; keep[0] = keep[far] = keep[n] = 1; const st = [[0, far], [far, n]]; while (st.length) { const [a, b] = st.pop(); let m = 0, k = 0; const dx = P[b][0] - P[a][0], dy = P[b][1] - P[a][1], L = Math.hypot(dx, dy) || 1; for (let i = a + 1; i < b; i++) { const e = Math.abs((P[i][0] - P[a][0]) * dy - (P[i][1] - P[a][1]) * dx) / L; if (e > m) { m = e; k = i; } } if (m > eps) { keep[k] = 1; st.push([a, k], [k, b]); } } return p.filter((_, i) => keep[i]); }
