// 맥에서만 다르게 움직이는 곳을 진짜 키보드 신호, 진짜 클립보드, 진짜 한글 입력기로 확인한다. app.test.cjs를 먼저 통과해야 한다.
//
//   준비   npm i -g playwright, 그리고 Xcode 명령줄 도구(swiftc). 앱을 install.sh로 먼저 설치한다.
//          터미널에 '손쉬운 사용'과 '화면 기록' 권한이 있어야 키를 누르고 창을 찍을 수 있다.
//   실행   GYEOP_APP=/Applications/Gyeop.app/Contents/MacOS/Gyeop NODE_PATH=$(npm root -g) node --test --test-concurrency=1 tests/mac.test.cjs
//   주의   시험하는 동안 키보드와 마우스를 건드리지 않는다. 클립보드와 입력기가 바뀐다.
//          마지막 시험은 앱을 평소처럼 켜므로 '최근 파일'에 시험용 사진이 하나 남는다.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync, spawnSync } = require('node:child_process');
const { driver, MAC } = require('./drive.cjs');
if (!MAC || !process.env.GYEOP_APP) { test('맥에서만 하는 시험', { skip: true }, () => {}); return; }

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gyeop-mac-'))), DATA = path.join(TMP, 'data'), HELP = path.join(TMP, 'help'), BUNDLE = process.env.GYEOP_APP.replace(/\/Contents\/MacOS\/.*$/, '');
const sleep = ms => new Promise(r => setTimeout(r, ms)), facts = [], fact = (k, v) => { facts.push(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`); if (process.env.GYEOP_SHOTS) fs.writeFileSync(path.join(process.env.GYEOP_SHOTS, 'facts.txt'), facts.join('\n') + '\n'); };
const osa = (...lines) => execFileSync('/usr/bin/osascript', lines.flatMap(l => ['-e', l]), { encoding: 'utf8', timeout: 45000 }).trim(), help = (...a) => { const r = spawnSync(HELP, a.map(String), { encoding: 'utf8', timeout: 45000 }); if (r.status) throw new Error(`도우미 ${a[0]}: ${r.stdout || r.stderr || r.signal}`); return r.stdout.trim(); };
const using = m => m.length ? ` using {${m.map(k => k + ' down').join(', ')}}` : '', CMD = 'command', SHIFT = 'shift', ALT = 'option';
let D; const js = (...a) => D.js(...a);
/** 앱을 맨 앞으로 부른다 */
const front = async () => { await D.app.evaluate(({ app, BrowserWindow }) => { app.focus({ steal: true }); BrowserWindow.getAllWindows()[0]?.focus(); }); await sleep(450); };
/** 진짜 키보드 신호. 글자는 hit, 키 번호는 code */
const hit = async (k, ...m) => { osa(`tell application "System Events" to keystroke "${k}"${using(m)}`); await sleep(350); }, code = async (n, ...m) => { osa(`tell application "System Events" to key code ${n}${using(m)}`); await sleep(350); };
/** 문서를 모두 버리고 처음 화면으로 */
const home = async () => { for (let i = 0; i < 4 && (await dialogs()).length; i++) await D.key('Escape'); await js(() => { gyeop.finish(false); for (const d of [...gyeop.docs]) { d.savedState = d.state; gyeop.remove(d); } if (gyeop.chatOpen) gyeop.chat(gyeop.chatWho); document.activeElement?.blur?.(); }); await sleep(250); };
const blank = async (w = 800, h = 600) => { await D.run('file.new', { w, h }); await sleep(250); }, docs = () => js(() => gyeop.docs.map(d => [d.name, d.state.w, d.state.h]));
const boxes = () => js(() => gyeop.doc.state.layers.map(l => { const b = gyeop.comp.bounds(l); return [l.name, b ? Math.round(b.w) : 0, b ? Math.round(b.h) : 0]; })), dialogs = () => js(() => [...document.querySelectorAll('.dlgwrap')].map(d => d.textContent.slice(0, 60)));
const near = (a, b, d = 12) => a.length >= 3 && [0, 1, 2].every(i => Math.abs(a[i] - b[i]) <= d);
const photo = (name, type, turn, p3) => { const f = path.join(TMP, name), c = help('photo', f, type, turn, ...(p3 ? ['p3'] : [])).split('\n').map(l => l.split(',').map(Number)); return { f, red: c[0], green: c[1], blue: c[2], gray: c[3] }; };

test.before(async () => { execFileSync('/usr/bin/swiftc', ['-O', path.join(__dirname, 'mac-help.swift'), '-o', HELP], { stdio: 'pipe', timeout: 240000 }); D = await driver(); await D.launch(DATA); await front(); }, { timeout: 300000 });
test.after(async () => { try { help('input', 'com.apple.keylayout.ABC'); } catch { /* 이미 영문 */ } await D?.end(); await D?.sweep(TMP); });

test('파인더에서 켜도 Claude Code와 Codex를 찾는다', () => {
  // 파인더에서 켠 앱은 터미널의 PATH를 모른다. 하나는 공식 설치 자리에, 하나는 .zshrc만 아는 자리에 두고 찾게 한다(빈 홈 폴더를 쓴다)
  const home = path.join(TMP, 'home'), mine = path.join(home, '내 도구/bin'), put = (d, n, text) => { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, n), text, { mode: 0o755 }); return path.join(d, n); };
  const claude = put(path.join(home, '.local/bin'), 'claude', '#!/bin/bash\n[ "$1" = auth ] && echo \'{"loggedIn":true,"subscriptionType":"pro"}\' || echo "9.8.7 (Claude Code)"\n'); put(mine, 'runner', '#!/bin/bash\necho "codex 1.2.3"\n'); const codex = put(mine, 'codex', '#!/usr/bin/env runner\n'); fs.writeFileSync(path.join(home, '.zshrc'), `export PATH="${mine}:$PATH"\n`);
  const main = path.join(BUNDLE, 'Contents/Resources/app/main/ai/'), code = `const { find, quick } = require(${JSON.stringify(main + 'find.js')}), { ClaudeCli } = require(${JSON.stringify(main + 'claude-cli.js')}); (async () => { const c = await find('codex'); console.log(JSON.stringify([await ClaudeCli.status(), c, c && await quick(c, ['--version'])])); })()`;
  const r = spawnSync(process.env.GYEOP_APP, ['-e', code], { encoding: 'utf8', timeout: 60000, env: { HOME: home, USER: os.userInfo().username, SHELL: '/bin/zsh', PATH: '/usr/bin:/bin:/usr/sbin:/sbin', TMPDIR: os.tmpdir(), ELECTRON_RUN_AS_NODE: '1' } }), line = r.stdout.trim().split('\n').at(-1); fact('찾은 프로그램', line || r.stderr.slice(0, 300));
  const [c, x, v] = JSON.parse(line); assert.deepEqual([c.found, c.file, c.version, c.signedIn, c.plan], [true, claude, '9.8.7', true, 'pro']); assert.equal(x, codex); assert.match(v.out, /codex 1\.2\.3/, JSON.stringify(v));
});

test('그래픽과 글꼴', async () => {
  const g = await js(() => { const c = document.createElement('canvas').getContext('webgl2'), x = c.getExtension('WEBGL_debug_renderer_info'); return c.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : c.RENDERER); }); fact('그래픽', g);
  const f = await js(async () => { const L = await queryLocalFonts(); return [new Set(L.map(f => f.family)).size, L.some(f => f.family === 'Apple SD Gothic Neo')]; }); fact('글꼴', f); assert.ok(f[0] > 40 && f[1], JSON.stringify(f));
  fact('맨 앞 앱', osa('tell application "System Events" to get name of first process whose frontmost is true')); fact('화면', await D.app.evaluate(({ screen }) => { const d = screen.getPrimaryDisplay(); return [d.size.width, d.size.height, d.scaleFactor]; }));
});

test('2,400만 화소 사진을 열고 고친다', async () => {
  await home(); const f = path.join(TMP, '큰 사진.jpg'), b = await js(async () => { const W = 1500, H = 1000, s = new OffscreenCanvas(W, H), g = s.getContext('2d'), d = g.createImageData(W, H), q = d.data; for (let i = 0; i < q.length; i += 4) { const x = (i / 4) % W, y = Math.floor(i / 4 / W), n = Math.random() * 40; q[i] = 120 + 90 * Math.sin(x / 90) + n; q[i + 1] = 110 + 80 * Math.sin(y / 70) + n; q[i + 2] = 140 + n; q[i + 3] = 255; } g.putImageData(d, 0, 0); const c = new OffscreenCanvas(6000, 4000); c.getContext('2d').drawImage(s, 0, 0, 6000, 4000); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: .9 })).arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t); }); fs.writeFileSync(f, Buffer.from(b, 'base64'));
  const lap = {}, go = async (n, id, p) => { const t = Date.now(); await D.run(id, p); await D.page.waitForFunction(() => gyeop.doc && !gyeop.work, null, { timeout: 60000 }); lap[n] = Date.now() - t; };
  await D.answer('open', [f]); await go('열기', 'file.open'); await go('노출', 'image.adjust', { type: 'exposure', params: { ev: .5 } }); await go('흐림 20px', 'filter.apply', { id: 'gaussian', params: { radius: 20 } }); await go('되돌리기', 'edit.undo'); await D.answer('save', [path.join(TMP, '큰 사진.gyeop')]); await go('저장', 'file.save');
  fact('2,400만 화소에서 걸린 시간(ms)', lap); fact('그때 메모리(MB)', await D.app.evaluate(({ app }) => Math.round(app.getAppMetrics().reduce((a, x) => a + x.memory.workingSetSize, 0) / 1024))); assert.deepEqual(await js(() => [gyeop.doc.state.w, gyeop.doc.state.h, gyeop.doc.dirty]), [6000, 4000, false]);
});

test('진짜 키보드: 단축키가 한 번씩만 듣는다', async () => {
  await home(); await blank(); await front(); const n = () => js(() => gyeop.doc.state.layers.length), a = await n();
  await hit('n', CMD, SHIFT); assert.equal(await n(), a + 1, '⇧⌘N'); await hit('n', CMD, SHIFT); assert.equal(await n(), a + 2, '⇧⌘N 두 번'); await hit('z', CMD); assert.equal(await n(), a + 1, '⌘Z'); await hit('z', CMD, SHIFT); assert.equal(await n(), a + 2, '⇧⌘Z');
  await hit('j', CMD); fact('⌘J 뒤 레이어', await n()); await hit('b'); assert.equal(await js(() => gyeop.tool), 'brush'); const size = await js(() => gyeop.brushFor('brush').size); await hit(']'); assert.ok(await js(() => gyeop.brushFor('brush').size) > size, ']');
  await D.run('edit.fill', { color: '#808080' }); await hit('m', CMD); const d = await dialogs(); assert.equal(d.length, 1, '⌘M ' + JSON.stringify(d)); assert.equal(await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMinimized()), false, '⌘M에 창이 내려갔다'); await code(53); assert.equal((await dialogs()).length, 0, 'esc');
  await hit(',', CMD); assert.equal((await dialogs()).length, 1, '⌘,'); await code(53); await code(18, CMD, ALT); assert.deepEqual(await js(() => [gyeop.chatOpen, gyeop.chatWho]), [true, 'claude']); await code(19, CMD, ALT); assert.deepEqual(await js(() => [gyeop.chatOpen, gyeop.chatWho]), [true, 'gpt']); await code(19, CMD, ALT); assert.equal(await js(() => gyeop.chatOpen), false);
  const z = await js(() => gyeop.view.zoom); await hit('+', CMD); const z2 = await js(() => gyeop.view.zoom); assert.ok(z2 > z, '⌘+'); await hit('0', CMD); await hit('k', CMD); assert.ok(await js(() => !!document.querySelector('.pal, .palette, [role=combobox], [role=listbox]')), '⌘K'); await code(53);
});

test('진짜 키보드: 스페이스와 ⌘를 겹쳐 눌러도 손 도구에 갇히지 않는다', async () => {
  await home(); await blank(); await front(); await hit('b'); await js(() => { window.seen = []; for (const t of ['keydown', 'keyup']) addEventListener(t, e => seen.push(t.slice(3) + ':' + e.code), true); });
  help('keys', '49+'); await sleep(200); assert.equal(await js(() => gyeop.view.space), true, '스페이스를 누르는 동안 손'); help('keys', '55+ 49- 55-'); await sleep(300); fact('스페이스 신호', await js(() => seen.join(' '))); assert.equal(await js(() => gyeop.view.space), false, '손이 풀렸다');
  help('keys', '49+ 49-'); await sleep(250); assert.equal(await js(() => gyeop.view.space), false);
});

test('진짜 키보드: 채팅 칸에서 글자를 복사하고 붙인다', async () => {
  await D.keys(); await D.key('Meta+Alt+Digit1'); await D.wait(900); await front(); const t = D.page.locator('.cbox textarea'); await t.click(); await hit('hello'); await hit('a', CMD); await hit('c', CMD); await code(124); await hit('v', CMD); assert.equal(await t.inputValue(), 'hellohello'); await hit('z', CMD); fact('⌘Z 뒤', await t.inputValue()); await hit('a', CMD); await hit('x', CMD); assert.equal(await t.inputValue(), ''); assert.equal(osa('the clipboard as text').startsWith('hello'), true);
});

test('다른 앱에서 복사한 그림을 붙인다', async () => {
  await home(); const { f } = photo('clip.png', 'public.png', 1); const set = (file, cls) => osa(`set the clipboard to (read (POSIX file "${file}") as ${cls})`);
  set(f, '«class PNGf»'); await front(); await hit('v', CMD); await sleep(900); assert.deepEqual(await docs(), [['붙인 그림', 400, 300]], '처음 화면에서 ⌘V');
  for (const [ext, type, cls] of [['tiff', 'public.tiff', 'TIFF picture'], ['jpg', 'public.jpeg', 'JPEG picture']]) {
    await home(); await blank(); const p = photo('clip.' + ext, type, 1); set(p.f, cls); fact(ext + ' 클립보드', osa('clipboard info')); await front(); await hit('v', CMD); await sleep(1200); assert.ok((await boxes()).some(b => b[1] === 400 && b[2] === 300), ext + JSON.stringify(await boxes()));
  }
  // 화면을 찍어 클립보드에 넣은 것(⌃⇧⌘4와 같다)
  await home(); await blank(); execFileSync('/usr/sbin/screencapture', ['-c', '-x', '-R0,0,200,120']); await front(); await hit('v', CMD); await sleep(1200); const s = (await boxes()).at(-1); fact('화면 캡처 붙이기', s); assert.ok(s[1] / s[2] > 1.6 && s[1] / s[2] < 1.72 && s[1] >= 200, JSON.stringify(s));
  // 이 앱에서 복사한 것은 다른 앱도 받을 수 있어야 한다
  await js(() => gyeop.run('edit.copy')); await sleep(600); const i = osa('clipboard info'); fact('앱에서 복사한 뒤', i); assert.match(i, /PNGf/);
});

test('돌려 찍은 사진이 바로 선다', async () => {
  for (const [n, type, p3] of [['turn.heic', 'public.heic', true], ['turn.jpg', 'public.jpeg', false], ['turn.tiff', 'public.tiff', false], ['turn.png', 'public.png', false]]) {
    await home(); const p = photo(n, type, 6, p3); await D.openFiles(p.f); const s = (await docs())[0]; assert.deepEqual(s?.slice(1), [300, 400], `${n} 크기 ${JSON.stringify(s)}`);
    const c = []; for (const [x, y] of [[75, 100], [225, 100], [225, 300], [75, 300]]) c.push((await D.pixel(x, y)).slice(0, 3)); fact(n, { 나온색: c, 맞는색: [p.blue, p.red, p.green, p.gray] }); [p.blue, p.red, p.green, p.gray].forEach((k, i) => assert.ok(near(c[i], k), `${n} ${i}번 귀퉁이 ${c[i]} ≠ ${k}`));
  }
});

/** 두벌식으로 친 글쇠 번호 */
const HAN = { 한글: '5 40 1 15 46 3', 안녕: '2 40 1 1 32 2', '안녕하세요 한글을 적습니다': '2 40 1 1 32 2 5 40 17 35 2 16 49 5 40 1 15 46 3 2 46 3 49 13 38 15 17 46 12 1 37 14 40', '닭과 값': '14 40 3 15 15 4 40 49 15 40 12 17', 밝기: '12 40 3 15 15 37' };
const type = async s => { help('keys', (HAN[s] || s).split(' ').flatMap(k => [k + '+', k + '-']).join(' ')); await sleep(350); }, ENTER = '36', ESC = '53';
const korean = async t => { let on; try { on = help('input', 'com.apple.inputmethod.Korean.2SetKorean'); } catch (e) { fact('입력기', e.message); t.skip('한글 입력기를 켜지 못함'); return false; } fact('입력기', on); if (!/2SetKorean/.test(on.split('지금')[1] || '')) { t.skip('한글 입력기를 고르지 못함'); return false; } t.after(() => help('input', 'com.apple.keylayout.ABC')); return true; }; // 한글로 남겨 두면 다음 시험의 ⌘C가 ⌥⌘C가 된다

test('한글 입력기: 단축키와 글자 도구', async t => {
  if (!await korean(t)) return; await home(); await blank(); osa('tell application "Finder" to activate'); await sleep(500); await front();
  // 한글 상태에서도 자판 자리로 도구를 고른다: B(11), T(17)
  await type('11'); assert.equal(await js(() => gyeop.tool), 'brush', '한글 상태의 B'); await type('17'); assert.equal(await js(() => gyeop.tool), 'text', '한글 상태의 T');
  const done = async () => { await type(ESC); if (await js(() => !!gyeop.modal)) await type(ESC); }, texts = async () => (await D.layers()).filter(l => l.type === 'text').map(l => l.text), want = [];
  // 첫 글은 입력기가 이 앱을 처음 보는 때이고, 다음 글은 스크립트가 초점을 옮긴 새 칸이다
  for (const [i, w] of ['한글', '한글', '안녕하세요 한글을 적습니다', '닭과 값'].entries()) { await D.click(60, 90 + i * 130); await type(w); fact(`글 ${i + 1} 치는 중`, await js(() => document.querySelector('.textkey')?.value)); await done(); want.push(w); fact(`글 ${i + 1}`, (await texts()).at(-1)); }
  assert.deepEqual(await texts(), want);
  // 있던 글을 눌러 끝에 이어 쓴다
  await D.click(75, 85); await code(124, CMD); await type('한글'); await done(); fact('이어 쓴 글', await texts()); assert.ok((await texts()).includes('한글한글'), JSON.stringify(await texts()));
});

test('한글 입력기: 채팅, 레이어 이름, 창, 명령 찾기', async t => {
  if (!await korean(t)) return; await home(); await blank(); await D.keys(); await D.key('Meta+Alt+Digit1'); await D.wait(900); await front(); const box = D.page.locator('.cbox textarea'), sent = [], want = ['안녕', '한글', '안녕하세요 한글을 적습니다']; await box.click();
  for (const w of want) { const n = await js(() => gyeop.talks.claude.items.length); await type(w); fact('채팅 칸', await box.inputValue()); await type(ENTER); await D.answered('claude', n); sent.push(await js(n => gyeop.talks.claude.items[n].text, n)); assert.equal(await box.inputValue(), '', '채팅 칸에 남은 글자'); }
  fact('보낸 말', sent); assert.deepEqual(sent, want);
  await D.page.locator('.lr .nm').first().dblclick(); await sleep(300); await type('한글'); await type(ENTER); const names = (await D.layers()).map(l => l.name); fact('레이어 이름', names); assert.ok(names.includes('한글'), JSON.stringify(names));
  await code(40, CMD); await type('밝기'); const pal = await js(() => [document.querySelector('.palq input')?.value, document.querySelector('.pal [role=option]')?.textContent]); fact('명령 찾기', pal); await type(ESC); if (await js(() => !!document.querySelector('.pal'))) await type(ESC); assert.equal(pal[0], '밝기'); assert.match(pal[1] || '', /밝기/);
  await code(45, CMD); await sleep(300); await type('한글'); await type(ENTER); await sleep(400); if ((await dialogs()).length) await type(ENTER); fact('새 문서', await docs()); assert.equal((await docs()).at(-1)[0], '한글');
});

test('켜 둔 앱으로 파일을 연다', async () => {
  await home(); const { f } = photo('열어 보기.png', 'public.png', 1); execFileSync('/usr/bin/open', ['-a', BUNDLE, f]); await sleep(2500); assert.deepEqual((await docs())[0], ['열어 보기', 400, 300]);
});

test('화면 읽기 기능이 단추 이름을 읽는다', async t => {
  await home(); await D.run('app.sample'); await sleep(800); const pid = await D.app.evaluate(() => process.pid); let r; try { r = help('names', pid); } catch (e) { fact('화면 읽기', e.message); return t.skip('권한 없음'); }
  const [n, L = ''] = r.split('\n'); fact('화면 읽기', n); fact('단추 이름', L.slice(0, 500)); assert.ok(+/단추 (\d+)/.exec(n)[1] > 40, n); assert.ok(L.includes('Claude') && L.includes('GPT'), L.slice(0, 300));
});

test('실제 창을 찍는다', async () => {
  await home(); await D.run('app.sample'); await sleep(900); await front(); const id = await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getMediaSourceId().split(':')[1]), f = path.join(process.env.GYEOP_SHOTS || TMP, 'window.png'); execFileSync('/usr/sbin/screencapture', ['-x', '-o', '-l' + id, f]); assert.ok(fs.statSync(f).size > 20000);
});

test('끝내기를 취소하면 계속 쓰고, 창을 닫아도 메뉴가 듣는다', async () => {
  await home(); await blank(); await D.run('layer.new'); await front(); await hit('q', CMD); await sleep(600); assert.equal((await dialogs()).length, 1, '⌘Q 물음'); await code(53); await sleep(400); assert.equal((await dialogs()).length, 0); assert.equal(await js(() => gyeop.docs.length), 1);
  await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await sleep(600); await D.page.locator('.dlgwrap button', { hasText: '저장하지 않음' }).click(); await sleep(1200); assert.equal(await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 0, '창이 닫히고 앱은 남는다');
  const pid = await D.app.evaluate(() => process.pid), next = D.app.waitForEvent('window', { timeout: 20000 }); osa(`tell application "System Events" to tell (first process whose unix id is ${pid})`, 'set frontmost to true', 'click menu item "새로 만들기…" of menu 1 of menu bar item "파일" of menu bar 1', 'end tell'); await D.attach(await next); await sleep(700); const d = await dialogs(); assert.equal(d.length, 1, JSON.stringify(d)); await D.key('Escape');
});

test('API 키가 껐다 켜도 남는다', async () => {
  await js(() => gy.ai.ask('setKey', 'claude', 'sk-ant-test-0123456789')); const f = path.join(DATA, 'ai', 'keys.json'), raw = fs.readFileSync(f, 'utf8'); assert.ok(!raw.includes('sk-ant') && !raw.includes('6789'), '키가 그대로 적혀 있다'); assert.equal(fs.statSync(f).mode & 0o77, 0); await D.quit(); await sleep(1200); await D.launch(DATA); const key = () => js(async () => (await gy.ai.ask('status', 'claude')).key); assert.equal(await key(), '저장됨', '상태만 볼 때는 키를 풀지 않는다'); await js(() => gy.ai.ask('models', 'claude', 'api')); fact('다시 켠 뒤 키', await key()); assert.equal(await key(), '…6789');
});

test('파인더에서 복사한 파일을 붙인다', async () => {
  const { f } = photo('파인더 사진.png', 'public.png', 1), copy = async () => { osa('tell application "Finder"', 'activate', `reveal (POSIX file "${f}" as alias)`, 'delay 1', `select (POSIX file "${f}" as alias)`, 'delay 0.5', 'end tell', 'tell application "System Events" to keystroke "c" using command down'); await sleep(700); const i = osa('clipboard info'); fact('파인더에서 복사', i.slice(0, 200)); if (!/furl/.test(i)) { osa(`set the clipboard to (POSIX file "${f}")`); fact('파일 주소만 넣음', osa('clipboard info')); } };
  await copy(); await front(); await hit('v', CMD); await sleep(1800); assert.deepEqual(await docs(), [['파인더 사진', 400, 300]], '처음 화면'); await home(); await blank(); await front(); await hit('v', CMD); await sleep(1800); const b = await boxes(); fact('문서에 붙인 파일', b); assert.ok(b.some(x => x[0] === '파인더 사진' && x[1] === 400 && x[2] === 300), JSON.stringify(b));
  await D.keys(); await D.key('Meta+Alt+Digit1'); await D.wait(900); await front(); await D.page.locator('.cbox textarea').click(); await hit('v', CMD); await sleep(900); fact('채팅 칸에 파일', await js(() => [document.querySelector('.cbox textarea').value, document.querySelectorAll('.cbox img').length])); assert.ok(await js(() => gyeop.ready));
});

test('쓰는 동안 오류가 없었다', () => { assert.deepEqual(D.errors, []); });

test('앱이 꺼져 있을 때 파일로 켠다(평소 모드)', async () => {
  await D.quit(); await sleep(1500); const { f } = photo('처음 열기.jpg', 'public.jpeg', 1), rec = path.join(os.homedir(), 'Library/Application Support/Gyeop/recent.json'); execFileSync('/usr/bin/open', ['-a', BUNDLE, f]); let ok = false; for (let i = 0; i < 40 && !ok; i++) { await sleep(500); try { ok = fs.readFileSync(rec, 'utf8').includes('처음 열기.jpg'); } catch { /* 아직 */ } }
  if (process.env.GYEOP_SHOTS) execFileSync('/usr/sbin/screencapture', ['-x', path.join(process.env.GYEOP_SHOTS, 'screen.png')]);
  const again = spawnSync('/bin/bash', [path.join(__dirname, '../install.sh')], { encoding: 'utf8', env: { ...process.env, GYEOP_NO_OPEN: '1' } }); assert.equal(again.status, 1, '켜져 있을 때는 다시 설치하지 않는다'); assert.match(again.stderr, /겹이 켜져 있습니다/); osa('tell application id "local.gyeop.app" to quit'); await sleep(2500); const left = spawnSync('/usr/bin/pgrep', ['-f', 'Gyeop.app/Contents/MacOS/Gyeop'], { encoding: 'utf8' }).stdout.trim(); assert.ok(ok, '최근 파일에 없다'); assert.equal(left, '', '끝내기가 안 됐다');
});
