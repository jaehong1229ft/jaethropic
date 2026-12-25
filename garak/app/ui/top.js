// 위쪽 막대: 보기 단추, 재생, 계기판(자리·빠르기·박자·조), 전체 음량, AI 단추. 그 아래 도구 줄

import { h, icon, render, later, clamp } from './dom.js';
import { ib, pick, dragNum, drag, seg } from './controls.js';
import { menu, popover, toast } from './pop.js';
import { menus, toPop, palette } from './menus.js';
import { clock } from '../music/time.js';
import { ROOTS, SCALES, chordAt, chordName } from '../music/theory.js';
import { trackOf } from '../model/project.js';
import { TOOLS, SNAPS } from './arrange.js';

export const AI = [['claude', 'Claude'], ['gpt', 'GPT']];
/** 사용자가 준 로고 파일. 설치본에만 들어 있고, 없으면 글자로 대신한다 */
export const logo = (app, who, size = 20) => app.logos?.[who] ? h('img.logo', { src: app.logos[who], alt: '', width: size, height: size, draggable: false }) : h('b.logot', { class: who }, who === 'claude' ? 'C' : 'G');
const aiBtns = app => h('div.ais', { role: 'group', 'aria-label': 'AI와 함께 작업' }, AI.map(([id, n]) => h('button.aib', { key: id, class: [id, app.chatWho === id && app.chatOpen ? 'on' : '', app.aiBusy?.[id] ? 'busy' : ''].join(' '), 'aria-pressed': String(app.chatWho === id && !!app.chatOpen), 'aria-label': `${n}와 채팅하며 함께 작업`, title: `${n}와 함께 작업 (${id === 'claude' ? '⌥⌘1' : '⌥⌘2'})`, onclick: () => app.chat(id) }, logo(app, id, 22))));

export const KEYS = Object.entries(SCALES).filter(([k]) => k !== 'chromatic').map(([k, v]) => [k, v[0]]);
export function keyMenu(app, el) { const K = app.P.key; popover(el, p => h('div.stackv.keypop', h('b.cap', '으뜸음'), h('div.rootg', ROOTS.map((r, i) => h('button.tog', { key: r, class: app.P.key.root === i ? 'on' : '', onclick: () => { app.run('song.key', { root: i }); p.update(); } }, r))), h('b.cap', '음계'), h('div.scaleg', KEYS.map(([k, n]) => h('button.tog', { key: k, class: app.P.key.scale === k ? 'on' : '', onclick: () => { app.run('song.key', { root: app.P.key.root, scale: k }); p.update(); } }, n)))), { label: '조' }); void K; }
export function sigMenu(app, el, at) { const cur = app.map.sigAt(at ?? 0); menu(el, [[4, 4], [3, 4], [6, 8], [2, 4], [5, 4], [7, 8], [12, 8]].map(([n, d]) => ({ label: `${n}/${d}`, check: cur.n === n && cur.d === d, on: () => app.run('song.sig', { n, d, ...(at ? { at } : {}) }) }))); }

function lcd(app) {
  const P = app.P, a = app.audio, m = app.map; if (!P) return null; const b = Math.max(0, a.at), bpm = m.bpm(b), sg = m.sigAt(b), K = P.key;
  return h('div.lcd', { class: a.recording ? 'rec' : '' },
    h('div.lp', { title: '마디 · 박 · 칸 · 틱' }, h('span.pos', { 'data-pos': '' }), h('small', { 'data-clock': '' })), h('i.vr'),
    h('div.lc', dragNum({ v: bpm, min: 20, max: 300, step: 1, per: 3, label: '빠르기', cls: 'big', on: (v, done) => app.slide('song.tempo', { bpm: v, ...(P.tempo.length > 1 && b > 0 ? { at: m.at(b).b || undefined } : {}) }, 'bpm') && done, text: v => Number.isInteger(v) ? String(v) : v.toFixed(1) }), h('small', P.tempo.length > 1 ? '빠르기(바뀜)' : '빠르기')), h('i.vr'),
    h('button.lc', { onclick: e => sigMenu(app, e.currentTarget, m.sigAt(b).b), title: '박자표' }, h('b', `${sg.n}/${sg.d}`), h('small', '박자')), h('i.vr'),
    h('button.lc', { onclick: e => keyMenu(app, e.currentTarget), title: '조' }, h('b', `${ROOTS[K.root]} ${K.scale === 'major' ? '장조' : K.scale === 'minor' ? '단조' : SCALES[K.scale][0]}`), h('small', '조')), h('i.vr'),
    h('div.lc.ch', { title: '지금 화음' }, h('b', { 'data-chord': '' }), h('small', '화음')),
    h('div.cpu', { title: '소리 계산에 쓰는 힘', 'data-cpu': '' }, h('i')));
}
export const view = (app, k, v) => { const p = app.prefs; if (k === 'bottom') app.setPref('bottom', p.bottom === v ? '' : v); else app.setPref(k, v === undefined ? !p[k] : p[k] === v ? '' : v); };

function bar(app) {
  const a = app.audio, P = app.P, p = app.prefs, on = !!P && !app.atHome, M = P && trackOf(P, 'master');
  return h('div.tbar', { class: app.bridge.mac ? 'mac' : '', ondblclick: e => { if (e.target.classList.contains('tbar') || e.target.classList.contains('grow')) app.bridge.zoomWindow?.(); } },
    app.bridge.mac ? null : h('button.ib', { 'aria-label': '메뉴', title: '메뉴', onclick: e => menu(e.currentTarget, menus(app).map(m => ({ label: m.label, sub: toPop(app, m.items) }))) }, icon('command', 17)),
    h('div.row.tight', ib('home', '처음 화면', () => app.home(), { on: app.atHome, size: 17 }), on ? [ib('library', '라이브러리', () => view(app, 'library'), { on: p.library, key: 'Y' }), ib('inspector', '인스펙터', () => view(app, 'inspector'), { on: p.inspector, key: 'I' }), ib('smart', '스마트 컨트롤', () => view(app, 'bottom', 'smart'), { on: p.bottom === 'smart', key: 'B' }), ib('mixer', '믹서', () => view(app, 'bottom', 'mixer'), { on: p.bottom === 'mixer', key: 'X' }), ib('editor', '편집기', () => view(app, 'bottom', 'editor'), { on: p.bottom === 'editor', key: 'E' })] : null),
    h('span.grow'),
    on ? h('div.trans', { role: 'group', 'aria-label': '재생' }, ib('back', '처음으로', () => a.playing ? a.play(P.cycle.on ? P.cycle.a : 0) : a.seek(0), { key: 'Return' }), h('button.ib.pl', { 'aria-label': a.playing ? '멈춤' : '재생', title: (a.playing ? '멈춤' : '재생') + ' (스페이스)', class: a.playing ? 'on' : '', onclick: () => a.toggle() }, icon(a.playing ? 'stop' : 'play', 20)), h('button.ib.rc', { 'aria-label': '녹음', title: '녹음 (R)', class: a.recording ? 'on' : '', onclick: () => app.run('play.record') }, icon('record', 18)), ib('cycle', '되풀이', () => app.run('song.cycle', { on: !P.cycle.on }), { on: P.cycle.on, key: 'C', cls: 'cy' })) : null,
    on ? lcd(app) : null,
    on ? h('div.row.tight', ib('metro', '메트로놈', () => app.run('song.metro', { on: !P.metro.on }), { on: P.metro.on, key: 'K', cls: 'me1' }), ib('count', '녹음 전에 세기: ' + (p.countIn ? p.countIn + '마디' : '없음'), e => menu(e.currentTarget, [0, 1, 2].map(n => ({ label: n ? n + '마디 세고 녹음' : '세지 않고 바로', check: p.countIn === n, on: () => app.setPref('countIn', n) }))), { on: p.countIn > 0 }), ib('tuner', '튜너', () => app.dlg('tuner'), {})) : null,
    h('span.grow'),
    on ? h('div.mvol', { title: '전체 음량. 두 번 누르면 0 dB' }, icon('master', 15), h('div.tr', { role: 'slider', tabIndex: 0, 'aria-label': '전체 음량', 'aria-valuenow': M.vol, 'aria-valuemin': -60, 'aria-valuemax': 6, style: { '--t': clamp((M.vol + 48) / 54, 0, 1), '--a': 0, '--b': clamp((M.vol + 48) / 54, 0, 1) }, onkeydown: e => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (k) { e.preventDefault(); e.stopPropagation(); app.run('track.set', { track: 'master', vol: M.vol + k }); } }, onpointerdown: e => { const b = e.currentTarget.getBoundingClientRect(), f = m => clamp((m.clientX - b.left - 6) / (b.width - 12), 0, 1) * 54 - 48, go = m => app.slide('track.set', { track: 'master', vol: f(m) <= -47.5 ? -96 : f(m) }, 'mv'); app.newDrag(); go(e); drag(e, go); }, ondblclick: () => app.run('track.set', { track: 'master', vol: 0 }) }, h('i.fill'), h('i.knob')), h('span.mm', h('i', { 'data-mm': 'l' }), h('i', { 'data-mm': 'r' }))) : null,
    on ? h('div.row.tight', ib('typing', '컴퓨터 자판으로 연주', () => app.typing.toggle(), { on: app.typing?.on, key: '⌘K' }), ib('loops', '루프와 소리 찾기', () => { if (app.chatOpen && !p.sideR) app.closeChat?.(); view(app, 'sideR', 'loops'); }, { on: !!p.sideR && !app.chatOpen, key: 'O' })) : h('button.find', { onclick: () => palette(app), 'aria-label': '명령 찾기' }, icon('search', 15), h('span', '명령 찾기'), h('kbd', '⌘⇧P')),
    aiBtns(app));
}
function tools(app) {
  const p = app.prefs, P = app.P; if (!P || app.atHome) return null; const live = p.view === 'live', T = TOOLS.find(t => t[0] === app.tool), T2 = TOOLS.find(t => t[0] === app.tool2);
  return h('div.tools', h('div.row.tight.addt', ib('plus', '새 트랙', () => app.dlg('newTrack'), { key: '⌥⌘N', size: 17 }), ib('copy', '트랙 복제', () => app.run('track.dup'), { key: '⌘D', size: 15 }), ib('stack', '고른 트랙 묶기', () => app.run('track.group'), { key: '⇧⌘D', size: 15 })),
    seg({ v: p.view || 'tracks', label: '보기', options: [['tracks', '트랙', 'tracks'], ['live', '라이브 루프', 'grid']], on: v => app.setPref('view', v) }), h('i.vr'),
    live ? [h('button.btn.sm', { onclick: () => app.run('cell.scene') }, '장면 추가'), h('button.btn.sm', { onclick: () => app.run('cell.stop') }, '모두 멈춤')] : [
      h('button.toolb', { title: '도구 (T)', 'aria-label': '도구: ' + T[1], onclick: e => toolMenu(app, e.currentTarget) }, icon(T[2], 16), icon('down', 11)), h('button.toolb.t2', { title: '⌘를 누르는 동안의 도구', 'aria-label': '⌘ 도구: ' + T2[1], onclick: e => toolMenu(app, e.currentTarget, true) }, h('kbd', '⌘'), icon(T2[2], 15), icon('down', 11)), h('i.vr'),
      ib('auto', '오토메이션 보기', () => app.setPref('autoOn', !p.autoOn), { on: p.autoOn, key: 'A', size: 17 }), ib('marker', '전역 트랙(구간·빠르기·화음)', () => view(app, 'global'), { on: p.global, key: 'G', size: 16 }), ib('follow', '재생할 때 따라가기', () => view(app, 'follow'), { on: p.follow, size: 16 })],
    h('span.grow'), h('span.hintline', { 'data-hint': '' }), live ? null : [h('span.faint', '맞춤'), pick({ v: p.snap, options: SNAPS, on: v => app.setPref('snap', v), label: '자리 맞춤' }), h('i.vr'), h('div.zooms', icon('width', 14), h('input', { type: 'range', min: 0, max: 100, value: String(Math.round(app.arr?.zoomT('x') * 100 || 0)), 'aria-label': '가로 확대', oninput: e => app.arr.setZoomT('x', e.target.value / 100) }), h('input', { type: 'range', min: 0, max: 100, value: String(Math.round(app.arr?.zoomT('y') * 100 || 0)), 'aria-label': '트랙 높이', oninput: e => app.arr.setZoomT('y', e.target.value / 100) }), ib('full', '모두 보이게', () => app.arr.fit(), { key: 'Z', size: 15 }))]);
}
export function toolMenu(app, at, second) { menu(at, TOOLS.map(([id, n, ic, key]) => ({ label: n, icon: ic, key: second ? '' : key, check: (second ? app.tool2 : app.tool) === id ? true : undefined, on: () => { if (second) app.tool2 = id; else app.tool = id; app.emit('tool'); } }))); }

export function mountTop(app, top, tl) {
  const draw = later(() => { render(top, bar(app)); tick(true); }), dt = later(() => render(tl, tools(app))); app.on('doc state transport prefs shell sel saved', draw); app.on('ai chat', draw); app.on('doc prefs shell tool zoom', dt); draw(); dt();
  let was = ''; const q = s => top.querySelector(s); let peak = [0, 0];
  function tick(force) { const P = app.P; if (!P || app.atHome) return; const b = app.audio.beat, m = app.map, t = m.pos(b), s = `${t.bar}|${t.beat}|${t.div}|${t.tick}`; const e = q('[data-pos]'); if (!e) return; if (force || s !== was) { was = s; const cnt = app.audio.playing && app.audio.head[3]; e.innerHTML = cnt ? '<b>세는 중</b>' : `<b>${t.bar}</b><b>${t.beat}</b><i>${t.div}</i><i>${String(t.tick).padStart(3, '0')}</i>`; q('[data-clock]').textContent = clock(m.sec(b)); const c = P.chords.length ? chordAt(P.chords, b) : null; q('[data-chord]').textContent = c ? chordName(c) : '—'; } const l = app.audio.level('master'); ['l', 'r'].forEach((k, i) => { peak[i] = Math.max(l[i], peak[i] * .86); const x = q(`[data-mm=${k}]`); if (x) { const v = clamp((20 * Math.log10(peak[i] + 1e-6) + 54) / 54, 0, 1); x.style.transform = `scaleX(${v.toFixed(3)})`; x.style.background = peak[i] > .985 ? 'var(--rec)' : ''; } }); const c = q('[data-cpu] i'); if (c && app.frame % 30 === 0) c.style.height = clamp(app.audio.cpu * 100, 2, 100) + '%'; }
  app.on('frame', () => tick(false)); app.hint = t => { const x = tl.querySelector('[data-hint]'); if (x && x.textContent !== (t || '')) x.textContent = t || ''; }; void toast;
}
