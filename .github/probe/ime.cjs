// 임시 실험: 다른 칸에 한글을 쓴 뒤 채팅 칸에 처음 친 글쇠가 버려지는 까닭을 찾는다. 찾으면 지운다.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { execFileSync, spawnSync } = require('node:child_process');
const T = path.join(__dirname, '../../garak/tests'), { driver } = require(path.join(T, 'drive.cjs')), TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ime-'))), HELP = path.join(TMP, 'help'), SPY = path.join(TMP, 'spy.dylib'), LOG = path.join(TMP, 'spy.log'), PART = +process.argv[2];
const sleep = ms => new Promise(r => setTimeout(r, ms)), help = (...a) => { const r = spawnSync(HELP, a.map(String), { encoding: 'utf8', timeout: 60000 }); if (r.status) throw new Error(r.stdout || r.stderr); return r.stdout.trim(); };
const KOR = 'com.apple.inputmethod.Korean.2SetKorean', ABC = 'com.apple.keylayout.ABC', KEY = { 한글: '5 40 1 15 46 3', 안녕: '2 40 1 1 32 2' }, tap = s => help('keys', s.split(' ').flatMap(k => [k + '+', k + '-']).join(' ')), out = [];
const LISTEN = () => { window.LOG = []; const say = s => LOG.push([Date.now(), s]), where = () => { const a = document.activeElement; return a?.matches?.('input,textarea') ? `[${a.value}|${a.selectionStart},${a.selectionEnd}]` : a?.tagName; }; for (const k of ['keydown', 'keyup', 'beforeinput', 'input', 'compositionstart', 'compositionend', 'focusin', 'focusout', 'pointerdown', 'selectionchange']) addEventListener(k, e => { if (k === 'keyup' && e.key !== 'F24') return; say(k.replace('composition', 'c-') + ':' + (e.key || e.data || '') + (e.isComposing ? '*' : '') + where()); }, true); addEventListener('focus', e => { if (e.target === window) say('창초점'); }); addEventListener('blur', e => { if (e.target === window) say('창초점잃음'); }); };
let n = 0, D;
/** 입력기가 처음 보는 앱: 식별자만 바꾼 사본 */
function copy() { const id = `q${Date.now().toString(36)}${++n}`, to = `/tmp/${id}/Garak.app`; fs.mkdirSync(path.dirname(to)); execFileSync('/bin/cp', ['-Rc', '/Applications/Garak.app', to]); execFileSync('/usr/bin/plutil', ['-replace', 'CFBundleIdentifier', '-string', 'local.garak.' + id, to + '/Contents/Info.plist']); execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', to], { stdio: 'pipe' }); return to + '/Contents/MacOS/Garak'; }
const js = (...a) => D.js(...a), front = async () => { await D.app.evaluate(({ app, BrowserWindow }) => { app.focus({ steal: true }); BrowserWindow.getAllWindows()[0]?.focus(); }); await sleep(450); };
const native = () => fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map(l => [+l.split(' ')[0], '§' + l.slice(l.indexOf(' ') + 1)]) : [];
/** 글을 치고, 치기 2초 전부터 네 번째 글쇠까지 오간 말을 시간 차례로 적는다 */
async function word(name, w, read) {
  const t0 = Date.now(); tap(KEY[w]); await sleep(400); const v = await read(), ok = v === w, L = [...native(), ...await js(() => LOG)].filter(x => x[0] > t0 - 2200 && x[0] < t0 + 1400).sort((a, b) => a[0] - b[0]); let last = '', at = 0;
  out.push([ok, `${ok ? '통과' : '실패'} ${name}: ${v}`, L.map(([t, s]) => { const same = s === last; last = s; if (same) return ''; const d = t - t0, h = d !== at ? `${d} ` : ''; at = d; return h + s; }).filter(Boolean).join(' ')]); console.log(out.at(-1).slice(1).join('\n')); return ok;
}
const rename = async (w, name) => { await D.page.locator('.th .nm').first().dblclick(); await sleep(300); const ok = await word(name, w, () => js(() => document.activeElement.value)); tap('36'); await sleep(300); return ok; };
const box = () => D.page.locator('.cbox textarea'), chat = (name, w = '안녕') => word(name, w, () => box().inputValue());
const open = async () => { await D.keys(); await D.key('Meta+Alt+Digit1'); await D.wait(900); };
const TRY = {
  '시험과 같은 차례': async s => { await rename('한글', s + ', 이름 1'); await rename('안녕', s + ', 이름 2'); await open(); await front(); await box().click(); await chat(s + ', 채팅'); tap('36'); await sleep(1200); await chat(s + ', 채팅 둘째', '한글'); },
  '채팅이 앱의 첫 한글': async s => { await open(); await front(); await box().click(); await chat(s); },
  '앞으로 부르지 않음': async s => { await rename('한글', s + ', 이름'); await open(); await box().click(); await chat(s + ', 채팅'); },
  '코드로 초점을 줌': async s => { await rename('한글', s + ', 이름'); await open(); await front(); await js(() => document.querySelector('.cbox textarea').focus()); await sleep(500); await chat(s + ', 채팅'); },
  '단추로 열고 바로 침': async s => { await D.keys(); await rename('한글', s + ', 이름'); await D.page.locator('button[aria-label^="Claude"]').first().click(); await sleep(500); await js(() => document.querySelector('.cbox textarea').focus()); await sleep(500); await chat(s + ', 채팅'); },
  '치기 직전에 다시 알림': async s => { await rename('한글', s + ', 이름'); await open(); await front(); await box().click(); await js(() => garak.nudge()); await sleep(250); await chat(s + ', 채팅'); },
  '초점이 온 뒤 여러 번 알림': async s => { await js(() => { const f = () => [120, 500].forEach(t => setTimeout(() => garak.nudge(), t)); addEventListener('focusin', f); addEventListener('pointerup', f); addEventListener('focus', f); }); await rename('한글', s + ', 이름'); await open(); await front(); await box().click(); await sleep(600); await chat(s + ', 채팅'); },
  '누르고 1.5초 뒤에 침': async s => { await rename('한글', s + ', 이름'); await open(); await front(); await box().click(); await sleep(1500); await chat(s + ', 채팅'); },
  '초점이 있는 칸을 다시 누름': async s => { await rename('한글', s + ', 이름'); await open(); await front(); await box().click(); await sleep(700); await box().click(); await chat(s + ', 채팅'); },
  '알림 없음': async s => { await D.app.evaluate(({ ipcMain }) => { ipcMain.removeAllListeners('nudge'); }); await rename('한글', s + ', 이름'); await open(); await front(); await box().click(); await chat(s + ', 채팅'); },
};
(async () => {
  execFileSync('/usr/bin/swiftc', ['-O', path.join(T, 'mac-help.swift'), '-o', HELP], { stdio: 'pipe' }); execFileSync('/usr/bin/clang', ['-fobjc-arc', '-dynamiclib', '-framework', 'AppKit', path.join(__dirname, 'spy.m'), '-o', SPY], { stdio: 'pipe' }); process.env.SPY_LOG = LOG; console.log(help('input', KOR)); await sleep(500);
  for (const [i, [name, f]] of Object.entries(TRY).entries()) {
    if (i % 2 !== PART) continue;
    for (const less of [false, true]) {
    fs.writeFileSync(LOG, ''); D = await driver(); let dead = false; if (less) process.env.SPY_LESS = '1'; else delete process.env.SPY_LESS;
    try {
      process.env.GARAK_APP = copy(); await D.launch(path.join(TMP, 'data' + i)); await D.app.evaluate((_, f) => { try { process.dlopen({ exports: {} }, f); } catch { /* 노드 모듈이 아니라는 오류는 괜찮다 */ } }, SPY); await js(async () => { const m = await import('/app/ui/dialogs.js'); await m.build(app, 'none', { name: '시험' }); }); await D.run('track.new', { kind: 'inst', patch: '스튜디오 그랜드', name: '하나' }); await js(LISTEN); await sleep(300); await front(); await f(name);
    } catch (e) { dead = /closed/.test(e.message); out.push([false, `멈춤 ${name}${less ? '(예전 엿보기)' : ''}: ${e.message}`.slice(0, 160), '']); console.log(out.at(-1)[1], native().slice(-6).map(x => x[1]).join(' ')); } await D.end().catch(() => {}); await sleep(400); if (!dead) break;
    }
  }
  try { help('input', ABC); } catch { /* 없음 */ }
  const E = s => s.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A').slice(0, 3950), full = [...out.filter(o => !o[0]), ...out.filter(o => o[0])].filter(o => o[2]); console.log(`::error title=요약::${E(out.map(o => o[1]).join('\n'))}`); full.slice(0, 20).forEach((o, i) => console.log(`::${i < 10 ? 'notice' : 'warning'} title=기록${i + 1}::${E(o[1] + '\n' + o[2])}`)); process.exit(0);
})();
