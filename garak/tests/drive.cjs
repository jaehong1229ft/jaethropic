// 앱을 띄우고 마우스와 키보드로 다루는 도구. app.test.cjs와 mac.test.cjs가 함께 쓴다.
//   GARAK_APP       설치한 앱의 실행 파일(맥)
//   GARAK_ELECTRON  Electron 실행 파일(리눅스). 이때는 이 폴더의 코드를 바로 띄운다
//   GARAK_ARGS      앱에 덧붙일 말. 그래픽 장치가 없는 맥에서는 --disable-gpu
//   GARAK_SHOTS     화면을 그림으로 남길 폴더
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process'), { _electron } = require('playwright'), mock = require('./mock-ai.cjs');
const ROOT = path.join(__dirname, '..'), MAC = process.platform === 'darwin', CMD = MAC ? 'Meta' : 'Control';
const SLOW = +process.env.GARAK_SLOW || 1;      // 느린 곳(화면을 소프트웨어로 그리는 인텔 맥)에서는 기다리는 시간을 이만큼 늘린다

const live = new Set(), sleep = ms => new Promise(ok => setTimeout(ok, ms)), limit = ms => new Promise(ok => setTimeout(ok, ms * SLOW).unref()); // live는 띄워 둔 앱의 프로세스, limit는 기다릴 한계
/** 이 시험이 띄운 프로그램들의 번호 */
const children = () => spawnSync('pgrep', ['-P', String(process.pid)], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map(Number);
/** 이어지지 못한 앱을 끄면 Playwright 안에서 "Process failed to launch!"가 뒤늦게 터진다. 다시 띄우면 되는 일이므로 시험의 실패로 세지 않게 흘려보낸다 */
let hushed = false; const hush = () => { if (hushed) return; hushed = true; const emit = process.emit; process.emit = function (name, e) { return name === 'unhandledRejection' && /failed to launch/.test(e?.message) || emit.apply(this, arguments); }; };
/** 맥의 확인 창(키체인 암호, 권한)이 앱을 붙잡으면 시험도 끝없이 기다린다. 시험 하나가 sec초를 넘기면 화면을 찍고 띄운 앱을 모두 꺼서, 어느 시험이 멈췄는지 남긴다 */
function guard(test, sec) {
  let clock; test.afterEach(() => clearTimeout(clock)); test.beforeEach(t => { clock = setTimeout(() => {
    console.log(`멈춤: '${t.name}'이 ${sec * SLOW}초 안에 끝나지 않아 앱을 끈다`); if (MAC && process.env.GARAK_SHOTS) spawnSync('/usr/sbin/screencapture', ['-x', path.join(process.env.GARAK_SHOTS, 'stuck.png')], { timeout: 10000 }); for (const p of live) p.kill('SIGKILL');
  }, sec * 1000 * SLOW); });
}
/** Claude와 GPT는 이 컴퓨터 안의 가짜 서버가 대신한다(요금이 나가지 않는다) */
async function driver() {
  const claude = await mock.anthropic(), gpt = await mock.openai(), D = { claude, gpt, errors: [], ROOT, MAC, CMD, app: null, page: null };
  /** 앱을 띄운다. 설정과 자동 저장은 시험용 폴더에 둔다. exe는 따로 베껴 둔 앱을 띄울 때 쓴다 */
  D.launch = async (data, { env: more, exe = process.env.GARAK_APP } = {}) => {
    const env = { ...process.env, GARAK_TEST: '1', GARAK_DATA: data, GARAK_CLAUDE_URL: claude.url, GARAK_OPENAI_URL: gpt.url + '/v1', ...more };
    // 여러 개를 한꺼번에 띄우면 Playwright가 앱의 메인 프로세스와 이어지지 못하고 끝없이 기다릴 때가 있다(앱은 멀쩡히 떠 있다). 답이 없으면 이번에 띄운 것을 끄고 다시 띄운다
    const how = exe ? { executablePath: exe, args: (process.env.GARAK_ARGS || '').split(' ').filter(Boolean), env } : { executablePath: process.env.GARAK_ELECTRON, args: ['--no-sandbox', ROOT], env };
    for (let n = 1; ; n++) {
      const old = new Set(children()), up = await Promise.race([_electron.launch(how).catch(e => e), limit(40000)]); D.app = up?.evaluate ? up : null;
      if (D.app) { const p = D.app.process(); live.add(p); p.once('exit', () => live.delete(p)); if (await Promise.race([D.app.evaluate(() => true).catch(() => false), limit(10000)])) break; }
      hush(); for (const id of children()) if (!old.has(id)) try { process.kill(id, 'SIGKILL'); } catch { /* 이미 꺼졌다 */ }
      if (n === 3) throw up instanceof Error ? up : new Error('띄운 앱과 이어지지 못했다'); console.log('앱과 이어지지 못해 다시 띄운다');
    }
    await D.attach(await D.app.firstWindow()); await D.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1320, 820)); await D.wait(300);
  };
  /** 창을 새로 열었을 때도 이어서 다룬다 */
  D.attach = async page => {
    D.page = page; page.setDefaultTimeout(10000 * SLOW); page.on('pageerror', e => D.errors.push(e.stack)); page.on('console', m => { if (m.type() === 'error' && !/XNNPACK|Failed to load resource/.test(m.text())) D.errors.push(m.text()); });
    await page.waitForFunction(() => window.app?.ready, null, { timeout: 30000 * SLOW });
  };
  /** 앱을 끄고, 완전히 끝날 때까지 기다린다. 답이 없으면 강제로 끈다 */
  D.quit = async () => { let c; try { c = D.app.process(); } catch { return; /* 이미 꺼졌다 */ } const gone = new Promise(ok => { if (c.exitCode != null || c.signalCode) ok(); else c.once('exit', ok); }); D.app.evaluate(({ app }) => app.exit(0)).catch(() => {}); await Promise.race([gone, sleep(8000 * SLOW).then(() => c.kill('SIGKILL') && gone)]); };
  D.end = async () => { await D.quit(); claude.close(); gpt.close(); };
  /** 시험용 폴더를 지운다. 크롬의 다른 프로세스가 끝나면서 파일을 더 쓸 수 있으므로, 남아 있으면 처음부터 다시 지운다 */
  D.sweep = async dir => { for (let i = 0; ; i++) try { return fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { if (i > 12) throw e; await sleep(250); } };
  D.js = (f, a) => D.page.evaluate(f, a);
  /** 화면이 다시 그려질 때까지 기다린다. 앱은 바뀐 것을 다음 화면 갱신 때 그리므로, 느린 컴퓨터에서는 정한 시간만 기다리면 옛 자리를 누른다.
      갱신이 멈춘 창(가려진 창)에서는 3초 뒤에 넘어간다 */
  D.drawn = () => D.js(() => new Promise(ok => { const t = setTimeout(ok, 3000); let n = 3; const f = () => { if (--n) return requestAnimationFrame(f); clearTimeout(t); ok(); }; requestAnimationFrame(f); })).catch(() => {});
  D.wait = async ms => { await D.page.waitForTimeout(ms * SLOW); await D.drawn(); };
  /** 조건이 맞을 때까지 기다린다. 얼마나 걸릴지 모르는 일에는 wait 대신 이것을 쓴다 */
  D.until = (f, a = null, ms = 20000) => D.page.waitForFunction(f, a, { timeout: ms * SLOW });
  D.run = (id, p = {}) => D.js(async ([id, p]) => { await app.run(id, p, { quiet: true }); }, [id, p]).then(D.drawn); D.key = async k => { await D.page.keyboard.press(k); await D.wait(180); };
  D.shot = async n => { if (process.env.GARAK_SHOTS) await D.page.screenshot({ path: path.join(process.env.GARAK_SHOTS, n + '.png') }); };
  /** 트랙 화면의 (박, 몇 번째 트랙, 트랙 안 높이 0~1)을 창 좌표로 바꾼다 */
  D.at = (b, row, up = .3) => D.js(([b, row, up]) => { const A = app.arr, q = A.lanes.getBoundingClientRect(), r = A.R[row]; return [q.left + A.xOf(b), q.top + r.y - A.y + r.h * up]; }, [b, row, up]);
  D.click = async (...p) => { await D.page.mouse.click(...await D.at(...p)); await D.wait(200); };
  D.drag = async (...P) => { const Q = []; for (const p of P) Q.push(await D.at(...p)); const m = D.page.mouse; await m.move(...Q[0]); await m.down(); for (const q of Q.slice(1)) await m.move(...q, { steps: 6 }); await m.up(); await D.wait(250); };
  D.P = f => D.js('(' + f + ')(app.P)');
  /** 여는 창과 저장 창에 미리 답해 둔다 */
  D.answer = (kind, list) => D.app.evaluate(({ dialog }, [kind, list]) => { if (kind === 'open') dialog.showOpenDialog = async () => ({ canceled: false, filePaths: list }); else dialog.showSaveDialog = async () => ({ canceled: false, filePath: list[0] }); }, [kind, list]);
  D.openFiles = async (...f) => { await D.answer('open', f); await D.run('file.open'); await D.wait(900); };
  D.talk = async (who, text) => { const p = D.page, n = await D.js(w => app.talks[w].items.length, who); await p.locator('.cbox textarea').click(); await p.locator('.cbox textarea').fill(text); await p.keyboard.press('Enter'); await D.answered(who, n); };
  D.answered = async (who, n) => { await D.page.waitForFunction(([w, n]) => !app.talks[w].busy && app.talks[w].items.length > n, [who, n], { timeout: 25000 * SLOW }); await D.wait(200); };
  /** 시험용 API 키를 넣고 두 AI를 API 방식으로 돌려 둔다 */
  D.keys = () => D.js(async () => { await garak.ai.ask('setKey', 'claude', 'sk-ant-test-0123456789'); await garak.ai.ask('setKey', 'gpt', 'sk-test-0123456789abcdef'); app.setPref('ai', { ...app.prefs.ai, mode: { claude: 'api', gpt: 'api' } }); });
  return D;
}
/** 가짜 AI에게 '이 도구들을 이 순서로 써라'라고 시키는 글 */
const order = calls => `{{${JSON.stringify(calls)}}}`;
module.exports = { driver, order, guard, ROOT, MAC, CMD };
