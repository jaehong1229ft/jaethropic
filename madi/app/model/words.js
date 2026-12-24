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
    for (let k = 1; k <= n; k++) for (let j = k; j <= N; j++) for (let i = j - 1; i >= k - 1; i--) { if (!fits(i, j)) break; const good = j < N ? (SOFT.test(L[j - 1].w) ? .16 : 0) + Math.min(.12, Math.max(0, L[j].a - L[j - 1].b) / SEC * .4) - (L[j].glue ? .3 : 0) : 0, c = C[k - 1][i] + ((width(i, j) - aim) / max) ** 2 - good; if (c < C[k][j]) { C[k][j] = c; F[k][j] = i; } }
    if (C[n][N] === Infinity) continue; const out = []; for (let k = n, j = N; k > 0; k--) { out.unshift(L.slice(F[k][j], j)); j = F[k][j]; } return out;
  } return L.map(w => [w]);
}
/** 한글 자막은 관례대로 끝의 마침표를 뺀다 */
const tidy = s => /[가-힣]/.test(s) ? s.replace(/\.$/, '') : s;
function fold(s, chars, rows) { if (rows < 2 || wide(s) <= chars) return s; const mid = s.length / 2; let at = -1; for (let i = 0; i < s.length; i++) if (s[i] === ' ' && (at < 0 || Math.abs(i - mid) < Math.abs(at - mid))) at = i; return at < 0 ? s.slice(0, Math.ceil(mid)) + '\n' + s.slice(Math.ceil(mid)) : s.slice(0, at) + '\n' + s.slice(at + 1); }
