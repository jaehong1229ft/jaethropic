// 창의 뼈대: 제목 줄(문서 탭, AI 단추), 도구 막대, 옵션 막대, 상태 표시.

import { h, icon, render, later, clamp } from './dom.js';
import { ib, swatch, drag } from './controls.js';
import { menu, popover, toast } from './pop.js';
import { RAIL, groupTools } from './tools/view.js';
import { menus, toPop, palette } from './menus.js';
import { closeDoc } from '../files.js';
import { WHO } from './view.js';

export const AI = [['claude', 'Claude'], ['gpt', 'GPT']];
/** 사용자가 준 로고 파일. 설치본에만 들어 있고, 없으면 글자로 대신한다 */
export const logo = (app, who, size = 20) => app.logos?.[who] ? h('img.logo', { src: app.logos[who], alt: '', width: size, height: size, draggable: false }) : h('b.logot', { class: who }, who === 'claude' ? 'C' : 'G');

function titleBar(app) {
  const d = app.doc; return h('div.tb', { class: app.bridge.mac ? 'mac' : '', ondblclick: e => { if (e.target.classList.contains('tb') || e.target.classList.contains('tabsb')) app.bridge.zoomWindow?.(); } },
    app.bridge.mac ? null : h('button.ib', { 'aria-label': '메뉴', title: '메뉴', onclick: e => menu(e.currentTarget, menus(app).map(m => ({ label: m.label, sub: toPop(app, m.items) }))) }, icon('command', 17)),
    ib('home', '처음 화면', () => app.home(), { on: app.atHome, size: 17 }),
    h('div.tabsb', { role: 'tablist', 'aria-label': '열린 문서' }, app.docs.map(x => h('div.dt', { key: x.key, class: x === d && !app.atHome ? 'on' : '', role: 'tab', tabIndex: 0, 'aria-selected': String(x === d && !app.atHome), title: x.file || x.source || x.name, onpointerdown: e => { if (e.button === 1) { e.preventDefault(); closeDoc(app, x); } else if (!e.button && !e.target.closest('button')) { app.atHome = false; app.show(x); app.emit('shell'); } }, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { app.atHome = false; app.show(x); app.emit('shell'); } } }, h('span', x.name), h('button.dx', { 'aria-label': `${x.name} 닫기${x.dirty ? ' (저장 안 됨)' : ''}`, class: x.dirty ? 'dirty' : '', onclick: e => { e.stopPropagation(); closeDoc(app, x).catch(e => app.fail(e)); } }, icon('x', 13))))),
    app.docs.length ? h('button.ib', { 'aria-label': '새로 만들거나 열기', title: '새로 만들거나 열기', onclick: e => menu(e.currentTarget, [{ label: '새로 만들기…', key: '⌘N', on: () => app.open('new') }, { label: '열기…', key: '⌘O', on: () => app.run('file.open') }]) }, icon('plus', 16)) : null, h('span.grow'),
    h('button.find', { onclick: () => palette(app), 'aria-label': '명령 찾기' }, icon('search', 15), h('span', '명령 찾기'), h('kbd', '⌘K')), h('button.btn.sm', { disabled: !d, onclick: () => app.open('export') }, '내보내기'),
    h('div.ais', { role: 'group', 'aria-label': 'AI와 함께 작업' }, AI.map(([id, n]) => h('button.aib', { key: id, class: [id, app.chatWho === id && app.chatOpen ? 'on' : '', app.aiBusy?.[id] ? 'busy' : ''].join(' '), 'aria-pressed': String(app.chatWho === id && !!app.chatOpen), 'aria-label': `${n}와 채팅하며 함께 작업`, title: `${n}와 함께 작업 (${id === 'claude' ? '⌥⌘1' : '⌥⌘2'})`, onclick: () => app.chat(id) }, logo(app, id, 22)))));
}

/* ---------- 도구 막대 ---------- */
let holdTimer = 0;
function flyout(app, g, el) {
  popover(el, p => h('div.menu', { role: 'menu' }, groupTools(app, g).map(t => h('button.mi', { key: t.id, role: 'menuitemradio', 'aria-checked': String(app.tool === t.id), class: app.tool === t.id ? 'on' : '', title: t.hint || '', onclick: () => { p.close(); app.setTool(t.id); } }, h('span.mk', icon(t.icon, 17)), h('span.ml', t.name), t.key ? h('kbd', t.key) : null))), { side: 'right', cls: 'menupop', label: '같은 칸의 도구' });
}
function rail(app) {
  const no = !app.doc || app.atHome; return h('div.rail.plate', { role: 'toolbar', 'aria-label': '도구', 'aria-orientation': 'vertical' }, RAIL.map(([name, groups], n) => h('div.rg', { key: name, role: 'group', 'aria-label': name }, groups.map(g => {
    const L = groupTools(app, g), cur = L.find(t => t.id === app.tool), t = cur || L.find(x => x.id === app.prefs.groups[g]) || L[0]; return h('button.tool', { key: g, class: cur ? 'on' : '', disabled: no, 'aria-label': t.name, 'aria-pressed': String(!!cur), title: `${t.name}${t.key ? ` (${t.key})` : ''}`, onpointerdown: e => { if (e.button || L.length < 2) return; const el = e.currentTarget; clearTimeout(holdTimer); holdTimer = setTimeout(() => { el._long = true; flyout(app, g, el); }, 280); }, onpointerup: () => clearTimeout(holdTimer), onpointerleave: () => clearTimeout(holdTimer), oncontextmenu: e => { e.preventDefault(); if (L.length > 1) flyout(app, g, e.currentTarget); }, onclick: e => { const el = e.currentTarget; if (el._long) { el._long = false; return; } if (cur && L.length > 1) flyout(app, g, el); else app.setTool(t.id); } }, icon(t.icon, 19), L.length > 1 ? h('i.more') : null);
  }))), h('div.rg.cols', h('div.fb', swatch({ color: app.bg, label: '배경색', side: 'right', cls: 'bgc', on: (c, d) => app.setBg(c, d) }), swatch({ color: app.fg, label: '전경색', side: 'right', cls: 'fgc', on: (c, d) => app.setFg(c, d) })), ib('swap', '두 색 바꾸기', () => app.swapColors(), { key: 'X', size: 14, cls: 'mini' })));
}

/* ---------- 옵션과 상태 ---------- */
/** 옵션이 넘치면 오른쪽 끝을 흐리게 해 더 있다는 것을 알린다 */
const cut = el => el && el.toggleAttribute('data-cut', el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
function options(app) {
  const t = app.toolDef; if (!app.doc || app.atHome || !t) return null; let o; try { o = t.options?.() || []; } catch (e) { console.error(e); o = [h('span.tip', '옵션을 그리지 못했습니다')]; }
  return h('div.opts.plate', { role: 'toolbar', 'aria-label': t.name + ' 옵션', class: app.modal ? 'modal' : '', onscroll: e => cut(e.currentTarget), onwheel: e => { if (!e.deltaX && !e.shiftKey) e.currentTarget.scrollLeft += e.deltaY; } }, h('span.oname', icon(t.icon, 17), h('b', t.name)), h('i.vr'), o);
}
const ZOOMS = [25, 50, 100, 200, 400];
function status(app) {
  const d = app.doc; if (!d || app.atHome) return null; const s = d.state, w = app.work, t = app.toolDef; return h('div.stat', h('div.pill', h('button', { 'aria-label': '확대 비율', title: '확대 비율', onclick: e => menu(e.currentTarget, [{ label: '화면에 맞추기', key: '⌘0', on: () => app.run('view.fit') }, ...ZOOMS.map(z => ({ label: z + '%', on: () => app.view.setZoom(z / 100 / app.view.dpr) }))]) }, (app.view.percent < 10 ? app.view.percent.toFixed(1) : Math.round(app.view.percent)) + '%'), h('span', `${s.w} × ${s.h}`), s.sel ? h('span.selsz', `선택 ${s.sel.b.w} × ${s.sel.b.h}`) : null, app.rec ? h('button.flag.rec', { title: '하는 일을 매크로로 녹화하는 중입니다', onclick: () => app.run('macro.stop') }, h('i'), `녹화 끝내기 (${app.rec.count})`) : null, d.view.quick ? h('button.flag', { onclick: () => app.run('select.quick') }, '빠른 마스크 끄기') : null, s.target === 'mask' && d.active?.mask ? h('button.flag', { onclick: () => { d.view.showMask = false; d.soft({ target: 'px' }); } }, '마스크 고치는 중') : null, d.view.solo ? h('button.flag', { onclick: () => { d.view.solo = null; app.view.draw(true); app.emit('state', d); } }, '한 겹만 보는 중') : null, d.view.chan ? h('button.flag', { onclick: () => { d.view.chan = 0; app.view.draw(true); app.emit('state', d); } }, '채널 보는 중') : null),
    w ? h('div.pill.work', { role: 'status' }, h('i.spin'), h('span', w.label), w.t != null ? h('span.bar', h('i', { style: { width: Math.round(w.t * 100) + '%' } })) : null) : t?.hint && !app.prefs.noHints ? h('div.hint', t.hint) : null);
}

/** 판들을 놓고, 캔버스가 쓸 수 있는 빈 자리를 알려 준다 */
export function mountShell(app, el) {
  const draw = { tb: later(() => render(el.title, titleBar(app))), rail: later(() => { render(el.rail, rail(app)); layout(); }), opt: later(() => { render(el.opts, options(app)); cut(el.opts.firstElementChild); }), stat: later(() => render(el.stat, status(app))) };
  const G = 8; const layout = app.layout = () => {
    const show = app.prefs.showPanels && !app.atHome && !!app.doc, chat = app.chatOpen, tight = show && chat && innerWidth < 1120; document.body.classList.toggle('bare', !show); document.body.classList.toggle('tight', tight);   // 좁은 창에서는 채팅이 패널 자리를 잠시 쓴다
    document.body.classList.toggle('home', app.atHome || !app.doc); const cw = chat ? app.prefs.chatW : 0; el.stage.style.setProperty('--cw', cw ? cw + G + 'px' : '0px'); el.stage.style.setProperty('--pw', show && !tight ? app.prefs.panelW + G + 'px' : '0px'); const rw = show ? el.rail.offsetWidth + G : 0; el.stage.style.setProperty('--rw', rw + 'px');
    const n = { l: show ? rw + G : 0, t: show || app.modal ? 44 + G * 2 : 0, r: (show && !tight ? app.prefs.panelW + G * 2 : 0) + (cw ? cw + (show && !tight ? G : G * 2) : 0), b: 0 }, i = app.view.insets; if (n.l !== i.l || n.r !== i.r || n.t !== i.t) { app.view.insets = n; if (app.doc?.view.fit) app.view.fit(); else app.view.draw(); }
  };
  app.on('doc saved shell', () => { draw.tb(); draw.rail(); draw.opt(); draw.stat(); layout(); }); app.on('state', () => { draw.tb(); draw.opt(); draw.stat(); }); app.on('tool', () => { draw.rail(); draw.opt(); draw.stat(); layout(); }); app.on('color', () => { draw.rail(); draw.opt(); }); app.on('opts', draw.opt); app.on('view busy macro', draw.stat); app.on('live', () => { if (app.modal) draw.opt(); }); app.on('prefs', () => { layout(); draw.rail(); draw.opt(); draw.stat(); }); app.on('ai', draw.tb); addEventListener('resize', () => { draw.rail(); draw.opt(); });
  for (const f of Object.values(draw)) f(); layout();
  app.on('ran', ({ id, by, p }) => { if (by !== 'me') app.emit('airan', { id, by, p }); });
}
export { toast, drag, clamp, WHO };
