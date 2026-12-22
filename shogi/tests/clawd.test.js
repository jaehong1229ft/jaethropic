// 날짜·날씨별 옷차림과 대사 시험. 실행: node --test shogi/tests/clawd.test.js
const test = require('node:test'), assert = require('node:assert'), art = require('../clawd.js')();
const day = (s, h = 14) => new Date(`${s}T${String(h).padStart(2, '0')}:00`);

test('기념일: 양력, 음력, 동지', () => {
  for (const [d, id] of [['2027-01-01', 'newyear'], ['2026-12-31', 'yearend'], ['2026-12-25', 'xmas'], ['2026-12-26', null], ['2027-02-14', 'valentine'], ['2027-04-01', 'fools'], ['2027-05-05', 'kids'], ['2027-10-09', 'hangul'], ['2027-10-31', 'halloween'], ['2027-11-11', 'pepero'],
    ['2026-02-17', 'seollal'], ['2027-02-07', 'seollal'], ['2027-02-06', 'seollal'], ['2027-02-09', null], ['2028-01-27', 'seollal'], ['2026-09-25', 'chuseok'], ['2027-09-15', 'chuseok'], ['2027-09-17', null],
    ['2026-12-22', 'dongji'], ['2028-12-21', 'dongji'], ['2028-12-22', 'xmas']]) assert.equal(art.eventOf(day(d)), id, d);
});
test('더우면 부채, 추우면 목도리', () => {
  const hot = art.dress(day('2027-06-20'), { temp: 33, sky: 'clear' }), cold = art.dress(day('2027-06-20'), { temp: -6, sky: 'snow' }), mild = art.dress(day('2027-04-10'), { temp: 17, sky: 'rain' });
  assert.ok(hot.fan && !hot.neck && hot.drink === 'iced'); assert.ok(!cold.fan && cold.neck === 'scarf' && cold.hat === 'beanie' && cold.drink === 'cocoa'); assert.ok(!mild.fan && !mild.neck && mild.hat === 'rain');
});
test('3년치 모든 날, 네 시간대의 그림과 인사가 온전하다', () => {
  const bad = /undefined|NaN|null|\{[dpt]\}/;
  for (let i = 0; i < 1096; i++) for (const h of [3, 7, 14, 21]) {
    const d = new Date(2026, 0, 1 + i, h), w = [null, { temp: 34, sky: 'clear' }, { temp: 9, sky: 'rain' }, { temp: -9, sky: 'snow' }][(i + h) % 4], o = art.dress(d, w);
    for (const s of [art.clawd({ ...o, mood: 'calm' }), art.windowView(o), art.props(o), art.garland(o.garland), art.greet(d, o, { name: '민수', last: +d - 2 * 864e5, rec: { w: 1, l: 2, d: 0 } }).text]) assert.ok(!bad.test(s), `${d} ${s.match(bad)}`);
  }
});
test('모든 변장, 표정, 대사', () => {
  for (const [id, e] of Object.entries(art.EVENTS)) { assert.equal(art.dress(day('2027-06-20'), null, id).event, id); assert.ok(e.line && (!e.hat || art.HAT[e.hat]) && (!e.drink || art.DRINK[e.drink]), id); }
  for (const k of ['poke', 'check', 'bigcap', 'smallcap', 'promo', 'ponder', 'myCheck', 'myBig', 'win', 'lose', 'draw', 'undo', 'sip', 'hot', 'cold', 'rain', 'snow', 'idle', 'late', 'back']) for (let i = 0; i < 40; i++) { const l = art.line(k, { p: 7, d: '감' }); assert.ok(art.MOOD[l.mood] && !/[{}]|undefined/.test(l.text), `${k}: ${l.text}`); assert.ok(!/도래/.test(l.text)); }
});
test('이름 부르기와 며칠 만인지', () => {
  assert.equal(art.call('민수'), '민수야, '); assert.equal(art.call('지민'), '지민아, '); assert.equal(art.call('Kim'), 'Kim, '); assert.equal(art.call(''), '');
  const d = day('2027-04-10'), o = art.dress(d, null), t = n => art.greet(d, o, { name: '', last: n == null ? 0 : +d - n * 864e5, rec: { w: 0, l: 0, d: 0 } }).text; assert.match(t(null), /나 Clawd야/); assert.match(t(1), /어제/); assert.match(t(5), /5일 만/);
});
