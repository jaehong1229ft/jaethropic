import { test, eq, ok, near, run } from './harness.js';
import { Raster, RasterEdit, TS } from '/app/engine/tiles.js';
import { Doc, makeLayer, makeMask, insertAbove, removeLayers, updateLayer, findLayer } from '/app/engine/doc.js';
import { MODE_IDS, compositePixel } from '/app/engine/blend.js';
import { Compositor } from '/app/engine/render.js';
import { M3 } from '/app/engine/gl.js';
import { curveFn } from '/app/engine/adjust.js';
import { Stroke, Smudge, blurAux } from '/app/engine/paint.js';
import * as S from '/app/engine/select.js';
import { Ops, bezierPatch, patchPoints, namedWarp, WARPS, Field } from '/app/engine/ops.js';
import { FILTERS, filterDefaults } from '/app/engine/filters.js';
import { ADJUSTMENTS } from '/app/engine/adjust.js';
import { synthesize, membrane } from '/app/workers/heal.js';
import * as V from '/app/engine/vector.js';
import * as IO from '/app/engine/io.js';
import { readPsd, writePsd } from '/app/engine/psd.js';

const C = new Compositor(document.getElementById('c')), O = new Ops(C);
const fill = (w, h, rgba, x = 0, y = 0) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < d.length; i += 4) d.set(rgba, i);
  return Raster.fromData(d, w, h, 4, x, y);
};
const L = (rgba, p = {}, w = 32, h = 32) => makeLayer('raster', { r: fill(w, h, rgba), ...p });
const at = (layers, x, y, w = 32, h = 32) => { const o = C.pixels(layers, { x: 0, y: 0, w, h }); const i = (y * w + x) * 4; return [...o.data.subarray(i, i + 4)]; };

test('타일: 읽고 쓰기, 음수 좌표', () => {
  const d = new Uint8ClampedArray(300 * 10 * 4).map((_, i) => i % 251 || 1);
  const r = Raster.fromData(d, 300, 10, 4, -20, 250);
  eq([...r.read(-20, 250, 300, 10)], [...d]);
  eq(r.bounds(), { x: -20, y: 250, w: 300, h: 10 });
  eq(r.pixel(-21, 250), [0, 0, 0, 0]);
  const s = r.shifted(7, -3); eq(s.bounds(), { x: -13, y: 247, w: 300, h: 10 });
  eq([...s.read(-13, 247, 300, 10)], [...d]);
});
test('타일: 붓질은 건드린 타일만 복사', () => {
  const r = fill(600, 600, [1, 2, 3, 255]), e = new RasterEdit(r);
  e.tile(0, 0).d[0] = 99;
  const n = e.commit();
  ok(n.map.get([...r.map.keys()][1]) === r.map.get([...r.map.keys()][1]));
  eq(r.pixel(0, 0)[0], 1); eq(n.pixel(0, 0)[0], 99);
});
test('마스크: 한 값 타일은 공유하고 기본값이면 저장 안 함', () => {
  const m = new Raster(1, 255).withRegion(0, 0, TS, TS, new Uint8ClampedArray(TS * TS).fill(255));
  eq(m.map.size, 0);
  const z = m.withRegion(0, 0, TS * 2, TS, new Uint8ClampedArray(TS * TS * 2)); eq(z.map.size, 2);
  ok([...z.map.values()][0] === [...z.map.values()][1]);
});
test('문서: 되돌리기, 다시, 합치기', () => {
  const a = L([255, 0, 0, 255]), d = new Doc({ w: 32, h: 32, layers: [a] });
  d.push('이동', { layers: updateLayer(d.state.layers, a.id, { x: 5 }) }, { merge: 'mv' });
  d.push('이동', { layers: updateLayer(d.state.layers, a.id, { x: 9 }) }, { merge: 'mv' });
  eq(d.history.length, 2); eq(d.layer(a.id).x, 9);
  d.undo(); eq(d.layer(a.id).x, 0); d.redo(); eq(d.layer(a.id).x, 9);
  const b = L([0, 0, 255, 255]); d.push('추가', { layers: insertAbove(d.state.layers, a.id, b) });
  eq(d.state.layers.map(l => l.id), [a.id, b.id]);
  eq(removeLayers(d.state.layers, [a.id]).length, 1);
});

test('합성: 27가지 혼합 모드가 JS 수식과 같다', () => {
  // 수식은 불투명 색끼리 엄격하게 비교한다. 반투명 색은 8비트 반올림이 끼므로 알파를 곱한 값(실제로 보이는 값)으로 비교하고,
  // 기울기가 1/s배로 가파른 모드는 그 반올림이 크게 보여 반투명 비교에서 뺀다.
  const cols = [[200, 60, 30, 255], [30, 120, 220, 255], [128, 128, 128, 255], [250, 250, 5, 160], [10, 240, 90, 90]];
  const steep = ['hardMix', 'darkerColor', 'lighterColor', 'colorDodge', 'colorBurn', 'vividLight', 'divide'];
  for (const mode of MODE_IDS) {
    if (mode === 'dissolve') continue;
    for (const b of cols) for (const s of cols) {
      const clear = b[3] < 255 || s[3] < 255;
      if (clear && steep.includes(mode)) continue;
      const got = at([L(b, {}, 4, 4), L(s, { mode, op: .8 }, 4, 4)], 1, 1, 4, 4).map(v => v / 255);
      const want = compositePixel(mode, b.map(v => v / 255), s.map(v => v / 255), .8);
      const pm = c => [c[0] * c[3], c[1] * c[3], c[2] * c[3], c[3]];
      near(pm(got), pm(want), clear ? .012 : .006, `${mode} ${b} + ${s}:`);
    }
  }
});
test('합성: 불투명 사진 한 장은 값이 그대로', () => {
  const d = new Uint8ClampedArray(64 * 64 * 4); for (let i = 0; i < d.length; i++) d[i] = i % 4 === 3 ? 255 : (i * 7919) & 255;
  eq([...C.pixels([makeLayer('raster', { r: Raster.fromData(d, 64, 64) })], { x: 0, y: 0, w: 64, h: 64 }).data], [...d]);
});
test('마스크, 불투명도, 칠 불투명도', () => {
  const m = new Uint8ClampedArray(32 * 32); for (let i = 0; i < 32 * 32; i++) m[i] = i % 32 < 16 ? 255 : 0;
  const l = L([255, 0, 0, 255], { mask: makeMask(Raster.fromData(m, 32, 32, 1)) });
  eq(at([L([0, 0, 255, 255]), l], 4, 4), [255, 0, 0, 255]); eq(at([L([0, 0, 255, 255]), l], 20, 4), [0, 0, 255, 255]);
  near(at([L([0, 0, 255, 255]), { ...l, op: .5, fill: .5 }], 4, 4), [64, 0, 191, 255], 1);
  near(at([L([0, 0, 255, 255]), { ...l, mask: { ...l.mask, density: .5 } }], 20, 4), [128, 0, 128, 255], 1);
});
test('클리핑: 아래 레이어 모양 안에서만 보인다', () => {
  const base = makeLayer('raster', { r: fill(10, 10, [0, 255, 0, 255]) }), top = L([255, 0, 0, 255], { clip: true });
  eq(at([base, top], 5, 5), [255, 0, 0, 255]); eq(at([base, top], 20, 20), [0, 0, 0, 0]);
  eq(at([{ ...base, vis: false }, top], 5, 5), [0, 0, 0, 0]);
});
test('그룹: 통과와 분리', () => {
  const back = L([100, 100, 100, 255]), k = L([128, 128, 128, 255], { mode: 'multiply' });
  near(at([back, makeLayer('group', { kids: [k] })], 3, 3), [50, 50, 50, 255], 1);
  near(at([back, makeLayer('group', { kids: [k], mode: 'normal' })], 3, 3), [128, 128, 128, 255], 1);
  near(at([back, makeLayer('group', { kids: [k], op: .5 })], 3, 3), [75, 75, 75, 255], 1);
});
test('조정 레이어: 곡선, 반전, 채도, 마스크', () => {
  const p = L([200, 100, 50, 255]);
  eq(at([p, makeLayer('adjust', { adj: { type: 'invert', params: {} } })], 1, 1), [55, 155, 205, 255]);
  near(at([p, makeLayer('adjust', { adj: { type: 'vibrance', params: { saturation: -100 } } })], 1, 1), [125, 125, 125, 255], 1);
  const id = { rgb: [[0, 0], [255, 255]] };
  near(at([p, makeLayer('adjust', { adj: { type: 'curves', params: id } })], 1, 1), [200, 100, 50, 255], 0);
  for (const type of ['light', 'brightness', 'levels', 'exposure', 'hue', 'balance', 'mixer', 'selective', 'photo'])
    near(at([p, makeLayer('adjust', { adj: { type, params: type === 'photo' ? { density: 0 } : {} } })], 1, 1), [200, 100, 50, 255], 1, type + ' 기본값은 변화 없음:');
  near(at([p, makeLayer('adjust', { adj: { type: 'hue', params: { master: [120, 0, 0] } } })], 1, 1), [50, 200, 100, 255], 1);
  near(at([p, makeLayer('adjust', { adj: { type: 'levels', params: { rgb: [50, 1, 200, 0, 255] } } })], 1, 1), [255, 85, 0, 255], 1);
  near(at([p, makeLayer('adjust', { adj: { type: 'threshold', params: { level: 128 } } })], 1, 1), [0, 0, 0, 255], 0);
});
test('곡선: 점을 지나고 튀지 않는다', () => {
  const f = curveFn([[0, 0], [64, 40], [128, 200], [255, 255]]);
  near([f(64), f(128)], [40, 200], .001);
  let p = -1; for (let x = 0; x <= 255; x++) { const v = f(x); ok(v >= p - 1e-9 && v <= 255); p = v; }
});
test('효과: 획, 그림자, 색 덧칠', () => {
  const box = makeLayer('raster', { r: fill(10, 10, [0, 255, 0, 255], 11, 11) });
  const st = { ...box, fx: [{ type: 'stroke', on: true, size: 3, pos: 'out', color: '#ff0000', op: 1, mode: 'normal' }] };
  eq(at([st], 9, 15), [255, 0, 0, 255]); eq(at([st], 15, 15), [0, 255, 0, 255]); eq(at([st], 5, 15), [0, 0, 0, 0]);
  const inn = { ...box, fx: [{ type: 'stroke', on: true, size: 2, pos: 'in', color: '#ff0000', op: 1, mode: 'normal' }] };
  eq(at([inn], 11, 15), [255, 0, 0, 255]); eq(at([inn], 14, 15), [0, 255, 0, 255]); eq(at([inn], 10, 15), [0, 0, 0, 0]);
  const sh = { ...box, fx: [{ type: 'shadow', on: true, size: 0, dist: 5, angle: 180, spread: 0, color: '#000000', op: 1, mode: 'normal' }] };
  eq(at([sh], 23, 15), [0, 0, 0, 255]); eq(at([sh], 8, 15), [0, 0, 0, 0]);
  eq(at([{ ...box, fx: [{ type: 'overlay', on: true, color: '#0000ff', op: 1, mode: 'normal' }] }], 15, 15), [0, 0, 255, 255]);
  const soft = { ...box, fx: [{ type: 'shadow', on: true, size: 8, dist: 0, angle: 90, color: '#000000', op: 1, mode: 'normal' }] };
  const v = at([soft], 8, 15)[3]; ok(v > 10 && v < 150, '번진 그림자 ' + v);
});
test('칠 레이어: 단색과 그라데이션', () => {
  const g = makeLayer('fill', { fillDef: { kind: 'gradient', style: 'linear', stops: [[0, '#000000'], [1, '#ffffff']], p0: [0, 0], p1: [32, 0] } });
  const a = at([g], 0, 4)[0], b = at([g], 16, 4)[0], c = at([g], 31, 4)[0]; ok(a < 8 && Math.abs(b - 131) < 6 && c > 246, [a, b, c].join());
  eq(at([makeLayer('fill', { fillDef: { kind: 'solid', color: '#102030' } })], 3, 3), [16, 32, 48, 255]);
});
test('변형: 이동, 회전, 확대', () => {
  const box = makeLayer('raster', { r: fill(8, 8, [255, 0, 0, 255]) });
  eq(at([{ ...box, T: M3.move(10, 4) }], 12, 6), [255, 0, 0, 255]); eq(at([{ ...box, T: M3.move(10, 4) }], 5, 5), [0, 0, 0, 0]);
  near(at([{ ...box, T: M3.scale(3) }], 20, 20), [255, 0, 0, 255], 1);
  near(at([{ ...box, T: M3.about(M3.rot(Math.PI / 4), 4, 4) }], 4, 4), [255, 0, 0, 255], 1);
  const q = M3.quad({ x: 0, y: 0, w: 8, h: 8 }, [[0, 0], [20, 5], [20, 25], [0, 30]]); near(M3.at(q, 8, 8), [20, 25], 1e-6);
});
test('축소 보기와 부분 합성이 어긋나지 않는다', () => {
  const layers = [L([10, 20, 30, 255], {}, 300, 300), L([200, 100, 0, 128], { x: 40, y: 40 }, 100, 100)];
  const s = C.pixels(layers, { x: 0, y: 0, w: 300, h: 300 }, .5); eq([s.w, s.h], [150, 150]);
  const i = (45 * 150 + 45) * 4; near([...s.data.subarray(i, i + 4)], [105, 60, 15, 255], 2);
});

const px = (r, x, y) => r.pixel(x, y);
test('붓: 불투명도는 겹쳐도 넘지 않고, 흐름은 쌓인다', () => {
  const base = fill(200, 60, [255, 255, 255, 255]);
  const go = b => { const s = new Stroke({ base, brush: { size: 30, hard: 1, smooth: 0, pSize: false, ...b }, color: [0, 0, 0] }); s.start(20, 30); s.to(150, 30); s.to(20, 30); s.to(150, 30); return s.end(); };
  near(px(go({ op: .5 }), 80, 30), [128, 128, 128, 255], 1);
  const f = px(go({ flow: .1 }), 80, 30)[0]; ok(f < 90, '흐름이 쌓여야 한다 ' + f);
  eq(px(go({}), 80, 55), [255, 255, 255, 255]); eq(px(base, 80, 30), [255, 255, 255, 255]);
});
test('붓: 빈 레이어, 지우개, 투명 잠금, 선택 영역', () => {
  const e = new Raster(4), s = new Stroke({ base: e, brush: { size: 20, hard: 1, smooth: 0 }, color: [255, 0, 0] });
  const area = s.start(50, 50); ok(area.x <= 40 && area.x + area.w >= 60);
  const r = s.end(); eq(px(r, 50, 50), [255, 0, 0, 255]); eq(px(r, 70, 50), [0, 0, 0, 0]);
  const er = new Stroke({ base: r, kind: 'erase', brush: { size: 6, hard: 1, smooth: 0 } }); er.start(50, 50); eq(px(er.end(), 50, 50), [0, 0, 0, 0]);
  const lk = new Stroke({ base: r, lockAlpha: true, brush: { size: 80, hard: 1, smooth: 0 }, color: [0, 0, 255] }); lk.start(50, 50); const q = lk.end(); eq(px(q, 50, 50), [0, 0, 255, 255]); eq(px(q, 70, 50)[3], 0);
  const sel = S.selRect(200, 200, { x: 0, y: 0, w: 50, h: 200 });
  const se = new Stroke({ base: e, sel, brush: { size: 20, hard: 1, smooth: 0 }, color: [255, 0, 0] }); se.start(50, 50); const t = se.end(); eq(px(t, 47, 50), [255, 0, 0, 255]); eq(px(t, 53, 50), [0, 0, 0, 0]);
});
test('붓: 레이어가 옮겨져 있어도 문서 좌표에 칠한다', () => {
  const s = new Stroke({ base: new Raster(4), ox: 100, oy: -30, brush: { size: 10, hard: 1, smooth: 0 }, color: [9, 9, 9] }); s.start(120, 20);
  eq(px(s.end(), 20, 50), [9, 9, 9, 255]);
});
test('붓: 복제, 닷지, 번, 흐림, 손가락', () => {
  const d = new Uint8ClampedArray(200 * 100 * 4); for (let i = 0; i < 200 * 100; i++) d.set((i % 200) < 100 ? [200, 40, 40, 255] : [40, 40, 200, 255], i * 4);
  const base = Raster.fromData(d, 200, 100), b = { size: 20, hard: 1, smooth: 0, pSize: false };
  const cl = new Stroke({ base, kind: 'clone', brush: b, aux: (x, y, n) => base.read(x + 100, y, n, n) }); cl.start(50, 50); eq(px(cl.end(), 50, 50), [40, 40, 200, 255]);
  const run = (kind, o = {}) => { const s = new Stroke({ base, kind, brush: b, ...o }); s.start(50, 50); return px(s.end(), 50, 50); };
  ok(run('dodge')[1] > 40 && run('burn')[0] < 200); ok(run('sponge', { range: 'less' })[0] < 200);
  const bl = new Stroke({ base, kind: 'blur', amount: 1, brush: b, aux: blurAux(base, 4) }); bl.start(100, 50); const v = px(bl.end(), 100, 50); ok(v[0] > 80 && v[0] < 160, v.join());
  const sm = new Smudge({ base, brush: { size: 20, hard: .5 }, strength: .8 }); sm.start(90, 50); sm.to(112, 50); const w = px(sm.end(), 108, 50); ok(w[0] > 80, w.join());
});
test('선택: 사각형, 타원, 합치기, 반전', () => {
  const a = S.selRect(100, 100, { x: 10, y: 10, w: 40, h: 40 }), b = S.selEllipse(100, 100, { x: 30, y: 30, w: 40, h: 40 });
  eq(a.b, { x: 10, y: 10, w: 40, h: 40 }); eq(px(b.r, 50, 50), 255); eq(px(b.r, 31, 31), 0);
  eq(S.combine(a, b, 'add').b, { x: 10, y: 10, w: 60, h: 60 }); eq(px(S.combine(a, b, 'sub').r, 45, 45), 0); eq(px(S.combine(a, b, 'inter').r, 12, 12), 0);
  const i = S.invertSel(a, 100, 100); eq(px(i.r, 20, 20), 0); eq(px(i.r, 80, 80), 255); eq(S.combine(a, a, 'sub'), null);
});
test('선택: 넓히기, 좁히기, 흐리기', () => {
  const a = S.selRect(200, 200, { x: 50, y: 50, w: 100, h: 100 });
  eq(S.resizeSel(a, 10, 200, 200).b, { x: 40, y: 40, w: 120, h: 120 }); eq(S.resizeSel(a, -10, 200, 200).b, { x: 60, y: 60, w: 80, h: 80 });
  near(px(S.feather(a, 8, 200, 200).r, 50, 100), 128, 12); eq(S.resizeSel(a, -60, 200, 200), null);
});
test('마법봉과 색 범위', () => {
  const d = new Uint8ClampedArray(100 * 100 * 4); for (let y = 0; y < 100; y++) for (let x = 0; x < 100; x++) d.set(((x < 30 || x > 70) ? [10, 200, 10, 255] : [200, 200, 200, 255]), (y * 100 + x) * 4);
  const m = S.wand(d, 100, 100, 5, 5, 20), n = S.wand(d, 100, 100, 5, 5, 20, false); eq([m[505], m[590]], [255, 0]); eq([n[505], n[590]], [255, 255]);
  const c = S.colorRange(d, 100, 100, [[10, 200, 10]], 40); eq([c[505], c[550]], [255, 0]);
  const g = S.growFrom(d, 100, 100, 15, 50, 6); eq(g.d[(50 - g.y) * g.w + 15 - g.x], 255); ok(g.x + g.w <= 32 || !g.d[(50 - g.y) * g.w + Math.min(g.w - 1, 40 - g.x)]);
});
/* ---------- 필터, 변형, 복원 ---------- */
const pic = (w = 96, h = 64) => {         // 매끈한 색 변화 + 네모 + 원이 있는 시험 그림
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; let c = [40 + x * 1.6, 90 + y * 1.8, 200 - x];
    if (x > 20 && x < 44 && y > 14 && y < 40) c = [230, 210, 60]; if ((x - 68) ** 2 + (y - 34) ** 2 < 190) c = [200, 40, 70];
    d.set([...c, 255], i);
  }
  return makeLayer('raster', { r: Raster.fromData(d, w, h) });
};
const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) n += Math.abs(a[i] - b[i]); return n / a.length; };

test('필터: 전부 실행되고, 불투명한 사진은 불투명하게 남는다', () => {
  const l = pic(), doc = { w: 96, h: 64 }, a = l.r.read(0, 0, 96, 64), same = [];
  for (const id in FILTERS) {
    const res = O.filter(l, id, {}, { doc }), r = O.bake(l, res), b = r.read(0, 0, 96, 64);
    let hole = 0; for (let i = 3; i < b.length; i += 4) if (b[i] < 254) hole++;
    if (hole && !['twirl', 'bulge', 'ripple', 'polar', 'barrel', 'chroma'].includes(id)) throw new Error(`${id}: 투명해진 픽셀 ${hole}개`);
    if (diff(a, b) < .05) same.push(id);
  }
  eq(same, ['barrel'], '기본값에서 아무 변화가 없는 필터');
});
test('필터: 선택 영역 안쪽만, 투명 잠금, 옮겨진 레이어', () => {
  const doc = { w: 96, h: 64 }, l = pic(), sel = S.selRect(96, 64, { x: 10, y: 10, w: 40, h: 30 }), a = l.r.read(0, 0, 96, 64);
  const r = O.bake(l, O.filter(l, 'mosaic', { size: 8 }, { doc, sel })), b = r.read(0, 0, 96, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 96; x++) if (x < 10 || x >= 50 || y < 10 || y >= 40) { const i = (y * 96 + x) * 4; if (a[i] !== b[i]) throw new Error('선택 밖이 바뀜 ' + [x, y]); }
  ok(diff(a, b) > .3);
  const s = makeLayer('raster', { r: fill(20, 20, [255, 0, 0, 255]), x: 30, y: 20 });
  const g = O.bake(s, O.filter(s, 'gaussian', { radius: 4 }, { doc }));
  ok(g.bounds().w > 28, '흐림이 투명한 쪽으로 번져야 한다'); eq(g.pixel(10, 10)[0], 255);
  const k = O.bake(s, O.filter(s, 'gaussian', { radius: 4 }, { doc, keepAlpha: true })); eq(k.bounds(), { x: 0, y: 0, w: 20, h: 20 });
});
test('조정 직접 적용은 조정 레이어와 결과가 같다', () => {
  const l = pic(), doc = { w: 96, h: 64 };
  for (const id in ADJUSTMENTS) {
    const p = { brightness: 40, contrast: 20, exposure: .7, saturation: 30, shadows: 40, mr: 30, sb: -20, rgb: id === 'curves' ? [[0, 0], [100, 150], [255, 255]] : [20, 1.3, 230, 0, 255], master: [40, 20, 0], ev: .5, reds: id === 'selective' ? [30, 0, 0, 0] : 40 };
    const a = O.bake(l, O.adjust(l, id, p, { doc })).read(0, 0, 96, 64);
    const b = C.pixels([l, makeLayer('adjust', { adj: { type: id, params: p } })], { x: 0, y: 0, w: 96, h: 64 }).data;
    ok(diff(a, b) < .02, id);
  }
});
test('변형: 90도 회전은 픽셀을 그대로 옮기고, 되돌리면 원본과 같다', () => {
  const l = pic(), T = M3.about(M3.rot(Math.PI / 2), 48, 48), t = O.transform('t1', l.r, 0, 0, T, { resample: 'nearest' });
  eq(t.r.bounds(), { x: 32, y: 0, w: 64, h: 96 });
  const u = O.transform('t2', t.r, 0, 0, M3.about(M3.rot(-Math.PI / 2), 48, 48), { resample: 'nearest' });
  eq([...u.r.read(0, 0, 96, 64)], [...l.r.read(0, 0, 96, 64)]);
  const m = Raster.fromData(new Uint8ClampedArray(400).fill(200), 20, 20, 1, 5, 5);
  const n = O.transform('t3', m, 0, 0, M3.scale(2), {}); near(n.r.pixel(30, 30), 200, 1); eq(n.r.bounds().w >= 40, true);
});
test('크기 조절: 줄여도 평균색이 유지되고 키워도 튀지 않는다', () => {
  const w = 64, d = new Uint8ClampedArray(w * w * 4); for (let i = 0; i < w * w; i++) d.set((i % w + (i / w | 0)) % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255], i * 4);
  const r = Raster.fromData(d, w, w);
  for (const k of ['lanczos', 'bicubic', 'bilinear']) { const s = O.resize('rs', r, 0, 0, .25, .25, k); eq(s.r.bounds(), { x: 0, y: 0, w: 16, h: 16 }); near(s.r.pixel(8, 8), [127, 127, 127, 255], 6, k); }
  const f = O.resize('rs', fill(10, 10, [90, 120, 30, 255]), 0, 0, 3.3, 3.3); eq(f.r.pixel(5, 5), [90, 120, 30, 255]); eq(f.r.bounds().w, 33);
});
test('휘기: 가만히 두면 원본, 이름 붙은 모양은 전부 그려진다', () => {
  const l = pic(), b = { x: 0, y: 0, w: 96, h: 64 }, a = l.r.read(0, 0, 96, 64);
  const r = O.bake({ ...l, r: new Raster(4) }, O.warp(l, b, bezierPatch(patchPoints(b)))); ok(diff(a, r.read(0, 0, 96, 64)) < 2.2, '제자리 ' + diff(a, r.read(0, 0, 96, 64)));
  for (const [k] of WARPS) for (const bend of [.5, -.5]) { const q = O.bake({ ...l, r: new Raster(4) }, O.warp(l, b, namedWarp(k, b, bend))); ok(q.bounds()?.w > 40, k); }
});
test('픽셀유동화: 밀면 따라오고 복원하면 돌아온다', () => {
  const l = pic(), doc = { w: 96, h: 64 }, F = new Field(96, 64); let tex = null;
  for (let i = 0; i < 6; i++) F.dab('push', 32 + i * 2, 27, 16, 1, 2, 0);
  tex = C.g.field(tex, F.w, F.h, F.d);
  const r = O.bake(l, O.liquify(l, tex, { doc })); ok(r.pixel(47, 27)[0] > 180, '네모가 오른쪽으로 밀려야 한다 ' + r.pixel(47, 27));
  for (let i = 0; i < 60; i++) F.dab('restore', 40, 27, 60, 1);
  tex = C.g.field(tex, F.w, F.h, F.d); ok(diff(O.bake(l, O.liquify(l, tex, { doc })).read(0, 0, 96, 64), l.r.read(0, 0, 96, 64)) < 1.5);
  C.g.free(tex);
});
test('메우기: 무늬와 완만한 색을 잇는다', () => {
  const w = 120, h = 90, rgb = new Float32Array(w * h * 3), hole = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = (x >> 2) % 2 ? 180 : 90; rgb.set([v, v + y * .6, 60 + x * .5], (y * w + x) * 3); if ((x - 60) ** 2 + (y - 45) ** 2 < 300) hole[y * w + x] = 1; }
  const in_ = Float32Array.from(rgb); for (let i = 0; i < hole.length; i++) if (hole[i]) in_.fill(0, i * 3, i * 3 + 3);
  const out = synthesize(in_, hole, null, w, h); let e = 0, n = 0;
  for (let i = 0; i < hole.length; i++) if (hole[i]) { n++; for (let c = 0; c < 3; c++) e += Math.abs(out[i * 3 + c] - rgb[i * 3 + c]); }
  ok(e / n / 3 < 14, '평균 오차 ' + e / n / 3);
  const v = new Float32Array(400), m = new Uint8Array(400); for (let i = 0; i < 400; i++) { const x = i % 20; if (x === 0) v[i] = 0; else if (x === 19) v[i] = 19; else m[i] = 1; }
  membrane(v, m, 20, 20, 1); near(v[10 * 20 + 10], 10, .6);
});

/* ---------- 글자, 모양, 파일 ---------- */
test('글자: 정렬, 글상자 줄바꿈, 확대하면 글자 크기로 반영', () => {
  const T = p => makeLayer('text', { text: { ...V.TEXT_DEFAULT, str: '겹 Gyeop', size: 40, x: 100, y: 60, color: '#ff0000', ...p } });
  const a = V.redraw(T({}), O), b = a.r.bounds(); ok(b.x >= 98 && b.x < 110 && b.y > 10 && b.y < 40, JSON.stringify(b)); eq(a.r.pixel(b.x + 5, b.y + 20).slice(0, 3).every((v, i) => v === [255, 0, 0][i] || v === 0), true);
  const c = V.redraw(T({ align: 'center' }), O).r.bounds(); near(c.x + c.w / 2, 100, 4);
  const w = V.layoutText({ ...V.TEXT_DEFAULT, str: '사진을 편집하는 프로그램입니다 아주긴낱말이하나있다', size: 30, box: { w: 150, h: 300 } }); ok(w.rows.length >= 4 && w.rows.every(r => r.w <= 151), JSON.stringify(w.rows.map(r => [r.s, r.w])));
  const s = V.transformVector(a, M3.scale(2), O); near(s.text.size, 80, .001); near([s.text.x, s.text.y], [200, 120], .001); eq(s.text.m, [1, 0, 0, 1]);
  const r = V.transformVector(a, M3.about(M3.rot(Math.PI / 2), 100, 60), O); ok(r.r.bounds().h > r.r.bounds().w);
  ok(V.redraw(T({ warp: { style: 'arc', bend: .5 } }), O).r.bounds().h > b.h * 1.3); ok(V.redraw(T({ dir: 'v', str: '세로쓰기' }), O).r.bounds().h > 120);
});
test('글자: 치는 중인 한글도 완성형과 똑같이 놓인다', () => {
  // 첫 글자를 다시 모으는 동안에는 풀린 자모와 자리만 채우는 글자(U+2060)가 섞인다(app/ui/hangul.js의 join)
  const raw = '닭'.normalize('NFD') + '\u2060'; for (const dir of ['h', 'v']) for (const box of [null, { w: 200, h: 200 }]) { const L = s => { const t = { ...V.TEXT_DEFAULT, dir, box, str: s }, L = V.layoutText(t); return JSON.stringify([L.box, L.rows.length, V.caretAt(t, L, s.length)]); }; ok(L(raw + '과 값') === L('닭과 값'), `${dir} ${JSON.stringify(box)} ${L(raw + '과 값')} ${L('닭과 값')}`); }
});
test('모양: 네모, 원, 획 위치, 사용자 모양, 경로 문자열', () => {
  const sh = (paths, p = {}) => V.redraw(makeLayer('shape', { shape: { paths, fill: { kind: 'solid', color: '#3366cc' }, stroke: null, ...p } }), O).r;
  eq(sh(V.rectPath(10, 10, 40, 20)).bounds(), { x: 10, y: 10, w: 40, h: 20 }); eq(sh(V.rectPath(10, 10, 40, 20, 8)).pixel(10, 10)[3] < 40, true); eq(sh(V.ellipsePath(0, 0, 40, 40)).pixel(20, 20), [51, 102, 204, 255]);
  const st = pos => sh(V.rectPath(20, 20, 40, 40), { stroke: { color: '#ff0000', width: 10, pos } });
  eq(st('in').bounds(), { x: 20, y: 20, w: 40, h: 40 }); eq(st('out').bounds(), { x: 10, y: 10, w: 60, h: 60 }); eq(st('mid').bounds(), { x: 15, y: 15, w: 50, h: 50 }); eq(st('out').pixel(40, 40), [51, 102, 204, 255]); eq(st('out').pixel(12, 40), [255, 0, 0, 255]);
  for (const [id] of V.SHAPES) { const b = sh(V.customPath(id, 5, 5, 100, 80)).bounds(); near([b.x, b.y, b.w, b.h], [5, 5, 100, 80], 1.6, id); }
  eq(sh(V.customPath('ring', 0, 0, 100, 100)).pixel(50, 50)[3], 0);
  const q = V.parsePath('M10 10h20v20h-20z m30 0 a10 10 0 1 1 0 20 a10 10 0 1 1 0 -20z'); eq(q.length, 2); eq(q[0].closed, true); near(V.pathBounds(V.parsePath(V.toSvg(q))).w, V.pathBounds(q).w, .01);
});
test('그림 파일: PNG는 반투명까지 그대로, JPEG·WebP·TIFF·PDF', async () => {
  const w = 40, h = 30, d = new Uint8ClampedArray(w * h * 4).map((_, i) => i % 4 === 3 ? 40 + i % 200 : (i * 37) % 256);
  const p = await IO.encodeImage({ data: d, w, h }, 'png', { dpi: 300 }), r = await IO.decodeImage(p, 'a.png', C.g); eq([r.w, r.h, r.dpi], [w, h, 300]); eq([...r.data], [...d]);
  const o = d.map((v, i) => i % 4 === 3 ? 255 : 100 + (i >> 4) % 60);
  for (const k of ['jpeg', 'webp']) { const e = await IO.encodeImage({ data: o, w, h }, k, { quality: .95, dpi: 150 }), q = await IO.decodeImage(e, 'a.' + k, C.g); eq([q.w, q.h], [w, h]); ok(diff(q.data, o) < 4, k); if (k === 'jpeg') eq(q.dpi, 150); }
  eq(IO.sniff(await IO.encodeImage({ data: d, w, h }, 'tiff'), 'a.tif'), 'tiff'); eq(new TextDecoder().decode((await IO.encodeImage({ data: d, w, h }, 'pdf')).slice(0, 5)), '%PDF-');
});
const rich = () => {
  const p = pic(), m = new Uint8ClampedArray(96 * 64).map((_, i) => i % 96 * 2);
  const t = V.redraw(makeLayer('text', { name: '제목', text: { ...V.TEXT_DEFAULT, str: '안녕', size: 24, x: 10, y: 40 } }), O);
  const g = makeLayer('group', { name: '묶음', mode: 'pass', kids: [makeLayer('raster', { name: '빨강', r: fill(20, 20, [255, 0, 0, 200]), x: 50, y: 20, mode: 'multiply', op: .7, fx: [{ type: 'shadow', on: true, color: '#000000', op: .5, mode: 'multiply', angle: 120, dist: 6, size: 8, spread: 0 }, { type: 'stroke', on: true, color: '#00ff00', op: 1, mode: 'normal', size: 3, pos: 'out' }] }), t] });
  return new Doc({ name: '시험', w: 96, h: 64, dpi: 150, layers: [{ ...p, mask: makeMask(Raster.fromData(m, 96, 64, 1, 0, 0, 0)) }, makeLayer('adjust', { name: '곡선', adj: { type: 'curves', params: { rgb: [[0, 0], [120, 160], [255, 255]] } } }), makeLayer('fill', { fillDef: { kind: 'solid', color: '#204060' }, op: .2, mode: 'screen' }), g] });
};
const flat = d => C.pixels(d.state.layers, { x: 0, y: 0, w: d.state.w, h: d.state.h }).data;
test('.gyeop 저장과 열기: 픽셀, 마스크, 글자, 효과가 같다', async () => {
  const d = rich(); d.soft({ sel: S.selRect(96, 64, { x: 5, y: 5, w: 20, h: 20 }) });
  const b = await IO.saveProject(d), e = await IO.loadProject(b); eq([...flat(e)], [...flat(d)]); eq(e.state.dpi, 150); eq(e.name, '시험'); eq(e.state.sel.b, { x: 5, y: 5, w: 20, h: 20 }); eq(e.state.layers[3].kids[1].text.str, '안녕'); eq(e.dirty, false);
  const n = makeLayer('raster'); ok(!findLayer(e.state.layers, n.id), '번호가 겹치면 안 된다');
});
test('PSD 저장과 열기: 레이어 구조와 모양이 유지된다', () => {
  const d = rich(), { bytes, notes } = writePsd(d, C); eq(notes, []); const { doc: e } = readPsd(bytes, 'x');
  eq(e.state.layers.map(l => [l.type, l.name]), d.state.layers.map(l => [l.type, l.name])); eq(e.state.layers[3].kids.map(l => [l.type, l.mode, +l.op.toFixed(1), l.fx?.map(f => f.type)]), [['raster', 'multiply', .7, ['shadow', 'stroke']], ['text', 'normal', 1, null]].map(a => a));
  eq(e.state.layers[1].adj.params.rgb, [[0, 0], [120, 160], [255, 255]]); eq(e.state.layers[3].kids[1].text.str, '안녕'); ok(diff(flat(e), flat(d)) < 1.2, '차이 ' + diff(flat(e), flat(d)));
  for (const id in ADJUSTMENTS) { if (id === 'light') continue; const q = new Doc({ w: 96, h: 64, layers: [pic(), makeLayer('adjust', { adj: { type: id, params: { brightness: 30, ev: .5, sr: 20, reds: id === 'bw' ? 90 : id === 'selective' ? [20, 0, -10, 5] : [10, 20, 0], density: 60, rr: 80, level: 100, levels: 5 } } })] }), z = readPsd(writePsd(q, C).bytes, 'x').doc; ok(diff(flat(z), flat(q)) < 1.5, id + ' ' + diff(flat(z), flat(q))); }
});

test('속도: 큰 붓 한 획', () => {
  const base = fill(3000, 2000, [240, 240, 240, 255]), t = performance.now();
  const s = new Stroke({ base, brush: { size: 300, hard: .3, smooth: 0, spacing: .1 }, color: [0, 0, 0] }); s.start(300, 1000); let n = 0; for (let x = 320; x < 2700; x += 40) { s.to(x, 1000); n++; }
  s.end(); const ms = (performance.now() - t) / n; console.log('    300px 붓, 마우스 이동당 ' + ms.toFixed(1) + 'ms'); ok(ms < 60);
});
window.done = run();
