// node answer.test.js : Claude의 답이 어긋난 여러 경우에 수를 바로 읽는지, 애매할 때는 넘겨짚지 않는지
const assert = require('assert'), A = require('./answer.js'), O = require('./engine.js');
const list = ['d3', 'c4', 'f5', 'e6'].map(O.parse), sq = t => { const q = A.move(t, list).sq; return q < 0 ? null : O.name(q); };
for (const [want, text] of [
  ['d3', '수: d3\n표정: focus\n말: 가운데를 지킬게.'],
  ['d3', '**수:** D3\n**표정:** happy\n**말:** c4는 네가 원하던 자리지?'],
  ['c4', '{"move":"c4","face":"focus","comment":"여기."}'],
  ['c4', '```json\n{"move": "c4", "comment": "f5는 위험해"}\n```'],
  ['f5', '먼저 살펴보면 d3와 c4가 있다.\n\n수: f5\n표정: calm\n말: 여기 둘게.'],
  ['e6', '수: d3\n다시 보니 아니다.\n수: e6\n표정: worry\n말: 음.'],       // 고쳐 말하면 마지막 것
  ['d3', '수: d3\n표정: foc'],                                               // 뒤가 잘림
  ['d3', '수：d3'], ['c4', 'c4'], ['f5', 'f5에 둘게. 네 귀가 약해.'],
  [null, 'd3도 좋고 c4도 좋네.'], [null, ''], [null, '음, 잘 모르겠어.'], [null, '수: d'], [null, '수: a1\n말: 귀! d3는 별로야.'], [null, '표 3개와 b12'],
]) assert.equal(sq(text), want, text);
assert.equal(A.move('수: d3\n말: 네 "귀"가 비었어.', list).comment, '네 "귀"가 비었어.');
let a = A.move('수: d3\n표정: focus\n말: "네 a1은 아직 멀었어."', list); assert.deepEqual([a.face, a.comment], ['focus', '네 a1은 아직 멀었어.']);
a = A.move('{"move":"d3","face":"sad","comment":"\\"귀\\"를 줬네"}', list); assert.deepEqual([a.face, a.comment], ['sad', '"귀"를 줬네']);
assert.equal(A.move('수: d3', list).comment, ''); assert.equal(A.move('수: a1', list).named, true);
// 쇼기
const cand = ['7g7f', 'P*5e', '8h2b+', '2g2f'], names = ['76보(77)', '55보타', '22각승격(88)', '26보(27)'], usi = t => A.pick(t, cand, names).m;
for (const [want, text] of [
  ['7g7f', '수: 7g7f\n표정: focus\n말: 각길을 열게.'], ['P*5e', '**수:** P*5e\n표정: happy\n말: 2g2f는 네 거야.'], ['P*5e', '수: `p*5e`'], ['P*5e', '**수: P*5e**'], ['8h2b+', '수: 8h2b+'], ['8h2b+', '수: 8h2b\n말: 각 바꾸자.'],
  ['2g2f', '{"move":"2g2f","face":"calm"}'], ['7g7f', '76에 두는 게 좋겠다.\n7g7f'], ['7g7f', '수: 76보'], ['8h2b+', '수: 22각승격(88)'], ['2g2f', '수: 7g7f\n아니다.\n수: 2g2f'], ['7g7f', '나는 7g7f로 갈래.'],
  [null, '7g7f도 2g2f도 좋네.'], [null, '수: 5i5h\n말: 7g7f도 생각했어.'], [null, ''], [null, '수: 어렵다'], [null, '수: 9'],
]) assert.equal(usi(text), want, text);
assert.equal(A.pick('수: 5i5h', cand).named, true); a = A.pick('수: P*5e\n표정: Proud\n말: 보 하나 놓을게.', cand); assert.deepEqual([a.face, a.comment], ['proud', '보 하나 놓을게.']);
assert.deepEqual(A.json('찾아보니 {중복} 이렇다.\n{"found":true,"temp":3}\n다시: {"found":true,"temp":4} 끝.'), { found: true, temp: 4 });
assert.equal(A.json('{"found":true,"te'), null); assert.equal(A.json('없음'), null);
console.log('answer.js 통과');
