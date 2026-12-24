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
test('모델에 넣기 전에 잡음을 붙여도 말의 자리는 그대로다', () => { const x = new Float32Array(100).fill(.5), y = cushion(x); assert.ok(Math.abs(y[LEAD + 50] - .5) < .001); assert.ok(y.subarray(0, LEAD).every(v => Math.abs(v) < .001)); assert.ok(y.subarray(0, LEAD).some(v => v !== 0)); });
test('자막은 한 줄 글자 수를 넘지 않고, 끝에 한 낱말만 남지 않는다', () => {
  const C = captions(say('조금만 생각을 하면서 살면 훨씬 편할 거야.'), { chars: 18 }); assert.deepEqual(C.map(c => c.t), ['조금만 생각을 하면서', '살면 훨씬 편할 거야']);
  const E = captions(say('The tribal chieftain called for the boy and presented him with fifty pieces of gold.'), { chars: 18 }); for (const c of E) assert.ok(c.t.length <= 36, c.t); assert.ok(E.at(-1).t.split(' ').length > 1); assert.equal(E.map(c => c.t).join(' '), 'The tribal chieftain called for the boy and presented him with fifty pieces of gold.');
});
test('문장 끝과 쉬는 곳에서 끊는다', () => { const W = [...say('안녕하세요. 저는 학생입니다.'), ...say('반갑습니다.', 5)], C = captions(W, { chars: 30 }); assert.deepEqual(C.map(c => c.t), ['안녕하세요', '저는 학생입니다', '반갑습니다']); for (let i = 1; i < C.length; i++) assert.ok(C[i].a >= C[i - 1].b); });
test('두 줄 자막은 가운데에 가까운 빈칸에서 접는다', () => { const C = captions(say('오늘은 날씨가 아주 맑고 바람이 시원해요', 0, .3), { chars: 14, rows: 2 }); assert.equal(C.length, 1); const [a, b] = C[0].t.split('\n'); assert.ok(b && Math.abs(a.length - b.length) <= 5, C[0].t); });
test('타임라인에서 들리는 말만, 타임라인의 시각으로', () => {
  const lib = newLibrary('시험'), S = newProject('p', { w: 1280, h: 720, fd: 23520000 }); lib.media.m = { id: 'm', path: '/a.wav', name: 'a', kind: 'audio', dur: 10 * SEC, audio: { ch: 1, rate: 48000, ok: true }, words: [[1, 1.4, '하나'], [3, 3.4, '둘'], [6, 6.4, '셋']] };
  const it = { id: 'i', type: 'clip', media: 'm', name: 'a', start: 2 * SEC, dur: 3 * SEC, p: {} }; const P = { ...S, spine: [{ id: 'g', type: 'gap', start: 0, dur: 1 * SEC }, it] }; const W = spoken(P, lib); assert.deepEqual(W.map(w => w.w), ['둘']); assert.ok(Math.abs(W[0].a / SEC - 2) < .01, String(W[0].a / SEC)); // 1초 빈 칸 + (3 - 2)
  assert.equal(spoken({ ...P, spine: [P.spine[0], { ...it, a: { mute: true } }] }, lib).length, 0);
});
