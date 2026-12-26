// AI 연결 시험. 가짜 서버로 대화, 도구, 멈춤, 끼어들기, 오류를 확인한다. 요금이 나가지 않는다.
//   node --test madi/tests/ai.test.cjs

const test = require('node:test'), eq = require('node:assert/strict'), http = require('node:http'), Module = require('node:module'), path = require('node:path');
const load = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? {} : load.call(this, r, ...a); };
const AI = path.join(__dirname, '../main/ai'), { ClaudeApi } = require(AI + '/claude-api.js'), { OpenAiApi } = require(AI + '/openai-api.js'), { ToolServer } = require(AI + '/mcp.js'), { check, fromClaude, fromOpenAI, explainCli } = require(AI + '/common.js'), mock = require('./mock-ai.cjs');
const wait = ms => new Promise(r => setTimeout(r, ms));

const TOOLS = [
  { name: 'edit', title: '편집', description: '편집 명령을 실행한다', schema: { type: 'object', required: ['commands'], properties: { commands: { type: 'array', minItems: 1, items: { type: 'object', required: ['id'], properties: { id: { type: 'string' }, params: { type: 'object' } } } }, note: { type: 'string' } } } },
  { name: 'see_screen', title: '화면 보기', description: '창 그림', schema: { type: 'object', properties: {} }, screen: true }, { name: 'use_screen', title: '화면 쓰기', description: '창에서 누르기', schema: { type: 'object', properties: { actions: { type: 'array' } } }, screen: true },
];
/** 화면 대신 답하는 가짜 주인 */
function host({ slow = 0, ok = true } = {}) {
  const h = { ev: [], calls: [], asked: [], emit: e => h.ev.push(e), look: async () => ({ mime: 'image/png', data: mock.PNG }), confirm: async t => { h.asked.push(t); return ok; },
    tool: async (name, input, signal, id, each) => { h.calls.push([name, input]); if (slow) await Promise.race([wait(slow), new Promise(r => signal?.addEventListener('abort', r))]); if (signal?.aborted) return { content: [{ type: 'text', text: '사용자가 멈췄습니다' }], error: true }; const image = { mime: 'image/png', data: mock.PNG }; return { content: [{ type: 'text', text: 'ok' }, { type: 'image', ...image }], steps: each ? input.actions.map(a => a.type === 'screenshot' ? { image } : { text: 'OK' }) : undefined }; } };
  h.text = () => { let s = ''; for (const e of h.ev) { if (e.type === 'again') s = ''; if (e.type === 'text') s += e.text; } return s; }; h.usd = () => h.ev.filter(e => e.type === 'usage').reduce((s, e) => s + (e.usd || 0), 0); return h;
}
const KINDS = [['Claude API', ClaudeApi, mock.anthropic, 'sk-ant-test-0123456789', ''], ['OpenAI API', OpenAiApi, mock.openai, 'sk-test-0123456789abcdef', '/v1']];

for (const [name, Back, server, key, tail] of KINDS) {
  const with_ = (o, fn) => async () => { const s = await server(), h = host(o), b = new Back({ host: h, tools: TOOLS, system: '도우미', key: o?.key || key, base: s.url + tail }); try { await fn(b, h, s); eq.deepEqual(s.bad, []); } finally { b.close(); s.close(); } };
  test(`${name}: 인사`, with_({}, async (b, h) => { eq.deepEqual(await b.turn({ text: '안녕' }), { stop: 'end' }); eq.match(h.text(), /안녕하세요/); const u = h.ev.find(e => e.type === 'usage'); eq.ok(u.in > 0 && u.out > 0); }));
  test(`${name}: 도구를 부르고 그림을 받아 이어 간다`, with_({}, async (b, h) => { eq.deepEqual(await b.turn({ text: '밝게 해줘', images: [{ mime: 'image/png', data: mock.PNG }] }), { stop: 'end' }); eq.equal(h.calls.length, 1); eq.equal(h.calls[0][1].commands[0].id, 'color.adjust'); eq.match(h.text(), /마쳤습니다/); eq.ok(h.ev.some(e => e.type === 'note' && /밝게/.test(e.text)) || h.ev.some(e => e.type === 'note')); await b.turn({ text: '안녕' }); }));
  test(`${name}: 컴퓨터 도구`, with_({}, async (b, h) => { eq.deepEqual(await b.turn({ text: '화면에서 해줘' }), { stop: 'end' }); eq.deepEqual(h.calls.map(c => c[0]), ['use_screen', 'use_screen']); eq.deepEqual(h.calls[1][1].actions[0].type, 'click'); eq.equal(h.calls[1][1].actions[0].x, 300); }));
  test(`${name}: 글을 쓰는 도중에 멈추고 다시 이야기한다`, with_({}, async (b, h) => { const t = b.turn({ text: '오래 말해줘' }); await wait(250); b.stop(); eq.deepEqual(await t, { stop: 'stopped' }); h.ev.length = 0; eq.deepEqual(await b.turn({ text: '안녕' }), { stop: 'end' }); eq.match(h.text(), /안녕하세요/); }));
  test(`${name}: 도구가 도는 중에 멈추고 다시 이야기한다`, with_({ slow: 5000 }, async (b, h) => { const t = b.turn({ text: '밝게 해줘' }); while (!h.calls.length) await wait(20); b.stop(); eq.deepEqual(await t, { stop: 'stopped' }); h.ev.length = 0; eq.deepEqual(await b.turn({ text: '안녕' }), { stop: 'end' }); }));
  test(`${name}: 일하는 도중에 한 말도 전해진다`, async () => { let seen = ''; const s = await server({ onRequest: b => { seen = JSON.stringify(b.messages || b.input); } }), h = host({ slow: 200 }), b = new Back({ host: h, tools: TOOLS, system: '도우미', key, base: s.url + tail }); const t = b.turn({ text: '밝게 해줘' }); while (!h.calls.length) await wait(10); eq.equal(b.steer({ text: '파랗게도 해줘' }), true); eq.deepEqual(await t, { stop: 'end' }); eq.match(seen, /파랗게도/); eq.deepEqual(s.bad, []); eq.equal(b.steer({ text: '끝난 뒤' }), false); s.close(); });
  test(`${name}: 답이 끊기면 다시 받는다`, with_({}, async (b, h) => { eq.deepEqual(await b.turn({ text: '끊김' }), { stop: 'end' }); eq.ok(h.ev.some(e => e.type === 'again')); eq.match(h.text(), /^안녕하세요/); }));
  test(`${name}: 틀린 키`, with_({ key: 'sk-wrong-key-00000000' }, async (b, h) => { const r = await b.turn({ text: '안녕' }); eq.equal(r.error.code, 'login'); eq.match(r.error.message, /키가 맞지 않습니다/); }));
  test(`${name}: 한도`, with_({}, async (b, h) => { const r = await b.turn({ text: '한도' }); eq.ok(['limit', 'billing'].includes(r.error.code), r.error.message); eq.deepEqual(await b.turn({ text: '안녕' }), { stop: 'end' }); }));
}
test('Claude API: 거절과 잘림', async () => { const s = await mock.anthropic(), h = host(), b = new ClaudeApi({ host: h, tools: TOOLS, system: 's', key: 'sk-ant-test-0123456789', base: s.url }); eq.equal((await b.turn({ text: '거절' })).error.code, 'refusal'); eq.deepEqual(await b.turn({ text: '잘림' }), { stop: 'end' }); eq.equal(h.calls.length, 0); eq.deepEqual(s.bad, []); s.close(); });
test('Claude API: 요금 계산', async () => { const s = await mock.anthropic(), h = host(), b = new ClaudeApi({ host: h, tools: TOOLS, system: 's', key: 'sk-ant-test-0123456789', base: s.url }); await b.turn({ text: '안녕' }); eq.ok(Math.abs(h.usd() - (1200 * 4 + 80 * 20 + 9000 * .2 + 300 * 5) / 1e6) < 1e-9, String(h.usd())); s.close(); });
test('OpenAI API: 안전 확인은 사용자에게 묻는다', async () => { for (const ok of [true, false]) { const s = await mock.openai(), h = host({ ok }), b = new OpenAiApi({ host: h, tools: TOOLS, system: 's', key: 'sk-test-0123456789abcdef', base: s.url + '/v1' }), r = await b.turn({ text: '위험한 화면' }); eq.equal(h.asked.length, 1); eq.deepEqual(r, { stop: ok ? 'end' : 'stopped' }); eq.deepEqual(await b.turn({ text: '안녕' }), { stop: 'end' }); eq.deepEqual(s.bad, []); s.close(); } });
test('OpenAI API: 컴퓨터 도구가 없는 모델은 우리 화면 도구로', async () => { const s = await mock.openai(), h = host(), b = new OpenAiApi({ host: h, tools: TOOLS, system: 's', key: 'sk-test-0123456789abcdef', base: s.url + '/v1' }); eq.deepEqual(await b.turn({ text: '옛모델' }), { stop: 'end' }); eq.equal(h.calls[0][0], 'see_screen'); s.close(); });
test('OpenAI API: 요금 계산은 확인한 모델만', async () => { const s = await mock.openai(), h = host(), a = new OpenAiApi({ host: h, tools: TOOLS, system: 's', key: 'sk-test-0123456789abcdef', base: s.url + '/v1', model: 'gpt-6.3-astra' }); await a.turn({ text: '안녕' }); eq.ok(Math.abs(h.usd() - (1500 * 8 + 7000 * .4 + 500 * 10 + 90 * 40) / 1e6) < 1e-9, String(h.usd())); const h2 = host(), c = new OpenAiApi({ host: h2, tools: TOOLS, system: 's', key: 'sk-test-0123456789abcdef', base: s.url + '/v1' }); await c.turn({ text: '안녕' }); eq.equal(h2.ev.find(e => e.type === 'usage').usd, null); s.close(); });

test('Claude Code와 Codex가 영어로 알린 까닭을 우리말로', () => {
  const T = [["You've hit your session limit · resets 3pm", 'claude', 'rate_limit', 'limit'], ['API Error: Request rejected (429) · rate limited', 'claude', null, 'limit'], ['Not logged in · Please run /login', 'claude', 'authentication_failed', 'login'], ['Credit balance is too low', 'claude', 'billing_error', 'billing'], ['API Error: 529 Overloaded', 'claude', 'server_error', 'busy'], ['Prompt is too long', 'claude', 'invalid_request', 'long'],
    ["You've hit your usage limit.", 'gpt', 'usageLimitExceeded', 'limit'], ['Quota exceeded. Check your plan and billing details.', 'gpt', null, 'limit'], ['stream disconnected before completion', 'gpt', { responseStreamDisconnected: { httpStatusCode: null } }, 'net'], ['', 'gpt', 'unauthorized', 'login'], ['', 'gpt', 'contextWindowExceeded', 'long'], ['', 'gpt', 'modelNotFound', 'model'], ['selected model is at capacity', 'gpt', 'serverOverloaded', 'busy']];
  for (const [text, who, kind, code] of T) { const r = explainCli(text, who, kind); eq.equal(r.code, code, text + ' ' + JSON.stringify(kind)); eq.match(r.message, /^[^(]*[가-힣]/); eq.ok(r.message.includes(text), '원문도 보인다'); }
  eq.deepEqual(explainCli('도구가 답하지 않았습니다', 'gpt'), { message: '도구가 답하지 않았습니다' });
});
test('도구 서버는 이 앱이 띄운 프로그램만 받는다', async () => {
  const s = new ToolServer(async (who, name) => ({ content: [{ type: 'text', text: who + ':' + name }] })), { url, key } = await s.open('claude', TOOLS), u = new URL(url);
  const post = (h, body = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'edit', arguments: {} } }, o = {}) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port: u.port, path: o.path || '/mcp', method: o.method || 'POST', headers: { 'content-type': 'application/json', ...h } }, x => { let t = ''; x.on('data', d => t += d); x.on('end', () => ok([x.statusCode, t])); }); r.on('error', no); r.end(typeof body === 'string' ? body : JSON.stringify(body)); }), A = { authorization: 'Bearer ' + key };
  try {
    const good = await post(A); eq.equal(good[0], 200); eq.equal(JSON.parse(good[1]).result.content[0].text, 'claude:edit');
    eq.equal((await post({}))[0], 401); eq.equal((await post({ authorization: 'Bearer ' + key.replace(/^./, c => c === 'a' ? 'b' : 'a') }))[0], 401); eq.equal((await post({ ...A, origin: 'https://evil.example' }))[0], 403); eq.equal((await post({ ...A, host: 'evil.example' }))[0], 403);
    eq.equal((await post(A, '', { method: 'GET' }))[0], 405); eq.equal((await post(A, '{', {}))[0], 400); eq.equal((await post(A, undefined, { path: '/other' }))[0], 404);
    eq.equal(JSON.parse((await post(A, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'nope' } }))[1]).error.code, -32602); eq.equal((await post(A, { jsonrpc: '2.0', method: 'notifications/initialized' }))[0], 202);
    const other = await s.open('gpt', TOOLS); eq.notEqual(other.key, key); eq.equal(JSON.parse((await post({ authorization: 'Bearer ' + other.key }))[1]).result.content[0].text, 'gpt:edit');
  } finally { s.close(); }
});
test('로그인 방식에 따라 요금제인지 쓴 만큼 내는지 가린다', { skip: process.platform === 'win32' }, () => {
  const fs = require('node:fs'), os = require('node:os'), { execFileSync } = require('node:child_process'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'madi-cli-'));
  const ask = (who, out, code = 0) => {                                     // 진짜 프로그램 대신 정해진 답을 하는 스크립트를 부른다
    const f = path.join(dir, who); fs.writeFileSync(f, `#!/bin/sh\ncase "$1" in auth|login) printf '%s' '${out}'; exit ${code};; *) echo 9.8.7;; esac\n`, { mode: 0o755 });
    const js = `require(${JSON.stringify(AI + (who === 'claude' ? '/claude-cli.js' : '/codex.js'))}).${who === 'claude' ? 'ClaudeCli' : 'Codex'}.status().then(s => console.log(JSON.stringify(s)))`;
    const s = JSON.parse(execFileSync(process.execPath, ['-e', js], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: dir, MADI_TEST: '1', ELECTRON_RUN_AS_NODE: '1', ['MADI_' + who.toUpperCase()]: f } })); return [s.signedIn, s.plan, s.billed];
  };
  try {
    eq.deepEqual(ask('claude', '{"loggedIn":true,"authMethod":"claude.ai","subscriptionType":"pro"}'), [true, 'pro', false]); eq.deepEqual(ask('claude', '{"loggedIn":true,"authMethod":"api_key"}'), [true, null, true]);
    eq.deepEqual(ask('claude', '{"loggedIn":true,"authMethod":"oauth_token"}'), [true, null, false]); eq.deepEqual(ask('claude', '{"loggedIn":true,"authMethod":"claude.ai","subscriptionType":null}'), [true, null, false]); eq.deepEqual(ask('claude', '{"loggedIn":false,"authMethod":"none"}', 1), [false, null, false]);
    eq.deepEqual(ask('codex', 'Logged in using ChatGPT'), [true, 'ChatGPT', false]); eq.deepEqual(ask('codex', 'Not logged in', 1), [false, null, false]);
    for (const say of ['API key configured - sk-***', 'Logged in using an API key - sk-***']) eq.deepEqual(ask('codex', say), [true, null, true]);   // 앞은 0.180.0, 뒤는 예전 판
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('터미널에 적어 줄 프로그램 자리', { skip: process.platform === 'win32' }, () => {
  const { spell } = require(AI + '/find.js'), { execFileSync } = require('node:child_process'), home = require('node:os').homedir();
  eq.equal(spell(home + '/.local/bin/claude'), '~/.local/bin/claude'); eq.equal(spell('/opt/homebrew/bin/codex'), '/opt/homebrew/bin/codex');
  for (const f of [home + '/.local/bin/claude', home + '/Library/Application Support/fnm/bin/codex', "/tmp/it's here/$(id)/codex"]) eq.equal(execFileSync('/bin/sh', ['-c', `printf %s ${spell(f)}`], { encoding: 'utf8', env: { HOME: home, PATH: process.env.PATH } }), f);
});
test('입력 검사', () => { const s = TOOLS[0].schema; eq.equal(check(s, { commands: [{ id: 'a' }] }), null); eq.match(check(s, {}), /commands.*빠졌/); eq.match(check(s, { commands: [] }), /1개 이상/); eq.match(check(s, { commands: [{ id: 3 }] }), /commands\[0\]\.id/); eq.match(check(s, { commands: 'x' }), /array/); });
test('동작 번역', () => {
  eq.deepEqual(fromClaude('scroll', { coordinate: [5, 6], scroll_direction: 'down', scroll_amount: 5 }), { type: 'scroll', x: 5, y: 6, dx: 0, dy: 300, keys: [] }); eq.deepEqual(fromClaude('left_click', { coordinate: [1, 2], text: 'shift' }).keys, ['shift']); eq.deepEqual(fromClaude('left_click_drag', { start_coordinate: [1, 2], coordinate: [3, 4] }).path, [[1, 2], [3, 4]]); eq.throws(() => fromClaude('fly', {}));
  eq.deepEqual(fromOpenAI({ type: 'keypress', keys: ['CMD', 'Z'] }), { type: 'key', key: ['CMD+Z'] }); eq.equal(fromOpenAI({ type: 'click', button: 'wheel', x: 1, y: 1 }).button, 'middle');
});
