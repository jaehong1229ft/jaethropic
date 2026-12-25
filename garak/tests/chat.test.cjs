// 앱 안에서 Claude, GPT와 이야기하며 곡을 고치는 시험. 두 AI는 이 컴퓨터 안의 가짜 서버가 대신하므로 요금이 나가지 않는다.
// 띄우는 법은 app.test.cjs 맨 위에 있다. 진짜 AI가 얼마나 잘하는지는 여기서 알 수 없다.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { driver, order, ROOT, CMD } = require('./drive.cjs'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'garak-test-'));
let D; const via = k => (...a) => D[k](...a), [js, run, key, shot, wait, talk] = ['js', 'run', 'key', 'shot', 'wait', 'talk'].map(via);
const names = () => js(() => app.P.tracks.filter(t => !['bus', 'master'].includes(t.kind)).map(t => t.name)), said = who => js(w => { const x = app.talks[w].items.at(-1); return x.parts ? x.parts.filter(p => p.text).map(p => p.text).join('\n') : x.text; }, who);
const open = async who => { if (await js(w => app.chatOpen && app.chatWho === w, who)) return; await key(`${CMD}+Alt+Digit${who === 'claude' ? 1 : 2}`); await D.until(w => app.chatWho === w && app.talks[w].ready, who); await wait(150); };
const demo = () => js(async () => { const m = await import('/app/ui/dialogs.js'); app.doc && (app.doc.savedAt = app.doc.history[app.doc.hi]); await m.demo(app); }), STRINGS = [{ id: 'track.new', params: { kind: 'inst', patch: '현악 합주', name: '현악' } }, { id: 'midi.write', params: { track: '$1', at: '1:1', len: 4, notes: [['C4', 0, 4, 80], ['E4', 0, 4, 80], ['G4', 0, 4, 80]] } }];

test.before(async () => { D = await driver(); await D.launch(path.join(TMP, 'data')); await demo(); });
test.after(async () => { await D.end(); await D.sweep(TMP); });
test.afterEach(() => { const E = D.errors.splice(0); assert.deepEqual(E, [], '화면 코드에서 난 오류'); assert.deepEqual([...D.claude.bad.splice(0), ...D.gpt.bad.splice(0)], [], 'AI 회사의 규칙에 어긋난 요청'); });

test('연결하지 않았으면 방법을 알려 주고, API 키를 넣으면 이어진다', async () => {
  const p = D.page; for (const [who, k] of [['claude', 'sk-ant-test-0123456789'], ['gpt', 'sk-test-0123456789abcdef']]) {
    await p.locator('.aib.' + who).click(); await D.until(w => app.talks[w].ready === false, who); await wait(150); await shot('guide-' + who); assert.ok(await p.locator('#chat .steps').count()); await p.locator('#chat .link', { hasText: 'API 키로 연결하기' }).click(); await p.locator('#chat input[type=password]').fill(k); await p.locator('#chat form .pri').click(); await D.until(w => app.talks[w].ready, who); await wait(200); await shot('ready-' + who);
    assert.equal(await js(() => JSON.stringify(localStorage) .includes('sk-')), false, '키는 화면 쪽에 남지 않는다');
  }
  for (const f of fs.readdirSync(path.join(TMP, 'data'), { recursive: true })) { const q = path.join(TMP, 'data', String(f)); if (fs.lstatSync(q).isFile() && fs.lstatSync(q).size < 2e6) assert.ok(!fs.readFileSync(q).includes('sk-ant-test-0123456789'), '키가 그대로 적힌 파일: ' + f); }
});
for (const who of ['claude', 'gpt']) test(`${who}: 고치고, 전 모습을 듣고, 그 일만 되돌린다`, async () => {
  const p = D.page; await demo(); await open(who); const n0 = await names(); await talk(who, order([['get_project', {}], ['edit', { note: '현악을 넣는 중', commands: STRINGS }], ['listen', { from: 1, to: '3:1' }], ['see_screen', {}]])); await shot('chat-' + who);
  const st = await js(w => app.talks[w].items.at(-1).parts.filter(p => p.kind === 'act').map(p => [p.tool, p.state, p.err || '']), who); assert.deepEqual(st, ['get_project', 'edit', 'listen', 'see_screen'].map(x => [x, 'ok', '']));
  assert.deepEqual((await names()).filter(n => !n0.includes(n)), ['현악']); const t = await js(() => { const t = app.P.tracks.find(t => t.name === '현악'); return [t.by, t.regions[0].by, t.regions[0].notes.length]; }); assert.equal(t[1], who); assert.equal(t[2], 3);
  // 그 사이 내가 한 일은 남고 AI가 한 일만 사라진다
  await run('track.new', { kind: 'inst', patch: '오르골', name: '내 트랙' }); await run('song.tempo', { bpm: 97 }); const f = p.locator('.tf').last(); await f.locator('button', { hasText: '전 모습 듣기' }).click(); await wait(200); assert.ok(!(await js(() => (app.shown || app.P).tracks.map(t => t.name))).includes('현악')); await shot('peek-' + who); await f.locator('button', { hasText: '지금으로' }).click(); await wait(150); assert.ok((await names()).includes('현악'));
  await f.locator('button', { hasText: '되돌리기' }).click(); await wait(250); const L = await names(); assert.ok(!L.includes('현악') && L.includes('내 트랙'), L.join()); assert.equal(await js(() => app.P.tempo[0].bpm), 97); await key(`${CMD}+z`); assert.ok((await names()).includes('현악'), '되돌리기도 되돌릴 수 있다');
});
test('단추나 단축키로 채팅을 열면 바로 칠 수 있다', async () => {
  const p = D.page, open = { claude: () => p.locator('.aib.claude').click(), gpt: () => D.key(CMD + '+Alt+Digit2') };
  for (const w of ['claude', 'gpt']) {
    // 앱을 켠 뒤 처음 여는 때처럼, 연결 상태를 아직 모르는 채로 연다. 확인하는 동안에는 글 칸이 잠겨 있다
    await js(w => { app.closeChat(); app.talks[w].link = null; }, w); await open[w](); await D.until(w => app.chatWho === w && app.talks[w].ready && !document.querySelector('.cbox textarea').disabled, w); await D.wait(150);
    assert.equal(await js(() => document.activeElement === document.querySelector('.cbox textarea')), true, w + ': 글 칸에 커서'); await p.keyboard.type('hello'); assert.equal(await p.locator('.cbox textarea').inputValue(), 'hello'); await p.locator('.cbox textarea').fill('');
  }
  // 확인하는 사이 다른 칸에 쓰거나, 대화상자나 메뉴를 열거나, 트랙을 눌렀으면 커서를 뺏지 않는다
  const slowly = async () => { await js(() => { app.closeChat(); document.activeElement?.blur(); const t = app.talks.claude, f = t.refresh.bind(t); t.link = null; t.refresh = async () => { delete t.refresh; await new Promise(ok => { window.checked = ok; }); return f(); }; }); await D.key(CMD + '+Alt+Digit1'); await D.wait(80); };
  const taken = async () => { await js(() => checked()); await D.until(() => app.talks.claude.ready && !document.querySelector('.cbox textarea').disabled); await D.wait(200); return js(() => !!document.activeElement.closest('.cbox')); };
  await D.run('track.new', { kind: 'inst', name: '하나' });
  await slowly(); assert.equal(await taken(), true, '아무것도 하지 않았으면 글 칸으로');
  await slowly(); await p.locator('.th .nm').first().dblclick(); await D.wait(100); assert.equal(await taken(), false, '이름을 고치던 칸에 그대로'); await D.key('Escape');
  await slowly(); await D.key(CMD + '+Shift+p'); await p.locator('.pal input').waitFor(); await D.wait(100); assert.equal(await taken(), false, '명령 찾기에 그대로'); await p.keyboard.type('mix'); assert.equal(await p.locator('.pal input').inputValue(), 'mix'); await D.key('Escape');
  await slowly(); await js(async () => { const m = await import('/app/ui/ai-dialogs.js'); m.aiSettings(app, 'gpt'); }); await D.wait(200); assert.equal(await taken(), false, '연 대화상자에 그대로'); await D.key('Escape');
  await slowly(); await p.locator('.th').first().click({ position: { x: 4, y: 4 } }); await D.wait(60); assert.equal(await taken(), false, '트랙을 눌렀으면 그대로'); await js(() => app.closeChat());
});

test('입력기를 새로 시작시키는 빈 화면을 열어도 하던 대화가 이어진다', async () => {
  // 본체는 화면이 다시 열리면 AI와의 대화를 정리한다. 앱의 창이 아닌 화면(main.js의 ime-renew가 여는 빈 화면)이 열릴 때는 그러면 안 된다. 맥에서만 여는 화면이라 여기서는 똑같은 것을 직접 연다
  // 키를 새로 넣으면 본체가 하던 대화를 닫으므로, 화면 쪽의 대화도 처음부터 다시 한다
  const again = () => js(async () => { for (const t of Object.values(app.talks)) await t.reset(); }); await D.keys(); await again(); await open('claude'); await D.talk('claude', '첫째 말'); await D.app.evaluate(async ({ BrowserWindow, WebContentsView }) => { const w = BrowserWindow.getAllWindows()[0], side = new WebContentsView({ webPreferences: { sandbox: true } }); w.contentView.addChildView(side); await side.webContents.loadURL('about:blank'); w.contentView.removeChildView(side); side.webContents.close(); });
  await D.talk('claude', '둘째 말'); assert.deepEqual(await js(() => app.talks.claude.items.map(x => x.kind)), ['me', 'ai', 'me', 'ai']); await again(); await js(() => app.closeChat());
});
test('명령이 틀리면 고쳐서 다시 하게 까닭을 알려 준다', async () => {
  await open('claude'); const n = await names(), calls = [['edit', { note: '틀린 일', commands: [{ id: 'track.new', params: { kind: 'inst', patch: '스트링 앙상블', name: 'ㄱ' } }] }], ['edit', { note: '없는 명령', commands: [{ id: 'track.fly', params: {} }] }], ['edit', { note: '틀린 값', commands: [{ id: 'track.set', params: { track: '없는 트랙', vol: 'big' } }] }]]; await talk('claude', order(calls)); const e = await js(() => app.talks.claude.items.at(-1).parts.filter(p => p.kind === 'act').map(p => [p.state, String(p.err || p.lines.find(l => l.err)?.err || '')])); assert.ok(e.every(x => x[0] === 'fail' && x[1].length > 5), JSON.stringify(e)); assert.match(e[0][1], /비슷한 것: .*현악/, '비슷한 소리를 권한다'); assert.deepEqual(await names(), n, '하나도 남지 않는다'); await shot('fail');
});
test('물어보고 실행: 허락해야 고친다', async () => {
  const p = D.page; await open('claude'); await p.locator('.how').click(); await p.locator('.menupop .mi', { hasText: '물어보고 실행' }).click(); await wait(150); const go = async (yes, bpm) => { const n = await js(() => app.talks.claude.items.length); await p.locator('.cbox textarea').fill(order([['edit', { note: '빠르기를 바꾸는 중', commands: [{ id: 'song.tempo', params: { bpm } }] }]])); await key('Enter'); await p.locator('.askb').waitFor(); if (yes) await shot('ask'); await p.locator('.askb .btn', { hasText: yes ? '실행' : '하지 않기' }).click(); await D.answered('claude', n); return js(() => app.P.tempo[0].bpm); };
  const was = await js(() => app.P.tempo[0].bpm); assert.equal(await go(false, 111), was); assert.equal(await go(true, 112), 112); await p.locator('.how').click(); await p.locator('.menupop .mi', { hasText: '바로 실행' }).click();
});
for (const who of ['claude', 'gpt']) test(`${who}: 앱 화면을 직접 눌러서 쓴다`, async () => {
  const p = D.page; await open(who); await js(() => { app.setPref('bottom', ''); app.run('track.soloOff'); app.pick({ tracks: [app.P.tracks[0].id] }); }); await wait(1500); const b = await p.locator('.th .mu').first().boundingBox(), v = await js(() => app.P.tracks[0].mute), x = Math.round(b.x + b.width / 2), y = Math.round(b.y + b.height / 2);
  await talk(who, order(who === 'claude' ? [['use_screen', { actions: [{ type: 'click', x, y }, { type: 'screenshot' }] }]] : [['computer', [{ type: 'click', button: 'left', x, y }, { type: 'screenshot' }]]])); const st = await js(w => app.talks[w].items.at(-1).parts.filter(p => p.kind === 'act').map(p => [p.state, p.err || '']), who); assert.equal(st[0][0], 'ok', JSON.stringify(st)); await shot('hand-' + who); assert.equal(await js(() => app.P.tracks[0].mute), !v, '음소거 단추가 눌렸다'); assert.equal(await js(() => app.doc.history[app.doc.hi].by || app.doc.history[app.doc.hi].who), who, '기록에 누가 했는지 남는다');
});
test('일하는 도중에 멈춘다', async () => {
  const p = D.page; await open('gpt'); await p.locator('.cbox textarea').fill('오래 말해줘'); await key('Enter'); await D.until(() => app.talks.gpt.busy && app.talks.gpt.items.at(-1).parts?.some(p => p.text)); await key('Escape'); await D.until(() => !app.talks.gpt.busy); assert.equal(await js(() => app.talks.gpt.items.some(x => x.kind === 'info' && /멈/.test(x.text))), true);
});
test('연결 설정과 화면 전체를 맡기는 안내', async () => {
  const p = D.page; for (const who of ['claude', 'gpt']) { await js(w => app.dlg('aiSettings', { who: w }), who); await wait(500); await shot('settings-' + who); await key('Escape'); await wait(150); await js(w => app.dlg('handover', { who: w }), who); await wait(300); await shot('handoff-' + who); assert.ok((await p.locator('.dlg').textContent()).length > 200); await key('Escape'); await wait(150); }
});
test('단추 그림을 고르면 그 파일 그대로 보이고 보관된다', async () => {
  const f = path.join(ROOT, 'assets', 'icon.png'), want = 'data:image/png;base64,' + fs.readFileSync(f).toString('base64'), src = () => js(() => [...document.querySelectorAll('#top img.logo')].map(i => i.src)); await D.answer('open', [f]); await js(() => app.dlg('aiSettings', { who: 'gpt' })); await wait(400);
  await D.page.locator('.dlg button', { hasText: 'GPT 그림 고르기' }).click(); await wait(400); assert.deepEqual(await src(), [want]); await shot('logo'); assert.deepEqual(await js(() => garak.logos()), { gpt: want }); assert.ok(fs.readFileSync(path.join(TMP, 'data', 'logos', 'gpt.png')).equals(fs.readFileSync(f)), '고른 파일 그대로 보관한다'); await D.page.locator('.dlg button', { hasText: '글자로 되돌리기' }).click(); await wait(300); assert.deepEqual(await src(), []); await key('Escape');
});
test('모든 단추에 이름이 있다', async () => {
  for (const f of [() => { }, () => app.setPref('bottom', 'mixer'), () => app.setPref('bottom', 'smart'), () => { app.closeChat(); app.setPref('sideR', 'loops'); app.setPref('library', true); }, () => app.setPref('view', 'live'), () => app.dlg('settings')]) { await js(f); await wait(350); const bad = await js(() => [...document.querySelectorAll('button,input,select,textarea,[role=button],[role=slider],[role=tab]')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && !(e.getAttribute('aria-label') || e.closest('label')?.textContent || (e.tagName === 'BUTTON' ? e.textContent : e.placeholder) || e.title || '').trim(); }).map(e => e.outerHTML.slice(0, 140))); assert.deepEqual([...new Set(bad)].slice(0, 12), []); }
});
