// 시간. 1초를 705,600,000칸(flick)으로 나눈 정수로 적는다.
// 23.976, 29.97 같은 프레임률과 44.1/48kHz 소리의 한 칸이 모두 딱 떨어지는 정수가 되므로, 오래 편집해도 오차가 쌓이지 않는다.

export const SEC = 705600000;
/** [이름, 한 프레임의 길이] */
export const RATES = [['23.976', 29429400], ['24', 29400000], ['25', 28224000], ['29.97', 23543520], ['30', 23520000], ['50', 14112000], ['59.94', 11771760], ['60', 11760000]];
export const rateName = fd => RATES.find(r => r[1] === fd)?.[0] || String(+(SEC / fd).toFixed(3));
/** 잰 초당 프레임 수에 가장 가까운 표준 프레임률 */
export const nearestRate = fps => RATES.reduce((a, b) => Math.abs(SEC / b[1] - fps) < Math.abs(SEC / a[1] - fps) ? b : a)[1];

export const flick = s => Math.round(s * SEC), secs = t => t / SEC;
export const snapF = (t, fd) => Math.round(t / fd) * fd, floorF = (t, fd) => Math.floor(t / fd + 1e-6) * fd, ceilF = (t, fd) => Math.ceil(t / fd - 1e-6) * fd;

const drops = fd => fd === 23543520 ? 2 : fd === 11771760 ? 4 : 0;
const p2 = n => String(n).padStart(2, '0');
/** 타임코드. 29.97과 59.94는 실제 시간과 어긋나지 않게 분마다 번호를 건너뛰는 방식(드롭 프레임, ;)으로 적는다 */
export function tc(t, fd, { short = false } = {}) {
  const neg = t < 0, base = Math.round(SEC / fd), d = drops(fd); let f = Math.round(Math.abs(t) / fd);
  if (d) { const ten = base * 600 - 9 * d, one = base * 60 - d, D = Math.floor(f / ten), M = f % ten; f += d * 9 * D + (M >= base * 60 ? d * (1 + Math.floor((M - base * 60) / one)) : 0); }
  const s = Math.floor(f / base), H = Math.floor(s / 3600), M = Math.floor(s / 60) % 60, S = s % 60, F = f % base, z = d ? ';' : ':';
  return (neg ? '-' : '') + (short && !H ? '' : p2(H) + ':') + p2(M) + ':' + p2(S) + z + p2(F);
}
const frameOf = (H, M, S, F, fd) => { const base = Math.round(SEC / fd), d = drops(fd), m = H * 60 + M; return (m * 60 + S) * base + F - d * (m - Math.floor(m / 10)); };
/** 타임코드 칸에 친 글을 시간으로. "1612"는 16초 12프레임, "+15"는 지금에서 15프레임 뒤, "2.5초"도 받는다 */
export function parseTc(str, fd, now = 0) {
  let s = String(str).trim(); if (!s) return null; const rel = s[0] === '+' ? 1 : s[0] === '-' ? -1 : 0; if (rel) s = s.slice(1).trim();
  let t; const sec = /^(\d*\.?\d+)\s*(초|s|sec)$/i.exec(s), fr = /^(\d+)\s*(프레임|f)$/i.exec(s);
  if (sec) t = snapF(flick(+sec[1]), fd); else if (fr) t = +fr[1] * fd;
  else { const P = /[:;.,]/.test(s) ? s.split(/[:;.,]/).map(x => x === '' ? 0 : +x) : (s.match(/^\d+$/) ? s.padStart(8, '0').slice(-8).match(/../g).map(Number) : null); if (!P || P.some(Number.isNaN) || P.length > 4) return null; while (P.length < 4) P.unshift(0); t = frameOf(...P, fd) * fd; }
  return rel ? now + rel * t : t;
}
/** 사람이 읽는 길이: 3.2초, 1분 05초 */
export function human(t) { const s = t / SEC; if (s < 60) return (s < 10 ? +s.toFixed(1) : Math.round(s)) + '초'; const m = Math.floor(s / 60), r = Math.round(s % 60); return m >= 60 ? `${Math.floor(m / 60)}시간 ${p2(m % 60)}분` : `${m}분 ${p2(r)}초`; }
/** 자막 파일(SRT, VTT)의 시각 */
export const srtTime = (t, dot = ',') => { const ms = Math.round(t / SEC * 1000), s = Math.floor(ms / 1000); return `${p2(Math.floor(s / 3600))}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}${dot}${String(ms % 1000).padStart(3, '0')}`; };
