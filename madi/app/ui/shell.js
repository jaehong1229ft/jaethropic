// 창의 뼈대: 위 막대(가져오기, 작업, 칸 보이기, 공유, AI 단추), 칸 크기 조절, 오래 걸리는 일의 진행 표시.

import { h, icon, render, later, clamp } from './dom.js';
import { ib } from './controls.js';
import { menu, popover } from './pop.js';
import { menus, toPop, palette } from './menus.js';
import { importDialog } from '../files.js';

export const AI = [['claude', 'Claude'], ['gpt', 'GPT']];
/** 사용자가 준 로고 파일. 설치본에만 들어 있고, 없으면 글자로 대신한다 */
export const logo = (app, who, size = 20) => app.logos?.[who] ? h('img.logo', { src: app.logos[who], alt: '', width: size, height: size, draggable: false, style: { objectViewBox: app.logoBox?.[who] || 'none' } }) : h('b.logot', { class: who }, who === 'claude' ? 'C' : 'G');

/** 그림 파일은 고치지 않고, 둘레의 빈 여백만 빼고 보이게 할 네모를 잰다 */
export async function frameLogos(app) {
  const out = {}; for (const [who] of AI) try {
    const url = app.logos?.[who]; if (!url) continue; const i = new Image(); i.src = url; await i.decode(); const n = 160, c = new OffscreenCanvas(n, n), g = c.getContext('2d', { willReadFrequently: true }), k = n / Math.max(i.naturalWidth, i.naturalHeight), w = Math.round(i.naturalWidth * k), H = Math.round(i.naturalHeight * k); g.fillStyle = '#fff'; g.fillRect(0, 0, n, n); g.drawImage(i, 0, 0, w, H); const d = g.getImageData(0, 0, w, H).data; let a = w, b = H, x1 = 0, y1 = 0; for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) { const j = (y * w + x) * 4; if (Math.min(d[j], d[j + 1], d[j + 2]) < 236) { if (x < a) a = x; if (x > x1) x1 = x; if (y < b) b = y; if (y > y1) y1 = y; } }
    if (x1 <= a || y1 <= b) continue; const s = Math.max(x1 - a, y1 - b) / 2 + 2, cx = (a + x1) / 2, cy = (b + y1) / 2, pc = (v, L) => Math.max(0, v / L * 100).toFixed(2) + '%'; out[who] = `inset(${pc(cy - s, H)} ${pc(w - cx - s, w)} ${pc(H - cy - s, H)} ${pc(cx - s, w)})`;
  } catch { /* 재지 못하면 그림 전체를 보인다 */ }
  app.logoBox = out; app.emit('shell'); app.emit('chat', app.chatWho);
}

const ring = v => h('span.ring', { 'aria-hidden': 'true', html: `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke-width="2.4"><circle cx="9" cy="9" r="6.6" stroke="currentColor" opacity=".25"/><circle cx="9" cy="9" r="6.6" stroke="currentColor" stroke-linecap="round" transform="rotate(-90 9 9)" stroke-dasharray="${(41.47 * v).toFixed(2)} 42"/></svg>` });
const line = t => h('div.task', { key: t.id }, h('div.grow', h('b', t.title), h('div.pbar', h('i', { style: { width: Math.round(t.at * 100) + '%' } })), t.note ? h('small', t.note) : null), h('button.mini', { 'aria-label': '멈추기', title: '멈추기', onclick: () => t.stop() }, icon('x', 13)));
function tasksPop(app, el) { const p = popover(el, () => h('div.tasks', h('h3', '하고 있는 일'), app.tasks.size ? [...app.tasks.values()].map(line) : h('p.faint', '지금은 하는 일이 없습니다. 가져오기, 분석, 내보내기가 여기에 나타납니다.')), { label: '하고 있는 일', onClose: () => off() }), off = app.on('tasks', () => p.update()); }

function bar(app) {
  const d = app.doc, T = [...app.tasks.values()], at = T.length ? T.reduce((a, t) => a + t.at, 0) / T.length : 0, V = app.visible || {}, tog = (id, ic, label, key) => ib(ic, `${label} ${V[id] ? '숨기기' : '보기'}`, () => app.panel(id), { on: V[id], key, size: 17 });
  return h('div.tbar', { class: app.bridge.mac ? 'mac' : '', ondblclick: e => { if (e.target.matches('.tbar,.grow,.libn,.libn *')) app.bridge.zoomWindow?.(); } },
    app.bridge.mac ? null : h('button.ib', { 'aria-label': '메뉴', title: '메뉴', onclick: e => menu(e.currentTarget, menus(app).map(m => ({ label: m.label, sub: toPop(app, m.items) }))) }, icon('command', 17)),
    h('div.row.tight', ib('import', '미디어 가져오기', () => importDialog(app).catch(e => app.fail(e)), { key: '⌘I' }), ib('mic', '내레이션 녹음', () => app.dlg('voice'), { key: '⌥⌘8', off: !app.S }), ib('keyword', '키워드 편집', () => app.dlg('keywords'), { key: '⌘K', off: !app.sel.clips.length }), h('button.ib', { 'aria-label': T.length ? `하고 있는 일 ${T.length}개` : '하고 있는 일', title: '하고 있는 일', class: T.length ? 'busy' : '', onclick: e => tasksPop(app, e.currentTarget) }, T.length ? ring(at) : icon('check', 17))),
    h('span.grow'), h('div.libn', { title: d?.path || '' }, h('b', d?.name || ''), app.saveError ? h('small.bad', '저장하지 못함') : null), h('span.grow'),
    h('button.find', { onclick: () => palette(app), 'aria-label': '명령 찾기', title: '명령 찾기 (⇧⌘P)' }, icon('search', 15), h('span', '명령 찾기')),
    h('div.row.tight', { role: 'group', 'aria-label': '보이는 칸' }, tog('browser', 'browser', '브라우저', '⌃⌘1'), tog('timeline', 'timeline', '타임라인', '⌃⌘2'), tog('inspector', 'inspector', '인스펙터', '⌘4')),
    ib('share', '공유(내보내기)', () => app.dlg('export'), { key: '⌘E', off: !app.S || !app.end }),
    h('div.ais', { role: 'group', 'aria-label': 'AI와 함께 작업' }, AI.map(([id, n]) => h('button.aib', { key: id, class: [id, app.chatWho === id && app.chatOpen ? 'on' : '', app.aiBusy?.[id] ? 'busy' : ''].join(' '), 'aria-pressed': String(app.chatWho === id && !!app.chatOpen), 'aria-label': `${n}와 채팅하며 함께 작업`, title: `${n}와 함께 작업 (${id === 'claude' ? '⌥⌘9' : '⌥⌘0'})`, onclick: () => app.chat(id) }, logo(app, id, 20)))));
}

/** 칸마다 가질 수 있는 가장 작은 크기와 처음 크기 */
export function mountShell(app, el) {
  const root = el.root, st = root.style, draw = later(() => render(el.top, bar(app))), hud = later(() => { const L = [...app.tasks.values()].filter(t => !t.back); render(el.hud, L.length ? h('div.hudbox', L.slice(0, 3).map(line)) : null); }); let tight = 'browser';
  const layout = app.layout = () => {
    const p = app.prefs, W = innerWidth, H = innerHeight - 44, chat = app.chatOpen ? clamp(p.chatW, 300, Math.min(560, Math.round(W * .42))) : 0, R = W - chat, small = R < 900, V = app.visible = { browser: p.browser && !(small && p.inspector && tight !== 'browser'), inspector: p.inspector && !(small && p.browser && tight === 'browser'), timeline: p.timeline, chat: !!chat };
    V.side = V.browser && p.sidebar && R > 700; const insp = V.inspector ? clamp(p.inW, 274, Math.min(520, Math.max(274, Math.round(R * .4)))) : 0, side = V.side ? clamp(p.sideW, 150, 320) : 0, room = R - insp - side, brow = V.browser ? clamp(p.brW || Math.round(room * .46), 200, Math.max(200, room - 330)) : 0, low = V.timeline ? clamp(p.tlH, 190, Math.max(190, H - 236)) : 0;
    const size = { chat, insp, side, brow, low }; for (const k in size) st.setProperty('--' + k, size[k] + 'px'); const ix = V.timeline && p.index ? clamp(p.indexW, 200, 420) : 0, fx = V.timeline && p.fx ? clamp(p.fxW, 220, 460) : 0; st.setProperty('--ix', ix + 'px'); st.setProperty('--fx', fx + 'px');
    el.side.hidden = !side; el.brow.hidden = !brow; el.insp.hidden = !insp; el.lower.hidden = !low; el.index.hidden = !ix; el.fx.hidden = !fx; el.meters.hidden = !low || !p.meters; el.chat.hidden = !chat; for (const g of root.querySelectorAll('.grip')) g.hidden = !{ side, brow, insp, low, chat, ix, fx }[g.dataset.g]; app.emit('layout');
  };
  /** 칸을 보이거나 숨긴다. 자리가 모자라 가려져 있던 칸이면 다른 칸과 바꿔 보인다 */
  app.panel = (k, on) => { const v = app.visible[k], want = on ?? !v; if (want && ['browser', 'inspector'].includes(k)) tight = k; if (want && app.prefs[k] && !v) return layout(), draw(); if (app.prefs[k] !== want) app.setPref(k, want); };
  // 칸 사이의 선을 끌면 크기가 바뀌고, 두 번 누르면 처음 크기로 돌아간다
  const GRIP = { side: ['sideW', 1, 0, 208], brow: ['brW', 1, 0, 0], insp: ['inW', -1, 0, 318], low: ['tlH', 0, -1, 372], chat: ['chatW', -1, 0, 356], ix: ['indexW', 1, 0, 250], fx: ['fxW', -1, 0, 300] };
  for (const g of root.querySelectorAll('.grip')) { const [k, dx, dy, def] = GRIP[g.dataset.g]; g.onpointerdown = e => { if (e.button) return; e.preventDefault(); const v0 = parseFloat(getComputedStyle(root).getPropertyValue('--' + g.dataset.g)), x = e.clientX, y = e.clientY; g.setPointerCapture(e.pointerId); g.classList.add('on'); g.onpointermove = m => { app.prefs[k] = Math.max(80, Math.round(v0 + (m.clientX - x) * dx + (m.clientY - y) * dy)); layout(); }; g.onpointerup = g.onpointercancel = () => { g.onpointermove = g.onpointerup = null; g.classList.remove('on'); const q = parseFloat(getComputedStyle(root).getPropertyValue('--' + g.dataset.g)); app.setPref(k, q); }; }; g.ondblclick = () => app.setPref(k, def); }
  const SHAPE = new Set(['browser', 'inspector', 'timeline', 'sidebar', 'index', 'fx', 'meters', 'sideW', 'brW', 'inW', 'tlH', 'chatW', 'indexW', 'fxW']); app.on('prefs', k => { if (SHAPE.has(k)) { if (['browser', 'inspector'].includes(k) && app.prefs[k]) tight = k; layout(); } draw(); }); app.on('shell', () => { layout(); draw(); }); app.on('lib sel saved ai chat view', draw); app.on('tasks', () => { draw(); hud(); }); addEventListener('resize', layout); layout(); draw();
}
