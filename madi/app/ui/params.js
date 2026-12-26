// 인스펙터가 함께 쓰는 부품: 접히는 묶음, 키프레임 단추가 달린 값 줄, 글꼴 고르기, 효과의 값 줄.

import { h, icon, clamp } from './dom.js';
import { slider, numBox, field, check, pick, swatch, angle } from './controls.js';
import { menu, popover } from './pop.js';
import { whole } from './hangul.js';
import { val, keyed, hasKey, nextKey } from '../model/keys.js';
import { SEC } from '../model/time.js';

/** 값을 바꾸는 명령. 끄는 동안에는 기록 하나로 묶는다 */
export const slide = (app, id, p, done, key = '') => { const r = app.slide(id, p, 'in:' + key); if (done) app.newDrag(); return r; };

/* ───────── 묶음 ───────── */
/** 이름 줄을 누르면 접힌다. o: { on(켜짐), toggle, reset, more(메뉴 항목), open(처음 상태), drag } */
export function sec(app, id, title, body, o = {}) {
  const open = app.prefs.exp[id] ?? o.open ?? true, flip = () => app.setPref('exp', { ...app.prefs.exp, [id]: !open });
  return h('section.sec', { key: id, class: [open ? '' : 'shut', o.cls || '', o.on === false ? 'dim' : ''].join(' '), ...(o.props || {}) }, h('div.sech', o.toggle ? h('input', { type: 'checkbox', checked: o.on !== false, 'aria-label': title + ' 켜기', onchange: e => o.toggle(e.target.checked) }) : null, h('button.sect', { 'aria-expanded': String(open), onclick: flip, onpointerdown: o.drag }, h('span', title), icon(open ? 'down' : 'right', 12)), h('span.grow'), o.extra || null, o.reset ? h('button.mini', { 'aria-label': title + ' 되돌리기', title: '처음 값으로', onclick: o.reset }, icon('reset', 13)) : null, o.more ? h('button.mini', { 'aria-label': title + ' 메뉴', title: '더 보기', onclick: e => menu(e.currentTarget, o.more()) }, icon('dots', 14)) : null), open ? h('div.secb', typeof body === 'function' ? body() : body) : null);
}

/* ───────── 키프레임 ───────── */
/** 값 옆의 마름모. 채워진 것은 지금 자리에 키프레임이 있다는 뜻이고, 화살표는 앞뒤 키프레임으로 간다 */
export function kf(app, E, path, v) {
  const near = app.fd / 2, on = hasKey(v, E.t, near), any = keyed(v), go = d => { const t = nextKey(v, E.t, d, near); if (t != null) app.goto(E.e.abs + t - E.it.start); }, can = d => any && nextKey(v, E.t, d, near) != null;
  return h('span.kf', { class: any ? 'any' : '' }, any ? h('button.kn', { 'aria-label': '이전 키프레임', disabled: !can(-1), onclick: () => go(-1) }, icon('left', 11)) : null, h('button.kd', { class: on ? 'on' : '', 'aria-label': on ? '키프레임 지우기' : '키프레임 넣기', title: on ? '이 자리의 키프레임 지우기' : '이 자리에 키프레임 넣기', onclick: () => app.run(on ? 'key.remove' : 'key.add', { items: E.ids, param: path }), oncontextmenu: e => { e.preventDefault(); if (!any) return; menu({ x: e.clientX, y: e.clientY }, [...(on ? [['s', '부드럽게'], ['l', '곧게'], ['h', '멈췄다 바뀌게']].map(([k, n]) => ({ label: n, check: v.k.find(q => Math.abs(q[0] - E.t) <= near)?.[2] === k, on: () => app.run('key.ease', { item: E.it.id, param: path, ease: k }) })) : []), on ? '-' : null, { label: '키프레임 모두 지우기', on: () => app.run('key.remove', { items: E.ids, param: path, all: true }) }]); } }, h('i')), any ? h('button.kn', { 'aria-label': '다음 키프레임', disabled: !can(1), onclick: () => go(1) }, icon('right', 11)) : null);
}
/** 키프레임을 쓸 수 있는 줄 */
export const row = (app, E, path, v, ctl) => h('div.prm', { key: path }, ctl, E ? kf(app, E, path, v) : h('span.kf'));

/* ───────── 두 값 한 줄 ───────── */
export const pair = (label, [a, b], names, on, o = {}) => field(label, ...names.map((n, i) => h('label.xy', { key: n }, h('span', n), numBox({ v: [a, b][i], label: `${label} ${n}`, step: o.step ?? 1, min: o.min, max: o.max, unit: o.unit || '', on: (x, d) => on(i ? [a, x] : [x, b], d, i) }))));

/* ───────── 표에 적힌 효과 값 ───────── */
const stepOf = ([, , d, a, b]) => { const r = b - a; return r <= 4 ? .01 : r <= 40 && (d % 1 || a % 1 || r <= 12) ? .1 : 1; };
/** def: fxdefs.js의 한 줄, v: 지금 값(키프레임이면 풀지 않은 것), on(새 값, 끝) */
export function param(app, E, path, def, raw, on, o = {}) {
  const [label, type, d, a, b, unit] = def, v = val(raw, E?.t ?? 0, d); if (type === 'n') return row(app, E, path, raw, slider({ label, v, min: a, max: b, step: stepOf(def), def: d, unit: unit || '', on, log: unit === 'Hz' || (a > 0 && b / a >= 200) }));
  if (type === 'a') return row(app, E, path, raw, angle({ label, v, min: a, max: b, on })); if (type === 'pt') return row(app, E, path, raw, pair(label, v, ['X', 'Y'], on));
  if (type === 'c') return h('div.prm', { key: path }, field(label, swatch({ color: v, label, on }))); if (type === 'b') return h('div.prm', { key: path }, field(null, check({ label, v, on: x => on(x, true) }))); if (type === 'o') return h('div.prm', { key: path }, field(label, pick({ v, options: a, label, on, hover: o.hover, leave: o.leave })));
  if (type === 't') return h('div.prm', { key: path }, field(label, h('input.num.long', { type: 'text', value: v, 'aria-label': label, oninput: e => on(whole(e.target.value), false), onchange: e => on(whole(e.target.value), true), onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) e.target.blur(); } }))); if (type === 'f') return h('div.prm', { key: path }, field(label, fontPick(app, v, x => on(x, true)))); return null;
}

/* ───────── 글꼴 ───────── */
export const fonts = { list: [['Pretendard Variable', [100, 200, 300, 400, 500, 600, 700, 800, 900]]], ready: false };
const WEIGHTS = [[/thin|hairline/i, 100], [/(extra|ultra) ?light/i, 200], [/semi ?light|demi ?light/i, 350], [/light/i, 300], [/medium/i, 500], [/(semi|demi) ?bold/i, 600], [/(extra|ultra) ?bold|heavy/i, 800], [/black/i, 900], [/bold/i, 700]], WNAME = { 100: '아주 가늘게', 200: '더 가늘게', 300: '가늘게', 350: '조금 가늘게', 400: '보통', 500: '중간', 600: '조금 굵게', 700: '굵게', 800: '더 굵게', 900: '아주 굵게' };
/** 이 맥에 설치된 글꼴 목록. 한글이 든 글꼴을 앞에 둔다 */
export async function loadFonts() {
  if (fonts.ready || !window.queryLocalFonts) return; fonts.ready = true; try { const by = new Map(); for (const f of await window.queryLocalFonts()) { if (f.family.startsWith('.')) continue; const w = (WEIGHTS.find(([r]) => r.test(f.style)) || [0, 400])[1]; if (!by.has(f.family)) by.set(f.family, new Set()); by.get(f.family).add(w); } const ko = f => /[가-힣]|gothic|myungjo|myeongjo|batang|dotum|gulim|nanum|noto (sans|serif) (cjk )?kr|sd |pretendard/i.test(f) ? 0 : 1; fonts.list = [fonts.list[0], ...[...by].map(([f, w]) => [f, [...w].sort((a, b) => a - b)]).filter(([f]) => f !== 'Pretendard Variable').sort((a, b) => ko(a[0]) - ko(b[0]) || a[0].localeCompare(b[0], 'ko'))]; } catch { fonts.ready = false; }
}
const face = f => f === 'Pretendard Variable' ? 'Pretendard' : f;
/** 이름을 그 글꼴로 보여 주고, 올려놓으면 뷰어의 글에 미리 입혀 본다 */
export function fontPick(app, v, on, peek) {
  return h('button.pick.font', { 'aria-label': '글꼴: ' + face(v), 'aria-haspopup': 'listbox', onclick: e => { loadFonts().then(() => p?.update()); let q = ''; const p = popover(e.currentTarget, () => h('div.fontpop', h('input.num.find', { type: 'text', placeholder: '글꼴 찾기', 'aria-label': '글꼴 찾기', mount: el => setTimeout(() => el.focus()), oninput: x => { q = whole(x.target.value).trim().toLowerCase(); p.update(); } }), h('div.fontlist', { role: 'listbox', onpointerleave: () => peek?.(null) }, fonts.list.filter(f => !q || face(f[0]).toLowerCase().includes(q)).slice(0, 400).map(([f]) => h('button.mi', { key: f, role: 'option', 'aria-selected': String(f === v), class: f === v ? 'on' : '', style: { fontFamily: `"${f}"` }, onpointerenter: () => peek?.(f), onclick: () => { peek?.(null); p.close(); on(f); } }, face(f))))), { side: 'left', cls: 'fontp', label: '글꼴 고르기', onClose: () => peek?.(null) }); } }, h('span', { style: { fontFamily: `"${v}"` } }, face(v)), icon('down', 13));
}
export const weightPick = (font, v, on) => { const W = (fonts.list.find(f => f[0] === font) || fonts.list[0])[1]; return pick({ v, label: '굵기', options: (W.includes(v) ? W : [...W, v].sort((a, b) => a - b)).map(x => [x, WNAME[x] || String(x)]), on }); };
export { val, keyed, clamp, SEC };
