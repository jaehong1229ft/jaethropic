// 효과 브라우저와 트랜지션 브라우저. 지금 고른 클립의 화면에 효과를 입힌 그림을 보여 주고, 올려놓으면 뷰어에서 미리 본다.

import { h, icon, render, later, clamp } from './dom.js';
import { menu, toast } from './pop.js';
import { FX, FX_CATS, TRANS, TR_CATS, GENS, defaults } from '../engine/fxdefs.js';
import { AFX, AFX_CATS } from '../engine/dsp.js';
import { SEC } from '../model/time.js';
import { hasVideo } from '../model/doc.js';

const W = 92, H = 52, norm = s => String(s || '').normalize('NFC').toLowerCase(), AICON = { 목소리: 'mic', 크기: 'meter', 음색: 'eq', 공간: 'wave', 움직임: 'loop' };
export class FxBrowser {
  constructor(app, host) {
    this.app = app; this.host = host; this.q = ''; this.cat = { fx: '', trans: '' }; this.pics = new Map(); this.draw = later(() => this.paint()); this.list = later(() => this.build());
    app.on('prefs', k => { if (k === 'fx' || k === 'trans' || k === 'myFx') { if (k === 'fx') this.q = ''; this.list(); } }); app.on('lib', () => { this.pics.clear(); this.list(); }); app.on('sel view', () => { if (app.prefs.fx === 'fx') this.draw(); }); app.on('layout', this.list); new ResizeObserver(() => this.list()).observe(host); this.list();
    host.addEventListener('pointermove', e => this.move(e)); host.addEventListener('pointerleave', () => this.leave()); host.addEventListener('pointerdown', e => this.down(e)); host.addEventListener('dblclick', e => { const k = this.key(e); if (k) this.add(k); }); host.addEventListener('contextmenu', e => { const k = this.key(e); if (!k) return; e.preventDefault(); this.context(e, k); });
  }
  get mode() { return this.app.prefs.fx; }
  key(e) { return e.target.closest?.('[data-k]')?.dataset.k; }
  /** 지금 갈래와 검색어에 맞는 것들. [번호, 이름, 갈래] */
  items() {
    const q = norm(this.q).trim(), c = this.cat[this.mode] || '', ok = x => !q || norm(x[1]).includes(q); if (this.mode === 'trans') return Object.values(TRANS).filter(t => !c || q || t.cat === c).map(t => ['t:' + t.id, t.name, t.cat]).filter(ok); const mine = this.app.prefs.myFx.map((p, i) => ['m:' + i, p.name, '내 효과']), V = Object.values(FX).filter(f => !f.hide).map(f => ['f:' + f.id, f.name, f.cat]), A = Object.values(AFX).map(f => ['a:' + f.id, f.name, '소리: ' + f.cat]); return [...mine, ...V, ...A].filter(x => ok(x) && (q || (c ? x[2] === c : x[0][0] !== 'a')));
  }
  build() {
    const app = this.app; if (!this.mode || !this.host.clientWidth || !app.doc) { render(this.host); return; } const tr = this.mode === 'trans', c = this.cat[this.mode] || '', L = this.items(), cat = (id, n) => h('button', { key: id || 'all', class: c === id && !this.q ? 'on' : '', 'aria-pressed': String(c === id && !this.q), onclick: () => { this.cat[this.mode] = id; this.q = ''; const i = this.host.querySelector('.bfind input'); if (i) i.value = ''; this.list(); } }, n);
    render(this.host, h('div.fxh', { key: 'h' }, h('b', tr ? '트랜지션' : '효과'), h('div.bfind', icon('search', 13), h('input', { type: 'text', placeholder: '이름으로 찾기', 'aria-label': '이름으로 찾기', value: this.q, spellcheck: false, oninput: e => { this.q = e.target.value; this.list(); }, onkeydown: e => { if (e.key === 'Escape') { e.stopPropagation(); this.q = ''; e.target.value = ''; this.list(); } } })), h('button.ib', { 'aria-label': '닫기', title: '닫기', onclick: () => app.setPref('fx', '') }, icon('x', 14))),
      h('div.fxm', { key: 'm' + this.mode }, h('div.fxc', { role: 'group', 'aria-label': '갈래' }, cat('', tr ? '모두' : '영상 모두'), (tr ? TR_CATS : FX_CATS).map(x => cat(x, x)), tr ? null : [h('i', { key: 'i' }), ...AFX_CATS.map(x => cat('소리: ' + x, x === '크기' ? '소리 크기' : x === '움직임' ? '소리 움직임' : x)), app.prefs.myFx.length ? cat('내 효과', '내 효과') : null]),
        h('div.fxg', { onscroll: () => this.draw() }, L.length ? L.map(([k, n, g]) => h('button.fxt', { key: k, 'data-k': k, class: k === 't:' + app.prefs.trans ? 'def' : '', title: k[0] === 't' ? `${n}: 끌어서 컷에 놓거나 두 번 누르세요` : `${n}: 끌어서 클립에 놓거나 두 번 누르세요`, onkeydown: e => { if (e.key === 'Enter') { e.stopPropagation(); this.add(k); } } }, k[0] === 'a' ? h('span.fxa', icon(AICON[g.slice(4)] || 'wave', 20)) : h('canvas'), h('span', n))) : h('p.hollow', '맞는 것이 없습니다.')))); this.draw();
  }
  /** 효과를 보일 본보기 화면: 고른 클립(없으면 재생선 아래 클립)의 한 장면 */
  base() { const app = this.app, L = app.L; if (!L) return null; let e = app.sel.items.map(i => L.by.get(i)).find(e => e && hasVideo(e.it, app.lib) && e.it.type !== 'adj'); if (!e) try { e = app.ctx().under(app.head, i => hasVideo(i, app.lib) && i.type !== 'adj'); } catch { /* 빈 타임라인 */ } return e || null; }
  sample(k, f) {
    const [t, id] = k.split(/:(.*)/), S = this.app.S, bg = (n, a, b) => ({ id: n, type: 'gen', kind: 'gradient', name: '', start: 0, dur: 2 * SEC, p: { ...defaults(GENS.gradient), a, b, d: 60 } }), wh = S ? { w: S.w, h: S.h } : { w: 1920, h: 1080 };
    if (t === 't') { const D = SEC, A = bg('a', '#8fa6e8', '#c9d4f7'), B = bg('b', '#f3b8cc', '#f9e0c4'), mk = (n, x) => [{ id: 's' + n, type: 'gen', kind: 'shape', name: '', start: 0, dur: 2 * SEC, at: 0, lane: 1, p: { ...defaults(GENS.shape), kind: n === 'a' ? 'oval' : 'rect', c: x, w: 420, h: 420 } }]; void mk; A.tout = { id: 'x', kind: id, dur: D, p: defaults(TRANS[id]) }; return { S: { id: 'pv', name: '', ...wh, fd: 23520000, spine: [A, B] }, t: 2 * SEC - D / 2 + Math.round(f * 24) / 24 * D * .999 }; }
    const e = this.base(), it = e ? structuredClone(e.it) : bg('a', '#8fa6e8', '#f3c6d8'); delete it.kids; delete it.tin; delete it.tout; if (it.ret) { /* 속도표가 있으면 그대로 둔다 */ } const at = e ? it.start + Math.min(it.dur - S.fd, Math.max(0, this.app.head >= e.abs && this.app.head < e.end ? this.app.head - e.abs : it.dur * .3)) : 0; const add = t === 'm' ? this.app.prefs.myFx[+id].fx : [{ kind: id, p: id === 'lut' ? defaults(FX.lut) : defaults(FX[id]) }]; it.fx = [...(it.fx || []), ...add.map((x, i) => ({ id: 'p' + i, kind: x.kind, p: structuredClone(x.p) }))]; it.id = 'pv'; return { S: { id: 'pv', name: '', ...wh, fd: S?.fd || 23520000, spine: [it] }, t: at - it.start };
  }
  shot(k, f) {
    const e = this.mode === 'fx' ? this.base() : null, near = e ? `${e.it.media || e.it.id}:${Math.round((this.app.head >= e.abs && this.app.head < e.end ? this.app.head : e.abs) / SEC)}` : '-', q = `${k}|${near}|${this.mode === 'trans' ? Math.round(f * 24) : 0}`, v = this.pics.get(q); if (v !== undefined) return v || this.pics.get(k + '|last') || null; if (this.pics.size > 900) this.pics.clear(); this.pics.set(q, null); let X; try { X = this.sample(k, f); } catch (x) { console.error(x); return null; }
    const w = 184, hh = 104, r = X.S.w / X.S.h, [a, b] = r > w / hh ? [w, w / r] : [hh * r, hh]; this.app.scan.shot({ seq: X.S, t: X.t, w: Math.max(2, Math.round(a)), h: Math.max(2, Math.round(b)), bitmap: true }).then(z => { this.pics.set(q, z.b); this.pics.set(k + '|last', z.b); this.draw(); }, () => {}); return this.pics.get(k + '|last') || null;
  }
  paint() {
    const g0 = this.host.querySelector('.fxg'); if (!g0 || !this.mode) return; const R = g0.getBoundingClientRect(), d = devicePixelRatio || 1; for (const el of g0.querySelectorAll('.fxt')) {
      const c = el.querySelector('canvas'); if (!c) continue; const r = el.getBoundingClientRect(); if (r.bottom < R.top - 60 || r.top > R.bottom + 60) continue; if (c.width !== W * d) { c.width = W * d; c.height = H * d; c.style.width = W + 'px'; c.style.height = H + 'px'; } const k = el.dataset.k, hot = this.hot?.k === k, f = hot ? this.hot.f : .5, b = this.shot(k, f), g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.save(); g.beginPath(); g.roundRect(0, 0, W, H, 5); g.clip(); g.fillStyle = '#1a1d22'; g.fillRect(0, 0, W, H); if (b) { const s = Math.min(W / b.width, H / b.height), full = Math.abs(b.width / b.height - W / H) < .08 ? Math.max(W / b.width, H / b.height) : s; g.drawImage(b, (W - b.width * full) / 2, (H - b.height * full) / 2, b.width * full, b.height * full); } if (hot && k[0] === 't') { g.fillStyle = '#ff9d9d'; g.fillRect(f * W, 0, 1.5, H); } g.restore();
    }
  }
  targets() { const app = this.app, L = app.L; if (!L) return []; const I = app.sel.items.filter(i => { const it = L.by.get(i)?.it; return it && !['gap', 'story', 'cap'].includes(it.type); }); if (I.length) return I; const e = this.base(); return e ? [e.it.id] : []; }
  /** 올려놓으면 뷰어에서 미리 본다. 스치기만 할 때는 바꾸지 않는다 */
  move(e) {
    if (e.buttons) return; const k = this.key(e); if (!k) return this.leave(); const c = e.target.closest('.fxt').querySelector('canvas')?.getBoundingClientRect(), f = c ? clamp((e.clientX - c.left) / c.width, 0, 1) : 0, was = this.hot?.k; this.hot = { k, f }; if (k[0] === 't') return this.draw(); if (was === k) return; clearTimeout(this.wait); if (k[0] === 'a') return this.peek(null); this.wait = setTimeout(() => this.peek(k), 160);
  }
  leave() { clearTimeout(this.wait); if (!this.hot) return; this.hot = null; this.peek(null); this.draw(); }
  peek(k) { const app = this.app; if (!k || app.player?.on) return app.setPeek(null, 'fx'); const ids = this.targets(), id = k.slice(2), add = k[0] === 'm' ? app.prefs.myFx[+id]?.fx || [] : [{ kind: id, p: defaults(FX[id]) }]; if (!ids.length || app.shown.br) return; app.setPeek(L => app.tweak(L, ids, it => { it.fx = [...(it.fx || []), ...add.map((x, i) => ({ id: 'peek' + i, kind: x.kind, p: structuredClone(x.p) }))]; }), 'fx'); }
  async add(k) {
    const app = this.app, id = k.slice(2); this.peek(null); clearTimeout(this.wait); if (k[0] === 't') return app.run('trans.add', { kind: id, dur: app.prefs.transDur }); if (k[0] === 'a') return app.run('sound.fx', { kind: id }); if (k[0] === 'f') return app.run('fx.add', { kind: id }); const P = app.prefs.myFx[+id], merge = 'preset:' + app.newDrag(), items = this.targets(); if (!items.length) return app.fail(Object.assign(new Error('먼저 타임라인에서 클립을 고르세요.'), { soft: true })); for (const f of P.fx) await app.run('fx.add', { items, kind: f.kind, p: f.p }, { merge }); toast(`‘${P.name}’ 묶음을 넣었습니다`);
  }
  context(e, k) { const app = this.app, id = k.slice(2), at = { x: e.clientX, y: e.clientY }; if (k[0] === 't') return menu(at, [{ label: '고른 자리에 넣기', key: k.slice(2) === app.prefs.trans ? '⌘T' : undefined, on: () => this.add(k) }, { label: '기본 트랜지션으로', check: app.prefs.trans === id, on: () => { app.setPref('trans', id); toast(`⌘T를 누르면 ‘${TRANS[id].name}’이 들어갑니다`); } }]); if (k[0] === 'm') return menu(at, [{ label: '넣기', on: () => this.add(k) }, { label: '묶음 지우기', on: () => app.setPref('myFx', app.prefs.myFx.filter((_, i) => i !== +id)) }]); menu(at, [{ label: '고른 클립에 넣기', on: () => this.add(k) }]); }
  down(e) {
    const k = this.key(e), B = this.app.browser; if (e.button || !k || k[0] === 'm') return; const x0 = e.clientX, y0 = e.clientY; let on = false; B.track(e, m => { if (!on && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return; if (!on) { on = true; clearTimeout(this.wait); this.peek(null); const id = k.slice(2), D = k[0] === 't' ? TRANS[id] : k[0] === 'a' ? AFX[id] : FX[id]; B.load = { k: { t: 'trans', a: 'afx', f: 'fx' }[k[0]], id, dur: SEC, name: D.name, pic: this.pics.get(k + '|last') || null }; } B.carry(m); }, (m, ok) => { if (on) B.drop(m, ok); });
  }
}
