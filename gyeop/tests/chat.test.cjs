// 채팅을 열 때의 시험. 두 AI는 이 컴퓨터 안의 가짜 서버가 대신하므로 요금이 나가지 않는다.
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
  // 확인하는 사이 다른 칸에 쓰고 있거나 대화상자를 열었으면 커서를 뺏지 않는다
  const slowly = async () => { await shut(); await js(() => { const t = gyeop.talks.claude, f = t.refresh.bind(t); t.link = null; t.refresh = async () => { delete t.refresh; await new Promise(ok => { window.checked = ok; }); return f(); }; }); await open.claude(); }, finish = async () => { await js(() => checked()); await D.until(() => gyeop.talks.claude.ready && !document.querySelector('.cbox textarea').disabled); await D.wait(150); };
  await slowly(); await p.locator('.lr .nm').first().dblclick(); await p.locator('input.rename').waitFor(); await D.wait(60); await finish(); assert.equal(await js(() => document.activeElement.classList.contains('rename')), true, '이름을 고치던 칸에 그대로'); await D.key('Escape');
  await slowly(); await js(() => { gyeop.open('about'); }); await D.wait(150); await finish(); assert.equal(await js(() => !!document.activeElement.closest('.dlgwrap')), true, '연 대화상자에 그대로'); await D.key('Escape'); await shut();
});
