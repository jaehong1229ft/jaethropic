// 오른쪽 판 두 개: 위는 고치는 곳(속성, 조정, 색상, 정보), 아래는 쌓인 것(레이어, 채널, 패스, 기록).

import { ADJUSTMENTS, adjustDefaults } from '../engine/adjust.js';
import { mapLayers, makeLayer } from '../engine/doc.js';
import { encodeImage } from '../engine/io.js';
import { LOOKS, histogram } from '../commands.js';
import { h, icon, render, later } from './dom.js';
import { colorPanel, drag, ib, remember, slider, swatch } from './controls.js';
import { menu } from './pop.js';
import { layersPanel, ADJ_ICON } from './layers.js';
import { propsPanel } from './props.js';
import { WHO } from './view.js';

export const TOP = [['prop', '속성'], ['adjust', '조정'], ['color', '색상'], ['info', '정보']];
export const BOTTOM = [['layers', '레이어'], ['channels', '채널'], ['paths', '패스'], ['history', '기록']];

/* ---------- 조정 ---------- */
const looks = { of: null, list: null, busy: false };
/** 지금 사진에 보정 모음을 입힌 작은 그림들을 만든다 */
async function makeLooks(app, refresh) {
  const d = app.doc, s = d.state; if (looks.busy || looks.of === s.layers || d.live) return; looks.busy = true; const of = s.layers, k = Math.min(1, 168 / Math.max(s.w, s.h)), out = {};
  try { const base = app.ops.flatten(of, { x: 0, y: 0, w: s.w, h: s.h }), B = makeLayer('raster', { id: 'lookbase', r: base }); for (const [id, name, adj] of LOOKS) { const kids = adj.map(([t, v, o = {}]) => makeLayer('adjust', { id: 'look' + id + t, name, adj: { type: t, params: { ...adjustDefaults(t), ...v } }, ...o })), p = app.comp.pixels([B, ...kids], { x: 0, y: 0, w: s.w, h: s.h }, k); out[id] = { w: p.w, h: p.h, data: p.data }; await new Promise(r => setTimeout(r)); } app.comp.g.drop('lookbase'); looks.of = of; looks.list = out; } catch (e) { console.warn(e); } finally { looks.busy = false; } refresh();
}
function adjustPanel(app, refresh) {
  const d = app.doc; if (d && looks.of !== d.state.layers) { clearTimeout(looks.t); looks.t = setTimeout(() => app.doc && makeLooks(app, refresh), 350); }
  return h('div.adjp', h('div.adjg', Object.entries(ADJUSTMENTS).map(([id, a]) => h('button.adjb', { key: id, title: a.hint || a.name, disabled: !d, onclick: () => { app.run('layer.adjust', { type: id }); app.panel('prop'); } }, icon(ADJ_ICON[id], 18), h('span', a.name)))),
    h('div.sec', h('div.sechead', h('h3', '보정 모음')), h('div.looks', LOOKS.map(([id, name]) => { const p = d && looks.list?.[id]; return h('button.look', { key: id, disabled: !d, onclick: () => app.run('layer.look', { name: id }) }, h('canvas', { width: 4, height: 3, update: c => { if (!p || c._p === p) return; c._p = p; c.width = p.w; c.height = p.h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.data), p.w, p.h), 0, 0); } }), h('span', name)); }))));
}

/* ---------- 색상과 정보 ---------- */
let which = 'fg';
const colorTab = app => h('div.colp', h('div.fgbg', h('button.big', { class: which === 'fg' ? 'on' : '', 'aria-label': '전경색 ' + app.fg, style: { '--c': app.fg }, onclick: () => { which = 'fg'; app.emit('color'); } }, h('span', '전경색')), h('button.big', { class: which === 'bg' ? 'on' : '', 'aria-label': '배경색 ' + app.bg, style: { '--c': app.bg }, onclick: () => { which = 'bg'; app.emit('color'); } }, h('span', '배경색')), ib('swap', '두 색 바꾸기', () => app.swapColors(), { key: 'X', size: 16 }), ib('refresh', '검정과 흰색으로', () => app.resetColors(), { key: 'D', size: 16 })), colorPanel({ color: app[which], on: (c, d) => { app[which] = c; if (d) { remember(c); app.savePrefs(); } app.emit('color'); } }));
let hist = { of: null };
function infoTab(app) {
  const d = app.doc; if (!d) return h('div.hollow', '사진을 열면 크기, 색, 밝기 분포가 나옵니다'); const s = d.state, m = app.view.mouse && app.view.doc(...app.view.mouse), v = app.view.visible(), k = 236 / Math.max(s.w, s.h * 1.5), w = Math.round(s.w * k), H = Math.round(s.h * k), c = m && app.probe?.(m[0], m[1]);
  if (hist.of !== s.layers && !d.live) { clearTimeout(hist.t); hist.t = setTimeout(() => { if (!app.doc || app.doc.live) return; const q = app.doc.state, p = app.comp.pixels(q.layers, { x: 0, y: 0, w: q.w, h: q.h }, Math.min(1, 480 / Math.max(q.w, q.h))); hist = { of: q.layers, h: histogram(p), p }; app.emit('info'); }, hist.of ? 250 : 0); }
  const line = ch => { const a = hist.h?.[ch]; if (!a) return ''; const max = Math.max(1, ...[...a].slice(2, 254)); let q = 'M0 72'; for (let i = 0; i < 256; i += 2) q += `L${i} ${(72 - Math.min(1, Math.sqrt(a[i] / max)) * 72).toFixed(1)}`; return q + 'L256 72Z'; };
  const nav = (e, el) => { const b = el.getBoundingClientRect(), V = app.view, [cx, cy] = V.center(); V.pan((cx - (e.clientX - b.left) / k) * V.zoom, (cy - (e.clientY - b.top) / k) * V.zoom); };
  return h('div.info', h('div.navi', { style: { width: w + 'px', height: H + 'px' }, onpointerdown: e => { const el = e.currentTarget; nav(e, el); drag(e, x => nav(x, el)); } }, h('canvas', { width: w, height: H, update: c => { if (!hist.p || c._p === hist.p) return; c._p = hist.p; const o = new OffscreenCanvas(hist.p.w, hist.p.h); o.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(hist.p.data), hist.p.w, hist.p.h), 0, 0); c.width = w; c.height = H; c.getContext('2d').drawImage(o, 0, 0, w, H); } }), v ? h('i.eyebox', { style: { left: v.x * k + 'px', top: v.y * k + 'px', width: v.w * k + 'px', height: v.h * k + 'px' } }) : null),
    slider({ label: '확대', v: Math.round(app.view.percent), min: 2, max: 3200, log: true, unit: '%', on: x => app.view.setZoom(x / 100 / app.view.dpr) }), h('div.hist', { html: `<svg viewBox="0 0 256 72" preserveAspectRatio="none" role="img" aria-label="밝기 분포"><path class="r" d="${line('r')}"/><path class="g" d="${line('g')}"/><path class="b" d="${line('b')}"/></svg>` }),
    h('dl.kv', [['위치', m ? `${Math.floor(m[0])}, ${Math.floor(m[1])}` : '—'], ['색', c ? h('span.row', h('i.chip', { style: { background: c } }), c.toUpperCase()) : '—'], ['캔버스', `${s.w} × ${s.h}px, ${s.dpi}dpi`], s.sel ? ['선택 영역', `${s.sel.b.w} × ${s.sel.b.h}px`] : null, ['레이어', String(count(s.layers))]].filter(Boolean).map(([a, b]) => [h('dt', { key: a }, a), h('dd', { key: a + 'v' }, b)])));
}
const count = l => l.reduce((a, x) => a + 1 + (x.kids ? count(x.kids) : 0), 0);

/* ---------- 채널, 패스, 기록 ---------- */
function channels(app) {
  const d = app.doc; if (!d) return h('div.hollow', '사진을 열면 색 채널을 따로 볼 수 있습니다'); const c = d.view.chan || 0, set = v => { d.view.chan = c === v ? 0 : v; app.view.draw(true); app.emit('state', d); }, L = d.active;
  const tone = k => async () => { const s = d.state, m = app.ctx().image(), D = new Uint8ClampedArray(s.w * s.h); for (let i = 0; i < D.length; i++) { const q = i * 4; D[i] = k === 'lum' ? .299 * m.data[q] + .587 * m.data[q + 1] + .114 * m.data[q + 2] : m.data[q + k]; } const { selFrom } = await import('../engine/select.js'); app.ctx().setSel(selFrom(D, s.w, s.h), 'new', '채널로 선택'); };
  const line = (id, name, col, k) => h('div.lr.ch', { key: name, class: c === id && id ? 'on' : '', tabIndex: 0, role: 'button', 'aria-pressed': String(c === id), onclick: e => e.metaKey || e.ctrlKey ? tone(k)() : set(id), onkeydown: e => { if (e.key === 'Enter') set(id); } }, h('i.chdot', { style: { background: col } }), h('span.nm', name), h('span.grow'), h('button.mini', { title: '밝은 만큼 선택', 'aria-label': name + ' 채널을 선택 영역으로', onclick: e => { e.stopPropagation(); tone(k)(); } }, icon('select', 14)));
  return h('div.lp', h('div.rows', line(0, '전체 색', 'linear-gradient(135deg,#f3a5a9,#a8d8ac,#a9bdf2)', 'lum'), line(1, '빨강', '#ee9aa0', 0), line(2, '초록', '#9ad09f', 1), line(3, '파랑', '#9db4ef', 2), line(4, '투명도', 'linear-gradient(135deg,#fff,#8b9098)', 3), (d.state.saved || []).map((s, i) => h('div.lr.ch', { key: 's' + s.name, tabIndex: 0, role: 'button', onclick: () => app.run('select.load', { name: s.name }) }, h('i.chdot', { style: { background: '#2b2d31' } }), h('span.nm', s.name), h('span.sb', '저장한 선택 영역'), h('span.grow'), ib('x', '지우기', e => { e.stopPropagation(); d.push('저장한 선택 지우기', { saved: d.state.saved.filter((_, j) => j !== i) }); }, { size: 13, cls: 'mini' })))), h('p.faint.pad', L?.mask ? '레이어 마스크는 레이어 패널의 마스크 그림에서 고칩니다' : '한 줄을 누르면 그 채널만 흑백으로 봅니다. ⌘를 누르고 누르면 밝은 만큼 선택합니다'), h('div.lpbar', h('span.grow'), ib('save', '선택 영역 저장', () => app.run('select.save'), { off: !d.state.sel, size: 17 })));
}
function paths(app) {
  const d = app.doc; if (!d) return h('div.hollow', '펜으로 그린 선이 여기에 모입니다'); const s = d.state; return h('div.lp', h('div.rows', { onclick: e => { if (e.target === e.currentTarget && s.path) d.soft({ path: null }); } }, s.paths.length ? s.paths.map(p => h('div.lr.ch', { key: p.id, class: s.path === p.id ? 'on' : '', tabIndex: 0, role: 'button', onclick: () => { if (s.path !== p.id) d.soft({ path: p.id }); }, ondblclick: () => { app.open('rename', { value: p.name, on: v => app.run('path.set', { path: p.id, name: v }) }); } }, icon('path', 16), h('span.nm', p.name))) : h('div.hollow', '펜(P)에서 “패스”를 고르고 그리면 저장됩니다')), h('div.lpbar', ib('bucket', '패스 안을 전경색 모양으로', () => app.run('path.toShape', { fill: app.fg }), { off: !s.path, size: 17 }), ib('brush', '패스를 따라 붓으로 그리기', () => app.run('path.stroke', { size: app.brushFor('brush').size, color: app.fg }), { off: !s.path, size: 17 }), ib('select', '선택 영역으로', () => app.run('path.toSel'), { off: !s.path, size: 17 }), ib('path', '선택 영역을 패스로', () => app.run('path.fromSel'), { off: !s.sel, size: 17 }), h('span.grow'), ib('trash', '패스 지우기', () => app.run('path.delete'), { off: !s.path, size: 17 })));
}
function historyTab(app) {
  const d = app.doc; if (!d) return h('div.hollow', '한 일이 순서대로 쌓이고, 눌러서 돌아갈 수 있습니다'); return h('div.lp', h('div.rows', { update: el => { if (el._hi !== d.hi || el._n !== d.history.length) { el._hi = d.hi; el._n = d.history.length; el.querySelector('.now')?.scrollIntoView({ block: 'nearest' }); } } }, d.history.map((e, i) => h('div.lr.hr', { key: e.t + '-' + i, class: [i === d.hi ? 'on now' : '', i > d.hi ? 'hid' : '', e.by !== 'me' ? 'by-' + e.by : ''].join(' '), tabIndex: 0, role: 'button', 'aria-current': i === d.hi ? 'true' : null, onclick: () => d.jump(i), onkeydown: k => { if (k.key === 'Enter') d.jump(i); }, oncontextmenu: k => { k.preventDefault(); menu({ x: k.clientX, y: k.clientY }, [{ label: '이 시점으로', on: () => d.jump(i) }, { label: '되돌리기 붓의 시점으로 쓰기', on: () => { d.histAt = i; app.setTool('history'); } }]); } }, h('span.nm', e.label), e.by !== 'me' ? h('i.who', { class: e.by }, WHO[e.by]) : null, d.histAt === i ? icon('history', 13) : null, h('time', new Date(e.t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false }))))), h('div.lpbar', macroBar(app), h('span.grow'), ib('undo', '실행 취소', () => app.run('edit.undo'), { off: d.hi === 0, key: '⌘Z', size: 17 }), ib('redo', '다시 실행', () => app.run('edit.redo'), { off: d.hi === d.history.length - 1, key: '⇧⌘Z', size: 17 })));
}
const macroBar = app => h('span.row', app.rec ? h('button.btn.sm.rec', { onclick: () => app.run('macro.stop') }, h('i'), `녹화 끝내기 (${app.rec.count})`) : ib('record', '작업 녹화해서 매크로 만들기', () => app.run('macro.record'), { size: 17 }), h('button.ib', { 'aria-label': '매크로 실행', title: '매크로 실행', disabled: !app.prefs.macros?.length || !!app.rec, onclick: e => menu(e.currentTarget, macroMenu(app)) }, icon('play', 17)));
export const macroMenu = app => [...(app.prefs.macros || []).map((m, i) => ({ label: `${m.name} (${m.steps.length}단계)`, sub: [{ label: '실행', on: () => app.run('macro.play', { index: i }) }, { label: '여러 사진에 적용…', on: () => app.open('batch', { index: i }) }, { label: '이름 바꾸기…', on: () => app.open('rename', { value: m.name, on: v => { m.name = v; app.savePrefs(); app.emit('macro'); } }) }, { label: '지우기', on: () => { app.prefs.macros.splice(i, 1); app.savePrefs(); app.emit('macro'); } }] }))];

/* ---------- 두 판을 놓고 새로 그린다 ---------- */
export function mountPanels(app, host) {
  const open = { fx: null, filter: 0 }, draw = later(() => paint()); let seen = '';
  const body = (id, k) => { try { return { prop: () => propsPanel(app, draw, open), adjust: () => adjustPanel(app, draw), color: () => colorTab(app), info: () => infoTab(app), layers: () => layersPanel(app, draw), channels: () => channels(app), paths: () => paths(app), history: () => historyTab(app) }[id](); } catch (e) { console.error(k, e); return h('div.hollow', '이 패널을 그리지 못했습니다: ' + e.message); } };
  const tabs = (list, v, k) => h('div.tabs', { role: 'tablist' }, list.map(([id, n]) => h('button.tab', { key: id, role: 'tab', 'aria-selected': String(v === id), class: v === id ? 'on' : '', onclick: () => app.setPref(k, id) }, n)));
  const paint = () => { const p = app.prefs; host.style.width = p.panelW + 'px'; render(host, h('div.plate.up', { style: { flex: `${p.split} 1 0` } }, tabs(TOP, p.top, 'top'), h('div.pbody', { key: p.top, role: 'tabpanel' }, body(p.top, 'top'))),
    h('div.split', { role: 'separator', 'aria-label': '패널 높이 나누기', 'aria-orientation': 'horizontal', tabIndex: 0, onpointerdown: e => { const H = host.clientHeight, s = p.split; drag(e, (m, dx, dy) => { p.split = Math.max(.15, Math.min(.85, s + dy / H)); app.savePrefs(); draw(); }); }, ondblclick: () => { p.split = .5; app.savePrefs(); draw(); }, onkeydown: e => { const k = { ArrowUp: -.04, ArrowDown: .04 }[e.key]; if (k) { e.preventDefault(); p.split = Math.max(.15, Math.min(.85, p.split + k)); app.savePrefs(); draw(); } } }),
    h('div.plate.down', { style: { flex: `${1 - p.split} 1 0` } }, tabs(BOTTOM, p.bottom, 'bottom'), h('div.pbody', { key: p.bottom, role: 'tabpanel' }, body(p.bottom, 'bottom'))),
    h('div.wgrip', { role: 'separator', 'aria-label': '패널 너비', 'aria-orientation': 'vertical', onpointerdown: e => { const w = p.panelW; drag(e, (m, dx) => { p.panelW = Math.round(Math.max(248, Math.min(420, w - dx))); app.savePrefs(); draw(); app.layout?.(); }); } }));
    const at = `${app.doc?.state.active[0]}|${app.doc?.hi}|${p.bottom}`; if (at !== seen) { seen = at; host.querySelector('.plate.down .lr.on')?.scrollIntoView({ block: 'nearest' }); } };
  app.on('doc state actor prefs opts color macro info tool', draw); app.on('live', () => { if (app.prefs.top === 'prop' || app.modal) draw(); }); app.on('mouse view', () => { if (app.prefs.top === 'info') draw(); });
  app.mapLayers = mapLayers; app.panel = id => { if (id === 'fx') { app.prefs.top = 'prop'; const f = app.doc?.active?.fx; open.fx = open.fx && f?.some(x => x.type === open.fx) ? open.fx : f?.at(-1)?.type; app.setPref('top', 'prop'); requestAnimationFrame(() => requestAnimationFrame(() => host.querySelector('.fxi.open')?.scrollIntoView({ block: 'nearest' }))); return; } app.setPref(TOP.some(t => t[0] === id) ? 'top' : 'bottom', id); }; app.openFx = id => { open.fx = id; app.panel('fx'); }; paint(); return draw;
}
export { encodeImage, swatch };
