// 늘이기와 음높이 바꾸기(위상 보코더). 길이와 높이를 따로, 그리고 시간에 따라 다르게 바꿀 수 있다.
//
// 만드는 순서: 새 소리의 시각 t마다 원본의 어디를 읽을지(map)와 높이 배율 p(t)가 정해진다.
// 1) 높이를 바꾼 만큼 미리 늘여 둔 소리 z(u)를 만든다(u는 p를 쌓은 값). 2) z를 p배로 읽어 y(t)를 얻는다.
// 프레임마다 '한 걸음 전'과의 위상 차이를 원본에서 직접 재므로 어떤 빠르기에서도 음이 흔들리지 않는다.
// 봉우리 주변의 위상을 함께 돌리는 방식(identity phase locking)은 Laroche와 Dolson(1999)의 공개 논문을 따른다.

import { FFT, hann } from '../engine/dsp.js';
import { flux } from './analysis.js';

/** 점들 [[원본초, 새초]…]과 배율 r로 새 시각 → 원본 시각 함수를 만든다. 점 밖은 배율 r로 이어진다 */
export function warpMap(warp, r = 1, dur = 0) {
  const W = [...(warp || [])].sort((a, b) => a[0] - b[0]).map(([s, d]) => [s, d * r]); if (!W.length) W.push([0, 0]); if (W[0][0] > 0) W.unshift([0, Math.max(0, W[0][1] - W[0][0] * r)]); const e = W.at(-1); if (e[0] < dur) W.push([dur, e[1] + (dur - e[0]) * r]);
  const to = (x, i, o) => { if (W.length < 2) return x * (o ? 1 / r : r); let k = 1; while (k < W.length - 1 && W[k][i] < x) k++; const a = W[k - 1], b = W[k], w = b[i] - a[i] || 1e-9; return a[o] + (x - a[i]) * (b[o] - a[o]) / w; }; return { fwd: s => to(s, 0, 1), inv: d => to(d, 1, 0), dur: W.at(-1)[1], pts: W };
}
/** ch: 채널들, map: warpMap의 결과, pit: 새 시각(초) → 반음, keep: 목소리 빛깔(포먼트) 지키기 */
export function stretch(ch, sr, map, pit = null, keep = false, prog) {
  const N = 4096, H = 1024, HN = N / 2, n = ch[0].length, st = ch.length > 1, L = ch[0], R = st ? ch[1] : ch[0], len = Math.max(1, Math.round(map.dur * sr)), F = new FFT(N), w = hann(N);
  // u(t): 5ms마다 높이 배율을 쌓는다
  const q = 240, K = Math.ceil(len / q) + 2, U = new Float64Array(K), RT = new Float32Array(K); for (let i = 0; i < K; i++) { RT[i] = pit ? Math.pow(2, pit(i * q / sr) / 12) : 1; U[i] = i ? U[i - 1] + (RT[i] + RT[i - 1]) / 2 * q : 0; } const uLen = Math.ceil(U[K - 1]) + N, zL = new Float32Array(uLen + N), zR = st ? new Float32Array(uLen + N) : zL, nm = new Float32Array(uLen + N); let ui = 0; const tOf = u => { while (ui < K - 2 && U[ui + 1] <= u) ui++; return (ui + (u - U[ui]) / Math.max(1e-6, U[ui + 1] - U[ui])) * q / sr; };
  const fx = flux(st ? mix(L, R) : L, sr, 480), fm = Math.max(1e-6, ...sample(fx)), hit = s => { const i = Math.round(s / 480); let v = 0; for (let k = i - 1; k <= i + 1; k++) v = Math.max(v, fx[k] || 0); return v > 3 && v > fm * .35 && v > (fx[i - 5] || 0) * 1.8; };
  const ar = new Float32Array(N), ai = new Float32Array(N), br = new Float32Array(N), bi = new Float32Array(N), M = new Float32Array(HN + 1), pk = new Int32Array(HN + 1), P = [new Float32Array(HN + 1), new Float32Array(HN + 1)], env = new Float32Array(HN + 1), cr = new Float32Array(N), ci = new Float32Array(N), frames = Math.ceil(uLen / H) + 4; let first = true;
  const load = (re, im, at) => { for (let i = 0; i < N; i++) { const j = at + i; re[i] = j >= 0 && j < n ? L[j] * w[i] : 0; im[i] = st && j >= 0 && j < n ? R[j] * w[i] : 0; } F.run(re, im); };
  for (let f = 0; f < frames; f++) {
    const u = (f - 2) * H, t = Math.max(0, tOf(Math.max(0, u + 0))), a = Math.round(map.inv(t) * sr + (u < 0 ? u : 0)) - HN; load(ar, ai, a); load(br, bi, a - H);
    // 실수 신호 둘을 한 번에 변환했으므로 왼쪽과 오른쪽을 나눈다
    const sL = [], reset = first || hit(a + HN); let top = 0; for (let k = 0; k <= HN; k++) { const m = (N - k) & (N - 1), lr = (ar[k] + ar[m]) / 2, li = (ai[k] - ai[m]) / 2, rr = (ai[k] + ai[m]) / 2, ri = (ar[m] - ar[k]) / 2; M[k] = lr * lr + li * li + (st ? rr * rr + ri * ri : 0); if (M[k] > top) top = M[k]; }
    let np = 0; for (let k = 2; k < HN - 1; k++) if (M[k] > M[k - 1] && M[k] >= M[k + 1] && M[k] > M[k - 2] && M[k] >= M[k + 2]) pk[np++] = k; if (!np) pk[np++] = 1;
    if (keep && pit) { for (let k = 0; k <= HN; k++) { cr[k] = Math.log(M[k] + 1e-9) / 2; ci[k] = 0; if (k && k < HN) { cr[N - k] = cr[k]; ci[N - k] = 0; } } F.run(cr, ci); const Q = Math.round(sr / 420); for (let k = 0; k < N; k++) { const d = Math.min(k, N - k), g = d < Q ? 1 : d < Q * 1.5 ? 1 - (d - Q) / (Q * .5) : 0; cr[k] *= g / N; ci[k] *= g / N; } F.run(cr, ci); for (let k = 0; k <= HN; k++) env[k] = cr[k]; }
    const pr = pit ? Math.pow(2, pit(t) / 12) : 1, two = st ? 2 : 1; cr.fill(0); ci.fill(0);
    for (let c = 0; c < two; c++) { const ph = P[c]; let lo = 0; for (let j = 0; j < np; j++) { const k = pk[j], hi = j + 1 < np ? (pk[j] + pk[j + 1]) >> 1 : HN, m = (N - k) & (N - 1), xr = c ? (ai[k] + ai[m]) / 2 : (ar[k] + ar[m]) / 2, xi = c ? (ar[m] - ar[k]) / 2 : (ai[k] - ai[m]) / 2, yr = c ? (bi[k] + bi[m]) / 2 : (br[k] + br[m]) / 2, yi = c ? (br[m] - br[k]) / 2 : (bi[k] - bi[m]) / 2, pa = Math.atan2(xi, xr), pb = Math.atan2(yi, yr), np2 = reset ? pa : ph[k] + pa - pb, th = np2 - pa, co = Math.cos(th), si = Math.sin(th);
        for (let b = lo; b <= hi; b++) { const m = (N - b) & (N - 1), zr = c ? (ai[b] + ai[m]) / 2 : (ar[b] + ar[m]) / 2, zi = c ? (ar[m] - ar[b]) / 2 : (ai[b] - ai[m]) / 2; let g = 1; if (keep && pit && pr !== 1) { const e = b * pr, i = Math.min(HN, e | 0); g = e >= HN ? 1 : Math.min(8, Math.exp(env[i] - env[b])); } const vr = (zr * co - zi * si) * g, vi = (zr * si + zi * co) * g; ph[b] = Math.atan2(vi, vr); if (c === 0) { cr[b] += vr; ci[b] += vi; if (b && b < HN) { cr[N - b] += vr; ci[N - b] -= vi; } } else { cr[b] -= vi; ci[b] += vr; if (b && b < HN) { cr[N - b] += vi; ci[N - b] += vr; } } } lo = hi + 1; } }
    first = false; for (let i = 0; i < N; i++) ci[i] = -ci[i]; F.run(cr, ci); const o = u - HN + HN; for (let i = 0; i < N; i++) { const j = o + i - HN + HN; if (j < 0 || j >= zL.length) continue; zL[j] += cr[i] / N * w[i]; if (st) zR[j] -= ci[i] / N * w[i]; nm[j] += w[i] * w[i]; } if (prog && f % 64 === 0) prog(f / frames);
  }
  const mk = m => new Float32Array(typeof SharedArrayBuffer === 'function' ? new SharedArrayBuffer(m * 4) : m), out = [mk(len)]; if (st) out.push(mk(len)); for (let j = 0; j < zL.length; j++) { const g = nm[j] > .05 ? 1 / nm[j] : 0; zL[j] *= g; if (st) zR[j] *= g; }
  // 창의 가운데가 HN이므로 z는 HN만큼 늦다
  for (let i = 0; i < len; i++) { const k = i / q | 0, fr = i / q - k, x = U[k] + (U[k + 1] - U[k]) * fr + HN, j = x | 0, d = x - j; for (let c = 0; c < out.length; c++) { const Z = c ? zR : zL, a = Z[j - 1] || 0, b = Z[j] || 0, e = Z[j + 1] || 0, g = Z[j + 2] || 0; out[c][i] = d ? b + .5 * d * (e - a + d * (2 * a - 5 * b + 4 * e - g + d * (3 * (b - e) + g - a))) : b; } } return out;
}
const mix = (a, b) => { const o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = (a[i] + b[i]) / 2; return o; }, sample = f => { const s = Array.from(f).sort((a, b) => b - a); return [s[Math.floor(s.length * .01)] || 0]; };

/** 음마다 높이 고치기. notes: [{s,e,p,to,fl(0~1 흔들림 줄이기)}] curve: analysis.pitch의 결과 → 시각별 반음 */
export function tuneCurve(notes, curve) { const { hop, f } = curve, N = f.length, out = new Float32Array(N); for (const q of notes) { const a = Math.max(0, Math.floor(q.s / hop)), b = Math.min(N, Math.ceil(q.e / hop)), d = q.to - q.p, k = q.fl || 0; for (let i = a; i < b; i++) out[i] = d - (f[i] ? (f[i] - q.p) * k : 0); } const S = 5, o2 = new Float32Array(N); let s = 0; for (let i = 0; i < N + S; i++) { s += out[i] || 0; if (i >= 2 * S + 1) s -= out[i - 2 * S - 1]; if (i >= S) o2[i - S] = s / (2 * S + 1); } return t => { const x = t / hop, i = x | 0; if (i < 0 || i >= N - 1) return o2[Math.max(0, Math.min(N - 1, i))] || 0; return o2[i] + (x - i) * (o2[i + 1] - o2[i]); }; }
