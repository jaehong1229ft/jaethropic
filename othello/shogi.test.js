// node shogi.test.js : 쇼기 규칙 확인
const C = require('./shogi.js')(), assert = require('assert'), has = (sfen, u) => { C.load(sfen); return C.legal().map(C.usi).includes(u); };
assert.deepEqual([1, 2, 3, 4].map(n => (C.load(C.START), C.perft(n))), [30, 900, 25470, 719731]); // 널리 공개된 표준값
// 타보외통: 보를 놓아 외통은 안 되지만, 있던 보를 밀어 외통은 됨
assert(!has('8k/9/6NG1/9/9/9/9/9/4K4 b P 1', 'P*1b')); assert(has('8k/9/6NGP/9/9/9/9/9/4K4 b - 1', '1c1b')); assert(has('8k/9/7G1/9/9/9/9/9/4K4 b P 1', 'P*1b')); // 달아날 칸이 있으면 놓을 수 있음
// 이보, 갈 곳 없는 자리, 반드시 승격
assert(!has('4k4/9/9/9/9/9/P8/9/4K4 b P 1', 'P*9e')); assert(!has('4k4/9/9/9/9/9/9/9/4K4 b N 1', 'N*3b')); assert(has('4k4/9/9/9/9/9/9/9/4K4 b N 1', 'N*3c')); assert(!has('4k4/3P5/9/9/9/9/9/9/4K4 b - 1', '6b6a')); assert(has('4k4/3P5/9/9/9/9/9/9/4K4 b - 1', '6b6a+'));
// 천일수: 그냥 네 번이면 비김, 장군만 되풀이했으면 부른 쪽(0 = 선수)이 짐
C.load(C.START, Array(3).fill(['2h3h', '8b7b', '3h2h', '7b8b']).flat()); assert.equal(C.repetition(), 'draw');
C.load('4k4/R8/9/9/9/9/9/9/4K4 b - 1', Array(3).fill(['9b9a', '5a5b', '9a9b', '5b5a']).flat()); assert.equal(C.repetition(), 0);
// 입옥 선언
C.load('K8/+R+R+B+B5/PPPPPPPP1/9/9/9/9/9/8k b 4G4S 1'); assert.equal(C.declaration().ok, true); C.load(C.START); assert.equal(C.declaration().ok, false);
// 외통 찾기
C.load('4k4/9/4P4/9/9/9/9/9/4K4 b G 1'); assert.equal(C.usi(C.mate(1, 1000)), 'G*5b');
console.log('shogi.js 통과');
