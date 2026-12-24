// 임시 실험: 진짜 한글 입력기로 칠 때 글자가 갈라지거나 사라지는 까닭을 찾는다. 찾으면 지운다.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { execFileSync, spawnSync } = require('node:child_process');
const T = path.join(__dirname, '../../gyeop/tests'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ime-')), HELP = path.join(TMP, 'help'), SPY = path.join(TMP, 'spy.dylib'), LOG = path.join(TMP, 'spy.log'), WHAT = process.argv[2];
const sleep = ms => new Promise(r => setTimeout(r, ms)), help = (...a) => { const r = spawnSync(HELP, a, { encoding: 'utf8', timeout: 60000 }); if (r.status) throw new Error(r.stdout || r.stderr); return r.stdout.trim(); };
const KOR = 'com.apple.inputmethod.Korean.2SetKorean', ABC = 'com.apple.keylayout.ABC', type = s => help('keys', s.split(' ').flatMap(k => [k + '+', k + '-']).join(' '));
const WORD = ['한글', '5 40 1 15 46 3'], LINE = ['안녕하세요 한글을 적습니다', '2 40 1 1 32 2 5 40 17 35 2 16 49 5 40 1 15 46 3 2 46 3 49 13 38 15 17 46 12 1 37 14 40'];
const toggle = async () => { help('input', ABC); await sleep(400); help('input', KOR); await sleep(400); }, out = [];
const LISTEN = () => { window.log = []; const S = { compositionstart: '시작', compositionupdate: '조합', compositionend: '끝', input: '입력', focusin: '초점', focusout: '초점잃음', keydown: '키' }; for (const k in S) document.addEventListener(k, e => log.push([Date.now(), `${S[k]}${e.data != null ? ':' + e.data : k === 'keydown' ? ':' + e.key + (e.isComposing ? '*' : '') : ''}`]), true); };
const native = () => { const t = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : ''; fs.writeFileSync(LOG, ''); return t.trim().split('\n').filter(Boolean).map(l => [+l.split(' ')[0], l.slice(l.indexOf(' ') + 1)]); };
async function trial(name, [want, keys], ready, read, dom, after) {
  await ready?.(); native(); await dom(); const t0 = Date.now(); let err = ''; try { type(keys); } catch (e) { err = e.message; } await sleep(500); const v = await read(), ev = await dom(), nat = native(); let last = '';
  const N = nat.map(([, s]) => s).filter(s => { const same = s === last && /=/.test(s); last = s; return !same; }).join(' ');
  out.push([`${v === want ? '통과' : '실패'} ${name}: ${v}${err}`, ev.map(e => `${e[0] - t0} ${e[1]}`).join(' | '), N]); console.log(out.at(-1).join('\n')); await after?.();
}
const VER = { new: '46.0.0-beta.7', now: '45.8.2', old: '44.13.3' };
function electron(v) { const d = `/tmp/el-${v}`, f = d + '/Electron.app/Contents/MacOS/Electron'; if (!fs.existsSync(f)) { fs.mkdirSync(d, { recursive: true }); execFileSync('/bin/bash', ['-c', `cd ${d} && curl -fsSL --retry 3 -o z.zip https://github.com/electron/electron/releases/download/v${v}/electron-v${v}-darwin-arm64.zip && unzip -q z.zip`]); } return f; }
async function open(v, env = {}) {
  spawnSync('/usr/bin/defaults', ['delete', 'com.github.Electron']); const { _electron } = require('playwright'), app = await _electron.launch({ executablePath: electron(v), args: [path.join(__dirname, 'bare')], env: { ...process.env, SPY_LOG: LOG, ...env } }), p = await app.firstWindow(); await p.waitForLoadState();
  await app.evaluate((_, f) => { try { process.dlopen({ exports: {} }, f); } catch { /* 노드 모듈이 아니라는 오류는 괜찮다 */ } }, SPY); await p.evaluate(LISTEN); await app.evaluate(({ app, BrowserWindow }) => { app.focus({ steal: true }); BrowserWindow.getAllWindows()[0].focus(); }); await sleep(900);
  const B = { app, p, end: () => app.evaluate(({ app }) => app.exit(0)).catch(() => {}), dom: () => p.evaluate(() => log.splice(0)), val: id => () => p.evaluate(id => document.getElementById(id)?.value, id), at: id => async () => { await p.locator('#' + id).click(); await sleep(250); }, set: (f, a) => p.evaluate(f, a), poke: () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F24' })) };
  B.go = (name, w, id, ready, after) => trial(name, w, ready || B.at(id), B.val(id), B.dom, after); return B;
}
/** 켠 직후 첫 글자: 조건마다 앱을 새로 켠다 */
async function first() {
  const one = async (name, v, env, w = WORD, id = 'a', ready) => { let B; try { B = await open(v, env); await B.go('첫 글자, ' + name, w, id, ready?.(B)); } catch (e) { out.push([`멈춤 ${name}: ${e.message}`.slice(0, 300), '', '']); } await B?.end(); await sleep(400); };
  await one('그대로 ' + VER.now, VER.now); await one('크롬 160 ' + VER.new, VER.new); await one('예전 ' + VER.old, VER.old); await one('자동 수정 끔', VER.now, { BARE_MODE: 'spell' }); await one('예측까지 끔', VER.now, { BARE_MODE: 'predict' }); await one('칸 속성으로 끔', VER.now, { BARE_MODE: 'attrs' });
  await one('표시 속성 없음(엿보기로 바꿈)', VER.now, { SPY_ATTR: 'none' }); await one('바꿔넣기 속성만 없음(엿보기로 바꿈)', VER.now, { SPY_ATTR: 'norep' }); await one('글자가 있던 칸', VER.now, {}, ['가한글', WORD[1]], 'c', B => async () => { await B.at('c')(); await B.p.keyboard.press('End'); await sleep(200); });
}
/** 옛 커서 자리: 한 번 켠 앱에서 이어서 */
async function stale() {
  const B = await open(VER.now), { go, at, set, poke } = B, esc = async () => { type('53'); await sleep(200); }, right = async () => { type('124'); await sleep(200); }, way = w => set(w => { how = w; }, w);
  await go('준비', WORD, 'a', null, esc);
  for (const [w, n] of [['plain', '그냥 비움'], ['refocus', '비우고 초점 다시'], ['erase', '모두 고르고 지우기 명령'], ['swap', '새 칸으로 바꿈']]) await go('Enter로 보내기, ' + n, WORD, 'd', async () => { await way(w); await at('d')(); await set(() => { $('d').value = ''; }); type(WORD[1]); type('36'); await sleep(400); }, right);
  for (const [w, n] of [['', '그대로'], ['refocus', '신호 안에서 초점 다시'], ['erase', '신호 안에서 지우기 명령']]) await go('새 칸에 나중에 초점, ' + n, WORD, 'n', async () => { await at('late')(); if (w) { await way(w); await poke(); await sleep(250); } }, right);
  await go('새 칸에 바로 초점', WORD, 'n', at('now'), right); const named = async () => { await set(() => { document.activeElement.blur(); $('e').value = '이름 하나'; $('e').focus(); $('e').select(); }); await sleep(250); }; await go('이름 고치기, 신호 안에서 초점 다시', WORD, 'e', async () => { await named(); await way('refocus'); await poke(); await sleep(250); }, right); await B.end();
}
/** 갈라진 첫 글자 모으기: 글마다 앱을 새로 켠다 */
async function mend() {
  const src = fs.readFileSync(path.join(T, '../app/ui/hangul.js'), 'utf8') + '\ninstallHangul();';
  for (const w of [WORD, LINE, ['값도 없다', '15 40 12 17 14 4 49 2 38 12 17 14 40'], ['과자', '15 4 40 13 40'], ['하나', '5 40 1 40'], ['ㅋㅋ', '6 6'], ['그리고', '15 46 3 37 15 4']]) { let B; try { B = await open(VER.now); await B.p.addScriptTag({ type: 'module', content: src }); await sleep(200); await B.go('모으기 ' + w[0], w, 'a'); } catch (e) { out.push([`멈춤 ${w[0]}: ${e.message}`.slice(0, 300), '', '']); } await B?.end(); await sleep(300); }
}
(async () => {
  execFileSync('/usr/bin/swiftc', ['-O', path.join(T, 'mac-help.swift'), '-o', HELP], { stdio: 'pipe' }); execFileSync('/usr/bin/clang', ['-fobjc-arc', '-dynamiclib', '-framework', 'AppKit', path.join(__dirname, 'spy.m'), '-o', SPY], { stdio: 'pipe' }); process.env.SPY_LOG = LOG; console.log(help('input', KOR)); await sleep(500);
  try { await { first, stale, mend }[WHAT](); } catch (e) { out.push([`멈춤: ${e.message}`, e.stack, '']); } try { help('input', ABC); } catch { /* 없음 */ }
  const E = s => s.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A').slice(0, 3900), full = out.filter(o => o[1] || o[2]); console.log(`::error title=요약::${E(out.map(o => o[0]).join('\n'))}`); for (const [i, o] of full.entries()) { console.log(`::${i < 10 ? 'notice' : 'warning'} title=기록${i + 1}::${E(o[0] + '\n' + o[2] + '\n' + o[1])}`); } process.exit(0);
})();
