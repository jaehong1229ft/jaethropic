// 사용자의 Codex로 GPT와 대화한다(ChatGPT 요금제 사용). codex app-server와 JSON-RPC로 이야기한다.
// 규격: https://developers.openai.com/codex/app-server

const fs = require('node:fs/promises'), path = require('node:path'), { spawn } = require('node:child_process');
const { find, spell, childEnv, quick } = require('./find.js');

/** 음악 작업에 필요 없는 기능은 끈다. 특히 셸을 꺼서 컴퓨터의 다른 파일을 읽지 못하게 한다 */
const FEATURES = { shell_tool: false, unified_exec: false, view_image: false, multi_agent: false, apps: false, plugins: false, image_generation: false, goals: false, browser_use: false, computer_use: false, in_app_browser: false, hooks: false, code_mode: { direct_only_tool_namespaces: ['mcp__garak'] } };

class Codex {
  constructor(o) { Object.assign(this, o); this.calls = new Map(); this.n = 0; this.log = ''; }

  static async status(again) {
    const file = await find('codex', again); if (!file) return { found: false };
    const v = await quick(file, ['--version']), a = await quick(file, ['login', 'status']), says = a.out + a.err, signedIn = a.ok && !/not logged in/i.test(says), chat = /chatgpt/i.test(says);
    return { found: true, file, call: spell(file), version: /[\d.]+/.exec(v.out)?.[0] || '', signedIn, plan: signedIn && chat ? 'ChatGPT' : null, billed: signedIn && !chat && /api key/i.test(says) };
  }

  /** 이 요금제에서 쓸 수 있는 모델 목록 */
  static async models(dir) {
    const c = new Codex({ dir, host: { emit() {} } }); try { await c.launch({}); const r = await c.call('model/list', {}); return (r.data || r.models || []).filter(m => !m.hidden).map(m => [m.id || m.model, m.displayName || m.id]); } finally { c.close(); }
  }
  /** 프로그램을 켜고 인사까지 나눈다 */
  async launch(env) {
    const file = await find('codex'); if (!file) throw Object.assign(new Error('Codex가 설치되어 있지 않습니다.'), { code: 'install' });
    const cwd = this.cwd = path.join(this.dir, 'gpt'); await fs.mkdir(cwd, { recursive: true });
    const p = this.p = spawn(file, ['app-server'], { cwd, env: await childEnv(env), stdio: ['pipe', 'pipe', 'pipe'] });
    p.stdin.on('error', () => {}); p.stderr.setEncoding('utf8').on('data', d => { this.log = (this.log + d).slice(-3000); });
    let buf = ''; p.stdout.setEncoding('utf8').on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) { let m; try { m = JSON.parse(l); } catch { continue; } this.on(m); } } });
    p.on('error', e => this.gone(e.message)); p.on('close', c => this.gone(`Codex가 끝났습니다(${c}).`));
    await this.call('initialize', { clientInfo: { name: 'garak', title: '가락', version: '1.0.0' }, capabilities: { experimentalApi: true, requestAttestation: false } }); this.tell('initialized');
  }
  async start() {
    const con = await this.server.open('gpt', this.tools); await this.launch({ GARAK_KEY: con.key });
    const a = await this.call('account/read', { refreshToken: false }); if (!a.account && a.requiresOpenaiAuth !== false) throw Object.assign(new Error('Codex에 로그인되어 있지 않습니다.'), { code: 'login' });
    const mcp = { garak: { url: con.url, bearer_token_env_var: 'GARAK_KEY', tool_timeout_sec: 3600, startup_timeout_sec: 20, required: true, default_tools_approval_mode: 'approve' } };
    const open = config => this.call('thread/start', { cwd: this.cwd, approvalPolicy: 'never', sandbox: 'read-only', ephemeral: true, baseInstructions: this.system, config, ...(this.model ? { model: this.model } : {}) });
    // 설정 이름은 버전마다 바뀔 수 있다. 거절당하면 꼭 필요한 것만으로 다시 연다
    let t; try { t = await open({ web_search: 'disabled', features: FEATURES, mcp_servers: mcp }); } catch (e) { if (!/config|feature|unknown|invalid|field/i.test(e.message)) throw e; t = await open({ features: { shell_tool: false, unified_exec: false }, mcp_servers: mcp }); }
    this.thread = t.thread?.id || t.threadId; this.host.emit({ type: 'model', name: t.model });
  }
  gone(why) { if (!this.p) return; this.p = null; this.thread = null; for (const c of this.calls.values()) c.no(new Error(why)); this.calls.clear(); const t = this.log.trim().split('\n').at(-1); this.end({ error: { message: why + (t ? ' ' + t.slice(0, 240) : ''), code: 'gone' } }); }
  write(o) { this.p?.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n'); }
  tell(method, params) { this.write({ method, params }); }
  call(method, params) { const id = ++this.n; return new Promise((ok, no) => { if (!this.p) return no(new Error('Codex가 꺼져 있습니다.')); this.calls.set(id, { ok, no }); this.write({ id, method, params }); }); }
  input({ text, images = [] }) { return [...images.map(m => ({ type: 'image', url: `data:${m.mime};base64,${m.data}` })), { type: 'text', text, text_elements: [] }]; }

  async turn(m) {
    if (!this.p) { this.host.emit({ type: 'status', text: 'Codex를 켜는 중' }); try { await this.start(); } catch (e) { this.close(); throw e; } }
    this.stopped = false; this.fault = null; this.items = new Set(); const done = new Promise(ok => { this.done = ok; });
    try { const r = await this.call('turn/start', { threadId: this.thread, input: this.input(m), ...(this.effort ? { effort: this.effort } : {}), summary: 'auto' }); this.id = r.turn?.id; if (this.stopped) this.stop(); } catch (e) { this.done = null; throw e; }
    return done;
  }
  steer(m) { if (!this.done || !this.id) return false; this.call('turn/steer', { threadId: this.thread, expectedTurnId: this.id, input: this.input(m) }).catch(() => this.host.emit({ type: 'unsaid', text: m.text })); return true; }
  end(r) { const f = this.done; if (!f) return; this.done = null; this.id = null; f(r); }

  on(m) {
    if (m.id != null && !m.method) { const c = this.calls.get(m.id); this.calls.delete(m.id); if (c) m.error ? c.no(new Error(m.error.message || 'Codex 오류')) : c.ok(m.result || {}); return; }
    if (m.id != null) return this.asked(m);
    const p = m.params || {}, h = this.host; if (p.threadId && this.thread && p.threadId !== this.thread) return;
    switch (m.method) {
      case 'item/started': if (p.item?.type === 'agentMessage') h.emit({ type: 'block', kind: p.item.phase === 'commentary' ? 'note' : 'text' }); else if (p.item?.type === 'mcpToolCall') h.emit({ type: 'block', kind: 'tool' }); this.note = p.item?.type === 'agentMessage' && p.item.phase === 'commentary'; return;
      case 'item/agentMessage/delta': return h.emit({ type: this.note ? 'note' : 'text', text: p.delta });
      case 'item/reasoning/summaryPartAdded': return h.emit({ type: 'block', kind: 'think' });
      case 'item/reasoning/summaryTextDelta': return h.emit({ type: 'think', text: p.delta });
      case 'thread/tokenUsage/updated': { const u = p.tokenUsage?.last; if (u) h.emit({ type: 'usage', in: u.inputTokens || 0, out: u.outputTokens || 0 }); return; }
      case 'account/rateLimits/updated': { const r = p.rateLimits?.primary; if (r?.usedPercent >= 80) h.emit({ type: 'limit', used: r.usedPercent / 100, resets: r.resetsAt ? r.resetsAt * 1000 : null, stop: r.usedPercent >= 100 }); return; }
      case 'error': { const e = p.error || {}; if (p.willRetry) h.emit({ type: 'status', text: '연결이 불안정해 다시 시도하는 중' }); else this.fault = { message: e.message || 'Codex 오류', code: /unauthorized|401|log ?in/i.test(JSON.stringify(e)) ? 'login' : undefined }; return; }
      case 'turn/completed': { const t = p.turn || {}; if (this.id && t.id && t.id !== this.id) return; const e = t.error; return this.end(t.status === 'interrupted' || this.stopped ? { stop: 'stopped' } : t.status === 'failed' || this.fault ? { error: this.fault || { message: e?.message || '답을 받지 못했습니다.' } } : { stop: 'end' }); }
    }
  }
  /** Codex가 허락을 구하는 요청: 명령 실행이나 파일 고치기는 모두 거절한다 */
  asked(m) {
    const no = { 'item/commandExecution/requestApproval': { decision: 'decline' }, 'item/fileChange/requestApproval': { decision: 'decline' }, execCommandApproval: { decision: 'denied' }, applyPatchApproval: { decision: 'denied' }, 'mcpServer/elicitation/request': { action: 'decline', content: null, _meta: null }, 'item/permissions/requestApproval': { permissions: {}, scope: 'turn' }, 'item/tool/requestUserInput': { answers: {} } }[m.method];
    this.write(no ? { id: m.id, result: no } : { id: m.id, error: { code: -32601, message: '이 앱에서는 쓰지 않습니다' } });
  }
  async stop() { if (!this.done) return; this.stopped = true; if (this.id) this.call('turn/interrupt', { threadId: this.thread, turnId: this.id }).catch(() => {}); const f = this.done; setTimeout(() => { if (this.done === f) { this.end({ stop: 'stopped' }); this.close(); } }, 4000); }
  close() { const p = this.p; this.p = null; this.thread = null; for (const c of this.calls.values()) c.no(new Error('닫힘')); this.calls.clear(); this.end({ stop: 'closed' }); if (!p) return; p.stdin.end(); setTimeout(() => p.exitCode == null && p.kill('SIGTERM'), 1500).unref?.(); }
}
module.exports = { Codex };
