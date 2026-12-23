// AI 한 명과의 대화. 본체(main/ai)가 보내는 소식을 받아 화면에 보일 목록으로 바꾸고, AI가 부른 도구를 실행해 답한다.
// 대화는 앱을 켜 둔 동안 이 자리(메모리)에만 있고 파일로 남지 않는다.

import { manual, TOOLS } from './manual.js';
import { runTool } from './tools.js';
import { describe, shoot } from './look.js';
import { Trail } from './undo.js';
import { NAME } from './names.js';

let seq = 0; const J = JSON.stringify, KEEP = 12, TITLE = { get_document: '문서 살펴보기', see_canvas: '그림 보기', edit: '편집 준비', see_screen: '화면 보기', use_screen: '화면에서 직접 하기' };
const strip = p => ({ mime: p.mime, data: p.data });

/** 사용자의 말 한 번에 대한 AI의 일 한 묶음. 어떤 문서의 어떤 기록을 만들었는지 기억해 되돌릴 수 있게 한다 */
class Turn {
  constructor(app, who) { this.app = app; this.who = who; this.trails = []; this.doc = null; if (app.doc && !app.atHome) { this.follow(app.doc); app.doc.actors[who] = { active: app.doc.state.active, sel: app.doc.state.sel }; } }
  follow(doc) { this.doc = doc; if (!this.trails.some(x => x.doc === doc)) this.trails.push({ doc, from: doc.history[doc.hi], t: new Trail(this.who) }); }
  /** 다음 일이 시작된 뒤에는 모으지 않는다. 늦게 끝난 도구가 다음 일이 만든 것까지 이 일로 셈하지 않도록 */
  gather() { if (!this.shut) for (const x of this.trails) x.t.gather(x.doc, x.from); }
  get made() { return this.trails.filter(x => x.t.log.length && this.app.docs.includes(x.doc)); }
  get gone() { return this.made.every(x => x.t.gone); }
  /** 이 일을 하기 전 모습(지금 보고 있는 문서의) */
  get before() { const x = this.made.find(x => x.doc === this.app.doc); return x && !x.t.gone ? x.t.before : null; }
  undo(all) { let n = 0, blocked = null; const left = []; for (const x of this.made) { const r = x.t.undo({ all }); n += r.n || 0; left.push(...(r.left || [])); blocked ||= r.blocked; } this.result = { n, left, blocked }; return this.result; }
}

export class Talk {
  constructor(app, who) { Object.assign(this, { app, who, items: [], turns: [], queue: [], calls: new Map(), busy: false, live: false, link: null, draft: '', pics: [], hint: '', model: '', limit: null }); this.use = { in: 0, out: 0, usd: 0, n: 0, blind: false }; }
  ask(op, ...a) { return this.app.bridge.ai.ask(op, this.who, ...a); }
  draw() { this.app.emit('chat', this.who); }
  get mode() { return this.app.prefs.ai.mode[this.who] || 'cli'; }
  get cfg() { const p = this.app.prefs.ai; return { mode: this.mode, model: p.model[`${this.who}-${this.mode}`] || '', effort: p.effort[this.who] || '' }; }
  /** 연결되어 있으면 true, 아니면 false, 아직 모르면 null */
  get ready() { const l = this.link; return !l ? null : this.mode === 'api' ? !!l.key : !!(l.cli?.found && l.cli.signedIn); }
  async refresh(again) { this.checking = true; this.draw(); try { this.link = await this.ask('status', !!again); } catch (e) { this.link = { cli: { found: false }, key: null, error: e.message }; } this.checking = false; this.draw(); return this.ready; }

  /* ---------- 목록 ---------- */
  item(kind, o) { const x = { key: 'i' + ++seq, kind, ...o }; this.items.push(x); return x; }
  get cur() { const a = this.items.at(-1); return a?.kind === 'ai' && a.turn === this.turn ? a : this.item('ai', { turn: this.turn, parts: [] }); }
  part(kind, o) { const p = { key: 'p' + ++seq, kind, step: this.step, ...o }; this.cur.parts.push(p); return p; }
  /** 이어지는 글자는 쓰던 문단에 붙인다. 그 사이 사용자가 끼어들었어도 문장을 끊지 않는다 */
  write(kind, t) { const p = this.items.findLast(x => x.kind === 'ai' && x.turn === this.turn)?.parts.at(-1); if (!this.split && p?.kind === kind && p.step === this.step) p.text += t; else this.part(kind, { text: t.replace(/^\s+/, '') }); this.split = false; }

  /* ---------- 보내기 ---------- */
  async send(text, pics = []) {
    const m = this.item('me', { text, pics }); this.draw(); if (!this.busy) return this.go(m);
    // 일하는 중이면 끼워 넣고, 안 되면 다음 차례로 미룬다
    m.mid = true; const ok = this.live && !this.halt && await this.ask('steer', { text, images: pics.map(strip) }).catch(() => false); if (!ok) { m.mid = false; if (this.busy) { m.wait = true; this.queue.push(m); } else this.go(m); } this.draw();
  }
  async open() {
    const { app, who } = this, c = this.cfg, sig = J(c); if (this.live && this.sig === sig) return; if (!await this.refresh()) throw Object.assign(new Error(c.mode === 'api' ? 'API 키가 없습니다.' : this.link?.cli?.found ? `${who === 'claude' ? 'Claude Code' : 'Codex'}에 로그인되어 있지 않습니다.` : `${who === 'claude' ? 'Claude Code' : 'Codex'}가 설치되어 있지 않습니다.`), { code: 'login' });
    const L = this.items.slice(0, -1), i = L.findLastIndex(x => x.kind === 'ai'), cut = '연결이 바뀌어 새 대화로 이어집니다. 위의 내용은 AI에게 전달되지 않습니다.';
    if (i >= 0 && !L.slice(i).some(x => x.text === cut || x.code === 'gone')) this.items.splice(this.items.length - 1, 0, { key: 'i' + ++seq, kind: 'info', text: cut });
    await this.ask('start', { ...c, system: manual(NAME[who]), tools: TOOLS }); this.live = true; this.sig = sig; this.seen = this.last = null; void app;
  }
  async compose(m, turn) {
    const { app, who } = this, d = turn.doc, see = app.prefs.ai.see !== false, L = [], images = m.pics.map(strip), other = who === 'claude' ? 'gpt' : 'claude';
    if (!d) L.push(app.docs.length ? '사용자는 처음 화면에 있습니다. 어느 문서를 고칠지 고르지 않았습니다.' : '열린 문서가 없습니다.');
    else {
      L.push(describe(app, d, who, { since: this.last?.doc === d ? this.last.entry : null })); if (app.docs.length > 1) L.push(`열려 있는 다른 문서 ${app.docs.length - 1}개는 이번 일의 대상이 아닙니다.`);
      if (!see) L.push('사용자가 그림을 보내지 않도록 해 두었습니다. 글로 된 정보만 쓰세요.'); else if (this.seen?.doc === d && this.seen.layers === d.state.layers) L.push('문서 그림은 네가 마지막으로 본 것과 같아 다시 보내지 않았습니다.');
      else { const s = await shoot(app, d, { who }); images.push(s.image); L.push(`함께 보낸 ${images.length > 1 ? `그림 ${images.length}장 가운데 마지막이 문서입니다. 앞의 것은 사용자가 채팅에 붙인 그림입니다.` : '그림이 문서입니다.'} ${s.text}`); }
      this.saw(d, see);
    }
    if (app.prefs.ai.ask) L.push('편집은 사용자가 허락해야 실행됩니다. 이어지는 명령은 edit 한 번에 묶으세요.'); if (app.aiBusy[other]) L.push(`${NAME[other]}도 지금 같은 문서를 고치고 있습니다. 서로 만든 레이어를 건드리지 마세요.`);
    return { text: `${m.text || '(그림만 보냄)'}\n\n<app_state>\n${L.join('\n')}\n</app_state>`, images };
  }
  saw(doc, pic = true) { this.last = { doc, entry: doc.history[doc.hi] }; if (pic) this.seen = { doc, layers: doc.state.layers }; }

  async go(m) {
    const { app, who } = this; this.busy = true; this.halt = null; this.step = 0; m.wait = false; for (const u of this.turns) u.shut = true; const turn = this.turn = new Turn(app, who); this.turns.push(turn); if (this.turns.length > KEEP) this.turns.shift().trails = [];
    app.aiBusy[who] = true; app.emit('ai'); this.hint = '연결하는 중'; this.draw(); let r;
    try { await this.open(); this.hint = '생각하는 중'; this.draw(); const msg = await this.compose(m, turn); r = this.halt ? { stop: 'stopped' } : await this.ask('turn', msg); } catch (e) { if (!/[가-힣]/.test(e.message)) console.error(e); r = { error: { message: e.message, code: e.code } }; }
    this.end(r || {}, turn, m);
  }
  end(r, turn, m) {
    const { app, who } = this, e = r.error; turn.gather(); turn.done = true; this.busy = false; this.hint = ''; this.thought = ''; app.aiBusy[who] = false; app.view.cursor(who, null);
    for (const c of this.calls.values()) c.ac.abort(); this.calls.clear(); for (const x of this.items) if (x.kind === 'ai' && x.turn === turn) for (const p of x.parts) if (['run', 'wait', 'ask'].includes(p.state)) p.state = 'stop';
    if (turn.screened) { app.hand.rest(); this.ask('release').catch(() => {}); }
    if (this.halt) this.item('info', { text: this.halt }); else if (e) { if (e.code === 'gone') this.live = false; this.item('err', { text: e.message + (e.code === 'gone' ? ' 다음 말부터 새 대화로 시작합니다.' : ''), code: e.code, again: ['net', 'busy', 'limit', 'gone', 'login', 'billing', 'model', undefined].includes(e.code) ? m : null }); if (['login', 'install'].includes(e.code)) this.link = null; }
    else if (r.stop === 'rounds') this.item('info', { text: '도구를 많이 써서 잠시 멈췄습니다. 이어서 하려면 "계속"이라고 보내세요.' }); else if (r.stop === 'cut') this.item('info', { text: '답이 길어서 중간에 잘렸습니다.' }); else if (r.stop === 'closed') this.live = false;
    const quiet = this.halt || e; this.halt = null; app.emit('ai'); this.draw(); app.emit('aidone', who); const next = this.queue.shift(); if (next) { if (quiet && !this.app.ready) return; this.go(next); }
  }
  stop(why) { if (!this.busy || this.halt) return; this.halt = typeof why === 'string' ? why : '멈췄습니다.'; for (const c of this.calls.values()) c.ac.abort(); this.hint = '멈추는 중'; this.draw(); this.ask('stop').catch(() => {}); }
  /** 새 대화 */
  async reset() { this.queue = []; if (this.busy) this.stop('새 대화를 시작했습니다.'); this.live = false; this.items = []; this.turns = []; this.use = { in: 0, out: 0, usd: 0, n: 0, blind: false }; this.seen = this.last = null; this.model = ''; this.draw(); await this.ask('reset').catch(() => {}); }
  /** 오류 뒤에 같은 말을 다시 보낸다 */
  again(x) { const i = this.items.indexOf(x), m = x.again; if (!m || this.busy) return; if (i >= 0) this.items.splice(i, 1); const j = this.items.indexOf(m); if (j >= 0 && this.items.slice(j + 1).every(y => y.kind !== 'ai')) { this.items.splice(j, 1); this.items.push(m); } else { this.items.push({ ...m, key: 'i' + ++seq }); } this.go(this.items.at(-1)); }

  /* ---------- 본체에서 온 소식 ---------- */
  on(ev) {
    switch (ev.type) {
      case 'model': this.model = ev.name; break;
      case 'block': this.split = true; if (ev.kind === 'tool') this.hint = '도구를 준비하는 중'; else if (ev.kind === 'think') this.thought = ''; break;
      case 'text': case 'note': this.hint = ''; if (ev.text) this.write(ev.type, ev.text); break;
      case 'think': this.thought = ((this.thought || '') + ev.text).slice(-400); this.hint = '생각하는 중'; break;
      case 'status': this.hint = ev.text; break;
      case 'again': for (const x of this.items) if (x.kind === 'ai' && x.turn === this.turn) x.parts = x.parts.filter(p => p.kind === 'act' || p.step !== this.step); break;
      case 'usage': this.use.in += ev.in || 0; this.use.out += ev.out || 0; this.use.n++; if (ev.usd != null) this.use.usd += ev.usd; else if (ev.usd === null) this.use.blind = true; break;
      case 'limit': this.limit = { used: ev.used, resets: ev.resets, stop: ev.stop }; break;
      case 'unsaid': { const m = this.items.findLast(x => x.kind === 'me' && x.mid); if (m) { m.mid = false; if (this.busy) { m.wait = true; this.queue.push(m); } else this.go(m); } break; }
      case 'tool': this.call(ev); return;
      case 'confirm': this.confirm(ev); return;
      case 'cancel': this.calls.get(ev.call)?.ac.abort(); break;
      case 'pointer': this.app.hand.point(ev.x, ev.y); return;
    }
    this.draw();
  }
  async call(ev) {
    const { app, who } = this, turn = this.turn || (this.turn = new Turn(app, who)), part = this.part('act', { tool: ev.name, state: 'run', note: TITLE[ev.name] || ev.name, lines: [] }), ac = new AbortController(); this.step = (this.step || 0) + 1; this.calls.set(ev.call, { ac, part }); this.hint = ''; if (this.halt) ac.abort(); this.draw();
    const r = await runTool(app, { who, turn, name: ev.name, input: ev.input, each: ev.each, signal: ac.signal, part, bump: () => this.draw(), allow: () => this.allow(part, ac.signal), saw: d => this.saw(d) }); this.calls.delete(ev.call);
    if (['run', 'wait', 'ask'].includes(part.state)) part.state = ac.signal.aborted ? 'stop' : r.error ? 'fail' : 'ok'; if (r.error && !part.lines.some(l => l.err)) part.err = r.content[0]?.text || r.steps?.find(s => s.error)?.text; if (!ac.signal.aborted) app.bridge.ai.tell(ev.call, r); if (this.busy && !this.hint) this.hint = '생각하는 중'; this.draw();
  }
  /** 물어보고 실행: 채팅의 단추를 누를 때까지 기다린다 */
  allow(part, signal) { this.app.emit('aiask', this.who); this.hint = '답을 기다리는 중'; return new Promise(ok => { const done = v => { if (!part.answer) return; part.answer = null; this.hint = ''; ok(v); this.draw(); }; part.answer = done; signal?.addEventListener('abort', () => done(false), { once: true }); if (signal?.aborted) done(false); this.draw(); }); }
  async confirm(ev) { const ac = new AbortController(), part = this.part('act', { tool: 'confirm', state: 'ask', note: '주의가 필요한 동작입니다', say: ev.text, lines: [] }); this.step++; this.calls.set(ev.call, { ac, part }); const yes = await this.allow(part, ac.signal); this.calls.delete(ev.call); part.state = yes ? 'ok' : 'no'; if (!ac.signal.aborted) this.app.bridge.ai.tell(ev.call, yes); if (this.busy && !this.hint) this.hint = '생각하는 중'; this.draw(); }
}

/** 앱에 두 대화를 붙인다 */
export function installTalks(app) {
  app.aiBusy = {}; app.talks = { claude: new Talk(app, 'claude'), gpt: new Talk(app, 'gpt') };
  app.bridge.ai?.on((who, ev) => app.talks[who]?.on(ev));
  app.on('closed', d => { for (const t of Object.values(app.talks)) { if (t.last?.doc === d) t.last = null; if (t.seen?.doc === d) t.seen = null; for (const u of t.turns) { u.trails = u.trails.filter(x => x.doc !== d); if (u.doc === d && u.done) u.doc = null; } } });
}
