// 요트다이스 규칙(2~4명). 화면, 신경망, 자가 대국 학습이 함께 씁니다.
// 상태 S는 숫자 배열 하나: 앞쪽은 차례와 주사위, 뒤쪽은 자리마다 점수 12칸(-1이면 아직 빈칸)
// 할 수 있는 일(o)은 번호로 적습니다. 0~30: 남길 주사위를 이진수로 적은 것(1번 주사위 = 1, 2번 = 2, 3번 = 4 …), 나머지를 다시 굴림 / 32~43: 점수 칸 0~11에 적기
var Yacht = (() => {
  const TURN = 0, LEFT = 1, WIN = 2, SIDES = 3, FIRST = 4, DIE = 5, BOX = 10, MARK = 32; // LEFT: 더 굴릴 수 있는 횟수(3이면 아직 안 굴림)
  const NAME = ['1', '2', '3', '4', '5', '6', '초이스', '포카드', '풀하우스', '스몰 스트레이트', '라지 스트레이트', '요트'], GOAL = 63, BONUS = 35;
  const at = (p, c = 0) => BOX + p * 12 + c;

  function start(sides, turn = 0) { const S = new Int16Array(BOX + 48).fill(-1); S[TURN] = S[FIRST] = turn; S[LEFT] = 3; S[SIDES] = sides; S.fill(0, DIE, BOX); return S; }
  const clone = S => S.slice();
  const upper = (S, p) => { let s = 0; for (let c = 0; c < 6; c++) s += Math.max(0, S[at(p, c)]); return s; };
  const total = (S, p) => { let s = upper(S, p); if (s >= GOAL) s += BONUS; for (let c = 6; c < 12; c++) s += Math.max(0, S[at(p, c)]); return s; };
  // 눈마다 몇 개인지(n[1]~n[6])를 보고 c번 칸에 적을 점수
  function score(n, c) {
    if (c < 6) return n[c + 1] * (c + 1);
    let sum = 0, most = 0, pair = false, run = 0, long = 0; for (let k = 1; k <= 6; k++) { sum += n[k] * k; if (n[k] > most) most = n[k]; if (n[k] === 2) pair = true; run = n[k] ? run + 1 : 0; if (run > long) long = run; }
    return [sum, most >= 4 ? sum : 0, most === 3 && pair ? sum : 0, long >= 4 ? 15 : 0, long >= 5 ? 30 : 0, most === 5 ? 50 : 0][c - 6];
  }
  const count = d => { const n = [0, 0, 0, 0, 0, 0, 0]; for (const k of d) n[k]++; return n; };
  const worth = (S, c) => score(count(S.subarray(DIE, BOX)), c);

  function options(S) {
    const l = []; if (S[WIN] >= 0 || S[LEFT] === 3) return l; if (S[LEFT]) for (let m = 0; m < 31; m++) l.push(m);
    for (let c = 0; c < 12; c++) if (S[at(S[TURN], c)] < 0) l.push(MARK + c); return l;
  }
  const throwDice = (S, keep, rnd) => { for (let i = 0; i < 5; i++) if (!(keep >> i & 1)) S[DIE + i] = 1 + Math.floor(rnd() * 6); S[LEFT]--; };
  const chance = (S, rnd) => throwDice(S, 0, rnd);
  // c번 칸에 v점을 적고 다음 사람에게. 모두 다 적었으면 끝: 총점이 높은 사람이 이기고, 같으면 먼저 시작한 사람(뒤에 하는 쪽이 남의 점수를 보고 하는 이점이 있어서)
  function mark(S, c, v) {
    const n = S[SIDES], p = S[TURN]; S[at(p, c)] = v; S[TURN] = (p + 1) % n; S[LEFT] = 3; S.fill(0, DIE, BOX);
    for (let k = 0; k < 12; k++) if (S[at(S[TURN], k)] < 0) return;
    let best = -1; for (let i = 0; i < n; i++) { const q = (S[FIRST] + i) % n, t = total(S, q); if (t > best) { best = t; S[WIN] = q; } }
  }
  function choose(S, o, rnd) { if (o < MARK) throwDice(S, o, rnd); else mark(S, o - MARK, worth(S, o - MARK)); }

  // ---- 이번 차례의 정답 ----
  // 주사위는 눈과 확률이 뻔해서, 차례가 끝난 뒤의 판들만 신경망이 평가해 주면 그 안에서는 가장 좋은 방법을 정확히 계산할 수 있습니다.
  // 주사위 묶음(순서 없이 0~5개)마다 번호를 붙입니다. 462가지이고, 다섯 개짜리가 252가지
  const KEY = new Map(), SETS = [], key = n => n[1] + 6 * (n[2] + 6 * (n[3] + 6 * (n[4] + 6 * (n[5] + 6 * n[6]))));
  for (let size = 5; size >= 0; size--) (function make(n, k, left) { if (k === 6) { n[6] = left; const m = n.slice(); KEY.set(key(m), SETS.length); SETS.push({ n: m, size }); return; } for (let i = left; i >= 0; i--) { n[k] = i; make(n, k + 1, left - i); } })([0, 0, 0, 0, 0, 0, 0], 1, size);
  const FULL = 252, ADD = SETS.map(s => (s.size === 5 ? null : [1, 2, 3, 4, 5, 6].map(k => { const n = s.n.slice(); n[k]++; return KEY.get(key(n)); }))); // 묶음에 눈 k 하나를 더한 묶음
  const DROP = SETS.map((s, i) => [1, 2, 3, 4, 5, 6].filter(k => s.n[k]).map(k => { const n = s.n.slice(); n[k]--; return KEY.get(key(n)); })); // 하나를 뺀 묶음
  const POINT = Array.from({ length: 12 }, (_, c) => SETS.slice(0, FULL).map(s => score(s.n, c)));

  // 이번 차례에 적을 수 있는 (칸, 점수)의 모든 경우와 그 뒤의 판
  function leaves(S) {
    const p = S[TURN], states = [], of = []; for (let c = 0; c < 12; c++) { if (S[at(p, c)] >= 0) continue; const seen = new Map(), row = of[c] = new Int16Array(FULL); for (let i = 0; i < FULL; i++) { const v = POINT[c][i]; if (!seen.has(v)) { seen.set(v, states.length); const T = clone(S); mark(T, c, v); states.push(T); } row[i] = seen.get(v); } }
    return { states, of };
  }
  // 값(value: states마다 내가 이길 확률)이 주어지면, 굴릴 횟수가 0, 1, 2번 남았을 때 다섯 개 묶음마다의 최선. V[left][묶음], C[묶음] = 적을 칸, K[left][묶음] = 남길 묶음(-1이면 그만 굴리고 적기)
  function table({ of }, value) {
    const V = [new Float64Array(FULL).fill(-1)], C = new Int8Array(FULL), K = [null];
    for (let c = 0; c < 12; c++) if (of[c]) for (let i = 0; i < FULL; i++) { const v = value[of[c][i]]; if (v > V[0][i]) { V[0][i] = v; C[i] = c; } }
    for (let left = 1; left <= 3; left++) {
      const E = new Float64Array(SETS.length), B = new Float64Array(SETS.length), W = new Int16Array(SETS.length); E.set(V[left - 1]);
      for (let i = FULL; i < SETS.length; i++) { let s = 0; for (const j of ADD[i]) s += E[j]; E[i] = s / 6; }           // 이 묶음을 남기고 나머지를 굴렸을 때의 평균
      if (left === 3) { V[3] = E[SETS.length - 1]; break; }                                                                    // 차례가 막 시작됐을 때의 값
      for (let i = SETS.length - 1; i >= 0; i--) { let b = i < FULL ? V[0][i] : E[i], w = i < FULL ? -1 : i; for (const j of DROP[i]) if (B[j] > b + 1e-12) { b = B[j]; w = W[j]; } B[i] = b; W[i] = w; } // 일부만 남기는 방법까지 가운데 가장 좋은 것
      V[left] = B.slice(0, FULL); K[left] = W.slice(0, FULL);
    }
    return { V, C, K };
  }
  // 지금 주사위에서 무엇을 할지. 돌려주는 것: o = 할 일의 번호, q = 그때 이길 확률
  function decide(S, { V, C, K }) {
    const n = count(S.subarray(DIE, BOX)), i = KEY.get(key(n)), left = S[LEFT], keep = left ? K[left][i] : -1; if (keep < 0) return { o: MARK + C[i], q: V[0][i] };
    const want = SETS[keep].n.slice(); let m = 0; for (let k = 0; k < 5; k++) if (want[S[DIE + k]] > 0) { want[S[DIE + k]]--; m |= 1 << k; } return { o: m, q: V[left][i] };
  }

  // ---- 신경망 입력 ----
  // 자리마다(던질 사람부터) 채운 칸, 상단 합계가 보너스에 앞서거나 뒤진 정도, 총점. 그리고 두 사람씩 짝지어 "예상 최종 점수의 차이"
  const PAR = [1.8, 5.3, 8.8, 12.3, 15.7, 19.2, 22.6, 11.3, 18.5, 14.4, 23.7, 14.4], SEAT = 28, PAIR = 33, SIZE = 4 * SEAT + 6 * PAIR + 16; // PAR: 칸마다 얻는 평균 점수(혼자서 기대 점수를 가장 높이는 전략으로 3,000번 해 본 값. nn/yacht_solo.c)
  function features(S, put) {
    const n = S[SIDES], f = [];
    for (let r = 0; r < n; r++) {
      const p = (S[TURN] + r) % n, b = r * SEAT; let up = 0, ahead = 0, rest = 0, open = 0, sum = 0;
      for (let c = 0; c < 12; c++) { const v = S[at(p, c)]; if (v < 0) { rest += PAR[c]; open++; } else { put(b + c, 255); sum += v; if (c < 6) { up += v; ahead += v - 3 * (c + 1); } } }
      const can = up >= GOAL || up + [0, 1, 2, 3, 4, 5].reduce((s, c) => s + (S[at(p, c)] < 0 ? 5 * (c + 1) : 0), 0) >= GOAL; if (up >= GOAL) put(b + 12, 255); else if (!can) put(b + 13, 255); else put(b + 14 + Math.max(0, Math.min(11, Math.round(ahead / 2) + 7)), 255);
      put(b + 26, Math.min(255, Math.round(sum / 1.4))); put(b + 27, Math.min(255, up * 4));
      f[r] = sum + rest + (up >= GOAL ? BONUS : can ? Math.max(0, Math.min(BONUS, 20 + ahead * 2)) : 0); if (!r) { put(4 * SEAT + 6 * PAIR + open, 255); }
    }
    let k = 0; for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++, k++) if (b < n) { const x = Math.max(0, Math.min(PAIR - 1.001, (f[a] - f[b]) / 8 + 16)), i = Math.floor(x), w = Math.round((x - i) * 255), z = 4 * SEAT + k * PAIR + i; put(z, 255 - w); put(z + 1, w); }
    put(4 * SEAT + 6 * PAIR + 13 + n - 2, 255);
  }

  // 규칙만으로 하는 쉬운 상대: 가장 많은 눈을 모으고, 지금 가장 나은 칸에 적음
  function easy(S, rnd) {
    const p = S[TURN], n = count(S.subarray(DIE, BOX)); let best = -1e9, box = 0; for (let c = 0; c < 12; c++) if (S[at(p, c)] < 0) { const v = worth(S, c) - PAR[c]; if (v > best) { best = v; box = c; } }
    if (!S[LEFT] || best > 6) return MARK + box; let k = 1; for (let i = 2; i <= 6; i++) if (n[i] > n[k] || (n[i] === n[k] && (i > 6 || S[at(p, i - 1)] < 0))) k = i; let m = 0; for (let i = 0; i < 5; i++) if (S[DIE + i] === k) m |= 1 << i; return m === 31 ? MARK + box : m;
  }
  const need = S => S[LEFT] === 3 && S[WIN] < 0, node = S => S[LEFT] === 3;
  return { TURN, LEFT, WIN, SIDES, FIRST, DIE, BOX, MARK, NAME, GOAL, BONUS, at, start, clone, upper, total, score, count, worth, options, chance, choose, leaves, table, decide, features, SIZE, easy, need, node, turn: S => S[TURN], sides: S => S[SIDES], win: S => S[WIN] };
})();
if (typeof module !== 'undefined') module.exports = Yacht;
