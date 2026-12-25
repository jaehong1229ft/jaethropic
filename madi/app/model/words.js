// 받아쓴 말. 원본마다 [시작 초, 끝 초, 낱말, 앞말에 붙으면 1]의 목록(media.words)을 간직한다.
// 여기서는 그 말을 타임라인의 시각으로 옮기고, 자막 한 장씩으로 나눈다.

import { sounds } from './eval.js';
import { fromSrc } from './speed.js';
import { SEC, flick } from './time.js';

/** 타임라인에서 들리는 말. [{ a, b, w, glue, id }] a와 b는 타임라인의 시각, id는 맨 바깥 클립 */
export function spoken(S, lib, { items, deep = 0 } = {}) {
  const out = []; for (const e of sounds(S, lib)) {
    const it = e.it, C = it.comp && deep < 6 ? lib.clips[it.comp] : null, M = it.media && lib.media[it.media]; if ((items && !items.includes(it.id)) || it.a?.mute || (!M?.words && !C)) continue;
    const W = C ? spoken(C, lib, { deep: deep + 1 }).map(w => [w.a, w.b, w.w, w.glue]) : M.words.map(w => [flick(w[0]), flick(w[1]), w[2], !!w[3]]);
    for (const [a, b, w, glue] of W) { const t = fromSrc(it, (a + b) / 2); if (t == null) continue; const at = e.abs + t - it.start; if (at < e.from || at >= e.to) continue; const x = fromSrc(it, a), y = fromSrc(it, b), p = x == null ? at : e.abs + x - it.start, q = y == null ? at : e.abs + y - it.start; out.push({ a: Math.max(e.from, Math.min(p, q)), b: Math.min(e.to, Math.max(p, q)), w, glue, id: it.id }); }
  }
  return out.sort((x, y) => x.a - y.a);
}
/** 낱말들을 이어 글로 */
export const textOf = W => W.reduce((s, w, i) => s + (i && !w.glue ? ' ' : '') + w.w, '');
/** 화면에서 차지하는 글자 수. 한글과 한자는 1, 로마자와 숫자는 절반 */
const wide = s => { let n = 0; for (const c of s) n += /[\u1100-\u11ff\u3040-\u30ff\u3130-\u318f\u3400-\u9fff\uac00-\ud7a3\uff00-\uff60]/.test(c) ? 1 : .5; return n; };
const END = /[.!?…。！？]["'”’)]?$/, SOFT = /[,;:、，]$/;
// 자막은 읽는 단위로 끊는다. 앞말에 기대는 말(의존 명사와 '있다, 없다') 앞이나, 뒷말을 꾸미는 짧은 말 뒤에서 끊으면 읽기 어렵다: "받았을 / 때", "할 / 수", "안 / 돼요"
const LEANS = /^(것|겁니|거(예요|에요|야|지|죠|다|고|는|라|든|니|냐|잖|랑|도|였|네)?$|거(라|든|니|잖)|게요?$|걸요?$|건(가|지|데|요|$)|때(?![리려렸린로론])|수(가|는|도|를|밖에|만)?$|줄(은|도|을|만)?$|적(이|은|도|에|엔)?$|데(에|는|도|가|다|서|요)?$|지(가|도|는)?$|뿐|만큼|대로|듯|채로?$|척(하|했|$)|동안|정도|중(에|이|인|$)|등(을|의|이|은|도)?$|전(에|부터|까지)|[후뒤](에|에는|에도)?$|[대위의관통](한|해|해서)$|비해서?$|있|없|싶|않|같(?!이|은))/;
const HELPS = /^(주[세시는면고었네려]|줘|줬|준다?$|줄(게|까)|드[리릴려렸]|봐|봤|볼(게|까|래|$)|보([세니면는시았자려]|고(?!서))|봅니|버[리려렸릴]|못[하했]|돼(요|서|도|야|$)|됩니|된다?$|됐|될(까|지|$)|되[고는어었면지니]|해(요|서|도|야|라|봐|보|볼|주|줘|버|$)|합니|한다|했|할(게|까|지|래|걸|$)|하([고는면세시네죠니여]|지(?!만)))/;
const LEADS = /^([이그저한두세네몇열안못잘더덜제내새첫각매온꼭좀왜참막또큰]|다섯|여섯|일곱|여덟|아홉|스무|어떤|무슨|여러|모든|아주|너무|정말|진짜|매우|가장|제일|이런|그런|저런|어느|다른|바로|a|an|the|of|to|in|on|at|for|with|and|or|but|my|your|his|her|our|their|its|this|that|is|are|was|were|be|i|we|you|he|she|they|it|will|can|not|very)$/i;
/** 앞말과 뒷말 사이에서 끊는 것이 얼마나 나쁜지 */
const lean = (a, b) => END.test(a) || SOFT.test(a) ? 0 : LEANS.test(b) || LEADS.test(a) ? .22 : HELPS.test(b) ? .07 : 0;
/** 자막 한 장씩으로 나눈다. chars: 한 줄 글자 수, rows: 줄 수, most: 한 장의 최대 길이(초). 문장 끝과 쉬는 곳에서 먼저 끊고, 긴 문장은 고르게 나눈다 */
export function captions(W, { chars = 18, rows = 1, most = 6 } = {}) {
  const max = chars * rows, G = []; W.forEach((w, i) => { const p = W[i - 1]; if (!p || w.a - p.b > .55 * SEC || END.test(p.w) || (w.id !== p.id && w.a - p.b > .2 * SEC)) G.push([]); G.at(-1).push(w); });
  const R = G.flatMap(L => split(L, max, most * SEC)).map(L => ({ a: L[0].a, b: L.at(-1).b, t: fold(tidy(textOf(L)), chars, rows) })); // 한 장이 너무 빨리 지나가거나 깜빡이지 않게 끝을 조금 늘린다
  R.forEach((c, i) => { const n = R[i + 1]?.a ?? Infinity; c.b = Math.min(n, Math.max(c.b + .12 * SEC, c.a + .8 * SEC)); if (n - c.b < .3 * SEC) c.b = n; }); return R.filter(c => c.t && c.b > c.a);
}
/** 한 문장을 비슷한 길이로 나눈다. 쉼표나 쉬는 곳에서 끊으면 더 좋게 본다. 마지막에 한 낱말만 남는 일을 막는다 */
function split(L, max, most) {
  const N = L.length, W = L.map(w => wide(w.w)), P = [0]; L.forEach((w, i) => P.push(P[i] + W[i] + (w.glue ? 0 : .5))); const width = (i, j) => P[j] - P[i] - (L[i].glue ? 0 : .5), fits = (i, j) => j - i === 1 || (width(i, j) <= max && L[j - 1].b - L[i].a <= most);
  for (let n = Math.max(1, Math.ceil(width(0, N) / max), Math.ceil((L[N - 1].b - L[0].a) / most)); n <= N; n++) {
    const aim = width(0, N) / n, C = Array.from({ length: n + 1 }, () => new Array(N + 1).fill(Infinity)), F = C.map(r => r.map(() => 0)); C[0][0] = 0;
    for (let k = 1; k <= n; k++) for (let j = k; j <= N; j++) for (let i = j - 1; i >= k - 1; i--) { if (!fits(i, j)) break; const good = j < N ? (SOFT.test(L[j - 1].w) ? .16 : 0) + Math.min(.12, Math.max(0, L[j].a - L[j - 1].b) / SEC * .4) - (L[j].glue ? .3 : lean(L[j - 1].w, L[j].w)) : 0, c = C[k - 1][i] + ((width(i, j) - aim) / max) ** 2 - good; if (c < C[k][j]) { C[k][j] = c; F[k][j] = i; } }
    if (C[n][N] === Infinity) continue; const out = []; for (let k = n, j = N; k > 0; k--) { out.unshift(L.slice(F[k][j], j)); j = F[k][j]; } return out;
  } return L.map(w => [w]);
}
/** 한글 자막은 관례대로 끝의 마침표를 뺀다 */
const tidy = s => /[가-힣]/.test(s) ? s.replace(/\.$/, '') : s;
/** 두 줄로 접는다. 가운데에 가까우면서 끊어 읽기 좋은 빈칸을 고른다 */
function fold(s, chars, rows) {
  if (rows < 2 || wide(s) <= chars) return s; const W = s.split(' '), mid = s.length / 2; let at = -1, best = Infinity, n = 0;
  for (let i = 1; i < W.length; i++) { n += W[i - 1].length + (i > 1 ? 1 : 0); const cost = Math.abs(n - mid) / chars + lean(W[i - 1], W[i]) * 2 + (Math.max(wide(s.slice(0, n)), wide(s.slice(n + 1))) > chars ? 1 : 0); if (cost < best) { best = cost; at = n; } }
  return at < 0 ? s.slice(0, Math.ceil(mid)) + '\n' + s.slice(Math.ceil(mid)) : s.slice(0, at) + '\n' + s.slice(at + 1);
}
