// 받아쓴 한국어의 띄어쓰기를 다시 정한다. 받아쓰기 모델은 글자는 잘 맞히지만 "호감 을", "느끼 는"처럼 낱말 안을 띄울 때가 있다.
// 글자와 글자 사이마다 둘레에 있는 글자 조각들의 점수를 더하고, 0보다 크면 띄운다.
// 점수표(spacing.bin)는 공개된 한국어 글로 가르쳤다. 가르치는 법은 tools/spacing/, 글의 출처는 LICENSES.md에 있다.

const fs = require('node:fs'), path = require('node:path');
// 조각의 자리 [처음, 길이]. 둘레 여덟 글자를 0~7로 셀 때 3번이 사이의 바로 앞 글자, 4번이 바로 뒤 글자다
const PIECES = [[3, 1], [4, 1], [2, 1], [5, 1], [2, 2], [3, 2], [4, 2], [1, 3], [2, 3], [3, 3], [4, 3], [0, 4], [1, 4], [2, 4], [3, 4], [4, 4], [1, 5], [2, 5], [1, 6]], SIZE = 1 << 24;
/** 받아쓰기 모델이 정한 띄어쓰기를 얼마나 믿을지. 크면 모델을 따르고 0이면 점수표만 본다. 문장 300개로 견주어 골랐다 */
const TRUST = 2, HANGUL = /[가-힣]/, LETTER = /[0-9A-Za-z가-힣]/;

let table = null;
/** 파일에는 쓰는 칸만 있다. 칸마다 앞 칸과의 거리(7비트씩, 이어지면 맨 위 비트가 1)와 점수(1/16 단위) */
function load() {
  const b = fs.readFileSync(path.join(__dirname, 'spacing.bin')), T = new Int8Array(SIZE); let i = 0, at = 0;
  while (i < b.length) { let far = 0, up = 0, x; do { x = b[i++]; far |= (x & 127) << up; up += 7; } while (x > 127); at += far; T[at] = b.readInt8(i++); }
  return T;
}
/** 글자 조각을 표의 칸 번호로 바꾼다. tools/spacing/train.c와 똑같아야 한다 */
function slot(c, at, k) { const [from, len] = PIECES[k]; let h = (2166136261 ^ Math.imul(k, 0x9E3779B1)) >>> 0; for (let i = 0; i < len; i++) { h ^= c[at + from + i]; h = Math.imul(h, 16777619); h ^= h >>> 15; } h = Math.imul(h, 0x85EBCA6B); h ^= h >>> 13; return h & (SIZE - 1); }
/** 글자들 사이의 점수. i번째는 i번째 글자의 바로 앞이다. 숫자끼리, 로마자끼리는 같은 글자로 본다 */
function scores(C) {
  table ||= load(); const c = [1, 1, 1, 1, ...C.map(x => /[0-9]/.test(x) ? 48 : /[A-Za-z]/.test(x) ? 97 : x.charCodeAt(0)), 2, 2, 2, 2];
  return C.map((_, i) => { let z = 0; if (i) for (let k = 0; k < PIECES.length; k++) z += table[slot(c, i, k)]; return z / 16; });
}
/** 글자들과 '앞을 띄웠나' 표시를 받아, 한글 둘레의 표시를 다시 정해 돌려준다. 문장부호에서 끊어서 본다 */
function respace(C, gaps) {
  const out = [...gaps];
  for (let i = 0; i < C.length;) {
    let j = i; while (j < C.length && LETTER.test(C[j])) j++;
    const z = j - i > 1 ? scores(C.slice(i, j)) : []; for (let k = i + 1; k < j; k++) if (HANGUL.test(C[k - 1]) || HANGUL.test(C[k])) out[k] = z[k - i] + (gaps[k] ? TRUST : -TRUST) > 0;
    i = Math.max(j, i + 1);
  }
  return out;
}
module.exports = { respace, scores };
