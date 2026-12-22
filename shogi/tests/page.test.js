// 실제 브라우저로 페이지를 조작하는 시험. Claude 호출은 가짜 함수로 바꿔 끼운다.
// 실행: NODE_PATH=$(npm root -g) node shogi/tests/page.test.js [스크린샷 폴더]
const { chromium } = require('playwright'), assert = require('node:assert'), path = require('node:path');
const url = 'file://' + path.join(__dirname, '..', 'index.html'), shots = process.argv[2];

// mode: ok(후보에서 고름) / illegal(불법수) / limit(한도) / denied(거부) / none(연결 없음)
const mock = mode => {
  window.calls = [];
  if (mode === 'none') return;
  const ask = async (input, o) => {
    window.calls.push(typeof input === 'string' ? input : input.map(x => x.content).join('\n---\n')); await new Promise(r => setTimeout(r, window.delay ?? 60));
    if (o?.signal?.aborted) throw { code: 'cancelled' };
    if (window.mode === 'limit') throw { code: 'rate_limited' };
    if (window.mode === 'denied') throw { code: 'not_granted' };
    return input;
  };
  window.mode = mode;
  const sample = async (i, o) => { await ask(i, o); o.onText?.({ text: '답<b>변</b>' }); return { text: '답<b>변</b>', truncated: false }; };
  sample.json = async (i, o) => { await ask(i, o); if (window.mode === 'illegal') return { move: '1a9i', comment: 'x' }; const m = i.match(/^(\S+) = /m) || i.match(/:\n(\S+) /); return { move: m[1], mood: 'smug', comment: '시험용 <i>설명</i>이야.' }; };
  const json = sample.json; sample.json = (i, o) => o.webSearch ? ask(i, o).then(() => window.sky ?? { temp: 31, sky: 'clear', source: 'https://example.com/w' }) : json(i, o);
  sample.limits = async () => ({ webSearch: true });
  const doc = k => ({ get: async () => { const v = await window.dbGet?.(k); return { exists: !!v, data: () => v, metadata: { fromCache: false } }; }, set: async v => window.dbSet?.(k, v) });
  const caps = { sample, user: { id: async () => 'u1' }, db: { doc } };
  window.claude = { use: async n => (n === 'sample' || window.dbGet) && caps[n] || null };
};
(async () => {
  const browser = await chromium.launch(), errors = [];
  const open = async (mode, { cloud, date, slow, fake, ...opt } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...opt }), p = await ctx.newPage();
    if (cloud) { await p.exposeFunction('dbGet', async k => { const v = cloud[k] || null; if (slow) await new Promise(r => setTimeout(r, slow)); return v; }); await p.exposeFunction('dbSet', (k, v) => { cloud[k] = v; }); }
    if (date) await p.clock.setFixedTime(new Date(date)); if (fake) await p.clock.install();
    p.on('pageerror', e => errors.push(e.message)); await p.addInitScript(mock, mode);
    await p.goto(url); await p.waitForSelector('#koma article'); await p.waitForFunction(() => !document.querySelector('.enter')); return p;
  };
  const at = (p, f, r) => p.click('#c' + ((r - 1) * 9 + 9 - f)), n = p => p.locator('#kifu li').count();
  const plies = (p, k) => p.waitForFunction(k => document.querySelectorAll('#kifu li').length === k, k, { timeout: 15000 });
  const text = (p, s) => p.locator(s).innerText();
  const queue = [], step = (name, f) => queue.push([name, f]);   // 단계마다 브라우저 창이 따로라서 동시에 돌려도 된다

  step('내 수 → Claude 수, 설명은 글자 그대로 표시', async () => {
    const p = await open('ok'); await at(p, 7, 7); assert.equal(await p.locator('.can').count(), 1);
    await at(p, 7, 6); await plies(p, 2);
    assert.match(await text(p, '#log'), /시험용 <i>설명<\/i>이야/); assert.match(await text(p, '#kifu'), /▲7六歩\(77\)/);
    const prompt = await p.evaluate(() => calls[0]); assert.match(prompt, /너는 △/); assert.match(prompt, /예상 수순/); assert.match(prompt, /너는 Clawd다/); assert.match(prompt, /방 상황: \d+월/); assert.equal(await text(p, '#words'), '시험용 <i>설명</i>이야.');
    if (shots) require('node:fs').writeFileSync(shots + '/prompt.txt', prompt);
    await p.fill('#q', '왜?'); await p.click('#send'); await p.waitForFunction(() => /답<b>변/.test(document.querySelector('#log').innerText));
    await p.click('#hint'); await p.waitForSelector('.hint', { timeout: 15000 }); assert.match(await text(p, '#say'), /엔진 추천/);
    if (shots) await p.screenshot({ path: shots + '/wide.png' });
    await p.reload(); await plies(p, 2); await p.click('#undo'); assert.equal(await n(p), 0);
  });
  step('생각하는 동안 기보를 넘기거나 무르기를 해도 꼬이지 않는다', async () => {
    const p = await open('ok'); await p.evaluate(() => window.delay = 1200); await at(p, 7, 7); await at(p, 7, 6); await p.click('#prev'); await plies(p, 2);
    await at(p, 2, 7); await at(p, 2, 6); await p.waitForTimeout(300); await p.click('#undo'); await p.waitForTimeout(2500); assert.equal(await n(p), 2);
  });
  step('불법수와 한도 초과는 숨기지 않고 고르게 한다', async () => {
    const p = await open('illegal'); await at(p, 7, 7); await at(p, 7, 6); await p.getByText('다시 고르게 하기').waitFor(); assert.equal(await n(p), 1);
    await p.evaluate(() => window.mode = 'limit'); await p.click('text=다시 고르게 하기'); await p.getByText('사용량 한도').waitFor();
    await p.click('text=엔진이 이 수를 두기'); await plies(p, 2); assert.match(await text(p, '#log'), /엔진한테 물어보고/);
  });
  step('사용 거부 뒤에는 엔진과 계속 둔다', async () => {
    const p = await open('denied'); await at(p, 7, 7); await at(p, 7, 6); await p.click('text=엔진이 이 수를 두기'); await plies(p, 2); assert.match(await text(p, '#mode'), /준비된 대사만/);
  });
  step('Claude 없이 열면 엔진이 상대한다', async () => {
    const p = await open('none'); await p.getByText('Claude에 연결되지 않아').waitFor(); await at(p, 7, 7); await at(p, 7, 6); await plies(p, 2);
  });
  step('Claude 혼자 두기 + 내가 후수 + 기물 떼기', async () => {
    const p = await open('ok'); await p.click('#new'); if (shots) await p.screenshot({ path: shots + '/dialog.png' });
    await p.check('#o2'); await p.selectOption('#me', '1'); await p.click('#start'); await plies(p, 1);
    assert.match(await p.evaluate(() => calls.at(-1)), /둘 수 있는 모든 수/); assert.match(await text(p, '#who0'), /△후수/);
    await p.click('#new'); await p.selectOption('#me', '0'); await p.selectOption('#hc', '4'); await p.click('#start'); await plies(p, 1);
    assert.match(await text(p, '#kifu'), /^\s*1\s*△/); await p.click('#quit'); await p.click('#quit'); await p.getByText('복기 부탁하기').waitFor(); assert.match(await text(p, '#log'), /전적 0승 1패/);
  });
  step('승격 선택, 손기물, 외통 종료', async () => {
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
  for (const [date, name, season] of [['2026-12-24T20:00', '크리스마스', 'winter'], ['2027-02-07T11:00', '설날', 'winter'], ['2027-02-14T18:10', '밸런타인데이', 'winter'], ['2027-04-10T14:00', null, 'spring'], ['2027-05-05T14:00', '어린이날', 'spring'], ['2027-08-03T14:00', null, 'summer'], ['2027-09-15T21:00', '추석', 'autumn'], ['2027-10-31T21:00', '핼러윈', 'autumn']]) step(`${date.slice(0, 10)} 방: ${name || season}`, async () => {
    const p = await open('ok', { date }); assert.equal(await p.getAttribute('body', 'data-season'), season); if (name) assert.match(await text(p, '#room'), new RegExp(name));
    assert.equal(await p.locator('#gar svg').count(), name ? 1 : 0); if (shots) await p.screenshot({ path: `${shots}/day-${date.slice(5, 10)}.png` });
  });
  step('날씨 검색, 직접 고르기, 실패 안내', async () => {
    const p = await open('ok'); await p.click('#room'); await p.fill('#pcity', '서울'); await p.fill('#pname', '민수'); await p.click('#wget'); await p.getByText('31°C 맑음 (').waitFor(); assert.equal(await p.getAttribute('#wmsg a', 'href'), 'https://example.com/w');
    assert.ok(await p.locator('#clawd .fx-fan').count()); if (shots) await p.screenshot({ path: shots + '/roomdlg.png' });
    await p.evaluate(() => window.sky = { temp: null }); await p.click('#wget'); await p.getByText('오늘 날씨를 찾지 못했습니다').waitFor();
    await p.selectOption('#wsky', 'snow'); await p.fill('#wtemp', '-7'); await p.locator('#wtemp').blur(); assert.match(await text(p, '#room'), /-7°C 눈/); assert.equal(await p.locator('#clawd .fx-fan').count(), 0);
    await p.click('#rform button[type=submit]'); await at(p, 7, 7); await at(p, 7, 6); await plies(p, 2); assert.match(await p.evaluate(() => calls.at(-1)), /사용자\(민수\).*[\s\S]*바깥 날씨 눈, -7도/); if (shots) await p.screenshot({ path: shots + '/snow.png' });
  });
  step('다른 기기에서 대국, 전적, 대화가 이어진다', async () => {
    const cloud = {}, a = await open('ok', { cloud }); await at(a, 7, 7); await at(a, 7, 6); await plies(a, 2); await a.fill('#q', '안녕'); await a.click('#send'); await a.waitForTimeout(1500); assert.ok(cloud['data/users/u1/save']);
    const b = await open('ok', { cloud }); await plies(b, 2); assert.match(await text(b, '#log'), /안녕/); await at(b, 2, 7); await at(b, 2, 6); await plies(b, 4); await b.waitForTimeout(1300);
    await a.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))); await plies(a, 4);
  });
  step('불러오기 전에 두기 시작해도 저장된 이름과 대화가 남는다', async () => {
    const old = { G: { v: 1, moves: [], by: [], ev: [] }, ui: {}, P: { name: '민수', log: [{ who: 'me', text: '예전 대화' }], rec: { w: 3, l: 1, d: 0 } }, t: Date.now() - 1e6 }, cloud = {}; cloud['data/users/u1/save'] = { json: JSON.stringify(old), t: old.t };
    const p = await open('ok', { cloud, slow: 4000 }); await at(p, 7, 7); await at(p, 7, 6); await p.waitForFunction(() => /예전 대화/.test(document.querySelector('#log').innerText), null, { timeout: 9000 }); await plies(p, 2);
    await p.waitForTimeout(1300); const s = JSON.parse(cloud['data/users/u1/save'].json); assert.equal(s.P.name, '민수'); assert.equal(s.P.rec.w, 3); assert.equal(s.G.moves.length, 2);
  });
  step('콕 찌르기와 가만히 있을 때의 행동', async () => {
    const p = await open('ok', { fake: true }); await p.click('#clawd'); const before = await text(p, '#words'); assert.ok(before.length > 2);
    await p.evaluate(() => { Math.random = () => .1; }); for (let i = 0; i < 60 && !await p.locator('#clawd.sip').count(); i++) await p.clock.runFor(1000);   // 가짜 시계를 1초씩 돌린다
    assert.ok(await p.locator('#clawd.sip').count()); if (shots) { await p.waitForTimeout(1300); await p.screenshot({ path: shots + '/sip.png' }); }
    await p.clock.runFor(4000); assert.equal(await p.locator('#clawd.sip').count(), 0); await p.clock.fastForward(300000); await p.clock.runFor(46000); assert.ok(await p.locator('#clawd .fx-float').count()); if (shots) await p.screenshot({ path: shots + '/sleepy.png' });
    assert.equal(await p.evaluate(() => calls.length), 0);
  });
  step('팔을 뻗어 기물을 옮긴다', async () => {
    const p = await open('ok'); await at(p, 7, 7); await at(p, 7, 6); await p.waitForSelector('#arm .got svg'); await p.waitForTimeout(120); if (shots) await p.screenshot({ path: shots + '/arm.png' }); await plies(p, 2); await p.waitForFunction(() => !document.querySelector('#arm'));
  });
  for (const [w, h] of [[390, 844], [720, 860]]) step(`${w}px 화면에서 가로 넘침 없음`, async () => {
    const p = await open('ok', { viewport: { width: w, height: h } }); await at(p, 7, 7); await at(p, 7, 6); await plies(p, 2); await at(p, 2, 7);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (shots) await p.screenshot({ path: `${shots}/w${w}.png`, fullPage: true });
  });
  for (const [w, h] of [[360, 740], [600, 900], [1010, 800], [1280, 860]]) step(`${w}px 방 배치: 소품은 탁자 선에 맞고 Clawd는 판 가운데`, async () => {
    const p = await open('ok', { viewport: { width: w, height: h }, date: '2027-04-10T14:00' }), box = s => p.locator(s).boundingBox(), low = b => b.y + b.height, mid = b => b.x + b.width / 2;
    const [stage, win, props, clawd, ban, bubble] = await Promise.all(['.stage', '#win', '#props', '#clawd', '.ban', '#bubble'].map(box));
    for (const x of [win, props]) assert.ok(Math.abs(low(x) - low(stage)) < 2, `소품 바닥 ${low(x)}, 탁자 선 ${low(stage)}`);
    assert.ok(Math.abs(mid(clawd) - mid(ban)) < 24, `Clawd ${mid(clawd)}, 판 ${mid(ban)}`); assert.ok(bubble.x >= 0 && bubble.x + bubble.width <= w);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
  step('승격한 은·계·향은 두 글자로 적고, 글자마다 붓 폰트를 받아 온다', async () => {
    const p = await open('ok'), words = () => p.$$eval('#koma .k', a => a.map(x => [...x.querySelectorAll('text')].map(t => t.textContent).join(''))), kan = await words();
    for (const w of ['成銀', '成桂', '成香', '馬', '龍', 'と']) assert.ok(kan.includes(w), w); assert.ok(!/[全圭杏]/.test(kan.join('')));
    const got = await p.$eval('link[href*="Yuji"]', l => new URL(l.href).searchParams.get('text')); for (const c of kan.join('')) assert.ok(got.includes(c), c);
    await p.getByText('한글', { exact: true }).click(); assert.ok((await words()).includes('성은'));
    await at(p, 7, 7); await at(p, 7, 6); await plies(p, 2); assert.match(await p.evaluate(() => calls[0]), /成香·成桂·成銀/);
  });
  step('준비된 대사는 사라지고 Claude의 말은 남는다', async () => {
    const p = await open('ok', { fake: true }); assert.ok(await p.isVisible('#bubble')); await p.evaluate(() => { Math.random = () => .99; }); await p.clock.runFor(20000); assert.equal(await p.isVisible('#bubble'), false);
    await at(p, 7, 7); await at(p, 7, 6); for (let i = 0; i < 40 && await n(p) < 2; i++) { await p.clock.runFor(500); await p.waitForTimeout(50); }
    assert.match(await text(p, '#words'), /시험용/); await p.clock.runFor(18000); assert.ok(await p.isVisible('#bubble'));
  });
  step('어두운 화면', async () => { const p = await open('ok', { colorScheme: 'dark' }); if (shots) await p.screenshot({ path: shots + '/dark.png' }); });
  const run = async () => { for (let s; s = queue.shift();) { try { await s[1](); console.log('통과:', s[0]); } catch (e) { console.error('실패한 단계:', s[0]); throw e; } } };
  await Promise.all([run(), run(), run()]);
  assert.deepEqual(errors, []); await browser.close(); console.log('모두 통과');
})().catch(e => { console.error('실패:', e); process.exit(1); });
