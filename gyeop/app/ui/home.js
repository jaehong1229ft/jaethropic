// 처음 화면과 '겹 보기'(레이어를 벌려서 보는 화면).

import { flatLayers, updateLayer, TYPE_NAMES } from '../engine/doc.js';
import { h, icon, render, clamp } from './dom.js';
import { ib } from './controls.js';
import { ask, menu } from './pop.js';
import { recoverList, recover } from '../files.js';
import { WHO } from './view.js';

/* 처음 화면의 종이 다섯 장. 연습용 그림의 레이어와 같은 순서다 */
const SHEETS = [
  '<rect width="320" height="214" fill="#cfe0f4"/><rect y="120" width="320" height="94" fill="#f6e3d3"/>',
  '<circle cx="222" cy="74" r="34" fill="#f7c9a6"/>',
  '<path d="M0 128C44 96 82 100 120 122S210 156 320 104V214H0Z" fill="#b9d3c8"/>',
  '<path d="M0 170C60 138 118 150 170 172S270 190 320 158V214H0Z" fill="#8fb4b0"/>',
  '<path d="M70 62h54a13 13 0 0 0 0-26 20 20 0 0 0-38-6 15 15 0 0 0-22 13 10 10 0 0 0 6 19Z" fill="#fff"/><path d="M168 40h34a8 8 0 0 0 0-16 13 13 0 0 0-24-3 10 10 0 0 0-10 19Z" fill="#fff" opacity=".85"/>',
];
export function mountHome(app, host) {
  let rec = [], spread = .55, over = false; const paint = () => { const on = app.atHome || !app.doc; host.hidden = !on; if (!on) { render(host); return; } const R = app.recents || [];
    render(host, h('div.hw', { class: rec.length || R.length ? 'has' : '' }, h('section.hero', h('button.sheets', { 'aria-label': '연습용 그림 열기', onclick: () => app.run('app.sample'), onpointermove: e => { const b = e.currentTarget.getBoundingClientRect(); spread = clamp((e.clientX - b.left) / b.width, 0, 1); over = true; paint(); }, onpointerleave: () => { spread = .55; over = false; paint(); }, style: { '--s': spread } }, SHEETS.map((s, i) => h('i', { key: i, style: { '--i': i }, html: `<svg viewBox="0 0 320 214">${s}</svg>` })), h('span.sheett', over ? '눌러서 연습용 그림을 엽니다' : '겹마다 따로 고칩니다')),
      h('div.htext', h('h1', '겹'), h('p', '사진을 여러 겹으로 나눠 고치고, Claude와 GPT에게 같은 캔버스를 맡깁니다.'), h('div.row.wrap', h('button.btn.pri.lg', { onclick: () => app.run('file.open') }, '사진 열기'), h('button.btn.lg', { onclick: () => app.open('new') }, '새로 만들기')), h('p.faint', '사진을 창에 끌어다 놓거나 ⌘V로 붙여도 열립니다'))),
      rec.length ? h('section.recsec', h('h2', '저장하지 못한 작업'), h('div.grid', rec.map(x => h('div.card.warn', { key: x.id }, h('button.cimg', { 'aria-label': x.name + ' 되살리기', style: x.thumb ? { backgroundImage: `url(${x.thumb})` } : {}, onclick: async () => { await recover(app, x); rec = rec.filter(q => q !== x); app.atHome = false; app.emit('shell'); paint(); } }), h('div.cname', h('b', x.name), h('span', ago(x.t) + ' 자동 저장')), h('div.row', h('button.btn.sm', { onclick: async () => { await recover(app, x); rec = rec.filter(q => q !== x); app.atHome = false; app.emit('shell'); paint(); } }, '되살리기'), h('button.btn.sm', { onclick: async () => { if (!await ask('저장하지 못한 작업 버리기', `‘${x.name}’의 자동 저장본을 지웁니다. 지운 뒤에는 되살릴 수 없습니다.`, '버리기')) return; await app.bridge.autosave.drop(x.id); rec = rec.filter(q => q !== x); paint(); } }, '버리기')))))) : null,
      R.length ? h('section.recents', h('h2', '최근'), h('div.grid', R.slice(0, 24).map(r => h('button.card', { key: r.path, title: r.path, onclick: () => { app.atHome = false; app.run('file.openPath', { path: r.path }); }, oncontextmenu: e => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ label: '열기', on: () => app.run('file.openPath', { path: r.path }) }, { label: 'Finder에서 보기', on: () => app.bridge.reveal?.(r.path) }, { label: '목록에서 빼기', on: async () => { app.recents = await app.bridge.recent.drop(r.path); paint(); } }]); } }, h('span.cimg', { style: r.thumb ? { backgroundImage: `url(${r.thumb})` } : {} }), h('span.cname', h('b', r.name), h('span', `${r.w} × ${r.h}`)))))) : null)); };
  const load = async () => { try { app.recents = await app.bridge.recent?.list() || []; rec = await recoverList(app); } catch (e) { console.warn(e); } paint(); app.emit('menu'); };
  app.on('recent', load); app.on('doc shell', paint); app.home = () => { app.finish(true); app.atHome = !app.atHome || !app.doc; app.emit('shell'); app.view.draw(); load(); }; load();
}
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? '방금' : m < 60 ? m + '분 전' : m < 1440 ? Math.round(m / 60) + '시간 전' : Math.round(m / 1440) + '일 전'; };

/* ---------- 겹 보기 ---------- */
/** 레이어를 한 장씩 벌려 놓는다. 눌러서 고르고, 끌어서 돌려 본다 */
export function openStack(app) {
  const d = app.doc; app.finish(true); const s = d.state, list = flatLayers(s.layers).filter(l => l.type !== 'group'), k = Math.min(1, 620 / Math.max(s.w, s.h), (innerHeight * .62) / s.h), w = Math.round(s.w * k), H = Math.round(s.h * k); let rx = 56, rz = -32, hov = null, done = false; const back = document.activeElement;
  // 기울여 놓은 한 장의 높이를 빼고 남은 자리를 장 수로 나눠 간격을 정한다. 장이 많아도 창을 벗어나지 않는다
  const tilt = Math.PI / 180, tall = (w * Math.sin(-rz * tilt) + H * Math.cos(rz * tilt)) * Math.cos(rx * tilt); let gap = clamp(((innerHeight - 56) * .84 - tall) / (Math.max(2, list.length - 1) * Math.sin(rx * tilt)), 8, 84);
  const el = document.createElement('div'); el.className = 'stackv3'; el.tabIndex = -1; document.body.append(el); app.hold('stack', '겹 보기');
  const solo = l => ({ ...l, vis: true, op: 1, fill: 1, clip: false, mode: 'normal', mask: l.mask, fx: l.fx }), pics = new Map();
  const close = () => { if (done) return; done = true; el.remove(); app.release('stack'); removeEventListener('keydown', key, true); back?.focus?.({ preventScroll: true }); }, key = e => { if (e.key === 'Escape' || (e.key === 'Enter' && !e.target.closest('button'))) { e.preventDefault(); e.stopPropagation(); close(); } }; addEventListener('keydown', key, true);
  const choose = l => { d.soft({ active: [l.id], target: 'px' }); app.panel('layers'); close(); };
  const draw = () => { if (done) return; const at = d.state, n = list.length; render(el, h('div.s3top', h('h2', '겹 보기'), h('span.faint', '눌러서 고르고, 빈 곳을 끌어 돌려 봅니다'), h('span.grow'), h('label.s3g', '간격', h('input', { type: 'range', min: 4, max: 160, value: gap, 'aria-label': '겹 사이 간격', oninput: e => { gap = +e.target.value; draw(); } })), h('button.btn', { onclick: close }, '닫기')),
    h('div.s3area', { onpointerdown: e => { if (e.target.closest('.sheet')) return; const x = e.clientX, y = e.clientY, a = rz, b = rx, t = e.currentTarget; t.setPointerCapture(e.pointerId); t.onpointermove = m => { rz = a + (m.clientX - x) * .3; rx = clamp(b - (m.clientY - y) * .3, 0, 85); draw(); }; t.onpointerup = () => { t.onpointermove = null; }; } }, h('div.s3', { style: { width: w + 'px', height: H + 'px', transform: `rotateX(${rx}deg) rotateZ(${rz}deg)` } }, list.map((l, i) => { const x = app.doc.layer(l.id) || l, on = at.active.includes(l.id), z = (i - (n - 1) / 2) * gap; return h('button.sheet', { key: l.id, class: [on ? 'on' : '', x.vis ? '' : 'hid', x.by !== 'me' ? 'by-' + x.by : '', hov === l.id ? 'hov' : ''].join(' '), 'aria-label': `${l.name}, ${TYPE_NAMES[l.type]}`, style: { transform: `translateZ(${z}px)` }, onpointerenter: () => { hov = l.id; draw(); }, onpointerleave: () => { hov = null; draw(); }, onclick: () => choose(l) }, h('canvas', { width: w, height: H, update: c => { const p = pics.get(l.id); if (p && c._p !== p) { c._p = p; c.width = p.w; c.height = p.h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.data), p.w, p.h), 0, 0); } } }), l.type === 'adjust' ? h('span.adjn', icon('half', 22), l.name) : null); })),
      h('div.s3names', [...list].reverse().map(l => h('button', { key: l.id, class: [at.active.includes(l.id) ? 'on' : '', hov === l.id ? 'hov' : '', l.by !== 'me' ? 'by-' + l.by : ''].join(' '), onpointerenter: () => { hov = l.id; draw(); }, onpointerleave: () => { hov = null; draw(); }, onclick: () => choose(l) }, h('span', l.name), l.by !== 'me' ? h('i.who', { class: l.by }, WHO[l.by]) : null))))); };
  draw(); el.focus(); (async () => { for (const l of list) { if (done) return; if (l.type !== 'adjust') { try { const p = app.comp.pixels([solo(l)], { x: 0, y: 0, w: s.w, h: s.h }, k); pics.set(l.id, p); } catch (e) { console.warn(e); } draw(); await new Promise(r => setTimeout(r)); } } })();
}
export { ib, updateLayer };
