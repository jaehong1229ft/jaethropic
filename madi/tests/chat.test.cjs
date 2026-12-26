// 앱 안에서 Claude, GPT와 이야기하며 영상을 고치는 시험. 두 AI는 이 컴퓨터 안의 가짜 서버가 대신하므로 요금이 나가지 않는다.
// 띄우는 법은 app.test.cjs 맨 위에 있다. 진짜 AI가 얼마나 잘하는지는 여기서 알 수 없다.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { driver, order, guard, ROOT, CMD } = require('./drive.cjs'), M = require('./media.cjs'), TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'madi-test-'))), KEY = { claude: 'sk-ant-test-0123456789', gpt: 'sk-test-0123456789abcdef' };
let D, clip; const via = k => (...a) => D[k](...a), [js, run, key, shot, wait, talk] = ['js', 'run', 'key', 'shot', 'wait', 'talk'].map(via);
const brief = async () => (await D.line()).map(x => `${x[1]}@${x[2]}+${x[3]}${x[4] ? '/' + x[4] : ''}`).join(' '), ids = () => js(() => app.L.all.filter(e => !e.owner).map(e => e.it.id));
const acts = who => js(w => app.talks[w].items.at(-1).parts?.filter(p => p.kind === 'act').map(p => [p.tool, p.state, String(p.err || p.lines?.find(l => l.err)?.err || '')]) || app.talks[w].items.at(-1), who);
const open = async who => { if (await js(w => app.chatOpen && app.chatWho === w, who)) return; await key(`${CMD}+Alt+Digit${who === 'claude' ? 9 : 0}`); await D.until(w => app.chatWho === w && app.talks[w].ready, who); await wait(150); };
const fresh = async () => { await run('project.new', { name: '시험', w: 640, h: 360, fps: '30' }); for (const c of ['#4f6fd0', '#d06a5a', '#4aa386']) await run('title.gen', { kind: 'solid', how: 'append', dur: 3, p: { c } }); await run('edit.append', { clips: [clip] }); await js(() => { app.pick({ items: [], clips: [], range: null }); app.goto(0); app.tl.fit(); }); await wait(200); };

guard(test); test.before(async () => { D = await driver(); await D.launch(path.join(TMP, 'data')); [clip] = await D.media(M.wav(path.join(TMP, '박자.wav'), M.beat(120, 6))); await fresh(); }, { timeout: 120000 });
test.after(async () => { await D.end(); await D.sweep(TMP); });
test.afterEach(() => { const E = D.errors.splice(0); assert.deepEqual(E, [], '화면 코드에서 난 오류'); assert.deepEqual([...D.claude.bad.splice(0), ...D.gpt.bad.splice(0)], [], 'AI 회사의 규칙에 어긋난 요청'); });

test('연결하지 않았으면 방법을 알려 주고, API 키를 넣으면 이어진다', async () => {
  const p = D.page; for (const [i, who] of ['claude', 'gpt'].entries()) {
    await p.locator('.aib').nth(i).click(); await D.until(w => app.chatWho === w && app.talks[w].ready === false, who); await wait(150); await shot('guide-' + who); assert.ok((await p.locator('#chat .empty').textContent()).length > 60, '연결하는 방법'); await p.locator('#chat .link', { hasText: 'API 키로 연결하기' }).click(); await p.locator('#chat input[type=password]').fill(KEY[who]); await key('Enter'); await D.until(w => app.talks[w].ready, who); await wait(200); await shot('ready-' + who);
    assert.equal(await js(() => JSON.stringify(localStorage).includes('sk-')), false, '키는 화면 쪽에 남지 않는다');
  }
  for (const f of fs.readdirSync(path.join(TMP, 'data'), { recursive: true })) { const q = path.join(TMP, 'data', String(f)), s = fs.lstatSync(q); if (s.isFile() && s.size < 2e6) assert.ok(!fs.readFileSync(q).includes(KEY.claude), '키가 그대로 적힌 파일: ' + f); }
});
for (const who of ['claude', 'gpt']) test(`${who}: 보고 듣고 고치고, 그 일만 되돌린다`, async () => {
  const p = D.page; await fresh(); await open(who); const id = await ids(), was = await brief(); await talk(who, order([['get_project', {}], ['see_frames', { count: 4 }], ['listen', {}], ['edit', { note: '제목과 컷', commands: [{ id: 'title.add', params: { kind: 'lower', text: '아침 산책', at: 1, dur: 3 } }, { id: 'title.set', params: { items: ['$1'], text: '저녁 산책' } }, { id: 'edit.blade', params: { at: 4.5 } }, { id: 'trans.add', params: { kind: 'dissolve', items: [id[2]], where: 'start', dur: .5 } }] }], ['see_screen', {}]])); await wait(200); await shot('chat-' + who);
  assert.deepEqual(await acts(who), ['get_project', 'see_frames', 'listen', 'edit', 'see_screen'].map(x => [x, 'ok', ''])); assert.equal((await D.line()).length, 6); assert.equal(await js(() => app.L.all.find(e => e.it.type === 'title').it.p.t), '저녁 산책');
  // 그 사이 내가 한 일은 남고, AI가 한 일만 사라진다
  await run('mark.add', { at: 7, name: '내 표시', kind: 'std' }); await p.getByRole('button', { name: '전 모습 보기' }).last().click(); await wait(300); await shot('peek-' + who); await p.getByRole('button', { name: '지금으로' }).last().click(); await wait(150); await p.locator('.tf').last().getByRole('button', { name: '되돌리기' }).click(); await wait(300); assert.equal(await brief(), was); assert.equal(await js(() => app.L.all.some(e => e.it.markers?.some(m => m.name === '내 표시'))), true, '내가 단 표시는 남는다'); await js(() => app.undo()); assert.equal((await D.line()).length, 6, '되돌리기도 되돌릴 수 있다');
});
test('단추나 단축키로 채팅을 열면 바로 칠 수 있다', async () => {
  const p = D.page, go = { claude: () => p.locator('.aib').nth(0).click(), gpt: () => key(CMD + '+Alt+Digit0') };
  for (const w of ['claude', 'gpt']) { await js(w => { app.closeChat(); app.talks[w].link = null; }, w); await go[w](); await D.until(w => app.chatWho === w && app.talks[w].ready && !document.querySelector('.cbox textarea').disabled, w); await wait(150); assert.equal(await js(() => document.activeElement === document.querySelector('.cbox textarea')), true, w + ': 글 칸에 커서'); await p.keyboard.type('hello'); assert.equal(await p.locator('.cbox textarea').inputValue(), 'hello'); await p.locator('.cbox textarea').fill(''); }
});
test('입력기를 새로 시작시키는 빈 화면을 열어도 하던 대화가 이어진다', async () => {
  // 본체는 화면이 다시 열리면 AI와의 대화를 정리한다. 앱의 창이 아닌 화면(main.js의 ime-renew가 여는 빈 화면)이 열릴 때는 그러면 안 된다. 맥에서만 여는 화면이라 여기서는 똑같은 것을 직접 연다
  await js(() => app.talks.claude.reset()); await open('claude'); await talk('claude', '첫째 말'); await D.app.evaluate(async ({ BrowserWindow, WebContentsView }) => { const w = BrowserWindow.getAllWindows()[0], side = new WebContentsView({ webPreferences: { sandbox: true } }); w.contentView.addChildView(side); await side.webContents.loadURL('about:blank'); w.contentView.removeChildView(side); side.webContents.close(); });
  await talk('claude', '둘째 말'); assert.deepEqual(await js(() => app.talks.claude.items.map(x => x.kind)), ['me', 'ai', 'me', 'ai']); await js(() => app.talks.claude.reset());
});
test('명령이 틀리면 하나도 남기지 않고 까닭을 알려 준다', async () => {
  await fresh(); await open('claude'); const id = await ids(), was = await brief(); await talk('claude', order([['edit', { note: '없는 명령', commands: [{ id: 'edit.blade', params: { at: 1 } }, { id: 'track.fly', params: {} }] }], ['edit', { note: '없는 효과', commands: [{ id: 'edit.blade', params: { at: 1 } }, { id: 'fx.add', params: { items: [id[0]], kind: '반짝이' } }] }], ['edit', { note: '없는 클립', commands: [{ id: 'edit.delete', params: { items: ['c999999'] } }] }]])); const e = await acts('claude'); assert.ok(e.every(x => x[1] === 'fail' && x[2].length > 5), JSON.stringify(e)); assert.equal(await brief(), was); await shot('fail');
});
test('물어보고 실행: 허락해야 고친다', async () => {
  const p = D.page; await fresh(); await open('claude'); await p.locator('.how').click(); await p.getByText('물어보고 실행', { exact: true }).last().click(); await wait(150); const n0 = (await D.line()).length, go = async (yes, t) => { const n = await js(() => app.talks.claude.items.length); await p.locator('.cbox textarea').fill(order([['edit', { note: '자르는 중', commands: [{ id: 'edit.blade', params: { at: t } }] }]])); await key('Enter'); await p.locator('.askb').waitFor(); if (yes) await shot('ask'); await p.locator('.askb .btn', { hasText: yes ? '실행' : '하지 않기' }).click(); await D.answered('claude', n); return (await D.line()).length; };
  assert.equal(await go(false, 1), n0); assert.equal(await go(true, 1), n0 + 1); await js(() => app.setPref('ai', { ...app.prefs.ai, ask: false }));
});
for (const who of ['claude', 'gpt']) test(`${who}: 앱 화면을 직접 눌러서 쓴다`, async () => {
  await fresh(); await open(who); await wait(1400); const [x, y] = await js(() => { const r = document.querySelector('#tl').getBoundingClientRect(); return [Math.round(r.left + app.tl.X(app.S.fd * 60)), Math.round(r.top + 12)]; }), key = who === 'claude' ? { type: 'key', key: 'cmd+b' } : { type: 'keypress', keys: ['CMD', 'B'] };
  await talk(who, order(who === 'claude' ? [['use_screen', { actions: [{ type: 'click', x, y }, key, { type: 'screenshot' }] }]] : [['computer', [{ type: 'click', button: 'left', x, y }, key, { type: 'screenshot' }]]])); const st = await acts(who); assert.equal(st[0]?.[1], 'ok', JSON.stringify(st)); await shot('hand-' + who); const cut = await js(() => app.L.all.filter(e => !e.owner)[0].it.dur / 705600000); assert.ok(Math.abs(cut - 2) < .05, '눈금을 눌러 2초로 간 뒤 잘랐다: ' + cut); assert.equal(await js(() => app.doc.history[app.doc.hi].by), who, '기록에 누가 했는지 남는다');
});
test('일하는 사이 다른 프로젝트를 열면 그 프로젝트는 건드리지 않는다', async () => {
  const p = D.page; await fresh(); await open('claude'); const id = await ids(), n = await js(() => app.talks.claude.items.length); await p.locator('.cbox textarea').fill(order([['listen', {}], ['edit', { commands: [{ id: 'title.add', params: { text: '엉뚱한 곳', at: 0 } }] }], ['get_project', {}]])); await key('Enter'); await run('project.new', { name: '둘째 프로젝트', w: 640, h: 360, fps: '30' }); await D.answered('claude', n); assert.equal((await D.line()).length, 0, '새 프로젝트는 비어 있다: ' + JSON.stringify(await acts('claude'))); void id;
});
test('멈추기, 한도, 끊긴 연결', async () => {
  const p = D.page; await fresh(); await open('gpt'); await p.locator('.cbox textarea').fill('오래 말해줘'); await key('Enter'); await D.until(() => app.talks.gpt.busy && app.talks.gpt.items.at(-1).parts?.some(p => p.text)); await key('Escape'); await D.until(() => !app.talks.gpt.busy); assert.equal(await js(() => app.talks.gpt.items.some(x => x.kind === 'info' && /멈/.test(x.text))), true); await open('claude'); await talk('claude', '한도'); const e = await js(() => { const x = app.talks.claude.items.at(-1); return [x.kind, x.text]; }); assert.equal(e[0], 'err'); assert.match(e[1], /한도|잠시/); await shot('limit'); await talk('claude', '끊김'); assert.notEqual(await js(() => app.talks.claude.items.at(-1).kind), 'err', '끊기면 스스로 다시 잇는다');
});
test('연결 설정과 화면 전체를 맡기는 안내', async () => {
  const p = D.page; for (const who of ['claude', 'gpt']) { await js(w => app.dlg('aiSettings', { who: w }), who); await wait(500); await shot('settings-' + who); await key('Escape'); await wait(150); } await js(() => app.dlg('handover')); await wait(300); await shot('handover'); const t = await p.locator('.dlg').textContent(); assert.match(t, /스카이다이브|Skydive/); assert.match(t, /Claude/); await key('Escape');
});
test('단추 그림을 고르면 그 파일 그대로 보이고 보관된다', async () => {
  const f = path.join(ROOT, 'assets', 'icon.png'), want = 'data:image/png;base64,' + fs.readFileSync(f).toString('base64'); await D.answer('open', [f]); await js(() => app.dlg('aiSettings', { who: 'gpt' })); await wait(400); await D.page.locator('.dlg button', { hasText: 'GPT 그림 바꾸기' }).click(); await wait(500); assert.equal((await js(() => md.logos())).gpt, want); assert.ok((await js(() => [...document.querySelectorAll('.aib img')].map(i => i.src))).includes(want)); await shot('logo'); assert.ok(fs.readFileSync(path.join(TMP, 'data', 'logos', 'gpt.png')).equals(fs.readFileSync(f)), '고른 파일 그대로 보관한다'); await key('Escape');
});
test('모든 단추에 이름이 있다', async () => {
  await fresh(); for (const f of [() => { }, () => app.setPref('fx', 'fx'), () => { app.closeChat(); app.setPref('fx', ''); app.pick({ items: [app.L.all[0].it.id] }); }, () => app.pick({ items: [app.L.all.find(e => e.it.media).it.id] }), () => app.dlg('settings'), () => app.dlg('export')]) { await js(f); await wait(350); const bad = await js(() => [...document.querySelectorAll('button,input,select,textarea,[role=button],[role=slider],[role=tab]')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && !(e.getAttribute('aria-label') || e.closest('label')?.textContent || (e.tagName === 'BUTTON' ? e.textContent : e.placeholder) || e.title || '').trim(); }).map(e => e.outerHTML.slice(0, 160))); assert.deepEqual([...new Set(bad)].slice(0, 12), []); }
});
