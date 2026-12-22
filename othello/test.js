// 실행: node othello/test.js
const assert = require('node:assert');
const O = require('./engine.js');

// perft: 시작 위치에서 n수까지 가능한 진행의 수. 널리 공개된 표준값과 같아야 규칙 구현이 맞습니다.
function perft(b, side, depth, passed = false) {
  if (!depth) return 1;
  const list = O.moves(b, side);
  if (!list.length) return passed ? 1 : perft(b, -side, depth - 1, true);
  return list.reduce((n, sq) => n + perft(O.play(b, side, sq), -side, depth - 1), 0);
}
[4, 12, 56, 244, 1396, 8200, 55092, 390216].forEach((want, i) => {
  assert.equal(perft(O.start(), 1, i + 1), want, `perft(${i + 1})`);
});
console.log('perft 1~8 일치');

assert.deepEqual(O.moves(O.start(), 1).map(O.name).sort(), ['c4', 'd3', 'e6', 'f5']);
for (let sq = 0; sq < 64; sq++) assert.equal(O.parse(O.name(sq)), sq);
assert.equal(O.parse('i9'), -1);
console.log('시작 수·좌표 변환 통과');

// 대국: 규칙 위반 없이 끝까지 가는지, 강한 단계가 실제로 더 강한지
const random = (b, side) => { const l = O.moves(b, side); return l[Math.floor(Math.random() * l.length)]; };
const ai = level => (b, side) => O.best(b, side, level);
function game(black, white) {
  let b = O.start(), side = 1;
  while (true) {
    let list = O.moves(b, side);
    if (!list.length) {
      side = -side;
      list = O.moves(b, side);
      if (!list.length) break;
    }
    const sq = (side === 1 ? black : white)(b, side);
    assert(list.includes(sq), '불법 수');
    b = O.play(b, side, sq);
    side = -side;
  }
  const c = O.count(b);
  return Math.sign(c.black - c.white);
}
function match(label, a, b, games) {
  let win = 0, draw = 0;
  for (let i = 0; i < games; i++) {
    const r = i % 2 ? -game(b, a) : game(a, b);
    r > 0 ? win++ : r === 0 && draw++;
  }
  console.log(`${label}: ${win}승 ${draw}무 ${games - win - draw}패`);
  return win;
}
assert(match('약 vs 무작위', ai('easy'), random, 40) > 20);
assert(match('중 vs 약', ai('mid'), ai('easy'), 40) > 20);
if (process.argv.includes('--full')) assert(match('강 vs 중', ai('hard'), ai('mid'), 6) > 3);
