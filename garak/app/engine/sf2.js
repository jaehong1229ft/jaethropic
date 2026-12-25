// 사운드폰트(SF2) 읽기. 실제 악기를 녹음한 소리 꾸러미(GeneralUser GS)에서 고른 악기의 조각만 꺼낸다.
// 규격: SoundFont Technical Specification 2.04

const G = { start: 0, end: 1, ls: 2, le: 3, startC: 4, modLfoP: 5, vibP: 6, modP: 7, fc: 8, q: 9, modF: 11, endC: 12, pan: 17, vibDel: 23, vibHz: 24, mDel: 25, mA: 26, mH: 27, mD: 28, mS: 29, mR: 30, del: 33, a: 34, h: 35, d: 36, s: 37, r: 38, inst: 41, key: 43, vel: 44, lsC: 45, att: 48, leC: 50, coarse: 51, fine: 52, smp: 53, mode: 54, scale: 56, ex: 57, root: 58 };
const DEF = { [G.fc]: 13500, [G.del]: -12000, [G.a]: -12000, [G.h]: -12000, [G.d]: -12000, [G.r]: -12000, [G.mDel]: -12000, [G.mA]: -12000, [G.mH]: -12000, [G.mD]: -12000, [G.mR]: -12000, [G.vibDel]: -12000, [G.scale]: 100, [G.root]: -1 };
const tc = v => v <= -12000 ? 0 : Math.pow(2, v / 1200);

export class Sf2 {
  constructor(buf) {
    this.dv = new DataView(buf); this.buf = buf; const ck = {}; const walk = (a, b) => { while (a + 8 <= b) { const id = this.str(a, 4), n = this.dv.getUint32(a + 4, true); if (id === 'LIST') walk(a + 12, a + 8 + n); else ck[id] = [a + 8, n]; a += 8 + n + (n & 1); } };
    if (this.str(0, 4) !== 'RIFF' || this.str(8, 4) !== 'sfbk') throw new Error('사운드폰트 파일이 아닙니다'); walk(12, buf.byteLength); this.ck = ck; this.pcm = new Int16Array(buf, ck.smpl[0], ck.smpl[1] >> 1); this.cache = new Map(); this.smp = new Map();
    const [p, n] = ck.phdr; this.presets = []; for (let i = 0; i < n / 38 - 1; i++) { const o = p + i * 38; this.presets.push({ name: this.str(o, 20), prog: this.dv.getUint16(o + 20, true), bank: this.dv.getUint16(o + 22, true), bag: this.dv.getUint16(o + 24, true), to: this.dv.getUint16(o + 62, true) }); }
  }
  str(o, n) { let s = ''; for (let i = 0; i < n; i++) { const c = this.dv.getUint8(o + i); if (!c) break; s += String.fromCharCode(c); } return s.trim(); }
  /** 묶음(bag) a~b의 값 목록. 첫 묶음이 끝값(inst나 smp)을 안 가지면 모두에게 적용되는 기본값이다 */
  bags(kind, a, b) { const B = this.ck[kind + 'bag'][0], Q = this.ck[kind + 'gen'][0], end = kind === 'p' ? G.inst : G.smp, out = []; let glob = {}; for (let i = a; i < b; i++) { const s = this.dv.getUint16(B + i * 4, true), e = this.dv.getUint16(B + i * 4 + 4, true), g = {}; for (let k = s; k < e; k++) { const op = this.dv.getUint16(Q + k * 4, true); g[op] = op === G.key || op === G.vel ? [this.dv.getUint8(Q + k * 4 + 2), this.dv.getUint8(Q + k * 4 + 3)] : this.dv.getInt16(Q + k * 4 + 2, true); } if (g[end] === undefined) { if (i === a) glob = g; } else out.push({ ...glob, ...g }); } return out; }
  sample(i) {
    let s = this.smp.get(i); if (s) return s; const o = this.ck.shdr[0] + i * 46, u = k => this.dv.getUint32(o + k, true), start = u(20), end = u(24), n = end - start, L = new Float32Array(typeof SharedArrayBuffer === 'function' ? new SharedArrayBuffer((n + 8) * 4) : n + 8), P = this.pcm; for (let k = 0; k < n; k++) L[k] = P[start + k] / 32768;
    s = { L, n, ls: u(28) - start, le: u(32) - start, sr: u(36), pitch: this.dv.getUint8(o + 40), cor: this.dv.getInt8(o + 41) }; this.smp.set(i, s); return s;
  }
  find(bank, prog) { return this.presets.find(p => p.bank === bank && p.prog === prog) || this.presets.find(p => p.bank === (bank >= 120 ? 128 : 0) && p.prog === prog) || this.presets.find(p => p.bank === (bank >= 120 ? 128 : 0)); }
  /** 악기 하나의 조각 목록. 샘플러(inst.js)가 그대로 쓴다 */
  zones(bank, prog, sr) {
    const id = bank + ':' + prog; if (this.cache.has(id)) return this.cache.get(id); const P = this.find(bank, prog), out = []; if (!P) return out; const I = this.ck.inst[0];
    for (const pz of this.bags('p', P.bag, P.to)) {
      const o = I + pz[G.inst] * 22, pk = pz[G.key] || [0, 127], pv = pz[G.vel] || [0, 127];
      for (const iz of this.bags('i', this.dv.getUint16(o + 20, true), this.dv.getUint16(o + 42, true))) {
        const ik = iz[G.key] || [0, 127], iv = iz[G.vel] || [0, 127], lo = Math.max(pk[0], ik[0]), hi = Math.min(pk[1], ik[1]), vlo = Math.max(pv[0], iv[0], 1), vhi = Math.min(pv[1], iv[1]); if (lo > hi || vlo > vhi) continue;
        const v = k => (iz[k] ?? DEF[k] ?? 0) + (pz[k] || 0), s = this.sample(iz[G.smp]), root = iz[G.root] >= 0 && iz[G.root] != null ? iz[G.root] : s.pitch, at = (a, b) => (iz[a] || 0) + 32768 * (iz[b] || 0), fc = 8.176 * Math.pow(2, v(G.fc) / 1200), mode = iz[G.mode] || 0, sus = v(G.s);
        out.push({ L: s.L, R: null, lo, hi, vlo, vhi, root: root - v(G.coarse) - (v(G.fine) + s.cor) / 100, track: (iz[G.scale] ?? 100) / 100, start: Math.max(0, at(G.start, G.startC)), end: Math.min(s.n, s.n + at(G.end, G.endC)), ls: s.ls + at(G.ls, G.lsC), le: s.le + at(G.le, G.leC), loop: mode === 1 ? 1 : mode === 3 ? 2 : 0, rate: s.sr / sr, g: Math.pow(10, -v(G.att) * .4 / 200), pan: Math.max(-1, Math.min(1, v(G.pan) / 500)), env: [tc(v(G.del)), tc(v(G.a)), tc(v(G.h)), tc(v(G.d)), Math.pow(10, -Math.max(0, sus) / 200), tc(v(G.r))], fc: fc > 18000 ? 0 : fc, q: Math.max(.5, .707 * Math.pow(10, v(G.q) / 200)), mf: v(G.modF), mp: v(G.modP), me: v(G.modF) || v(G.modP) ? [tc(v(G.mDel)), tc(v(G.mA)), tc(v(G.mH)), tc(v(G.mD)), Math.max(0, 1 - v(G.mS) / 1000), tc(v(G.mR))] : null, vib: v(G.vibP) ? [tc(v(G.vibDel)), 8.176 * Math.pow(2, v(G.vibHz) / 1200), v(G.vibP)] : null, ex: iz[G.ex] || 0, drum: bank >= 120 });
      }
    }
    // 드럼은 치고 손을 떼도 끝까지 울린다
    if (bank >= 120) for (const z of out) { z.hold = !z.loop; z.g *= .62; } this.cache.set(id, out); return out;
  }
}
