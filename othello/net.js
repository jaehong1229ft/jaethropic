// 신경망 상대. 브라우저 Worker와 Node 시험이 함께 씁니다.
// 1) Net: net.json의 가중치로 판을 보고 "좋은 수일 확률(policy)"과 "형세(value)"를 냅니다.
// 2) think: 그 두 값을 나침반 삼아 수읽기 나무를 키웁니다(몬테카를로 트리 탐색, MCTS).
// 1)은 이 파일이 CPU로 하거나, 맥 앱에서는 ane.py가 뉴럴엔진으로 대신합니다. 2)는 어느 쪽이든 같습니다.
if (typeof importScripts === 'function') importScripts('engine.js');
var OthelloNet = (() => {
  const O = typeof Othello !== 'undefined' ? Othello : require('./engine.js');

  // float16 두 바이트를 숫자로
  const half = h => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e ? s * 2 ** (e - 15) * (1 + f / 1024) : s * 2 ** -14 * (f / 1024); };
  function load({ layers, blocks, f16 }) {
    const raw = Uint8Array.from(atob(f16), c => c.charCodeAt(0)); let at = 0;
    const take = n => { const a = new Float32Array(n); for (let i = 0; i < n; i++, at += 2) a[i] = half(raw[at] | raw[at + 1] << 8); return a; };
    return { blocks, L: layers.map(([i, o, k]) => ({ i, o, k, w: take(o * i * k * k), b: take(o) })) };
  }

  // 3x3 합성곱. 가장자리에 0을 둘러 10x10으로 만든 뒤 아홉 칸을 한 번에 곱해 더합니다. 입력 장을 두 장씩 묶는 것은 속도 때문입니다.
  function conv3({ i: ni, o: no, w, b }, x, relu, add) {
    const pad = new Float32Array((ni + 1) * 100), y = new Float32Array(no * 64), row = new Float32Array(64);
    for (let c = 0; c < ni; c++) for (let r = 0; r < 8; r++) for (let q = 0; q < 8; q++) pad[c * 100 + (r + 1) * 10 + q + 1] = x[c * 64 + r * 8 + q];
    for (let o = 0; o < no; o++) {
      row.fill(b[o]);
      for (let c = 0; c < ni; c += 2) {
        const k = (o * ni + c) * 9, two = c + 1 < ni, w0 = w[k], w1 = w[k + 1], w2 = w[k + 2], w3 = w[k + 3], w4 = w[k + 4], w5 = w[k + 5], w6 = w[k + 6], w7 = w[k + 7], w8 = w[k + 8];
        const u0 = two ? w[k + 9] : 0, u1 = two ? w[k + 10] : 0, u2 = two ? w[k + 11] : 0, u3 = two ? w[k + 12] : 0, u4 = two ? w[k + 13] : 0, u5 = two ? w[k + 14] : 0, u6 = two ? w[k + 15] : 0, u7 = two ? w[k + 16] : 0, u8 = two ? w[k + 17] : 0;
        for (let r = 0; r < 8; r++) {
          let p = c * 100 + r * 10, t = r * 8;
          let a0 = pad[p], a1 = pad[p + 1], b0 = pad[p + 10], b1 = pad[p + 11], c0 = pad[p + 20], c1 = pad[p + 21];             // 가로로 한 칸 옮길 때 두 줄은 다시 읽지 않음
          let d0 = pad[p + 100], d1 = pad[p + 101], e0 = pad[p + 110], e1 = pad[p + 111], f0 = pad[p + 120], f1 = pad[p + 121];
          for (const end = t + 8; t < end; t++, p++) {
            const a2 = pad[p + 2], b2 = pad[p + 12], c2 = pad[p + 22], d2 = pad[p + 102], e2 = pad[p + 112], f2 = pad[p + 122];
            row[t] += w0 * a0 + w1 * a1 + w2 * a2 + w3 * b0 + w4 * b1 + w5 * b2 + w6 * c0 + w7 * c1 + w8 * c2 + u0 * d0 + u1 * d1 + u2 * d2 + u3 * e0 + u4 * e1 + u5 * e2 + u6 * f0 + u7 * f1 + u8 * f2;
            a0 = a1; a1 = a2; b0 = b1; b1 = b2; c0 = c1; c1 = c2; d0 = d1; d1 = d2; e0 = e1; e1 = e2; f0 = f1; f1 = f2;
          }
        }
      }
      for (let t = 0, z = o * 64; t < 64; t++, z++) { const v = row[t] + (add ? add[z] : 0); y[z] = relu && v < 0 ? 0 : v; }
    }
    return y;
  }
  const dense = ({ i, o, k, w, b }, x, relu) => { const n = i * k * k, y = new Float32Array(o); for (let a = 0; a < o; a++) { let v = b[a]; for (let j = 0; j < n; j++) v += w[a * n + j] * x[j]; y[a] = relu && v < 0 ? 0 : v; } return y; };
  function forward({ L, blocks }, b, side) {
    const x = new Float32Array(192).fill(1, 128);
    for (let s = 0; s < 64; s++) { x[s] = +(b[s] === side); x[64 + s] = +(b[s] === -side); }
    let n = 0, h = conv3(L[n++], x, true);
    for (let k = 0; k < blocks; k++) { const a = conv3(L[n++], h, true); h = conv3(L[n++], a, true, h); }
    const p = conv3(L[n++], h, false), one = L[n++], v = new Float32Array(one.o * 64); // 1x1 합성곱
    for (let o = 0; o < one.o; o++) for (let s = 0; s < 64; s++) { let t = one.b[o]; for (let c = 0; c < one.i; c++) t += one.w[o * one.i + c] * h[c * 64 + s]; v[o * 64 + s] = t < 0 ? 0 : t; }
    return { p, v: Math.tanh(dense(L[n + 1], dense(L[n], v, true), false)[0]) };
  }

  // ---- 수읽기 ----
  const make = (b, side) => {
    const m = O.moves(b, side);
    if (m.length) return { b, side, m, N: 0, W: 0, kids: null, end: null };
    if (O.moves(b, -side).length) return { b, side, m: [-1], N: 0, W: 0, kids: null, end: null };
    const c = O.count(b); return { b, side, m, N: 0, W: 0, kids: null, end: Math.tanh((c.black - c.white) * side / 10) };
  };
  function expand(t, p) {
    const e = t.m.map(s => (s < 0 ? 0 : p[s])), top = Math.max(...e), z = e.map(v => Math.exp(v - top)), sum = z.reduce((a, v) => a + v, 0);
    t.kids = t.m.map((s, i) => ({ s, P: z[i] / sum, t: null, N: 0, W: 0 })); // N 방문 수, W 이 수를 둔 쪽에서 본 형세의 합
  }
  function choose(t) {
    const root = Math.sqrt(t.N + 1), fpu = (t.N ? t.W / t.N : 0) - 0.25; let best = -Infinity, k = null;
    for (const c of t.kids) { const u = (c.N ? c.W / c.N : fpu) + 1.6 * c.P * root / (1 + c.N); if (u > best) { best = u; k = c; } }
    return k;
  }
  // evaluate([{b, side}, ...]) → [{p, v}, ...]. batch = 한 번에 보낼 국면 수
  async function think(b, side, { evaluate, batch = 1, ms = 2500, max = 4000, open = false, alive = () => true }) {
    const root = make(b, side), t0 = Date.now(); let sims = 0, calls = 0;
    expand(root, (await evaluate([root]))[0].p);
    while (sims < max && Date.now() - t0 < ms && alive()) {
      const wait = [];
      for (let i = 0; i < batch; i++) {
        const path = []; let t = root;
        while (t.kids) { const c = choose(t); path.push([t, c]); c.N++; c.W--; t.N++; t.W--; if (!c.t) c.t = make(c.s < 0 ? t.b : O.play(t.b, t.side, c.s), -t.side); t = c.t; } // 가는 길을 잠시 나쁘게 쳐서 다음 갈래가 흩어지게 함
        if (t.end === null) { if (wait.some(w => w.t === t)) { undo(path); break; } wait.push({ t, path }); } else { back(path, -t.end); sims++; }
      }
      if (wait.length) { calls++; const r = await evaluate(wait.map(w => w.t)); wait.forEach((w, i) => { expand(w.t, r[i].p); w.t.v = r[i].v; back(w.path, -r[i].v); sims++; }); }
    }
    const list = [...root.kids].sort((p, q) => q.N - p.N); let pick = list[0];
    if (open) { const near = list.filter(c => c.N >= list[0].N * 0.6 && c.W / c.N > list[0].W / list[0].N - 0.05); pick = near[Math.floor(Math.random() * near.length)]; } // 초반에는 비슷하게 좋은 수를 섞어 매번 다른 판이 되게
    const q = Math.max(-0.999, Math.min(0.999, pick.N ? pick.W / pick.N : 0));
    return { sq: pick.s, lead: Math.atanh(q) * 10, sims, calls, ms: Date.now() - t0 };
  }
  // v는 마지막 수를 둔 쪽에서 본 형세. 한 수 올라갈 때마다 부호가 바뀝니다.
  function back(path, v) { for (let i = path.length - 1; i >= 0; i--, v = -v) { const [t, c] = path[i]; c.W += v + 1; t.W += v + 1; } }
  function undo(path) { for (const [t, c] of path) { c.N--; c.W++; t.N--; t.W++; } }

  return { load, forward, think };
})();
if (typeof module !== 'undefined') module.exports = OthelloNet;

if (typeof importScripts === 'function') {
  let net = null, ask = 0; const waits = new Map();
  const ready = () => (net ||= fetch('net.json').then(r => { if (!r.ok) throw Error('net.json ' + r.status); return r.json(); }).then(OthelloNet.load));
  const cpu = async list => { const n = await ready(); return list.map(t => OthelloNet.forward(n, t.b, t.side)); };
  // 뉴럴엔진으로 계산할 때는 판을 화면에 보내고, 화면이 ane.py에게 물어 답을 돌려줍니다.
  const far = list => new Promise((ok, no) => { waits.set(++ask, { ok, no }); postMessage({ ask, boards: list.map(t => Array.from(t.b, v => (v === t.side ? 'X' : v ? 'O' : '.')).join('')) }); });
  onmessage = async ({ data: d }) => {
    if (d.answer) { const w = waits.get(d.answer); waits.delete(d.answer); return d.error ? w?.no(Error(d.error)) : w?.ok(d.result); }
    try { postMessage({ id: d.id, ...(await OthelloNet.think(d.board, d.side, { evaluate: d.far ? far : cpu, batch: d.far ? 32 : 1, ms: d.ms, open: d.open })) }); }
    catch (e) { net = null; postMessage({ id: d.id, error: String(e?.message || e) }); }
  };
}
