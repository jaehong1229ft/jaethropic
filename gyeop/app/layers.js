// 레이어 단위 작업: 옮기기, 변형, 라이브 필터 다시 계산, 픽셀로 바꾸기, 합치기.
// 모두 새 레이어를 돌려주고 원래 레이어는 건드리지 않는다.

import { Raster, interRect, unionRect, growRect, outRect } from './engine/tiles.js';
import { M3 } from './engine/gl.js';
import { makeLayer, makeMask, uid, walk } from './engine/doc.js';
import { redraw, transformVector } from './engine/vector.js';
import { FILTERS } from './engine/filters.js';

export const liveFilters = L => (L.filters || []).filter(f => f.on !== false);
export const isPixels = L => L.type === 'raster';
export const hasPixels = L => ['raster', 'text', 'shape', 'smart'].includes(L.type);

/** 글자·모양·원본 유지 레이어의 보이는 픽셀을 원본에서 다시 만든다 */
export function rebuild(L, ops, doc) {
  if (L.type === 'text' || L.type === 'shape') { L = redraw(L, ops); if (!liveFilters(L).length) return L; const o = runFilters(L, ops, doc); return { ...L, r: o }; }
  if (L.type !== 'smart') return L;
  const s = L.smart, M = s.M || s.H;
  if (!liveFilters(L).length) return { ...L, x: 0, y: 0, r: s.src, smart: { src: s.src, M, H: M } };
  const t = ops.transform(L.id + ':s', s.src, 0, 0, M, { clip: growRect({ x: 0, y: 0, w: doc.w, h: doc.h }, 400) }), base = { ...L, x: 0, y: 0, r: t.x || t.y ? t.r.shifted(t.x, t.y) : t.r, smart: undefined };
  ops.g.drop(L.id + ':s'); return { ...L, x: 0, y: 0, r: runFilters(base, ops, doc), smart: { src: s.src, M, H: M3.id() } };
}
function runFilters(L, ops, doc) {
  let r = L.r, i = 0;
  for (const f of liveFilters(L)) { const id = `${L.id}:f${i++}`, t = { ...L, id, type: 'raster', r, mask: null, fx: null, smart: undefined, filters: null, T: null }, res = ops.filter(t, f.id, f.params, { doc }); r = ops.bake(t, res); ops.g.drop(id); }
  return r;
}
export function addFilter(L, f, ops, doc) {
  if (L.type === 'raster') L = toSmart([L], ops, doc);
  return rebuild({ ...L, filters: [...(L.filters || []), { on: true, ...f, key: uid('F') }] }, ops, doc);
}

/** 레이어(들)를 원본 유지 레이어로. 여러 개나 그룹이면 합친 그림이 원본이 된다 */
export function toSmart(list, ops, doc) {
  const L = list[0];
  if (list.length === 1 && L.type === 'smart') return L;
  if (list.length === 1 && hasPixels(L)) { const src = L.x || L.y ? L.r.shifted(L.x, L.y) : L.r; return { ...L, type: 'smart', x: 0, y: 0, r: src, smart: { src, M: M3.id(), H: M3.id() }, text: undefined, shape: undefined, filters: undefined }; }
  const plain = list.length === 1 ? [{ ...L, vis: true, op: 1, fill: 1, mode: L.type === 'group' ? 'pass' : 'normal', clip: false, mask: null, fx: null }] : list, r = bakeList(plain, ops, doc);
  const keep = list.length === 1 ? { name: L.name, op: L.op, fill: L.fill, mode: L.mode === 'pass' ? 'normal' : L.mode, clip: L.clip, mask: L.mask, fx: L.fx, by: L.by, tag: L.tag } : { name: list.at(-1).name };
  return makeLayer('smart', { ...keep, r, smart: { src: r, M: M3.id(), H: M3.id() } });
}
/** 보이는 그대로 한 장의 픽셀로 */
export function bakeList(list, ops, doc) {
  const D = { x: 0, y: 0, w: doc.w, h: doc.h }; let b = null; for (const { layer: L } of walk(list)) { if (L.type === 'fill') b = unionRect(b, D); else { const q = L.type === 'group' ? null : ops.c.bounds(L); if (q) b = unionRect(b, L.fx?.length ? growRect(q, fxRoom(L.fx)) : q); } }
  b = b && interRect(outRect(b), growRect(D, 2000)); return b ? ops.flatten(list, b) : new Raster(4);
}
export const fxRoom = fx => (fx || []).reduce((m, f) => Math.max(m, (f.size || 0) * 1.6 + (f.dist || 0) + 4), 0);
/** 픽셀 레이어로 바꾼다(글자·모양·원본 유지·칠). 효과와 마스크는 그대로 둔다 */
export function toRaster(L, ops, doc) {
  if (L.type === 'raster') return L; const keep = { text: undefined, shape: undefined, smart: undefined, filters: undefined, fillDef: undefined };
  if (L.type === 'text' || L.type === 'shape') return { ...L, ...keep, type: 'raster' };
  const r = bakeList([{ ...L, vis: true, op: 1, fill: 1, mode: L.type === 'group' ? 'pass' : 'normal', clip: false, mask: null, fx: null }], ops, doc);
  return { ...L, ...keep, kids: undefined, type: 'raster', x: 0, y: 0, r, mode: L.mode === 'pass' ? 'normal' : L.mode };
}

/* ---------- 옮기기와 변형 ---------- */
const moveMask = (L, dx, dy) => L.mask && L.mask.link ? { ...L.mask, x: L.mask.x + dx, y: L.mask.y + dy } : L.mask;
export function moveLayer(L, dx, dy) {
  dx = Math.round(dx); dy = Math.round(dy); if (!dx && !dy) return L; const n = { ...L, mask: moveMask(L, dx, dy) };
  if (L.type === 'group') n.kids = L.kids.map(k => moveLayer(k, dx, dy));
  else if (L.type === 'smart') { const T = M3.move(dx, dy); if (M3.isMove(L.smart.H) && L.r !== L.smart.src) { n.x = L.x + dx; n.y = L.y + dy; n.smart = { ...L.smart, M: M3.mul(T, L.smart.M || L.smart.H), H: M3.move(n.x, n.y) }; } else n.smart = { ...L.smart, M: M3.mul(T, L.smart.M || L.smart.H), H: M3.mul(T, L.smart.H) }; }
  else if (L.type === 'fill') { if (L.fillDef.kind === 'gradient') n.fillDef = { ...L.fillDef, p0: [L.fillDef.p0[0] + dx, L.fillDef.p0[1] + dy], p1: [L.fillDef.p1[0] + dx, L.fillDef.p1[1] + dy] }; }
  else if (L.type !== 'adjust') { n.x = L.x + dx; n.y = L.y + dy; }
  return n;
}
export function transformLayer(L, T, ops, doc, o = {}) {
  if (M3.isMove(T) && Math.abs(T[2] - Math.round(T[2])) < 1e-6 && Math.abs(T[5] - Math.round(T[5])) < 1e-6) return moveLayer(L, T[2], T[5]);
  const clip = growRect({ x: 0, y: 0, w: doc.w, h: doc.h }, Math.max(doc.w, doc.h)), opt = { clip, ...o }; let n = { ...L };
  if (L.mask && (L.mask.link || o.all)) { const m = ops.transform(L.id + ':mt', L.mask.r, L.mask.x, L.mask.y, T, opt); ops.g.drop(L.id + ':mt'); n.mask = { ...L.mask, r: m.r, x: m.x, y: m.y }; }
  if (L.type === 'group') n.kids = L.kids.map(k => transformLayer(k, T, ops, doc, o));
  else if (L.type === 'raster') { const q = ops.transform(L.id, L.r, L.x, L.y, T, opt); n = { ...n, r: q.r, x: q.x, y: q.y }; }
  else if (L.type === 'text' || L.type === 'shape') { const v = transformVector({ ...n, filters: null }, T, ops); if (v) n = rebuild({ ...v, filters: L.filters }, ops, doc); else { const q = ops.transform(L.id, L.r, L.x, L.y, T, opt); n = { ...toRaster(n, ops, doc), r: q.r, x: q.x, y: q.y }; } }
  else if (L.type === 'smart') n = rebuild({ ...n, smart: { ...L.smart, M: M3.mul(T, L.smart.M || L.smart.H) } }, ops, doc);
  else if (L.type === 'fill' && L.fillDef.kind === 'gradient') n.fillDef = { ...L.fillDef, p0: M3.at(T, ...L.fillDef.p0).slice(0, 2), p1: M3.at(T, ...L.fillDef.p1).slice(0, 2) };
  return n;
}
/** 문서 전체 크기 바꾸기: 한 레이어를 가로 sx, 세로 sy배로 */
export function scaleLayer(L, sx, sy, ops, doc, kind) {
  const S = M3.scale(sx, sy), n = { ...L };
  if (L.mask) { const m = ops.resize(L.id + ':m', L.mask.r, L.mask.x, L.mask.y, sx, sy, kind); n.mask = { ...L.mask, r: m.r, x: m.x, y: m.y }; }
  if (L.fx) n.fx = L.fx.map(f => ({ ...f, ...(f.size != null ? { size: f.size * sx } : {}), ...(f.dist != null ? { dist: f.dist * sx } : {}) }));
  if (L.type === 'group') n.kids = L.kids.map(k => scaleLayer(k, sx, sy, ops, doc, kind));
  else if (L.type === 'raster') { const q = ops.resize(L.id, L.r, L.x, L.y, sx, sy, kind); n.r = q.r; n.x = q.x; n.y = q.y; }
  else if (L.type === 'adjust') { /* 크기와 상관없다 */ }
  else { const mask = n.mask; const t = transformLayer({ ...n, mask: null, filters: n.filters?.map(f => ({ ...f, params: scaleParams(f, sx) })) }, S, ops, doc); return { ...t, mask }; }
  return n;
}
function scaleParams(f, k) { const p = { ...f.params }; for (const d of FILTERS[f.id]?.params || []) if (d.unit === 'px' && p[d.key] != null) p[d.key] = Math.max(d.min, Math.min(d.max, p[d.key] * k)); return p; }
/** 새 캔버스 밖의 픽셀을 버린다 */
export function trimLayer(L, R) {
  const n = { ...L }; if (L.kids) n.kids = L.kids.map(k => trimLayer(k, R));
  if (L.type === 'raster') n.r = L.r.cropped(R.x - L.x, R.y - L.y, R.w, R.h);
  return n;
}

/* ---------- 마스크 ---------- */
export const maskFromSel = (sel, invert = false) => { if (!sel) return makeMask(new Raster(1, invert ? 0 : 255)); if (!invert) return makeMask(sel.r.fill === 0 ? sel.r : sel.r); const r = new Raster(1, 255), b = sel.b, d = sel.r.read(b.x, b.y, b.w, b.h); for (let i = 0; i < d.length; i++) d[i] = 255 - d[i]; return makeMask(r.withRegion(b.x, b.y, b.w, b.h, d)); };
/** 마스크를 투명도에 굽는다 */
export function applyMask(L, ops, doc) {
  const base = toRaster({ ...L, mask: null }, ops, doc), b = base.r.bounds(); if (!L.mask || !b) return { ...base, mask: null };
  const d = base.r.read(b.x, b.y, b.w, b.h), m = L.mask.r.read(b.x + base.x - L.mask.x, b.y + base.y - L.mask.y, b.w, b.h), k = L.mask.density ?? 1; for (let i = 0; i < m.length; i++) d[i * 4 + 3] *= 1 - (1 - m[i] / 255) * k;
  return { ...base, mask: null, r: base.r.withRegion(b.x, b.y, b.w, b.h, d) };
}
/** 선택 영역만 남기거나(keep) 지운 픽셀 */
export function maskPixels(r, x, y, sel, keep = true) {
  const b = r.bounds(); if (!b) return r;
  const R = keep ? interRect({ x: b.x + x, y: b.y + y, w: b.w, h: b.h }, sel.b) : interRect({ x: b.x + x, y: b.y + y, w: b.w, h: b.h }, sel.b);
  if (!R) return keep ? new Raster(4) : r;
  const d = r.read(R.x - x, R.y - y, R.w, R.h), s = sel.r.read(R.x, R.y, R.w, R.h);
  for (let i = 0; i < s.length; i++) d[i * 4 + 3] = Math.round(d[i * 4 + 3] * (keep ? s[i] : 255 - s[i]) / 255);
  if (keep) return Raster.fromData(d, R.w, R.h, 4, R.x - x, R.y - y);
  return r.withRegion(R.x - x, R.y - y, R.w, R.h, d);
}
export function cloneLayer(L, by) { const n = { ...L, id: uid(), ...(by ? { by } : {}) }; if (L.kids) n.kids = L.kids.map(k => cloneLayer(k, by)); return n; }
