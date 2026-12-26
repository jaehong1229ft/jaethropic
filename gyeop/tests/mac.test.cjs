// 맥에서만 다르게 움직이는 곳을 진짜 키보드 신호, 진짜 클립보드, 진짜 한글 입력기로 확인한다. app.test.cjs를 먼저 통과해야 한다.
//
//   준비   npm i -g playwright, 그리고 Xcode 명령줄 도구(swiftc). 앱을 install.sh로 먼저 설치한다.
//          터미널에 '손쉬운 사용'과 '화면 기록' 권한이 있어야 키를 누르고 창을 찍을 수 있다.
//   실행   GYEOP_APP=/Applications/Gyeop.app/Contents/MacOS/Gyeop NODE_PATH=$(npm root -g) node --test --test-concurrency=1 tests/mac.test.cjs
//   주의   시험하는 동안 키보드와 마우스를 건드리지 않는다. 클립보드와 입력기가 바뀐다.
//          마지막 시험은 앱을 평소처럼 켜므로 '최근 파일'에 시험용 사진이 하나 남는다.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync, spawn, spawnSync } = require('node:child_process');
const { driver, guard, MAC } = require('./drive.cjs');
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

/** 진짜 마우스로 누른다. 자리는 창 안의 좌표다. 시험용 맥은 화면이 창보다 좁아서, 누를 곳이 화면 안에 오도록 창을 옆으로 민다 */
const where = async ([x, y], T = D) => {
  const b = await T.app.evaluate(({ BrowserWindow, screen }, x) => { const w = BrowserWindow.getAllWindows()[0], d = screen.getPrimaryDisplay().workArea, r = w.getBounds(), X = Math.round(Math.min(d.x, Math.max(d.x + d.width - r.width, d.x + d.width / 2 - x))); if (r.x !== X) w.setPosition(X, r.y); return w.getContentBounds(); }, x);
  await sleep(250); return [b.x + x, b.y + y];
}, real = async (at, T = D, times = 1) => { const over = help('mouse', ...await where(at, T), times); await sleep(250); return over; }, middle = sel => js(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel), press = async sel => real(await middle(sel));
/** 메뉴 막대에서 고른다 */
const choose = async (bar, item) => { const pid = await D.app.evaluate(() => process.pid); osa(`tell application "System Events" to tell (first process whose unix id is ${pid})`, `click menu item "${item}" of menu 1 of menu bar item "${bar}" of menu bar 1`, 'end tell'); await sleep(400); };

guard(test, 280); test.before(async () => { execFileSync('/usr/bin/swiftc', ['-O', path.join(__dirname, 'mac-help.swift'), '-o', HELP], { stdio: 'pipe', timeout: 240000 }); D = await driver(); await D.launch(DATA); await front(); }, { timeout: 300000 });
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

/** 두벌식으로 친 글쇠 번호. +나 -를 붙이면 누르기만, 떼기만 한다 */
const HAN = { 한글: '5 40 1 15 46 3', 안녕: '2 40 1 1 32 2', '안녕하세요 한글을 적습니다': '2 40 1 1 32 2 5 40 17 35 2 16 49 5 40 1 15 46 3 2 46 3 49 13 38 15 17 46 12 1 37 14 40', '닭과 값': '14 40 3 15 15 4 40 49 15 40 12 17', 밝기: '12 40 3 15 15 37', 별: '12 32 3', 가나다: '15 40 1 40 14 40', '2026년': '19 29 19 22 1 32 1', '3월': '20 2 45 38 3', '7나라': '26 1 40 3 40', 빨강: '56+ 12 56- 40 3 15 40 2' };
const taps = s => (HAN[s] || s).split(' ').flatMap(k => /[+-]$/.test(k) ? k : [k + '+', k + '-']).join(' '), type = async s => { help('keys', taps(s)); await sleep(350); }, ENTER = '36', ESC = '53';
const korean = async t => { let on; try { on = help('input', 'com.apple.inputmethod.Korean.2SetKorean'); } catch (e) { fact('입력기', e.message); t.skip('한글 입력기를 켜지 못함'); return false; } fact('입력기', on); if (!/2SetKorean/.test(on.split('지금')[1] || '')) { t.skip('한글 입력기를 고르지 못함'); return false; } t.after(() => help('input', 'com.apple.keylayout.ABC')); return true; }; // 한글로 남겨 두면 다음 시험의 ⌘C가 ⌥⌘C가 된다

/** 입력기가 화면에 보내는 것을 차례대로 적어 둔다. 어긋났을 때 told로 남겨 원인을 찾는다 */
const listen = D => D.js(() => { if (!window.said) for (const k of ['keydown', 'beforeinput', 'input', 'compositionstart', 'compositionupdate', 'compositionend', 'focus', 'blur', 'pointerdown', 'selectionchange']) (k === 'selectionchange' ? document : window).addEventListener(k, e => { const t = k === 'selectionchange' ? document.activeElement : e.target === window ? { value: '(창)' } : e.target; saidAt.push(Math.round(performance.now())); said.push([k.replace('composition', 'c-').replace('selectionchange', 'sel'), e.key || e.data || '', e.inputType || '', t.value ?? '', `${t.selectionStart ?? ''}~${t.selectionEnd ?? ''}`].join('/')); }, { capture: true, passive: true }); window.said = []; window.saidAt = []; });
const wrong = [], hear = async (D, n) => wrong.push([n, await D.js(() => said.join(' '))]), told = () => { for (const [n, s] of wrong.splice(0)) (s.match(/.{1,400}/gs) || []).slice(0, 4).forEach((x, i) => fact(`입력기가 보낸 것(${n}) ${i}`, x)); };
/** 적어 둔 것을 짧게: ㅎ120은 120ms에 온 글쇠, +ㅎ0~0은 조합 없이 그 자리에 들어온 글, [2~2는 조합 시작, ~ㅏ는 조합하는 글, ]는 조합 끝, =은 hangul.js가 고쳐 쓴 글 */
const brief = async D => { const [L, T] = await D.js(() => [said, saidAt]); let t0; return L.map((x, i) => { const [k, d, type, v, at] = x.split('/'); return k === 'keydown' ? d + (T[i] - (t0 ??= T[i])) : k === 'beforeinput' ? (type === 'insertText' ? `+${d}${at}` : type === 'insertCompositionText' ? '~' + d : `(${type}${at})`) : k === 'c-start' ? '[' + at : k === 'c-end' ? ']' : k === 'input' && type === 'insertReplacementText' ? '=' + v : ''; }).filter(Boolean).join(' '); };
const texts = async D => (await D.layers()).filter(l => l.type === 'text').map(l => l.text);

/** 맥을 느리게 만든다. rate는 화면 쪽만 그만큼 느리게, load는 다른 프로그램이 계산을 차지하게, stall은 앱의 본체가 가끔 0.15초씩 멈추게 한다. 돌려주는 함수를 부르면 풀린다 */
const strain = async (T, { rate, load, stall }) => {
  const busy = load ? Array.from({ length: os.cpus().length * 2 }, () => spawn('/usr/bin/yes', [], { stdio: 'ignore' })) : [], cdp = rate && await T.page.context().newCDPSession(T.page); await cdp?.send('Emulation.setCPUThrottlingRate', { rate });
  if (stall) await T.app.evaluate(() => { global.stall = setInterval(() => { const t = Date.now() + 150; while (Date.now() < t); }, 400); });
  return async () => { for (const p of busy) p.kill('SIGKILL'); await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 1 }); if (stall) await T.app.evaluate(() => clearInterval(global.stall)); };
};
/** 맥이 처음 보는 앱을 띄우고 첫 낱말을 친다. 입력기는 앱마다 따로 기억하므로, 앱을 다른 이름표로 베껴 띄우면 맥을 막 켠 때와 같아진다. hard는 맥을 느리게 만드는 방법, gap은 신호 사이(ms)다.
    베낀 앱은 이름도 다르게 준다. 같은 이름이면 키체인의 같은 칸을 쓰는데, 서명이 다른 앱이 그 칸을 열면 맥이 암호를 묻는 창을 띄우고 앱을 멈춘다 */
let copies = 0; const firstWord = async (k, word, { gap, ...hard } = {}) => {
  const i = copies++, to = path.join(TMP, `베낀 겹 ${i}.app`), GYEOP_NAME = '겹 시험 ' + i, T = await driver(), run = (bin, ...a) => execFileSync(bin, a, { stdio: 'pipe', timeout: 120000 }); let got, seen = '', ease, early, missing;
  run('/bin/cp', '-Rc', BUNDLE, to); run('/usr/bin/plutil', '-replace', 'CFBundleIdentifier', '-string', `local.gyeop.test${i}x${Date.now()}`, path.join(to, 'Contents/Info.plist')); run('/usr/bin/codesign', '--force', '--sign', '-', to);
  // 느린 맥에서는 글쇠가 늦게 처리된다. 누른 글쇠가 모두 화면에 오고 글이 더 바뀌지 않을 때까지 기다린다. 글만 보면 글쇠 사이가 벌어진 때를 다 친 것으로 본다.
  // early는 글만 보았으면 일찍 읽었을 글, missing은 10초가 지나도 오지 않은 글쇠 수다. 둘 다 기록에 남긴다
  const value = () => T.js(() => document.activeElement?.value ?? ''), heard = () => T.js(() => said.filter(x => x.startsWith('keydown/')).length), still = async () => { for (let n = 0, was; n < 40; n++) { const v = await value(); if (v === was) return v; was = v; await sleep(hard.rate || hard.load || hard.stall ? 500 : 150); } };
  const put = async s => {
    ease ||= await strain(T, hard); const keys = taps(s), all = await heard() + keys.split(' ').filter(k => k.endsWith('+')).length; help('keys', (gap ? `%${gap} ` : '') + keys);
    const was = await still(); let left; for (let n = 0; n < 40 && (left = all - await heard()) > 0; n++) await sleep(250); if (left > 0) missing = left; if (await still() !== was) early = was; seen ||= await brief(T);
  };
  try {
    await T.launch(path.join(TMP, '베낀 자료 ' + i), { exe: path.join(to, 'Contents/MacOS/Gyeop'), env: { GYEOP_NAME } }); await T.app.evaluate(({ app, BrowserWindow }) => { app.focus({ steal: true }); BrowserWindow.getAllWindows()[0].focus(); }); await T.run('file.new', { w: 800, h: 600 }); await T.js(() => document.activeElement?.blur?.()); await sleep(700); await listen(T);
    if (k.startsWith('이름')) { await T.page.locator('.lr .nm').first().dblclick(); await sleep(300); await put(word); if (k.includes('바깥')) await real(await T.at(400, 300), T); else await type(ENTER); await sleep(250); got = (await T.layers()).at(-1).name; }
    else if (k.startsWith('캔버스')) { await T.js(() => gyeop.setTool('text')); await T.click(60, 90); if (k.includes('고른')) { await T.page.keyboard.insertText('옛 글'); await code(0, CMD); await listen(T); } await put(word); await T.js(() => gyeop.finish(true)); got = (await texts(T)).at(-1); }
    else { await T.keys(); await T.js(() => gyeop.chat('claude', true)); await T.until(() => gyeop.talks.claude.ready); await sleep(500); await T.page.locator('.cbox textarea').click(); await put(word); await put('123'); got = await T.page.locator('.cbox textarea').inputValue(); }
    console.log('처음 치는 한글', k, JSON.stringify({ gap, ...hard, early, missing }), JSON.stringify(got), got === word ? '' : '틀림', seen); if (got !== word) await hear(T, k); return got;
  } finally { await ease?.().catch(() => {}); await T.end(); spawnSync('/usr/bin/security', ['delete-generic-password', '-s', GYEOP_NAME + ' Safe Storage']); }
};

test('처음 보는 앱에서 치는 첫 한글', { timeout: 280000 }, async t => {
  // 골라 둔 글 위에 치는 때, 받침이 둘인 글자, 한 글자만 치고 다른 곳을 누르는 때, 빈 칸을 하나씩 본다
  if (!await korean(t)) return; const got = {}, want = { 이름: '한글', '이름(겹받침)': '닭과 값', '이름(한 글자 치고 바깥을 누름)': '별', '캔버스의 고른 글': '한글', '캔버스의 빈 자리': '닭과 값', 채팅: '닭과 값' };
  for (const k in want) got[k] = await firstWord(k, want[k]); fact('처음 치는 한글', got); told(); await front(); assert.deepEqual(got, want);
});

// 느린 맥에서는 입력기가 조합으로 넘어가는 때가 달라진다(hangul.js 2번). 여러 방법으로 느리게 만들고 쳐 본다. GYEOP_FIRST로 횟수를 늘리면 드문 차례도 모을 수 있다. 모은 차례는 기록에 남는다
// GYEOP_PICK으로 방법(hard), 칸(spot), 낱말(word)을 골라 한 가지만 많이 칠 수도 있다. 세 목록의 길이가 서로소이면 짝이 모두 나온다
const PICK = JSON.parse(process.env.GYEOP_PICK || '{}'), HARD = PICK.hard || [{ rate: 6 }, { load: true }, { stall: true }, { gap: 35 }, { rate: 20 }, { load: true, gap: 35 }, { stall: true, gap: 35 }, { rate: 6, gap: 35 }, { rate: 40 }], SPOT = PICK.spot || ['캔버스의 빈 자리', '이름', '채팅', '캔버스의 고른 글'], WORD = PICK.word || ['닭과 값', '안녕하세요 한글을 적습니다', '가나다', '한글', '2026년', '빨강', '3월'], FIRST = Number(process.env.GYEOP_FIRST || 3);
for (let n = 0; n < FIRST; n += 6) test(`느린 맥에서 치는 첫 한글 ${n / 6 + 1}`, { timeout: 280000 }, async t => {
  if (!await korean(t)) return; const bad = []; for (let i = n; i < Math.min(FIRST, n + 6); i++) { const k = SPOT[i % SPOT.length], word = WORD[i % WORD.length], hard = HARD[i % HARD.length], got = await firstWord(k, word, hard); if (got !== word) bad.push([k, hard, word, got]); }
  fact(`느린 맥에서 치는 첫 한글 ${n / 6 + 1}`, bad.length ? bad : '모두 맞음'); told(); await front(); assert.deepEqual(bad, []);
});

test('한글을 치다가 다른 칸으로 옮겨 가 이어서 친다', { timeout: 280000 }, async t => {
  // 캔버스에 쓰던 글의 마지막 글자를 조합하던 중에 옮겨 간다. 입력기가 앞 칸의 일을 들고 오면 새 칸에서 글쇠 하나가 사라진다(hangul.js 3번). 결과는 나오는 대로 적는다
  if (!await korean(t)) return; await home(); await front(); await D.keys(); const CL = '.aib.claude', BOX = '.cbox textarea', got = {}, first = () => js(() => { gyeop.talks.claude.link = null; }), none = () => {}, open = async () => { await js(() => gyeop.chat('claude', true)); await D.until(() => gyeop.talks.claude.ready); }, spot = async (x, y) => real(await D.at(x, y));
  const lend = () => js(async () => { const t = performance.now(), ok = await gy.renew?.(); return [ok, Math.round(performance.now() - t)]; }), made = await D.app.evaluate(({ webContents }) => webContents.getAllWebContents().length), took = [await lend(), await lend(), await lend()]; assert.equal(made, 2, '빈 화면을 미리 만들어 둔다'); fact('입력기를 새로 시작시키는 데 걸린 시간(ms)', took);
  // 이름: [준비, 옮겨 가기, 캔버스에 남을 글, 옮겨 간 칸에 남을 글]
  const go = {
    '단추(처음 열 때)': [first, () => press(CL)], 단추: [none, () => press(CL)], '열린 칸': [open, () => press(BOX)], '같은 글의 맨 앞': [none, () => spot(61, 90), ['안녕닭과 값'], ''], '새 글': [none, async () => { await spot(400, 500); await spot(60, 350); }, ['닭과 값', '안녕'], ''],
    '레이어 이름': [none, () => D.page.locator('.lr .nm').first().dblclick()], '메뉴 막대로 글쓰기를 끝내고 새 글': [none, async () => { await choose('레이어', '새 레이어'); await spot(60, 350); }, ['닭과 값', '안녕'], ''], '단축키(처음 열 때)': [first, () => help('keys', '55+ 58+ 18+ 18- 58- 55-')],
    '모두 고르고(⌘A) 새로 쓴다': [none, () => help('keys', '55+ 0+ 0- 55-'), ['안녕'], ''], '낱말을 두 번 눌러 고르고 새로 쓴다': [none, async () => real(await D.at(80, 80), D, 2), ['안녕 값'], ''],
    '다른 앱에 다녀옴': [none, async () => { await press(CL); execFileSync('/usr/bin/open', ['-a', 'Finder']); await sleep(900); await front(); }],
  };
  for (const k in go) {
    const [ready, act, left = ['닭과 값'], there = '안녕'] = go[k]; await home(); await blank(); await ready(); await js(() => gyeop.setTool('text')); await spot(60, 90); await type('닭과 값'); await sleep(200); await listen(D); const over = await act(); if (there && k !== '레이어 이름') await D.until(() => gyeop.talks.claude.ready && document.activeElement?.matches('.cbox textarea'), null, 2500).catch(() => {}); await sleep(300);
    await type('안녕'); await type('123'); const box = k === '레이어 이름' ? (await type(ENTER), (await D.layers())[0].name) : await js(() => document.querySelector('.cbox textarea')?.value ?? ''); await js(() => gyeop.finish(true)); const now = await texts(D), ok = JSON.stringify([now, box]) === JSON.stringify([left, there]); got[k] = ok ? '맞음' : [now, box, over]; console.log('옮겨 가기', k, JSON.stringify(got[k])); if (!ok) await hear(D, k);
    await js(() => { const b = document.querySelector('.cbox textarea'); if (b) b.value = gyeop.talks.claude.draft = ''; }); }
  // 누르고 얼마 만에 쳐도 되는지 잰다. 초점이 빈 화면에 가 있는 동안 친 글쇠는 사라진다. 빠르기는 맥마다 다르므로 적기만 한다
  const soon = {}; for (const ms of [40, 80, 150, 300]) { await home(); await blank(); await open(); await js(() => gyeop.setTool('text')); await spot(60, 90); await type('닭과 값'); await sleep(200); help('keys', `@${await where(await middle(BOX))} ~${ms} ${taps('안녕')}`); await sleep(350); await type('123'); soon[ms] = await js(() => { const b = document.querySelector('.cbox textarea'), v = b.value; b.value = gyeop.talks.claude.draft = ''; return v; }); }
  fact('누르고 이만큼(ms) 뒤에 바로 친 글', soon); fact('조합하다가 다른 칸으로', got); told(); await home(); assert.deepEqual(Object.entries(got).filter(([, v]) => v !== '맞음'), []); assert.ok(took.every(x => x[0]), '초점을 빌려주지 못했다 ' + JSON.stringify(took));
});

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
