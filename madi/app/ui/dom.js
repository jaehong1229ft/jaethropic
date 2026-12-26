// 화면을 그리는 작은 도구. h()로 "이렇게 생겨야 한다"를 적고 render()를 부르면,
// 지금 화면과 비교해 달라진 부분만 고친다. 그래서 입력 중인 칸이나 끌고 있는 손잡이가 끊기지 않는다.

import { ICONS } from './icons.js';

export function h(sel, props, ...kids) {
  if (props == null || typeof props !== 'object' || Array.isArray(props) || props.v === VN) { kids.unshift(props); props = {}; }
  const [tag, ...cls] = sel.split('.'), k = [];
  const add = c => { if (c == null || c === false || c === true || c === '') return; if (Array.isArray(c)) c.forEach(add); else k.push(c.v === VN ? c : { v: VN, s: String(c) }); };
  kids.forEach(add);
  return { v: VN, t: tag || 'div', c: cls.join(' '), p: props, k, key: props.key };
}
const VN = Symbol('v');

const ATTR = /^(aria-|data-|role$|for$|list$|colspan$|rowspan$)/;
function setProp(el, k, v, old) {
  if (k === 'key' || k === 'mount' || k === 'update' || k === 'class') return;
  if (k === 'html') { if (v !== old) el.innerHTML = v ?? ''; return; }
  if (k === 'style') {
    if (typeof v === 'string' || !v) { if (v !== old) el.style.cssText = v || ''; return; }
    if (old && typeof old === 'object') for (const q in old) if (!(q in v)) q.startsWith('--') ? el.style.removeProperty(q) : (el.style[q] = '');
    for (const q in v) if (!old || old[q] !== v[q]) q.startsWith('--') ? el.style.setProperty(q, v[q]) : (el.style[q] = v[q] ?? '');
    return;
  }
  if (k.startsWith('on')) { el[k.toLowerCase()] = v || null; return; }
  if (k === 'value') { if (el.value !== String(v ?? '') && document.activeElement !== el) el.value = v ?? ''; return; }
  if (ATTR.test(k) || !(k in el)) { if (v == null || v === false) el.removeAttribute(k); else if (v !== old) el.setAttribute(k, v === true ? '' : v); return; }
  if (v !== old) el[k] = v ?? '';
}
function make(v) {
  if (v.s != null) return document.createTextNode(v.s);
  const el = document.createElement(v.t); el._v = { p: {}, k: [], c: '' }; update(el, v, true); return el;
}
function update(el, v, fresh) {
  if (v.s != null) { if (el.data !== v.s) el.data = v.s; return; }
  const o = el._v, c = [v.c, v.p.class].filter(Boolean).join(' ');
  if (c !== o.c) el.className = c;
  for (const k in o.p) if (!(k in v.p)) setProp(el, k, undefined, o.p[k]);
  if (v.t !== 'select') for (const k in v.p) setProp(el, k, v.p[k], o.p[k]);
  if (!('html' in v.p)) kids(el, v.k);
  if (v.t === 'select') for (const k in v.p) setProp(el, k, v.p[k], o.p[k]);
  el._v = { p: v.p, k: v.k, c, t: v.t, key: v.key };
  if (fresh) v.p.mount?.(el);
  v.p.update?.(el);
}
const sig = n => n.nodeType === 3 ? '#' : n._v ? n._v.t + '|' + (n._v.key ?? '') : '?';
const vsig = v => v.s != null ? '#' : v.t + '|' + (v.key ?? '');
function kids(host, list) {
  let cur = host.firstChild;
  const keyed = new Map(); for (let n = cur; n; n = n.nextSibling) if (n._v?.key != null) keyed.set(sig(n), n);
  for (const v of list) {
    const s = vsig(v); let n = v.key != null ? keyed.get(s) : null;
    if (n) { keyed.delete(s); if (n !== cur) host.insertBefore(n, cur); else cur = cur.nextSibling; update(n, v); continue; }
    while (cur && cur._v?.key != null && v.key == null) { const x = cur.nextSibling; if (!list.some(q => vsig(q) === sig(cur))) { cur.remove(); keyed.delete(sig(cur)); } else break; cur = x; }
    if (cur && sig(cur) === s) { update(cur, v); cur = cur.nextSibling; } else host.insertBefore(make(v), cur);
  }
  while (cur) { const x = cur.nextSibling; cur.remove(); cur = x; }
}
export const render = (host, ...list) => { const q = []; const add = c => { if (c == null || c === false || c === true || c === '') return; if (Array.isArray(c)) c.forEach(add); else q.push(c.v === VN ? c : { v: VN, s: String(c) }); }; list.forEach(add); kids(host, q); };

export const icon = (name, size = 18, cls = '') => h('span.ic' + (cls ? '.' + cls : ''), { 'aria-hidden': 'true', html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${size < 16 ? 2 : 1.6}" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>` });

/** 글을 쓰는 동안 초점이 돌아올 칸. 숫자 칸이나 팝오버를 닫아 초점이 갈 곳을 잃었거나 단추에 남았을 때만 돌려보낸다 */
/** 맥의 단추처럼, 마우스로 누른 단추는 초점을 가져가지 않는다. 그래야 단추를 누른 뒤의 스페이스바가 재생으로 듣는다. 글 칸에 적던 값은 먼저 확정한다 */
export const calmButtons = () => addEventListener('mousedown', e => { const b = e.target.closest?.('button, [role=button]'), a = document.activeElement; if (!b || e.target.closest('input, textarea')) return; if (a && a !== document.body && !a.contains(b) && !b.closest('.pop') && !a.closest('#chat')) a.blur(); e.preventDefault(); }, true);
export const resting = { el: null };
export const rest = () => setTimeout(() => { const a = document.activeElement, el = resting.el; if (el?.isConnected && (!a || a === document.body || (a.tagName === 'BUTTON' && !a.closest('.pop,.dlgwrap')))) el.focus({ preventScroll: true }); });

/** 같은 화면 갱신 안에서 여러 번 불러도 한 번만 실행한다 */
export function later(fn) { let on = false; return (...a) => { if (on) return; on = true; requestAnimationFrame(() => { on = false; fn(...a); }); }; }
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const editable = e => !!e && (e.isContentEditable || e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'button', 'color'].includes(e.type)));

/** 계산식도 받는 숫자 입력: "100+20", "50*2" */
export function calc(s) {
  s = String(s).replace(/,/g, '').replace(/[^\d.+\-*/() ]/g, '').trim(); if (!s) return NaN; let i = 0;
  const ws = () => { while (s[i] === ' ') i++; }, num = () => { ws(); if (s[i] === '(') { i++; const v = add(); ws(); i++; return v; } if (s[i] === '-') { i++; return -num(); } if (s[i] === '+') { i++; return num(); } const m = /^\d*\.?\d*/.exec(s.slice(i))[0]; i += m.length; return m ? parseFloat(m) : NaN; };
  const mul = () => { let v = num(); for (ws(); s[i] === '*' || s[i] === '/'; ws()) { const o = s[i++], w = num(); v = o === '*' ? v * w : v / w; } return v; }, add = () => { let v = mul(); for (ws(); s[i] === '+' || s[i] === '-'; ws()) { const o = s[i++], w = mul(); v = o === '+' ? v + w : v - w; } return v; };
  const v = add(); return i >= s.length ? v : NaN;
}
export const fmt = (v, step = 1) => { const d = step >= 1 ? 0 : step >= .1 ? 1 : 2; return Number(v).toFixed(d).replace(/\.?0+$/, m => m.includes('.') ? '' : m).replace(/^-0$/, '0'); };
