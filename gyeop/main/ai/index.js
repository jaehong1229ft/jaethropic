// AI 연결의 본부. 화면(app/ai)이 부탁한 일을 알맞은 연결에 넘기고, AI가 부른 도구를 화면에 전한다.
//
//   화면(채팅, 편집 명령) ──ask──▶ 여기 ──▶ Claude Code / Codex / Claude API / OpenAI API
//   화면 ◀─event(글자, 도구 호출)── 여기 ◀── 답
//
// 도구를 실제로 실행하는 곳은 화면이다. 여기서는 연결, 키, 창 그림만 맡는다.

const { app, ipcMain } = require('electron'), fs = require('node:fs/promises'), path = require('node:path'), { execFile } = require('node:child_process'), { createHash } = require('node:crypto');
const { Keys } = require('./keys.js'), { Screen } = require('./screen.js'), { ToolServer } = require('./mcp.js'), { ClaudeCli } = require('./claude-cli.js'), { Codex } = require('./codex.js'), { ClaudeApi, MODELS: CLAUDE } = require('./claude-api.js'), { OpenAiApi, MODELS: GPT } = require('./openai-api.js'), { check } = require('./common.js');

const WHO = ['claude', 'gpt'], BACK = { claude: { cli: ClaudeCli, api: ClaudeApi }, gpt: { cli: Codex, api: OpenAiApi } };
const GRAY = { mime: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' };

function install({ getWin, DATA, MAC, TEST }) {
  const dir = path.join(DATA, 'ai'), keys = new Keys(dir), screen = new Screen(getWin), live = {}, calls = new Map(); let n = 0;
  const send = (who, ev) => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send('ai-event', who, ev); };

  /** 화면에 일을 맡기고 답을 기다린다. 취소하면 화면에도 알린다 */
  const ask = (who, ev, signal) => new Promise((ok, no) => {
    if (signal?.aborted) return no(new Error('사용자가 멈췄습니다')); const id = ++n; calls.set(id, { who, ok, no });
    signal?.addEventListener('abort', () => { if (calls.delete(id)) { send(who, { type: 'cancel', call: id }); no(new Error('사용자가 멈췄습니다')); } }, { once: true }); send(who, { ...ev, call: id });
  });
  const fail = text => ({ content: [{ type: 'text', text }], error: true });
  async function tool(who, name, input, signal, id, each) {
    const t = live[who]?.tools.find(t => t.name === name); if (!t) return fail(`없는 도구입니다: ${name}`);
    const bad = !each && check(t.schema, input); if (bad) return fail(JSON.stringify({ INVALID_INPUT: bad }));
    try { return await ask(who, { type: 'tool', name, input, each: !!each }, signal); } catch (e) { return fail(e.message); }
  }
  const server = new ToolServer((who, name, input, signal) => tool(who, name, input, signal));

  /** 이 AI가 화면에 맡긴 일을 모두 거둔다. 멈춤을 누르면 연결이 알아채기 전에 여기서 먼저 멈춘다 */
  const drop = who => { for (const [id, c] of [...calls]) if (c.who === who) { calls.delete(id); send(who, { type: 'cancel', call: id }); c.no(new Error('사용자가 멈췄습니다')); } };
  const close = who => { drop(who); const b = live[who]; delete live[who]; b?.back.close(); };
  async function open(who, cfg) {
    close(who); await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const { mode, model, effort, system, tools } = cfg, key = mode === 'api' ? await keys.get(who) : null; if (mode === 'api' && !key) throw Object.assign(new Error(await keys.hint(who) ? "저장해 둔 키를 열지 못했습니다. 다시 보내서 맥이 암호를 물으면 맥 로그인 암호를 넣고 '항상 허용'을 누르세요. 그래도 안 되면 AI 연결 설정에서 키를 지우고 다시 넣으세요." : 'API 키가 없습니다.'), { code: 'login' });
    const host = { emit: ev => live[who]?.back === back && send(who, ev), tool: (name, input, signal, id, each) => tool(who, name, input, signal, id, each), confirm: (text, signal) => ask(who, { type: 'confirm', text }, signal).catch(() => false), look: async () => (await tool(who, 'use_screen', { actions: [{ type: 'screenshot' }] }, null, null, true)).steps?.[0]?.image || GRAY };
    const back = new BACK[who][mode]({ host, dir, server, key, model: model || undefined, effort: effort || undefined, system: String(system), tools, base: TEST ? process.env[who === 'claude' ? 'GYEOP_CLAUDE_URL' : 'GYEOP_OPENAI_URL'] : undefined });
    live[who] = { back, tools, sig: createHash('sha1').update(JSON.stringify([mode, model, effort])).digest('hex') };
  }

  const OPS = {
    async status(who, again) { const cli = await BACK[who].cli.status(again), hint = await keys.hint(who); return { cli, key: hint }; },
    setKey: (who, key) => { if (live[who]) close(who); return keys.set(who, key); }, dropKey: (who) => { close(who); return keys.drop(who); },
    start: open,
    async turn(who, m) { const b = live[who]?.back; if (!b) throw new Error('대화가 시작되지 않았습니다.'); try { return await b.turn(m); } catch (e) { return { error: { message: e.message, code: e.code } }; } },
    steer: (who, m) => live[who]?.back.steer(m) ?? false, stop: who => { drop(who); screen.cancel(who); return live[who]?.back.stop(); }, reset: close,
    /** 이 앱의 창에서만: 동작을 차례로 하고 마지막에 창 그림을 찍는다 */
    async screen(who, { actions = [], guard = [], hide = [], shot = true }) {
      const steps = []; const moved = (x, y) => send(who, { type: 'pointer', x, y }); screen.who = who; screen.cut = false;
      for (const a of actions.slice(0, 40)) {
        try { screen.live(); if (a.type === 'screenshot') steps.push({ image: await screen.shot({ hide }) }); else if (a.type === 'zoom') steps.push({ image: await screen.shot({ hide, region: a.region }) }); else if (a.type === 'where') steps.push({ text: `X=${Math.round(screen.at.x * screen.scale)},Y=${Math.round(screen.at.y * screen.scale)}` }); else { await screen.act(a, { guard, moved }); steps.push({ text: 'OK' }); } }
        catch (e) { steps.push({ error: true, text: e.message }); break; }
      }
      const seen = steps.at(-1)?.image; return { steps, image: seen || (shot ? await new Promise(r => setTimeout(r, 220)).then(() => screen.shot({ hide })).catch(() => null) : null) };
    },
    release: () => screen.release(),
    async models(who, mode) {
      if (mode === 'cli') return who === 'claude' ? [['', 'Claude Code 기본값'], ['fable', 'Fable'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']] : [['', '요금제 기본값'], ...await Codex.models(dir).catch(() => [])];
      const known = who === 'claude' ? CLAUDE : GPT, base = Object.entries(known).map(([id, m]) => [id, m.name, m.price || null]), key = await keys.get(who); if (!key) return base;
      try { const c = new BACK[who].api({ key, host: {}, tools: [], system: '', base: TEST ? process.env[who === 'claude' ? 'GYEOP_CLAUDE_URL' : 'GYEOP_OPENAI_URL'] : undefined }).client, have = new Set(); let k = 0; for await (const m of c.models.list()) { have.add(m.id); if (++k > 400) break; } const mine = base.filter(b => have.has(b[0])); return mine.length ? mine : base; } catch { return base; }
    },
    terminal: () => MAC && execFile('/usr/bin/open', ['-a', 'Terminal']),
    openApp: name => new Promise(ok => { const a = { claude: 'Claude', gpt: 'ChatGPT' }[name]; if (!MAC || !a) return ok(false); execFile('/usr/bin/open', ['-a', a], e => ok(!e)); }),
  };
  const mine = e => { const w = getWin(); return w && e.sender === w.webContents && e.senderFrame === w.webContents.mainFrame; };
  ipcMain.handle('ai', (e, op, who, ...a) => { if (!mine(e) || !Object.hasOwn(OPS, op)) throw new Error('할 수 없는 일입니다'); if (!['release', 'terminal', 'openApp'].includes(op) && !WHO.includes(who)) throw new Error('모르는 AI입니다'); return OPS[op](who, ...a); });
  ipcMain.on('ai-tell', (e, id, r) => { if (!mine(e)) return; const c = calls.get(id); calls.delete(id); c?.ok(r); });
  // 앱의 화면이 새로 열리면 하던 대화를 이어 줄 곳이 없으므로 정리한다. 입력기를 새로 시작시키는 빈 화면(main.js의 ime-renew)은 창의 화면이 아니므로 세지 않는다
  const wipe = () => { for (const c of calls.values()) c.no(new Error('화면이 다시 열렸습니다')); calls.clear(); WHO.forEach(close); screen.release(); };
  app.on('web-contents-created', (_, wc) => wc.on('did-start-navigation', d => { if (wc === getWin()?.webContents && d.isMainFrame && !d.isSameDocument && Object.keys(live).length) wipe(); }));
  app.on('will-quit', () => { wipe(); server.close(); });
}
module.exports = { install };
