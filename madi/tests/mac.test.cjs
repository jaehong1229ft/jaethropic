// 맥에서만 다르게 움직이는 곳을 진짜 키보드 신호, 진짜 한글 입력기, 맥에 든 영상 변환기와 목소리로 확인한다. app.test.cjs를 먼저 통과해야 한다.
//
//   준비   npm i -g playwright, 그리고 Xcode 명령줄 도구(swiftc). 앱을 install.sh로 먼저 설치한다.
//          터미널에 '손쉬운 사용'과 '화면 기록' 권한이 있어야 키를 누르고 창을 찍을 수 있다.
//   실행   MADI_APP=/Applications/Madi.app/Contents/MacOS/Madi NODE_PATH=$(npm root -g) node --test --test-concurrency=1 tests/mac.test.cjs
//   주의   시험하는 동안 키보드와 마우스를 건드리지 않는다. 입력기가 바뀐다. 진짜 마이크는 시험하지 않는다(크롬의 가짜 마이크를 쓴다).
//          받아쓰기 모델 약 163MB를 한 번 내려받는다. 마지막 시험은 앱을 평소처럼 켜므로 내 보관함에 시험용 영상이 하나 남는다.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync, spawnSync } = require('node:child_process');
const { driver, guard, MAC } = require('./drive.cjs'), M = require('./media.cjs');
if (!MAC || !process.env.MADI_APP) { test('맥에서만 하는 시험', { skip: true }, () => {}); return; }

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'madi-mac-'))), DATA = path.join(TMP, 'data'), HELP = path.join(TMP, 'help'), BUNDLE = process.env.MADI_APP.replace(/\/Contents\/MacOS\/.*$/, ''), at = n => path.join(TMP, n);
const sleep = ms => new Promise(r => setTimeout(r, ms)), facts = [], fact = (k, v) => { facts.push(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`); if (process.env.MADI_SHOTS) fs.writeFileSync(path.join(process.env.MADI_SHOTS, 'facts.txt'), facts.join('\n') + '\n'); };
const osa = (...lines) => execFileSync('/usr/bin/osascript', lines.flatMap(l => ['-e', l]), { encoding: 'utf8', timeout: 45000 }).trim(), help = (...a) => { const r = spawnSync(HELP, a.map(String), { encoding: 'utf8', timeout: 45000 }); if (r.status) throw new Error(`도우미 ${a[0]}: ${r.stdout || r.stderr || r.signal}`); return r.stdout.trim(); };
let D, film, sound; const js = (...a) => D.js(...a), SEC = 705600000;
/** 앱을 맨 앞으로 부른다 */
const front = async () => { await D.app.evaluate(({ app, BrowserWindow }) => { app.focus({ steal: true }); BrowserWindow.getAllWindows()[0]?.focus(); }); await sleep(450); };
/** 진짜 키보드 신호. 글쇠 번호 앞에 함께 누를 키를 붙인다: 'cmd shift 6' */
const MOD = { cmd: 55, shift: 56, alt: 58, ctrl: 59 }, hit = async k => { const L = k.split(' ').map(x => MOD[x] ?? x); help('keys', [...L.map(x => x + '+'), ...L.reverse().map(x => x + '-')].join(' ')); await sleep(300); };
const K = { a: 0, s: 1, d: 2, f: 3, h: 4, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12, w: 13, e: 14, r: 15, t: 17, o: 31, i: 34, p: 35, l: 37, j: 38, k: 40, n: 45, m: 46, ',': 43, '[': 33, ']': 30, 9: 25, 0: 29, enter: 36, space: 49, del: 51, esc: 53, left: 123, right: 124, home: 115 }, tap = k => hit(k.split(' ').map(x => MOD[x] ? x : K[x]).join(' '));
const dialogs = () => js(() => [...document.querySelectorAll('.dlgwrap')].map(d => d.textContent.slice(0, 60))), ids = () => js(() => app.L.all.filter(e => !e.owner).map(e => e.it.id)), now = () => js(() => app.now / 705600000), count = () => js(() => app.L.all.length);
/** 새 프로젝트를 연다. 영상 클립을 차례로 놓아 둔다 */
const fresh = async (...clips) => { for (let i = 0; i < 4 && (await dialogs()).length; i++) await D.key('Escape'); await js(() => { if (app.chatOpen) app.closeChat(); app.player.on && app.halt(); app.setPref('fx', ''); }); await D.run('project.new', { name: '시험', w: 1280, h: 720, fps: '30' }); for (const c of clips) await D.run('edit.append', { clips: [c] }); await js(() => { app.pick({ items: [], clips: [], range: null }); app.goto(0); app.tl?.fit(); app.setFocus('tl'); document.activeElement?.blur?.(); }); await sleep(250); };
/** sec초 동안 재생하며 보인 프레임과 건너뛴 프레임을 센다 */
const watch = async (sec, t = 0) => { await js(t => { app.goto(t); window.seen = []; window.unsee?.(); window.unsee = app.player.listen('time', m => seen.push([performance.now(), m.t / app.S.fd, m.drops])); return app.player.play({ t }); }, t); await sleep(sec * 1000); return js(() => { app.halt(); unsee(); const n = seen.length; return n < 2 ? { 초당: 0 } : { 초당: +((n - 1) / (seen[n - 1][0] - seen[0][0]) * 1000).toFixed(1), 건너뜀: seen[n - 1][2] }; }); };
const run = (bin, ...a) => execFileSync(bin, a, { stdio: 'pipe', timeout: 240000 });

guard(test, 240); test.before(async () => {
  execFileSync('/usr/bin/swiftc', ['-O', path.join(__dirname, 'mac-help.swift'), '-o', HELP], { stdio: 'pipe', timeout: 240000 }); D = await driver(); await D.launch(DATA); [sound] = await D.media(M.wav(at('박자.wav'), M.beat(120, 6)));
  const ms = await M.film(D, at('산책.mp4'), { sec: 4, w: 1280, h: 720, sound }); fact('720p 4초를 H.264로 내보내는 데 걸린 시간(초)', +(ms / 1000).toFixed(1)); [film] = await D.media(at('산책.mp4')); await front();
}, { timeout: 420000 });
test.after(async () => { try { help('input', 'com.apple.keylayout.ABC'); } catch { /* 이미 영문 */ } await D?.end(); await D?.sweep(TMP); });

test('파인더에서 켜도 Claude Code와 Codex를 찾는다', () => {
  // 파인더에서 켠 앱은 터미널의 PATH를 모른다. 하나는 공식 설치 자리에, 하나는 .zshrc만 아는 자리에 두고 찾게 한다(빈 홈 폴더를 쓴다)
  const home = at('home'), mine = path.join(home, '내 도구/bin'), put = (d, n, text) => { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, n), text, { mode: 0o755 }); return path.join(d, n); };
  const claude = put(path.join(home, '.local/bin'), 'claude', '#!/bin/bash\n[ "$1" = auth ] && echo \'{"loggedIn":true,"subscriptionType":"pro"}\' || echo "9.8.7 (Claude Code)"\n'); put(mine, 'runner', '#!/bin/bash\necho "codex 1.2.3"\n'); const codex = put(mine, 'codex', '#!/usr/bin/env runner\n'); fs.writeFileSync(path.join(home, '.zshrc'), `export PATH="${mine}:$PATH"\n`);
  const main = path.join(BUNDLE, 'Contents/Resources/app/main/ai/'), code = `const { find, quick } = require(${JSON.stringify(main + 'find.js')}), { ClaudeCli } = require(${JSON.stringify(main + 'claude-cli.js')}); (async () => { const c = await find('codex'); console.log(JSON.stringify([await ClaudeCli.status(), c, c && await quick(c, ['--version'])])); })()`;
  const r = spawnSync(process.env.MADI_APP, ['-e', code], { encoding: 'utf8', timeout: 60000, env: { HOME: home, USER: os.userInfo().username, SHELL: '/bin/zsh', PATH: '/usr/bin:/bin:/usr/sbin:/sbin', TMPDIR: os.tmpdir(), ELECTRON_RUN_AS_NODE: '1' } }), line = r.stdout.trim().split('\n').at(-1); fact('찾은 프로그램', line || r.stderr.slice(0, 300));
  const [c, x, v] = JSON.parse(line); assert.deepEqual([c.found, c.file, c.version, c.signedIn, c.plan], [true, claude, '9.8.7', true, 'pro']); assert.equal(x, codex); assert.match(v.out, /codex 1\.2\.3/, JSON.stringify(v));
});

test('이 맥이 다루는 압축 방식', async () => {
  const r = await js(async () => { const B = await import('/app/vendor/mediabunny.mjs'), o = { 화면장치: '' }; try { const g = new OffscreenCanvas(1, 1).getContext('webgl2'), x = g.getExtension('WEBGL_debug_renderer_info'); o.화면장치 = g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER); } catch (e) { o.화면장치 = e.message; } for (const c of ['avc', 'hevc', 'av1']) for (const [w, h] of [[1920, 1080], [3840, 2160]]) o[`${c} ${h} 만들기`] = await B.canEncodeVideo(c, { width: w, height: h, bitrate: w * h * 6 }); o['aac 만들기'] = await B.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 256000 }); for (const [n, c] of [['hevc 8비트', 'hvc1.1.6.L153.B0'], ['hevc 10비트', 'hvc1.2.4.L153.B0'], ['prores', 'apch'], ['avc', 'avc1.640033']]) for (const hw of ['prefer-hardware', 'no-preference']) o[`${n} 읽기 ${hw === 'no-preference' ? '아무거나' : '전용 장치'}`] = await VideoDecoder.isConfigSupported({ codec: c, codedWidth: 1920, codedHeight: 1080, hardwareAcceleration: hw }).then(x => x.supported, () => false); return o; });
  fact('압축 방식', r); assert.equal(r['avc 1080 만들기'], true); assert.equal(r['aac 만들기'], true, '맥에 든 AAC 압축기를 쓴다');
});

test('모든 형식으로 내보내고 다시 읽으면 같은 화면이다', async () => {
  await fresh(film); await D.run('title.add', { kind: 'lower', text: '아침 산책', at: 1, dur: 2 }).catch(() => {}); const want = await M.pixels(D, .5), took = {}, off = {}, apple = {}, bad = [], base = M.mean(want);
  for (const [fmt, ext] of [['h264', 'mp4'], ['hevc', 'mp4'], ['mov', 'mov'], ['prores', 'mov'], ['m4a', 'm4a'], ['mp3', 'mp3'], ['wav', 'wav']]) {
    const f = at(`내보낸 ${fmt}.${ext}`); try { took[fmt] = +((await M.exportTo(D, f, { fmt })) / 1000).toFixed(1); } catch (e) { bad.push([fmt, e.message]); continue; } const [c] = await D.media(f), m = await js(c => { const m = app.lib.media[app.lib.clips[c].media]; return { sec: m.dur / 705600000, w: m.video?.w, h: m.video?.h, codec: m.video?.codec, a: m.audio?.codec, copy: !!m.proxy }; }, c); if (Math.abs(m.sec - 4) > .12) bad.push([fmt, '길이', m.sec]);
    if (m.w) { if (m.w !== 1280 || m.h !== 720) bad.push([fmt, '크기', m.w, m.h]); const T = []; for (const t of [0, 1, 2.5, 3.9]) T.push(+M.whenIs(await M.pixels(D, t, { view: { id: c } }), 4).toFixed(3)); const p = await M.pixels(D, .5, { view: { id: c } }), q = M.mean(p); off[fmt] = [...T, 'dRGB ' + q.map((v, i) => (v - base[i]).toFixed(1)).join('/')]; [0, 1, 2.5, 3.9].forEach((t, i) => { if (Math.abs(T[i] - t) > .034) bad.push([fmt, '시각', t, T[i]]); }); if (q.some((v, i) => Math.abs(v - base[i]) > 4)) bad.push([fmt, '색', q.map(v => +v.toFixed(1)), base.map(v => +v.toFixed(1))]); } if (m.w) try { const o = at('애플 ' + fmt), say = help('frame', f, .5, o), p = { d: fs.readFileSync(o), w: 160, h: 90 }, q = M.mean(p); apple[fmt] = [say, +M.whenIs(p, 4).toFixed(3), 'dRGB ' + q.map((v, i) => (v - base[i]).toFixed(1)).join('/')]; } catch (e) { apple[fmt] = e.message; } off[fmt + ' 정보'] = `${m.codec || ''} ${m.a || ''}${m.copy ? ' 읽을 사본을 만듦' : ''}`;
  }
  fact('애플의 해독기로 본 화면(색 공간, 0.5초여야 하는 시각, 색 차이)', apple);
  fact('내보내기에 걸린 시간(초)', took); fact('다시 읽은 화면', off); assert.deepEqual(bad, []);
});

test('내보낸 파일의 소리와 그림이 맞는다', async () => {
  // 2초에서 딱 소리가 나는 파일을 만들어 내보내고, 다시 읽은 자리를 세 가지로 잰다: 이 앱, 퀵타임 방식(AVFoundation), afconvert
  const x = new Float32Array(48000 * 4); for (let i = -400; i <= 400; i++) x[96000 + i] = .8 * Math.exp(-((i / 60) ** 2)) * Math.cos(2 * Math.PI * 1500 * i / 48000); const [c] = await D.media(M.wav(at('딱.wav'), x)); await fresh(film); await D.run('edit.connect', { clips: [c], at: 0 }); await D.run('sound.set', { items: await ids(), mute: true });
  const top = d => { let k = 0; for (let i = 1; i < d.length; i++) if (Math.abs(d[i]) > Math.abs(d[k])) k = i; return k / 48000; }, out = {}, bad = [];
  for (const [fmt, ext] of [['h264', 'mp4'], ['mov', 'mov'], ['prores', 'mov'], ['m4a', 'm4a'], ['mp3', 'mp3'], ['wav', 'wav']]) {
    const f = at(`딱 ${fmt}.${ext}`), w = at(`딱 ${fmt} 풀이.wav`); await M.exportTo(D, f, { fmt }); const [id] = await D.media(f), mine = await js(async id => { const m = app.lib.media[app.lib.clips[id].media], r = await app.scan.job('pcm', { m: m.id, a: 0, b: 4, rate: 48000 }); let k = 0; for (let i = 1; i < r.x.length; i++) if (Math.abs(r.x[i]) > Math.abs(r.x[k])) k = i; return [k / 48000, m.dur / 705600000]; }, id), qt = +help('sound', f).split(' ')[0];
    let af = null; try { run('/usr/bin/afconvert', '-f', 'WAVE', '-d', 'LEI16@48000', '-c', '1', f, w); const b = fs.readFileSync(w), o = b.indexOf('data') + 8; af = top(new Int16Array(b.buffer.slice(b.byteOffset + o, b.byteOffset + b.length - (b.length - o) % 2))); } catch { /* 영상 파일은 읽지 못할 수 있다 */ }
    out[fmt] = { '앱(ms)': +((mine[0] - 2) * 1000).toFixed(2), '퀵타임(ms)': +((qt - 2) * 1000).toFixed(2), 'afconvert(ms)': af == null ? null : +((af - 2) * 1000).toFixed(2), 길이: +mine[1].toFixed(4) }; if (Math.abs(mine[0] - 2) > .004) bad.push([fmt, '앱', mine[0]]); if (Math.abs(qt - 2) > .012) bad.push([fmt, '퀵타임', qt]); if (Math.abs(mine[1] - 4) > .002 && !['m4a', 'mp3'].includes(fmt)) bad.push([fmt, '길이', mine[1]]);
  }
  fact('2초에 낸 소리가 늦는 정도', out);
  if (bad.some(b => b[0] === 'prores')) { // 무엇이 길이를 늘리는지 가린다: 소리의 형식인지, 변환기인지
    const tries = {}; for (const [n, from, ...more] of [['h264', '딱 h264.mp4'], ['h264, 길이를 줌', '딱 h264.mp4', '--duration', '4'], ['mov', '딱 mov.mov']]) try { run('/usr/bin/avconvert', '--source', at(from), '--preset', 'PresetAppleProRes422LPCM', '--output', at(`길이 ${n}.mov`), '--replace', ...more); const [c] = await D.media(at(`길이 ${n}.mov`)); tries[n] = await js(c => app.lib.media[app.lib.clips[c].media].dur / 705600000, c); } catch (e) { tries[n] = String(e.stderr || e.message).trim().slice(-160); }
    fact('ProRes의 길이', tries); fact('변환기 설명', spawnSync('/usr/bin/avconvert', ['--help'], { encoding: 'utf8', timeout: 20000 }).stdout.replace(/\s+/g, ' ').slice(0, 1500));
  }
  assert.deepEqual(bad, []);
});

test('아이폰 방식의 HDR 영상', async () => {
  // 색 판의 색은 app.test.cjs가 본다. 여기서는 맥의 압축기가 만든 HDR 영상도 맞는지 보고, 전용 장치가 푼 화면이 GPU에 어떻게 올라가는지(8비트, 16비트, 2D 캔버스)와 그 시간을 적어 둔다
  const F = ['hlg', 'pq', 'hlg4k'].map(n => path.join(__dirname, 'files', n + '.mp4')); await D.media(...F);
  fact('전용 장치가 푼 HDR 화면', await js(async L => {
    const { MediaFile } = await import('/app/engine/media.js'), g = new OffscreenCanvas(1, 1).getContext('webgl2'), tex = g.createTexture(), out = {}; g.getExtension('EXT_color_buffer_float'); g.bindTexture(g.TEXTURE_2D, tex); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.bindFramebuffer(g.FRAMEBUFFER, g.createFramebuffer());
    for (const p of L) { const file = new MediaFile(p), fr = file.frames(), v = (await fr.at(.1)).toVideoFrame(), W = v.displayWidth, H = v.displayHeight, q = out[p.split('/').at(-1)] = { 정한방식: file.way, 모양: v.format, 표식: v.colorSpace.transfer }, row = f => Array.from({ length: 8 }, (_, k) => f(Math.round((k + .5) * W / 8), H >> 2));
      for (const [n, deep] of [['8비트', false], ['16비트', true]]) { const at = (x, y) => { const o = deep ? new Float32Array(4) : new Uint8Array(4); g.readPixels(x, y, 1, 1, g.RGBA, deep ? g.FLOAT : g.UNSIGNED_BYTE, o); return deep ? +(o[1] * 255).toFixed(1) : o[1]; }, up = () => { g.texImage2D(g.TEXTURE_2D, 0, deep ? g.RGBA16F : g.RGBA8, g.RGBA, deep ? g.HALF_FLOAT : g.UNSIGNED_BYTE, v); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0); at(1, 1); }; up(); const t = performance.now(); for (let i = 0; i < 8; i++) up(); q[n + ' ms'] = +((performance.now() - t) / 8).toFixed(1); q[n] = row(at).join(' '); }
      const c = new OffscreenCanvas(W, H).getContext('2d'); c.drawImage(v, 0, 0); q['2D'] = row((x, y) => c.getImageData(x, y, 1, 1).data[1]).join(' '); v.close(); fr.close(); } return out; }, F));
  const greys = async f => { const [c] = await D.media(f), p = await M.pixels(D, .1, { view: { id: c }, w: 160, h: 90 }); return [await js(c => app.lib.media[app.lib.clips[c].media].video.hdr, c), ...Array.from({ length: 8 }, (_, k) => p.d[(22 * 160 + 10 + k * 20) * 4 + 1])]; }, out = {}, make = (n, from, preset) => { run('/usr/bin/avconvert', '--source', from, '--preset', preset, '--output', at(n), '--replace'); return at(n); };
  out['맥이 만든 HDR'] = await greys(make('아이폰 HDR.mov', F[2], 'PresetHEVCHighestQuality')); for (const n of [0, 1]) out['맥이 SDR로 바꾼 ' + ['HLG', 'PQ'][n]] = await greys(make(`맥이 바꿈 ${n}.mp4`, F[n], 'Preset960x540'));
  fact('HDR 색 판의 회색 여덟 칸', out); const [hdr, ...g] = out['맥이 만든 HDR'], want = [0, 61, 137, 194, 229, 249, 255, 255]; assert.equal(hdr, true, '맥의 압축기가 HDR로 남긴다'); assert.ok(g.every((v, i) => Math.abs(v - want[i]) <= 5), `${g} ≠ ${want}`);
});

test('맥이 만든 영상, 소리, 사진을 읽는다', async () => {
  const src = at('내보낸 h264.mp4'), L = [], V = [['아이폰 HEVC.mov', 'PresetHEVCHighestQuality'], ['프로레스.mov', 'PresetAppleProRes422LPCM'], ['작은 영상.m4v', 'PresetAppleM4V480pSD']]; for (const [n, p] of V) { try { run('/usr/bin/avconvert', '--source', src, '--preset', p, '--output', at(n), '--replace'); L.push(at(n)); } catch (e) { fact('avconvert ' + p, String(e.stderr || e.message).trim().slice(-200)); } }
  for (const [n, a] of [['애플 AAC.m4a', ['-f', 'm4af', '-d', 'aac']], ['무손실.m4a', ['-f', 'm4af', '-d', 'alac']], ['에이아이프.aiff', ['-f', 'AIFF', '-d', 'BEI16']], ['코어.caf', ['-f', 'caff', '-d', 'LEI24']]]) { run('/usr/bin/afconvert', ...a, at('박자.wav'), at(n)); L.push(at(n)); }
  M.png(at('그림.png'), 640, 360, x => x < 320 ? [220, 120, 110, 255] : [110, 160, 220, 255]); for (const [n, f] of [['사진.heic', 'heic'], ['사진.tiff', 'tiff'], ['사진.jpg', 'jpeg']]) { run('/usr/bin/sips', '-s', 'format', f, at('그림.png'), '--out', at(n)); L.push(at(n)); }
  const got = [], bad = []; for (const f of L) { const n = path.basename(f); try { const [c] = await D.media(f), m = await js(c => { const m = app.lib.media[app.lib.clips[c].media]; return { sec: +(m.dur / 705600000).toFixed(2), w: m.video?.w, codec: m.video?.codec || m.audio?.codec || '', kind: m.kind, copy: !!m.proxy }; }, c); got.push(`${n} ${m.kind} ${m.codec} ${m.sec}초${m.copy ? ' 사본' : ''}`); if (m.kind === 'video') { const t = M.whenIs(await M.pixels(D, 2, { view: { id: c } }), 4); if (!(Math.abs(t - 2) < .05)) bad.push([n, '2초 화면이 아님', t]); } else if (m.kind === 'audio') { if (Math.abs(m.sec - 6) > .12) bad.push([n, m.sec]); const q = await js(async ([a, b]) => { const of = async c => (await app.scan.job('pcm', { m: app.lib.clips[c].media, a: 1, b: 3, rate: 8000 })).x, x = await of(a), y = await of(b); let xy = 0, xx = 0, yy = 0; for (let i = 0; i < x.length; i++) { xy += x[i] * y[i]; xx += x[i] * x[i]; yy += y[i] * y[i]; } return xy / Math.sqrt(xx * yy || 1); }, [sound, c]); if (!(q > .95)) bad.push([n, '원래 소리와 다름', q]); } else { const p = await M.pixels(D, 0, { view: { id: c } }); const i = (45 * 160 + 40) * 4, j = (45 * 160 + 120) * 4; if (!(p.d[i] > p.d[i + 2] && p.d[j] < p.d[j + 2])) bad.push([n, '색', p.d.slice(i, i + 3), p.d.slice(j, j + 3)]); } } catch (e) { bad.push([n, e.message.split('\n')[0]]); } }
  fact('가져온 것', got); assert.ok(L.length >= 9, '만든 파일 ' + L.length); assert.deepEqual(bad, []); assert.ok(got.filter(x => x.endsWith('사본')).length >= 5, 'HEIC, TIFF, AIFF, CAF, 무손실은 읽을 사본을 만든다');
});

test('진짜 키보드: 놓고, 자르고, 되돌린다', async () => {
  await fresh(); await js(c => { app.pick({ clips: [c] }); app.setFocus('br'); }, film); await front(); await tap('e'); assert.equal(await count(), 1, 'E'); await js(c => { app.pick({ clips: [c] }); app.goto(705600000); }, film); await tap('q'); assert.equal(await count(), 2, 'Q'); await js(c => { app.pick({ clips: [c] }); app.goto(2 * 705600000); }, film); await tap('w'); assert.equal(await count(), 4, 'W는 클립 가운데에 끼워 넣는다');
  await tap('cmd z'); assert.equal(await count(), 2, '⌘Z'); await tap('cmd shift z'); assert.equal(await count(), 4, '⇧⌘Z'); await tap('cmd z'); await tap('cmd z'); assert.equal(await count(), 1);
  await js(() => { app.pick({ items: [], clips: [] }); app.setFocus('tl'); app.goto(2 * 705600000); }); await tap('cmd b'); assert.equal(await count(), 2, '⌘B'); const [, b] = await ids(); await js(b => app.pick({ items: [b] }), b); await tap('cmd t'); assert.ok(await js(() => app.L.all.some(e => e.it.tin || e.it.tout)), '⌘T 트랜지션'); await tap('cmd z'); await tap('ctrl t'); assert.equal(await js(() => app.L.all.filter(e => e.it.type === 'title').length), 1, '⌃T 타이틀'); await tap('cmd z'); await js(b => app.pick({ items: [b] }), b); await tap('del'); assert.equal(await count(), 1, '⌫');
  const s = await js(() => app.prefs.snap); await tap('n'); assert.equal(await js(() => app.prefs.snap), !s, 'N'); await tap('n'); await tap('b'); assert.equal(await js(() => app.tool), 'blade', 'B'); await tap('a'); assert.equal(await js(() => app.tool), 'select', 'A'); help('keys', '15+'); await sleep(700); help('keys', '15-'); await sleep(250); assert.equal(await js(() => app.tool), 'select', 'R을 누르고 있던 동안만 범위 도구');
});

test('진짜 키보드: 재생과 창', async () => {
  await fresh(film, film); await front(); await tap('space'); await sleep(1300); const t = await now(); await tap('space'); assert.equal(await js(() => !!app.player.on), false, '스페이스로 멈춘다'); assert.ok(t > .5 && t < 4, '재생한 자리 ' + t); fact('재생', { '1.3초 뒤 자리': +t.toFixed(2), '소리 장치': await js(() => { const c = app.player.ctx; return c ? [c.sampleRate, +(c.baseLatency * 1000).toFixed(1), +(c.outputLatency * 1000).toFixed(1)] : null; }) });
  await tap('home'); assert.equal(await now(), 0, 'Home'); await tap('right'); await tap('right'); assert.ok(Math.abs(await now() - 2 / 30) < .001, '→'); await tap('l'); await tap('l'); assert.equal(await js(() => app.player.rate), 2, 'L 두 번은 두 배'); await tap('k'); assert.equal(await js(() => !!app.player.on), false, 'K');
  await tap('i'); await tap('right'); await tap('right'); await tap('right'); await tap('o'); assert.ok(await js(() => { const r = app.sel.range; return r && r[1] > r[0]; }), 'I와 O'); await tap('alt x'); assert.equal(await js(() => app.sel.range), null, '⌥X');
  await tap('cmd e'); assert.equal((await dialogs()).length, 1, '⌘E'); await tap('esc'); assert.equal((await dialogs()).length, 0); await tap('cmd ,'); assert.equal((await dialogs()).length, 1, '⌘,'); await tap('esc'); await tap('cmd shift p'); assert.ok(await js(() => !!document.querySelector('.pal')), '⇧⌘P'); await tap('esc'); for (const [k, w] of [['9', 'claude'], ['0', 'gpt']]) { await tap('cmd alt ' + k); assert.deepEqual(await js(() => [app.chatOpen, app.chatWho]), [true, w]); } await js(() => document.activeElement?.blur?.()); await tap('cmd alt 0'); assert.equal(await js(() => app.chatOpen), false);
});

test('재생 속도: 1080p와 4K, 겹친 화면과 효과', async () => {
  const f4 = at('4K.mp4'), ms = await M.film(D, f4, { sec: 3, w: 3840, h: 2160, fmt: 'hevc' }).catch(async e => { fact('4K HEVC', e.message); return M.film(D, f4, { sec: 3, w: 3840, h: 2160 }); }); fact('4K 3초를 내보내는 데 걸린 시간(초)', +(ms / 1000).toFixed(1)); const [c4] = await D.media(f4), out = {}; await fresh(film, film); out['720p 한 겹'] = await watch(3);
  await D.run('project.new', { name: '4K', w: 3840, h: 2160, fps: '30' }); await D.run('edit.append', { clips: [c4] }); out['4K 한 겹'] = await watch(2.5); const [a] = await ids(); await D.run('edit.connect', { clips: [c4], at: 0 }); const b = await js(() => app.L.all.find(e => e.owner).it.id); await D.run('pose.set', { items: [b], scale: 40, pos: [900, 500] }); await D.run('color.adjust', { items: [a], exp: 20, sat: 20 }); await D.run('fx.add', { items: [a], kind: 'gauss' }); out['4K 두 겹에 색과 흐림'] = await watch(2.5); fact('재생 프레임', out); assert.ok(out['720p 한 겹'].초당 > 20, JSON.stringify(out));
});

/** 두벌식으로 친 글쇠 번호 */
const HAN = { 한글: '5 40 1 15 46 3', 안녕: '2 40 1 1 32 2', '안녕하세요 한글을 적습니다': '2 40 1 1 32 2 5 40 17 35 2 16 49 5 40 1 15 46 3 2 46 3 49 13 38 15 17 46 12 1 37 14 40', '닭과 값': '14 40 3 15 15 4 40 49 15 40 12 17', 자막: '13 40 0 40 15' };
const type = async s => { help('keys', (HAN[s] || s).split(' ').flatMap(k => [k + '+', k + '-']).join(' ')); await sleep(350); }, ENTER = '36', ESC = '53';
const korean = async t => { let on; try { on = help('input', 'com.apple.inputmethod.Korean.2SetKorean'); } catch (e) { fact('입력기', e.message); t.skip('한글 입력기를 켜지 못함'); return false; } fact('입력기', on); if (!/2SetKorean/.test(on.split('지금')[1] || '')) { t.skip('한글 입력기를 고르지 못함'); return false; } t.after(() => help('input', 'com.apple.keylayout.ABC')); return true; };

/** 입력기가 화면에 보내는 것을 차례대로 적어 둔다. 어긋났을 때 told로 남겨 원인을 찾는다 */
const listen = D => D.js(() => { if (!window.said) for (const k of ['keydown', 'beforeinput', 'input', 'compositionstart', 'compositionupdate', 'compositionend', 'focus', 'blur', 'pointerdown', 'selectionchange']) (k === 'selectionchange' ? document : window).addEventListener(k, e => { const t = k === 'selectionchange' ? document.activeElement : e.target === window ? { value: '(창)' } : e.target; said.push([k.replace('composition', 'c-').replace('selectionchange', 'sel'), e.key || e.data || '', e.inputType || '', t.value ?? '', `${t.selectionStart ?? ''}~${t.selectionEnd ?? ''}`].join('/')); }, { capture: true, passive: true }); window.said = []; });
const told = async (D, n) => (await D.js(() => said.join(' ')).then(s => s.match(/.{1,400}/gs) || [])).slice(0, 6).forEach((x, i) => fact(`입력기가 보낸 것(${n}) ${i}`, x));
/** 옛 이름이 골라진 채로 열리는 칸에 새 이름을 친다 */
const rename = async (D, id, w) => { await D.js(id => { app.pick({ items: [id] }); app.dlg('renameItem'); }, id); await sleep(400); await type(w); await type(ENTER); await sleep(250); if (await D.js(() => !!document.querySelector('.dlgwrap'))) { await type(ENTER); await sleep(200); } return D.js(id => app.L.by.get(id).it.name, id); };
/** 치는 동안 칸에 든 글을 완성형으로. 첫 글자는 입력기가 글자 수를 세는 동안 자모로 나뉘어 있을 수 있다(hangul.js의 join) */
const whole = s => s.normalize('NFC').replaceAll('\u2060', '');
/** 진짜 마우스로 그 요소의 가운데를 누른다 */
const press = async sel => { const [x, y] = await js(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel), b = await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentBounds()); const said = help('mouse', b.x + x, b.y + y); if (said.trim()) fact('누른 자리', [sel, b, Math.round(x), Math.round(y), said.trim()]); };
/** 타이틀을 넣고, 인스펙터의 글 칸에서 ⌘A로 모두 고른 뒤 친다. 마지막 글자는 조합하던 채로 둔다 */
const retitle = async (D, w) => { const { item } = await D.run('title.add', { kind: 'lower', text: '제목', at: 0, dur: 2 }); await D.js(id => app.pick({ items: [id] }), item); await sleep(300); await D.page.locator('#insp textarea').first().click(); await sleep(150); await tap('cmd a'); await type(w); await sleep(300); return whole(await D.js(id => app.L.by.get(id).it.p.t, item)); };

test('마우스 살펴보기', { timeout: 120000 }, async () => {
  await fresh(film); await D.keys(); await js(() => app.chat('claude', true)); await D.until(() => app.talks.claude.ready); await front(); const J = JSON.stringify, look = () => D.app.evaluate(({ screen, BrowserWindow }) => { const p = screen.getCursorScreenPoint(); return [p.x, p.y, BrowserWindow.getAllWindows()[0].isFocused()]; });
  console.log('화면', J(await D.app.evaluate(({ BrowserWindow, screen }) => { const d = screen.getPrimaryDisplay(); return { 창: BrowserWindow.getAllWindows().map(x => [x.getTitle(), x.isFocused(), x.isVisible(), x.getBounds(), x.getContentBounds()]), 화면: d.bounds, 일할곳: d.workArea, 배율: d.scaleFactor }; })));
  console.log('따로 만든 창', help('own').trim()); await front();
  await js(() => { window.hits = []; for (const k of ['pointermove', 'pointerdown', 'mousedown', 'click']) addEventListener(k, e => { if (hits.at(-1)?.[0] !== k) hits.push([k, Math.round(e.clientX), Math.round(e.clientY)]); }, true); });
  for (const way of ['hid', 'nil', 'session', 'note', 'pid']) for (const sel of ['.cbox textarea', '.tbar .grow', 'button[aria-label^="Claude와"]']) {
    await js(() => { window.hits = []; }); const [x, y] = await js(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel), b = await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentBounds()), said = help('mouse', b.x + x, b.y + y, way).trim(); await sleep(350);
    console.log('마우스', way, sel, J(await js(() => hits)), said, J(await look())); if (!await js(() => app.chatOpen)) { await js(() => app.chat('claude', true)); await sleep(200); } }
  try { run('/usr/sbin/screencapture', '-x', path.join(process.env.MADI_SHOTS, 'window.png')); } catch (e) { console.log('화면을 찍지 못함', e.message); }
  try {
    await D.app.evaluate(async ({ BrowserWindow }) => { const w = global.plain = new BrowserWindow({ x: 300, y: 200, width: 400, height: 300, show: true, webPreferences: { sandbox: true } }); await w.loadURL('data:text/html,' + encodeURIComponent('<script>window.hits=[];for(const k of ["pointermove","pointerdown","click"])addEventListener(k,e=>{if(hits.at(-1)!==k)hits.push(k)},true)</script><body style="height:90vh">x')); w.focus(); }); await sleep(500);
    for (const way of ['nil', 'pid']) { const said = help('mouse', 500, 380, way).trim(); await sleep(300); console.log('맨 창', way, await D.app.evaluate(() => global.plain.webContents.executeJavaScript('hits.splice(0).join()')), said); }
  } catch (e) { console.log('맨 창', e.message); } finally { await D.app.evaluate(() => global.plain?.destroy()).catch(() => {}); }
});

test('조합을 끊는 방법 살펴보기', { timeout: 240000 }, async t => {
  if (!await korean(t)) return; await fresh(film); await front(); await D.keys(); const CL = 'button[aria-label^="Claude와"]', BOX = '.cbox textarea', chat = () => js(() => app.chat('claude', true)), blur = () => js(() => document.activeElement?.blur?.()), shut = () => js(() => app.closeChat()), base = async () => { await blur(); await chat(); await sleep(300); }, open = () => chat().then(() => sleep(300));
  const main = f => D.app.evaluate(f), way = process.env.MADI_MOUSE || 'pid', real = async sel => { const [x, y] = await js(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel), b = await main(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentBounds()); help('mouse', b.x + x, b.y + y, way); };
  await retitle(D, '한글'); await tap('esc');
  const go = {
    그대로: [shut, base], '한 번 더 알림': [shut, async () => { await base(); await js(() => app.bridge.nudge()); await sleep(200); }], '쉬었다 열기': [shut, async () => { await blur(); await sleep(400); await chat(); }], '떼지 않고 열기': [shut, chat],
    '곁 화면에 다녀옴': [shut, async () => { await base(); await main(async ({ BrowserWindow, WebContentsView }) => { const w = BrowserWindow.getAllWindows()[0], v = new WebContentsView(); w.contentView.addChildView(v); v.setBounds({ x: 0, y: 0, width: 1, height: 1 }); await v.webContents.loadURL('about:blank'); v.webContents.focus(); await new Promise(r => setTimeout(r, 60)); w.webContents.focus(); w.contentView.removeChildView(v); v.webContents.close(); }); await sleep(300); }],
    'webContents.focus': [shut, async () => { await base(); await main(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.focus()); await sleep(200); }], '화면 초점 뗐다 붙임': [shut, async () => { await base(); await main(async ({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.blurWebView(); await new Promise(r => setTimeout(r, 60)); w.focusOnWebView(); }); await sleep(200); }],
    '가짜 마우스로 단추': [shut, () => D.page.locator(CL).click()], '가짜 마우스로 칸': [open, () => D.page.locator(BOX).click()], '진짜 마우스로 단추': [shut, () => real(CL)], '진짜 마우스로 칸': [open, () => real(BOX)] };
  for (const k in go) try {
    const [ready, act] = go[k]; await ready(); await sleep(200); const title = await retitle(D, '닭과 값'); await listen(D); await act(); await D.until(() => document.activeElement?.matches('.cbox textarea'), null, 1500).catch(() => {}); await sleep(300);
    await type('안녕'); await tap('left'); const v = await js(() => document.querySelector('.cbox textarea')?.value ?? '채팅이 열리지 않음'), after = await js(() => app.L.all.filter(e => e.it.type === 'title').at(-1).it.p.t); console.log('조합 끊기', k, JSON.stringify([title, after, v]), (await js(() => said.slice(0, 14).join(' '))).slice(0, 420));
    await js(() => { const b = document.querySelector('.cbox textarea'); if (b) { b.value = ''; app.talks.claude.draft = ''; } document.activeElement?.blur?.(); }); await sleep(150);
  } catch (e) { console.log('조합 끊기', k, '시험이 멈춤', e.message.slice(0, 200)); }
});

test('처음 보는 앱에서 치는 첫 한글', { timeout: 240000 }, async t => {
  // 입력기는 앱마다 따로 기억한다. 앱을 다른 이름표로 베껴 띄우면 맥을 막 켠 때와 같아진다. 골라 둔 글 위에 치는 때, 받침이 둘인 글자, 빈 칸을 하나씩 본다.
  // 베낀 앱은 이름도 다르게 준다. 같은 이름이면 키체인의 같은 칸을 쓰는데, 서명이 다른 앱이 그 칸을 열면 맥이 암호를 묻는 창을 띄우고 앱을 멈춘다
  if (!await korean(t)) return; const got = {}, want = { 이름: '한글', '이름(겹받침)': '닭과 값', 타이틀: '한글', 채팅: '닭과 값' };
  for (const [i, k] of Object.keys(want).entries()) {
    const to = at(`베낀 마디 ${i}.app`), MADI_NAME = '마디 시험 ' + i, T = await driver(); run('/bin/cp', '-Rc', BUNDLE, to); run('/usr/bin/plutil', '-replace', 'CFBundleIdentifier', '-string', `local.madi.test${i}x${Date.now()}`, path.join(to, 'Contents/Info.plist')); run('/usr/bin/codesign', '--force', '--sign', '-', to);
    try { await T.launch(at('베낀 자료 ' + i), { exe: path.join(to, 'Contents/MacOS/Madi'), env: { MADI_NAME } }); await T.app.evaluate(({ app, BrowserWindow }) => { app.focus({ steal: true }); BrowserWindow.getAllWindows()[0].focus(); }); await T.run('project.new', { name: '시험', w: 1280, h: 720, fps: '30' }); await T.run('title.gen', { kind: 'solid', at: 0, dur: 2, how: 'append' }); await T.js(() => document.activeElement?.blur?.()); await sleep(700); await listen(T);
      if (k.startsWith('이름')) got[k] = await rename(T, await T.js(() => app.L.all[0].it.id), want[k]); else if (k === '타이틀') { got[k] = await retitle(T, want[k]); await tap('esc'); await sleep(200); got['타이틀(다 친 뒤)'] = await T.js(() => app.L.all.find(e => e.it.type === 'title').it.p.t); } else { await T.keys(); await T.js(() => app.chat('claude', true)); await T.until(() => app.talks.claude.ready); await sleep(500); await T.page.locator('.cbox textarea').click(); await type(want[k]); await tap('left'); got[k] = await T.page.locator('.cbox textarea').inputValue(); }
      if (got[k] !== want[k]) await told(T, k);
    } finally { await T.end(); spawnSync('/usr/bin/security', ['delete-generic-password', '-s', MADI_NAME + ' Safe Storage']); } }
  fact('처음 치는 한글', got); await front(); assert.deepEqual(got, { ...want, '타이틀(다 친 뒤)': '한글' });
});

test('한글을 치다가 채팅으로 옮겨 가 이어서 친다', { timeout: 240000 }, async t => {
  // 타이틀의 마지막 글자를 조합하던 중에 옮겨 간다. 진짜 마우스, 단축키, 스크립트, 다른 앱에 다녀온 때를 하나씩 본다. 결과는 나오는 대로 적는다
  if (!await korean(t)) return; await fresh(film); await front(); await D.keys(); const CL = 'button[aria-label^="Claude와"]', BOX = '.cbox textarea', got = {}, chat = () => js(() => app.chat('claude', true)), blur = () => js(() => document.activeElement?.blur?.()), click = () => D.page.locator(BOX).click();
  const away = async () => { run('/usr/bin/open', '-a', 'Finder'); await sleep(900); await front(); await sleep(300); }, first = () => js(() => { app.closeChat(); app.talks.claude.link = null; }), shut = () => js(() => app.closeChat()), opened = async () => { await chat(); await D.until(() => app.talks.claude.ready); };
  const go = { '단추(처음 열 때)': [first, () => press(CL)], 단추: [shut, () => press(CL)], '단축키(처음 열 때)': [first, () => tap('cmd alt 9')], 단축키: [shut, () => tap('cmd alt 9')], '열린 칸을 누름': [opened, () => press(BOX)], 스크립트: [shut, async () => { await blur(); await chat(); }], '스크립트, 창을 앞으로': [shut, async () => { await blur(); await chat(); await sleep(400); await front(); }], '스크립트, 가짜 누름': [shut, async () => { await blur(); await chat(); await sleep(400); await click(); }], '다른 앱에 다녀옴': [shut, async () => { await press(CL); await sleep(400); await away(); }], '다 친 뒤 스크립트': [shut, async () => { await tap('right'); await blur(); await chat(); await sleep(400); await front(); await click(); }] };
  for (const k in go) {
    const [ready, act] = go[k]; await ready(); await sleep(200); const title = await retitle(D, '닭과 값'); await listen(D); await act(); await D.until(() => app.talks.claude.ready && document.activeElement?.matches('.cbox textarea'), null, 2500).catch(() => {}); await sleep(400);
    await type('안녕'); await tap('left'); const v = await js(() => document.querySelector('.cbox textarea')?.value ?? '채팅이 열리지 않음'), after = await js(() => app.L.all.filter(e => e.it.type === 'title').at(-1).it.p.t); got[k] = [title, after, v]; console.log('옮겨 가기', k, JSON.stringify(got[k])); if (v !== '안녕' || after !== '닭과 값') await told(D, k);
    await js(() => { const b = document.querySelector('.cbox textarea'); if (b) { b.value = ''; app.talks.claude.draft = ''; } document.activeElement?.blur?.(); }); await sleep(150); }
  fact('조합하다가 채팅으로', got); await js(() => app.closeChat()); assert.deepEqual(Object.entries(got).filter(([, v]) => v.join() !== '닭과 값,닭과 값,안녕'), []);
});

test('한글 입력기: 단축키, 이름, 타이틀, 채팅, 명령 찾기', async t => {
  if (!await korean(t)) return; await fresh(film); await front(); await js(() => app.goto(705600000)); await type('11'); assert.equal(await js(() => app.tool), 'blade', '한글 상태의 B'); await type('0'); assert.equal(await js(() => app.tool), 'select', '한글 상태의 A'); await tap('cmd b'); assert.equal(await count(), 2, '한글 상태의 ⌘B');
  const id = (await ids())[0], got = []; await listen(D); for (const w of ['한글', '안녕']) got.push(await rename(D, id, w)); fact('클립 이름', got); if (got[0] !== '한글') await told(D, '이름');
  await listen(D); const title = await retitle(D, '닭과 값'); fact('타이틀 글', title); if (title !== '닭과 값') await told(D, '타이틀'); assert.equal(title, '닭과 값', '치는 대로 화면에 나온다'); await js(() => document.activeElement?.blur?.());
  await D.keys(); await js(() => app.chat('claude', true)); await D.until(() => app.talks.claude.ready); await D.wait(500); await front(); const box = D.page.locator('.cbox textarea'), sent = [], want = ['안녕', '한글', '안녕하세요 한글을 적습니다']; await box.click();
  for (const w of want) { const n = await js(() => app.talks.claude.items.length); await type(w); fact('채팅 칸', await box.inputValue()); await type(ENTER); await D.answered('claude', n); sent.push(await js(n => app.talks.claude.items[n].text, n)); assert.equal(await box.inputValue(), '', '채팅 칸에 남은 글자'); } fact('보낸 말', sent); assert.deepEqual(sent, want); assert.deepEqual(got, ['한글', '안녕']);
  await js(() => { app.closeChat(); document.activeElement?.blur?.(); }); await tap('cmd shift p'); await type('자막'); assert.equal(await js(() => document.querySelector('.palq input')?.value), '자막'); fact('자막으로 찾은 명령', await js(() => [...document.querySelectorAll('.pal .pl')].slice(0, 5).map(x => x.textContent))); await type(ESC); if (await js(() => !!document.querySelector('.pal'))) await type(ESC);
});

test('말을 받아써서 자막을 만든다(진짜 모델)', { timeout: 420000 }, async t => {
  // 맥에 든 목소리로 말소리를 만들어 넣고, 나온 자막이 읽은 글과 얼마나 같은지 잰다. 사람이 말한 것보다 알아듣기 쉽다
  const voices = execFileSync('/usr/bin/say', ['-v', '?'], { encoding: 'utf8' }), ko = /^Yuna/m.test(voices), text = ko ? ['오늘은 강가를 천천히 걸었습니다.', '날씨가 맑아서 사진을 많이 찍었습니다.', '저녁에는 따뜻한 국수를 먹었습니다.'] : ['Today I walked slowly by the river.', 'The weather was clear so I took many pictures.', 'In the evening I ate a warm bowl of noodles.']; run('/usr/bin/say', ...(ko ? ['-v', 'Yuna'] : []), '-r', '170', '-o', at('말.aiff'), text.join(' [[slnc 900]] ')); run('/usr/bin/afconvert', '-f', 'WAVE', '-d', 'LEI16@48000', '-c', '1', at('말.aiff'), at('말.wav')); if (fs.statSync(at('말.wav')).size < 3e5) { t.skip('이 맥에는 목소리가 없다'); return; }
  const [c] = await D.media(at('말.wav')); await fresh(c); const t0 = Date.now(), ok = await js(async () => (await import('/app/speech.js')).getModel(app)); assert.ok(ok, '모델을 내려받는다'); const t1 = Date.now(); await D.run('auto.captions', { lang: ko ? 'ko' : 'en', chars: 18, lines: 1 }); const L = await js(() => app.L.all.filter(e => e.it.type === 'cap').map(e => [+(e.abs / 705600000).toFixed(2), +(e.end / 705600000).toFixed(2), e.it.text ?? e.it.p?.t ?? '']));
  const bare = s => s.replace(/[\s.,?!]/g, '').toLowerCase(), a = bare(text.join('')), b = bare(L.map(x => x[2]).join('')); let row = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])); row = next; } const wrong = row[b.length] / a.length;
  fact('받아쓰기', { 목소리: ko ? 'Yuna' : '기본', 내려받기초: +((t1 - t0) / 1000).toFixed(1), 소리초: +(await js(() => app.end / 705600000)).toFixed(1), 받아쓰기초: +((Date.now() - t1) / 1000).toFixed(1), 틀린글자율: +wrong.toFixed(3) }); fact('자막', L); assert.ok(L.length >= 3, JSON.stringify(L)); assert.ok(wrong < .2, `틀린 글자 ${(wrong * 100).toFixed(0)}%`);
});

test('화면 읽기 기능이 단추 이름을 읽는다', async t => {
  await fresh(film); await sleep(400); const pid = await D.app.evaluate(({ app }) => { app.setAccessibilitySupportEnabled(true); return process.pid; }); await sleep(1500); let r; try { r = help('names', pid); } catch (e) { fact('화면 읽기', e.message); t.skip('권한 없음'); return; }
  const [n, L = ''] = r.split('\n'); fact('화면 읽기', n); fact('단추 이름', L.slice(0, 500)); assert.ok(+/단추 (\d+)/.exec(n)[1] > 40, n); assert.ok(L.includes('Claude') && L.includes('GPT'), L.slice(0, 300));
});

test('실제 창을 찍는다', async () => {
  await fresh(film, film, film); const id = await ids(); await D.run('trans.add', { kind: 'dissolve', items: [id[1]], where: 'start', dur: .5 }); await D.run('title.add', { kind: 'lower', text: '아침 산책', at: 1, dur: 3 }); await D.run('edit.connect', { clips: [sound], at: 0, from: 0, to: 6, only: 'a' }); await js(() => { app.goto(2.2 * 705600000); app.tl.fit(); app.chat('claude', true); }); await sleep(1500); await front();
  const w = await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getMediaSourceId().split(':')[1]), f = path.join(process.env.MADI_SHOTS || TMP, 'window.png'); run('/usr/sbin/screencapture', '-x', '-o', '-l' + w, f); assert.ok(fs.statSync(f).size > 20000); await js(() => app.closeChat());
});

test('켜 둔 앱으로 영상과 보관함을 연다', async () => {
  const copy = at('열어 볼 영상.mp4'), lib = at('다른 보관함.madi'); fs.copyFileSync(at('산책.mp4'), copy); run('/usr/bin/open', '-a', BUNDLE, copy); await D.until(() => Object.values(app.lib.media).some(m => m.name.normalize('NFC') === '열어 볼 영상.mp4'));
  await js(() => app.doc && import('/app/files.js').then(f => f.flush(app))); const was = await js(() => app.doc.path); fs.cpSync(was, lib, { recursive: true }); const j = path.join(lib, 'library.json'), L = JSON.parse(fs.readFileSync(j, 'utf8')); L.events[0].name = '다른 이벤트'; fs.writeFileSync(j, JSON.stringify(L)); run('/usr/bin/open', '-a', BUNDLE, lib); await D.until(() => app.lib.events[0].name === '다른 이벤트'); assert.match(await js(() => app.doc.path.normalize('NFC')), /다른 보관함\.madi$/); await js(p => import('/app/files.js').then(f => f.openLibrary(app, p)), was); await D.until(p => app.doc.path === p, was);
});

test('창을 닫아도 앱은 남고, 메뉴로 다시 연다', async () => {
  await fresh(film); await D.run('project.set', { name: '닫기 직전 이름' }); const n = await count(); await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); for (let i = 0; i < 20 && await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length); i++) await sleep(250); assert.equal(await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 0, '창이 닫히고 앱은 남는다');
  const pid = await D.app.evaluate(() => process.pid), next = D.app.waitForEvent('window', { timeout: 20000 }); osa(`tell application "System Events" to tell (first process whose unix id is ${pid})`, 'set frontmost to true', 'set L to name of every menu item of menu 1 of menu bar item "파일" of menu bar 1', 'click menu item 1 of menu 1 of menu bar item "파일" of menu bar 1', 'end tell'); await D.attach(await next); await sleep(900); const d = await dialogs(); assert.equal(d.length, 1, JSON.stringify(d)); await D.key('Escape'); assert.equal(await js(() => Object.values(app.lib.projects).some(p => p.name === '닫기 직전 이름')), true, '닫기 직전에 고친 것도 남는다'); void n;
  fact('메뉴', osa(`tell application "System Events" to tell (first process whose unix id is ${pid})`, 'set frontmost to true', 'get name of every menu bar item of menu bar 1', 'end tell'));
});

test('고치자마자 ⌘Q를 눌러도 저장된다. API 키는 암호로 남는다', async () => {
  await js(() => md.ai.ask('setKey', 'claude', 'sk-ant-test-0123456789')); const f = path.join(DATA, 'ai', 'keys.json'), raw = fs.readFileSync(f, 'utf8'); assert.ok(!raw.includes('sk-ant') && !raw.includes('6789'), '키가 그대로 적혀 있다'); assert.equal(fs.statSync(f).mode & 0o77, 0);
  await fresh(film); const lib = await js(() => app.doc.path); await front(); const gone = new Promise(ok => D.app.process().once('exit', ok)); await D.run('project.set', { name: '끄기 직전 이름' }); help('keys', '55+ 12+ 12- 55-'); await Promise.race([gone, sleep(12000)]); assert.notEqual(D.app.process().exitCode, null, '⌘Q로 꺼진다'); assert.ok(Object.values(JSON.parse(fs.readFileSync(path.join(lib, 'library.json'), 'utf8')).projects).some(p => p.name === '끄기 직전 이름'));
  await sleep(800); await D.launch(DATA); const key = () => js(async () => (await md.ai.ask('status', 'claude')).key); assert.equal(await key(), '저장됨', '상태만 볼 때는 키를 풀지 않는다'); await js(() => md.ai.ask('models', 'claude', 'api')); fact('다시 켠 뒤 키', await key()); assert.equal(await key(), '…6789'); assert.ok(await js(() => Object.values(app.lib.projects).some(p => p.name === '끄기 직전 이름')));
});

test('읽을 수 있게 바꾼 사본은 다시 켜도 쓰이고, 지워지면 다시 만든다', async () => {
  const of = () => js(async () => { const M = Object.values(app.lib.media).filter(m => /^(사진\.heic|에이아이프\.aiff)$/.test(m.name.normalize('NFC'))), out = []; for (const m of M) { const c = Object.values(app.lib.clips).find(c => c.media === m.id).id; if (m.kind === 'image') { const r = await app.scan.shot({ view: { id: c }, t: 0, w: 160, h: 90, raw: true }), i = (45 * 160 + 40) * 4; out.push([m.name.normalize('NFC'), !!m.gone, r.d[i] > r.d[i + 2] + 40]); } else { const x = (await app.scan.job('pcm', { m: m.id, a: 1, b: 3, rate: 8000 })).x; out.push([m.name.normalize('NFC'), !!m.gone, x.some(v => Math.abs(v) > .1)]); } } return out.sort((a, b) => a[0] < b[0] ? 1 : -1); }), want = [['에이아이프.aiff', false, true], ['사진.heic', false, true]];
  assert.deepEqual(await of(), want, '다시 켠 뒤'); await D.quit(); await sleep(600); for (const d of ['images', 'convert']) fs.rmSync(path.join(DATA, 'cache', d), { recursive: true, force: true }); await D.launch(DATA); for (let i = 0; i < 100 && !await js(async () => { const M = Object.values(app.lib.media).filter(m => /^(사진\.heic|에이아이프\.aiff)$/.test(m.name.normalize('NFC'))); return M.length === 2 && M.every(m => m.proxy && !m.gone) && (await md.stat(M.map(m => m.proxy))).every(Boolean); }); i++) await sleep(200); await sleep(500); assert.deepEqual(await of(), want, '사본이 지워진 뒤');
});

test('쓰는 동안 오류가 없었다', () => { assert.deepEqual(D.errors, []); });

test('앱이 꺼져 있을 때 영상으로 켠다(평소 모드)', async () => {
  const f = at('산책.mp4'), lib = path.join(os.homedir(), 'Movies/마디 보관함.madi/library.json'); await D.quit(); await sleep(1500); run('/usr/bin/open', '-a', BUNDLE, f); let ok = false; for (let i = 0; i < 40 && !ok; i++) { await sleep(500); try { ok = fs.readFileSync(lib, 'utf8').normalize('NFC').includes('산책.mp4'); } catch { /* 아직 */ } }
  if (process.env.MADI_SHOTS) run('/usr/sbin/screencapture', '-x', path.join(process.env.MADI_SHOTS, 'screen.png'));
  const again = spawnSync('/bin/bash', [path.join(__dirname, '../install.sh')], { encoding: 'utf8', env: { ...process.env, MADI_NO_OPEN: '1' } }); assert.equal(again.status, 1, '켜져 있을 때는 다시 설치하지 않는다'); assert.match(again.stderr, /마디가 켜져 있습니다/); const t0 = Date.now(), alive = () => spawnSync('/usr/bin/pgrep', ['-f', 'Madi.app/Contents/MacOS/Madi'], { encoding: 'utf8' }).stdout.trim(); osa('tell application id "local.madi.app" to quit'); let left = alive(); while (left && Date.now() - t0 < 15000) { await sleep(200); left = alive(); } fact('끝내기에 걸린 시간(초)', left ? '끝나지 않음' : (Date.now() - t0) / 1000); assert.ok(ok, '보관함에 들어가지 않았다'); assert.equal(left, '', '끝내기가 안 됐다');
});
