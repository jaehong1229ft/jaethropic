// 무작위 대국을 두며 "국면 SFEN <탭> 장군 여부 <탭> 정렬한 합법수"를 한 줄씩 출력한다.
// 사용: node dump_positions.js [대국 수] [최대 수순]
const core = require('../engine.js')();
const games = +process.argv[2] || 200, max = +process.argv[3] || 220;
let s = 7; const rnd = () => (s = Math.imul(s, 48271) % 2147483647 >>> 0) / 2147483647;
for (let g = 0; g < games; g++) {
  core.load();
  for (let i = 0; i < max; i++) {
    const ms = core.legal();
    console.log(core.sfen() + '\t' + (core.inCheck() ? 1 : 0) + '\t' + ms.map(core.usi).sort().join(' '));
    if (!ms.length) break;
    // 잡기와 장군을 섞어 종반 국면이 많이 나오게 한다
    const caps = ms.filter(m => core.info(m).cap);
    const pool = caps.length && rnd() < 0.35 ? caps : ms;
    core.play(pool[Math.floor(rnd() * pool.length)]);
  }
}
