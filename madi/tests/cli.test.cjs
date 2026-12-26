// 진짜 Claude Code와 Codex를 앱에 물려 보는 시험. 두 프로그램이 말을 거는 AI 서버만 가짜라서 계정도 요금도 들지 않는다.
//   npm i --prefix <빈 폴더> @anthropic-ai/claude-code @openai/codex
//   MADI_CLI=<그 폴더>/node_modules/.bin <app.test.cjs와 같은 환경 변수> node --test tests/cli.test.cjs
// 두 회사가 프로그램을 고쳐 앱과 맞지 않게 되면 여기서 드러난다.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
const { driver, order, guard, ROOT, CMD } = require('./drive.cjs'), BIN = process.env.MADI_CLI, skip = BIN ? false : 'MADI_CLI가 없다', NAME = { claude: 'claude', gpt: 'codex' };
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'madi-cli-'))), at = (...a) => path.join(TMP, ...a); let D;

/** 사용자의 로그인과 설정이 섞이지 않게, 환경을 비우고 빈 홈 폴더와 가짜 열쇠만 준 껍데기를 만든다. 앱은 이것을 진짜로 알고 부른다 */
function shell(who, signed) {
  const home = at(who + (signed ? '-in' : '-out')), cfg = path.join(home, '.codex'), file = path.join(home, '.local/bin', NAME[who]); fs.mkdirSync(cfg, { recursive: true }); fs.mkdirSync(path.dirname(file), { recursive: true });
  const give = [`PATH=${path.dirname(process.execPath)}:/usr/bin:/bin`, `HOME=${home}`, `CODEX_HOME=${cfg}`, 'TERM=dumb', 'LANG=en_US.UTF-8', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1', 'MCP_TOOL_TIMEOUT=$MCP_TOOL_TIMEOUT', 'MADI_KEY=$MADI_KEY', ...(signed ? [`ANTHROPIC_BASE_URL=${D.claude.url}`, 'ANTHROPIC_API_KEY=sk-ant-test-0123456789', 'FAKE_KEY=sk-test-0123456789abcdef'] : [])];
  fs.writeFileSync(file, `#!/bin/bash\nexec env -i ${give.map(v => `"${v}"`).join(' ')} "${path.join(BIN, NAME[who])}" "$@"\n`, { mode: 0o755 });
  if (signed && who === 'gpt') { fs.writeFileSync(path.join(cfg, 'config.toml'), `model = "gpt-6.2-sol"\nmodel_provider = "fake"\n[model_providers.fake]\nname = "fake"\nbase_url = "${D.gpt.url}/v1"\nenv_key = "FAKE_KEY"\nwire_api = "responses"\n`); execFileSync(file, ['login', '--with-api-key'], { input: 'sk-test-0123456789abcdef', stdio: ['pipe', 'ignore', 'ignore'] }); }
  return file;
}
const js = (f, a) => D.js(f, a), last = who => js(w => { const x = app.talks[w].items.at(-1); return { kind: x.kind, code: x.code, text: x.text || (x.parts || []).filter(p => p.kind === 'text').map(p => p.text).join(' '), acts: (x.parts || []).filter(p => p.kind === 'act').map(p => p.tool + ':' + p.state) }; }, who);
const open = async who => { if (!await js(w => app.chatOpen && app.chatWho === w, who)) await D.key(`${CMD}+Alt+Digit${who === 'claude' ? 9 : 0}`); await D.until(w => app.chatWho === w && app.talks[w].ready != null, who); await D.wait(150); };
const say = async (who, text) => { await D.talk(who, text); return last(who); };

guard(test); test.before(async () => { if (skip) return; D = await driver(); }); test.after(async () => { if (skip) return; await D.end(); await D.sweep(TMP); });

test('로그인하지 않았으면 앱이 알아보고 방법을 알려 준다', { skip }, async () => {
  await D.launch(at('data0'), { env: { MADI_CLAUDE: shell('claude'), MADI_CODEX: shell('gpt') } });
  try { for (const who of process.env.CLAUDECODE ? ['gpt'] : ['claude', 'gpt']) { // Claude Code 안에서 이 시험을 돌리면 그 로그인이 잡히므로 뺀다
    const s = await js(w => md.ai.ask('status', w, true), who); assert.equal(s.cli.found, true); assert.match(s.cli.version, /^\d+\.\d+/); assert.equal(s.cli.signedIn, false, who); await open(who); assert.equal(await js(w => app.talks[w].ready, who), false); assert.match(await D.page.locator('#chat .empty').textContent(), /login/); } } finally { await D.quit(); }
});
test('사용자가 깐 자리에서 두 프로그램을 찾는다', { skip }, () => {
  for (const [who, name] of Object.entries(NAME)) { const home = at(who + '-out'), env = { HOME: home, PATH: '/usr/bin:/bin', SHELL: '/bin/bash' }; assert.equal(execFileSync(process.execPath, ['-e', `require(${JSON.stringify(path.join(ROOT, 'main/ai/find.js'))}).find('${name}').then(f => console.log(f))`], { env, encoding: 'utf8' }).trim(), path.join(home, '.local/bin', name)); }
});
test('앱을 두 프로그램에 물린다', { skip }, async () => {
  await D.launch(at('data1'), { env: { MADI_CLAUDE: shell('claude', true), MADI_CODEX: shell('gpt', true) } }); for (const who of ['claude', 'gpt']) { const s = await js(w => md.ai.ask('status', w, true), who); assert.equal(s.cli.signedIn, true, who); console.log(`${NAME[who]} ${s.cli.version}`); }
  const L = await js(() => md.ai.ask('models', 'gpt', 'cli')); assert.ok(L.length > 2, '고를 수 있는 모델');
});
for (const who of ['claude', 'gpt']) test(`${NAME[who]}: 이야기하고, 보고, 고치고, 멈춘다`, { skip }, async () => {
  const p = D.page, box = p.locator('.cbox textarea'); await D.run('project.new', { name: '진짜 연결 ' + who, w: 640, h: 360, fps: '30' }); for (const c of ['#4f6fd0', '#d06a5a']) await D.run('title.gen', { kind: 'solid', how: 'append', dur: 3, p: { c } }); await open(who); assert.equal(await js(w => app.talks[w].ready, who), true);
  assert.match((await say(who, '안녕')).text, /안녕하세요/); const r = await say(who, order([['get_project', {}], ['see_frames', { count: 2 }], ['edit', { note: '자르기', commands: [{ id: 'edit.blade', params: { at: 1.5 } }] }]])); assert.deepEqual(r.acts, ['get_project:ok', 'see_frames:ok', 'edit:ok']); assert.equal((await D.line()).length, 3); await D.shot('cli-' + who);
  // 앱 창을 직접 눌러서: 눈금을 눌러 4초로 간 뒤 ⌘B. 다른 클립을 골라 두었어도 재생선 아래가 잘린다
  await js(() => { app.pick({ items: [app.L.all[0].it.id] }); app.tl.fit(); }); await D.wait(1400); const [x, y] = await js(() => { const b = document.querySelector('#tl').getBoundingClientRect(); return [Math.round(b.left + app.tl.X(4 * 705600000)), Math.round(b.top + 12)]; });
  assert.deepEqual((await say(who, order([['use_screen', { actions: [{ type: 'click', x, y }, { type: 'key', key: 'cmd+b' }, { type: 'screenshot' }] }]]))).acts, ['use_screen:ok']); assert.equal((await D.line()).length, 4);
  // 멈추기, 멈춘 뒤 이어서, 일하는 도중에 한마디 더
  await box.fill('오래 말해줘'); await p.keyboard.press('Enter'); await D.until(w => app.talks[w].busy && app.talks[w].items.at(-1).parts?.some(p => p.text?.length > 20), who); await p.keyboard.press('Escape'); await D.until(w => !app.talks[w].busy, who); assert.match((await last(who)).text, /멈췄/); assert.match((await say(who, '안녕')).text, /안녕하세요/);
  await box.fill('오래 말해줘'); await p.keyboard.press('Enter'); await D.until(w => app.talks[w].busy && app.talks[w].items.at(-1).parts?.some(p => p.text), who); await box.fill('인사도 해줘'); await p.keyboard.press('Enter'); await D.until(w => !app.talks[w].busy, who, 40000); assert.match((await last(who)).text, /안녕하세요/);
  const e = await say(who, '한도'); assert.equal(e.kind, 'err'); assert.equal(e.code, 'limit', e.text); assert.match(e.text, /^사용 한도에 닿았습니다/); assert.match((await say(who, '안녕')).text, /안녕하세요/); assert.deepEqual(D.errors.splice(0), []); assert.deepEqual([...D.claude.bad.splice(0), ...D.gpt.bad.splice(0)], [], 'AI 회사의 규칙에 어긋난 요청');
});
