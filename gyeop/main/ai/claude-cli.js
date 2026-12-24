// 사용자의 Claude Code로 대화한다(구독 사용). 사용자가 설치하고 로그인한 프로그램을 그대로 실행하고,
// 한 줄에 JSON 하나씩 주고받는다. 이 앱의 편집 도구는 mcp.js의 서버로 빌려준다.

const fs = require('node:fs/promises'), path = require('node:path'), { spawn } = require('node:child_process'), { randomUUID } = require('node:crypto');
const { find, spell, childEnv, quick } = require('./find.js');

class ClaudeCli {
  constructor(o) { Object.assign(this, o); this.wait = new Map(); this.pending = new Set(); this.log = ''; }

  /** billed: 요금제가 아니라 쓴 만큼 내는 계정으로 로그인했다. 요금제 이름이 없으면 어느 쪽인지 단정하지 않는다 */
  static async status(again) {
    const file = await find('claude', again); if (!file) return { found: false };
    const v = await quick(file, ['--version']), a = await quick(file, ['auth', 'status']); let j = {}; try { j = JSON.parse(a.out); } catch { /* 예전 버전은 글로 답한다 */ }
    return { found: true, file, call: spell(file), version: /[\d.]+/.exec(v.out)?.[0] || '', signedIn: j.loggedIn ?? a.ok, plan: j.subscriptionType || null, billed: /^(api_key|third_party)/.test(j.authMethod || '') };
  }

  async start() {
    const file = await find('claude'); if (!file) throw Object.assign(new Error('Claude Code가 설치되어 있지 않습니다.'), { code: 'install' });
    const dir = path.join(this.dir, 'claude'); await fs.mkdir(dir, { recursive: true });
    const con = await this.server.open('claude', this.tools), cfg = path.join(this.dir, 'claude-mcp.json'), sys = path.join(this.dir, 'claude-system.txt');
    await fs.rm(cfg, { force: true }); await fs.writeFile(cfg, JSON.stringify({ mcpServers: { gyeop: { type: 'http', url: con.url, headers: { Authorization: 'Bearer ' + con.key } } } }), { mode: 0o600 }); await fs.writeFile(sys, this.system);
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--replay-user-messages', '--no-session-persistence', '--mcp-config', cfg, '--strict-mcp-config', '--tools', '', '--allowedTools', this.tools.map(t => 'mcp__gyeop__' + t.name).join(','), '--permission-mode', 'dontAsk', '--setting-sources', '', '--disable-slash-commands', '--system-prompt-file', sys];
    if (this.model) args.push('--model', this.model); if (this.effort) args.push('--effort', this.effort);
    const p = this.p = spawn(file, args, { cwd: dir, env: await childEnv({ MCP_TOOL_TIMEOUT: '3600000', MCP_TIMEOUT: '20000', DISABLE_AUTOUPDATER: '1' }), stdio: ['pipe', 'pipe', 'pipe'] });
    p.stdin.on('error', () => {}); p.stderr.setEncoding('utf8').on('data', d => { this.log = (this.log + d).slice(-3000); });
    let buf = ''; p.stdout.setEncoding('utf8').on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) { let m; try { m = JSON.parse(l); } catch { continue; } this.on(m); } } });
    p.on('error', e => this.gone(e.message)); p.on('close', c => this.gone(c ? `Claude Code가 끝났습니다(${c}).` : 'Claude Code가 끝났습니다.'));
  }
  gone(why) { if (!this.p) return; this.p = null; const t = this.log.trim().split('\n').at(-1); this.end({ error: { message: why + (t ? ' ' + t.slice(0, 240) : ''), code: 'gone' } }); }
  write(o) { this.p?.stdin.write(JSON.stringify(o) + '\n'); }
  say({ text, images = [] }) { const uuid = randomUUID(); this.pending.add(uuid); this.write({ type: 'user', uuid, message: { role: 'user', content: [...images.map(m => ({ type: 'image', source: { type: 'base64', media_type: m.mime, data: m.data } })), { type: 'text', text }] } }); }

  async turn(m) { if (!this.p) { this.host.emit({ type: 'status', text: 'Claude Code를 켜는 중' }); await this.start(); } this.stopped = false; this.fault = null; const done = new Promise(ok => { this.done = ok; }); this.say(m); return done; }
  /** 일하는 도중에 사용자가 한 말. 다음 도구 결과 뒤에 이어 붙는다 */
  steer(m) { if (!this.done) return false; this.say(m); return true; }
  end(r) { const f = this.done; if (!f) return; this.done = null; this.pending.clear(); f(r); }

  on(m) {
    if (m.type === 'system' && m.subtype === 'init') { this.host.emit({ type: 'model', name: m.model }); const s = m.mcp_servers?.find(s => s.name === 'gyeop'); if (s && !['connected', 'pending'].includes(s.status)) this.fault = { message: '편집 도구를 Claude Code에 연결하지 못했습니다(' + s.status + ').' }; return; }
    for (const id of m.user_message_uuids || []) this.pending.delete(id); if (m.type === 'user' && m.isReplay) this.pending.delete(m.uuid);
    if (m.type === 'system' && m.subtype === 'api_retry') return this.host.emit({ type: 'status', text: '연결이 불안정해 다시 시도하는 중' });
    if (m.type === 'rate_limit_event') { const i = m.rate_limit_info || {}; if (i.status && i.status !== 'allowed') this.host.emit({ type: 'limit', used: i.utilization ?? null, resets: i.resetsAt ? i.resetsAt * 1000 : null, stop: i.status === 'rejected' }); return; }
    if (m.type === 'stream_event') { this.stream(m.event); return; }
    if (m.type === 'assistant' && m.error) { this.fault = { message: m.message?.content?.find(c => c.type === 'text')?.text || String(m.error), code: /auth|login|oauth/i.test(String(m.error)) ? 'login' : undefined }; return; }
    if (m.type === 'control_response') { this.wait.get(m.response?.request_id)?.(); return; }
    if (m.type !== 'result') return;
    const u = m.usage || {}; this.host.emit({ type: 'usage', in: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), out: u.output_tokens || 0 });
    if (this.pending.size && !this.stopped) return;                         // 뒤늦게 온 말이 남아 있어 곧 한 번 더 답한다
    const bad = m.is_error && !this.stopped, text = typeof m.result === 'string' ? m.result : '';
    this.end(this.stopped ? { stop: 'stopped' } : bad || this.fault ? { error: this.fault || { message: text || '답을 받지 못했습니다(' + m.subtype + ').', code: /log ?in|\/login|authenticat|api key/i.test(text) ? 'login' : undefined } } : { stop: 'end' });
  }
  stream(e) {
    if (e.type === 'content_block_start') { this.kind = e.content_block.type; this.host.emit({ type: 'block', kind: this.kind === 'tool_use' ? 'tool' : this.kind === 'thinking' ? 'note' : 'text' }); }
    else if (e.type === 'content_block_delta') { const d = e.delta; if (d.type === 'text_delta') this.host.emit({ type: 'text', text: d.text }); else if (d.type === 'thinking_delta' && d.thinking) this.host.emit({ type: 'note', text: d.thinking }); }
  }

  /** 멈춤. 먼저 부탁하고, 답이 없으면 신호를 보낸다 */
  async stop() {
    if (!this.done) return; this.stopped = true; const id = randomUUID(); const heard = new Promise(ok => this.wait.set(id, ok)); this.write({ type: 'control_request', request_id: id, request: { subtype: 'interrupt' } });
    const p = this.p; await Promise.race([heard, new Promise(r => setTimeout(r, 3000))]); this.wait.delete(id); setTimeout(() => { if (this.done && this.stopped && this.p === p) { p?.kill('SIGINT'); setTimeout(() => { if (this.p === p) p?.kill('SIGKILL'); }, 3000); this.end({ stop: 'stopped' }); } }, 2500);
  }
  close() { const p = this.p; this.p = null; this.end({ stop: 'closed' }); if (!p) return; p.stdin.end(); setTimeout(() => p.exitCode == null && p.kill('SIGTERM'), 1500).unref?.(); }
}
module.exports = { ClaudeCli };
