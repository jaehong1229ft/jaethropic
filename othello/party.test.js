// node party.test.js                      : 윷놀이, 세계일주, 요트다이스의 규칙과 신경망 계산 확인
// node party.test.js yut 2 200            : 신경망(가상으로 64번 던져 봄) 한 명이 화면의 '쉬움'을 상대로 이기는 비율. 놀이, 인원, 판 수
const P = require('./party-net.js'), fs = require('fs'), assert = require('assert'), { yut: Y, trip: T, yacht: K } = P.GAMES;
const net = (name, plain) => { const n = P.load(JSON.parse(fs.readFileSync(`${__dirname}/${name}-net.json`)), plain); return plain ? P.slow(n) : P.cpu(n); };
const rnd = P.dice(7), pick = l => l[Math.floor(rnd() * l.length)];
const SAME = { yut: (n, f) => Y.start(n, pick([undefined, 2, 3, 4]), f), trip: (n, f) => T.start(n, 5 + Math.floor(rnd() * 26), f), yacht: (n, f) => K.start(n, f) };
const options = (g, S) => (g === 'yut' ? Y.moves(S) : P.GAMES[g].options(S)), apply = (g, S, o) => (g === 'yut' ? Y.move(S, o) : P.GAMES[g].choose(S, o, rnd));

const checks = {
  '윷놀이: 길'() {
    const to = (s, t) => Y.NAME[Y.TO[s][t]]; // t: 0 빽도, 1 도, 2 개, 3 걸, 4 윷, 5 모
    assert.equal(to(0, 5), '모'); assert.equal(to(5, 3), '방'); assert.equal(to(10, 3), '방'); assert.equal(Y.TO[1][0], 20); assert.equal(Y.TO[20][1], Y.HOME); assert.equal(Y.TO[19][1], 20); assert.equal(Y.TO[19][2], Y.HOME);
  },
  '윷놀이: 아무렇게나 3,000판'() {
    for (let g = 0; g < 3000; g++) {
      const n = 2 + g % 3, S = SAME.yut(n, g % n); let guard = 0;
      while (S.win < 0) {
        assert(++guard < 9000); if (S.toss) { Y.chance(S, rnd); continue; } const m = Y.moves(S); assert(m.length); Y.move(S, pick(m));
        for (let p = 0; p < n; p++) { let c = 0; for (let s = 0; s < 34; s++) c += S.n[p * 34 + s]; assert.equal(c, S.pieces); for (let s = 1; s < 33; s++) if (S.n[p * 34 + s]) for (let q = 0; q < n; q++) assert(q === p || !S.n[q * 34 + s], '두 사람의 말이 한자리에 있음'); }
      }
    }
  },
  '세계일주: 비싸게 지으며 2,000판'() {
    let sell = 0, broke = 0; for (let g = 0; g < 2000; g++) {
      const n = 2 + g % 3, S = SAME.trip(n, g % n); let guard = 0;
      while (S[T.WIN] < 0) { assert(++guard < 9000); if (T.need(S)) T.chance(S, rnd); else { const o = T.options(S); assert(o.length); sell += S[T.PHASE] === T.SELL; T.choose(S, rnd() < 0.6 ? o.at(-1) : pick(o), rnd); } for (let p = 0; p < n; p++) assert(S[T.at(p)] >= 0, '현금이 0보다 적음'); }
      for (let p = 0; p < n; p++) broke += S[T.at(p) + T.OUT];
    }
    assert(sell > 100 && broke > 500); return `팔기 ${sell}번, 파산 ${broke}번`;
  },
  '요트다이스: 점수'() {
    for (const [d, c, v] of [[[1, 1, 3, 4, 1], 0, 3], [[6, 6, 6, 6, 6], 5, 30], [[1, 2, 3, 4, 6], 9, 15], [[1, 2, 3, 4, 5], 10, 30], [[2, 3, 4, 5, 6], 9, 15], [[1, 2, 3, 5, 6], 9, 0], [[2, 2, 5, 5, 5], 8, 19], [[2, 2, 2, 2, 2], 8, 0], [[2, 2, 2, 2, 5], 7, 13], [[4, 4, 4, 4, 4], 7, 20], [[4, 4, 4, 4, 4], 11, 50], [[1, 6, 6, 5, 3], 6, 21]]) assert.equal(K.score(K.count(d), c), v, `${d} ${K.NAME[c]}`);
  },
  '요트다이스: 세 번 굴려 나올 확률'() { // 알려진 값: 요트 4.6029%. 칸이 하나만 남았을 때의 표가 이 값을 내야 함
    const only = (c, full) => { const S = K.start(2, 0); for (let k = 0; k < 12; k++) if (k !== c) S[K.at(0, k)] = 0; const L = K.leaves(S); return K.table(L, L.states.map(s => s[K.at(0, c)] / full)).V[3]; }, a = only(11, 50); assert(Math.abs(a - 0.046029) < 1e-5); return `요트 ${(a * 100).toFixed(4)}%, 라지 스트레이트 ${(only(10, 30) * 100).toFixed(2)}%`;
  },
  '신경망: WebAssembly와 자바스크립트의 답이 같음'() {
    const out = []; for (const g in P.GAMES) {
      const G = P.GAMES[g], list = []; for (let k = 0; k < 60; k++) { const n = 2 + k % 3, S = SAME[g](n, k % n); while (G.win(S) < 0) { if (G.need(S)) { if (G.node(S) && rnd() < 0.1) list.push(G.clone(S)); G.chance(S, rnd); } else apply(g, S, G.easy(S, rnd)); } }
      for (const S of list) { const seen = new Set(); G.features(S, (i, v) => { assert(i >= 0 && i < G.SIZE && Number.isInteger(v) && v >= 0 && v <= 255 && !seen.has(i)); seen.add(i); }); assert(seen.size <= 128); }
      const p = P.pack(G, list), a = net(g)(p), b = net(g, true)(p); let gap = 0; a.forEach((x, i) => { gap = Math.max(gap, Math.abs(x - b[i])); }); assert(gap < 1e-3); out.push(`${g} ${list.length}국면`);
    } return out.join(', ');
  },
  async '신경망: 고른 것이 규칙에 맞음'() { for (const g in P.GAMES) { const G = P.GAMES[g], f = net(g); for (let k = 0; k < 6; k++) { const n = 2 + k % 3, S = SAME[g](n, k % n); while (G.win(S) < 0) { if (G.need(S)) { G.chance(S, rnd); continue; } const r = await P.think(G, S, { evaluate: async p => f(p), ms: 1e9, max: 0 }); assert(options(g, S).includes(r.first)); assert(r.q >= 0 && r.q <= 1); apply(g, S, r.first); } } } },
};
(async () => {
  const [g, n = 2, N = 100] = process.argv.slice(2);
  if (!g) { for (const [name, f] of Object.entries(checks)) { const r = await f(); console.log('통과', name, r ? `(${r})` : ''); } return; }
  const G = P.GAMES[g], f = net(g); let w = 0; // 화면의 '쉬움'은 윷놀이와 세계일주에서 세 번에 한 번쯤 아무거나 고릅니다
  for (let k = 0; k < +N; k++) { const S = g === 'yut' ? Y.start(+n, undefined, k % n) : g === 'trip' ? T.start(+n, 20, k % n) : K.start(+n, k % n), me = Math.floor(k / n) % n; while (G.win(S) < 0) { if (G.need(S)) G.chance(S, rnd); else apply(g, S, G.turn(S) === me ? (await P.think(G, S, { evaluate: async p => f(p), ms: 1e9, max: 64 })).first : g !== 'yacht' && rnd() < 0.35 ? pick(options(g, S)) : G.easy(S, rnd)); } w += G.win(S) === me; }
  const r = w / N; console.log(`${n}명 ${N}판에서 신경망 한 명의 승률 ${(r * 100).toFixed(1)}% ±${(196 * Math.sqrt(r * (1 - r) / N)).toFixed(1)}, 운만이면 ${(100 / n).toFixed(0)}%`);
})();
