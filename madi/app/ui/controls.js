// 조절 부품: 슬라이더, 숫자 칸, 고르기, 색, 각도.
// 모든 부품의 on(값, 끝났는지)은 끄는 동안 false, 손을 떼면 true로 불린다.

import { h, icon, clamp, calc, fmt, rest } from './dom.js';
import { menu, popover } from './pop.js';

/** 누르고 끌기. move(e, 시작점에서 dx, dy) */
export function drag(e, move, up) {
  const el = e.currentTarget, x = e.clientX, y = e.clientY; el.setPointerCapture(e.pointerId); let moved = false;
  el.onpointermove = m => { if (m.pointerId !== e.pointerId) return; if (Math.hypot(m.clientX - x, m.clientY - y) > 2) moved = true; move(m, m.clientX - x, m.clientY - y); };
  el.onpointerup = el.onpointercancel = m => { el.onpointermove = el.onpointerup = el.onpointercancel = null; up?.(m, moved); };
}
const round = (v, s) => { const d = s >= 1 ? 0 : s >= .1 ? 1 : s >= .01 ? 2 : 3; return +(Math.round(v / s) * s).toFixed(d); };

export function numBox({ v, min = -1e9, max = 1e9, step = 1, unit = '', on, label, disabled, w }) {
  const put = (el, x, done = true) => { if (Number.isNaN(x)) { el.value = fmt(v, step) + unit; return; } x = clamp(round(x, step), min, max); el.value = fmt(x, step) + unit; on(x, done); };
  return h('input.num', { type: 'text', inputMode: 'decimal', 'aria-label': label, disabled: !!disabled, style: w ? { width: w + 'px' } : null, value: v == null ? '' : fmt(v, step) + unit, spellcheck: false,
    // 처음 누르면 숫자가 통째로 골라져 바로 고쳐 쓸 수 있고, 한 번 더 누르면 그 자리에 커서가 놓인다. 대화상자가 미리 골라 둔 칸도 같다
    onfocus: e => { e.target.select(); e.target.first = true; }, onmouseup: e => { if (e.target.first) e.preventDefault(); }, onclick: e => { e.target.first = false; }, oninput: e => { e.target.first = false; }, onchange: e => put(e.target, calc(e.target.value)),
    onblur: e => { e.target.value = v == null ? '' : fmt(v, step) + unit; },
    onkeydown: e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const c = calc(e.target.value), k = step * (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1); put(e.target, (Number.isNaN(c) ? v : c) + k); e.target.select(); } else if (e.key === 'Enter') { if (e.target.closest('.dlgwrap')) return; e.stopPropagation(); e.preventDefault(); e.target.blur(); rest(); } else if (e.key === 'Escape') { const was = v == null ? '' : fmt(v, step) + unit, same = e.target.value === was; e.target.value = was; if (e.target.closest('.dlgwrap') && same) return; e.stopPropagation(); e.preventDefault(); if (e.target.closest('.dlgwrap')) e.target.select(); else { e.target.blur(); rest(); } } } });
}
/** 이름 – 막대 – 숫자. 두 번 누르면 기본값 */
export function slider({ label, v, min, max, step = 1, def, unit = '', on, grad, disabled, log, hint, name }) {
  const f = x => log ? Math.log(x / min) / Math.log(max / min) : (x - min) / (max - min), g = t => log ? min * Math.pow(max / min, t) : min + t * (max - min), t = clamp(f(v), 0, 1), z = min < 0 && max > 0 ? f(0) : 0;
  const reset = () => def != null && on(def, true);
  const at = (el, x) => { const b = el.getBoundingClientRect(), q = clamp((x - b.left - 6) / (b.width - 12), 0, 1); return clamp(round(g(q), step), min, max); };
  return h('div.sl', { class: disabled ? 'off' : '', title: hint || '' },
    label != null ? h('label', { ondblclick: reset, onpointerdown: e => { if (disabled) return; let x = v, last = 0; drag(e, (m, dx) => { const s = Math.round(dx / 2) * step * (m.shiftKey ? 10 : 1); if (s !== last) { last = s; x = clamp(round(v + s, step), min, max); on(x, false); } }, (m, moved) => moved && on(x, true)); } }, label) : null,
    h('div.tr', { role: 'slider', tabIndex: disabled ? -1 : 0, 'aria-label': name || label, 'aria-valuemin': min, 'aria-valuemax': max, 'aria-valuenow': fmt(v, step), 'aria-valuetext': fmt(v, step) + unit, 'aria-disabled': disabled ? 'true' : null, class: grad ? 'grad' : '', style: { '--t': t, '--a': Math.min(t, z), '--b': Math.max(t, z), '--g': grad || 'none' },
      onpointerdown: e => { if (disabled || e.button) return; const el = e.currentTarget; let x = at(el, e.clientX); on(x, false); drag(e, m => { const n = at(el, m.clientX); if (n !== x) { x = n; on(x, false); } }, () => on(x, true)); },
      ondblclick: reset,
      onkeydown: e => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (k) { e.preventDefault(); e.stopPropagation(); on(clamp(round(v + k * step * (e.shiftKey ? 10 : 1), step), min, max), true); } else if (e.key === 'Home') on(min, true); else if (e.key === 'End') on(max, true); } }, h('i.fill'), h('i.knob')),
    numBox({ v, min, max, step, unit, on, label: (name || label) + ' 값', disabled }));
}
export const field = (label, ...c) => h('div.fd', label != null ? h('label', label) : null, h('div.fc', ...c));
export const check = ({ label, v, on, disabled, hint }) => h('label.ck', { class: disabled ? 'off' : '', title: hint || '' }, h('input', { type: 'checkbox', checked: !!v, disabled: !!disabled, onchange: e => on(e.target.checked, true) }), h('span', label));
export const seg = ({ v, options, on, label, small }) => h('div.seg', { class: small ? 'sm' : '', role: 'radiogroup', 'aria-label': label }, options.map(([id, text, ic, hint]) => h('button', { key: id, role: 'radio', 'aria-checked': String(v === id), 'aria-label': hint || text || id, title: hint || text || '', class: v === id ? 'on' : '', onclick: () => on(id, true) }, ic ? icon(ic, 16) : null, ic && !text ? null : text)));
export const ib = (ic, label, on, o = {}) => h('button.ib', { 'aria-label': label, title: label + (o.key ? ` (${o.key})` : ''), 'aria-pressed': o.on != null ? String(!!o.on) : null, disabled: !!o.off, class: (o.on ? 'on ' : '') + (o.cls || ''), onclick: on }, icon(ic, o.size || 18));

/** 목록에서 고르기. hover가 있으면 올려놓을 때 미리 보여 준다 */
export function pick({ v, options, on, label, hover, leave, w, disabled, cls }) {
  const cur = options.find(o => o !== '-' && o[0] === v);
  return h('button.pick', { type: 'button', 'aria-haspopup': 'listbox', 'aria-label': label ? `${label}: ${cur ? cur[1] : ''}` : null, disabled: !!disabled, class: cls || '', style: w ? { width: w + 'px' } : null,
    onclick: e => menu(e.currentTarget, options.map(o => o === '-' ? '-' : { label: o[1], check: o[0] === v, hint: o[2], on: () => o[0] !== v && on(o[0], true), hover: hover && (() => hover(o[0])) }), { onClose: leave }),
    onkeydown: e => { const k = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!k) return; e.preventDefault(); const L = options.filter(o => o !== '-'), i = L.findIndex(o => o[0] === v); const n = L[i + k]; if (n) on(n[0], true); } }, h('span', cur ? cur[1] : '—'), icon('down', 13));
}

/* ---------- 색 ---------- */
export const hsv2rgb = (H, s, v) => { const f = n => { const k = (n + H / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5) * 255, f(3) * 255, f(1) * 255]; };
export const rgb2hsv = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const m = Math.max(r, g, b), d = m - Math.min(r, g, b); let H = 0; if (d) H = m === r ? ((g - b) / d + 6) % 6 : m === g ? (b - r) / d + 2 : (r - g) / d + 4; return [H * 60, m ? d / m : 0, m]; };
const hx = v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
export const toHex = c => '#' + c.map(hx).join('');
export const fromHex = s => { s = String(s).trim().replace('#', ''); if (/^[\da-f]{3}$/i.test(s)) s = [...s].map(c => c + c).join(''); return /^[\da-f]{6}$/i.test(s) ? [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16)) : null; };
export const RECENT = [];
export const remember = c => { const i = RECENT.indexOf(c); if (i >= 0) RECENT.splice(i, 1); RECENT.unshift(c); RECENT.length = Math.min(RECENT.length, 14); };
// 기본 색표는 직접 고른 파스텔과 기본색이다
export const SWATCHES = ['#000000', '#3a3d42', '#7a7f87', '#c2c6cc', '#ffffff', '#f7c9cf', '#f9d9b8', '#f8edb4', '#cfe8c4', '#bfe5e0', '#c1dbf5', '#cfcdf3', '#e9cdec', '#d64550', '#e58a3c', '#e8c53a', '#5fa866', '#3b9c9c', '#3f78c9', '#6a5fc4', '#b053a5'];
let hueKeep = 0, satKeep = 0;
/** 색 고르기 판. 채도가 0이 되어도 색조를 잊지 않는다 */
export function colorPanel({ color, on, eyedrop }) {
  const rgb = fromHex(color) || [0, 0, 0]; let [H, S, V] = rgb2hsv(rgb); if (S > .001 && V > .001) { hueKeep = H; satKeep = S; } else { H = hueKeep; if (V <= .001) S = satKeep; }
  const put = (a, b, c, done) => { hueKeep = a; satKeep = b; on(toHex(hsv2rgb(a, b, c)), done); };
  const sv = (e, el, done) => { const b = el.getBoundingClientRect(); put(H, clamp((e.clientX - b.left) / b.width, 0, 1), 1 - clamp((e.clientY - b.top) / b.height, 0, 1), done); };
  const hu = (e, el, done) => { const b = el.getBoundingClientRect(); put(clamp((e.clientX - b.left) / b.width, 0, 1) * 359.9, S, V, done); };
  const go = f => e => { const el = e.currentTarget; f(e, el, false); drag(e, m => f(m, el, false), m => f(m, el, true)); };
  return h('div.cp', null,
    h('div.sv', { style: { '--h': H }, onpointerdown: go(sv), role: 'slider', 'aria-label': '채도와 밝기', 'aria-valuetext': `채도 ${Math.round(S * 100)}%, 밝기 ${Math.round(V * 100)}%`, tabIndex: 0, onkeydown: e => { const d = { ArrowLeft: [-.02, 0], ArrowRight: [.02, 0], ArrowUp: [0, .02], ArrowDown: [0, -.02] }[e.key]; if (d) { e.preventDefault(); put(H, clamp(S + d[0], 0, 1), clamp(V + d[1], 0, 1), true); } } }, h('i', { style: { left: S * 100 + '%', top: (1 - V) * 100 + '%', background: color } })),
    h('div.hue', { onpointerdown: go(hu), role: 'slider', 'aria-label': '색조', 'aria-valuenow': Math.round(H), tabIndex: 0, onkeydown: e => { const d = { ArrowLeft: -2, ArrowRight: 2 }[e.key]; if (d) { e.preventDefault(); put((H + d + 360) % 360, S, V, true); } } }, h('i', { style: { left: H / 3.599 + '%' } })),
    h('div.cprow', h('span.cpv', { style: { background: color } }), h('input.num.hex', { type: 'text', 'aria-label': '색상 코드', value: color.toUpperCase(), spellcheck: false, onfocus: e => e.target.select(), onchange: e => { const c = fromHex(e.target.value); if (c) on(toHex(c), true); else e.target.value = color.toUpperCase(); }, onkeydown: e => { if (e.key === 'Enter') { e.stopPropagation(); e.target.blur(); } } }), eyedrop ? ib('picker', '화면에서 색 찍기', eyedrop) : null),
    h('div.cp3', [['R', 0], ['G', 1], ['B', 2]].map(([n, i]) => h('label', { key: n }, n, numBox({ v: Math.round(rgb[i]), min: 0, max: 255, label: n, on: (x, d) => on(toHex(rgb.map((q, j) => j === i ? x : q)), d) }))), [['색조', 0, 359, H], ['채도', 1, 100, S * 100], ['밝기', 2, 100, V * 100]].map(([n, i, m, x]) => h('label', { key: n }, n, numBox({ v: Math.round(x), min: 0, max: m, label: n, on: (y, d) => put(i === 0 ? y : H, i === 1 ? y / 100 : S, i === 2 ? y / 100 : V, d) })))),
    h('div.sws', { role: 'group', 'aria-label': '색표' }, [...SWATCHES].map(c => h('button', { key: c, style: { background: c }, 'aria-label': c, title: c, onclick: () => on(c, true) }))),
    RECENT.length ? h('div.sws.rc', { role: 'group', 'aria-label': '최근 색' }, RECENT.map(c => h('button', { key: 'r' + c, style: { background: c }, 'aria-label': '최근 ' + c, title: c, onclick: () => on(c, true) }))) : null);
}
let dropper = null; export const setDropper = f => { dropper = f; };
/** 누르면 색 고르기 판이 열리는 네모 */
export function swatch({ color, on, label = '색', side = 'left', cls = '', keepOpen }) {
  return h('button.sw', { type: 'button', class: cls, 'aria-label': `${label} ${color || '없음'}`, title: label, style: { '--c': color || 'transparent' }, onclick: e => {
    let c = color || '#808080'; const el = e.currentTarget, p = popover(el, () => colorPanel({ color: c, on: (x, d) => { c = x; if (d) remember(x); on(x, d); p.update(); }, eyedrop: dropper && (() => { p.keep = () => true; dropper(x => { c = x; remember(x); on(x, true); p.update(); }, () => { p.keep = null; }); }) }), { side, cls: 'cpop', label: label + ' 고르기' });
  } }, color ? null : h('i.none'));
}

/** 각도 원판 */
export function angle({ label, v, on, min = -180, max = 180 }) {
  const go = (e, el, d) => { const b = el.getBoundingClientRect(); let a = Math.round(-Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2) * 180 / Math.PI); if (e.shiftKey) a = Math.round(a / 15) * 15; if (min >= 0 && a < 0) a += 360; on(clamp(a, min, max), d); };
  return h('div.sl.ang', h('label', label), h('div.angc', { role: 'slider', 'aria-label': label, 'aria-valuenow': v, tabIndex: 0, onpointerdown: e => { const el = e.currentTarget; go(e, el, false); drag(e, m => go(m, el, false), m => go(m, el, true)); } }, h('i', { style: { transform: `rotate(${-v}deg)` } })), h('span.grow'), numBox({ v, min, max, unit: '°', label, on }));
}
