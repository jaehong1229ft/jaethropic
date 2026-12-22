// 오셀로 상대끼리 두게 해서 세기를 잽니다. 앱과 같은 코드와 같은 생각 시간을 씁니다.
//   node bench.js net hard 4          신경망 대 컴퓨터 강, 4판
//   node bench.js ane4 hard 4         뉴럴엔진처럼 32개씩 묶어 신경망의 4배를 읽는 경우 (실제 뉴럴엔진이 아니라, 시간을 4배로 늘려 읽는 양만 흉내)
//   node bench.js claude net 4        진짜 Claude가 앱 화면에서 둠 (playwright와 claude 명령이 필요하고, Claude 사용량을 씀)
// 처음 4수는 정해 둔 무작위 배치로 시작하고, 같은 배치를 흑백을 바꿔 두 번 둡니다. 한 판이 끝날 때마다 JSON 한 줄을 찍습니다.
const O = require('./engine.js'), N = require('./net.js'), fs = require('fs'), path = require('path');
const [A, B, games = 4] = process.argv.slice(2);

function opening(k) { // k번째 시작 배치
  let r = 1000 + k * 77, b = O.start(), side = 1; const log = [], rnd = n => (r = r * 48271 % 2147483647) % n;
  for (let i = 0; i < 4; i++) { const l = O.moves(b, side), m = l[rnd(l.length)]; log.push(m); b = O.play(b, side, m); side = -side; }
  return log;
}
function replay(log) {
  let b = O.start(), side = 1; for (const m of log) { if (m >= 0) b = O.play(b, side, m); side = -side; }
  return { b, side, list: O.moves(b, side), over: !O.moves(b, side).length && !O.moves(b, -side).length };
}
let ev; const reads = [];
async function move(who, { b, side }, ply) {
  if (['easy', 'mid', 'hard'].includes(who)) return O.best(b, side, who);
  ev ||= N.cpu(N.load(JSON.parse(fs.readFileSync(path.join(__dirname, 'net.json')))));
  const far = +who.match(/^ane(\d+)$/)?.[1], r = await N.think(N.GAMES.othello(b, side), { evaluate: ev, open: ply < 10, ms: 2500 * (far || 1), batch: far ? 32 : 1 });
  reads.push(r.sims); return r.m;
}
async function local(black, white, k) {
  const log = opening(k);
  for (let g; !(g = replay(log)).over;) log.push(g.list.length ? await move(g.side === 1 ? black : white, g, log.length) : -1);
  return { log };
}

// Claude: 앱 화면을 그대로 띄우고, 상대의 수는 사람이 누르듯 판을 눌러서 둡니다.
let page0;
async function claude(black, white, k) {
  const { chromium } = require('playwright'), http = require('http'), { spawn } = require('child_process'), me = black === 'claude' ? -1 : 1, foe = me === 1 ? black : white;
  page0 ||= await (async () => {
    const T = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg' };
    const srv = http.createServer((q, r) => { const f = path.join(__dirname, q.url === '/' ? 'index.html' : q.url.split('?')[0]); fs.existsSync(f) ? r.writeHead(200, { 'content-type': T[path.extname(f)] || 'text/plain' }).end(fs.readFileSync(f)) : r.writeHead(404).end(); });
    await new Promise(ok => srv.listen(0, ok)); return { br: await chromium.launch(), url: `http://localhost:${srv.address().port}/`, srv };
  })();
  const cx = await page0.br.newContext(), p = await cx.newPage(), st = { asks: 0, fails: 0, usd: 0, ms: 0, model: '' };
  await cx.route(/jsdelivr|googleapis/, r => r.abort());
  await cx.exposeFunction('askClaude', q => new Promise(ok => {
    const c = spawn('claude', ['-p', '--model', process.env.MODEL || 'sonnet', '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence', '--system-prompt', '사용자의 질문에 답하세요.', '--output-format', 'json'], { cwd: require('os').tmpdir() });
    let t = ''; c.stdout.on('data', d => { t += d; }); c.on('close', () => { st.asks++; try { const d = JSON.parse(t); st.usd += d.total_cost_usd || 0; st.ms += d.duration_ms || 0; st.model = Object.keys(d.modelUsage || {}).join(); ok(d.is_error ? null : d.result); } catch { ok(null); } }); c.stdin.end(q);
  }));
  await cx.addInitScript(([me, log]) => {
    const sample = async q => { const text = await askClaude(q); if (!text) throw { code: 'upstream_error' }; return { text }; }; sample.limits = async () => ({});
    window.claude = { use: async n => (n === 'sample' ? sample : null) };
    localStorage['clawd-v1'] = JSON.stringify({ game: 'othello', place: '서울', auto: false }); localStorage['othello-v1'] ||= JSON.stringify({ me, opp: 'claude', log: log.map((m, i) => ({ m, by: (i % 2 ? -1 : 1) === me ? 'me' : 'claude', note: '' })) });
  }, [me, opening(k)]);
  await p.goto(page0.url); let log;
  for (;;) {
    await p.waitForFunction(() => document.querySelector('.c.can') || /한 판 더|다시 묻기|이어서 두기/.test(document.querySelector('#acts').textContent), null, { timeout: 180000 });
    log = await p.evaluate(() => JSON.parse(localStorage['othello-v1']).log.map(x => x.m)); const g = replay(log); if (process.env.V) console.error(log.length, st.asks, st.fails); if (g.over) break;
    const b = await p.evaluate(() => { const b = [...document.querySelectorAll('#acts button')].find(b => /다시 묻기|이어서 두기/.test(b.textContent)); b?.click(); return b?.textContent; });
    if (b) { if (b === '다시 묻기' && ++st.fails > 8) throw Error('Claude가 계속 답하지 못함'); await p.waitForTimeout(100); continue; }
    if (g.side !== me) { await p.waitForTimeout(100); continue; }
    const sq = await move(foe, g, log.length); await p.evaluate(sq => document.querySelectorAll('.c')[sq].click(), sq);
  }
  await cx.close(); return { log, ...st, usd: +st.usd.toFixed(3) };
}

(async () => {
  let w = 0, d = 0, l = 0;
  for (let i = +(process.env.FROM || 0); i < +games; i++) {
    const [black, white] = i % 2 ? [B, A] : [A, B], r = await (A === 'claude' || B === 'claude' ? claude : local)(black, white, i >> 1), c = O.count(replay(r.log).b), diff = (c.black - c.white) * (black === A ? 1 : -1);
    diff > 0 ? w++ : diff < 0 ? l++ : d++;
    console.log(JSON.stringify({ a: A, b: B, game: i + 1, black, diff, ...(reads.length ? { reads: reads.splice(0).sort((x, y) => x - y).filter((_, j, a) => j === a.length >> 1)[0] } : {}), ...r, log: r.log.map(m => (m < 0 ? '--' : O.name(m))).join('') }));
  }
  page0?.br.close(); page0?.srv.close();
})();
