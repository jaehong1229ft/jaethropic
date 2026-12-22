// 신경망 상대. 브라우저 Worker와 Node 시험이 함께 씁니다. 오셀로와 쇼기가 같은 코드를 쓰고, 다른 점은 GAMES에만 있습니다.
// 1) forward: 가중치 파일(net.json, shogi-net.json)로 판을 보고 "좋은 수일 확률(policy)"과 "형세(value)"를 냅니다.
// 2) think: 그 두 값을 나침반 삼아 수읽기 나무를 키웁니다(몬테카를로 트리 탐색, MCTS).
// 1)은 이 파일이 CPU로 하거나, 맥 앱에서는 ane.py가 뉴럴엔진으로 대신합니다. 2)는 어느 쪽이든 같습니다.
if (typeof importScripts === 'function') importScripts('engine.js', 'shogi.js');
var BoardNet = (() => {
  const O = typeof Othello !== 'undefined' ? Othello : require('./engine.js'), Shogi = typeof ShogiCore !== 'undefined' ? ShogiCore : require('./shogi.js');

  // float16 두 바이트를 숫자로
  const half = h => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e ? s * 2 ** (e - 15) * (1 + f / 1024) : s * 2 ** -14 * (f / 1024); };
  const bytes = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
  function load({ layers, blocks, f16 }, plain) {
    const raw = bytes(f16); let at = 0;
    const take = n => { const a = new Float32Array(n); for (let i = 0; i < n; i++, at += 2) a[i] = half(raw[at] | raw[at + 1] << 8); return a; };
    const L = layers.map(([i, o, k]) => ({ i, o, k, w: take(o * i * k * k), b: take(o) })), net = { blocks, L, n: L[2 * blocks + 3].k, fast: null };
    if (!plain) try { net.fast = speed(net); } catch {} // WebAssembly를 막아 둔 화면에서는 자바스크립트로 계산(느릴 뿐 답은 같음)
    return net;
  }

  // 3x3 합성곱을 WebAssembly로: nn/conv.c를 컴파일한 것
  const WASM = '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';
  function speed({ L, blocks, n }) {
    const e = new WebAssembly.Instance(new WebAssembly.Module(bytes(WASM))).exports, F = new Float32Array(e.memory.buffer); let top = Math.ceil(e.heap() / 16) * 16;
    const room = size => { const p = top; top += Math.ceil(size / 4) * 16; if (top > F.length * 4) throw Error('memory'); return p; }, keep = a => { const p = room(a.length); F.set(a, p / 4); return p; };
    const P = L.slice(0, 1 + 2 * blocks).map(l => ({ ...l, w: keep(l.w), b: keep(l.b) })), wide = Math.max(L[0].i, L[0].o), [x, a, h, g] = [0, 0, 0, 0].map(() => room(wide * n * n)), pad = room((n + 2) * 16 * wide + 16);
    const conv = (l, x, y, add) => e.conv3(n, l.i, l.o, x, l.w, l.b, add, y, pad, 1);
    return input => {
      F.set(input, x / 4); let now = h, next = g; conv(P[0], x, now, 0);
      for (let k = 0; k < blocks; k++) { conv(P[1 + 2 * k], now, a, 0); conv(P[2 + 2 * k], a, next, now); [now, next] = [next, now]; }
      return F.slice(now / 4, now / 4 + L[0].o * n * n);
    };
  }

  // 같은 합성곱의 자바스크립트판. 가장자리에 0을 둘러 놓고 아홉 칸을 한 번에 곱해 더합니다. 입력 장을 두 장씩 묶는 것은 속도 때문입니다.
  function conv3(n, { i: ni, o: no, w, b }, x, relu, add) {
    const s = n + 2, S = s * s, nn = n * n, pad = new Float32Array((ni + 1) * S), y = new Float32Array(no * nn), row = new Float32Array(nn);
    for (let c = 0; c < ni; c++) for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) pad[c * S + (r + 1) * s + q + 1] = x[c * nn + r * n + q];
    for (let o = 0; o < no; o++) {
      row.fill(b[o]);
      for (let c = 0; c < ni; c += 2) {
        const k = (o * ni + c) * 9, two = c + 1 < ni, w0 = w[k], w1 = w[k + 1], w2 = w[k + 2], w3 = w[k + 3], w4 = w[k + 4], w5 = w[k + 5], w6 = w[k + 6], w7 = w[k + 7], w8 = w[k + 8];
        const u0 = two ? w[k + 9] : 0, u1 = two ? w[k + 10] : 0, u2 = two ? w[k + 11] : 0, u3 = two ? w[k + 12] : 0, u4 = two ? w[k + 13] : 0, u5 = two ? w[k + 14] : 0, u6 = two ? w[k + 15] : 0, u7 = two ? w[k + 16] : 0, u8 = two ? w[k + 17] : 0;
        for (let r = 0; r < n; r++) {
          let p = c * S + r * s, t = r * n;
          let a0 = pad[p], a1 = pad[p + 1], b0 = pad[p + s], b1 = pad[p + s + 1], c0 = pad[p + 2 * s], c1 = pad[p + 2 * s + 1];             // 가로로 한 칸 옮길 때 두 줄은 다시 읽지 않음
          let d0 = pad[p + S], d1 = pad[p + S + 1], e0 = pad[p + S + s], e1 = pad[p + S + s + 1], f0 = pad[p + S + 2 * s], f1 = pad[p + S + 2 * s + 1];
          for (const end = t + n; t < end; t++, p++) {
            const a2 = pad[p + 2], b2 = pad[p + s + 2], c2 = pad[p + 2 * s + 2], d2 = pad[p + S + 2], e2 = pad[p + S + s + 2], f2 = pad[p + S + 2 * s + 2];
            row[t] += w0 * a0 + w1 * a1 + w2 * a2 + w3 * b0 + w4 * b1 + w5 * b2 + w6 * c0 + w7 * c1 + w8 * c2 + u0 * d0 + u1 * d1 + u2 * d2 + u3 * e0 + u4 * e1 + u5 * e2 + u6 * f0 + u7 * f1 + u8 * f2;
            a0 = a1; a1 = a2; b0 = b1; b1 = b2; c0 = c1; c1 = c2; d0 = d1; d1 = d2; e0 = e1; e1 = e2; f0 = f1; f1 = f2;
          }
        }
      }
      for (let t = 0, z = o * nn; t < nn; t++, z++) { const v = row[t] + (add ? add[z] : 0); y[z] = relu && v < 0 ? 0 : v; }
    }
    return y;
  }
  const dense = ({ i, o, k, w, b }, x, relu) => { const n = i * k * k, y = new Float32Array(o); for (let a = 0; a < o; a++) { let v = b[a]; for (let j = 0; j < n; j++) v += w[a * n + j] * x[j]; y[a] = relu && v < 0 ? 0 : v; } return y; };
  const point = (nn, { i, o, w, b }, x, relu) => { const y = new Float32Array(o * nn); for (let a = 0; a < o; a++) for (let s = 0; s < nn; s++) { let t = b[a]; for (let c = 0; c < i; c++) t += w[a * i + c] * x[c * nn + s]; y[a * nn + s] = relu && t < 0 ? 0 : t; } return y; }; // 1x1 합성곱
  function forward({ L, blocks, n, fast }, x) {
    const nn = n * n; let k = 1 + 2 * blocks, h;
    if (fast) h = fast(x);
    else { h = conv3(n, L[0], x, true); for (let j = 1; j < k; j += 2) h = conv3(n, L[j + 1], conv3(n, L[j], h, true), true, h); }
    const pol = L[k++], p = pol.k === 1 ? point(nn, pol, h, false) : conv3(n, pol, h, false);
    return { p, v: Math.tanh(dense(L[k + 2], dense(L[k + 1], point(nn, L[k], h, true), true), false)[0]) };
  }

  // ---- 놀이마다 다른 부분 ----
  // look: 지금 국면에서 둘 수 있는 수(m), 그 수의 policy 번호(at), 끝났으면 둘 차례인 쪽의 결과(end). planes/key: 신경망에 줄 입력(CPU용 숫자 / 뉴럴엔진용 글자)
  const GAMES = {
    othello(b, side) {
      const st = [{ b, side }], now = () => st[st.length - 1];
      return {
        push(m) { const t = now(); st.push({ b: m < 0 ? t.b : O.play(t.b, t.side, m), side: -t.side }); }, pop() { st.pop(); },
        look() {
          const { b, side } = now(), m = O.moves(b, side); if (m.length) return { m, at: m, end: null };
          if (O.moves(b, -side).length) return { m: [-1], at: [0], end: null };
          const c = O.count(b); return { m, at: m, end: Math.tanh((c.black - c.white) * side / 10) };
        },
        planes() { const { b, side } = now(), x = new Float32Array(192).fill(1, 128); for (let s = 0; s < 64; s++) { x[s] = +(b[s] === side); x[64 + s] = +(b[s] === -side); } return x; },
        key() { const { b, side } = now(); return Array.from(b, v => (v === side ? 'X' : v ? 'O' : '.')).join(''); },
      };
    },
    shogi(sfen, moves) {
      const C = GAMES.core ||= Shogi(); C.load(sfen, moves); const root = C.ply();
      return {
        push: C.play, pop: C.back, planes: C.planes, key: C.key, name: C.usi,
        sure() { for (const n of [1, 3, 5, 7]) { const m = C.mate(n, 12000); if (m) return m; } return 0; }, // 장군만으로 이기는 수순은 확률이 아니라 끝까지 읽어서 찾음
        look() {
          const rep = C.ply() > root ? C.repetition() : null, m = C.legal();
          if (rep !== null) return { m, at: [], end: rep === 'draw' ? 0 : rep === C.turn() ? -1 : 1 };
          if (!m.length) return { m, at: [], end: -1 };
          if (C.ply() > root && C.mate(1, 400)) return { m, at: [], end: 1 };
          return { m, at: m.map(C.code), end: null };
        },
      };
    },
  };

  // ---- 수읽기 ----
  const leaf = l => ({ ...l, N: 0, W: 0, kids: null });
  function expand(t, p) {
    let top = -Infinity, sum = 0; for (const v of p) if (v > top) top = v; const z = Array.from(p, v => { const e = Math.exp(v - top); sum += e; return e; });
    t.kids = t.m.map((m, i) => ({ m, P: z[i] / sum, t: null, N: 0, W: 0 })); // N 방문 수, W 이 수를 둔 쪽에서 본 형세의 합
  }
  function choose(t) {
    const root = Math.sqrt(t.N + 1), fpu = (t.N ? t.W / t.N : 0) - 0.25; let best = -Infinity, k = null;
    for (const c of t.kids) { const u = (c.N ? c.W / c.N : fpu) + 1.6 * c.P * root / (1 + c.N); if (u > best) { best = u; k = c; } }
    return k;
  }
  // evaluate([{x, at}, ...]) → [{p: at 순서의 점수, v}, ...]. batch = 한 번에 보낼 국면 수, far = 뉴럴엔진용 글자로 보냄
  async function think(game, { evaluate, batch = 1, far = false, ms = 2500, max = 20000, open = false, alive = () => true }) {
    const t0 = Date.now(), ask = t => ({ x: far ? game.key() : game.planes(), at: t.at }), sure = game.sure?.();
    if (sure) return { m: sure, q: 1, sims: 0, calls: 0, sure: true, ms: Date.now() - t0 };
    const root = leaf(game.look()); let sims = 0, calls = 0;
    expand(root, (await evaluate([ask(root)]))[0].p);
    while (sims < max && Date.now() - t0 < ms && alive()) {
      const wait = [];
      for (let i = 0; i < batch; i++) {
        const path = []; let t = root;
        while (t.kids) { const c = choose(t); path.push([t, c]); c.N++; c.W--; t.N++; t.W--; game.push(c.m); if (!c.t) c.t = leaf(game.look()); t = c.t; } // 가는 길을 잠시 나쁘게 쳐서 다음 갈래가 흩어지게 함
        const twice = t.end === null && wait.some(w => w.t === t);
        if (twice) undo(path); else if (t.end === null) wait.push({ t, path, q: ask(t) }); else { back(path, -t.end); sims++; }
        for (let k = path.length; k--;) game.pop();
        if (twice) break;
      }
      if (wait.length) { calls++; const r = await evaluate(wait.map(w => w.q)); wait.forEach((w, i) => { expand(w.t, r[i].p); back(w.path, -r[i].v); sims++; }); }
    }
    const list = [...root.kids].sort((p, q) => q.N - p.N); let pick = list[0];
    if (open) { const near = list.filter(c => c.N >= list[0].N * 0.6 && c.W / c.N > list[0].W / list[0].N - 0.05); pick = near[Math.floor(Math.random() * near.length)]; } // 초반에는 비슷하게 좋은 수를 섞어 매번 다른 판이 되게
    return { m: pick.m, q: Math.max(-0.999, Math.min(0.999, pick.N ? pick.W / pick.N : 0)), sims, calls, ms: Date.now() - t0 };
  }
  // v는 마지막 수를 둔 쪽에서 본 형세. 한 수 올라갈 때마다 부호가 바뀝니다.
  function back(path, v) { for (let i = path.length - 1; i >= 0; i--, v = -v) { const [t, c] = path[i]; c.W += v + 1; t.W += v + 1; } }
  function undo(path) { for (const [t, c] of path) { c.N--; c.W++; t.N--; t.W++; } }

  const cpu = net => async list => list.map(({ x, at }) => { const { p, v } = forward(net, x); return { p: at.map(i => p[i]), v }; });
  return { load, forward, think, cpu, GAMES };
})();
if (typeof module !== 'undefined') module.exports = BoardNet;

if (typeof importScripts === 'function') {
  const nets = {}, waits = new Map(); let ask = 0;
  const ready = f => (nets[f] ||= fetch(f).then(r => { if (!r.ok) throw Error(`${f} ${r.status}`); return r.json(); }).then(j => BoardNet.cpu(BoardNet.load(j))));
  // 뉴럴엔진으로 계산할 때는 판을 화면에 보내고, 화면이 ane.py에게 물어 답을 돌려줍니다.
  const far = list => new Promise((ok, no) => { waits.set(++ask, { ok, no }); postMessage({ ask, list }); });
  // 받는 것: {id, game: 'othello', start: [판, 차례]} 또는 {id, game: 'shogi', start: [시작 국면, 수 목록]}
  onmessage = async ({ data: d }) => {
    if (d.answer) { const w = waits.get(d.answer); waits.delete(d.answer); return d.error ? w?.no(Error(d.error)) : w?.ok(d.result); }
    const file = d.game === 'shogi' ? 'shogi-net.json' : 'net.json';
    try {
      const evaluate = d.far ? far : await ready(file), game = BoardNet.GAMES[d.game](...d.start), r = await BoardNet.think(game, { evaluate, far: d.far, batch: d.far ? 32 : 1, ms: d.ms, open: d.open });
      postMessage({ id: d.id, ...r, name: game.name?.(r.m) });
    } catch (e) { delete nets[file]; postMessage({ id: d.id, error: String(e?.message || e) }); }
  };
}
