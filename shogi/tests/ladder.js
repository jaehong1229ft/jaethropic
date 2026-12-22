// 난이도끼리 자체 대국시켜 위 단계가 실제로 더 강한지 잰다.
// 사용: node ladder.js 강한단계 약한단계 대국수   (단계: 0 입문 ~ 3 상급)
const core = require('../engine.js')();
const [hi, lo, n] = process.argv.slice(2).map(Number);
let win = 0, draw = 0, plies = 0;
for (let g = 0; g < n; g++) {
  const moves = []; let res = null;
  while (res === null) {
    core.load(core.START, moves);
    const rep = core.repetition();
    if (rep !== null) { res = rep === 'draw' ? 'draw' : rep ^ 1; break; }
    if (!core.legal().length) { res = core.turn() ^ 1; break; }
    if (moves.length >= 300) { res = 'draw'; break; }
    const lv = core.LEVELS[(moves.length % 2) === (g % 2) ? hi : lo];
    moves.push(core.pick(core.think(lv).cands, lv.margin, Math.random).usi);
  }
  plies += moves.length;
  if (res === 'draw') draw++; else if (res === g % 2) win++;
}
console.log(`${core.LEVELS[hi].name} vs ${core.LEVELS[lo].name}: ${win}승 ${n - win - draw}패 ${draw}무, 평균 ${Math.round(plies / n)}수`);
