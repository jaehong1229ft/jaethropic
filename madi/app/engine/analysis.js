// 소리와 그림에서 자리를 찾는다: 박자, 말이 없는 곳, 장면이 바뀌는 곳, 같은 소리가 나는 두 클립의 어긋난 시간.
// 모두 이 컴퓨터 안에서 계산한다.

import { FFT, hann } from './dsp.js';

/** 소리가 갑자기 커지는 정도. 1초에 100칸. low는 낮은 소리만 본 값(첫 박을 고를 때 쓴다) */
export function flux(x, sr) {
  const hop = Math.round(sr / 100), N = sr > 30000 ? 1024 : 512, F = new FFT(N), w = hann(N), re = new Float32Array(N), im = new Float32Array(N), M = Math.floor(x.length / hop), out = new Float32Array(M), low = new Float32Array(M), H = N / 2, B = 40, map = new Uint8Array(H); let prev = new Float32Array(B), cur = new Float32Array(B); for (let k = 1; k < H; k++) map[k] = Math.min(B - 1, Math.floor(B * Math.log2(1 + k / H * 31) / 5));
  for (let m = 0; m < M; m++) { const at = m * hop - N / 2; for (let i = 0; i < N; i++) { re[i] = (x[at + i] || 0) * w[i]; im[i] = 0; } F.run(re, im); cur.fill(0); for (let k = 1; k < H; k++) cur[map[k]] += re[k] * re[k] + im[k] * im[k]; let s = 0, l = 0; for (let b = 0; b < B; b++) { cur[b] = Math.log1p(1000 * Math.sqrt(cur[b]) / N); const d = cur[b] - prev[b]; if (d > 0) { s += d; if (b < 6) l += d; } } out[m] = m ? s : 0; low[m] = m ? l : 0;[prev, cur] = [cur, prev]; } return { f: out, low };
}
/** 빠르기(BPM)와 박마다의 시각(초). 빠르기를 먼저 어림한 뒤, 타격과 간격을 함께 만족하는 박의 줄을 찾는다(동적 계획법, Ellis 2007) */
export function beats(x, sr) {
  const { f, low } = flux(x, sr), n = f.length; if (n < 300) return { bpm: 0, beats: [], bars: [], sure: 0 }; let m = 0; for (const v of f) m += v; m /= n; const g = new Float32Array(n); let sd = 0; for (let i = 0; i < n; i++) { g[i] = Math.max(0, f[i] - m * .8); sd += g[i] * g[i]; } sd = Math.sqrt(sd / n) || 1; for (let i = 0; i < n; i++) g[i] /= sd;
  const step = n > 60000 ? 2 : 1, ac = L => { let s = 0; const a = Math.floor(L), t = L - a; for (let i = 0; i + a + 1 < n; i += step) s += g[i] * (g[i + a] * (1 - t) + g[i + a + 1] * t); return s * step / (n - a); }; let e = 0; for (const v of g) e += v * v; e /= n; let best = null;
  for (let b = 60; b <= 200; b += .5) { const P = 6000 / b, s = (ac(P) + .6 * ac(P * 2) + .4 * ac(P * 4) + .35 * ac(P / 2)) / (2.35 * e) * Math.exp(-.5 * (Math.log2(b / 118) / .75) ** 2); if (!best || s > best.s) best = { b, s }; }
  for (const st of [.1, .02]) { const c = best.b; let top = -1; for (let b = c - st * 6; b <= c + st * 6; b += st) { const P = 6000 / b; let s = 0; for (const k of [1, 2, 4, 8, 16]) if (P * k < n * .7) s += ac(P * k); if (s > top) { top = s; best.b = b; } } }
  const P = 6000 / best.b, D = new Float32Array(n), from = new Int32Array(n).fill(-1); for (let i = 0; i < n; i++) { let b = 0, bj = -1; for (let j = Math.max(0, Math.round(i - 2 * P)); j <= i - P / 2; j++) { const s = D[j] - 90 * Math.log((i - j) / P) ** 2; if (s > b) { b = s; bj = j; } } D[i] = g[i] + b; from[i] = bj; }
  let z = n - 1; for (let i = Math.max(0, Math.floor(n - P * 1.5)); i < n; i++) if (D[i] > D[z]) z = i; const T = []; for (let i = z; i >= 0; i = from[i]) T.unshift(i); while (T.length > 1 && g[T[0]] < .05 && T[0] < 4) T.shift(); let bar = 0, bs = -1; for (let o = 0; o < 4; o++) { let s = 0; for (let i = o; i < T.length; i += 4) { let v = 0; for (let j = -2; j <= 2; j++) v = Math.max(v, low[T[i] + j] || 0); s += v; } if (s > bs * 1.02) { bs = s; bar = o; } }
  let bpm = best.b; if (Math.abs(bpm - Math.round(bpm)) < .15) bpm = Math.round(bpm); return { bpm: Math.round(bpm * 100) / 100, beats: T.map(i => i / 100), bars: T.filter((_, i) => i % 4 === bar).map(i => i / 100), sure: Math.min(1, best.s * 1.6) };
}
/** 조용한 구간. pk는 1초에 100칸(칸마다 [가장 큰 값, 평균 크기], 제곱근으로 적은 8비트). [[시작, 끝], …] 초 */
export function silence(pk, { db = -42, min = .5, pad = .12, from = 0, to = pk.length / 200 } = {}) {
  const th = Math.sqrt(10 ** (db / 20)) * 255, out = []; let a = -1; const i0 = Math.max(0, Math.floor(from * 100)), i1 = Math.min(pk.length / 2, Math.ceil(to * 100)); for (let i = i0; i <= i1; i++) { const q = i < i1 && pk[i * 2 + 1] < th && pk[i * 2] < th * 1.9; if (q && a < 0) a = i; else if (!q && a >= 0) { const s = a / 100 + (a > i0 ? pad : 0), e = i / 100 - (i < i1 ? pad : 0); if (e - s >= min - 2 * pad && (i - a) / 100 >= min && e > s) out.push([s, e]); a = -1; } } return out;
}
/** 말과 배경의 크기를 보고 고른 기준(dB). 조용한 쪽과 큰 쪽 사이에 둔다 */
export function quietLevel(pk, from = 0, to = pk.length / 200) { const L = []; for (let i = Math.floor(from * 100); i < to * 100 && i * 2 < pk.length; i++) { const v = (pk[i * 2 + 1] / 255) ** 2; L.push(v > 1e-5 ? 20 * Math.log10(v) : -90); } if (!L.length) return -42; L.sort((a, b) => a - b); const lo = L[Math.floor(L.length * .1)], hi = L[Math.floor(L.length * .9)]; return Math.round(Math.min(-24, Math.max(-62, hi - lo < 9 ? lo - 6 : lo + (hi - lo) * .38))); }
/** 장면이 갑자기 바뀐 화면의 번호. d는 앞 화면과의 차이, d2는 두 장 앞과의 차이(번쩍임을 거른다) */
export function cuts(d, d2) { const out = []; for (let i = 1; i < d.length; i++) { const v = d[i]; if (v < 14) continue; let s = 0, n = 0; for (let j = Math.max(1, i - 12); j <= Math.min(d.length - 1, i + 12); j++) if (Math.abs(j - i) > 1) { s += d[j]; n++; } const around = n ? s / n : 0, side = Math.max(i > 1 ? d[i - 1] : 0, d[i + 1] || 0); if (v > around * 3.2 + 6 && v > side * 1.6 && (d2[i + 1] === undefined || d2[i + 1] > v * .45) && (!out.length || i - out.at(-1) > 5)) out.push(i); } return out; }
/** 두 소리의 어긋난 시간(초). b를 얼마나 늦춰야 a와 맞는지. sure는 얼마나 뚜렷한지 */
export function offset(a, b, sr) {
  const A = flux(a, sr).f, B = flux(b, sr).f; let N = 1; while (N < A.length + B.length) N *= 2; const F = new FFT(N), ar = new Float32Array(N), ai = new Float32Array(N), br = new Float32Array(N), bi = new Float32Array(N), z = (x, o) => { let m = 0; for (const v of x) m += v; m /= x.length; let s = 0; for (const v of x) s += (v - m) ** 2; s = Math.sqrt(s / x.length) || 1; for (let i = 0; i < x.length; i++) o[i] = (x[i] - m) / s; }; z(A, ar); z(B, br); F.run(ar, ai); F.run(br, bi);
  for (let i = 0; i < N; i++) { const r = ar[i] * br[i] + ai[i] * bi[i], j = ai[i] * br[i] - ar[i] * bi[i]; ar[i] = r; ai[i] = -j; } F.run(ar, ai); let best = 0, k = 0, two = 0; for (let i = 0; i < N; i++) if (ar[i] > best) { best = ar[i]; k = i; } for (let i = 0; i < N; i++) if (Math.abs(i - k) > 20 && ar[i] > two) two = ar[i]; let lag = (k > N / 2 ? k - N : k) / 100;
  // 소리의 모양으로 1/1000초까지 맞춘다
  const W = Math.min(sr * 8, a.length, b.length), mid = Math.max(0, Math.floor(Math.max(0, lag) * sr)), s0 = mid + Math.max(0, Math.floor((Math.min(a.length - mid, b.length - Math.max(0, -lag * sr)) - W) / 2)); let top = -Infinity, at = 0; for (let o = -Math.round(sr * .02); o <= sr * .02; o++) { let s = 0; for (let i = 0; i < W; i += 3) { const p = a[s0 + i], q = b[s0 + i - Math.round(lag * sr) - o]; if (p !== undefined && q !== undefined) s += p * q; } if (s > top) { top = s; at = o; } } return { lag: lag + at / sr, sure: Math.max(0, Math.min(1, (best / (two || 1) - 1) * 2)) };
}
/** 그림의 밝기와 색을 숫자로. 색상 균형, 색 맞추기, AI가 그림을 읽을 때 쓴다. d는 RGBA */
export function colors(d) {
  const H = [0, 1, 2].map(() => new Uint32Array(256)), Y = new Uint32Array(256); let n = 0; const m = [0, 0, 0], q = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; n++; for (let c = 0; c < 3; c++) { const v = d[i + c]; H[c][v]++; m[c] += v; q[c] += v * v; } Y[Math.round(d[i] * .2126 + d[i + 1] * .7152 + d[i + 2] * .0722)]++; } if (!n) return null;
  const pc = (h, p) => { let s = 0; for (let i = 0; i < 256; i++) { s += h[i]; if (s >= n * p) return i / 255; } return 1; }; return { mean: m.map(x => x / n / 255), sd: q.map((x, c) => Math.sqrt(Math.max(0, x / n - (m[c] / n) ** 2)) / 255), lo: H.map(h => pc(h, .01)), hi: H.map(h => pc(h, .99)), mid: H.map(h => pc(h, .5)), y: [pc(Y, .02), pc(Y, .25), pc(Y, .5), pc(Y, .75), pc(Y, .98)] };
}
