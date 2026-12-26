// 맥에서만 다르게 움직이는 곳을 진짜 키보드 신호, 진짜 한글 입력기, 맥에 든 소리 변환기와 목소리로 확인한다. app.test.cjs를 먼저 통과해야 한다.
//
//   준비   npm i -g playwright, 그리고 Xcode 명령줄 도구(swiftc). 앱을 install.sh로 먼저 설치한다.
//          터미널에 '손쉬운 사용'과 '화면 기록' 권한이 있어야 키를 누르고 창을 찍을 수 있다.
//   실행   GARAK_APP=/Applications/Garak.app/Contents/MacOS/Garak NODE_PATH=$(npm root -g) node --test --test-concurrency=1 tests/mac.test.cjs
//   주의   시험하는 동안 키보드와 마우스를 건드리지 않는다. 입력기가 바뀐다. 진짜 마이크는 시험하지 않는다(크롬의 가짜 마이크를 쓴다).
//          마지막 시험은 앱을 평소처럼 켜므로 '최근 프로젝트'에 시험용 곡이 하나 남는다.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync, spawn, spawnSync } = require('node:child_process');
const { driver, guard, MAC } = require('./drive.cjs'), S = require('./sounds.cjs');
if (!MAC || !process.env.GARAK_APP) { test('맥에서만 하는 시험', { skip: true }, () => {}); return; }

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'garak-mac-'))), DATA = path.join(TMP, 'data'), HELP = path.join(TMP, 'help'), BUNDLE = process.env.GARAK_APP.replace(/\/Contents\/MacOS\/.*$/, '');
const sleep = ms => new Promise(r => setTimeout(r, ms)), facts = [], fact = (k, v) => { facts.push(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`); if (process.env.GARAK_SHOTS) fs.writeFileSync(path.join(process.env.GARAK_SHOTS, 'facts.txt'), facts.join('\n') + '\n'); };
const osa = (...lines) => execFileSync('/usr/bin/osascript', lines.flatMap(l => ['-e', l]), { encoding: 'utf8', timeout: 45000 }).trim(), help = (...a) => { const r = spawnSync(HELP, a.map(String), { encoding: 'utf8', timeout: 45000 }); if (r.status) throw new Error(`도우미 ${a[0]}: ${r.stdout || r.stderr || r.signal}`); return r.stdout.trim(); };
const using = m => m.length ? ` using {${m.map(k => k + ' down').join(', ')}}` : '', CMD = 'command', SHIFT = 'shift', ALT = 'option';
let D; const js = (...a) => D.js(...a);
/** 앱을 맨 앞으로 부른다 */
const front = async (T = D) => { await T.app.evaluate(({ app, BrowserWindow }) => { app.focus({ steal: true }); BrowserWindow.getAllWindows()[0]?.focus(); }); await sleep(450); };
/** 진짜 키보드 신호. 글자는 hit, 키 번호는 code */
const hit = async (k, ...m) => { osa(`tell application "System Events" to keystroke "${k}"${using(m)}`); await sleep(350); }, code = async (n, ...m) => { osa(`tell application "System Events" to key code ${n}${using(m)}`); await sleep(350); };
/** 새 곡을 연다. 'band'는 연주자가 있는 곡 */
const fresh = async (kind = 'none', o = {}) => { for (let i = 0; i < 4 && (await dialogs()).length; i++) await D.key('Escape'); await js(async ([kind, o]) => { const m = await import('/app/ui/dialogs.js'); if (app.doc) app.doc.savedAt = app.doc.history[app.doc.hi]; await m.build(app, kind, { name: '시험', ...o }); if (app.chatOpen) app.closeChat(); for (const [k, v] of Object.entries({ bottom: '', library: false, sideR: '', view: 'tracks', global: false })) app.setPref(k, v); document.activeElement?.blur?.(); }, [kind, o]); await sleep(250); };
const dialogs = () => js(() => [...document.querySelectorAll('.dlgwrap')].map(d => d.textContent.slice(0, 60))), track = n => js(n => { const t = app.P.tracks.find(t => t.name === n); return t && JSON.parse(JSON.stringify(t)); }, n), names = () => js(() => app.P.tracks.filter(t => !['bus', 'master'].includes(t.kind)).map(t => t.name));
const bring = async (...f) => { await D.answer('open', f); await js(() => app.audio.seek(0)); await js(() => app.importDialog()); await sleep(200); }, got = (id, p) => js(([id, p]) => app.run(id, p, { quiet: true }), [id, p]);

/** 진짜 마우스로 누른다. 자리는 창 안의 좌표다. 시험용 맥은 화면이 창보다 좁아서, 누를 곳이 화면 안에 오도록 창을 옆으로 민다 */
const where = async ([x, y], T = D) => {
  const b = await T.app.evaluate(({ BrowserWindow, screen }, x) => { const w = BrowserWindow.getAllWindows()[0], d = screen.getPrimaryDisplay().workArea, r = w.getBounds(), X = Math.round(Math.min(d.x, Math.max(d.x + d.width - r.width, d.x + d.width / 2 - x))); if (r.x !== X) w.setPosition(X, r.y); return w.getContentBounds(); }, x);
  await sleep(250); return [b.x + x, b.y + y];
}, real = async (at, { T = D, times = 1 } = {}) => { const over = help('mouse', ...await where(at, T), times); await sleep(250); return over; }, middle = (sel, n = 0) => js(([s, n]) => { const r = document.querySelectorAll(s)[n].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, [sel, n]), press = async (sel, n) => real(await middle(sel, n)), twice = async (sel, n) => real(await middle(sel, n), { times: 2 });

guard(test, 280); test.before(async () => { execFileSync('/usr/bin/swiftc', ['-O', path.join(__dirname, 'mac-help.swift'), '-o', HELP], { stdio: 'pipe', timeout: 240000 }); D = await driver(); await D.launch(DATA); await front(); }, { timeout: 300000 });
test.after(async () => { try { help('input', 'com.apple.keylayout.ABC'); } catch { /* 이미 영문 */ } await D?.end(); await D?.sweep(TMP); });

test('파인더에서 켜도 Claude Code와 Codex를 찾는다', () => {
  // 파인더에서 켠 앱은 터미널의 PATH를 모른다. 하나는 공식 설치 자리에, 하나는 .zshrc만 아는 자리에 두고 찾게 한다(빈 홈 폴더를 쓴다)
  const home = path.join(TMP, 'home'), mine = path.join(home, '내 도구/bin'), put = (d, n, text) => { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, n), text, { mode: 0o755 }); return path.join(d, n); };
  const claude = put(path.join(home, '.local/bin'), 'claude', '#!/bin/bash\n[ "$1" = auth ] && echo \'{"loggedIn":true,"subscriptionType":"pro"}\' || echo "9.8.7 (Claude Code)"\n'); put(mine, 'runner', '#!/bin/bash\necho "codex 1.2.3"\n'); const codex = put(mine, 'codex', '#!/usr/bin/env runner\n'); fs.writeFileSync(path.join(home, '.zshrc'), `export PATH="${mine}:$PATH"\n`);
  const main = path.join(BUNDLE, 'Contents/Resources/app/main/ai/'), code = `const { find, quick } = require(${JSON.stringify(main + 'find.js')}), { ClaudeCli } = require(${JSON.stringify(main + 'claude-cli.js')}); (async () => { const c = await find('codex'); console.log(JSON.stringify([await ClaudeCli.status(), c, c && await quick(c, ['--version'])])); })()`;
  const r = spawnSync(process.env.GARAK_APP, ['-e', code], { encoding: 'utf8', timeout: 60000, env: { HOME: home, USER: os.userInfo().username, SHELL: '/bin/zsh', PATH: '/usr/bin:/bin:/usr/sbin:/sbin', TMPDIR: os.tmpdir(), ELECTRON_RUN_AS_NODE: '1' } }), line = r.stdout.trim().split('\n').at(-1); fact('찾은 프로그램', line || r.stderr.slice(0, 300));
  const [c, x, v] = JSON.parse(line); assert.deepEqual([c.found, c.file, c.version, c.signedIn, c.plan], [true, claude, '9.8.7', true, 'pro']); assert.equal(x, codex); assert.match(v.out, /codex 1\.2\.3/, JSON.stringify(v));
});

test('소리 장치와 처리 속도', async () => {
  await fresh('band'); fact('소리 장치', await js(() => { const c = app.audio.ctx; return c ? [c.state, c.sampleRate, +(c.baseLatency * 1000).toFixed(1), +(c.outputLatency * 1000).toFixed(1)] : '아직 켜지 않음'; })); await front(); await code(49); await D.until(() => app.audio.playing && app.audio.beat > 1); fact('재생 중 장치', await js(() => { const c = app.audio.ctx; return [c.state, c.sampleRate, 'base ms ' + (c.baseLatency * 1000).toFixed(1), 'out ms ' + (c.outputLatency * 1000).toFixed(1)]; })); await code(49); assert.equal(await js(() => app.audio.playing), false, '스페이스로 멈춘다');
  const f = path.join(TMP, '속도.wav'); await D.answer('save', [f]); const sec = await js(() => app.map.sec(app.P.tracks.flatMap(t => t.regions).reduce((a, r) => Math.max(a, r.b + (r.lp || r.len)), 0))), t = Date.now(); await js(() => app.dlg('export')); await sleep(300); await D.page.locator('.dlg .btn.pri').click(); await D.until(() => [...document.querySelectorAll('.toast')].some(t => /내보냈습니다/.test(t.textContent)), null, 90000); fact('곡 길이(초)와 WAV로 내보내는 데 걸린 시간(초)', [+sec.toFixed(1), +((Date.now() - t) / 1000).toFixed(1)]); assert.ok(fs.statSync(path.join(TMP, '속도.mp3')).size > 1e5, '확장자를 형식에 맞춘다');
});

test('맥의 변환기로 여러 형식을 읽고 쓴다', async () => {
  await fresh(); const w = S.file(path.join(TMP, '원본.wav'), S.tune([[60, 1], [64, 1], [67, 1]])), made = []; for (const [n, a] of [['애플 AAC.m4a', ['-f', 'm4af', '-d', 'aac']], ['무손실.m4a', ['-f', 'm4af', '-d', 'alac']], ['에이아이프.aiff', ['-f', 'AIFF', '-d', 'BEI16']], ['코어.caf', ['-f', 'caff', '-d', 'LEI24']]]) { const f = path.join(TMP, n); execFileSync('/usr/bin/afconvert', [...a, w, f]); made.push(f); }
  await bring(...made); await D.until(() => app.P.tracks.filter(t => t.kind === 'audio' && t.regions.length).length === 4); const L = await js(() => app.P.tracks.filter(t => t.kind === 'audio').map(t => { const r = t.regions[0], ch = app.assets.raw(r.a); return [t.name, +(ch[0].length / 48000).toFixed(2), +Math.max(...ch[0].subarray(0, 48000)).toFixed(2)]; })); fact('가져온 형식', L); for (const x of L) { assert.ok(Math.abs(x[1] - 3) < .12, x.join()); assert.ok(x[2] > .1, x.join()); }
  for (const fmt of ['m4a', 'alac', 'aiff']) { const n = await js(async fmt => { const m = await import('/app/dsp/files.js'), x = new Float32Array(48000).map((_, i) => Math.sin(i * .05) * .5), b = await garak.encode(fmt, new Uint8Array(m.wav([x, x], 48000, 24))); return b.length ?? b.byteLength; }, fmt); fact('내보낸 형식 ' + fmt, n); assert.ok(n > 2000, fmt); }
});

test('사람 목소리를 반주에서 나눈다', async t => {
  // 맥에 든 목소리로 말소리를 만들고, 정답을 아는 반주와 섞은 뒤 얼마나 되찾는지 잰다. 노래가 아니라 말소리라서 실제 곡과는 다르다
  const v = path.join(TMP, 'v.aiff'), voices = execFileSync('/usr/bin/say', ['-v', '?'], { encoding: 'utf8' }), ko = /^Yuna/m.test(voices); execFileSync('/usr/bin/say', [...(ko ? ['-v', 'Yuna'] : []), '-r', '165', '-o', v, ko ? '바람이 부는 저녁 강가에 앉아 오래된 노래를 천천히 불러 봅니다. 불빛이 물 위에 길게 번지고 나는 다음 가사를 떠올립니다.' : 'On a windy evening by the river I sit and slowly sing an old song. The lights stretch across the water and I try to remember the next line.']); const vw = path.join(TMP, 'v.wav'); execFileSync('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@44100', '-c', '1', v, vw]);
  const b = fs.readFileSync(vw); let o = 12; while (b.toString('latin1', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4) + (b.readUInt32LE(o + 4) & 1); const n = Math.min(b.readUInt32LE(o + 4) / 2, 44100 * 14), x = new Float32Array(n); let e = 0; for (let i = 0; i < n; i++) { x[i] = b.readInt16LE(o + 8 + i * 2) / 32768; e += x[i] ** 2; } if (e / n < 1e-6) { t.skip('이 맥에는 목소리가 없다'); return; }
  const band = new Float32Array(n), add = (y, g) => { for (let i = 0; i < n; i++) band[i] += (y[i % y.length] || 0) * g; }; add(S.beat(100, 6), .5); for (const p of [48, 55, 60, 64]) add(S.tune([[p, 2.4], [p + 5, 2.4], [p + 7, 2.4], [p, 2.4]]), .35); let eb = 0; for (const s of band) eb += s * s; const g = Math.sqrt(e / eb), mix = x.map((s, i) => (s + band[i] * g) * .5);
  await fresh(); await bring(S.file(path.join(TMP, '목소리만.wav'), x.map(s => s * .5)), S.file(path.join(TMP, '섞은 것.wav'), mix)); await D.until(() => app.P.tracks.filter(t => t.kind === 'audio').length === 2); const t0 = Date.now(); await got('audio.stems', { region: (await track('섞은 것')).regions[0].id, parts: '2' }); const took = (Date.now() - t0) / 1000;
  // 되찾은 소리에서 정답과 닮은 부분과 나머지의 비(dB). 섞은 그대로는 0dB 근처다
  const r = await js(() => { const ch = n => app.assets.raw(app.P.tracks.find(t => t.name === n).regions[0].a)[0], ref = ch('목소리만'), sdr = y => { let a = 0, b = 0, c = 0; const n = Math.min(ref.length, y.length); for (let i = 0; i < n; i++) { a += ref[i] * y[i]; b += ref[i] ** 2; c += y[i] ** 2; } const k = a * a / b; return +(10 * Math.log10(k / Math.max(1e-12, c - k))).toFixed(1); }; return { 섞은것: sdr(ch('섞은 것')), 나눈목소리: sdr(ch('목소리')) }; }); fact('목소리 나누기(정답 대비 dB)', { ...r, 목소리: ko ? 'Yuna' : '기본', 길이: +(n / 44100).toFixed(1), 걸린초: +took.toFixed(1) }); assert.ok(r.나눈목소리 > r.섞은것 + 5, JSON.stringify(r));
});

test('진짜 키보드: 단축키가 한 번씩만 듣는다', async () => {
  await fresh('band'); await front(); const n = () => js(() => app.P.tracks.length), a = await n(); await hit('s', CMD, ALT); assert.equal(await n(), a + 1, '⌥⌘S'); await hit('d', CMD); assert.equal(await n(), a + 2, '⌘D'); await hit('z', CMD); assert.equal(await n(), a + 1, '⌘Z'); await hit('z', CMD, SHIFT); assert.equal(await n(), a + 2, '⇧⌘Z'); const pref = k => js(k => app.prefs[k], k);
  await hit('x'); assert.equal(await pref('bottom'), 'mixer', 'X'); await hit('x'); assert.equal(await pref('bottom'), ''); await hit('b'); assert.equal(await pref('bottom'), 'smart', 'B'); await hit('b'); const y = await pref('library'); await hit('y'); assert.equal(await pref('library'), !y, 'Y'); await hit('y'); const c = await js(() => app.P.cycle.on); await hit('c'); assert.equal(await js(() => app.P.cycle.on), !c, 'C');
  await hit(',', CMD); assert.equal((await dialogs()).length, 1, '⌘,'); await code(53); assert.equal((await dialogs()).length, 0, 'esc'); await hit('p', CMD, SHIFT); assert.ok(await js(() => !!document.querySelector('.pal')), '⇧⌘P'); await code(53); for (const [k, w] of [[18, 'claude'], [19, 'gpt']]) { await code(k, CMD, ALT); assert.deepEqual(await js(() => [app.chatOpen, app.chatWho]), [true, w]); } await code(19, CMD, ALT); assert.equal(await js(() => app.chatOpen), false);
});

test('진짜 키보드로 건반을 친다', async () => {
  await fresh(); await D.run('track.new', { kind: 'inst', patch: '스튜디오 그랜드', name: '손' }); await front(); await hit('k', CMD); assert.equal(await js(() => !!app.typing?.on), true, '⌘K'); await js(() => { window.seen = []; const f = app.audio.note.bind(app.audio); app.audio.note = (on, n, v) => { seen.push([on, n]); return f(on, n, v); }; }); help('keys', '0+ 2+ 5+ 0- 2- 5-'); await sleep(300); const N = await js(() => seen); fact('친 음', N); assert.equal(N.filter(x => x[0]).length, 3); assert.equal(N.filter(x => !x[0]).length, 3); assert.equal(N[2][1] - N[0][1], 7, 'A와 G는 다섯 음 사이'); await hit('k', CMD); await js(() => { delete app.audio.note; });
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
/** 눈금자의 구간 이름을 두 번 눌러 여는 칸과 트랙 이름 칸 */
const LANE = '.rul', lane = async (T = D) => { const [x, y] = await T.js(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + 20, r.y + 34 + 10]; }, LANE); await T.page.mouse.dblclick(x, y); await T.page.locator('.gpop input').waitFor(); await sleep(300); }, name = async (T = D, n = 0) => { await T.page.locator('.th .nm').nth(n).dblclick(); await T.page.locator('.inl').waitFor(); await sleep(300); };

/** 맥을 느리게 만든다. rate는 화면 쪽만 그만큼 느리게, load는 다른 프로그램이 계산을 차지하게, stall은 앱의 본체가 가끔 0.15초씩 멈추게 한다. 돌려주는 함수를 부르면 풀린다 */
const strain = async (T, { rate, load, stall }) => {
  const busy = load ? Array.from({ length: os.cpus().length * 2 }, () => spawn('/usr/bin/yes', [], { stdio: 'ignore' })) : [], cdp = rate && await T.page.context().newCDPSession(T.page); await cdp?.send('Emulation.setCPUThrottlingRate', { rate });
  if (stall) await T.app.evaluate(() => { global.stall = setInterval(() => { const t = Date.now() + 150; while (Date.now() < t); }, 400); });
  return async () => { for (const p of busy) p.kill('SIGKILL'); await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 1 }); if (stall) await T.app.evaluate(() => clearInterval(global.stall)); };
};
/** 맥이 처음 보는 앱을 띄우고 첫 낱말을 친다. 입력기는 앱마다 따로 기억하므로, 앱을 다른 이름표로 베껴 띄우면 맥을 막 켠 때와 같아진다. hard는 맥을 느리게 만드는 방법, gap은 신호 사이(ms)다.
    베낀 앱은 이름도 다르게 준다. 같은 이름이면 키체인의 같은 칸을 쓰는데, 서명이 다른 앱이 그 칸을 열면 맥이 암호를 묻는 창을 띄우고 앱을 멈춘다 */
let copies = 0; const firstWord = async (k, word, { gap, ...hard } = {}) => {
  const i = copies++, to = path.join(TMP, `베낀 가락 ${i}.app`), GARAK_NAME = '가락 시험 ' + i, T = await driver(), run = (bin, ...a) => execFileSync(bin, a, { stdio: 'pipe', timeout: 120000 }); let got, seen = '', ease, early, missing;
  run('/bin/cp', '-Rc', BUNDLE, to); run('/usr/bin/plutil', '-replace', 'CFBundleIdentifier', '-string', `local.garak.test${i}x${Date.now()}`, path.join(to, 'Contents/Info.plist')); run('/usr/bin/codesign', '--force', '--sign', '-', to);
  // 느린 맥에서는 글쇠가 늦게 처리된다. 누른 글쇠가 모두 화면에 오고 글이 더 바뀌지 않을 때까지 기다린다. 글만 보면 글쇠 사이가 벌어진 때를 다 친 것으로 본다.
  // early는 글만 보았으면 일찍 읽었을 글, missing은 10초가 지나도 오지 않은 글쇠 수다. 둘 다 기록에 남긴다
  const value = () => T.js(() => document.activeElement?.value ?? ''), heard = () => T.js(() => said.filter(x => x.startsWith('keydown/')).length), still = async () => { for (let n = 0, was; n < 40; n++) { const v = await value(); if (v === was) return v; was = v; await sleep(hard.rate || hard.load || hard.stall ? 500 : 150); } };
  const put = async s => {
    ease ||= await strain(T, hard); const keys = taps(s), all = await heard() + keys.split(' ').filter(k => k.endsWith('+')).length; help('keys', (gap ? `%${gap} ` : '') + keys);
    const was = await still(); let left; for (let n = 0; n < 40 && (left = all - await heard()) > 0; n++) await sleep(250); if (left > 0) missing = left; if (await still() !== was) early = was; seen ||= await brief(T);
  };
  try {
    await T.launch(path.join(TMP, '베낀 자료 ' + i), { exe: path.join(to, 'Contents/MacOS/Garak'), env: { GARAK_NAME } }); await front(T); await T.js(async () => { const m = await import('/app/ui/dialogs.js'); await m.build(app, 'none', { name: '시험' }); app.setPref('global', true); }); await T.run('track.new', { kind: 'inst', patch: '스튜디오 그랜드', name: '하나' }); await T.run('song.marker', { at: 0, name: '옛 이름' }); await T.run('region.new', { track: '하나', at: 0, len: 4 }); await T.js(() => document.activeElement?.blur?.()); await sleep(600); await listen(T);
    if (k.startsWith('구간')) { await lane(T); await put(word); await type(ENTER); await sleep(250); got = await T.js(() => app.P.markers[0].name); }
    else if (k.startsWith('조각')) { await T.js(() => { const r = app.P.tracks[0].regions[0]; app.run('region.set', { regions: [r.id], name: '옛 조각' }); app.sel.regions = [r.id]; app.sel.edit = r.id; app.emit('sel'); app.dlg('rename', { region: r.id }); }); await sleep(400); await put(word); await type(ENTER); await sleep(300); if (await T.js(() => !!document.querySelector('.dlgwrap'))) await type(ENTER); await sleep(250); got = await T.js(() => app.P.tracks[0].regions[0].name); }
    else if (k.startsWith('트랙')) { await name(T); await put(word); if (k.includes('바깥')) await real(await T.at(12, 0, .7), { T }); else await type(ENTER); await sleep(250); got = await T.js(() => app.P.tracks[0].name); }
    else { await T.keys(); await T.js(() => app.chat('claude', true)); await T.until(() => app.talks.claude.ready); await sleep(500); await T.page.locator('.cbox textarea').click(); await put(word); await put('123'); got = await T.page.locator('.cbox textarea').inputValue(); }
    console.log('처음 치는 한글', k, JSON.stringify({ gap, ...hard, early, missing }), JSON.stringify(got), got === word ? '' : '틀림', seen); if (got !== word) await hear(T, k); return got;
  } finally { await ease?.().catch(() => {}); await T.end(); spawnSync('/usr/bin/security', ['delete-generic-password', '-s', GARAK_NAME + ' Safe Storage']); }
};

test('처음 보는 앱에서 치는 첫 한글', { timeout: 280000 }, async t => {
  // 골라 둔 글 위에 치는 때, 받침이 둘인 글자, 한 글자만 치고 다른 곳을 누르는 때, 빈 칸을 하나씩 본다
  if (!await korean(t)) return; const got = {}, want = { '구간 이름': '한글', '구간 이름(겹받침)': '닭과 값', '조각 이름 대화상자': '한글', '트랙 이름(겹받침)': '닭과 값', '트랙 이름(한 글자 치고 바깥을 누름)': '별', 채팅: '닭과 값' };
  for (const k in want) got[k] = await firstWord(k, want[k]); fact('처음 치는 한글', got); told(); await front(); assert.deepEqual(got, want);
});

// 느린 맥에서는 입력기가 조합으로 넘어가는 때가 달라진다(hangul.js 2번). 여러 방법으로 느리게 만들고 쳐 본다. GARAK_FIRST로 횟수를 늘리면 드문 차례도 모을 수 있다. 모은 차례는 기록에 남는다
// GARAK_PICK으로 방법(hard), 칸(spot), 낱말(word)을 골라 한 가지만 많이 칠 수도 있다. 세 목록의 길이가 서로소이면 짝이 모두 나온다
const PICK = JSON.parse(process.env.GARAK_PICK || '{}'), HARD = PICK.hard || [{ rate: 6 }, { load: true }, { stall: true }, { gap: 35 }, { rate: 20 }, { load: true, gap: 35 }, { stall: true, gap: 35 }, { rate: 6, gap: 35 }, { rate: 40 }], SPOT = PICK.spot || ['트랙 이름', '구간 이름', '채팅', '조각 이름 대화상자'], WORD = PICK.word || ['닭과 값', '안녕하세요 한글을 적습니다', '가나다', '한글', '2026년', '빨강', '3월'], FIRST = Number(process.env.GARAK_FIRST || 3);
for (let n = 0; n < FIRST; n += 6) test(`느린 맥에서 치는 첫 한글 ${n / 6 + 1}`, { timeout: 280000 }, async t => {
  if (!await korean(t)) return; const bad = []; for (let i = n; i < Math.min(FIRST, n + 6); i++) { const k = SPOT[i % SPOT.length], word = WORD[i % WORD.length], hard = HARD[i % HARD.length], got = await firstWord(k, word, hard); if (got !== word) bad.push([k, hard, word, got]); }
  fact(`느린 맥에서 치는 첫 한글 ${n / 6 + 1}`, bad.length ? bad : '모두 맞음'); told(); await front(); assert.deepEqual(bad, []);
});

test('한글을 치다가 다른 칸으로 옮겨 가 이어서 친다', { timeout: 280000 }, async t => {
  // 마지막 글자를 조합하던 중에 옮겨 간다. 입력기가 앞 칸의 일을 들고 오면 새 칸에서 글쇠 하나가 사라진다(hangul.js 3번). 결과는 나오는 대로 적는다
  if (!await korean(t)) return; await fresh(); for (const n of ['하나', '둘']) await D.run('track.new', { kind: 'inst', patch: '스튜디오 그랜드', name: n }); await js(() => app.setPref('global', true)); await D.keys(); await front(); const CL = '.aib.claude', BOX = '.cbox textarea', NM = '.th .nm', got = {}, none = () => {}, first = () => js(() => { app.talks.claude.link = null; }), open = async () => { await js(() => app.chat('claude', true)); await D.until(() => app.talks.claude.ready); await sleep(200); }, chat = async () => { await press(BOX); await sleep(200); };
  const lend = () => js(async () => { const t = performance.now(), ok = await garak.renew?.(); return [ok, Math.round(performance.now() - t)]; }), made = await D.app.evaluate(({ webContents }) => webContents.getAllWebContents().length), took = [await lend(), await lend(), await lend()]; assert.equal(made, 2, '빈 화면을 미리 만들어 둔다'); fact('입력기를 새로 시작시키는 데 걸린 시간(ms)', took);
  const box = () => js(() => document.querySelector('.cbox textarea')?.value ?? ''), nth = i => async () => (await names())[i], mark = () => js(() => app.P.markers[0].name), ready = () => D.until(() => app.talks.claude.ready && document.activeElement?.matches('.cbox textarea'), null, 2500).catch(() => {});
  // 이름: [준비, 처음 쓸 칸, 옮겨 가기, 처음 칸에 남을 글, 옮겨 간 칸에 남을 글]
  const go = {
    '단추(처음 열 때)': [first, name, async () => { await press(CL); await ready(); }, [nth(0), '닭과 값'], [box, '안녕']], 단추: [none, name, async () => { await press(CL); await ready(); }, [nth(0), '닭과 값'], [box, '안녕']], '열린 칸': [open, name, () => press(BOX), [nth(0), '닭과 값'], [box, '안녕']],
    '같은 칸의 맨 앞': [open, chat, async () => { const [x, y] = await js(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y + r.height / 2]; }, BOX); return real([x + 5, y]); }, [box, '안녕닭과 값']], '낱말을 두 번 눌러 고르고 새로 쓴다': [open, chat, async () => { const at = await js(s => { const e = document.querySelector(s), r = e.getBoundingClientRect(), c = getComputedStyle(e); return [r.x + parseFloat(c.paddingLeft) + parseFloat(c.fontSize), r.y + r.height / 2]; }, BOX); return real(at, { times: 2 }); }, [box, '안녕 값']], '구간 이름에서 채팅으로(칸이 사라짐)': [open, lane, () => press(BOX), [mark, '옛 이름'], [box, '안녕']],
    '채팅에서 트랙 이름으로': [open, chat, () => twice(NM, 0), [box, '닭과 값'], [nth(0), '안녕']], '다른 트랙 이름으로': [none, name, () => twice(NM, 1), [nth(0), '닭과 값'], [nth(1), '안녕']], '트랙 화면을 누르고 채팅으로': [open, name, async () => { await real(await D.at(12, 1, .7)); return press(BOX); }, [nth(0), '닭과 값'], [box, '안녕']],
    '단축키(처음 열 때)': [first, name, async () => { help('keys', '55+ 58+ 18+ 18- 58- 55-'); await ready(); }, [nth(0), '닭과 값'], [box, '안녕']], '모두 고르고(⌘A) 새로 쓴다': [none, name, () => help('keys', '55+ 0+ 0- 55-'), [nth(0), '안녕']], '다른 앱에 다녀옴': [none, name, async () => { await press(CL); execFileSync('/usr/bin/open', ['-a', 'Finder']); await sleep(900); await front(); }, [nth(0), '닭과 값'], [box, '안녕']],
  };
  for (const k in go) {
    const [prep, start, act, ...ends] = go[k]; await js(() => { if (app.chatOpen) app.closeChat(); const T = app.P.tracks; app.run('track.set', { track: T[0].id, name: '하나' }); app.run('track.set', { track: T[1].id, name: '둘' }); app.run('song.marker', { at: 0, name: '옛 이름' }); document.activeElement?.blur?.(); }); await prep(); await sleep(250); await start(); await type('닭과 값'); await sleep(200); await listen(D); const over = await act(); await sleep(300);
    await type('안녕'); await type('123'); if (await js(() => document.activeElement?.matches('.inl'))) await type(ENTER); await sleep(200); const now = []; for (const [f] of ends) now.push(await f()); const ok = ends.every((e, i) => e[1] === now[i]); got[k] = ok ? '맞음' : [now, over]; console.log('옮겨 가기', k, JSON.stringify(got[k])); if (!ok) await hear(D, k);
    await js(() => { const b = document.querySelector('.cbox textarea'); if (b) b.value = ''; app.talks.claude.draft = ''; }); }
  // 누르고 얼마 만에 쳐도 되는지 잰다. 초점이 빈 화면에 가 있는 동안 친 글쇠는 사라진다. 빠르기는 맥마다 다르므로 적기만 한다
  const soon = {}; for (const ms of [40, 80, 150, 300]) { await js(() => { if (app.chatOpen) app.closeChat(); document.activeElement?.blur?.(); }); await open(); await name(); await type('닭과 값'); await sleep(200); help('keys', `@${await where(await middle(BOX))} ~${ms} ${taps('안녕')}`); await sleep(350); await type('123'); soon[ms] = await js(() => { const b = document.querySelector('.cbox textarea'), v = b.value; b.value = app.talks.claude.draft = ''; return v; }); }
  fact('누르고 이만큼(ms) 뒤에 바로 친 글', soon); fact('조합하다가 다른 칸으로', got); told(); await js(() => { if (app.chatOpen) app.closeChat(); app.setPref('global', false); }); assert.deepEqual(Object.entries(got).filter(([, v]) => v !== '맞음'), []); assert.ok(took.every(x => x[0]), '초점을 빌려주지 못했다 ' + JSON.stringify(took));
});

test('한글 입력기: 단축키, 트랙 이름, 채팅, 명령 찾기', async t => {
  if (!await korean(t)) return; await fresh(); await D.run('track.new', { kind: 'inst', patch: '스튜디오 그랜드', name: '하나' }); await sleep(200); await front(); await type('7'); assert.equal(await js(() => app.prefs.bottom), 'mixer', '한글 상태의 X'); await type('7');
  // 앱을 처음 켜고 치는 첫 한글이다. 어긋나면 입력기가 보낸 것을 차례대로 남겨 원인을 찾는다
  await js(() => { window.said = []; for (const k of ['keydown', 'beforeinput', 'input', 'compositionstart', 'compositionupdate', 'compositionend']) addEventListener(k, e => said.push([k.replace('composition', 'c-'), e.key || e.data || '', e.inputType || '', e.target.value ?? '', e.target.selectionStart ?? ''].join('/')), { capture: true, passive: true }); });
  const got = []; for (let i = 0; i < 2; i++) { await D.page.locator('.th .nm').first().dblclick(); await sleep(300); await type(['한글', '안녕'][i]); await type(ENTER); await sleep(250); got.push((await names())[0]); } fact('트랙 이름', got); if (got[0] !== '한글') (await js(() => said.join(' '))).match(/.{1,400}/gs).slice(0, 6).forEach((x, i) => fact('입력기가 보낸 것 ' + i, x));
  await D.keys(); await D.key('Meta+Alt+Digit1'); await D.wait(900); await front(); const box = D.page.locator('.cbox textarea'), sent = [], want = ['안녕', '한글', '안녕하세요 한글을 적습니다']; await box.click();
  for (const w of want) { const n = await js(() => app.talks.claude.items.length); await type(w); fact('채팅 칸', await box.inputValue()); await type(ENTER); await D.answered('claude', n); sent.push(await js(n => app.talks.claude.items[n].text, n)); assert.equal(await box.inputValue(), '', '채팅 칸에 남은 글자'); } fact('보낸 말', sent); assert.deepEqual(sent, want); assert.deepEqual(got, ['한글', '안녕']);
  await js(() => { app.closeChat(); document.activeElement?.blur?.(); }); await code(35, CMD, SHIFT); await type('안녕'); assert.equal(await js(() => document.querySelector('.palq input')?.value), '안녕'); await type(ESC); if (await js(() => !!document.querySelector('.pal'))) await type(ESC);
});

test('화면 읽기 기능이 단추 이름을 읽는다', async t => {
  await fresh('band'); await js(() => app.setPref('bottom', 'mixer')); await sleep(400); const pid = await D.app.evaluate(({ app }) => { app.setAccessibilitySupportEnabled(true); return process.pid; }); await sleep(1500); let r; try { r = help('names', pid); } catch (e) { fact('화면 읽기', e.message); t.skip('권한 없음'); return; }
  const [n, L = ''] = r.split('\n'); fact('화면 읽기', n); fact('단추 이름', L.slice(0, 500)); assert.ok(+/단추 (\d+)/.exec(n)[1] > 40, n); assert.ok(L.includes('Claude') && L.includes('GPT'), L.slice(0, 300));
});

test('실제 창을 찍는다', async () => {
  await js(async () => { app.doc && (app.doc.savedAt = app.doc.history[app.doc.hi]); await app.demo(); app.setPref('bottom', ''); app.setPref('library', true); }); await sleep(1200); await front(); const id = await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getMediaSourceId().split(':')[1]), f = path.join(process.env.GARAK_SHOTS || TMP, 'window.png'); execFileSync('/usr/sbin/screencapture', ['-x', '-o', '-l' + id, f]); assert.ok(fs.statSync(f).size > 20000);
});

test('저장하고, 켜 둔 앱으로 파일을 연다', async () => {
  await fresh('band'); const f = path.join(TMP, '열어 볼 곡.garak'), was = await names(); await D.answer('save', [f]); await front(); await hit('s', CMD); await D.until(() => app.doc.file && !app.doc.dirty); await fresh(); execFileSync('/usr/bin/open', ['-a', BUNDLE, f]); await D.until(() => app.doc?.name === '열어 볼 곡' || /열어 볼 곡/.test((app.doc?.file || '').normalize('NFC'))); assert.deepEqual(await names(), was);
});

test('끝내기를 취소하면 계속 쓰고, 창을 닫아도 메뉴가 듣는다', async () => {
  await fresh(); await D.run('track.new', { kind: 'inst', patch: '스튜디오 그랜드', name: '안 저장한 것' }); await front(); await hit('q', CMD); await sleep(600); assert.equal((await dialogs()).length, 1, '⌘Q 물음'); await code(53); await sleep(400); assert.equal((await dialogs()).length, 0); assert.ok((await names()).includes('안 저장한 것'));
  await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await sleep(600); await D.page.locator('.dlgwrap button', { hasText: '저장 안 함' }).click(); await sleep(1200); assert.equal(await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 0, '창이 닫히고 앱은 남는다');
  const pid = await D.app.evaluate(() => process.pid), next = D.app.waitForEvent('window', { timeout: 20000 }); osa(`tell application "System Events" to tell (first process whose unix id is ${pid})`, 'set frontmost to true', 'click menu item "새 프로젝트…" of menu 1 of menu bar item "파일" of menu bar 1', 'end tell'); await D.attach(await next); await sleep(700); const d = await dialogs(); assert.equal(d.length, 1, JSON.stringify(d)); await D.key('Escape');
});

test('API 키가 껐다 켜도 남는다', async () => {
  await js(() => garak.ai.ask('setKey', 'claude', 'sk-ant-test-0123456789')); const f = path.join(DATA, 'ai', 'keys.json'), raw = fs.readFileSync(f, 'utf8'); assert.ok(!raw.includes('sk-ant') && !raw.includes('6789'), '키가 그대로 적혀 있다'); assert.equal(fs.statSync(f).mode & 0o77, 0); await D.quit(); await sleep(1200); await D.launch(DATA); const key = () => js(async () => (await garak.ai.ask('status', 'claude')).key); assert.equal(await key(), '저장됨', '상태만 볼 때는 키를 풀지 않는다'); await js(() => garak.ai.ask('models', 'claude', 'api')); fact('다시 켠 뒤 키', await key()); assert.equal(await key(), '…6789');
});

test('쓰는 동안 오류가 없었다', () => { assert.deepEqual(D.errors, []); });

test('앱이 꺼져 있을 때 파일로 켠다(평소 모드)', async () => {
  const f = path.join(TMP, '열어 볼 곡.garak'), rec = path.join(os.homedir(), 'Library/Application Support/Garak/recent.json'); await D.quit(); await sleep(1500); execFileSync('/usr/bin/open', ['-a', BUNDLE, f]); let ok = false; for (let i = 0; i < 40 && !ok; i++) { await sleep(500); try { ok = fs.readFileSync(rec, 'utf8').normalize('NFC').includes('열어 볼 곡'); } catch { /* 아직 */ } }
  if (process.env.GARAK_SHOTS) execFileSync('/usr/sbin/screencapture', ['-x', path.join(process.env.GARAK_SHOTS, 'screen.png')]);
  const again = spawnSync('/bin/bash', [path.join(__dirname, '../install.sh')], { encoding: 'utf8', env: { ...process.env, GARAK_NO_OPEN: '1' } }); assert.equal(again.status, 1, '켜져 있을 때는 다시 설치하지 않는다'); assert.match(again.stderr, /가락이 켜져 있습니다/); osa('tell application id "local.garak.app" to quit'); await sleep(2500); const left = spawnSync('/usr/bin/pgrep', ['-f', 'Garak.app/Contents/MacOS/Garak'], { encoding: 'utf8' }).stdout.trim(); assert.ok(ok, '최근 프로젝트에 없다'); assert.equal(left, '', '끝내기가 안 됐다');
});
