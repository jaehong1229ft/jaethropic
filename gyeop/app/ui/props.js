// 속성 패널: 고른 것에 따라 알맞은 조절판을 보여 준다.

import { ADJUSTMENTS, adjustDefaults, HUE_RANGES, SEL_COLORS } from '../engine/adjust.js';
import { FILTERS } from '../engine/filters.js';
import { WARPS } from '../engine/ops.js';
import { parentOf, TYPE_NAMES } from '../engine/doc.js';
import { FX, histogram } from '../commands.js';
import * as V from '../engine/vector.js';
import * as LY from '../layers.js';
import { h, icon } from './dom.js';
import { angle, autoControls, check, curveEditor, field, gradientEditor, ib, levelsEditor, numBox, pick, seg, slider, swatch } from './controls.js';
import { menu } from './pop.js';
import { modeOptions, GSTYLES } from './tools/paint.js';
import { fontPick, weightPick, textSet, peekFont, fillSwatch } from './tools/vector.js';
import { boundsOf, alignRow } from './tools/move.js';

/* ---------- 색 조정 조절판 ---------- */
const mem = { curve: -1, grad: 0 };
const HUES = { reds: 0, yellows: 60, greens: 120, cyans: 180, blues: 240, magentas: 300 };
const wheel = c => `linear-gradient(to right, ${[-180, -120, -60, 0, 60, 120, 180].map(d => `hsl(${(c + d + 360) % 360} 62% 66%)`).join(', ')})`;
const TONES = { temp: 'linear-gradient(to right, #9dbdf0, #e9e9ea, #f6cf92)', tint: 'linear-gradient(to right, #a9dbad, #e9e9ea, #e9b0dd)', saturation: 'linear-gradient(to right, #c4c6ca, #d7a7a9, #ef7f86)', vibrance: 'linear-gradient(to right, #c4c6ca, #b7c9dd, #83b1ea)' };
const PAIR = [['#7fd0d4', '#ef9aa0'], ['#e3a4dd', '#9ad09f'], ['#efdf8b', '#9db4ef']], pair = i => `linear-gradient(to right, ${PAIR[i][0]}, #e9e9ea, ${PAIR[i][1]})`;
/** 조정 종류에 맞는 조절판. on(값, 끝났는지) */
export function adjustControls(app, type, v, on, { hist, redraw } = {}) {
  const A = ADJUSTMENTS[type], set = (p, d) => on({ ...v, ...p }, d);
  if (A.custom === 'levels') return levelsEditor({ params: v, on, hist });
  if (A.custom === 'curves') return curveEditor({ params: v, on, hist, sel: mem.curve, setSel: i => { mem.curve = i; redraw?.(); } });
  if (A.custom === 'hue') { const r = v.colorize ? 'master' : v.range || 'master', q = v[r], c = v.colorize ? (q[0] + 360) % 360 : HUES[r] ?? 0, S = (i, x, d) => set({ [r]: q.map((y, j) => j === i ? x : y) }, d); return h('div.stackv', v.colorize ? null : pick({ v: r, options: HUE_RANGES, label: '색 범위', on: x => set({ range: x }, true) }), slider({ label: '색조', v: q[0], min: v.colorize ? 0 : -180, max: v.colorize ? 360 : 180, def: 0, unit: '°', grad: wheel(v.colorize ? 180 : c), on: (x, d) => S(0, x, d) }), slider({ label: '채도', v: q[1], min: v.colorize ? 0 : -100, max: 100, def: 0, grad: `linear-gradient(to right, #c6c8cc, hsl(${c} 70% 62%))`, on: (x, d) => S(1, x, d) }), slider({ label: '밝기', v: q[2], min: -100, max: 100, def: 0, grad: 'linear-gradient(to right, #2b2d31, #8d9197, #f2f2f3)', on: (x, d) => S(2, x, d) }), check({ label: '단색으로 물들이기', v: v.colorize, on: x => set({ colorize: x, ...(x && !v.master[1] ? { master: [30, 25, 0] } : !x ? { master: [0, 0, 0] } : {}) }, true) })); }
  if (A.custom === 'selective') { const r = v.range || 'reds', q = v[r]; return h('div.stackv', h('div.row.wrap.dots', SEL_COLORS.map(([k, n], i) => h('button.cd', { key: k, class: (k === r ? 'on ' : '') + (v[k].some(x => x) ? 'set' : ''), 'aria-label': n, title: n, style: { '--c': i < 6 ? `hsl(${i * 60} 66% 66%)` : ['#fbfbfb', '#a9adb3', '#2b2d31'][i - 6] }, onclick: () => set({ range: k }, true) }))), h('b.cap', SEL_COLORS.find(x => x[0] === r)[1] + ' 계열에서'), ['청록', '자홍', '노랑', '검정'].map((n, i) => slider({ label: n, v: q[i], min: -100, max: 100, def: 0, unit: '%', grad: i < 3 ? pair(i).replace('to right', 'to left') : 'linear-gradient(to right, #f2f2f3, #2b2d31)', on: (x, d) => set({ [r]: q.map((y, j) => j === i ? x : y) }, d) })), seg({ v: v.absolute ? 'a' : 'r', small: true, label: '방식', options: [['r', '상대'], ['a', '절대']], on: x => set({ absolute: x === 'a' }, true) })); }
  if (type === 'gradmap') return h('div.stackv', gradientEditor({ stops: v.gradient, sel: mem.grad, setSel: i => { mem.grad = i; redraw?.(); }, on: (g, d) => set({ gradient: g }, d) }), check({ label: '방향 반대로', v: v.reverse, on: x => set({ reverse: x }, true) }));
  if (type === 'balance') return h('div.stackv', [['s', '어두운 곳'], ['m', '중간'], ['h', '밝은 곳']].map(([t, n]) => [h('b.cap', n), ['r', 'g', 'b'].map((c, i) => slider({ label: ['청록–빨강', '자홍–초록', '노랑–파랑'][i], name: `${n} ${['청록–빨강', '자홍–초록', '노랑–파랑'][i]}`, v: v[t + c], min: -100, max: 100, def: 0, grad: pair(i), on: (x, d) => set({ [t + c]: x }, d) }))]), check({ label: '밝기 유지', v: v.keep, on: x => set({ keep: x }, true) }));
  if (type === 'bw') return h('div.stackv', autoControls(A.params.filter(p => p.key !== 'tintColor' || v.tint).map(p => p.key in HUES ? { ...p, grad: `linear-gradient(to right, hsl(${HUES[p.key]} 45% 22%), hsl(${HUES[p.key]} 72% 72%))` } : p), v, on));
  return h('div.stackv', autoControls(A.params.map(p => TONES[p.key] ? { ...p, grad: TONES[p.key] } : p), v, on));
}
let hk = null;
/** 조정 레이어 아래 그림의 밝기 분포 */
export function histBelow(app, L) {
  const s = app.doc.state; let list = s.layers; const below = []; if (L) { let at = parentOf(list, L.id); if (at) { while (at.parent) at = parentOf(list, at.parent.id); below.push(...at.list.slice(0, at.index)); } } else below.push(...list);
  if (hk && hk.k.length === below.length && hk.k.every((x, i) => x === below[i])) return hk.v; if (app.doc.live) return hk?.v; const k = Math.min(1, 420 / Math.max(s.w, s.h)); hk = { k: below, v: below.length ? histogram(app.comp.pixels(below, { x: 0, y: 0, w: s.w, h: s.h }, k)) : null }; return hk.v;
}

/** 펼친 효과나 필터의 막대가 판 아래로 숨지 않게 한다 */
const reveal = () => setTimeout(() => document.querySelector('.fxi.open')?.scrollIntoView({ block: 'nearest' }), 40);

/* ---------- 효과 ---------- */
const PCT = ['op', 'spread', 'hiOp', 'shOp', 'scale'], FXC = { op: ['불투명도', 0, 100], angle: ['각도'], dist: ['거리', 0, 500], size: ['크기', 0, 250], spread: ['퍼짐', 0, 100], depth: ['깊이', .1, 5], altitude: ['높이', 0, 90], scale: ['크기 비율', 10, 200], hiOp: ['밝은 쪽 진하기', 0, 100], shOp: ['어두운 쪽 진하기', 0, 100] };
export function fxPanel(app, L, refresh, open) {
  const list = L.fx || [], put = (f, p, d) => app.slide('layer.fx', { type: f.type, params: p, on: f.on }, 'fx' + f.type, d);
  return h('div.sec', h('div.sechead', h('h3', '효과'), h('button.ib', { 'aria-label': '효과 더하기', title: '효과 더하기', onclick: e => menu(e.currentTarget, Object.entries(FX).filter(([id]) => !list.some(f => f.type === id)).map(([id, f]) => ({ label: f.name, on: () => { open.fx = id; app.run('layer.fx', { type: id }); refresh(); reveal(); } }))) }, icon('plus', 16))),
    list.map(f => { const F = FX[f.type], on = open.fx === f.type; return h('div.fxi', { key: f.type, class: on ? 'open' : '' }, h('div.fxh', h('input', { type: 'checkbox', checked: f.on, 'aria-label': F.name + ' 켜기', onchange: e => app.run('layer.fx', { type: f.type, on: e.target.checked }) }), h('button.fxn', { 'aria-expanded': String(on), onclick: () => { open.fx = on ? null : f.type; refresh(); reveal(); } }, F.name, icon(on ? 'down' : 'right', 13)), ib('x', F.name + ' 지우기', () => app.run('layer.fxRemove', { type: f.type }), { size: 13, cls: 'mini' })),
      on ? h('div.fxb', 'mode' in F.def && f.type !== 'bevel' ? field('혼합', pick({ v: f.mode, options: modeOptions(), label: '혼합 모드', on: v => put(f, { mode: v }, true) })) : null, 'color' in F.def ? field('색', swatch({ color: f.color, label: F.name + ' 색', on: (c, d) => put(f, { color: c }, d) })) : null, f.type === 'gradient' ? [gradientEditor({ stops: f.stops, sel: mem.grad, setSel: i => { mem.grad = i; refresh(); }, on: (g, d) => put(f, { stops: g }, d) }), field('모양', pick({ v: f.style, options: GSTYLES, label: '모양', on: v => put(f, { style: v }, true) })), check({ label: '방향 반대로', v: f.reverse, on: v => put(f, { reverse: v }, true) })] : null, 'pos' in F.def ? field('위치', seg({ v: f.pos, small: true, label: '위치', options: [['out', '바깥'], ['mid', '가운데'], ['in', '안쪽']], on: v => put(f, { pos: v }, true) })) : null, 'from' in F.def ? field('시작', seg({ v: f.from, small: true, label: '시작', options: [['edge', '가장자리'], ['center', '가운데']], on: v => put(f, { from: v }, true) })) : null,
        Object.keys(FXC).filter(k => k in F.def).map(k => k === 'angle' ? angle({ label: '각도', v: f.angle, on: (v, d) => put(f, { angle: v }, d) }) : slider({ label: FXC[k][0], v: PCT.includes(k) ? Math.round(f[k] * 100) : f[k], min: FXC[k][1], max: FXC[k][2], step: k === 'depth' ? .1 : 1, def: PCT.includes(k) ? F.def[k] * 100 : F.def[k], unit: PCT.includes(k) ? '%' : k === 'altitude' ? '°' : k === 'depth' ? '' : 'px', on: (v, d) => put(f, { [k]: PCT.includes(k) ? v / 100 : v }, d) })), f.type === 'bevel' ? h('div.row', field('밝은 쪽', swatch({ color: f.hi, label: '밝은 쪽 색', on: (c, d) => put(f, { hi: c }, d) })), field('어두운 쪽', swatch({ color: f.sh, label: '어두운 쪽 색', on: (c, d) => put(f, { sh: c }, d) }))) : null) : null); }),
    list.length ? null : h('p.faint', '그림자, 테두리, 빛을 더할 수 있습니다'));
}

/* ---------- 부분 조각 ---------- */
let keepRatio = true;
function boxSec(app, list) {
  const b = app.doc.live ? boundsOf(app, list.map(l => app.doc.layer(l.id)).filter(Boolean)) : boundsOf(app, list); if (!b) return h('div.sec', h('p.faint', '아직 내용이 없습니다')); const run = p => app.run('edit.transform', p);
  return h('div.sec', h('div.g4', [['X', 'x', b.x], ['Y', 'y', b.y]].map(([n, k, v]) => h('label.nb', { key: k }, n, numBox({ v: Math.round(v), label: n === 'X' ? '가로 위치' : '세로 위치', on: x => run({ [k]: x }) }))), [['W', 'w', b.w], ['H', 'h', b.h]].map(([n, k, v]) => h('label.nb', { key: k }, n, numBox({ v: Math.round(v), min: 1, max: 16384, label: n === 'W' ? '너비' : '높이', on: x => run(keepRatio ? { scale: x / v } : { [k]: x }) }))), ib('link', '가로세로 비율 유지', () => { keepRatio = !keepRatio; app.emit('opts'); }, { on: keepRatio, size: 15, cls: 'lk' })),
    h('div.row.tight', ib('fliph', '좌우 뒤집기', () => app.run('edit.flip', { dir: 'h' }), { size: 17 }), ib('flipv', '위아래 뒤집기', () => app.run('edit.flip', { dir: 'v' }), { size: 17 }), ib('rotate', '시계 방향 90° 회전', () => app.run('edit.turn', { deg: '90' }), { size: 17 }), h('span.grow'), h('button.btn.sm', { onclick: () => app.run('edit.freeTransform') }, '자유 변형')), alignRow(app));
}
function textSec(app, t) {
  const set = (p, d = true) => textSet(app, p, d); return h('div.sec', fontPick(app, t, set, f => peekFont(app, f)), h('div.g2', weightPick(t, set), h('label.nb', '크기', numBox({ v: Math.round(t.size * 10) / 10, step: .1, min: 1, max: 4000, unit: 'px', label: '글자 크기', on: v => set({ size: v }) }))),
    h('div.g2', h('label.nb', { title: '줄 간격' }, '행간', numBox({ v: t.lead, step: .05, min: .5, max: 5, label: '줄 간격', on: v => set({ lead: v }) })), h('label.nb', { title: '글자 사이' }, '자간', numBox({ v: t.track, min: -200, max: 1000, label: '자간', on: v => set({ track: v }) }))),
    h('div.row', swatch({ color: t.color, label: '글자색', on: (c, d) => { app.fg = c; app.emit('color'); set({ color: c }, d); } }), seg({ v: t.align, small: true, label: '정렬', options: [['left', '', 'alignleft', '왼쪽'], ['center', '', 'aligncenter', '가운데'], ['right', '', 'alignright', '오른쪽'], ...(t.box ? [['justify', '', 'alignjustify', '양쪽']] : [])], on: v => set({ align: v }) }), h('span.grow'), ib('italic', '기울임', () => set({ italic: !t.italic }), { on: t.italic, size: 15 }), ib('underline', '밑줄', () => set({ under: !t.under }), { on: t.under, size: 15 }), ib('strike', '취소선', () => set({ strike: !t.strike }), { on: t.strike, size: 15 })),
    h('div.row', seg({ v: t.dir, small: true, label: '방향', options: [['h', '가로쓰기'], ['v', '세로쓰기']], on: v => set({ dir: v }) }), h('span.grow'), field('휘기', pick({ v: t.warp?.style || 'none', label: '휘기', w: 84, options: WARPS, on: v => set({ warp: v === 'none' ? null : { style: v, bend: t.warp?.bend ?? .5 } }) }))), t.warp && t.warp.style !== 'none' ? slider({ label: '휘는 정도', v: Math.round(t.warp.bend * 100), min: -100, max: 100, def: 50, unit: '%', on: (v, d) => set({ warp: { ...t.warp, bend: v / 100 } }, d) }) : null);
}
function shapeSec(app, L) {
  const s = L.shape, g = s.geo, set = (p, d = true) => app.slide('layer.setShape', p, 'shape', d), st = s.stroke;
  return h('div.sec', h('div.row', field('칠', fillSwatch(app, s.fill, (f, d) => set({ fill: f ? f.color : null }, d))), field('선', fillSwatch(app, st, (f, d) => set({ stroke: f ? f.color : null }, d), '선')), st ? numBox({ v: st.width, min: .5, max: 500, step: .5, unit: 'px', w: 60, label: '선 두께', on: v => set({ strokeWidth: v }) }) : null), st ? h('div.row', seg({ v: st.pos || 'mid', small: true, label: '선 위치', options: [['in', '안'], ['mid', '중간'], ['out', '밖']], on: v => set({ strokePos: v }) }), pick({ v: JSON.stringify(st.dash || null), label: '선 모양', options: [['null', '실선'], ['[4,3]', '긴 점선'], ['[1,2]', '점선'], ['[6,2,1,2]', '일점쇄선']], on: v => set({ dash: JSON.parse(v) }) })) : null,
    g?.kind === 'rect' ? slider({ label: '모서리', v: g.r || 0, min: 0, max: Math.max(10, Math.round(Math.min(g.w, g.h) / 2)), def: 0, unit: 'px', on: (v, d) => set({ r: v }, d) }) : null, g?.kind === 'poly' ? [slider({ label: '변', v: g.sides, min: 3, max: 24, def: 5, on: (v, d) => set({ sides: v }, d) }), slider({ label: '별 깊이', v: Math.round((g.star || 0) * 100), min: 0, max: 90, def: 0, unit: '%', on: (v, d) => set({ star: v / 100 }, d) })] : null, g?.kind === 'line' ? [slider({ label: '두께', v: g.width, min: 1, max: 200, unit: 'px', on: (v, d) => set({ width: v }, d) }), slider({ label: '화살촉', v: g.head || 0, min: 0, max: 10, step: .5, def: 0, unit: '배', on: (v, d) => set({ head: v }, d) })] : null, g?.kind === 'custom' ? pick({ v: g.shape, label: '모양', options: V.SHAPES.map(x => [x[0], x[1]]), on: v => set({ shape: v }) }) : null);
}
function maskSec(app, L) {
  const m = L.mask; return h('div.sec', h('div.sechead', h('h3', '마스크'), ib(m.on ? 'eye' : 'eyeoff', m.on ? '마스크 끄기' : '마스크 켜기', () => app.run('layer.maskSet', { on: !m.on }), { size: 16 }), ib(m.link ? 'link' : 'unlink', m.link ? '레이어와 연결 풀기' : '레이어와 연결하기', () => app.run('layer.maskSet', { link: !m.link }), { size: 16 }), ib('trash', '마스크 지우기', () => app.run('layer.maskDelete'), { size: 16 })),
    slider({ label: '진하기', v: Math.round((m.density ?? 1) * 100), min: 0, max: 100, def: 100, unit: '%', on: (v, d) => app.slide('layer.maskSet', { density: v / 100 }, 'density', d) }),
    h('div.row.wrap', h('button.btn.sm', { onclick: () => app.run('layer.maskEdit', { invert: true }) }, '반전'), h('button.btn.sm', { onclick: () => app.open('maskEdge') }, '흐리기와 넓히기'), h('button.btn.sm', { onclick: () => app.run('select.layer', { from: 'mask' }) }, '선택 영역으로'), h('button.btn.sm', { onclick: () => app.run('layer.maskApply') }, '픽셀에 적용')), h('p.faint', app.doc.state.target === 'mask' ? '붓이 마스크에 칠합니다. 검정은 숨기고 흰색은 보입니다' : '마스크 그림을 누르면 붓으로 고칠 수 있습니다'));
}
function filterSec(app, L, open, refresh) {
  if (!L.filters?.length) return null; return h('div.sec', h('div.sechead', h('h3', '라이브 필터')), L.filters.map((f, i) => { const F = FILTERS[f.id], on = open.filter === i, set = (p, d) => app.slide('filter.set', { index: i, params: p }, 'lf' + i, d); return h('div.fxi', { key: f.key || i, class: on ? 'open' : '' }, h('div.fxh', h('input', { type: 'checkbox', checked: f.on !== false, 'aria-label': F.name + ' 켜기', onchange: e => app.run('filter.set', { index: i, on: e.target.checked }) }), h('button.fxn', { 'aria-expanded': String(on), onclick: () => { open.filter = on ? -1 : i; refresh(); reveal(); } }, F.name, icon(on ? 'down' : 'right', 13)), ib('x', F.name + ' 지우기', () => app.run('filter.set', { index: i, remove: true }), { size: 13, cls: 'mini' })), on ? h('div.fxb', autoControls(F.params, { ...f.params }, set)) : null); }));
}
/** 자주 이어서 하는 일을 바로 누르게 한다 */
const quick = (app, list) => h('div.sec', h('div.quick', list.map(([label, ic, on, off]) => h('button.qk', { key: label, onclick: typeof on === 'string' ? () => app.run(on) : on, disabled: !!off }, icon(ic, 16), h('span', label)))));

export function propsPanel(app, refresh, open) {
  const d = app.doc; if (!d) return h('div.hollow', '무언가를 고르면 값을 여기서 고칩니다'); const s = d.state, L = d.active, many = s.active.length > 1, T = app.modal?.isText ? app.modal.t : null;
  const head = (name, sub) => h('div.phead', h('h2', name), sub ? h('span', sub) : null);
  if (many) { const list = s.active.map(i => d.layer(i)).filter(Boolean); return h('div.props', head(`레이어 ${list.length}개`), boxSec(app, list), quick(app, [['그룹으로 묶기', 'folder', 'layer.group'], ['합치기', 'layers', 'layer.merge'], ['가로 간격 고르게', 'dhor', () => app.run('layer.distribute', { axis: 'h' }), list.length < 3], ['세로 간격 고르게', 'dver', () => app.run('layer.distribute', { axis: 'v' }), list.length < 3]])); }
  if (!L) return h('div.props', head(d.name, '문서'), h('div.sec', h('div.g2', h('label.nb', '너비', h('span.val', s.w + 'px')), h('label.nb', '높이', h('span.val', s.h + 'px'))), h('p.faint', `${s.dpi}dpi로 인쇄하면 ${(s.w / s.dpi * 2.54).toFixed(1)} × ${(s.h / s.dpi * 2.54).toFixed(1)}cm`)), quick(app, [['이미지 크기', 'aspect', () => app.open('imageSize')], ['캔버스 크기', 'crop', () => app.open('canvasSize')], ['시계 방향 90° 회전', 'rotate', () => app.run('image.rotate', { deg: 90 })], ['자동 보정', 'magic', () => app.run('image.auto', { kind: 'tone' })]]));
  const mask = L.mask && s.target === 'mask';
  if (mask) return h('div.props', head(L.name, '마스크'), maskSec(app, L)); const parts = [head(L.name, TYPE_NAMES[L.type])];
  if (L.type === 'adjust') { const set = (v, done) => app.slide('layer.setAdjust', { params: v, layer: L.id }, 'adj', done), base = adjustDefaults(L.adj.type), same = JSON.stringify(base) === JSON.stringify(L.adj.params); parts.push(h('div.sec', { key: L.id }, adjustControls(app, L.adj.type, L.adj.params, set, { hist: ['levels', 'curves'].includes(L.adj.type) ? histBelow(app, L) : null, redraw: refresh })), h('div.sec.row', ib('clip', '아래 레이어에만', () => app.run('layer.set', { clip: !L.clip }), { on: L.clip, size: 16 }), h('button.ib', { 'aria-label': '누르고 있으면 조정 전', title: '누르고 있으면 조정 전 모습', onpointerdown: () => d.setLive({ layers: app.mapLayers(d.state.layers, l => l.id === L.id ? { ...l, vis: false } : l) }), onpointerup: () => d.setLive(null), onpointerleave: () => d.live && d.setLive(null) }, icon('compare', 16)), h('span.grow'), h('button.btn.sm', { disabled: same, onclick: () => set(base, true) }, '처음 값으로'))); }
  if (L.type === 'fill') { const f = L.fillDef, set = (p, dn) => app.slide('layer.setFill', p, 'fill', dn); parts.push(h('div.sec', f.kind === 'solid' ? field('색', swatch({ color: f.color, label: '칠 색', on: (c, dn) => set({ color: c }, dn) })) : [gradientEditor({ stops: f.stops, sel: mem.grad, setSel: i => { mem.grad = i; refresh(); }, on: (g, dn) => set({ stops: g }, dn) }), field('모양', pick({ v: f.style || 'linear', options: GSTYLES, label: '모양', on: v => set({ style: v }, true) })), check({ label: '방향 반대로', v: f.reverse, on: v => set({ reverse: v }, true) }), h('p.faint', '그레이디언트 도구를 고르면 캔버스에서 손잡이로 고칠 수 있습니다')])); }
  if (L.type === 'text' || T) parts.push(textSec(app, T || L.text)); if (L.type === 'shape') parts.push(shapeSec(app, L));
  if (LY.hasPixels(L) || L.type === 'group') parts.push(boxSec(app, [L]));
  if (L.type === 'raster') parts.push(quick(app, [['배경 지우기', 'subject', 'layer.cutout'], ['주인공 선택', 'user', 'select.subject'], ['자동 보정', 'magic', () => app.run('image.auto', { kind: 'tone' })], s.sel ? ['선택한 곳 지우고 메우기', 'heal', 'edit.contentFill'] : ['픽셀유동화', 'liquify', () => app.open('liquify')]]));
  parts.push(filterSec(app, L, open, refresh)); if (L.mask) parts.push(maskSec(app, L)); if (L.type !== 'adjust') parts.push(fxPanel(app, L, refresh, open)); return h('div.props', { key: L.id }, parts);
}
