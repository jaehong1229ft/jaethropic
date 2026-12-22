// 윷놀이와 세계일주의 자가 대국. 신경망끼리 두게 해서 "이런 판에서는 누가 얼마나 이기더라"를 모읍니다. party_train.py가 여러 개를 동시에 띄웁니다.
//   node party_gen.js yut net.json 저장할파일 판수 씨앗 람다 흔들기      (net.json 대신 -를 쓰면 규칙만으로 두는 상대끼리)
//   node party_gen.js yut a.json b.json match 판수 씨앗                  두 신경망(또는 easy)의 승률을 잽니다
const fs = require('fs'), P = require('../party-net.js');
const [, , name, file, out, count, seed = 1, lambda = 0.8, noise = 0.05] = process.argv, G = P.GAMES[name];
const read = f => P.cpu(P.load(JSON.parse(fs.readFileSync(f))));
let rnd = P.dice(+seed * 7919);
const pick = a => a[Math.floor(rnd() * a.length)];
const deal = (sides, turn = 0) => (name === 'yut' ? G.start(sides, rnd() < 0.5 ? undefined : pick([2, 3, 4]), turn) : G.start(sides, 8 + Math.floor(rnd() * 23), turn));
// 한눈에 보고 두기: 끝 판들을 신경망으로 비교해 가장 좋은 것
function glance(net, S) {
  const plans = G.plans(S); if (plans.length === 1) return plans[0].S;
  const y = net(P.pack(G, plans.map(p => p.S))), me = G.turn(S); let best = -1, k = 0; plans.forEach((p, i) => { const v = P.worth(y, i, p.S, G, me); if (v > best) { best = v; k = i; } }); return plans[k].S;
}
const apply = (S, o) => (name === 'yut' ? G.move(S, o) : G.choose(S, o, rnd));

if (count === 'match') {
  const N = +seed, two = [file, out].map(f => (f === 'easy' ? null : read(f))), res = {}; rnd = P.dice(+lambda || 5);
  for (const sides of [2, 3, 4]) { let w = 0; for (let g = 0; g < N; g++) { // 한 자리는 a, 나머지는 b
    const S0 = name === 'yut' ? G.start(sides, undefined, Math.floor(rnd() * sides)) : G.start(sides, 20, Math.floor(rnd() * sides)), me = g % sides; let S = S0;
    while (G.win(S) < 0) { if (G.need(S)) G.chance(S, rnd); else { const net = two[+(G.turn(S) !== me)]; if (net) S = glance(net, S); else apply(S, G.easy(S, rnd)); } }
    w += G.win(S) === me; } res[sides] = (w / N).toFixed(3); }
  console.log(JSON.stringify(res)); process.exit();
}

const net = file === '-' ? null : read(file), idx = [], val = [], off = [0], Y = [], X = [], N = +count;
for (let g = 0; g < N; g++) {
  const sides = 2 + g % 3, nodes = []; let S = deal(sides, Math.floor(rnd() * sides));
  nodes.push(G.clone(S));
  while (G.win(S) < 0) {
    if (G.need(S)) G.chance(S, rnd);
    else if (rnd() < (net ? +noise : 0.3)) S = pick(G.plans(S)).S;                  // 가끔 아무거나 둬 봐야 안 해 본 길의 값도 배웁니다
    else if (net) S = glance(net, S); else apply(S, G.easy(S, rnd));
    if (G.win(S) < 0 && G.node(S)) nodes.push(G.clone(S));
  }
  // 배울 답: 마지막에 이긴 사람(1)과, 바로 다음 판에 대한 지금 신경망의 생각을 섞은 값(TD(λ)). 섞으면 운 때문에 생기는 흔들림이 줄어듭니다.
  const pk = P.pack(G, nodes), y = net && net(pk), T = nodes.length, win = G.win(S); let t = Array.from({ length: sides }, (_, p) => +(p === win)), rows = [];
  for (let i = T - 1; i >= 0; i--) { rows[i] = t; if (net) { const v = P.all(y, i, nodes[i], G); t = t.map((x, p) => +lambda * x + (1 - lambda) * v[p]); } }
  const base = idx.length; for (const x of pk.idx) idx.push(x); for (const x of pk.val) val.push(x);
  for (let i = 0; i < T; i++) { off.push(base + pk.off[i + 1]); const me = G.turn(nodes[i]); for (let k = 0; k < 4; k++) Y.push(k < sides ? rows[i][(me + k) % sides] : 0); X.push(sides); }
}
const n = X.length, h = Buffer.from(Int32Array.of(n, idx.length).buffer), b = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
fs.writeFileSync(out, Buffer.concat([h, b(Int32Array.from(off)), b(Float32Array.from(Y)), b(Uint16Array.from(idx)), b(Uint8Array.from(val)), b(Uint8Array.from(X))]));
console.log(JSON.stringify({ games: N, states: n, nnz: +(idx.length / n).toFixed(1) }));
