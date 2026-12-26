// AI가 앱 화면을 직접 쓰는 동안을 돌본다.
//  - 사용자가 손을 멈춘 뒤에만 움직인다(마우스나 자판을 쓰면 기다린다)
//  - 무엇을 하는지 커서와 띠로 보여 주고, esc나 다른 곳을 누르면 바로 멈춘다
//  - 채팅과 AI 설정은 가려서 찍고, 누르지 못하게 한다
//  - 이때 생긴 변화는 기록에 그 AI의 이름으로 남긴다

import { Doc } from '../model/history.js';
import { h, icon, render } from '../ui/dom.js';
import { NAME, STOPPED } from './names.js';
import { esc } from './esc.js';

const rest = ms => new Promise(r => setTimeout(r, ms)), LOOK = new Set(['screenshot', 'zoom', 'where', 'wait']), QUIET = 1200;
const KEYS = { click: '누르기', move: '가리키기', down: '누르고 있기', up: '떼기', drag: '끌기', scroll: '넘기기', type: '입력', key: '단축키', hold: '키 누르고 있기', wait: '기다리기', screenshot: '화면 보기', zoom: '크게 보기', where: '커서 자리 보기' };
export const sayAct = a => a.type === 'type' ? `입력: ${String(a.text ?? '').slice(0, 40)}` : a.type === 'key' || a.type === 'hold' ? `단축키: ${[].concat(a.key).join(' ')}` : KEYS[a.type] || a.type;

export class Hand {
  constructor(app) {
    this.app = app; this.who = null; this.at = null; this.touched = 0; this.chain = Promise.resolve();
    this.el = document.createElement('div'); this.el.className = 'aihand'; document.body.append(this.el);
    const near = e => this.at && Math.abs(e.clientX - this.at.x) < 3 && Math.abs(e.clientY - this.at.y) < 3, mine = e => e.target.closest?.('#chat, .aihand, .ais');
    for (const k of ['pointermove', 'pointerdown', 'wheel', 'keydown']) addEventListener(k, e => { if (!this.busy) this.touched = performance.now(); else if (k === 'pointermove' && !near(e) && !this.moving) this.touched = performance.now(); }, { capture: true, passive: true });
    addEventListener('pointerdown', e => { if (this.busy && !near(e) && !mine(e)) this.quit('직접 누르셔서 화면 사용을 멈췄습니다.'); }, true);
    addEventListener('pointerdown', e => { if (!this.busy && !mine(e)) this.back = null; }, true);      // 사용자가 다른 곳을 눌렀으면 초점을 채팅으로 되돌리지 않는다
    esc.stop = () => { if (!this.who || this.esc || !this.app.talks[this.who].busy) return false; this.quit('esc를 눌러 화면 사용을 멈췄습니다.'); return true; };
  }
  quit(why) { const w = this.who; if (w) this.app.talks[w].stop(why); }
  /** 본체가 알려 준 다음 자리(창 안의 점) */
  point(x, y) { this.at = { x, y }; this.draw(); }
  draw() {
    const w = this.who; render(this.el, !w ? null : [this.at ? h('div.aicur.ptr', { key: 'p', class: w, style: { transform: `translate(${Math.round(this.at.x)}px,${Math.round(this.at.y)}px)` } }, h('i', { html: '<svg width="18" height="20" viewBox="0 0 18 20"><path d="M2 1.5 15.5 11l-6 1.2L6.4 18z" fill="currentColor" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>' })) : null,
      h('div.handbar', { key: 'b', class: w, role: 'status' }, h('i.beat'), h('span', this.wait ? `${NAME[w]}가 기다리는 중. 손을 떼면 이어서 합니다` : `${NAME[w]}가 화면을 쓰는 중`), h('button.btn.sm', { onclick: () => this.quit('화면 사용을 멈췄습니다.') }, icon('stop', 13), '멈추기', h('kbd', 'esc')))]);
  }
  /** 누르면 안 되는 곳과 찍지 않을 곳 */
  rects() { const r = [...document.querySelectorAll('#chat:not([hidden]), .aihand .handbar, .ais, .dlg.private')].map(e => e.getBoundingClientRect()).filter(b => b.width).map(b => ({ x: b.x, y: b.y, w: b.width, h: b.height })), hide = [...document.querySelectorAll('#chat:not([hidden]), .dlg.private')].map(e => e.getBoundingClientRect()).map(b => ({ x: b.x, y: b.y, w: b.width, h: b.height })); return { guard: r, hide }; }
  async calm(signal, on) {
    const t0 = performance.now(); let said = false;
    while (performance.now() - this.touched < QUIET) { if (signal?.aborted) throw new Error(STOPPED); if (performance.now() - t0 > 60000) throw new Error('사용자가 계속 화면을 쓰고 있어 60초를 기다렸지만 하지 못했습니다. 사용자에게 알리고 기다리세요.'); if (!said) { said = true; this.wait = true; on(true); this.draw(); } await rest(120); }
    if (said) { this.wait = false; on(false); this.draw(); }
  }

  /** 채팅에 글을 쓰던 중이면 AI가 누르고 입력하는 동안만 초점을 빌리고, 끝나면 돌려준다. AI가 연 입력 칸이나 창은 그대로 둔다 */
  borrow() { const f = document.activeElement; if (!f?.closest?.('#chat')) return; this.back = f; if (this.spot?.isConnected) this.spot.focus({ preventScroll: true }); else f.blur(); }
  lend() { const a = document.activeElement, idle = !a || a === document.body || a.tagName === 'CANVAS' || a.tabIndex < 0 || (a.tagName === 'BUTTON' && !a.closest('.dlg, .pop, .ais')); if (!this.back?.isConnected || !idle) return; this.spot = a === document.body ? null : a; this.back.focus({ preventScroll: true }); }

  /** 도구 see_screen, use_screen. 두 AI가 한꺼번에 쓰지 않도록 줄을 세운다 */
  use(job) { const p = this.chain.then(() => this.go(job)); this.chain = p.catch(() => {}); return p; }
  async go({ who, name, input, each, signal, part, bump, allow, turn }) {
    const { app } = this, L = name === 'see_screen' ? [input.zoom ? { type: 'zoom', region: input.zoom } : { type: 'screenshot' }] : input.actions || [], steps = [], acts = L.filter(a => !LOOK.has(a.type)), ask = (op, ...a) => app.bridge.ai.ask(op, ...a); let last = null;
    if (signal?.aborted) throw new Error(STOPPED); part.note = acts.length ? '화면에서 직접 하기' : '화면 보기'; part.lines = L.map(a => ({ id: a.type, name: sayAct(a) })); bump();
    if (acts.length && app.prefs.ai.ask) { part.state = 'ask'; bump(); if (!await allow()) { part.state = 'no'; bump(); const t = '사용자가 이 동작을 하지 않기로 했습니다.'; return { content: [{ type: 'text', text: t }], error: true, steps: L.map(() => ({ error: true, text: t })) }; } part.state = 'run'; bump(); }
    clearTimeout(this.off); this.who = who; if (!turn.handed) { turn.handed = true; this.at = null; } this.draw();
    try {
      if (!turn.screened && app.holds.size && acts.length) await this.calm(signal, w => { part.state = w ? 'wait' : 'run'; bump(); }); turn.screened = true;
      for (const [i, a] of L.entries()) {
        const row = part.lines[i], act = !LOOK.has(a.type); if (signal?.aborted) throw new Error(STOPPED);
        if (act) { await this.calm(signal, w => { part.state = w ? 'wait' : 'run'; bump(); }); this.borrow(); }
        row.on = true; bump(); this.busy = act; this.esc = act && ['key', 'hold'].includes(a.type) && /\besc(ape)?\b/i.test([].concat(a.key).join(' ')); this.moving = act; if (act) Doc.hand = who;
        let r; try { r = await ask('screen', who, { actions: [a], ...this.rects(), shot: false }); if (act) await rest(a.type === 'move' ? 20 : 90); } finally { this.busy = this.moving = this.esc = false; Doc.hand = null; turn.gather(); if (act) this.lend(); }
        const s = r.steps[0] || { text: 'OK' }; steps.push(s); row.on = false; if (s.error) { row.err = s.text; bump(); break; } row.ok = true; if (s.image) { last = s.image; if (!a.region) row.shot = true; } bump();
      }
      if (signal?.aborted) throw new Error(STOPPED); const err = steps.find(s => s.error);
      if (each) return { content: [], steps, error: !!err };
      if (!last || acts.length) { await rest(160); last = (await ask('screen', who, { actions: [], ...this.rects(), shot: true })).image; }
      if (last) part.pic = `data:${last.mime};base64,${last.data}`; return { content: [{ type: 'text', text: [...L.slice(0, steps.length).map((a, i) => `${i + 1}. ${a.type}: ${steps[i].error ? '실패: ' + steps[i].text : steps[i].text || '됨'}`), last ? `창 그림 ${last.w}×${last.h}px. 회색으로 덮인 곳은 채팅이라 볼 수도 누를 수도 없습니다.` : ''].filter(Boolean).join('\n') }, ...(last ? [{ type: 'image', mime: last.mime, data: last.data }] : [])], error: !!err };
    } catch (e) { return { content: [{ type: 'text', text: e.message }], error: true, steps: [...steps, ...L.slice(steps.length).map(() => ({ error: true, text: e.message }))] }; } finally { this.wait = false; clearTimeout(this.off); this.off = setTimeout(() => this.rest(), 1600); }
  }
  /** 화면 쓰기가 끝났다: 띠와 커서를 치운다 */
  rest() { clearTimeout(this.off); this.lend(); this.who = this.at = this.back = this.spot = null; this.draw(); this.app.bridge.ai?.ask('release').catch(() => {}); }
}
