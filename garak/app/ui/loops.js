// 오른쪽 브라우저: 가락이 만든 루프와 내 맥의 소리 폴더

import { h, icon, render, later } from './dom.js';
import { whole } from './hangul.js';
import { ib, seg } from './controls.js';
import { menu } from './pop.js';
import { LOOPS, LCATS } from '../music/loops.js';
import { patch, fullInst, fullFx } from '../music/patches.js';
import { loopRegion } from '../commands.js';
import { song, cells, zonesOf } from '../engine/compile.js';
import { track, usePatch, isDrum } from '../model/project.js';

const ext = /\.(wav|aiff?|mp3|m4a|aac|flac|ogg|caf|midi?)$/i;
export function mountLoops(app, host) {
  let q = '', cat = '', tab = 'loops', list = null, at = '', busy = false; const p = app.prefs;
  /** 보이지 않는 트랙에 루프를 얹어 되풀이한다. 곡의 빠르기와 화음을 따른다 */
  const listen = l => { const a = app.audio; if (a.previewing === l.id) { a.preview(null); return; } const P = app.P, r = loopRegion(l, P), t = usePatch(track('inst', { name: 'try' }), patch(l.patch)), cx = app.assets.ctx(), T = { ...t, id: '~try', cells: { x: { ...r, b: 0, lp: 0 } }, regions: [] }, z = ['sf', 'sampler'].includes(T.inst.type) ? zonesOf(T, cx) : null; a.preview({ tag: l.id, inst: T.inst, zones: z, drum: isDrum(T), fx: T.fx, ...song(T, P, cx), cells: cells(T, P, cx) }); draw(); };
  const scan = async (dir, picked) => { busy = true; draw(); try { list = await app.bridge.scan(dir, picked); at = dir; } catch (e) { app.fail(Object.assign(e, { soft: true })); list = []; } busy = false; draw(); };
  const hear = async f => { const a = app.audio; if (a.previewing === f.path) { a.audition(null); a.previewing = null; return draw(); } a.previewing = f.path; draw(); try { const ch = await app.assets.decode(await app.bridge.read(f.path), f.name), id = '~file'; a.asset(id, ch); if (a.previewing === f.path) a.audition(id, -6); } catch (e) { a.previewing = null; app.fail(Object.assign(e, { soft: true })); draw(); } };
  const start = data => e => { e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('text/garak', JSON.stringify(data)); };
  const row = (id, ic, name, sub, play, add, data) => h('div.lprow', { key: id, class: app.audio.previewing === id ? 'on' : '', draggable: true, ondragstart: start(data), ondblclick: add }, h('button.lpp', { 'aria-label': (app.audio.previewing === id ? '멈추기: ' : '들어 보기: ') + name, onclick: play }, icon(app.audio.previewing === id ? 'stop' : 'play', 13)), h('div.lpn', h('b', name), h('small', sub)), ib('plus', '곡에 놓기: ' + name, add, { size: 14 }));
  const draw = later(() => {
    const on = !app.atHome && !!app.P && p.sideR === 'loops' && !app.chatOpen; host.hidden = !on; if (!on) { if (app.audio.previewing) { app.audio.preview(null); app.audio.previewing = null; } return; } const T = q.trim().toLowerCase(); let body;
    if (tab === 'loops') { const L = LOOPS.filter(l => (!cat || l.cat === cat) && (!T || (l.name + ' ' + l.cat + ' ' + (l.tags || []) + ' ' + l.patch).toLowerCase().includes(T))); body = [h('div.lcats', [['', '모두'], ...LCATS.map(c => [c, c])].map(([k, n]) => h('button.tog', { key: k, class: cat === k ? 'on' : '', onclick: () => { cat = k; draw(); } }, n))), h('div.lscroll', L.map(l => row(l.id, 'loops', l.name, `${l.cat} · ${l.bars}마디 · ${l.patch}`, () => listen(l), () => app.run('loop.add', { loop: l.id, at: app.map.barStart(app.audio.at) }), { loop: l.id, name: l.name, bars: l.bars })), L.length ? null : h('p.faint.padx', '맞는 루프가 없습니다')), h('p.faint.padx.foot', '루프는 음으로 되어 있어 곡의 빠르기·조·화음을 그대로 따라갑니다. 끌어서 트랙이나 라이브 루프 칸에 놓으세요.')]; }
    else { const L = (list || []).filter(f => ext.test(f.name) && (!T || f.name.toLowerCase().includes(T))).slice(0, 400); body = [h('div.row.padx', h('button.btn.sm', { onclick: async () => { const d = await app.bridge.folderDialog(); if (d) { app.setPref('folder', d); scan(d, true); } } }, icon('folder', 14), at ? '다른 폴더' : '폴더 고르기'), h('span.faint.ell', at ? at.split('/').pop() : '')), h('div.lscroll', busy ? h('p.faint.padx', '읽는 중…') : L.map(f => row(f.path, 'wave', f.name.normalize('NFC').replace(/\.[^.]+$/, ''), (f.dir ? f.dir + ' · ' : '') + f.name.split('.').pop().toUpperCase(), () => /midi?$/i.test(f.name) ? app.importTo([f.path], app.audio.at) : hear(f), () => app.importTo([f.path], app.map.barStart(app.audio.at)), { path: f.path, name: f.name })), !busy && !L.length ? h('p.faint.padx', at ? '소리 파일이 없습니다' : '내 맥에 있는 소리 폴더를 고르면 여기서 들어 보고 끌어 넣을 수 있습니다') : null)]; }
    render(host, h('div.phd', seg({ v: tab, options: [['loops', '루프'], ['files', '내 소리']], label: '찾을 곳', on: v => { tab = v; if (v === 'files' && !list && p.folder) scan(p.folder); draw(); } }), h('span.grow'), ib('x', '닫기', () => app.setPref('sideR', ''), { size: 14 })), h('div.sfind', icon('search', 14), h('input.num.find', { type: 'text', placeholder: tab === 'loops' ? '느낌이나 악기로 찾기' : '파일 이름으로 찾기', 'aria-label': '찾기', spellcheck: false, value: q, oninput: e => { q = whole(e.target.value); draw(); } })), ...body); });
  app.on('doc prefs shell chat', draw); app.on('auditioned', () => { app.audio.previewing = null; draw(); }); draw(); void menu; void fullInst; void fullFx;
}
