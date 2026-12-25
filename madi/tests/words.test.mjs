// 받아쓴 말과 자막 나누기
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { captions, textOf, spoken } from '../app/model/words.js';
import { newLibrary, newProject } from '../app/model/doc.js';
import { SEC } from '../app/model/time.js';

const { wordsOf, cushion, LEAD } = createRequire(import.meta.url)('../main/speech-worker.js');
const say = (s, a = 0, each = .4) => s.split(' ').map((w, i) => ({ a: (a + i * each) * SEC, b: (a + i * each + each * .9) * SEC, w, glue: false, id: 'x' }));

test('글 조각을 낱말로 묶는다', () => {
  const W = wordsOf(['조', '금', '만', ' 생각을', ' 하면서', '.'], [.84, .96, 1.14, 1.38, 2.04, 2.5], 10, 13);
  assert.deepEqual(W.map(w => w[2]), ['조금만', '생각을', '하면서.']); assert.equal(W[0][0], 10.84); assert.ok(W.every(w => w[1] > w[0] && w[1] <= 13));
  const J = wordsOf(['今', '日', 'は'], [0, .2, .4], 0, 1); assert.equal(J.length, 3); assert.equal(textOf(J.map(w => ({ w: w[2], glue: !!w[3] }))), '今日は'); // 한자와 가나는 글자마다 나누되 붙여 쓴다
});
test('받아쓴 한국어의 띄어쓰기를 바로잡는다', () => {
  // 받아쓰기 모델이 실제로 내놓은 조각들. 낱말 안을 띄우거나 낱말 사이를 붙였다
  const read = (...k) => textOf(wordsOf(k, k.map((_, i) => i * .2), 0, 99).map(w => ({ w: w[2], glue: !!w[3] })));
  assert.equal(read('저', '녁', '에는', ' 따', ' 뜻', '한', ' 국', '수', ' ', '를', ' 먹', '습니다', '.'), '저녁에는 따뜻한 국수를 먹습니다.');
  assert.equal(read('호', '감', ' ', '을', ' 어느', ' 정도', ' 표현', '해', ' 보', ' ', '는', ' 것도', ' 좋', ' ', '을', ' 것', ' 같', ' 아', '요', '.'), '호감을 어느 정도 표현해 보는 것도 좋을 것 같아요.');
  assert.equal(read('우', '편', '물', ' 밀', '도', '는', ' 배', '달', ' 비용', '의', ' 부', '피', '보다', '2', ' 배', '에', ' 영향을', ' 미', '친다', '.'), '우편물 밀도는 배달 비용의 부피보다 2배에 영향을 미친다.');
  // 앞 조각의 끝 글자를 한 번 더 적은 것은 버리되, 본디 거듭되는 말은 둔다
  assert.equal(read('커', '티', '라는', ' 이름', '름', '의', ' 고객', '이', ' 있', '어요', '요', '.'), '커티라는 이름의 고객이 있어요.'); assert.equal(read(' 작가', '가', ' 다가', '가', '서', ' 천', '천', '히', ' 이해', '해', ' 주', '었다', '.'), '작가가 다가가서 천천히 이해해 주었다.');
  assert.equal(read(' 배', '에', ' 영향을', ' ', '을', ' 미', '친다', '.'), '배에 영향을 미친다.'); assert.equal(read(' 마을', '을', ' 지나', '요', '.'), '마을을 지나요.'); assert.equal(read(' 밥을', ' 을', '.'), '밥을.');
  // 한글이 닿지 않은 곳은 그대로 둔다
  assert.equal(read(' The', ' tri', 'bal', ' chief', 'tain', ' called', '.'), 'The tribal chieftain called.'); assert.equal(read(' 3', '.', '5', ' 4', '0', '0'), '3.5 400');
  // 조각 하나를 두 낱말로 나눠도 때가 차례대로 이어진다
  const W = wordsOf(['영', '화', '보는거', ' 어', '떨까요', '?'], [1, 1.2, 1.4, 2, 2.1, 2.9], 10, 14); assert.deepEqual(W.map(w => w[2]), ['영화', '보는', '거', '어떨까요?']); for (let i = 0; i < W.length; i++) { assert.ok(W[i][1] > W[i][0]); if (i) assert.ok(W[i][0] >= W[i - 1][1] - .001, W.join(' / ')); } assert.equal(W[0][0], 11); assert.ok(W[3][1] < 13);
});
test('모델에 넣기 전에 잡음을 붙여도 말의 자리는 그대로다', () => { const x = new Float32Array(100).fill(.5), y = cushion(x); assert.ok(Math.abs(y[LEAD + 50] - .5) < .001); assert.ok(y.subarray(0, LEAD).every(v => Math.abs(v) < .001)); assert.ok(y.subarray(0, LEAD).some(v => v !== 0)); });
test('자막은 한 줄 글자 수를 넘지 않고, 끝에 한 낱말만 남지 않는다', () => {
  const C = captions(say('조금만 생각을 하면서 살면 훨씬 편할 거야.'), { chars: 18 }); assert.deepEqual(C.map(c => c.t), ['조금만 생각을 하면서', '살면 훨씬 편할 거야']);
  const E = captions(say('The tribal chieftain called for the boy and presented him with fifty pieces of gold.'), { chars: 18 }); for (const c of E) assert.ok(c.t.length <= 36, c.t); assert.ok(E.at(-1).t.split(' ').length > 1); assert.equal(E.map(c => c.t).join(' '), 'The tribal chieftain called for the boy and presented him with fifty pieces of gold.');
});
test('문장 끝과 쉬는 곳에서 끊는다', () => { const W = [...say('안녕하세요. 저는 학생입니다.'), ...say('반갑습니다.', 5)], C = captions(W, { chars: 30 }); assert.deepEqual(C.map(c => c.t), ['안녕하세요', '저는 학생입니다', '반갑습니다']); for (let i = 1; i < C.length; i++) assert.ok(C[i].a >= C[i - 1].b); });
test('앞말에 기대는 말 앞에서는 끊지 않는다', () => {
  const cut = (s, o = { chars: 18 }) => captions(say(s), o).map(c => c.t.replace('\n', '⏎')).join(' / ');
  assert.equal(cut('스스로 좋다고 못 느끼는 게 제일 어려운 것 같아요'), '스스로 좋다고 못 느끼는 게 / 제일 어려운 것 같아요'); assert.equal(cut('제가 처음 이 일을 시작했을 때는 아무것도 몰랐어요'), '제가 처음 이 일을 시작했을 때는 / 아무것도 몰랐어요');
  assert.equal(cut('제가 수면 위로 올라갈 수 있게 도와드릴게요'), '제가 수면 위로 / 올라갈 수 있게 도와드릴게요'); assert.equal(cut('나는 오늘 당신이 한 일에 대해 정말 행복하고 감사해요'), '나는 오늘 당신이 한 일에 대해 / 정말 행복하고 감사해요');
  assert.equal(cut('자신에게 좀 더 여유로워지세요', { chars: 13, rows: 2 }), '자신에게⏎좀 더 여유로워지세요'); // 두 줄로 접을 때도 같다
});
test('두 줄 자막은 가운데에 가까운 빈칸에서 접는다', () => { const C = captions(say('오늘은 날씨가 아주 맑고 바람이 시원해요', 0, .3), { chars: 14, rows: 2 }); assert.equal(C.length, 1); const [a, b] = C[0].t.split('\n'); assert.ok(b && Math.abs(a.length - b.length) <= 5, C[0].t); });
test('타임라인에서 들리는 말만, 타임라인의 시각으로', () => {
  const lib = newLibrary('시험'), S = newProject('p', { w: 1280, h: 720, fd: 23520000 }); lib.media.m = { id: 'm', path: '/a.wav', name: 'a', kind: 'audio', dur: 10 * SEC, audio: { ch: 1, rate: 48000, ok: true }, words: [[1, 1.4, '하나'], [3, 3.4, '둘'], [6, 6.4, '셋']] };
  const it = { id: 'i', type: 'clip', media: 'm', name: 'a', start: 2 * SEC, dur: 3 * SEC, p: {} }; const P = { ...S, spine: [{ id: 'g', type: 'gap', start: 0, dur: 1 * SEC }, it] }; const W = spoken(P, lib); assert.deepEqual(W.map(w => w.w), ['둘']); assert.ok(Math.abs(W[0].a / SEC - 2) < .01, String(W[0].a / SEC)); // 1초 빈 칸 + (3 - 2)
  assert.equal(spoken({ ...P, spine: [P.spine[0], { ...it, a: { mute: true } }] }, lib).length, 0);
});
