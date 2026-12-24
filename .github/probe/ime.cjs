// 임시 실험: 다른 칸에 한글을 쓴 뒤 채팅 칸에 처음 친 글쇠가 버려지는 까닭을 찾는다. 찾으면 지운다.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { execFileSync, spawnSync } = require('node:child_process');
const T = path.join(__dirname, '../../garak/tests'), { driver } = require(path.join(T, 'drive.cjs')), TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ime-'))), HELP = path.join(TMP, 'help'), SPY = path.join(TMP, 'spy.dylib'), LOG = path.join(TMP, 'spy.log'), INTEL = process.arch === 'x64';
const sleep = ms => new Promise(r => setTimeout(r, ms)), help = (...a) => { const r = spawnSync(HELP, a.map(String), { encoding: 'utf8', timeout: 60000 }); if (r.status) throw new Error(r.stdout || r.stderr); return r.stdout.trim(); };
const KOR = 'com.apple.inputmethod.Korean.2SetKorean', ABC = 'com.apple.keylayout.ABC', KEY = { 한글: '5 40 1 15 46 3', 안녕: '2 40 1 1 32 2' }, tap = s => help('keys', s.split(' ').flatMap(k => [k + '+', k + '-']).join(' ')), out = [];
const LISTEN = () => { window.LOG = []; const say = s => LOG.push([Date.now(), s]), where = () => { const a = document.activeElement; return a?.matches?.('input,textarea') ? `[${a.value}|${a.selectionStart},${a.selectionEnd}]` : a?.tagName; }; for (const k of ['keydown', 'keyup', 'beforeinput', 'input', 'compositionstart', 'compositionend', 'focusin', 'focusout', 'pointerdown', 'selectionchange']) addEventListener(k, e => { if (k === 'keyup' && e.key !== 'F24') return; say(k.replace('composition', 'c-') + ':' + (e.key || e.data || '') + (e.isComposing ? '*' : '') + where()); }, true); addEventListener('focus', e => { if (e.target === window) say('창초점'); }); addEventListener('blur', e => { if (e.target === window) say('창초점잃음'); }); };
let n = 0, D;
/** 깃허브의 인텔 맥에는 쓸 만한 그래픽 장치가 없어 소프트웨어로 그린다 */
function wrap(to) { const exe = to + '/Contents/MacOS/Garak'; if (!INTEL) return exe; const sh = path.join(TMP, 'run'); fs.writeFileSync(sh, `#!/bin/bash\nexec "${exe}" --disable-gpu "$@"\n`, { mode: 0o755 }); return sh; }
const js = (...a) => D.js(...a), front = async () => { await D.app.evaluate(({ app, BrowserWindow }) => { app.focus({ steal: true }); BrowserWindow.getAllWindows()[0]?.focus(); }); await sleep(450); };
const native = () => fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map(l => [+l.split(' ')[0], '§' + l.slice(l.indexOf(' ') + 1)]) : [];
const nfc = s => String(s).normalize('NFC'), box = () => D.page.locator('.cbox textarea'), rows = [];
/** 초점이 온 때, 입력기가 켜진 때, 첫 글쇠가 온 때를 첫 글쇠를 보내기 시작한 때에서 잰다 */
async function word(name, w, read) {
  const t0 = Date.now(); tap(KEY[w]); await sleep(350); const v = nfc(await read()), ok = v === w, L = [...native(), ...await js(() => LOG)].filter(x => x[0] > t0 - 2500 && x[0] < t0 + 700).sort((a, b) => a[0] - b[0]);
  const at = (f, from = 0) => { const x = L.find(x => x[0] >= from && f(x[1])); return x ? x[0] : null; }, fo = L.filter(x => x[1].startsWith('focusin:[')).at(-1)?.[0] ?? null, on = fo && at(s => s === '§알림:켜짐', fo - 5), k = at(s => s.startsWith('§글쇠') && !/글쇠(36|53|124)\{/.test(s), t0 - 5), d = x => x == null ? '-' : x - t0;
  rows.push(`${ok ? '통과' : '실패'} ${name}: ${v} | 초점 ${d(fo)} 켜짐 ${d(on)} 글쇠 ${d(k)}`); console.log(rows.at(-1)); let last = '';
  out.push([ok, rows.at(-1), L.map(([t, s]) => { const same = s === last; last = s; return same ? '' : `${t - t0} ${s}`; }).filter(Boolean).join(' ')]); return ok;
}
/** 채팅을 연결된 것처럼 꾸민다. 진짜 키를 넣으면 사본마다 키체인이 암호를 묻는다 */
const ready = () => js(() => { app.setPref('ai', { ...app.prefs.ai, mode: { claude: 'api', gpt: 'api' } }); for (const w of ['claude', 'gpt']) app.talks[w].link = { cli: { found: false }, key: '…6789' }; });
const clean = async () => { tap('124'); await js(() => { const e = document.querySelector('.cbox textarea'); if (e) { e.select(); document.execCommand('delete'); } document.activeElement?.blur?.(); }); await sleep(900); };
const name1 = () => D.page.locator('.th .nm').first(), val = () => box().inputValue();
/** 다시 알리는 신호를 일부러 늦춘다. 첫 글쇠는 누른 뒤 100ms쯤에 간다 */
async function late() {
  await ready(); await js(() => app.chat('claude', true)); await sleep(500); await box().click(); await sleep(900); await word('준비', '한글', val); await clean();
  const lag = ms => D.app.evaluate(({ ipcMain, BrowserWindow }, ms) => { ipcMain.removeAllListeners('nudge'); ipcMain.on('nudge', () => setTimeout(() => BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F24' }), ms)); }, ms);
  for (let i = 0; i < 2; i++) for (const ms of [0, 50, 70, 80, 90, 100, 110, 120, 130, 150, 180, 220, 300]) { await lag(ms); await box().click(); await word(`신호를 ${ms}ms 늦춤`, '안녕', val); await clean(); }
}
/** 실패했던 시험의 차례 그대로 */
async function same(i) {
  tap('7'); await sleep(350); tap('7'); await sleep(350);
  for (const w of ['한글', '안녕']) { await name1().dblclick(); await sleep(300); await word(`시험 차례 ${i}, 이름`, w, () => js(() => document.activeElement.value)); tap('36'); await sleep(300); }
  await D.keys(); await D.key('Meta+Alt+Digit1'); await D.wait(900); await front(); const was = await js(() => [document.activeElement.tagName, app.talks.claude.ready, app.talks.claude.checking].join()); await box().click(); await word(`시험 차례 ${i}, 채팅(누르기 전 ${was})`, '안녕', val);
}
const finish = () => { const E = s => s.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A').slice(0, 3950), full = [...out.filter(o => !o[0]), ...out.filter(o => o[0])]; console.log(`::error title=요약::${E(rows.join('\n'))}`); full.slice(0, 18).forEach((o, i) => console.log(`::${i < 9 ? 'notice' : 'warning'} title=기록${i + 1}::${E(o[1] + '\n' + o[2])}`)); process.exit(0); };
setTimeout(() => { rows.push('시간이 다 되어 끊음'); finish(); }, 520000).unref();
(async () => {
  execFileSync('/usr/bin/swiftc', ['-O', path.join(T, 'mac-help.swift'), '-o', HELP], { stdio: 'pipe' }); execFileSync('/usr/bin/clang', ['-fobjc-arc', '-dynamiclib', '-framework', 'AppKit', path.join(__dirname, 'spy.m'), '-o', SPY], { stdio: 'pipe' }); process.env.SPY_LOG = LOG; console.log(help('input', KOR)); await sleep(500);
  for (const [i, f] of [late, same, same, same, same, same, same].entries()) {
    fs.writeFileSync(LOG, ''); D = await driver();
    try {
      process.env.GARAK_APP = wrap('/Applications/Garak.app'); await D.launch(path.join(TMP, 'data' + i)); await D.app.evaluate((_, f) => { try { process.dlopen({ exports: {} }, f); } catch { /* 노드 모듈이 아니라는 오류는 괜찮다 */ } }, SPY); await js(async () => { const m = await import('/app/ui/dialogs.js'); await m.build(app, 'none', { name: '시험' }); }); await D.run('track.new', { kind: 'inst', patch: '스튜디오 그랜드', name: '하나' }); await js(LISTEN); await sleep(300); await front(); await f(i);
    } catch (e) { rows.push(`멈춤 ${i}: ${e.message}`.slice(0, 200)); console.log(rows.at(-1)); } await Promise.race([D.end().catch(() => {}), sleep(8000)]); await sleep(900);
  }
  finish();
})();
