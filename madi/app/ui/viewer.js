// 뷰어: 화면, 재생 단추와 시각, 보기 설정, 화면 위의 손잡이.

import { h, icon, render, later, clamp } from './dom.js';
import { ib, seg } from './controls.js';
import { menu } from './pop.js';
import { whole } from './hangul.js';
import { Player } from '../engine/player.js';
import { handlesOf } from './handles.js';
import { menus, toPop } from './menus.js';
import { drawScope, SCOPES } from './scopes.js';
import { tc, parseTc, rateName, human, SEC } from '../model/time.js';
import { hasVideo, seqDur } from '../model/doc.js';
import { TITLES } from '../engine/text.js';

const TOOL = { transform: ['변형', 'transform'], crop: ['크롭', 'crop'], distort: ['왜곡', 'distort'] };
export class Viewer {
  constructor(app, host) {
    this.app = app; this.host = host; app.viewer = this; app.osc = null; app.fxSel = null; this.zoom = 0; this.pan = [0, 0]; this.guides = []; this.k = 1; this.box = { x: 0, y: 0, w: 2, h: 2 };
    const mk = (tag, c, to = host) => { const e = document.createElement(tag); e.className = c; to.append(e); return e; }; this.head = mk('div', 'vhead'); const mid = mk('div', 'vmid'); this.scopes = mk('div', 'scopes', mid); this.stage = mk('div', 'vstage', mid); this.pic = mk('canvas', 'pic', this.stage); this.ov = mk('canvas', 'ov', this.stage); this.empty = mk('div', 'vempty', this.stage); this.foot = mk('div', 'vfoot'); this.g = this.ov.getContext('2d'); this.ov.tabIndex = 0; this.ov.setAttribute('role', 'application'); this.ov.setAttribute('aria-label', '뷰어 화면');
    const p = new Player(this.pic); app.wire(p); p.options({ quality: app.prefs.quality, caps: app.prefs.caps }); this.draw = later(() => this.paint()); this.drawHead = later(() => render(this.head, this.top())); this.drawFoot = later(() => render(this.foot, this.bottom())); const all = () => { this.fit(); this.drawHead(); this.drawFoot(); };
    new ResizeObserver(() => this.fit()).observe(this.stage); app.on('view show lib layout', all); app.on('state', () => { this.peek(); all(); }); app.on('head', () => { this.draw(); this.time(); }); app.on('sel play', () => { this.peek(); this.draw(); this.drawFoot(); this.drawHead(); }); app.on('osc', () => { this.peek(); this.draw(); this.drawFoot(); this.drawHead(); });
    app.on('prefs', k => { if (k === 'quality' || k === 'caps') p.options({ quality: app.prefs.quality, caps: app.prefs.caps }); if (k === 'vol') p.volume(app.prefs.vol); if (k === 'scope') this.scope(); all(); }); app.on('fullview', () => this.full()); app.on('peek', () => this.drawHead()); app.on('fxadded', id => { const it = app.S && app.L.all.find(e => e.it.fx?.some(f => f.id === id)); if (it) { app.osc = null; app.fxSel = id; app.emit('osc'); } });
    this.ov.onpointerdown = e => this.down(e); this.ov.onpointermove = e => this.move(e); this.ov.onpointerleave = () => { if (!this.drag) { this.hot = null; } }; this.ov.ondblclick = e => this.double(e); this.ov.oncontextmenu = e => { e.preventDefault(); this.context(e); }; this.stage.onwheel = e => { if (e.ctrlKey || e.altKey) { e.preventDefault(); this.setZoom((this.zoom || this.scale()) * Math.exp(-e.deltaY / 180)); } else if (this.zoom) { e.preventDefault(); this.pan = [this.pan[0] - e.deltaX, this.pan[1] - e.deltaY]; this.fit(); } };
    p.listen('scope', m => this.onScope(m)); this.scope(); all();
  }
  /* ---------- 자리 ---------- */
  get S() { return this.app.doc ? this.app.shown.S : null; }
  scale() { const S = this.S; return S ? this.box.w / S.w : 1; }
  at = ([x, y]) => [this.box.x + this.box.w / 2 + x * this.k, this.box.y + this.box.h / 2 - y * this.k]; un = ([x, y]) => [(x - this.box.x - this.box.w / 2) / this.k, -(y - this.box.y - this.box.h / 2) / this.k];
  setZoom(z) { const S = this.S; if (!S) return; this.zoom = z ? clamp(z, .05, 8) : 0; if (!z) this.pan = [0, 0]; this.fit(); this.drawHead(); }
  fit() {
    const r = this.stage.getBoundingClientRect(), S = this.S, d = devicePixelRatio || 1; this.W = r.width; this.H = r.height; if (this.ov.width !== Math.round(r.width * d) || this.ov.height !== Math.round(r.height * d)) { this.ov.width = Math.max(1, Math.round(r.width * d)); this.ov.height = Math.max(1, Math.round(r.height * d)); } this.pic.style.visibility = S ? '' : 'hidden'; this.empty.hidden = !!S && (seqDur(S) > 0 || this.app.shown.br); if (!this.empty.hidden) render(this.empty, this.blank());
    if (!S || r.width < 20) return this.draw(); const m = document.body.classList.contains('fullview') ? 0 : 10, f = Math.min((r.width - m * 2) / S.w, (r.height - m * 2) / S.h), k = this.zoom || f, w = Math.round(S.w * k), hh = Math.round(S.h * k), lim = a => Math.max(0, a); if (this.zoom) this.pan = [clamp(this.pan[0], -lim((w - r.width) / 2 + 20), lim((w - r.width) / 2 + 20)), clamp(this.pan[1], -lim((hh - r.height) / 2 + 20), lim((hh - r.height) / 2 + 20))];
    this.box = { x: Math.round((r.width - w) / 2 + (this.zoom ? this.pan[0] : 0)), y: Math.round((r.height - hh) / 2 + (this.zoom ? this.pan[1] : 0)), w, h: hh }; this.k = w / S.w; Object.assign(this.pic.style, { left: this.box.x + 'px', top: this.box.y + 'px', width: w + 'px', height: hh + 'px' });
    const q = Math.min(1, S.w / (w * d)), pw = Math.max(2, Math.round(w * d * q)), ph = Math.max(2, Math.round(hh * d * q)); if (pw !== this.pw || ph !== this.ph) { this.pw = pw; this.ph = ph; this.app.player.size(pw, ph); } this.draw();
  }
  blank() { const app = this.app, S = this.S; return S ? h('div.hollow', '타임라인이 비어 있습니다. 브라우저에서 클립을 끌어다 놓거나, 클립을 고르고 E를 누르세요.') : h('div.hollow', Object.keys(app.lib?.projects || {}).length || Object.keys(app.lib?.clips || {}).length ? '브라우저에서 클립에 마우스를 올리거나 프로젝트를 두 번 누르세요.' : '영상 파일을 창에 끌어다 놓으면 시작할 수 있습니다.'); }

  /* ---------- 손잡이 ---------- */
  /** 손잡이가 다룰 클립. 고른 것 가운데 재생선이 지나는 것, 없으면 도구를 켰을 때 맨 위의 클립 */
  target() {
    const app = this.app; if (!app.doc || app.player.on || app.shown.br || !app.S || !app.end) return null; const t = Math.min(app.now, app.end - app.fd), L = app.L, ok = e => e && t >= e.abs && t < e.end && e.it.type !== 'gap' && e.it.type !== 'cap' && e.it.type !== 'story' && !e.it.off && hasVideo(e.it, app.lib); let e = null; for (const id of app.sel.items) { const q = L.by.get(id); if (ok(q)) { e = q; break; } } if (!e && app.osc && !app.sel.items.length) e = L.all.filter(ok).sort((a, b) => b.lane - a.lane)[0] || null; return e ? { e, it: e.it, t: e.it.start + t - e.abs } : null;
  }
  /** 크롭 도구를 켠 동안에는 잘라 내기 전의 그림을 보여 준다 */
  peek() { const app = this.app; if (!app.doc) return; const T = app.osc === 'crop' && !app.player.on ? this.target() : null, id = T?.it.id || null; if (id === (this.bare || null)) return; this.bare = id; app.setPeek(id ? lib => app.bare(lib, id) : null, 'crop'); }
  setOsc(k) { const app = this.app; app.osc = app.osc === k ? null : k; if (app.osc) { app.showTl(); app.halt(); if (!app.sel.items.length) { const T = this.target(); if (T) app.pick({ items: [T.it.id] }); } } app.emit('osc'); }
  list() { const T = this.target(); if (!T) return []; try { return handlesOf(this, this.app, T); } catch (e) { console.error(e); return []; } }
  spot(e) { const r = this.ov.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  find(x, y) { for (const c of this.H0 || []) { const k = c.hit(x, y); if (k) return [c, k]; } return null; }
  move(e) { if (this.drag) return; const [x, y] = this.spot(e), f = this.find(x, y); this.ov.style.cursor = f ? f[0].cursor(f[1]) : this.zoom ? 'grab' : 'default'; }
  down(e) {
    if (e.button) return; this.ov.focus({ preventScroll: true }); this.app.setFocus('tl'); const [x, y] = this.spot(e), f = this.find(x, y), id = e.pointerId; let go = null; if (f) { this.app.newDrag(); go = f[0].start(f[1], x, y, e); if (!go) return; } else if (this.zoom) { const p = [...this.pan]; go = (a, b) => { this.pan = [p[0] + a - x, p[1] + b - y]; this.fit(); }; } else return this.pickAt(x, y);
    this.ov.setPointerCapture(id); this.drag = true; let moved = false; if (f) this.app.hold('osc', '뷰어에서 손잡이를 끄는 중'); this.ov.onpointermove = m => { const [a, b] = this.spot(m); if (!moved && Math.hypot(a - x, b - y) < 2.5) return; moved = true; go(a, b, m); }; this.ov.onpointerup = this.ov.onpointercancel = () => { this.ov.onpointermove = e => this.move(e); this.ov.onpointerup = this.ov.onpointercancel = null; this.drag = false; this.guides = []; this.app.release('osc'); this.app.newDrag(); this.draw(); };
  }
  /** 화면에서 누른 자리의 클립을 고른다. 위에 있는 것부터 */
  pickAt(x, y) { const app = this.app; if (!app.S || app.shown.br || app.player.on) return; const t = Math.min(app.now, app.end - app.fd), E = app.L.all.filter(e => t >= e.abs && t < e.end && !['gap', 'cap', 'story'].includes(e.it.type) && !e.it.off && hasVideo(e.it, app.lib)).sort((a, b) => b.lane - a.lane); for (const e of E) { const L = handlesOf({ ...this, S: app.S, at: this.at, un: this.un, k: this.k }, { ...app, osc: 'transform', fxSel: null, prefs: app.prefs, lib: app.lib }, { e, it: e.it, t: e.it.start + t - e.abs }); const T = ['title', 'gen'].includes(e.it.type) ? handlesOf({ ...this, S: app.S, at: this.at, un: this.un, k: this.k }, { ...app, osc: null, fxSel: null, prefs: app.prefs, lib: app.lib }, { e, it: e.it, t: e.it.start + t - e.abs }) : null; if ((T?.length ? T : L).some(c => c.hit(x, y))) { if (!app.sel.items.includes(e.it.id)) app.pick({ items: [e.it.id], range: null }); return; } } if (app.sel.items.length) app.pick({ items: [] }); }
  double(e) { const T = this.target(); if (T?.it.type === 'title') { this.app.panel('inspector', true); this.app.emit('editTitle', T.it.id); } else if (!T) this.setZoom(0); void e; }
  context(e) { const app = this.app, M = menus(app), V = M.find(m => m.label === '클립').items; menu({ x: e.clientX, y: e.clientY }, [...Object.entries(TOOL).map(([k, [n, ic]]) => ({ label: n, icon: ic, check: app.osc === k ? true : undefined, on: () => this.setOsc(k) })), '-', ...toPop(app, V.slice(0, 3)), '-', { label: '화면에 맞추기', on: () => this.setZoom(0) }, { label: '원래 크기(100%)', on: () => this.setZoom(1 / (devicePixelRatio || 1)) }]); }
  paint() {
    const g = this.g, d = devicePixelRatio || 1, app = this.app, S = this.S; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, this.W, this.H); if (!S) return; const b = this.box, O = app.prefs.over;
    if (O.grid) { g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 1; g.beginPath(); for (const u of [1 / 3, 2 / 3]) { g.moveTo(b.x + b.w * u, b.y); g.lineTo(b.x + b.w * u, b.y + b.h); g.moveTo(b.x, b.y + b.h * u); g.lineTo(b.x + b.w, b.y + b.h * u); } g.stroke(); }
    for (const [k, m] of [['action', .035], ['title', .05]]) if (O[k]) { g.strokeStyle = k === 'title' ? 'rgba(242,207,114,.8)' : 'rgba(169,185,247,.7)'; g.lineWidth = 1; g.strokeRect(b.x + b.w * m + .5, b.y + b.h * m + .5, b.w * (1 - m * 2), b.h * (1 - m * 2)); }
    this.H0 = this.list(); for (const c of [...this.H0].reverse()) c.draw(g); g.strokeStyle = '#ff9d9d'; g.lineWidth = 1; for (const [a, v] of this.guides) { g.beginPath(); const [x, y] = this.at([v, v]); if (a === 'x') { g.moveTo(Math.round(x) + .5, b.y - 6); g.lineTo(Math.round(x) + .5, b.y + b.h + 6); } else { g.moveTo(b.x - 6, Math.round(y) + .5); g.lineTo(b.x + b.w + 6, Math.round(y) + .5); } g.stroke(); }
  }

  /* ---------- 위아래 막대 ---------- */
  top() {
    const app = this.app, s = app.doc ? app.shown : {}, S = s.S; if (!S) return h('span.grow'); const p = app.prefs, C = s.br ? app.lib.clips[app.show.id] : null, m = C?.media && app.lib.media[C.media], z = Math.round(this.k * (devicePixelRatio || 1) * 100), O = p.over, tog = k => () => app.setPref('over', { ...O, [k]: !O[k] });
    const fmt = m ? [m.video ? `${m.video.w}×${m.video.h}` : '소리', m.kind === 'video' && m.video.fps ? `${+m.video.fps.toFixed(2)}fps` : '', m.audio ? m.audio.ch > 1 ? '스테레오' : '모노' : ''] : [`${S.w}×${S.h}`, `${rateName(S.fd)}fps`, '스테레오'];
    if (app.osc) return h('div.vh', h('b.vname', TOOL[app.osc][0]), h('span.grow'), h('button.btn.sm', { onclick: () => app.run('pose.reset', { part: app.osc }) }, '재설정'), h('button.btn.sm.pri', { onclick: () => this.setOsc(app.osc) }, '완료'));
    if (app.peekWho === 'ai') return h('div.vh', h('b.vname', 'AI가 손대기 전 모습'), h('span.grow'), h('button.btn.sm.pri', { onclick: () => app.setPeek(null, 'ai') }, '지금으로'));
    return h('div.vh', h('span.vfmt', fmt.filter(Boolean).join(', ')), h('b.vname', icon(s.br ? m?.kind === 'audio' ? 'music' : m?.kind === 'image' ? 'photo' : 'video' : 'project', 14), h('span', (s.br ? C?.name : S.name) || '')),
      h('span.vright', h('button.pick.txt', { 'aria-label': '확대 비율', onclick: e => menu(e.currentTarget, [{ label: '화면에 맞추기', check: !this.zoom ? true : undefined, on: () => this.setZoom(0) }, '-', ...[25, 50, 100, 200, 400].map(q => ({ label: q + '%', check: this.zoom && z === q ? true : undefined, on: () => this.setZoom(q / 100 / (devicePixelRatio || 1)) }))]) }, h('span', z + '%'), icon('down', 12)),
        h('button.pick.txt', { 'aria-label': '보기 설정', onclick: e => menu(e.currentTarget, [{ head: '화질' }, { label: '좋은 화질', check: p.quality === 'best', on: () => app.setPref('quality', 'best') }, { label: '빠른 재생', check: p.quality === 'fast', on: () => app.setPref('quality', 'fast'), hint: '재생 화면을 절반 크기로 계산합니다' }, '-', { head: '겹쳐 보기' }, { label: '자막', check: p.caps, on: () => app.setPref('caps', !p.caps) }, { label: '제목 안전 영역', check: O.title, on: tog('title') }, { label: '동작 안전 영역', check: O.action, on: tog('action') }, { label: '삼등분 격자', check: O.grid, on: tog('grid') }, '-', { head: '비디오 스코프' }, { label: '끄기', check: !p.scope, on: () => app.setPref('scope', '') }, ...SCOPES.map(([k, n]) => ({ label: n, check: p.scope === k, on: () => app.setPref('scope', k) }))]) }, h('span', '보기'), icon('down', 12))));
  }
  bottom() {
    const app = this.app, S = this.S, on = app.player?.on, off = !S, tl = S && !app.shown.br, M = app.doc && menus(app), sub = (m, n) => M.find(x => x.label === m).items.find(x => x.label === n).sub, T = this.target(), crop = app.osc === 'crop' && T ? T.it.x?.crop || 'trim' : null;
    return h('div.vf', h('div.row.tight.vl', crop ? seg({ v: crop, label: '크롭 방식', small: true, options: [['trim', '트림'], ['crop', '크롭'], ['ken', '켄 번스']], on: v => app.run('pose.set', { items: [T.it.id], crop: v }) }) : [h('button.ib.wide', { disabled: !tl, class: app.osc ? 'on' : '', 'aria-label': '변형, 크롭, 왜곡', title: '변형, 크롭, 왜곡', onclick: e => menu(e.currentTarget, Object.entries(TOOL).map(([k, [n, ic]]) => ({ label: n, icon: ic, check: app.osc === k ? true : undefined, on: () => this.setOsc(k) }))) }, icon(TOOL[app.osc || 'transform'][1], 17), icon('down', 11)),
        h('button.ib.wide', { disabled: !tl, 'aria-label': '색과 소리 다듬기', title: '색과 소리 다듬기', onclick: e => menu(e.currentTarget, [...toPop(app, M.find(m => m.label === '수정').items.slice(0, 3)), '-', { label: '소리 크기 고르게', on: () => app.run('auto.level') }, { label: '목소리 또렷하게', on: () => app.run('sound.set', { eq: 'voice' }) }, { label: '주변 잡음 줄이기', on: () => app.run('sound.set', { nr: 60 }) }]) }, icon('wand', 17), icon('down', 11)),
        h('button.ib.wide', { disabled: !tl, 'aria-label': '속도', title: '속도', onclick: e => menu(e.currentTarget, toPop(app, sub('수정', '속도'))) }, icon('speed', 17), icon('down', 11))]),
      h('div.vc', h('button.ib.vplay', { disabled: off, 'aria-label': on ? '멈춤' : '재생', title: (on ? '멈춤' : '재생') + ' (스페이스)', onclick: () => app.toggle() }, icon(on ? 'pause' : 'play', 19)), h('input.vtc', { type: 'text', 'aria-label': '재생선 시각', title: '누르고 시각을 적으면 그 자리로 갑니다. +15는 15프레임 뒤', spellcheck: false, disabled: off, mount: el => { this.tcEl = el; }, onfocus: e => { e.target.select(); }, onkeydown: e => { if (e.key === 'Enter') { const s = app.shown, t = parseTc(whole(e.target.value), s.S.fd, s.t); e.target.blur(); if (t != null) { app.seekShown(t); app.tl?.reveal(t); } this.time(true); this.ov.focus(); } else if (e.key === 'Escape') { e.target.blur(); this.time(true); e.stopPropagation(); } }, onblur: () => this.time(true) })),
      h('div.row.tight.vr2', ib('loop', '되풀이해 재생', () => { app.loop = !app.loop; app.emit('play'); }, { on: !!app.loop, key: '⌘L', off, size: 16 }), h('div.vol', { title: '듣는 크기. 결과물에는 영향이 없습니다' }, ib(app.prefs.vol ? 'volume' : 'mute', app.prefs.vol ? '소리 끄기' : '소리 켜기', () => app.setPref('vol', app.prefs.vol ? 0 : 1), { size: 16 }), h('input', { type: 'range', min: 0, max: 1, step: .02, value: app.prefs.vol, 'aria-label': '듣는 크기', oninput: e => app.setPref('vol', +e.target.value) })), ib(document.body.classList.contains('fullview') ? 'unfull' : 'full', '뷰어를 화면 가득', () => this.full(), { key: '⇧⌘F', off, size: 16 })));
  }
  time(force) { const el = this.tcEl; if (!el || (document.activeElement === el && !force)) return; const s = this.app.doc && this.app.shown; el.value = s?.S ? tc(s.t, s.S.fd) : '--:--:--:--'; }
  full() { const on = document.body.classList.toggle('fullview'); this.app.bridge.fullscreen?.(on); this.fit(); this.drawFoot(); setTimeout(() => this.fit(), 400); }

  /* ---------- 스코프 ---------- */
  scope() { const k = this.app.prefs.scope; this.scopes.hidden = !k; this.app.player.scope(!!k); if (!k) { this.scopes.replaceChildren(); this.sc = null; return; } if (!this.sc) { this.sc = document.createElement('canvas'); this.scopes.append(this.sc); } if (this.last) this.onScope(this.last); }
  onScope(m) { this.last = m; if (!this.sc) return; const r = this.scopes.getBoundingClientRect(), d = devicePixelRatio || 1, w = Math.round(r.width * d), hh = Math.round(r.height * d); if (w < 10) return; if (this.sc.width !== w || this.sc.height !== hh) { this.sc.width = w; this.sc.height = hh; } drawScope(this.sc.getContext('2d'), this.app.prefs.scope, m, w, hh, d); }
}
export { human, SEC, TITLES };
