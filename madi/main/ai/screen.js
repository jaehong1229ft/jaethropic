// 앱 안 컴퓨터 사용. AI가 이 앱의 창만 보고, 이 창 안에서만 누르고 입력한다.
// 다른 앱이나 바탕화면은 볼 수도 누를 수도 없다(그건 Claude 컴퓨터 사용이나 스카이다이브의 일이다).

const { nativeImage } = require('electron');
const wait = ms => new Promise(r => setTimeout(r, ms));
const MOD = { alt: 1, option: 1, opt: 1, ctrl: 2, control: 2, cmd: 4, command: 4, meta: 4, super: 4, win: 4, shift: 8 };
const NAMES = { enter: ['Enter', 13], return: ['Enter', 13], tab: ['Tab', 9], esc: ['Escape', 27], escape: ['Escape', 27], backspace: ['Backspace', 8], delete: ['Delete', 46], space: [' ', 32, 'Space'], up: ['ArrowUp', 38], down: ['ArrowDown', 40], left: ['ArrowLeft', 37], right: ['ArrowRight', 39], home: ['Home', 36], end: ['End', 35], pageup: ['PageUp', 33], pagedown: ['PageDown', 34], page_up: ['PageUp', 33], page_down: ['PageDown', 34], prior: ['PageUp', 33], next: ['PageDown', 34], minus: ['-', 189, 'Minus'], plus: ['+', 187, 'Equal'], equal: ['=', 187, 'Equal'], comma: [',', 188, 'Comma'], period: ['.', 190, 'Period'], slash: ['/', 191, 'Slash'], bracketleft: ['[', 219, 'BracketLeft'], bracketright: [']', 221, 'BracketRight'], semicolon: [';', 186, 'Semicolon'], quote: ["'", 222, 'Quote'], backslash: ['\\', 220, 'Backslash'] };
for (const [k, c] of [['alt', 18], ['ctrl', 17], ['shift', 16]]) NAMES[k] = [{ alt: 'Alt', ctrl: 'Control', shift: 'Shift' }[k], c]; NAMES.option = NAMES.alt; NAMES.control = NAMES.ctrl; NAMES.cmd = NAMES.meta = NAMES.command = NAMES.super = ['Meta', 91];
const SIGN = { '[': 'bracketleft', ']': 'bracketright', '-': 'minus', '=': 'equal', '+': 'plus', ',': 'comma', '.': 'period', '/': 'slash', ';': 'semicolon', "'": 'quote', '\\': 'backslash', ' ': 'space' };
/** macOS의 글자 칸은 이동·지우기를 "편집 명령"으로 따로 받아야 움직인다 */
const EDIT = { 'meta+a': 'selectAll', 'meta+c': 'copy', 'meta+x': 'cut', 'meta+v': 'paste', 'meta+z': 'undo', 'shift+meta+z': 'redo', Backspace: 'deleteBackward', Delete: 'deleteForward', ArrowLeft: 'moveLeft', ArrowRight: 'moveRight', ArrowUp: 'moveUp', ArrowDown: 'moveDown', 'shift+ArrowLeft': 'moveLeftAndModifySelection', 'shift+ArrowRight': 'moveRightAndModifySelection', 'shift+ArrowUp': 'moveUpAndModifySelection', 'shift+ArrowDown': 'moveDownAndModifySelection', 'meta+ArrowLeft': 'moveToLeftEndOfLine', 'meta+ArrowRight': 'moveToRightEndOfLine', Home: 'moveToLeftEndOfLine', End: 'moveToRightEndOfLine', Enter: 'insertNewline' };

/** "cmd+shift+z", "Return", "a" → 누를 키와 조합 키 */
function parseKey(s) {
  s = String(s); const parts = s.length > 1 ? s.split(/\+(?!$)/).map(x => x.trim()).filter(Boolean) : [s]; let mods = 0; const last = parts.pop();
  for (const p of parts) { const m = MOD[p.toLowerCase()]; if (!m) throw new Error(`모르는 조합 키: ${p}`); mods |= m; }
  let k = NAMES[last.toLowerCase()] || NAMES[SIGN[last]]; const f = /^f(\d{1,2})$/i.exec(last);
  if (!k && f && +f[1] <= 12) k = ['F' + f[1], 111 + +f[1]];
  if (!k && /^[a-z]$/i.test(last)) k = [mods & 8 || (last !== last.toLowerCase() && !mods) ? last.toUpperCase() : last.toLowerCase(), last.toUpperCase().charCodeAt(0), 'Key' + last.toUpperCase()];
  if (!k && /^\d$/.test(last)) k = [last, last.charCodeAt(0), 'Digit' + last];
  if (!k) throw new Error(`모르는 키: ${last}`);
  return { key: k[0], vk: k[1], code: k[2] || k[0], mods };
}

class Screen {
  constructor(getWin) { this.getWin = getWin; this.scale = 1; this.at = { x: 0, y: 0 }; this.held = false; this.who = null; this.cut = false; this.wake = null; }
  /** 사용자가 멈추면 기다리기와 키 누르고 있기를 바로 끝내고, 남은 동작을 하지 않는다 */
  cancel(who) { if (this.who !== who) return; this.cut = true; this.wake?.(); }
  pause(sec) { return new Promise(ok => { const end = () => { clearTimeout(t); this.wake = null; ok(); }, t = setTimeout(end, Math.max(0, Math.min(10, Number(sec) || 1)) * 1000); this.wake = end; }); }
  live() { if (this.cut) throw new Error('사용자가 멈췄습니다.'); }
  get wc() { const w = this.getWin(); if (!w || w.isDestroyed()) throw new Error('창이 닫혔습니다.'); if (w.isMinimized()) throw new Error('창이 최소화되어 있어 화면을 볼 수 없습니다. edit 도구를 쓰거나 사용자에게 창을 열어 달라고 하세요.'); return w.webContents; }
  async send(m, p) { const d = this.wc.debugger; if (!d.isAttached()) { d.attach('1.3'); await d.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }); } return d.sendCommand(m, p); }
  /** 화면을 쓰는 일이 끝나면 떼어 놓는다 */
  release() { try { const d = this.getWin()?.webContents.debugger; if (d?.isAttached()) { d.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: false }).catch(() => {}); d.detach(); } } catch { /* 창이 이미 닫힘 */ } }

  /** 창 그림. 그림의 1픽셀이 화면의 1점과 같도록 줄이고, 채팅처럼 보여 줄 필요 없는 곳(hide)은 덮는다 */
  async shot({ hide = [], region } = {}) {
    const { cssVisualViewport: v } = await this.send('Page.getLayoutMetrics'), W = Math.round(v.clientWidth), H = Math.round(v.clientHeight), dpr = await this.wc.executeJavaScript('devicePixelRatio');
    const r = region ? { x: Math.max(0, region[0] / this.scale), y: Math.max(0, region[1] / this.scale), w: Math.abs(region[2] - region[0]) / this.scale, h: Math.abs(region[3] - region[1]) / this.scale } : { x: 0, y: 0, w: W, h: H };
    if (!(r.w >= 4 && r.h >= 4)) throw new Error('확대할 영역이 너무 작습니다.'); const fit = Math.min(2560 / r.w, 1440 / r.h), k = region ? Math.min(3, fit) : Math.min(1, fit); if (!region) this.scale = k;
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', clip: { x: r.x, y: r.y, width: r.w, height: r.h, scale: k / dpr } });
    let im = nativeImage.createFromBuffer(Buffer.from(data, 'base64')), z = im.getSize(); const max = 2560; if (z.width > max) { im = im.resize({ width: max }); z = im.getSize(); }
    if (hide.length) { const b = im.toBitmap(), kx = z.width / r.w, ky = z.height / r.h; for (const q of hide) { const x0 = Math.max(0, Math.floor((q.x - r.x) * kx)), y0 = Math.max(0, Math.floor((q.y - r.y) * ky)), x1 = Math.min(z.width, Math.ceil((q.x + q.w - r.x) * kx)), y1 = Math.min(z.height, Math.ceil((q.y + q.h - r.y) * ky)); if (x1 <= x0) continue; for (let y = y0; y < y1; y++) b.fill(0xb4, (y * z.width + x0) * 4, (y * z.width + x1) * 4); } for (let i = 3; i < b.length; i += 4) b[i] = 255; im = nativeImage.createFromBitmap(b, { width: z.width, height: z.height }); }
    return { data: im.toJPEG(86).toString('base64'), mime: 'image/jpeg', w: z.width, h: z.height };      // 사진이 든 창을 PNG로 보내면 한 장이 몇 MB가 된다
  }

  mouse(type, x, y, o = {}) { this.at = { x, y }; return this.send('Input.dispatchMouseEvent', { type, x, y, button: 'none', buttons: this.held ? 1 : 0, pointerType: 'mouse', ...o }); }
  async press(c) {
    const { key, vk, code, mods } = c, text = !(mods & 6) && key.length === 1 ? key : key === 'Enter' ? '\r' : undefined, name = [mods & 8 ? 'shift' : '', mods & 4 ? 'meta' : ''].filter(Boolean).concat(key.length === 1 ? key.toLowerCase() : key).join('+');
    await this.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, modifiers: mods, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text, unmodifiedText: text, commands: process.platform === 'darwin' && EDIT[name] ? [EDIT[name]] : [] });
    return () => this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers: mods, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  }

  /** 동작 하나. 좌표는 마지막 창 그림의 픽셀. guard는 누르면 안 되는 곳(화면 점 단위) */
  async act(a, { guard = [], moved = () => {} } = {}) {
    const P = (x, y) => { x = Number(x) / this.scale; y = Number(y) / this.scale; if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('좌표가 숫자가 아닙니다.'); return { x, y }; };
    const safe = p => { if (guard.some(g => p.x >= g.x && p.y >= g.y && p.x < g.x + g.w && p.y < g.y + g.h)) throw new Error('그 자리는 채팅과 AI 설정이라 AI가 누를 수 없습니다.'); return p; };
    const go = async p => { moved(p.x, p.y); const s = this.at, n = 5; for (let i = 1; i <= n; i++) { await this.mouse('mouseMoved', s.x + (p.x - s.x) * i / n, s.y + (p.y - s.y) * i / n, { modifiers: mods }); await wait(12); } };
    const mods = (a.keys || []).reduce((m, k) => m | (MOD[String(k).toLowerCase()] || 0), 0), here = ['type', 'key', 'hold', 'wait', 'drag'].includes(a.type) ? null : safe(a.x != null ? P(a.x, a.y) : this.at);
    const click = async (button, n) => { if (a.x != null) await go(here); for (let i = 1; i <= n; i++) { await this.mouse('mousePressed', here.x, here.y, { button, buttons: button === 'right' ? 2 : button === 'middle' ? 4 : 1, clickCount: i, modifiers: mods }); await wait(30); await this.mouse('mouseReleased', here.x, here.y, { button, buttons: 0, clickCount: i, modifiers: mods }); await wait(30); } };
    switch (a.type) {
      case 'click': return click(['right', 'middle'].includes(a.button) ? a.button : 'left', Math.max(1, Math.min(3, a.count || 1)));
      case 'move': return go(here);
      case 'down': if (a.x != null) await go(here); this.held = true; return this.mouse('mousePressed', here.x, here.y, { button: 'left', buttons: 1, clickCount: 1, modifiers: mods });
      case 'up': if (a.x != null) await go(here); this.held = false; return this.mouse('mouseReleased', here.x, here.y, { button: 'left', buttons: 0, clickCount: 1, modifiers: mods });
      case 'drag': {
        const path = (a.path || []).map(p => safe(Array.isArray(p) ? P(p[0], p[1]) : P(p.x, p.y))); if (path.length < 2) throw new Error('끌기에는 점이 둘 이상 필요합니다.');
        await go(path[0]); this.held = true; await this.mouse('mousePressed', path[0].x, path[0].y, { button: 'left', buttons: 1, clickCount: 1, modifiers: mods });
        try { for (let i = 1; i < path.length; i++) { const A = path[i - 1], B = path[i], n = Math.max(2, Math.min(24, Math.round(Math.hypot(B.x - A.x, B.y - A.y) / 14))); moved(B.x, B.y); for (let k = 1; k <= n; k++) { this.live(); await this.mouse('mouseMoved', A.x + (B.x - A.x) * k / n, A.y + (B.y - A.y) * k / n, { button: 'left', buttons: 1, modifiers: mods }); await wait(8); } } } finally { const e = path.at(-1); this.held = false; await this.mouse('mouseReleased', e.x, e.y, { button: 'left', buttons: 0, clickCount: 1, modifiers: mods }); }
        return;
      }
      case 'scroll': if (a.x != null) await go(here); return this.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: here.x, y: here.y, deltaX: Number(a.dx) || 0, deltaY: Number(a.dy) || 0, modifiers: mods });
      case 'type': return this.send('Input.insertText', { text: String(a.text ?? '').slice(0, 5000) });
      case 'key': for (const s of [].concat(a.key)) for (let i = 0, n = Math.max(1, Math.min(40, a.repeat || 1)); i < n; i++) { this.live(); const up = await this.press(parseKey(s)); await wait(20); await up(); } return;
      case 'hold': { const up = await this.press(parseKey(a.key)); await this.pause(a.sec); return up(); }
      case 'wait': return this.pause(a.sec);
      default: throw new Error(`모르는 동작: ${a.type}`);
    }
  }
}
module.exports = { Screen, parseKey };
