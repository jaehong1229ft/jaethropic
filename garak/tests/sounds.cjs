// 시험에 쓰는 소리를 그 자리에서 만든다. 남의 녹음을 넣어 두지 않아도 되고, 정답(빠르기, 음높이)을 정확히 안다.
const fs = require('node:fs'), SR = 44100;
function wav(L, R = L, sr = SR) {
  const n = L.length, b = Buffer.alloc(44 + n * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4); b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4); } return b;
}
const hz = p => 440 * 2 ** ((p - 69) / 12);
/** 음들을 차례로 낸다. [[MIDI 음높이, 초], …]. cents만큼 틀리게 부를 수 있다 */
function tune(notes, cents = 0) { const out = []; for (const [p, d] of notes) { const n = Math.round(d * SR), f = hz(p + cents / 100); for (let i = 0; i < n; i++) { const t = i / SR, e = Math.min(1, t / .02) * Math.min(1, (d - t) / .05); let v = 0; for (let k = 1; k < 7; k++) v += Math.sin(2 * Math.PI * f * k * t) / k; out.push(v * .22 * Math.max(0, e)); } } return Float32Array.from(out); }
/** 킥과 스네어가 번갈아 나오고 하이햇이 여덟 번 치는 드럼 */
function beat(bpm, bars) { const spb = 60 / bpm, n = Math.round(bars * 4 * spb * SR), out = new Float32Array(n); let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 1073741823.5 - 1; const hit = (at, f) => { const a = Math.round(at * SR); for (let i = 0; i < SR * .25 && a + i < n; i++) out[a + i] += f(i / SR); };
  for (let b = 0; b < bars * 4; b++) { if (b % 2 === 0) hit(b * spb, t => Math.sin(2 * Math.PI * (50 * t + 8 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 14) * .8); else hit(b * spb, t => (rnd() * .5 + Math.sin(2 * Math.PI * 190 * t) * .4) * Math.exp(-t * 20)); for (const h of [0, .5]) hit((b + h) * spb, t => rnd() * Math.exp(-t * 90) * .22); } return out; }
const file = (path, L, R) => { fs.writeFileSync(path, wav(L, R)); return path; };
module.exports = { wav, tune, beat, file, SR };
