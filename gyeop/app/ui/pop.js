// 떠 있는 창: 작은 메뉴, 색 고르기 같은 팝오버와 대화상자.

import { h, render, icon, clamp } from './dom.js';

const stack = [];                         // 열려 있는 팝오버(메뉴 안의 메뉴도 쌓인다)
export const popsOpen = () => stack.length > 0;
export const closePops = (from = 0) => { while (stack.length > from) stack.pop().close(); };

addEventListener('pointerdown', e => { for (let i = stack.length - 1; i >= 0; i--) { const p = stack[i]; if (p.el.contains(e.target) || (p.anchor instanceof Element && p.anchor.contains(e.target)) || (p.keep && p.keep(e))) return; stack.splice(i).reverse().forEach(q => q.close()); } }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && stack.length) { e.stopImmediatePropagation(); e.preventDefault(); stack.pop().close(); } }, true);
addEventListener('blur', () => closePops());

/** anchor: 요소 또는 {x,y,w,h}. view: () => 내용. side: 'down' | 'right' | 'left' */
export function popover(anchor, view, { side = 'down', cls = '', onClose, keep, label = '선택 창', gap = 6 } = {}) {
  const el = document.createElement('div'); el.className = 'pop ' + cls; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', label); document.body.append(el);
  const depth = stack.findIndex(p => p.el.contains(anchor instanceof Element ? anchor : null)); if (depth < 0) closePops(); else closePops(depth + 1);
  let done = false;
  const place = () => {
    const a = anchor instanceof Element ? anchor.getBoundingClientRect() : { left: anchor.x, top: anchor.y, right: anchor.x + (anchor.w || 0), bottom: anchor.y + (anchor.h || 0) }, w = el.offsetWidth, H = el.offsetHeight, m = 8;
    let x = side === 'down' ? a.left : side === 'right' ? a.right + gap : a.left - w - gap, y = side === 'down' ? a.bottom + gap : a.top;
    if (side === 'down' && y + H > innerHeight - m && a.top - gap - H > m) y = a.top - gap - H;
    if (side === 'right' && x + w > innerWidth - m) x = a.left - w - gap; if (side === 'left' && x < m) x = a.right + gap;
    el.style.left = clamp(x, m, Math.max(m, innerWidth - w - m)) + 'px'; el.style.top = clamp(y, m, Math.max(m, innerHeight - H - m)) + 'px';
  };
  const p = { el, anchor, keep, update() { if (!done) { render(el, view(p)); } }, close() { if (done) return; done = true; const i = stack.indexOf(p); if (i >= 0) stack.splice(i, 1); el.remove(); onClose?.(); }, place };
  stack.push(p); p.update(); place(); return p;
}

/** 메뉴. items: [{label, icon, key, on, off(비활성), check, sub, hover}, '-', …] */
export function menu(anchor, items, o = {}) {
  let i = -1, sub = null; const list = () => items.filter(x => x && x !== '-' && !x.head);
  const fire = (x, p) => { if (x.off || x.sub) return; closePops(); x.on?.(); };
  const p = popover(anchor, p => h('div.menu', { role: 'menu', tabIndex: -1, mount: el => setTimeout(() => el.focus({ preventScroll: true })), onkeydown: e => {
    const L = list(); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { i = (i + (e.key === 'ArrowDown' ? 1 : -1) + L.length) % L.length; L[i].hover?.(); p.update(); e.preventDefault(); } else if (e.key === 'Enter' && L[i]) { e.preventDefault(); e.stopPropagation(); fire(L[i], p); }
  } }, items.filter(Boolean).map((x, n) => x === '-' ? h('div.sep', { key: 's' + n }) : x.head ? h('div.mhead', { key: 'h' + n }, x.head) : h('button.mi', {
    key: 'm' + n, role: x.check != null ? 'menuitemradio' : 'menuitem', 'aria-checked': x.check != null ? String(!!x.check) : null, disabled: !!x.off, class: list()[i] === x ? 'on' : '', title: x.hint || '',
    onpointerenter: e => { i = list().indexOf(x); p.update(); x.hover?.(); if (x.sub) { sub = menu(e.currentTarget, typeof x.sub === 'function' ? x.sub() : x.sub, { side: 'right', gap: -2 }); } else if (sub) { closePops(stack.indexOf(p) + 1); sub = null; } },
    onclick: () => fire(x, p),
  }, h('span.mk', x.check ? icon('check', 14) : x.icon ? icon(x.icon, 16) : x.dot ? h('i.dot', { style: { background: x.dot } }) : null), h('span.ml', x.label), x.key ? h('kbd', x.key) : null, x.sub ? icon('right', 14) : null))), { cls: 'menupop ' + (o.cls || ''), label: '메뉴', ...o });
  const on = p.el.querySelector('[aria-checked=true]'); if (on) on.scrollIntoView({ block: 'nearest' });
  return p;
}

/* ---------- 대화상자 ---------- */
export const dialogs = [];
/** body(d) → 내용. ok(d)가 false를 돌려주면 닫지 않는다. 사진을 가리지 않게 끌어서 옮길 수 있다 */
export function dialog({ title, body, ok, cancel, okText = '확인', cancelText = '취소', width = 380, foot, modal = true, cls = '', at, onKey, wide }) {
  const wrap = document.createElement('div'); wrap.className = 'dlgwrap' + (modal ? ' modal' : '') + (wide ? ' wide' : ''); document.body.append(wrap);
  const back = document.activeElement; let pos = at || null, busy = false;
  const d = { el: wrap, title, modal, busy: false,
    async done(yes) { if (busy) return; if (yes && ok) { busy = d.busy = true; d.update(); let r; try { r = await ok(d); } catch (e) { d.error = e?.message || String(e); r = false; } busy = d.busy = false; if (r === false) { d.update(); return; } } d.shut(yes); if (!yes) cancel?.(); },
    shut(v) { const i = dialogs.indexOf(d); if (i < 0) return; dialogs.splice(i, 1); wrap.remove(); back?.focus?.({ preventScroll: true }); d.res(v); },
    update() { if (dialogs.includes(d)) render(wrap, view()); } };
  d.closed = new Promise(r => { d.res = r; });
  const drag = e => { if (e.target.closest('button,input')) return; const b = wrap.firstChild.getBoundingClientRect(), sx = e.clientX - b.left, sy = e.clientY - b.top, el = e.currentTarget; el.setPointerCapture(e.pointerId); el.onpointermove = m => { pos = { x: clamp(m.clientX - sx, 4, innerWidth - 60), y: clamp(m.clientY - sy, 30, innerHeight - 40) }; Object.assign(wrap.firstChild.style, { left: pos.x + 'px', top: pos.y + 'px', transform: 'none' }); }; el.onpointerup = () => { el.onpointermove = null; }; };
  const view = () => h('div.dlg', { class: cls, role: 'dialog', 'aria-modal': String(!!modal), 'aria-label': title, tabIndex: -1, style: { width: width + 'px', ...(pos ? { left: pos.x + 'px', top: pos.y + 'px', transform: 'none' } : {}) } },
    h('div.dhead', { onpointerdown: drag }, h('h2', title), h('button.ib', { 'aria-label': '닫기', onclick: () => d.done(false) }, icon('x', 16))),
    h('div.dbody', body(d)), d.error ? h('div.derr', { role: 'alert' }, d.error) : null,
    foot === null ? null : h('div.dfoot', foot ? foot(d) : null, h('span.grow'), cancelText ? h('button.btn', { onclick: () => d.done(false) }, cancelText) : null, okText ? h('button.btn.pri', { disabled: busy, onclick: () => d.done(true) }, busy ? '처리 중…' : okText) : null));
  wrap.onkeydown = d.key = e => { if (onKey?.(e, d)) return; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); d.done(false); } else if (e.key === 'Enter' && !e.isComposing && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON') { e.preventDefault(); e.stopPropagation(); e.target.blur?.(); d.done(true); } };
  dialogs.push(d); d.update(); setTimeout(() => { if (!wrap.isConnected) return; const f = wrap.querySelector('[data-focus],.dbody input:not([type=checkbox])'); (f || wrap.firstChild).focus({ preventScroll: true }); f?.select?.(); }); return d;
}
// 초점이 대화상자 밖(캔버스 등)에 있어도 맨 위 대화상자가 Esc와 Enter를 받는다
addEventListener('keydown', e => { const d = dialogs.at(-1); if (!d || popsOpen() || !['Escape', 'Enter'].includes(e.key) || dialogs.some(x => x.el.contains(e.target))) return; if (e.key === 'Enter' && (!d.modal && e.target.closest?.('button'))) return; d.key(e); }, true);
export const ask = (title, text, okText = '확인', o = {}) => dialog({ title, body: () => h('p.dtext', text), okText, width: 360, ...o }).closed;

/* ---------- 아래쪽 알림 ---------- */
let bar, timer;
export function toast(text, { kind = '', action, ms = 3200 } = {}) {
  if (!bar) { bar = document.createElement('div'); bar.className = 'toasts'; bar.setAttribute('role', 'status'); document.body.append(bar); }
  clearTimeout(timer); render(bar, h('div.toast', { class: kind }, kind === 'warn' ? icon('warn', 16) : null, h('span', text), action ? h('button.btn.sm', { onclick: () => { render(bar); action.on(); } }, action.label) : null)); timer = setTimeout(() => render(bar), ms);
}
export const toastClear = () => bar && render(bar);
