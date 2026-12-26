// 조절 부품: 손잡이, 슬라이더, 숫자 칸, 고르기.
// 모든 부품의 on(값, 끝났는지)은 끄는 동안 false, 손을 떼면 true로 불린다.

import { h, icon, clamp, calc, fmt, rest } from './dom.js';
import { menu } from './pop.js';

/** 누르고 끌기. move(e, 시작점에서 dx, dy) */
export function drag(e, move, up) {
  const el = e.currentTarget, x = e.clientX, y = e.clientY; el.setPointerCapture(e.pointerId); let moved = false;
  el.onpointermove = m => { if (m.pointerId !== e.pointerId) return; if (Math.hypot(m.clientX - x, m.clientY - y) > 2) moved = true; move(m, m.clientX - x, m.clientY - y); };
  el.onpointerup = el.onpointercancel = m => { el.onpointermove = el.onpointerup = el.onpointercancel = null; up?.(m, moved); };
}
export const round = (v, s) => { const d = s >= 1 ? 0 : s >= .1 ? 1 : s >= .01 ? 2 : 3; return +(Math.round(v / s) * s).toFixed(d); };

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


/* ---------- 손잡이 ---------- */
/** 값을 짧게: 1200 → 1.2k */
export const short = (v, step = 1) => Math.abs(v) >= 1000 ? (v / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k' : fmt(v, step);
export const stepOf = p => p.step || (p.max - p.min > 60 ? 1 : p.max - p.min > 12 ? .1 : .01);
/** 위아래로 끌어 돌린다. 두 번 누르면 기본값, 값을 누르면 바로 적을 수 있다 */
export function knob({ v, min, max, def, step, unit = '', log, label, name, on, size = '', color, disabled, show = true, text, bi }) {
  step ||= stepOf({ min, max }); const L = log && min > 0, f = x => L ? Math.log(x / min) / Math.log(max / min) : (x - min) / (max - min), g = t => L ? min * Math.pow(max / min, t) : min + t * (max - min), t = clamp(f(v), 0, 1), z = bi || (min < 0 && max > 0) ? f(bi ? def : 0) : 0, nm = name || label;
  const set = (x, done) => on(clamp(round(x, step), min, max), done), val = text ? text(v) : short(v, step) + unit;
  const dial = h('div.kn', { class: size, role: 'slider', tabIndex: disabled ? -1 : 0, 'aria-label': nm, 'aria-valuemin': min, 'aria-valuemax': max, 'aria-valuenow': fmt(v, step), 'aria-valuetext': val, title: show ? '' : `${nm} ${val}`, style: { '--t': t, '--a': Math.min(t, z), '--b': Math.max(t, z), ...(color ? { '--kc': color } : {}) },
    onpointerdown: e => { if (disabled || e.button) return; e.preventDefault(); e.stopPropagation(); let q = t, y = 0, x = 0, last = null; drag(e, (m, dx, dy) => { const d = (y - dy) + (dx - x) * .6; y = dy; x = dx; q = clamp(q + d / (m.shiftKey ? 900 : 170), 0, 1); const n = clamp(round(g(q), step), min, max); if (n !== last) { last = n; on(n, false); } }, (m, moved) => { if (moved && last != null) on(last, true); }); }, ondblclick: e => { e.stopPropagation(); if (def != null && !disabled) on(def, true); },
    onwheel: e => { if (disabled || !e.currentTarget.matches(':focus')) return; e.preventDefault(); set(g(clamp(t - Math.sign(e.deltaY) * .02, 0, 1)), true); }, onkeydown: e => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!k || disabled) return; e.preventDefault(); e.stopPropagation(); set(L ? g(clamp(t + k * (e.shiftKey ? .05 : .01), 0, 1)) : v + k * Math.max(step, (max - min) / 200) * (e.shiftKey ? 10 : 1), true); } }, h('i'));
  if (!show) return dial;
  return h('div.kb', { class: disabled ? 'off' : '' }, dial, h('span.kv', { title: '눌러서 값 적기', onclick: e => { if (!disabled) typeIn(e.currentTarget, v, step, x => set(x, true), nm); } }, val), h('label', { title: nm }, label));
}
/** 그 자리에서 숫자를 적는다 */
export function typeIn(el, v, step, on, label = '값') { const b = el.getBoundingClientRect(), i = document.createElement('input'); i.className = 'num typein'; i.value = fmt(v, step); i.setAttribute('aria-label', label); Object.assign(i.style, { position: 'fixed', zIndex: 80, left: b.left - 4 + 'px', top: b.top - 1 + 'px', width: Math.max(58, b.width + 8) + 'px', height: Math.max(20, b.height + 2) + 'px', textAlign: 'center' }); document.body.append(i); i.focus(); i.select(); let done = false; const end = ok => { if (done) return; done = true; const x = calc(i.value); i.remove(); if (ok && !Number.isNaN(x)) on(x); rest(); }; i.onblur = () => end(true); i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); end(true); } else if (e.key === 'Escape') { e.preventDefault(); end(false); } }; }
/** 위아래로 끌어 바꾸고 두 번 눌러 적는 숫자 */
export const dragNum = ({ v, min, max, step = 1, per = 4, on, label, text, cls = '', w }) => h('span.lnum', { class: cls, tabIndex: 0, role: 'spinbutton', 'aria-label': label, 'aria-valuenow': v, title: `${label}: 끌거나 두 번 눌러 바꾸기`, style: w ? { minWidth: w + 'px' } : null, onpointerdown: e => { if (e.button) return; e.preventDefault(); let last = v; drag(e, (m, dx, dy) => { const n = clamp(round(v - Math.round(dy / per) * step * (m.shiftKey ? .1 : 1), m.shiftKey ? step / 10 : step), min, max); if (n !== last) { last = n; on(n, false); } }, (m, moved) => moved && last !== v && on(last, true)); }, ondblclick: e => typeIn(e.currentTarget, v, step / 10, x => on(clamp(x, min, max), true), label), onkeydown: e => { const k = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (k) { e.preventDefault(); e.stopPropagation(); on(clamp(round(v + k * step, step), min, max), true); } } }, text ? text(v) : fmt(v, step));
/** 값 설명(FX·악기의 params 한 줄)에 맞는 부품 */
export function param(p, v, on, o = {}) {
  if (p.t === 'hidden') return null; const key = p.k; if (p.t === 'bool') return h('div.kb.pb', { key }, h('button.tog', { class: v ? 'on' : '', 'aria-pressed': String(!!v), onclick: () => on(!v, true) }, v ? '켬' : '끔'), h('label', { title: p.name }, p.name));
  if (p.t === 'pick') return h('div.kb.pk', { key }, pick({ v: String(v), options: p.opts.map(q => [String(q[0]), q[1]]), on: x => on(x, true), label: p.name }), h('label', { title: p.name }, p.name)); if (p.t) return null;
  return h('div', { key }, knob({ v, min: p.min, max: p.max, def: p.def, step: p.step, unit: p.unit || '', log: p.log, label: p.name, on, ...o }));
}
export const btn = (label, on, o = {}) => h('button.btn', { class: (o.pri ? 'pri ' : '') + (o.sm ? 'sm ' : '') + (o.cls || ''), disabled: !!o.off, title: o.hint || '', onclick: on }, o.icon ? icon(o.icon, 15) : null, label);
