// 화면 시험. 측정값은 모두 가짜다.
//   NODE_PATH=$(npm root -g) node mac-monitor/tests/page.test.js [스크린샷 폴더]
const { chromium } = require('playwright');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const page_html = fs.readFileSync(path.join(__dirname, '../dashboard.html'), 'utf8');
const shots = process.argv[2];
const GB = 2 ** 30;

const cores = [...Array(6)].map((_, i) => ({ kind: 'Efficiency', name: `효율 ${i + 1}` }))
  .concat([...Array(4)].map((_, i) => ({ kind: 'Performance', name: `성능 ${i + 1}` })));
const info = { machine: 'MacBook Air', chip: 'Apple M4', macos: '15.5', memory: 16 * GB, cores };

function sample(id, { basic = false, plugged = false } = {}) {
  const wave = (k, period) => Math.max(0, Math.min(1, .5 + .5 * Math.sin(id / period + k * 1.7) + .08 * Math.sin(id * 2.3 + k)));
  const use = cores.map((c, i) => c.kind === 'Performance' ? [.97, .62, .2, .05][i - 6] * (.55 + .45 * wave(i, 19)) : .35 * wave(i, 11) + .04);
  const npu = id % 240 > 180 ? 1.9 + .4 * wave(3, 5) : 0;
  return {
    id, t: 1.8e9 + id,
    cores: use.map((u, i) => ({ use: u, mhz: basic ? null : i < 6 ? 1100 + 1700 * u : 1300 + 3100 * u ** .5, max: basic ? null : i < 6 ? 2892 : 4464 })),
    gpu: { use: .3 * wave(1, 30) + .05, mhz: basic ? null : 612 },
    watts: basic ? { cpu: null, gpu: null, npu: null } : { cpu: 1 + 5 * wave(6, 19), gpu: .2 + 1.6 * wave(1, 30), npu },
    thermal: id > 850 ? 'Moderate' : 'Nominal',
    memory: { app: 6.1 * GB, wired: 2.2 * GB, compressed: 1.4 * GB, cache: 4.6 * GB, free: 1.7 * GB, swap: .8 * GB, pressure: 0 },
    battery: { percent: 78, plugged, charging: plugged, watts: plugged ? -21.4 : 11.3, rate: plugged ? null : 21.2, hours: plugged ? null : 3.68, updated: 1.8e9 + id - 23 },
  };
}

(async () => {
  const browser = await chromium.launch();
  async function open({ width = 1280, scheme = 'light', count = 900, alive = () => true, ...options } = {}) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: scheme });
    const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && !/Failed to load/.test(m.text()) && errors.push(m.text()));
    let last = count, run = 7;
    await page.route('http://mac.test/**', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: page_html });
      if (url.pathname !== '/api/samples') return route.fulfill({ status: 404 });
      if (!alive()) return route.abort();
      const after = +url.searchParams.get('run') === run ? +url.searchParams.get('after') : 0;
      last = Math.max(last, after) + (after ? 1 : 0);
      const samples = []; for (let i = Math.max(after, last - 900) + 1; i <= last; i++) samples.push(sample(i, options));
      route.fulfill({ json: { run, info, precise: !options.basic, samples } });
    });
    await page.goto('http://mac.test/'); await page.waitForFunction(() => document.querySelectorAll('#groups .block').length === 10 && document.querySelector('#drain').textContent);
    page.errors = errors; return page;
  }
  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const shot = (page, name) => shots && page.screenshot({ path: path.join(shots, name + '.png'), fullPage: true });

  // 값이 제자리에 나온다
  let page = await open();
  assert.equal(await page.textContent('#machine'), 'MacBook Air');
  assert.match(await page.textContent('#groups .fast .block b'), /성능 1/);
  assert.match(await page.textContent('#drain'), /11\.3W 소모 중/);
  assert.match(await page.textContent('#left'), /3시간 41분/);
  assert.match(await page.textContent('#mem-used'), /9\.7GB/);
  // 새 표본이 오면 그래프가 바뀐다
  const line = () => page.getAttribute('#groups .fast .plot path', 'd');
  const before = await line(); await page.waitForTimeout(1300); assert.notEqual(await line(), before);
  assert.ok((await line()).split('L').length <= 63, '1분 그래프의 점은 61개 안팎');
  // 기간을 바꾸면 점을 솎아 그린다
  await page.click('[data-range="900"]'); const long = (await line()).split('L').length; assert.ok(long > 150 && long < 190, `15분 그래프의 점 ${long}개`);
  await shot(page, 'light-15m'); await page.click('[data-range="60"]');
  // 가리키면 그 시각의 값이 뜬다
  await page.hover('#groups .fast .plot', { position: { x: 60, y: 30 } });
  assert.match(await page.textContent('#tip'), /초 전.*사용률.*스트레스.*GHz/); assert.ok(await page.isVisible('#tip'));
  if (shots) await page.screenshot({ path: path.join(shots, 'light-hover.png') });
  await page.mouse.move(2, 2); assert.ok(await page.isHidden('#tip'));
  // 표
  await page.click('summary'); await page.waitForTimeout(100); assert.equal(await page.locator('#rows tr').count(), 26);
  assert.deepEqual(page.errors, []); await page.close();

  // 암호 없이 실행: 모르는 값을 0으로 꾸미지 않는다
  page = await open({ basic: true });
  assert.ok(await page.isVisible('#basic')); assert.ok(await page.isHidden('#bar'));
  assert.match(await page.textContent('#npu'), /–/); assert.doesNotMatch(await page.textContent('#npu'), /0\.00/);
  assert.deepEqual(page.errors, []); await shot(page, 'basic'); await page.close();

  // 충전 중
  page = await open({ plugged: true }); assert.match(await page.textContent('#drain'), /21\.4W 충전 중/);
  assert.equal(await page.locator('#shares li').count(), 3); await page.close();

  // 측정 프로그램이 꺼지면 알리고, 다시 켜지면 이어진다
  let alive = true; page = await open({ alive: () => alive }); alive = false;
  await page.waitForSelector('#lost:not([hidden])', { timeout: 8000 }); alive = true;
  await page.waitForSelector('#lost', { state: 'hidden', timeout: 5000 }); await page.close();

  // 폭과 테마
  await Promise.all([[360, 'light'], [360, 'dark'], [600, 'light'], [1010, 'dark'], [1280, 'dark'], [1280, 'light'], [1600, 'light']].map(async ([width, scheme]) => {
    const p = await open({ width, scheme }); assert.ok(await overflow(p) <= 0, `${width}px에서 가로로 넘침`);
    await shot(p, `${scheme}-${width}`); assert.deepEqual(p.errors, []); await p.close();
  }));
  await browser.close(); console.log('화면 시험 통과');
})().catch(e => { console.error(e); process.exit(1); });
