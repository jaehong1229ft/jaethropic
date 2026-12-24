// 처음 화면: 재생선이 마우스를 따라오는 작은 곡 지도와 최근 프로젝트

import { h, icon, render, clamp } from './dom.js';
import { ask, menu } from './pop.js';
import { leftovers, openWork, settleOld } from '../files.js';

/* [색, 줄, 시작, 길이] — 연습용 곡의 모양을 단순하게 옮긴 그림 */
const MAP = [['#F0A79C', 0, 0, 64], ['#EFD68C', 1, 0, 64], ['#94CDE6', 2, 0, 30], ['#94CDE6', 2, 32, 32], ['#B9A7E6', 3, 32, 32], ['#A6D8A0', 4, 16, 14], ['#A6D8A0', 4, 48, 16]], BARS = 64;
const wave = (i, n) => { let d = ''; for (let k = 0; k < n; k++) { const v = 1 + 7 * Math.abs(Math.sin(k * 1.7 + i * 2.1) * Math.sin(k * .37 + i)); d += `M${k * 3 + 1.5} ${11 - v}v${v * 2}`; } return d; };
const mini = (r, W = 224, H = 84) => { const m = r.info?.map || [], e = Math.max(4, r.info?.end || 32), rh = Math.min(12, (H - 8) / Math.max(1, m.length)); return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${m.map(([c, L], i) => (L || []).map(([b, l]) => `<rect x="${(b / e * W).toFixed(1)}" y="${(5 + i * rh).toFixed(1)}" width="${Math.max(2, l / e * W - 1).toFixed(1)}" height="${(rh - 2).toFixed(1)}" rx="1.5" fill="${/^#[0-9a-f]{6}$/i.test(c) ? c : '#B4BCC9'}"/>`).join('')).join('')}</svg>`; };
export function mountHome(app, host) {
  let left = [], x = .36, over = false; const info = r => r.info ? `${Math.round(r.info.bpm)} BPM · 트랙 ${r.info.n} · ${Math.floor(r.info.dur / 60)}:${String(r.info.dur % 60).padStart(2, '0')}` : '';
  const paint = () => {
    const on = app.atHome || !app.doc; host.hidden = !on; document.body.classList.toggle('home', on); if (!on) { render(host); return; } const R = app.recents || [];
    render(host, h('div.hw', { class: left.length || R.length ? 'has' : '' }, h('section.hero', h('button.demo', { 'aria-label': '연습용 곡 열기', onclick: () => app.demo(), onpointermove: e => { const b = e.currentTarget.getBoundingClientRect(); x = clamp((e.clientX - b.left) / b.width, 0, 1); over = true; paint(); }, onpointerleave: () => { x = .36; over = false; paint(); }, style: { '--x': x } }, h('span.dgrid'), MAP.map(([c, row, b, l], i) => h('i', { key: i, class: x * BARS > b && x * BARS < b + l ? 'lit' : '', style: { '--c': c, '--row': row, left: b / BARS * 100 + '%', width: l / BARS * 100 + '%' }, html: `<svg viewBox="0 0 ${l * 6} 22" preserveAspectRatio="none"><path d="${wave(i, l * 2)}" stroke="#23252d" stroke-opacity=".5" stroke-width="1.6" fill="none"/></svg>` })), h('span.dph'), h('span.dcap', over ? '눌러서 연습용 곡을 엽니다' : '')),
      h('div.htext', h('h1', '가락'), h('p', '녹음하고, 찍고, 섞습니다. Claude와 GPT가 같은 곡을 함께 만집니다.'), h('div.row.wrap', h('button.btn.pri.lg', { onclick: () => app.dlg('new') }, '새 프로젝트'), h('button.btn.lg', { onclick: () => app.openFiles() }, '열기'), app.doc ? h('button.btn.lg', { onclick: () => app.home() }, `‘${app.doc.name}’로 돌아가기`) : null), h('p.faint', '소리 파일이나 MIDI를 창에 끌어다 놓아도 열립니다'))),
      left.length ? h('section.recsec', h('h2', '저장하지 못한 작업'), h('div.grid', left.map(w => h('div.card.warn', { key: w.id }, h('button.cimg', { 'aria-label': w.name + ' 되살리기', html: mini(w), onclick: () => back(w) }), h('div.cname', h('b', w.name), h('span', ago(w.t) + ' 자동 보관')), h('div.row', h('button.btn.sm', { onclick: () => back(w) }, '되살리기'), h('button.btn.sm', { onclick: async () => { if (!await ask('저장하지 못한 작업 버리기', `‘${w.name}’의 자동 보관본을 지웁니다. 지운 뒤에는 되살릴 수 없습니다.`, '버리기')) return; await app.bridge.work.drop(w.id); left = left.filter(q => q !== w); paint(); } }, '버리기')))))) : null,
      R.length ? h('section.recents', h('h2', '최근'), h('div.grid', R.slice(0, 24).map(r => h('button.card', { key: r.path, title: r.path, onclick: () => app.openPath(r.path), oncontextmenu: e => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ label: '열기', on: () => app.openPath(r.path) }, { label: 'Finder에서 보기', on: () => app.bridge.reveal?.(r.path) }, { label: '목록에서 빼기', on: async () => { app.recents = await app.bridge.recent.drop(r.path); paint(); } }]); } }, h('span.cimg', { html: mini(r) }), h('span.cname', h('b', r.name), h('span', info(r))))))) : null)); };
  const back = async w => { left = left.filter(q => q !== w); await openWork(app, w).catch(e => app.fail(e)); paint(); };
  const load = async () => { try { app.recents = await app.bridge.recent?.list() || []; left = await leftovers(app); } catch (e) { console.warn(e); } paint(); app.emit('menu'); };
  app.on('recent', load); app.on('doc shell', paint);
  /** 처음 화면과 곡 사이를 오간다. close면 프로젝트를 닫는다 */
  app.home = async close => { if (close) { if (!await settleOld(app)) return; app.audio.stop(); app.open(null); app.atHome = true; } else { if (!app.doc) return; app.atHome = !app.atHome; if (app.atHome) app.audio.stop(); } app.emit('shell'); load(); }; load(); void icon;
}
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? '방금' : m < 60 ? m + '분 전' : m < 1440 ? Math.round(m / 60) + '시간 전' : Math.round(m / 1440) + '일 전'; };
