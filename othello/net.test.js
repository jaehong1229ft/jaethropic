// node net.test.js            : 신경망 계산과 수읽기의 기본 성질 확인
// node net.test.js mid 20 300 : '컴퓨터 중'과 20판. 신경망은 한 수에 300국면씩 읽음
const O = require('./engine.js'), N = require('./net.js'), fs = require('fs'), assert = require('assert');
const net = N.load(JSON.parse(fs.readFileSync(__dirname + '/net.json'))), evaluate = async l => l.map(t => N.forward(net, t.b, t.side));
(async () => {
  const [, , level, games = 20, sims = 300, seed = 0] = process.argv;
  if (!level) {
    // 끝에서 두 수 남은 판: 수읽기는 끝까지 읽은 정답과 같은 돌 차이를 내야 함
    let checked = 0;
    for (let g = 0; g < 12; g++) {
      let b = O.start(), side = 1, r = g * 7919 + 1; const rnd = n => (r = (r * 48271) % 2147483647) % n;
      while (O.count(b).empty > 4) { const m = O.moves(b, side); if (!m.length) { if (!O.moves(b, -side).length) break; side = -side; continue; } b = O.play(b, side, m[rnd(m.length)]); side = -side; }
      if (!O.moves(b, side).length) continue;
      const exact = (b, s, passed) => { const m = O.moves(b, s); if (!m.length) { if (passed) { const c = O.count(b); return (c.black - c.white) * s; } return -exact(b, -s, true); } return Math.max(...m.map(q => -exact(O.play(b, s, q), -s, false))); };
      const best = exact(b, side, false), a = await N.think(b, side, { evaluate, ms: 1e9, max: 1500 });
      assert.equal(-exact(O.play(b, side, a.sq), -side, false), best, `정답 ${best}`); checked++;
    }
    assert(checked > 5);
    const one = await N.think(O.start(), 1, { evaluate, ms: 1e9, max: 60 }), many = await N.think(O.start(), 1, { evaluate, batch: 32, ms: 1e9, max: 320 });
    assert(one.sims >= 60 && many.sims >= 320 && many.calls < 60); assert(O.moves(O.start(), 1).includes(many.sq)); assert(Math.abs(one.lead) < 8);
    return console.log(`net.js 통과 (끝내기 ${checked}판, 첫 수 형세 ${one.lead.toFixed(1)})`);
  }
  let w = 0, d = 0, l = 0, diff = 0, r = +seed * 104729 + 12345; const rnd = n => (r = (r * 48271) % 2147483647) % n;
  for (let g = 0; g < games; g++) {
    let b, side; if (g % 2 === 0) { do { b = O.start(); side = 1; for (let i = 0; i < 6; i++) { const m = O.moves(b, side); if (!m.length) break; b = O.play(b, side, m[rnd(m.length)]); side = -side; } } while (!O.moves(b, side).length); globalThis.open = [b, side]; } else [b, side] = globalThis.open; // 같은 초반을 흑백 바꿔 두 번
    const me = g % 2 ? 1 : -1;
    for (;;) { const m = O.moves(b, side); if (!m.length) { if (!O.moves(b, -side).length) break; side = -side; continue; } b = O.play(b, side, side === me ? (await N.think(b, side, { evaluate, ms: 1e9, max: +sims })).sq : O.best(b, side, level)); side = -side; }
    const c = O.count(b), v = (c.black - c.white) * me; diff += v; v > 0 ? w++ : v < 0 ? l++ : d++;
  }
  console.log(JSON.stringify({ level, sims: +sims, w, d, l, diff: +(diff / games).toFixed(1) }));
})();
