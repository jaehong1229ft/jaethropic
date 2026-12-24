// 실행: node othello/clawd.test.js
const assert = require('node:assert');
const C = require('./clawd.js');
const on = (y, m, d) => C.today(C.noon(y, m, d));

// 복날·동지: 한국천문연구원 달력자료와 대조
const bok = { 2024: '7/15 7/25 8/14', 2025: '7/20 7/30 8/9', 2026: '7/15 7/25 8/14', 2027: '7/20 7/30 8/9' };
for (const [y, want] of Object.entries(bok)) assert.equal(C.boknal(+y).map(C.md).join(' '), want, `복날 ${y}`);
const dong = { 2024: '12/21', 2025: '12/22', 2026: '12/22', 2027: '12/22' };
for (const [y, want] of Object.entries(dong)) assert.equal(C.md(C.term(+y, 270, 12, 21)), want, `동지 ${y}`);

const cases = {
  seollal: [[2026, 2, 17], [2027, 2, 6], [2027, 2, 7], [2027, 2, 8], [2028, 1, 27]], chuseok: [[2026, 9, 25], [2027, 9, 15]],
  buddha: [[2026, 5, 24]], fullmoon: [[2026, 3, 3]], donji: [[2026, 12, 22]], christmas: [[2026, 12, 21], [2026, 12, 25]],
  winter: [[2026, 12, 26], [2027, 1, 15]], newyear: [[2026, 12, 31], [2027, 1, 1]], spring: [[2027, 4, 10]], fools: [[2027, 4, 1]],
  summer: [[2027, 6, 30]], boknal: [[2027, 7, 20]], autumn: [[2027, 11, 5]], halloween: [[2027, 10, 31]], hangeul: [[2027, 10, 9]],
  children: [[2027, 5, 5]], taegeuk: [[2027, 3, 1], [2027, 8, 15]], stick: [[2027, 11, 11]], thanks: [[2027, 5, 8]], valentine: [[2027, 2, 14]],
};
for (const [id, days] of Object.entries(cases)) for (const d of days) assert.equal(on(...d), id, d.join('-'));
assert.deepEqual(Object.keys(C.OUTFITS).filter(k => !cases[k]), [], '시험하지 않은 옷');

// 날씨 → 소품
const d = C.noon(2027, 4, 10);
assert.equal(C.look(d, { temp: 31, sky: 'clear' }).prop, 'fan');
assert.equal(C.look(d, { temp: -3, sky: 'snow' }).wear, 'scarf');
assert.equal(C.look(d, { temp: -3, sky: 'snow' }).air, 'snow');
assert(C.look(d, { temp: 31, sky: 'rain' }).umbrella);
// 마실 것: Clawd와 내 잔이 함께 쓰는 값
for (const [m, temp, sky, id] of [[4, 31, 'clear', 'coffee'], [4, 31, 'rain', 'coffee'], [4, -3, 'snow', 'cocoa'], [1, 12, 'clear', 'cocoa'], [10, 5, 'rain', 'cocoa'], [10, 15, 'snow', 'cocoa'], [7, 22, 'rain', 'yuja'], [4, 15, 'clear', 'green'], [7, 24, 'cloud', 'lemon'], [10, 15, 'clear', 'latte']]) assert.equal(C.look(C.noon(2027, m, 10), { temp, sky }).cup, id, `${m}월 ${temp}도 ${sky}`);
for (const [id, k] of Object.entries(C.DRINK)) { const look = { ...C.look(d, null), cup: id }, s = C.mine(id) + C.front(look) + C.back(look); assert(!/undefined|NaN/.test(s), id); assert(/[가-힣]/.test(k.name)); }
assert.equal(C.look(C.noon(2026, 12, 22), null).feel, 'cold');

// 해 뜨고 지는 시각: 고도가 -0.833도인 순간. 서울 2026-12-22 일출 07:43, 일몰 17:17
const at = (h, m) => Date.UTC(2026, 11, 22, h - 9, m);
for (const [h, m] of [[7, 43], [17, 17]]) assert(Math.abs(C.altitude(at(h, m), 37.57, 126.98) + 0.833) < 0.4, `${h}:${m} ${C.altitude(at(h, m), 37.57, 126.98)}`);
assert.equal(C.look(new Date(at(23, 0)), null).phase, 'night');
assert.equal(C.look(new Date(at(17, 30)), null).phase, 'dusk');
assert.equal(C.look(new Date(at(12, 0)), null).phase, 'day');

// 그림: 정의되지 않은 색·부품이 없는지
for (const id of Object.keys(C.OUTFITS)) for (const w of [{ temp: 31, sky: '' }, { temp: 0, sky: 'rain' }]) {
  const k = C.look(d, w, id), s = C.back(k) + C.front(k) + C.yard(k);
  assert(!/undefined|NaN/.test(s), id);
}
for (const f of C.FACES) assert(!/undefined|NaN/.test(C.face(f)), f);
console.log(`달력, 날씨, 옷 ${Object.keys(C.OUTFITS).length}벌, 표정 ${C.FACES.length}개 통과`);
