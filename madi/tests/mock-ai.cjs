// 시험용 가짜 AI 서버. 진짜 서버와 같은 모양으로 답하고, 요청이 규칙을 지키는지 까다롭게 본다.
// 사용자의 말에 든 낱말로 무엇을 할지 정한다: "밝게"면 편집 도구, "화면"이면 컴퓨터 도구, "오래"면 천천히…

const http = require('node:http');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const rest = ms => new Promise(r => setTimeout(r, ms));
const serve = fn => new Promise(ok => { const s = http.createServer(async (q, r) => { const c = []; for await (const x of q) c.push(x); let b = null; try { b = c.length ? JSON.parse(Buffer.concat(c)) : null; } catch { /* 빈 요청 */ } try { await fn(q, r, b); } catch (e) { if (!r.headersSent) r.writeHead(500, { 'content-type': 'application/json' }); r.end(JSON.stringify({ error: { message: 'mock: ' + e.stack } })); } }); s.listen(0, '127.0.0.1', () => ok({ url: 'http://127.0.0.1:' + s.address().port, close: () => { s.closeAllConnections(); s.close(); } })); });
const json = (r, n, o, h) => { r.writeHead(n, { 'content-type': 'application/json', ...h }); r.end(JSON.stringify(o)); };
/** 앱이 붙여 준 타임라인 글에서 첫 클립의 번호를 찾아 노출을 올린다. 번호가 없으면(본체만 시험할 때) 아무 번호나 쓴다 */
const bright = b => ({ commands: [{ id: 'color.adjust', params: { items: [/\bc[a-z0-9]{6}\b/.exec(JSON.stringify(b.messages || b.input).split('<app_state>').at(-1))?.[0] || 'c000000'], exp: 20 } }], note: '노출 올리기' });
const words = t => t.split('<app_state>')[0];                              // 앱이 붙인 문서 상태는 빼고 사용자의 말만 본다

/** Claude: POST /v1/messages */
async function anthropic({ onRequest = () => {} } = {}) {
  let prev = null, no = 0, tries = {}; const bad = [];
  const need = (ok, why) => { if (!ok) bad.push(why); return ok; };
  const s = await serve(async (q, r, b) => {
    if ((q.headers['x-api-key'] || (q.headers.authorization || '').replace('Bearer ', '')) !== 'sk-ant-test-0123456789') return json(r, 401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
    if (q.url.startsWith('/v1/models')) return json(r, 200, { data: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'].map(id => ({ id, type: 'model', display_name: id })), has_more: false });
    if (q.url.includes('count_tokens')) return json(r, 200, { input_tokens: 10 });
    onRequest(b, q); const M = b.messages, last = M.at(-1);
    // 진짜 서버가 400으로 거절하는 것들
    need(b.max_tokens >= 1000 && b.stream, 'stream과 max_tokens'); for (const k of ['temperature', 'top_p', 'top_k', 'tool_choice']) need(b[k] === undefined, k + '은 보내면 안 된다'); need(b.thinking?.type === 'adaptive', 'thinking은 adaptive');
    M.forEach((m, i) => { const calls = m.role === 'assistant' ? m.content.filter(c => c.type === 'tool_use') : [], next = M[i + 1]; if (calls.length) for (const c of calls) { const t = next?.content.find?.(x => x.type === 'tool_result' && x.tool_use_id === c.id); need(t, `도구 결과가 없다: ${c.name}`); need(!t || (t.toolset_name || null) === (c.toolset_name || null), 'toolset_name이 빠졌다'); } });
    if (Array.isArray(last.content)) { const i = last.content.findIndex(c => c.type !== 'tool_result'), j = last.content.findLastIndex(c => c.type === 'tool_result'); need(i < 0 || j < i, '도구 결과가 글보다 뒤에 있다'); }
    const head = JSON.stringify([b.system, b.tools]); if (M.length === 1) prev = null; if (prev) { need(prev.head === head, 'system이나 tools가 바뀌었다'); const keep = prev.M.slice(0, prev.M.findLastIndex(m => m.role === 'assistant') + 1); need(JSON.stringify(M.slice(0, keep.length)) === JSON.stringify(keep), '앞의 대화를 고쳤다'); } prev = { head, M: structuredClone(M) };
    const said = M.filter(m => m.role === 'user').flatMap(m => typeof m.content === 'string' ? [m.content] : m.content.filter(c => c.type === 'text').map(c => c.text)), text = words(said.findLast(t => t.trim() && !t.startsWith('<system-reminder>')) || ''), after = Array.isArray(last.content) && last.content.some(c => c.type === 'tool_result'), rounds = M.slice(M.findLastIndex(m => m.role === 'user' && m.content.some?.(c => c.type === 'text' && c.text.includes(text.slice(0, 20))))).filter(m => m.role === 'assistant').length;
    if (/한도/.test(text)) return json(r, 429, { type: 'error', error: { type: 'rate_limit_error', message: 'rate limited' } }, { 'x-should-retry': 'false' });
    r.writeHead(200, { 'content-type': 'text/event-stream', 'request-id': 'req_' + ++no }); const ev = (type, o) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`); let gone = false; r.on('close', () => { gone = true; });
    ev('message_start', { message: { id: 'msg_' + no, type: 'message', role: 'assistant', model: b.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1200, cache_creation_input_tokens: 300, cache_read_input_tokens: 9000, output_tokens: 1 } } });
    let i = 0; const block = async (start, deltas, ms = 4) => { ev('content_block_start', { index: i, content_block: start }); for (const d of deltas) { if (gone) return; ev('content_block_delta', { index: i, delta: d }); await rest(ms); } ev('content_block_stop', { index: i++ }); };
    const say = (t, ms) => block({ type: 'text', text: '' }, t.match(/.{1,6}/gsu).map(x => ({ type: 'text_delta', text: x })), ms), think = t => block({ type: 'thinking', thinking: '', signature: '' }, [...(t ? [{ type: 'thinking_delta', thinking: t }] : []), { type: 'signature_delta', signature: 'sig' + no }]), use = (name, input, set) => block({ type: 'tool_use', id: `toolu_${no}_${i}`, name: b.tools?.some(t => t.name === 'mcp__madi__' + name) ? 'mcp__madi__' + name : name, input: {}, ...(set ? { toolset_name: set } : {}) }, JSON.stringify(input).match(/.{1,30}/gsu).map(x => ({ type: 'input_json_delta', partial_json: x })));
    const end = (why, o = {}) => { ev('message_delta', { delta: { stop_reason: why, stop_sequence: null, ...o }, usage: { output_tokens: 80 } }); ev('message_stop', {}); r.end(); };
    if (/끊김/.test(text) && !(tries.cut >= 1)) { tries.cut = 1; await say('이 글은 중간에 끊'); return r.destroy(); }
    if (/거절/.test(text)) return end('refusal', { stop_details: { type: 'refusal', category: 'cyber' } });
    if (/오래/.test(text)) { await say('천천히 쓰는 긴 답입니다. '.repeat(40), 25); return end('end_turn'); }
    const step = /\{\{(.*)\}\}/s.exec(text);                                // 시험이 직접 정한 도구 호출: {{[["edit",{…}],…]}}
    if (step) { const list = JSON.parse(step[1]); if (rounds < list.length) { await think('요청을 확인했습니다.'); for (const [n, a, set] of [].concat(list[rounds][0] instanceof Array ? list[rounds] : [list[rounds]])) await use(n, a, set); return end('tool_use'); } await say('시킨 일을 마쳤습니다.'); return end('end_turn'); }
    if (/밝게/.test(text) && !after) { await think('첫 클립을 먼저 밝게 하겠습니다.'); await use('edit', bright(b)); return end('tool_use'); }
    if (/화면/.test(text) && rounds === 0) { await think(''); await use('screenshot', {}, 'computer'); return end('tool_use'); }
    if (/화면/.test(text) && rounds === 1) { await use('left_click', { coordinate: [300, 200] }, 'computer'); await use('type', { text: '가' }, 'computer'); await use('screenshot', {}, 'computer'); return end('tool_use'); }
    if (/잘림/.test(text) && rounds === 0) { await use('edit', { commands: [] }); return end('max_tokens'); }
    await think(''); await say(after ? '마쳤습니다. 노출을 조금 올렸습니다.' : text.includes('여러 줄') ? '**굵게** 하고 `코드`도 씁니다.\n\n- 하나\n- 둘\n\n1. 첫째\n2. 둘째' : '안녕하세요. 무엇을 고칠까요?'); end('end_turn');
  });
  return { ...s, bad, get count() { return no; }, get last() { return prev; }, fresh() { prev = null; tries = {}; } };
}

/** OpenAI: POST /v1/responses. codex가 쓰는 모양도 같다 */
async function openai({ onRequest = () => {}, key = 'sk-test-0123456789abcdef' } = {}) {
  let no = 0, prev = null, tries = {}; const bad = [], need = (ok, why) => { if (!ok) bad.push(why); };
  const s = await serve(async (q, r, b) => {
    if (key && q.headers.authorization !== 'Bearer ' + key) return json(r, 401, { error: { message: 'Incorrect API key provided', type: 'invalid_request_error', code: 'invalid_api_key' } });
    if (q.url.includes('/models')) return json(r, 200, { object: 'list', data: ['gpt-6.2-sol', 'gpt-6.3-astra', 'whisper-1'].map(id => ({ id, object: 'model' })) });
    onRequest(b, q); const I = b.input; need(b.stream, 'stream'); if (key) need(b.store === false, 'store는 꺼야 한다');
    for (const c of I.filter(x => x.type === 'function_call' || x.type === 'computer_call')) { const t = I.find(x => x.type === c.type + '_output' && x.call_id === c.call_id); need(t, `도구 결과가 없다: ${c.name || c.type}`); if (c.pending_safety_checks?.length) need(t?.acknowledged_safety_checks?.length, '안전 확인이 빠졌다'); }
    for (const t of I.filter(x => x.type === 'computer_call_output')) need(/^data:image\//.test(t.output?.image_url || ''), '화면 그림이 없다');
    const txt = m => typeof m.content === 'string' ? m.content : (m.content || []).filter(c => c.type === 'input_text').map(c => c.text).join('\n'), k = I.findLastIndex(m => m.type === 'message' && m.role === 'user' || !m.type && m.role === 'user'), text = words(txt(I[k] || {})), rounds = I.slice(k).filter(x => x.type === 'function_call' || x.type === 'computer_call').length;
    if (/한도/.test(text)) return json(r, 429, { error: { message: 'You exceeded your current quota', type: 'insufficient_quota', code: 'insufficient_quota' } }, { 'x-should-retry': 'false' });
    if (/옛모델/.test(text) && b.tools.some(t => t.type === 'computer')) return json(r, 400, { error: { message: "Tool 'computer' is not supported with this model", type: 'invalid_request_error' } });
    r.writeHead(200, { 'content-type': 'text/event-stream' }); let seq = 0; const id = 'resp_' + ++no, ev = (type, o) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, sequence_number: seq++, ...o })}\n\n`), out = []; let gone = false; r.on('close', () => { gone = true; });
    const res = (status, x = {}) => ({ id, object: 'response', created_at: 1, model: b.model, status, output: out, error: null, incomplete_details: null, usage: { input_tokens: 9000, input_tokens_details: { cached_tokens: 7000, cache_write_tokens: 500 }, output_tokens: 90, output_tokens_details: { reasoning_tokens: 10 }, total_tokens: 9090 }, ...x }); ev('response.created', { response: res('in_progress', { usage: null }) });
    const item = async (x, mid) => { const n = out.length; ev('response.output_item.added', { output_index: n, item: { ...x, status: 'in_progress', ...(x.type === 'message' ? { content: [] } : {}) } }); await mid?.(n); out.push(x); ev('response.output_item.done', { output_index: n, item: x }); };
    const say = async (t, ms = 4, phase) => { const mid = `msg_${no}_${out.length}`; await item({ id: mid, type: 'message', role: 'assistant', status: 'completed', ...(phase ? { phase } : {}), content: [{ type: 'output_text', text: t, annotations: [] }] }, async n => { ev('response.content_part.added', { item_id: mid, output_index: n, content_index: 0, part: { type: 'output_text', text: '', annotations: [] } }); for (const d of t.match(/.{1,6}/gsu)) { if (gone) return; ev('response.output_text.delta', { item_id: mid, output_index: n, content_index: 0, delta: d }); await rest(ms); } ev('response.output_text.done', { item_id: mid, output_index: n, content_index: 0, text: t }); }); };
    const call = (name, a, ns) => item({ id: `fc_${no}_${out.length}`, type: 'function_call', call_id: `call_${no}_${out.length}`, name, ...(ns ? { namespace: ns } : {}), arguments: JSON.stringify(a), status: 'completed' }), look = (actions, checks = []) => item({ id: `cc_${no}`, type: 'computer_call', call_id: `call_c${no}`, status: 'completed', actions, pending_safety_checks: checks });
    const reason = t => item({ id: 'rs_' + no, type: 'reasoning', summary: t ? [{ type: 'summary_text', text: t }] : [], encrypted_content: 'ENC' + no }, async n => { if (t) { ev('response.reasoning_summary_part.added', { item_id: 'rs_' + no, output_index: n, summary_index: 0, part: { type: 'summary_text', text: '' } }); ev('response.reasoning_summary_text.delta', { item_id: 'rs_' + no, output_index: n, summary_index: 0, delta: t }); } }), end = (status = 'completed', x) => { ev('response.' + status, { response: res(status, x) }); r.end(); };
    const ns = JSON.stringify(b.tools || I.filter(x => x.type === 'additional_tools')).includes('mcp__madi') ? 'mcp__madi' : undefined;
    if (/끊김/.test(text) && !tries.cut) { tries.cut = 1; await say('이 글은 중간에 끊'); return r.destroy(); }
    if (/오래/.test(text)) { await say('천천히 쓰는 긴 답입니다. '.repeat(40), 25); return end(); }
    const step = /\{\{(.*)\}\}/s.exec(text); if (step) { const list = JSON.parse(step[1]); if (rounds < list.length) { await reason('요청을 확인했습니다.'); const [n, a] = list[rounds]; if (n === 'computer') await look(a); else await call(n, a, ns); return end(); } await say('시킨 일을 마쳤습니다.'); return end(); }
    if (/밝게/.test(text) && !rounds) { await reason('밝기를 살핍니다'); await say('첫 클립을 먼저 밝게 하겠습니다.', 4, 'commentary'); await call('edit', bright(b), ns); return end(); }
    if (/화면/.test(text) && !rounds) { await look([{ type: 'screenshot' }]); return end(); }
    if (/화면/.test(text) && rounds === 1) { await look([{ type: 'click', button: 'left', x: 300, y: 200 }, { type: 'keypress', keys: ['CTRL', 'A'] }, { type: 'type', text: '가' }], /위험/.test(text) ? [{ id: 'sc1', code: 'sensitive', message: '주의가 필요한 화면입니다' }] : []); return end(); }
    if (/옛모델/.test(text) && !rounds) { await call('see_screen', {}, ns); return end(); }
    await reason(''); await say(rounds ? '마쳤습니다. 노출을 조금 올렸습니다.' : '안녕하세요. 무엇을 고칠까요?'); end(); void prev;
  });
  return { ...s, bad, get count() { return no; }, fresh() { tries = {}; } };
}
module.exports = { anthropic, openai, PNG };
