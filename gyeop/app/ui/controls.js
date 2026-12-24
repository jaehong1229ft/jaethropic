// 조절 부품: 슬라이더, 숫자 칸, 고르기, 색, 곡선, 레벨, 그레이디언트.
// 모든 부품의 on(값, 끝났는지)은 끄는 동안 false, 손을 떼면 true로 불린다.

import { h, icon, clamp, calc, fmt, rest } from './dom.js';
import { menu, popover } from './pop.js';
import { curveFn, gradientLut } from '../engine/adjust.js';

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
    h('div.cprow', h('span.cpv', { style: { background: color } }), h('input.num.hex', { type: 'text', 'aria-label': '색상 코드', value: color.toUpperCase(), spellcheck: false, onfocus: e => e.target.select(), onchange: e => { const c = fromHex(e.target.value); if (c) on(toHex(c), true); else e.target.value = color.toUpperCase(); }, onkeydown: e => { if (e.key === 'Enter') { e.stopPropagation(); e.target.blur(); } } }), eyedrop ? ib('picker', '사진에서 색 찍기', eyedrop) : null),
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

/* ---------- 그레이디언트 ---------- */
export const gradCss = (stops, dir = 'to right') => { const L = [...stops].sort((a, b) => a[0] - b[0]); return `linear-gradient(${dir}, ${L.map(([t, c, a = 1]) => `${c}${hx(a * 255)} ${t * 100}%`).join(', ')})`; };
export const GRADS = [['검정–흰색', [[0, '#000000'], [1, '#ffffff']]], ['검정–투명', [[0, '#000000', 1], [1, '#000000', 0]]], ['흰색–투명', [[0, '#ffffff', 1], [1, '#ffffff', 0]]], ['새벽', [[0, '#2b3a67'], [.5, '#b98bb0'], [1, '#f8d9b5']]], ['해질녘', [[0, '#3b2e5a'], [.45, '#d1667a'], [1, '#f9d08b']]], ['바다', [[0, '#0f3d56'], [.55, '#3f9aa8'], [1, '#dff2e4']]], ['복숭아', [[0, '#f7c9cf'], [1, '#f9e4c0']]], ['라일락', [[0, '#cfcdf3'], [1, '#f3d6ea']]], ['박하', [[0, '#bfe5e0'], [1, '#eef6d3']]], ['청사진', [[0, '#14213d'], [1, '#cfe0f7']]], ['세피아', [[0, '#2a1a10'], [.5, '#9a7350'], [1, '#f7ead2']]], ['두 색조', [[0, '#1f2a5a'], [1, '#ffd9a0']]]];
export function gradientEditor({ stops, on, sel = 0, setSel }) {
  const L = stops.map((s, i) => [...s, i]), cur = stops[sel] || stops[0], put = (n, d) => on(n, d);
  const at = (el, x) => { const b = el.getBoundingClientRect(); return clamp((x - b.left) / b.width, 0, 1); };
  const colorAt = t => { const lut = gradientLut(stops, 256), i = Math.round(t * 255) * 4; return [toHex([lut[i], lut[i + 1], lut[i + 2]].map(v => v <= 1.001 && lut instanceof Float32Array ? v * 255 : v)), 1]; };
  return h('div.ge', null,
    h('div.gbar', { style: { '--g': gradCss(stops) }, title: '눌러서 색을 더합니다', onclick: e => { const t = at(e.currentTarget, e.clientX), [c] = colorAt(t), n = [...stops, [+t.toFixed(3), c, 1]]; setSel(n.length - 1); put(n, true); } }),
    h('div.gst', L.map(([t, c, a = 1, i]) => h('button', { key: i, class: i === sel ? 'on' : '', 'aria-label': `색 정지점 ${Math.round(t * 100)}%`, style: { left: t * 100 + '%', '--c': c }, onpointerdown: e => { setSel(i); const el = e.currentTarget, box = el.parentNode; let n = stops, out = false; drag(e, m => { const b = box.getBoundingClientRect(); out = stops.length > 2 && Math.abs(m.clientY - b.top) > 44; n = out ? stops.filter((_, j) => j !== i) : stops.map((s, j) => j === i ? [+at(box, m.clientX).toFixed(3), s[1], s[2] ?? 1] : s); put(n, false); }, (m, mv) => { if (mv) { if (out) setSel(0); put(n, true); } }); }, onkeydown: e => { if ((e.key === 'Delete' || e.key === 'Backspace') && stops.length > 2) { e.stopPropagation(); setSel(0); put(stops.filter((_, j) => j !== i), true); } const k = { ArrowLeft: -.01, ArrowRight: .01 }[e.key]; if (k) { e.preventDefault(); put(stops.map((s, j) => j === i ? [clamp(+(s[0] + k).toFixed(3), 0, 1), s[1], s[2] ?? 1] : s), true); } } }))),
    h('div.gcur', swatch({ color: cur[1], label: '정지점 색', on: (c, d) => put(stops.map((s, i) => i === sel ? [s[0], c, s[2] ?? 1] : s), d) }), h('label', '위치', numBox({ v: cur[0] * 100, min: 0, max: 100, unit: '%', label: '위치', on: (x, d) => put(stops.map((s, i) => i === sel ? [x / 100, s[1], s[2] ?? 1] : s), d) })), h('label', '불투명', numBox({ v: (cur[2] ?? 1) * 100, min: 0, max: 100, unit: '%', label: '불투명도', on: (x, d) => put(stops.map((s, i) => i === sel ? [s[0], s[1], x / 100] : s), d) })), ib('swap', '방향 뒤집기', () => put(stops.map(s => [+(1 - s[0]).toFixed(3), s[1], s[2] ?? 1]).reverse(), true), { size: 16 })),
    h('div.gps', GRADS.map(([n, s]) => h('button', { key: n, title: n, 'aria-label': n, style: { background: gradCss(s, '135deg') }, onclick: () => { setSel(0); put(s.map(q => [...q]), true); } }))));
}

/* ---------- 곡선 ---------- */
const CH = { rgb: ['전체', 'var(--ink)'], r: ['빨강', '#d8606a'], g: ['초록', '#5fa866'], b: ['파랑', '#5b83d6'] };
const histPath = (H, w, ht) => { if (!H) return ''; const m = Math.max(1, ...[...H].slice(2, 254)) * 1.05; let d = `M0 ${ht}`; for (let i = 0; i < 256; i += 2) d += `L${(i / 255 * w).toFixed(1)} ${(ht - Math.min(1, Math.sqrt(H[i] / m)) * ht).toFixed(1)}`; return d + `L${w} ${ht}Z`; };
export function curveEditor({ params, on, hist, sel = -1, setSel }) {
  const ch = params.channel || 'rgb', P = params[ch], W = 256, f = curveFn(P), put = (n, d) => on({ ...params, [ch]: n }, d); let line = '';
  for (let i = 0; i <= 255; i += 3) line += (i ? 'L' : 'M') + i + ' ' + (255 - clamp(f(i), 0, 255)).toFixed(1);
  const loc = (e, el) => { const b = el.getBoundingClientRect(); return [clamp(Math.round((e.clientX - b.left) / b.width * 255), 0, 255), clamp(Math.round(255 - (e.clientY - b.top) / b.height * 255), 0, 255), (e.clientY - b.top) / b.height]; };
  const down = e => {
    if (e.button) return; const el = e.currentTarget, [x, y] = loc(e, el); let i = P.findIndex(p => Math.hypot(p[0] - x, p[1] - y) < 13), Q = P;
    if (i < 0) { Q = [...P, [x, y]].sort((a, b) => a[0] - b[0]); i = Q.findIndex(p => p[0] === x && p[1] === y); if (Q.some((p, j) => j !== i && p[0] === x)) return; put(Q, false); }
    setSel(i); let n = Q; const lo = i ? Q[i - 1][0] + 2 : 0, hi = i < Q.length - 1 ? Q[i + 1][0] - 2 : 255;
    drag(e, m => { const [a, b, t] = loc(m, el), out = Q.length > 2 && i > 0 && i < Q.length - 1 && (t < -.12 || t > 1.12); n = out ? Q.filter((_, j) => j !== i) : Q.map((p, j) => j === i ? [clamp(a, lo, hi), b] : p); put(n, false); }, () => put(n, true));
  };
  return h('div.cv', null,
    h('div.cvtop', seg({ v: ch, small: true, label: '채널', options: Object.entries(CH).map(([k, [n]]) => [k, n]), on: v => { setSel(-1); on({ ...params, channel: v }, true); } })),
    h('div.cvbox', { tabIndex: 0, role: 'application', 'aria-label': '곡선. 눌러서 점을 더하고 끌어서 옮깁니다', onpointerdown: down, onkeydown: e => { if (sel < 0 || !P[sel]) return; const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key], k = e.shiftKey ? 10 : 1; if (d) { e.preventDefault(); e.stopPropagation(); put(P.map((p, j) => j === sel ? [clamp(p[0] + d[0] * k, sel ? P[sel - 1][0] + 1 : 0, sel < P.length - 1 ? P[sel + 1][0] - 1 : 255), clamp(p[1] + d[1] * k, 0, 255)] : p), true); } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel > 0 && sel < P.length - 1) { e.stopPropagation(); setSel(-1); put(P.filter((_, j) => j !== sel), true); } },
      html: `<svg viewBox="0 0 256 256" preserveAspectRatio="none"><path class="hg" d="${histPath(hist?.[ch], 256, 256)}"/><path class="gr" d="M64 0V256M128 0V256M192 0V256M0 64H256M0 128H256M0 192H256"/><path class="dg" d="M0 256L256 0"/>${ch === 'rgb' ? ['r', 'g', 'b'].filter(k => JSON.stringify(params[k]) !== '[[0,0],[255,255]]').map(k => { const q = curveFn(params[k]); let d = ''; for (let i = 0; i <= 255; i += 5) d += (i ? 'L' : 'M') + i + ' ' + (255 - clamp(q(i), 0, 255)).toFixed(1); return `<path class="ln t" style="stroke:${CH[k][1]}" d="${d}"/>`; }).join('') : ''}<path class="ln" style="stroke:${CH[ch][1]}" d="${line}"/></svg>${P.map((p, i) => `<i class="pt${i === sel ? ' on' : ''}" style="left:${p[0] / 2.55}%;top:${100 - p[1] / 2.55}%"></i>`).join('')}` }),
    h('div.cvrow', h('label', '입력', numBox({ v: P[sel]?.[0], min: 0, max: 255, label: '입력', disabled: !P[sel], on: (x, d) => put(P.map((p, j) => j === sel ? [x, p[1]] : p).sort((a, b) => a[0] - b[0]), d) })), h('label', '출력', numBox({ v: P[sel]?.[1], min: 0, max: 255, label: '출력', disabled: !P[sel], on: (x, d) => put(P.map((p, j) => j === sel ? [p[0], x] : p), d) })), h('span.grow'), pick({ v: '', label: '곡선 모양', options: CURVES.map(c => [c[0], c[0]]).concat(), cls: 'txt', on: n => { setSel(-1); put(CURVES.find(c => c[0] === n)[1].map(p => [...p]), true); } })));
}
export const CURVES = [['기본', [[0, 0], [255, 255]]], ['약한 대비', [[0, 0], [70, 60], [186, 198], [255, 255]]], ['강한 대비', [[0, 0], [62, 42], [192, 214], [255, 255]]], ['밝게', [[0, 0], [118, 146], [255, 255]]], ['어둡게', [[0, 0], [138, 112], [255, 255]]], ['바랜 필름', [[0, 28], [64, 68], [190, 198], [255, 238]]], ['반전', [[0, 255], [255, 0]]]];

/* ---------- 레벨 ---------- */
export function levelsEditor({ params, on, hist }) {
  const ch = params.channel || 'rgb', L = params[ch], put = (n, d) => on({ ...params, [ch]: n }, d), [a, g, b, c, d] = L, mid = a + (b - a) * Math.pow(.5, g);
  const track = (pts, cls) => h('div.lvt', { class: cls }, pts.map(([pos, label, move], i) => h('button', { key: i, class: 'h' + i, 'aria-label': label, role: 'slider', 'aria-valuenow': Math.round(pos), style: { left: pos / 2.55 + '%' }, onpointerdown: e => { const box = e.currentTarget.parentNode; let n = L; drag(e, m => { const r = box.getBoundingClientRect(); n = move(clamp(Math.round((m.clientX - r.left) / r.width * 255), 0, 255)); put(n, false); }, (m, mv) => mv && put(n, true)); }, onkeydown: e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); e.stopPropagation(); put(move(clamp(Math.round(pos) + k * (e.shiftKey ? 10 : 1), 0, 255)), true); } } })));
  return h('div.lv', null, seg({ v: ch, small: true, label: '채널', options: Object.entries(CH).map(([k, [n]]) => [k, n]), on: v => on({ ...params, channel: v }, true) }),
    h('div.lvh', { html: `<svg viewBox="0 0 256 80" preserveAspectRatio="none"><path class="hg s" style="fill:${ch === 'rgb' ? 'var(--muted)' : CH[ch][1]}" d="${histPath(hist?.[ch], 256, 80)}"/></svg>` }),
    track([[a, '어두운 끝', x => [Math.min(x, b - 2), g, b, c, d]], [mid, '중간 밝기', x => [a, clamp(+(Math.log(clamp((x - a) / (b - a), .002, .998)) / Math.log(.5)).toFixed(2), .1, 9.99), b, c, d]], [b, '밝은 끝', x => [a, g, Math.max(x, a + 2), c, d]]], 'in'),
    h('div.lvn', numBox({ v: a, min: 0, max: 253, label: '어두운 끝', on: (x, q) => put([Math.min(x, b - 2), g, b, c, d], q) }), numBox({ v: g, min: .1, max: 9.99, step: .01, label: '중간 밝기', on: (x, q) => put([a, x, b, c, d], q) }), numBox({ v: b, min: 2, max: 255, label: '밝은 끝', on: (x, q) => put([a, g, Math.max(x, a + 2), c, d], q) })),
    h('div.lvo', '출력'), track([[c, '출력 어두운 끝', x => [a, g, b, x, d]], [d, '출력 밝은 끝', x => [a, g, b, c, x]]], 'out'), h('div.lvn', numBox({ v: c, min: 0, max: 255, label: '출력 어두운 끝', on: (x, q) => put([a, g, b, x, d], q) }), h('span'), numBox({ v: d, min: 0, max: 255, label: '출력 밝은 끝', on: (x, q) => put([a, g, b, c, x], q) })));
}
/** 각도 원판 */
export function angle({ label, v, on, min = -180, max = 180 }) {
  const go = (e, el, d) => { const b = el.getBoundingClientRect(); let a = Math.round(-Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2) * 180 / Math.PI); if (e.shiftKey) a = Math.round(a / 15) * 15; if (min >= 0 && a < 0) a += 360; on(clamp(a, min, max), d); };
  return h('div.sl.ang', h('label', label), h('div.angc', { role: 'slider', 'aria-label': label, 'aria-valuenow': v, tabIndex: 0, onpointerdown: e => { const el = e.currentTarget; go(e, el, false); drag(e, m => go(m, el, false), m => go(m, el, true)); } }, h('i', { style: { transform: `rotate(${-v}deg)` } })), h('span.grow'), numBox({ v, min, max, unit: '°', label, on }));
}

/** 설정 목록(filters.js, adjust.js의 params)으로 조절판을 자동으로 만든다 */
export function autoControls(defs, vals, on) {
  return defs.filter(d => !d.when || d.when(vals)).map(d => {
    const v = vals[d.key], put = (x, done) => on({ ...vals, [d.key]: x }, done);
    if (d.type === 'bool') return h('div.fd', { key: d.key }, check({ label: d.label, v, on: put }));
    if (d.type === 'select') return h('div.fd', { key: d.key }, h('label', d.label), h('div.fc', d.options.length <= 3 ? seg({ v, options: d.options, on: put, label: d.label, small: true }) : pick({ v, options: d.options, on: put, label: d.label })));
    if (d.type === 'color') return h('div.fd', { key: d.key }, h('label', d.label), h('div.fc', swatch({ color: v, on: put, label: d.label })));
    if (d.type === 'angle') return h('div', { key: d.key }, angle({ label: d.label, v, on: put, min: d.min ?? -180, max: d.max ?? 180 }));
    return h('div', { key: d.key }, slider({ label: d.label, v, min: d.min, max: d.max, step: d.step || 1, def: d.def, unit: { px: 'px', '%': '%', deg: '°' }[d.unit] || '', on: put, grad: d.grad, log: d.unit === 'px' && d.min > 0 && d.max / d.min > 60 }));
  });
}
