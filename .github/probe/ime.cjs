// 임시 실험: 다른 칸에 한글을 쓴 뒤 채팅 칸에 처음 친 글쇠가 버려지는 까닭을 찾는다. 찾으면 지운다.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { execFileSync, spawnSync } = require('node:child_process');
const T = path.join(__dirname, '../../garak/tests'), { driver } = require(path.join(T, 'drive.cjs')), TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ime-'))), HELP = path.join(TMP, 'help'), SPY = path.join(TMP, 'spy.dylib'), LOG = path.join(TMP, 'spy.log'), INTEL = process.arch === 'x64';
const sleep = ms => new Promise(r => setTimeout(r, ms)), help = (...a) => { const r = spawnSync(HELP, a.map(String), { encoding: 'utf8', timeout: 60000 }); if (r.status) throw new Error(r.stdout || r.stderr); return r.stdout.trim(); };
const KOR = 'com.apple.inputmethod.Korean.2SetKorean', ABC = 'com.apple.keylayout.ABC', KEY = { 한글: '5 40 1 15 46 3', 안녕: '2 40 1 1 32 2' }, tap = s => help('keys', s.split(' ').flatMap(k => [k + '+', k + '-']).join(' ')), out = [];
const LISTEN = () => { window.LOG = []; const say = s => LOG.push([Date.now(), s]), where = () => { const a = document.activeElement; return a?.matches?.('input,textarea') ? `[${a.value}|${a.selectionStart},${a.selectionEnd}]` : a?.tagName; }; for (const k of ['keydown', 'keyup', 'beforeinput', 'input', 'compositionstart', 'compositionend', 'focusin', 'focusout', 'pointerdown', 'selectionchange']) addEventListener(k, e => { if (k === 'keyup' && e.key !== 'F24') return; say(k.replace('composition', 'c-') + ':' + (e.key || e.data || '') + (e.isComposing ? '*' : '') + where()); }, true); addEventListener('focus', e => { if (e.target === window) say('창초점'); }); addEventListener('blur', e => { if (e.target === window) say('창초점잃음'); }); };
let n = 0, D;
/** 입력기가 처음 보는 앱: 식별자만 바꾼 사본 */
function copy() { const id = `q${Date.now().toString(36)}${++n}`, to = `/tmp/${id}/Garak.app`; fs.mkdirSync(path.dirname(to)); execFileSync('/bin/cp', ['-Rc', '/Applications/Garak.app', to]); execFileSync('/usr/bin/plutil', ['-replace', 'CFBundleIdentifier', '-string', 'local.garak.' + id, to + '/Contents/Info.plist']); execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', to], { stdio: 'pipe' }); const exe = to + '/Contents/MacOS/Garak'; if (!INTEL) return exe; const sh = path.dirname(to) + '/run'; fs.writeFileSync(sh, `#!/bin/bash\nexec "${exe}" --disable-gpu "$@"\n`, { mode: 0o755 }); return sh; } // 깃허브의 인텔 맥에는 쓸 만한 그래픽 장치가 없다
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
const COND = {
  '그대로': async () => {},
  '메뉴 막대를 바꾸지 않음': async () => { await D.app.evaluate(({ ipcMain }) => { ipcMain.removeAllListeners('menu'); }); },
  '알림 글쇠 없음': async () => { await D.app.evaluate(({ ipcMain }) => { ipcMain.removeAllListeners('nudge'); }); },
  '둘 다 없음': async () => { await D.app.evaluate(({ ipcMain }) => { ipcMain.removeAllListeners('menu'); ipcMain.removeAllListeners('nudge'); }); },
};
async function run(name) {
  await COND[name](); await ready(); await js(() => app.chat('claude', true)); await sleep(500); await box().click(); await sleep(900); await word(name + ', 처음', '한글', () => box().inputValue()); await clean();
  for (const ms of [0, 60, 120, 200, 350, 0, 120, 200]) { await box().click(); if (ms) await sleep(ms); await word(`${name}, 누르고 ${ms}ms`, '안녕', () => box().inputValue()); await clean(); }
  // 사람처럼: 진짜 단축키로 채팅을 열고 바로 친다
  for (const ms of [0, 250]) { await js(() => { app.closeChat(); document.activeElement?.blur?.(); }); await sleep(900); help('keys', '55+ 58+ 18+ 18- 58- 55-'); if (ms) await sleep(ms); await word(`${name}, 단축키로 열고 ${ms}ms`, '안녕', () => box().inputValue()); await clean(); }
  // 이름 고치기: 두 번 누르고 바로 친다
  for (const ms of [0, 200]) { await D.page.locator('.th .nm').first().dblclick(); if (ms) await sleep(ms); await word(`${name}, 이름 누르고 ${ms}ms`, '한글', () => js(() => document.activeElement.value)); tap('36'); await sleep(900); }
}
const finish = () => { const E = s => s.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A').slice(0, 3950), full = [...out.filter(o => !o[0]), ...out.filter(o => o[0])]; console.log(`::error title=요약::${E(rows.join('\n'))}`); full.slice(0, 18).forEach((o, i) => console.log(`::${i < 9 ? 'notice' : 'warning'} title=기록${i + 1}::${E(o[1] + '\n' + o[2])}`)); process.exit(0); };
setTimeout(() => { rows.push('시간이 다 되어 끊음'); finish(); }, 520000).unref();
(async () => {
  execFileSync('/usr/bin/swiftc', ['-O', path.join(T, 'mac-help.swift'), '-o', HELP], { stdio: 'pipe' }); execFileSync('/usr/bin/clang', ['-fobjc-arc', '-dynamiclib', '-framework', 'AppKit', path.join(__dirname, 'spy.m'), '-o', SPY], { stdio: 'pipe' }); process.env.SPY_LOG = LOG; console.log(help('input', KOR)); await sleep(500);
  for (const [i, name] of Object.keys(COND).entries()) {
    fs.writeFileSync(LOG, ''); D = await driver();
    try {
      process.env.GARAK_APP = copy(); await D.launch(path.join(TMP, 'data' + i)); await D.app.evaluate((_, f) => { try { process.dlopen({ exports: {} }, f); } catch { /* 노드 모듈이 아니라는 오류는 괜찮다 */ } }, SPY); await js(async () => { const m = await import('/app/ui/dialogs.js'); await m.build(app, 'none', { name: '시험' }); }); await D.run('track.new', { kind: 'inst', patch: '스튜디오 그랜드', name: '하나' }); await js(LISTEN); await sleep(300); await front(); await run(name);
    } catch (e) { rows.push(`멈춤 ${name}: ${e.message}`.slice(0, 200)); console.log(rows.at(-1)); } await Promise.race([D.end().catch(() => {}), sleep(8000)]); await sleep(400);
  }
  finish();
})();
