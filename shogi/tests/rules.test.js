// 실행: node --test shogi/tests/rules.test.js
const test = require('node:test'), assert = require('node:assert');
const core = require('../engine.js')();
const all = () => core.legal().map(core.usi);

test('초기 국면 perft 1~4', () => {
  core.load();
  assert.deepEqual([1, 2, 3, 4].map(core.perft), [30, 900, 25470, 719731]);
});
test('합법수 593개 국면', () => {
  core.load('R8/2K1S1SSk/4B4/9/9/9/9/9/1L1L1L3 b RBGSNLP3g3n17p 1');
  assert.equal(all().length, 593);
});
test('이보(二歩)와 갈 곳 없는 놓기 금지', () => {
  core.load('4k4/9/9/9/9/9/4P4/9/4K4 b PNL 1');
  const ms = all();
  assert.ok(!ms.some(m => /^P\*5/.test(m)));
  assert.ok(!ms.includes('P*4a') && !ms.includes('L*4a') && !ms.includes('N*4b') && ms.includes('P*4b') && ms.includes('N*4c'));
});
test('타보외통 금지, 보를 밀어서 하는 외통은 허용', () => {
  // 1一 왕: 1二 보 놓기가 외통이 되는 형태
  core.load('7nk/9/7GG/9/9/9/9/9/K8 b P 1');
  assert.ok(!all().includes('P*1b'));
  core.load('7nk/9/7GP/9/9/9/9/9/K8 b - 1');
  const m = core.parse('1c1b'); assert.ok(m);
});
test('강제 승격', () => {
  core.load('4k4/P8/9/9/9/9/9/9/4K4 b - 1');
  assert.deepEqual(all().filter(m => m.startsWith('9b')), ['9b9a+']);
});
test('천일수: 무승부와 연속 장군', () => {
  core.load();
  const loop = ['2h3h', '8b7b', '3h2h', '7b8b'];
  core.load(core.START, [...loop, ...loop]); assert.equal(core.repetition(), null);
  core.load(core.START, [...loop, ...loop, ...loop]); assert.equal(core.repetition(), 'draw');
  // 선수가 계속 장군: 선수(0)의 반칙패
  const sfen = '4k4/9/9/9/9/9/9/9/K3R4 b - 1', c = ['5i4i', '4a5a', '4i5i', '5a4a'];
  core.load('4k4/9/9/9/9/9/9/9/K3R4 w - 1', ['5a4a', ...c, ...c, ...c]);
  assert.equal(core.repetition(), 0);
});
test('탐색: 외통을 찾고, 공짜 기물을 잡고, 늘 합법수를 낸다', () => {
  core.load('4k4/9/4P4/9/9/9/9/9/4K4 b G 1');
  let r = core.think({ time: 500 });
  assert.equal(r.cands[0].usi, 'G*5b'); assert.ok(r.cands[0].score > core.MATE - 100);
  core.load('4k4/9/9/9/4r4/9/9/9/4RK3 b - 1');
  assert.match(core.think({ time: 500 }).cands[0].usi, /^5i5e/);
});
