// 윷놀이, 세계일주, 요트다이스의 신경망 상대. 화면의 Worker, Node 시험, 자가 대국 학습(nn/party_gen.js)이 함께 씁니다.
// 1) 신경망: "지금 판이 이러면 편마다 이길 확률이 얼마인가"를 어림합니다. 윷이나 주사위를 던지기 직전의 판을 봅니다.
// 2) think: 고를 수 있는 방법을 모두 둬 본 판들을 1)로 비교하고, 좋은 몇 가지는 그 뒤를 수백 번 가상으로 던져 보며 다시 비교합니다(롤아웃, rollout).
//    요트다이스는 가상으로 던져 볼 필요가 없습니다. 한 차례 안의 확률은 정확히 계산할 수 있어서, 차례가 끝난 판들만 1)로 평가하면 가장 좋은 방법이 나옵니다(yacht.js의 table).
// 1)은 이 파일이 CPU로 하거나, 맥에서는 ane.py가 뉴럴엔진으로 대신합니다. 2)는 어느 쪽이든 같습니다.
if (typeof importScripts === 'function') importScripts('yut.js', 'trip.js', 'yacht.js');
var PartyNet = (() => {
  const GAMES = typeof Yut !== 'undefined' ? { yut: Yut, trip: Trip, yacht: Yacht } : { yut: require('./yut.js'), trip: require('./trip.js'), yacht: require('./yacht.js') };

  // float16 두 바이트를 숫자로
  const half = h => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e ? s * 2 ** (e - 15) * (1 + f / 1024) : s * 2 ** -14 * (f / 1024); };
  const bytes = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
  // 가중치 파일: size = [입력, 첫째 층, 둘째 층, 4], 층마다 가중치(들어오는 칸마다 한 줄)와 편향
  function load({ size, f16 }, plain) {
    const raw = bytes(f16), w = new Float32Array(raw.length / 2); for (let i = 0; i < w.length; i++) w[i] = half(raw[2 * i] | raw[2 * i + 1] << 8);
    const net = { size, w, fast: null };
    if (!plain) try { net.fast = speed(net); } catch {} // WebAssembly를 막아 둔 화면에서는 자바스크립트로 계산(느릴 뿐 답은 같음)
    return net;
  }

  // nn/party.c를 컴파일한 것
  const WASM = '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';
  const MANY = 1024, NNZ = 128; // 한 번에 계산하는 국면 수, 국면 하나에서 0이 아닌 입력의 최대 수
  function speed({ size, w }) {
    const e = new WebAssembly.Instance(new WebAssembly.Module(bytes(WASM))).exports, buf = e.memory.buffer; let top = Math.ceil(e.heap() / 16) * 16;
    const room = n => { const p = top; top += Math.ceil(n / 16) * 16; if (top > buf.byteLength) throw Error('memory'); return p; };
    const pw = room(w.length * 4), ps = room(16), po = room(MANY * 4 + 4), pi = room(MANY * NNZ * 2), pv = room(MANY * NNZ), pt = room((size[1] + size[2]) * 4), py = room(MANY * size[3] * 4);
    new Float32Array(buf, pw, w.length).set(w); new Int32Array(buf, ps, 4).set(size);
    const O = new Int32Array(buf, po, MANY + 1), I = new Uint16Array(buf, pi, MANY * NNZ), V = new Uint8Array(buf, pv, MANY * NNZ), Y = new Float32Array(buf, py, MANY * size[3]);
    return ({ n, off, idx, val }) => {
      const y = new Float32Array(n * 4);
      for (let a = 0; a < n; a += MANY) {
        const m = Math.min(MANY, n - a), base = off[a]; for (let r = 0; r <= m; r++) O[r] = off[a + r] - base;
        I.set(idx.subarray(base, off[a + m])); V.set(val.subarray(base, off[a + m]));
        e.run(m, po, pi, pv, ps, pw, pt, py); y.set(Y.subarray(0, m * 4), a * 4);
      }
      return y;
    };
  }
  function slow({ size: [i, a, b, c], w }) {
    const b1 = i * a, w2 = b1 + a, b2 = w2 + a * b, w3 = b2 + b, b3 = w3 + b * c;
    return ({ n, off, idx, val }) => {
      const y = new Float32Array(n * c);
      for (let r = 0; r < n; r++) {
        const h = w.slice(b1, w2), g = w.slice(b2, w3), z = r * c;
        for (let k = off[r]; k < off[r + 1]; k++) for (let j = 0, p = idx[k] * a, v = val[k] / 255; j < a; j++) h[j] += v * w[p + j];
        for (let q = 0; q < a; q++) if (h[q] > 0) for (let j = 0, p = w2 + q * b; j < b; j++) g[j] += h[q] * w[p + j];
        for (let j = 0; j < c; j++) y[z + j] = w[b3 + j];
        for (let q = 0; q < b; q++) if (g[q] > 0) for (let j = 0, p = w3 + q * c; j < c; j++) y[z + j] += g[q] * w[p + j];
      }
      return y;
    };
  }
  const cpu = net => net.fast || slow(net);

  // 판 여러 개를 신경망 입력으로. 대부분 0이라서 0이 아닌 칸의 번호(idx)와 값(val)만 적습니다. r번째 판의 몫은 off[r]부터 off[r+1] 앞까지
  let I = new Uint16Array(NNZ * 1024), V = new Uint8Array(NNZ * 1024);
  function pack(G, list) {
    const n = list.length, off = new Int32Array(n + 1); let k = 0;
    if (I.length < n * NNZ) { I = new Uint16Array(n * NNZ); V = new Uint8Array(n * NNZ); }
    const put = (i, v) => { I[k] = i; V[k++] = v; };
    for (let r = 0; r < n; r++) { G.features(list[r], put); off[r + 1] = k; }
    return { n, off, idx: I.slice(0, k), val: V.slice(0, k) };
  }
  // 신경망의 출력(국면마다 네 숫자)에서 seat번 사람이 이길 확률. 출력은 던질 차례인 사람부터 순서대로입니다.
  function chance(y, r, S, G, seat) {
    const n = G.sides(S), z = r * 4, me = (seat - G.turn(S) + n) % n; let s = 0; for (let i = 0; i < n; i++) s += Math.exp(y[z + i] - y[z + me]); return 1 / s;
  }
  const worth = (y, r, S, G, seat) => (G.win(S) >= 0 ? +(G.win(S) === seat) : chance(y, r, S, G, seat));
  const all = (y, r, S, G) => Array.from({ length: G.sides(S) }, (_, p) => worth(y, r, S, G, p));

  // 씨앗이 같으면 같은 순서로 나오는 난수. 여러 방법을 같은 주사위로 비교하려고 씁니다.
  const dice = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, seed | 1); t = t + Math.imul(t ^ t >>> 7, t | 61) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  // 지금 고를 것이 있는 국면 S에서 무엇을 할지 정합니다. evaluate(pack) → 출력(국면마다 네 숫자)
  // depth: 가상으로 몇 번 더 던져 볼지, width: 한 번에 몇 갈래씩 그려 볼지, keep: 끝까지 비교할 방법의 수
  async function think(G, S, { evaluate, ms = 1000, depth = 4, width = 32, keep = 6, near = 0.12, max = 1e9, seed = Math.random() * 2 ** 31 | 0, alive = () => true }) {
    const t0 = Date.now(), me = G.turn(S);
    if (G.leaves) { const L = G.leaves(S), y = await evaluate(pack(G, L.states)), n = L.states.length, { o, q } = G.decide(S, G.table(L, L.states.map((s, i) => worth(y, i, s, G, me)))); return { first: o, q, plans: n, seen: n, calls: 1, runs: 1, ms: Date.now() - t0 }; }
    const plans = G.plans(S); let seen = plans.length, calls = 1, runs = 0;
    const y = await evaluate(pack(G, plans.map(p => p.S))); plans.forEach((p, i) => { p.q = p.v = worth(y, i, p.S, G, me); p.n = p.sum = p.sq = 0; });
    plans.sort((a, b) => b.v - a.v);
    let arms = []; for (const p of plans) if (p.v >= plans[0].v - near && arms.length < keep) arms.push(p); // 한눈에 나쁜 것은 버림
    while (new Set(arms.map(a => a.first)).size > 1 && runs < max && Date.now() - t0 < ms && alive()) {
      let live = [];
      for (let w = 0; w < width; w++) { seed = seed * 48271 % 2147483647; for (const arm of arms) live.push({ arm, S: G.clone(arm.S), rnd: dice(seed) }); }
      for (let d = 0; d < depth; d++) {
        const ask = [], who = [];
        for (const L of live) {
          if (G.win(L.S) >= 0) continue;
          if (G.need(L.S)) G.chance(L.S, L.rnd);
          if (G.win(L.S) < 0 && !G.need(L.S)) { const p = G.plans(L.S), a = ask.length; for (const x of p) ask.push(x.S); if (p.length > 1) who.push([L, a, p.length]); else L.S = p[0].S; }
        }
        if (!who.length) continue;
        const y = await evaluate(pack(G, ask)); calls++; seen += ask.length;
        for (const [L, a, n] of who) { const mover = G.turn(L.S); let best = -1, k = a; for (let i = a; i < a + n; i++) { const v = worth(y, i, ask[i], G, mover); if (v > best) { best = v; k = i; } } L.S = ask[k]; }
      }
      const y = await evaluate(pack(G, live.map(L => L.S))); calls++; seen += live.length; runs += width;
      live.forEach((L, i) => { const v = worth(y, i, L.S, G, me); L.arm.n++; L.arm.sum += v; L.arm.sq += v * v; });
      for (const a of arms) { a.q = a.sum / a.n; a.se = Math.sqrt(Math.max(1e-6, a.sq / a.n - a.q * a.q) / a.n); }
      arms.sort((a, b) => b.q - a.q);
      if (runs >= 64) arms = arms.filter(a => a.q + 2 * a.se >= arms[0].q - 2 * arms[0].se); // 뒤집힐 가망이 없는 것은 그만 봄
    }
    const best = arms[0];
    return { first: best.first, q: best.q, plans: plans.length, seen, calls, runs, ms: Date.now() - t0 };
  }
  // 편마다 이길 확률(신경망이 본 대로)
  async function look(G, S, evaluate) { return G.win(S) >= 0 ? all(null, 0, S, G) : all(await evaluate(pack(G, [S])), 0, S, G); }

  return { GAMES, load, cpu, slow, pack, worth, all, dice, think, look };
})();
if (typeof module !== 'undefined') module.exports = PartyNet;

if (typeof importScripts === 'function') {
  const nets = {}, waits = new Map(); let ask = 0;
  const ready = game => (nets[game] ||= fetch(`${game}-net.json`).then(r => { if (!r.ok) throw Error(`${game}-net.json ${r.status}`); return r.json(); }).then(j => { const f = PartyNet.cpu(PartyNet.load(j)); return async p => f(p); }).catch(e => { delete nets[game]; throw e; }));
  // 뉴럴엔진으로 계산할 때는 판들을 화면에 보내고, 화면이 ane.py에게 물어 답을 돌려줍니다.
  const far = game => pack => new Promise((ok, no) => { waits.set(++ask, { ok, no }); postMessage({ ask, game, pack }); });
  // 받는 것: {id, game: 'yut' 또는 'trip', S: 규칙의 상태, look: 이길 확률만 볼지, far, ms}
  onmessage = async ({ data: d }) => {
    if (d.answer) { const w = waits.get(d.answer); waits.delete(d.answer); return d.error ? w?.no(Error(d.error)) : w?.ok(d.result); }
    try {
      const G = PartyNet.GAMES[d.game], evaluate = d.far ? far(d.game) : await ready(d.game);
      postMessage({ id: d.id, ...(d.look ? { q: await PartyNet.look(G, d.S, evaluate) } : await PartyNet.think(G, d.S, { evaluate, ms: d.ms, width: d.far ? 64 : 32 })) });
    } catch (e) { postMessage({ id: d.id, error: String(e?.message || e) }); }
  };
}
