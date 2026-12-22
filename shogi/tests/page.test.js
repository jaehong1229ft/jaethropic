// 실제 브라우저로 페이지를 조작하는 시험. Claude 호출은 가짜 함수로 바꿔 끼운다.
// 실행: NODE_PATH=$(npm root -g) node shogi/tests/page.test.js [스크린샷 폴더]
const { chromium } = require('playwright'), assert = require('node:assert'), path = require('node:path');
const url = 'file://' + path.join(__dirname, '..', 'index.html'), shots = process.argv[2];

// mode: ok(후보에서 고름) / illegal(불법수) / limit(한도) / denied(거부) / none(연결 없음)
const mock = mode => {
  window.calls = [];
  if (mode === 'none') return;
  const ask = async (input, o) => {
    window.calls.push(input); await new Promise(r => setTimeout(r, window.delay ?? 60));
    if (o?.signal?.aborted) throw { code: 'cancelled' };
    if (window.mode === 'limit') throw { code: 'rate_limited' };
    if (window.mode === 'denied') throw { code: 'not_granted' };
    return input;
  };
  window.mode = mode;
  const sample = async (i, o) => { await ask(i, o); o.onText?.({ text: '답<b>변</b>' }); return { text: '답<b>변</b>', truncated: false }; };
  sample.json = async (i, o) => { await ask(i, o); if (window.mode === 'illegal') return { move: '1a9i', comment: 'x' }; const m = i.match(/^(\S+) = /m) || i.match(/:\n(\S+) /); return { move: m[1], comment: '시험용 <i>설명</i>입니다.' }; };
  window.claude = { use: async n => n === 'sample' ? sample : null };
};
(async () => {
  const browser = await chromium.launch(), errors = [];
  const open = async (mode, opt = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...opt }), p = await ctx.newPage();
    p.on('pageerror', e => errors.push(e.message)); await p.addInitScript(mock, mode);
    await p.goto(url); await p.waitForSelector('#koma article'); return p;
  };
  const at = (p, f, r) => p.click('#c' + ((r - 1) * 9 + 9 - f)), n = p => p.locator('#kifu li').count();
  const plies = (p, k) => p.waitForFunction(k => document.querySelectorAll('#kifu li').length === k, k, { timeout: 15000 });
  const text = (p, s) => p.locator(s).innerText();
  const step = async (name, f) => { await f(); console.log('통과:', name); };

  await step('내 수 → Claude 수, 설명은 글자 그대로 표시', async () => {
    const p = await open('ok'); await at(p, 7, 7); assert.equal(await p.locator('.can').count(), 1);
    await at(p, 7, 6); await plies(p, 2);
    assert.match(await text(p, '#log'), /시험용 <i>설명<\/i>/); assert.match(await text(p, '#kifu'), /▲7六歩\(77\)/);
    const prompt = await p.evaluate(() => calls[0]); assert.match(prompt, /너는 △/); assert.match(prompt, /예상 수순/);
    if (shots) require('node:fs').writeFileSync(shots + '/prompt.txt', prompt);
    await p.fill('#q', '왜?'); await p.click('#send'); await p.waitForFunction(() => /답<b>변/.test(document.querySelector('#log').innerText));
    await p.click('#hint'); await p.waitForSelector('.hint', { timeout: 15000 }); assert.match(await text(p, '#say'), /엔진 추천/);
    if (shots) await p.screenshot({ path: shots + '/wide.png' });
    await p.reload(); await plies(p, 2); await p.click('#undo'); assert.equal(await n(p), 0);
  });
  await step('생각하는 동안 기보를 넘기거나 무르기를 해도 꼬이지 않는다', async () => {
    const p = await open('ok'); await p.evaluate(() => window.delay = 1200); await at(p, 7, 7); await at(p, 7, 6); await p.click('#prev'); await plies(p, 2);
    await at(p, 2, 7); await at(p, 2, 6); await p.waitForTimeout(300); await p.click('#undo'); await p.waitForTimeout(2500); assert.equal(await n(p), 2);
  });
  await step('불법수와 한도 초과는 숨기지 않고 고르게 한다', async () => {
    const p = await open('illegal'); await at(p, 7, 7); await at(p, 7, 6); await p.getByText('다시 고르게 하기').waitFor(); assert.equal(await n(p), 1);
    await p.evaluate(() => window.mode = 'limit'); await p.click('text=다시 고르게 하기'); await p.getByText('사용량 한도').waitFor();
    await p.click('text=엔진이 이 수를 두기'); await plies(p, 2); assert.match(await text(p, '#log'), /엔진이 골랐습니다/);
  });
  await step('사용 거부 뒤에는 엔진과 계속 둔다', async () => {
    const p = await open('denied'); await at(p, 7, 7); await at(p, 7, 6); await p.click('text=엔진이 이 수를 두기'); await plies(p, 2); assert.match(await text(p, '#mode'), /엔진만/);
  });
  await step('Claude 없이 열면 엔진이 상대한다', async () => {
    const p = await open('none'); await p.getByText('엔진이 상대합니다').waitFor(); await at(p, 7, 7); await at(p, 7, 6); await plies(p, 2);
  });
  await step('Claude 혼자 두기 + 내가 후수 + 기물 떼기', async () => {
    const p = await open('ok'); await p.click('#new'); if (shots) await p.screenshot({ path: shots + '/dialog.png' });
    await p.check('#o2'); await p.selectOption('#me', '1'); await p.click('#start'); await plies(p, 1);
    assert.match(await p.evaluate(() => calls.at(-1)), /둘 수 있는 모든 수/); assert.match(await text(p, '#who0'), /△후수/);
    await p.click('#new'); await p.selectOption('#me', '0'); await p.selectOption('#hc', '4'); await p.click('#start'); await plies(p, 1);
    assert.match(await text(p, '#kifu'), /^\s*1\s*△/); await p.click('#quit'); await p.click('#quit'); await p.getByText('복기 부탁하기').waitFor();
  });
  await step('승격 선택, 손기물, 외통 종료', async () => {
    const p = await open('none');
    const g = (moves, o = {}) => p.evaluate(([moves, o]) => localStorage.setItem('shogi-v1', JSON.stringify({ G: { v: 1, opp: 'engine', lv: 0, me: 0, hc: 0, moves, by: moves.map((_, i) => i % 2 ? 'engine' : 'me'), ev: [], log: [], end: null, ...o }, ui: { hangul: true, sound: false } })), [moves, o]);
    await g(['7g7f', '3c3d']); await p.reload(); await at(p, 8, 8); await at(p, 2, 2); await p.waitForSelector('.ask'); if (shots) await p.screenshot({ path: shots + '/promote.png' });
    await p.click('.ask button:first-of-type'); await plies(p, 4); assert.match(await text(p, '#kifu'), /▲22각승격\(88\)/);
    assert.equal(await p.locator('#dai0 button').count(), 1); await p.click('#dai0 button'); assert.ok(await p.locator('.can').count() > 20);
    // 엔진 대국에서 나온 37수 외통 수순. 마지막 수(32에 금 놓기)를 화면에서 직접 둔다
    await g('7g7f 8b9b 3i4h 3c3d 2g2f 7a6b 6i5h 6a5b 2f2e 2b3c 2e2d 3c8h+ 7i8h 2c2d 2h2d B*2b 8h7g P*2h 2d2h 4a3b P*2d 3b4b 2d2c+ 2b4d P*2b 2a3c 2b2a+ 5a4a 2a3a 4a3a S*3b 4b3b 2c3b 3a3b B*2c 3b3a'.split(' ')); await p.reload(); await plies(p, 36);
    await p.click('#dai0 button[aria-label*="금장"]'); await at(p, 3, 2); await plies(p, 37); assert.match(await text(p, '#say'), /외통\. 37수 만에 이겼습니다/);
    if (shots) await p.screenshot({ path: shots + '/mate.png' });
    await p.click('#undo'); await plies(p, 36); assert.match(await text(p, '#say'), /내 차례/);
  });
  for (const [w, h] of [[390, 844], [720, 860]]) await step(`${w}px 화면에서 가로 넘침 없음`, async () => {
    const p = await open('ok', { viewport: { width: w, height: h } }); await at(p, 7, 7); await at(p, 7, 6); await plies(p, 2); await at(p, 2, 7);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (shots) await p.screenshot({ path: `${shots}/w${w}.png`, fullPage: true });
  });
  await step('어두운 화면', async () => { const p = await open('ok', { colorScheme: 'dark' }); if (shots) await p.screenshot({ path: shots + '/dark.png' }); });
  assert.deepEqual(errors, []); await browser.close(); console.log('모두 통과');
})().catch(e => { console.error('실패:', e); process.exit(1); });
