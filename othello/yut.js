// 윷놀이 규칙. 화면(yut-ui.js), 신경망(party-net.js), Node 시험과 학습이 모두 이 파일 하나를 씁니다.
//
// 말의 자리는 번호 하나로 적습니다.
//   0 = 아직 안 나감, 33 = 났음(다 돌아 나감)
//   1~20 = 바깥길: 도1 개2 걸3 윷4 모5, 뒷도6 … 뒷모10, 찌도11 … 찌모15, 날도16 … 날윷19, 참먹이20
//   21 모도, 22 모개, 23 방, 24 속윷, 25 속모, 31 찌모   (모에서 꺾어 들어온 지름길)
//   26 뒷모도, 27 뒷모개, 28 방, 29 사려, 30 안찌, 32 참먹이 (뒷모에서 꺾어 들어온 지름길)
// 방, 찌모, 참먹이는 같은 자리인데 번호가 둘입니다. 빽도가 나오면 온 길로 되돌아가야 해서, 어느 길로 왔는지 기억해 둡니다.
var Yut = (() => {
  const HOME = 33, SPOTS = 34;
  const TYPE = ['빽도', '도', '개', '걸', '윷', '모'], STEP = [-1, 1, 2, 3, 4, 5];
  // 윷가락은 한쪽이 납작한 반달 모양이라 납작한 배가 위로 올 때가 더 많습니다. 여기서는 60%로 정했습니다.
  // 배가 1개 = 도(그중 표시한 가락 하나만 배이면 빽도), 2개 = 개, 3개 = 걸, 4개 = 윷, 0개 = 모
  const FLAT = 0.6, PROB = [0.0384, 0.1152, 0.3456, 0.3456, 0.1296, 0.0256];
  const NAME = ['', '도', '개', '걸', '윷', '모', '뒷도', '뒷개', '뒷걸', '뒷윷', '뒷모', '찌도', '찌개', '찌걸', '찌윷', '찌모', '날도', '날개', '날걸', '날윷', '참먹이',
    '모도', '모개', '방', '속윷', '속모', '뒷모도', '뒷모개', '방', '사려', '안찌', '찌모', '참먹이', '나기'];

  // 멈춘 자리에서 한 칸 나가는 곳. 모, 뒷모, 방에 멈췄으면 지름길로 꺾습니다.
  const first = s => ({ 0: 1, 5: 21, 10: 26, 20: HOME, 23: 29, 25: 31, 30: 32, 31: 16, 32: HOME })[s] ?? s + 1;
  // 지나가는 중에 한 칸 더 나가는 곳. 모와 뒷모는 그냥 지나고, 방은 들어온 방향 그대로 지납니다.
  const next = s => ({ 20: HOME, 25: 31, 30: 32, 31: 16, 32: HOME, 33: HOME })[s] ?? s + 1;
  const back = s => ({ 1: 20, 21: 5, 26: 10, 31: 25, 32: 30 })[s] ?? s - 1;
  const path = (s, n) => { if (n < 0) return s ? [back(s)] : []; const out = [first(s)]; while (out.length < n && out.at(-1) !== HOME) out.push(next(out.at(-1))); return out; };
  const TO = Array.from({ length: 33 }, (_, s) => STEP.map(n => path(s, n).at(-1) ?? 0)); // TO[자리][윷 결과] = 도착하는 자리
  const twin = s => ({ 23: 28, 28: 23, 15: 31, 31: 15, 20: 32, 32: 20 })[s] ?? 0;         // 번호만 다른 같은 자리
  const TWIN = Array.from({ length: SPOTS }, (_, s) => twin(s));

  // 상태: n[편*34 + 자리] = 그 자리에 있는 말의 수, hand[결과] = 던져 놓고 아직 쓰지 않은 결과, toss = 던질 차례인가
  function start(sides, pieces = [0, 0, 4, 3, 2][sides], turn = 0) {
    const n = new Uint8Array(sides * SPOTS);
    for (let p = 0; p < sides; p++) n[p * SPOTS] = pieces;
    return { sides, pieces, n, hand: new Uint8Array(6), turn, toss: true, turns: 0, win: -1 };
  }
  const clone = S => ({ ...S, n: S.n.slice(), hand: S.hand.slice() });
  const pass = S => { S.hand.fill(0); S.turn = (S.turn + 1) % S.sides; S.turns++; S.toss = true; };

  // 쓸 수 있는 (결과, 말)의 목록. 수 하나 = 결과 * 34 + 말의 자리
  function moves(S) {
    const out = [], at = S.turn * SPOTS;
    if (S.toss || S.win >= 0) return out;
    for (let t = 0; t < 6; t++) if (S.hand[t]) for (let s = t ? 0 : 1; s < HOME; s++) if (S.n[at + s]) out.push(t * SPOTS + s);
    return out;
  }
  // 윷을 던진 결과를 받습니다. 윷이나 모면 한 번 더 던집니다. 쓸 데가 없으면(판에 말이 없는데 빽도) 차례가 넘어갑니다.
  function toss(S, t) {
    S.hand[t]++; S.toss = t >= 4;
    if (!S.toss && !moves(S).length) { pass(S); return false; }
    return true;
  }
  // 말을 옮깁니다. 업힌 말은 함께 갑니다. 잡으면 한 번 더 던집니다. 돌려주는 값: { to, count: 함께 간 말, caught: 잡은 말, from: 잡힌 편들 }
  function move(S, m) {
    const t = Math.floor(m / SPOTS), s = m % SPOTS, at = S.turn * SPOTS, to = TO[s][t], other = TWIN[to];
    let count = s ? S.n[at + s] : 1, caught = 0; const from = [];
    S.n[at + s] -= count; S.hand[t]--;
    if (to !== HOME) {
      if (other) { S.n[at + to] += S.n[at + other]; S.n[at + other] = 0; }
      for (let p = 0; p < S.sides; p++) if (p !== S.turn) {
        const q = p * SPOTS, c = S.n[q + to] + (other ? S.n[q + other] : 0);
        if (c) { S.n[q] += c; S.n[q + to] = 0; if (other) S.n[q + other] = 0; caught += c; from.push(p); }
      }
    }
    S.n[at + to] += count;
    if (S.n[at + HOME] === S.pieces) S.win = S.turn;
    else if (caught) S.toss = true;
    else if (!moves(S).length) pass(S);
    return { to, count, caught, from };
  }

  // ---- 신경망과 학습이 쓰는 부분 ----
  const random = rnd => { let r = rnd(), t = 0; while (t < 5 && (r -= PROB[t]) >= 0) t++; return t; };
  // 던질 차례인 상태에서 시작해, 고를 것이 생기거나 차례가 넘어갈 때까지 던집니다.
  function chance(S, rnd) { const who = S.turns; do toss(S, random(rnd)); while (S.toss && S.win < 0 && S.turns === who); }
  // 지금 손에 든 결과를 다 쓰는 모든 방법과 그 끝의 상태. 같은 결과가 되는 순서는 하나로 합칩니다. [{ first: 맨 처음 둘 수, S }]
  function plans(S) {
    const out = [], seen = new Set();
    const key = S => String.fromCharCode(...S.n, ...S.hand, S.turn, +S.toss);
    (function go(T, head) {
      for (const m of moves(T)) {
        const U = clone(T); move(U, m); const k = key(U); if (seen.has(k)) continue; seen.add(k);
        if (U.toss || U.win >= 0) out.push({ first: head ?? m, S: U }); else if (out.length < 400) go(U, head ?? m);
      }
    })(S, null);
    return out;
  }
  // 신경망 입력. 던질 차례인 편부터 순서대로 적습니다. put(번호, 0~255)
  const SIZE = 306, SEAT = 75;
  function features(S, put) {
    for (let i = 0; i < S.sides; i++) {
      const p = (S.turn + i) % S.sides * SPOTS, q = i * SEAT;
      for (let s = 1; s < HOME; s++) { const c = S.n[p + s]; if (c) { put(q + s - 1, 255); if (c > 1) put(q + 31 + s, 85 * (c - 1)); } }
      put(q + 64 + S.n[p], 255); put(q + 69 + S.pieces - S.n[p + HOME], 255); put(q + 74, 255);
    }
    for (let t = 0; t < 6; t++) if (S.hand[t]) put(300 + t, Math.min(255, 100 * S.hand[t]));
  }
  // 규칙만으로 두는 쉬운 상대: 잡기 > 나기 > 업기 > 지름길 > 많이 간 말 순으로 점수를 매김
  function easy(S, rnd) {
    let best = -1, pick = 0;
    for (const m of moves(S)) {
      const U = clone(S), who = S.turn, s = m % SPOTS, r = move(U, m), own = r.to !== HOME && U.n[who * SPOTS + r.to] > r.count;
      const v = r.caught * 40 + (r.to === HOME ? 25 * r.count : 0) + (own ? 14 : 0) + ([5, 10, 23, 28].includes(r.to) ? 16 : 0) + s * 0.2 + rnd() * 12;
      if (v > best) { best = v; pick = m; }
    }
    return pick;
  }
  return { HOME, SPOTS, TYPE, STEP, PROB, FLAT, NAME, TO, TWIN, path, start, clone, moves, toss, move, pass, random, chance, plans, features, SIZE, easy, need: S => S.toss, node: S => S.toss, turn: S => S.turn, sides: S => S.sides, win: S => S.win };
})();
if (typeof module !== 'undefined') module.exports = Yut;
