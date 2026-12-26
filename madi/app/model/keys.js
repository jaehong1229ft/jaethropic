// 값과 키프레임. 값은 숫자나 숫자 묶음이고, 움직이는 값은 { k: [[시각, 값, 모양], …] }이다.
// 시각은 클립 안의 시간(클립의 start를 0으로 치지 않는다)이라, 앞을 잘라내도 움직임이 화면 내용과 함께 남는다.
// 모양: 'l' 곧게, 's' 부드럽게, 'h' 멈춰 있다가 바뀜

export const keyed = v => v != null && typeof v === 'object' && Array.isArray(v.k);
const mix = (a, b, t) => Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * t) : typeof a === 'number' ? a + (b - a) * t : t < 1 ? a : b;
const smooth = t => t * t * (3 - 2 * t);
/** 시각 t의 값 */
export function val(v, t, def) {
  if (v === undefined) return def; if (!keyed(v)) return v; const K = v.k, n = K.length; if (!n) return def;
  if (t <= K[0][0]) return K[0][1]; if (t >= K[n - 1][0]) return K[n - 1][1];
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (K[m][0] <= t) lo = m; else hi = m; }
  const [a, x, e] = K[lo], [b, y] = K[hi], u = (t - a) / (b - a); return e === 'h' ? x : mix(x, y, e === 's' ? smooth(u) : u);
}
/** 시각 t에 값을 넣는다. 움직이는 값이면 키프레임을 더하거나 고치고, 아니면 통째로 바꾼다 */
export function put(v, t, x, near = 0) {
  if (!keyed(v)) return x; const K = v.k.filter(k => Math.abs(k[0] - t) > near), old = v.k.find(k => Math.abs(k[0] - t) <= near);
  K.push([old ? old[0] : t, x, old?.[2] ?? 's']); K.sort((a, b) => a[0] - b[0]); return { k: K };
}
export const addKey = (v, t, def, near = 0) => { const x = val(v, t, def); return keyed(v) ? put(v, t, x, near) : { k: [[t, x, 's']] }; };
/** 키프레임을 지운다. 마지막 하나가 없어지면 그 값으로 멈춘다 */
export const dropKey = (v, t, near = 0) => { if (!keyed(v)) return v; const K = v.k.filter(k => Math.abs(k[0] - t) > near); return K.length ? { k: K } : v.k[0][1]; };
export const hasKey = (v, t, near = 0) => keyed(v) && v.k.some(k => Math.abs(k[0] - t) <= near);
export const nextKey = (v, t, dir, near = 0) => { if (!keyed(v)) return null; const L = v.k.map(k => k[0]); return dir > 0 ? L.find(x => x > t + near) ?? null : L.findLast(x => x < t - near) ?? null; };
/** 시각을 옮긴다(속도를 바꾸었을 때) */
export const mapKeys = (v, f) => keyed(v) ? { k: v.k.map(([t, x, e]) => [f(t), x, e]) } : v;
/** 묶음 안의 모든 값에 f를 적용한 사본. 효과 설정처럼 이름–값으로 된 묶음에 쓴다 */
export const eachVal = (o, f) => { const r = {}; for (const k in o) r[k] = keyed(o[k]) ? f(o[k]) : o[k]; return r; };
