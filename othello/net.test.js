// node net.test.js                     : 신경망 계산과 수읽기의 기본 성질 확인
// node net.test.js mid 20 300          : 오셀로 '컴퓨터 중'과 20판. 신경망은 한 수에 300국면씩 읽음
// node net.test.js shogi:1 4 300       : 쇼기 1단계(0 입문, 1 초급, 2 중급, 3 상급)와 4판
const O = require('./engine.js'), Shogi = require('./shogi.js'), N = require('./net.js'), fs = require('fs'), assert = require('assert');
const file = f => JSON.parse(fs.readFileSync(`${__dirname}/${f}`)), net = N.load(file('net.json')), evaluate = N.cpu(net);
const ask = (b, side, o) => N.think(N.GAMES.othello(b, side), { evaluate, ms: 1e9, ...o });
const LEAD = q => Math.atanh(q) * 10;
let r = 1; const rnd = n => (r = (r * 48271) % 2147483647) % n;

// 색을 바꾸고 판을 돌린 국면. 신경망에게는 원래 국면과 똑같아 보여야 함
function turned(sfen) {
  const [b, t, h] = sfen.split(' '), swap = s => s.replace(/[a-z]/gi, c => (c > 'Z' ? c.toUpperCase() : c.toLowerCase()));
  const rows = b.split('/').reverse().map(row => row.match(/\+?[a-z]|\d/gi).reverse().join('')).join('/'), hands = h === '-' ? '-' : (h.match(/\d*[a-z]/g) || []).join('').toUpperCase() + (h.match(/\d*[A-Z]/g) || []).join('').toLowerCase();
  return `${swap(rows)} ${t === 'b' ? 'w' : 'b'} ${hands} 1`;
}
function shogiBasics() {
  const C = Shogi(), D = Shogi(); assert.deepEqual([1, 2, 3].map(C.perft), [30, 900, 25470]);
  for (let g = 0; g < 6; g++) {
    C.load(C.START);
    for (let i = 0; i < 120; i++) {
      const m = C.legal(); if (!m.length) break; const codes = m.map(C.code); assert(new Set(codes).size === m.length && codes.every(c => c >= 0 && c < 2187), '수 번호가 겹치거나 벗어남');
      if (i % 9 === 0) { D.load(turned(C.sfen())); assert.deepEqual([...D.planes()], [...C.planes()]); assert.equal(D.key(), C.key()); assert.deepEqual(D.legal().map(D.code).sort(), [...codes].sort()); }
      C.play(m[rnd(m.length)]);
    }
  }
  // 되무르기를 반복해도 국면이 그대로인지
  C.load(C.START); const s0 = C.sfen(), k0 = C.key(); for (const m of C.legal()) { C.play(m); for (const x of C.legal()) { C.play(x); C.back(); } C.back(); } assert.equal(C.sfen(), s0); assert.equal(C.key(), k0);
}
async function shogiMatch(level, games, sims) {
  const C = Shogi(), ev = N.cpu(N.load(file('shogi-net.json'))), lv = C.LEVELS[level]; let w = 0, d = 0, l = 0, plies = 0, open;
  for (let g = 0; g < games; g++) {
    if (g % 2 === 0) { C.load(C.START); open = []; for (let i = 0; i < 6; i++) { const c = C.think({ depth: 1, margin: 90, max: 12 }).cands, m = C.parse(c[rnd(c.length)].usi); open.push(C.usi(m)); C.play(m); } }
    const moves = [...open], me = g % 2; let res;
    for (;;) {
      C.load(C.START, moves); const rep = C.repetition();
      if (rep !== null) { res = rep === 'draw' ? 0 : rep === me ? -1 : 1; break; } if (!C.legal().length) { res = C.turn() === me ? -1 : 1; break; } if (moves.length > 300) { res = 0; break; }
      if (C.turn() === me) { const game = N.GAMES.shogi(C.START, moves); moves.push(game.name((await N.think(game, { evaluate: ev, ms: 1e9, max: sims })).m)); }
      else moves.push(C.pick(C.think({ ...lv, time: Math.min(lv.time, 1200) }).cands, lv.margin, () => rnd(1000) / 1000).usi);
    }
    res > 0 ? w++ : res < 0 ? l++ : d++; plies += moves.length;
  }
  console.log(JSON.stringify({ level: 'shogi:' + lv.name, sims, w, d, l, plies: Math.round(plies / games) }));
}
(async () => {
  const [, , level, games = 20, sims = 300, seed = 0] = process.argv; r = +seed * 104729 + 12345;
  if (level?.startsWith('shogi:')) return shogiMatch(+level.slice(6), +games, +sims);
  if (!level) {
    shogiBasics();
    // WebAssembly와 자바스크립트가 같은 답을 내는지
    for (const f of ['net.json', 'shogi-net.json'].filter(f => fs.existsSync(`${__dirname}/${f}`))) {
      const g = f === 'net.json' ? N.GAMES.othello(O.start(), 1) : N.GAMES.shogi(Shogi().START, ['7g7f', '3c3d']), a = N.load(file(f)), b = N.load(file(f), true); assert(a.fast && !b.fast);
      const x = N.forward(a, g.planes()), y = N.forward(b, g.planes()); assert(x.p.length === y.p.length && x.p.every((v, i) => Math.abs(v - y.p[i]) < 1e-3) && Math.abs(x.v - y.v) < 1e-4, f);
    }
    // 끝에서 두 수 남은 판: 수읽기는 끝까지 읽은 정답과 같은 돌 차이를 내야 함
    let checked = 0;
    for (let g = 0; g < 12; g++) {
      let b = O.start(), side = 1; r = g * 7919 + 1;
      while (O.count(b).empty > 4) { const m = O.moves(b, side); if (!m.length) { if (!O.moves(b, -side).length) break; side = -side; continue; } b = O.play(b, side, m[rnd(m.length)]); side = -side; }
      if (!O.moves(b, side).length) continue;
      const exact = (b, s, passed) => { const m = O.moves(b, s); if (!m.length) { if (passed) { const c = O.count(b); return (c.black - c.white) * s; } return -exact(b, -s, true); } return Math.max(...m.map(q => -exact(O.play(b, s, q), -s, false))); };
      const best = exact(b, side, false), a = await ask(b, side, { max: 1500 });
      assert.equal(-exact(O.play(b, side, a.m), -side, false), best, `정답 ${best}`); checked++;
    }
    assert(checked > 5);
    const one = await ask(O.start(), 1, { max: 60 }), many = await ask(O.start(), 1, { batch: 32, max: 320 });
    assert(one.sims >= 60 && many.sims >= 320 && many.calls < 60); assert(O.moves(O.start(), 1).includes(many.m)); assert(Math.abs(LEAD(one.q)) < 8);
    return console.log(`net.js 통과 (끝내기 ${checked}판, 첫 수 형세 ${LEAD(one.q).toFixed(1)})`);
  }
  let w = 0, d = 0, l = 0, diff = 0;
  for (let g = 0; g < games; g++) {
    let b, side; if (g % 2 === 0) { do { b = O.start(); side = 1; for (let i = 0; i < 6; i++) { const m = O.moves(b, side); if (!m.length) break; b = O.play(b, side, m[rnd(m.length)]); side = -side; } } while (!O.moves(b, side).length); globalThis.open = [b, side]; } else [b, side] = globalThis.open; // 같은 초반을 흑백 바꿔 두 번
    const me = g % 2 ? 1 : -1;
    for (;;) { const m = O.moves(b, side); if (!m.length) { if (!O.moves(b, -side).length) break; side = -side; continue; } b = O.play(b, side, side === me ? (await ask(b, side, { max: +sims })).m : O.best(b, side, level)); side = -side; }
    const c = O.count(b), v = (c.black - c.white) * me; diff += v; v > 0 ? w++ : v < 0 ? l++ : d++;
  }
  console.log(JSON.stringify({ level, sims: +sims, w, d, l, diff: +(diff / games).toFixed(1) }));
})();
