// 채팅을 열 때와 저장해 둔 API 키를 쓸 때의 시험. 두 AI는 이 컴퓨터 안의 가짜 서버가 대신하므로 요금이 나가지 않는다.
// 띄우는 법은 app.test.cjs 맨 위에 있다. AI가 문서를 고치는 시험도 그 파일에 있다.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { driver, CMD } = require('./drive.cjs'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'gyeop-chat-'));
let D; const js = (...a) => D.js(...a);

test.before(async () => { D = await driver(); await D.launch(path.join(TMP, 'data')); });
test.after(async () => { await D.end(); await D.sweep(TMP); });
test.afterEach(() => { assert.deepEqual(D.errors.splice(0), [], '화면 코드에서 난 오류'); assert.deepEqual([...D.claude.bad.splice(0), ...D.gpt.bad.splice(0)], [], 'AI 회사의 규칙에 어긋난 요청'); });

test('단추나 단축키로 채팅을 열면 바로 칠 수 있다', async () => {
  const p = D.page, box = p.locator('.cbox textarea'), open = { claude: () => p.locator('.aib.claude').click(), gpt: () => D.key(CMD + '+Alt+Digit2') }, shut = () => js(() => { if (gyeop.chatOpen) gyeop.chat(gyeop.chatWho); });
  await D.keys(); await D.run('file.new', { w: 900, h: 600 });
  for (const w of ['claude', 'gpt']) {
    // 앱을 켠 뒤 처음 여는 때처럼, 연결 상태를 아직 모르는 채로 연다. 확인하는 동안에는 글 칸이 잠겨 있다
    await shut(); await js(w => { gyeop.talks[w].link = null; }, w); await open[w](); await D.until(w => gyeop.chatWho === w && gyeop.talks[w].ready && !document.querySelector('.cbox textarea').disabled, w); await D.wait(150);
    assert.equal(await js(() => document.activeElement === document.querySelector('.cbox textarea')), true, w + ': 글 칸에 커서'); await p.keyboard.type('hello'); assert.equal(await box.inputValue(), 'hello'); await box.fill('');
  }
  // 캔버스에 글을 쓰다가 단축키로 처음 열어도 채팅으로 커서가 간다. 맥에서는 메뉴 막대가 단축키를 받아 app.chat을 부른다
  await shut(); await js(() => { gyeop.talks.claude.link = null; gyeop.setTool('text'); }); await D.click(80, 90); await p.keyboard.insertText('글'); await js(() => gyeop.chat('claude')); await D.until(() => gyeop.talks.claude.ready && !document.querySelector('.cbox textarea').disabled); await D.wait(150); await p.keyboard.type('hello');
  assert.deepEqual(await js(() => ['.textkey', '.cbox textarea'].map(s => document.querySelector(s).value)), ['글', 'hello']); await box.fill(''); await js(() => { gyeop.finish(false); gyeop.setTool('move'); });
  // 확인하는 사이 다른 칸에 쓰고 있거나 대화상자를 열었으면 커서를 뺏지 않는다
  const slowly = async () => { await shut(); await js(() => { const t = gyeop.talks.claude, f = t.refresh.bind(t); t.link = null; t.refresh = async () => { delete t.refresh; await new Promise(ok => { window.checked = ok; }); return f(); }; }); await open.claude(); }, finish = async () => { await js(() => checked()); await D.until(() => gyeop.talks.claude.ready && !document.querySelector('.cbox textarea').disabled); await D.wait(150); };
  await slowly(); await p.locator('.lr .nm').first().dblclick(); await p.locator('input.rename').waitFor(); await D.wait(60); await finish(); assert.equal(await js(() => document.activeElement.classList.contains('rename')), true, '이름을 고치던 칸에 그대로'); await D.key('Escape');
  await slowly(); await js(() => { gyeop.open('about'); }); await D.wait(150); await finish(); assert.equal(await js(() => !!document.activeElement.closest('.dlgwrap')), true, '연 대화상자에 그대로'); await D.key('Escape'); await shut();
});

test('입력기를 새로 시작시키는 빈 화면을 열어도 하던 대화가 이어진다', async () => {
  // 본체는 화면이 다시 열리면 AI와의 대화를 정리한다. 앱의 창이 아닌 화면(main.js의 ime-renew가 여는 빈 화면)이 열릴 때는 그러면 안 된다. 맥에서만 여는 화면이라 여기서는 똑같은 것을 직접 연다
  await D.keys(); await js(() => gyeop.chat('claude', true)); await D.until(() => gyeop.talks.claude.ready); await D.talk('claude', '첫째 말'); await D.app.evaluate(async ({ BrowserWindow, WebContentsView }) => { const w = BrowserWindow.getAllWindows()[0], side = new WebContentsView({ webPreferences: { sandbox: true } }); w.contentView.addChildView(side); await side.webContents.loadURL('about:blank'); w.contentView.removeChildView(side); side.webContents.close(); });
  await D.talk('claude', '둘째 말'); assert.deepEqual(await js(() => gyeop.talks.claude.items.map(x => x.kind)), ['me', 'ai', 'me', 'ai']); await js(() => { gyeop.talks.claude.reset(); gyeop.chat('claude'); });
});

test('저장해 둔 키는 상태를 볼 때가 아니라 정말 쓸 때 푼다', async () => {
  // 새 판을 설치하고 켠 맥처럼, 키가 저장된 폴더로 앱을 띄운다. 키를 푸는 일은 맥의 암호 창 대신 여기서 답하고 몇 번 불렸는지 센다
  await D.quit(); const data = path.join(TMP, 'again'); fs.mkdirSync(path.join(data, 'ai'), { recursive: true }); fs.writeFileSync(path.join(data, 'ai', 'keys.json'), JSON.stringify({ claude: 'AAAA' })); await D.launch(data);
  const p = D.page, key = () => js(async () => (await gy.ai.ask('status', 'claude')).key), asked = () => D.app.evaluate(() => globalThis.asked); await D.app.evaluate(({ safeStorage }) => { globalThis.asked = 0; safeStorage.decryptString = () => { asked++; if (!globalThis.allow) throw new Error('암호 창에서 거부'); return 'sk-ant-test-0123456789'; }; });
  assert.equal(await key(), '저장됨'); assert.equal(await js(async () => (await gy.ai.ask('status', 'gpt')).key), null);
  await js(() => gyeop.setPref('ai', { ...gyeop.prefs.ai, mode: { claude: 'api', gpt: 'api' } })); await p.locator('.aib.claude').click(); await D.until(() => gyeop.talks.claude.ready); assert.equal(await asked(), 0, '채팅을 열기만 해서는 풀지 않는다');
  await D.talk('claude', '안녕'); const e = await js(() => gyeop.talks.claude.items.at(-1)); assert.equal(e.kind, 'err'); assert.match(e.text, /저장해 둔 키를 열지 못했습니다.*항상 허용/); assert.equal(await asked(), 1); await D.shot('key-denied');
  await D.app.evaluate(() => { globalThis.allow = true; }); await p.locator('#chat button', { hasText: '다시 보내기' }).last().click(); await D.until(() => !gyeop.talks.claude.busy && gyeop.talks.claude.items.at(-1).kind === 'ai'); assert.equal(await key(), '…6789'); assert.equal(await asked(), 2, '한 번 푼 키는 앱을 끌 때까지 다시 풀지 않는다');
});
