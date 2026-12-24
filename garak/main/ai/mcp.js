// 앱의 도구를 Claude Code와 Codex에 빌려주는 작은 서버(MCP 규약).
// 이 컴퓨터 안(127.0.0.1)에서만 열리고, 앱이 켤 때마다 새로 만드는 비밀번호를 보내야만 답한다.

const http = require('node:http'), { randomBytes, timingSafeEqual } = require('node:crypto');

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** run(who, name, input) → { content: [{type:'text',text} | {type:'image',data,mime}], error } */
class ToolServer {
  constructor(run) { this.run = run; this.users = new Map(); this.port = 0; }
  /** AI 하나의 자리를 만든다. 어느 비밀번호로 왔는지에 따라 누가 한 일인지 구분한다 */
  async open(who, tools) {
    let u = [...this.users.values()].find(u => u.who === who); if (!u) { u = { who, key: randomBytes(32).toString('hex') }; this.users.set(u.key, u); } u.tools = tools;
    if (!this.port) await new Promise((ok, no) => { this.http = http.createServer((q, r) => this.serve(q, r).catch(e => { if (!r.headersSent) r.writeHead(500); r.end(); console.error('도구 서버', e.message); })); this.http.once('error', no); this.http.requestTimeout = 0; this.http.headersTimeout = 20000; this.http.listen(0, '127.0.0.1', () => { this.port = this.http.address().port; ok(); }); });
    return { url: `http://127.0.0.1:${this.port}/mcp`, key: u.key };
  }
  close() { this.http?.closeAllConnections?.(); this.http?.close(); this.port = 0; this.users.clear(); }

  async serve(q, r) {
    const no = (n, t) => { r.writeHead(n, { 'content-type': 'text/plain; charset=utf-8' }); r.end(t); };
    // 웹 페이지가 이 서버를 부르는 것을 막는다: 브라우저는 Origin을 붙이고, 주소를 속이면 Host가 다르다
    if (q.headers.origin || q.headers.host !== `127.0.0.1:${this.port}`) return no(403, '거절');
    const key = /^Bearer (\w+)$/.exec(q.headers.authorization || '')?.[1] || '', u = [...this.users.values()].find(u => same(key, u.key)); if (!u) return no(401, '비밀번호가 다릅니다');
    if (q.url !== '/mcp') return no(404, '없음'); if (q.method === 'DELETE') return no(200, ''); if (q.method !== 'POST') return no(405, 'POST만 받습니다');
    let n = 0; const parts = []; for await (const c of q) { n += c.length; if (n > 24e6) return no(413, '너무 큽니다'); parts.push(c); }
    let m; try { m = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { return no(400, 'JSON이 아닙니다'); }
    const gone = new AbortController(); r.on('close', () => { if (!r.writableEnded) gone.abort(); });
    const list = Array.isArray(m) ? m : [m], out = (await Promise.all(list.map(x => this.answer(u, x, gone.signal)))).filter(Boolean);
    if (!out.length) { r.writeHead(202); return r.end(); }
    r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(Array.isArray(m) ? out : out[0]));
  }
  async answer(u, m, signal) {
    if (m.id === undefined || m.id === null) return null;                  // 알림에는 답하지 않는다
    const ok = result => ({ jsonrpc: '2.0', id: m.id, result }), bad = (code, message) => ({ jsonrpc: '2.0', id: m.id, error: { code, message } });
    if (m.method === 'initialize') return ok({ protocolVersion: VERSIONS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : VERSIONS[1], capabilities: { tools: {} }, serverInfo: { name: 'garak', title: '가락', version: '1.0.0' } });
    if (m.method === 'ping') return ok({});
    if (m.method === 'tools/list') return ok({ tools: u.tools.map(t => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.schema, annotations: { title: t.title, readOnlyHint: !!t.readOnly, destructiveHint: false, openWorldHint: false } })) });
    if (m.method === 'tools/call') {
      const t = u.tools.find(t => t.name === m.params?.name); if (!t) return bad(-32602, '없는 도구입니다');
      let r; try { r = await this.run(u.who, t.name, m.params.arguments || {}, signal); } catch (e) { r = { content: [{ type: 'text', text: String(e?.message || e) }], error: true }; }
      return ok({ content: r.content.map(c => c.type === 'image' ? { type: 'image', data: c.data, mimeType: c.mime } : { type: 'text', text: c.text }), isError: !!r.error });
    }
    return bad(-32601, '모르는 요청입니다');
  }
}
module.exports = { ToolServer };
