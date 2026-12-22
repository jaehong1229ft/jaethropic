// 세계일주 규칙. 주사위로 판을 돌며 도시를 사고, 남의 도시에 서면 통행료를 내는 2~4명 게임입니다.
// 화면(trip-ui.js), 신경망(party-net.js), Node 시험과 학습이 모두 이 파일 하나를 씁니다. 돈의 단위는 모두 만 원입니다.
var Trip = (() => {
  // [이름, 언어, 인사, 읽는 법, 땅값]. 두세 개씩 한 묶음이고, 묶음을 다 가지면 통행료가 두 배입니다.
  const GROUPS = [
    ['중앙아시아', ['울란바토르', '몽골어', 'Сайн байна уу', '사인 바이노', 10], ['타슈켄트', '우즈베크어', 'Salom', '살롬', 12]],
    ['동남아시아', ['하노이', '베트남어', 'Xin chào', '씬 짜오', 14], ['방콕', '태국어', 'สวัสดี', '싸왓디', 16], ['자카르타', '인도네시아어', 'Halo', '할로', 16]],
    ['인도와 중동', ['뉴델리', '힌디어', 'नमस्ते', '나마스테', 18], ['테헤란', '페르시아어', 'سلام', '살람', 18], ['카이로', '아랍어', 'مرحبا', '마르하바', 20]],
    ['중부 유럽', ['바르샤바', '폴란드어', 'Dzień dobry', '지엔 도브리', 22], ['프라하', '체코어', 'Dobrý den', '도브리 덴', 24], ['부다페스트', '헝가리어', 'Jó napot', '요 너포트', 24]],
    ['남유럽', ['리스본', '포르투갈어', 'Olá', '올라', 26], ['로마', '이탈리아어', 'Buongiorno', '부온조르노', 28], ['마드리드', '스페인어', 'Hola', '올라', 28]],
    ['서유럽', ['베를린', '독일어', 'Guten Tag', '구텐 탁', 30], ['런던', '영어', 'Hello', '헬로', 32], ['파리', '프랑스어', 'Bonjour', '봉주르', 32]],
    ['동아시아', ['베이징', '중국어', '你好', '니하오', 34], ['도쿄', '일본어', 'こんにちは', '곤니치와', 36], ['서울', '한국어', '안녕하세요', '', 40]],
  ];
  const CITY = GROUPS.flatMap(([region, ...list], g) => list.map(([name, tongue, hello, say, price]) => ({ name, tongue, hello, say, price, g, region })));
  const MATES = GROUPS.map((_, g) => CITY.map((c, i) => (c.g === g ? i : -1)).filter(i => i >= 0));
  // 판 28칸: 모서리 네 곳, 여행 카드 네 곳, 나머지는 도시
  const START = 0, ISLAND = 7, FUND = 14, FLIGHT = 21, CARD = 28, CELLS = 28;
  let k = 0; const BOARD = Array.from({ length: CELLS }, (_, i) => (i % 7 ? ([3, 10, 17, 24].includes(i) ? { kind: 'card', name: '여행 카드' } : { kind: 'city', city: k, name: CITY[k++].name }) : { kind: ['start', 'island', 'fund', 'flight'][i / 7], name: ['출발', '무인도', '장학 기금', '세계여행'][i / 7] }));
  const CELL = CITY.map((_, c) => BOARD.findIndex(b => b.city === c));

  const CASH = 200, SALARY = 20, RESCUE = 20, STUCK = 3;
  const LEVEL = ['땅', '별장', '빌딩', '호텔'], COST = [1, 1.5, 2, 3], TOLL = [0.4, 1, 1.8, 3.2]; // 땅값의 몇 배인가 (처음부터 그 단계까지 드는 돈, 통행료)
  const cost = (c, lv) => CITY[c].price * COST[lv], sale = (c, lv) => Math.floor(cost(c, lv) / 2), fee = (c, lv) => Math.round(CITY[c].price * TOLL[lv]); // 팔면 들인 돈의 절반(만 원 아래는 버림)
  const CARDS = [
    ['통역 봉사 장학금', `20만 원을 받습니다.`, 'get', 20], ['공모전 입상', '30만 원을 받습니다.', 'get', 30],
    ['어학 시험 접수', '응시료 10만 원을 장학 기금에 냅니다.', 'pay', 10], ['노트북 고장', '수리비 20만 원을 장학 기금에 냅니다.', 'pay', 20],
    ['교환학생 합격', '출발 칸으로 가서 월급을 두 배로 받습니다.', 'go', START], ['항공권 당첨', '세계여행 칸으로 갑니다.', 'go', FLIGHT], ['서울 학회 초청', '서울로 갑니다. 출발을 지나면 월급을 받습니다.', 'go', 27],
    ['막차를 놓침', '무인도로 갑니다. 월급은 받지 않습니다.', 'island', 0], ['길을 잘못 듦', '세 칸 뒤로 갑니다.', 'back', 3],
    ['생일', '모두에게서 10만 원씩 받습니다.', 'each', 10], ['조별 과제 뒤풀이', '모두에게 5만 원씩 냅니다.', 'each', -5],
    ['통행료 면제권', '통행료 한 번을 내지 않을 수 있습니다. 한 장만 지닐 수 있습니다.', 'free', 0], ['구조 신호탄', '무인도에서 한 번 바로 나올 수 있습니다. 한 장만 지닐 수 있습니다.', 'key', 0],
    ['건물 점검', '내 건물 한 단계마다 3만 원씩 장학 기금에 냅니다.', 'fix', 3], ['태풍', '가장 비싸게 지은 내 건물이 한 단계 무너집니다.', 'storm', 0],
  ];

  // 상태는 숫자 84개가 든 배열 하나입니다. 신경망이 앞날을 수천 번 그려 볼 때 통째로 베끼기 쉬우라고 이렇게 두었습니다.
  const TURN = 0, ROUND = 1, DOUBLES = 2, POT = 3, PHASE = 4, STAY = 5, OWE = 6, TO = 7, WIN = 8, SIDES = 9, LIMIT = 10, TURNS = 11;
  const at = p => 12 + p * 8, MONEY = 0, POS = 1, JAIL = 2, FLY = 3, FREE = 4, KEY = 5, OUT = 6, own = c => 44 + c * 2;
  // 지금 할 일: 굴리기 / 살지 고르기 / 무인도에서 어떻게 할지 / 어디로 날아갈지 / 면제권을 쓸지 / 무엇을 팔지 / 끝
  const ROLL = 0, BUY = 1, JAILED = 2, FLYING = 3, TICKET = 4, SELL = 5, OVER = 9;

  function start(sides, limit = 20, turn = 0) {
    const S = new Int16Array(84); S[SIDES] = sides; S[LIMIT] = limit; S[TURN] = turn; S[ROUND] = 1; S[WIN] = -1; S[TO] = -1;
    for (let p = 0; p < 4; p++) { S[at(p)] = p < sides ? CASH : 0; S[at(p) + OUT] = p < sides ? 0 : 1; }
    for (let c = 0; c < CITY.length; c++) S[own(c)] = -1;
    S[MARK] = turn; return S;
  }
  const MARK = 43; // 한 바퀴를 셀 때 기준이 되는 첫 사람
  const clone = S => S.slice();
  const alone = (S, c) => { const p = S[own(c)]; return p >= 0 && MATES[CITY[c].g].every(x => S[own(x)] === p); };
  const toll = (S, c) => fee(c, S[own(c) + 1]) * (alone(S, c) ? 2 : 1);
  function worth(S, p) { let v = S[at(p)]; for (let c = 0; c < CITY.length; c++) if (S[own(c)] === p) v += cost(c, S[own(c) + 1]); return v; } // 순위를 매기는 재산: 현금 + 도시에 들인 돈
  function salable(S, p) { let v = 0; for (let c = 0; c < CITY.length; c++) if (S[own(c)] === p) v += sale(c, S[own(c) + 1]); return v; }

  // ---- 차례 ----
  // say(이름, 내용): 화면이 순서대로 보여 줄 일들. 신경망이 앞날을 그려 볼 때는 넘기지 않습니다.
  const quiet = () => {};
  function begin(S) { const q = at(S[TURN]); S[STAY] = 0; S[PHASE] = S[q + FLY] ? FLYING : S[q + JAIL] ? JAILED : ROLL; }
  function finish(S, say) {
    let best = -1, top = -1; for (let p = 0; p < S[SIDES]; p++) if (!S[at(p) + OUT]) { const w = worth(S, p); if (w > top) { top = w; best = p; } }
    S[WIN] = best; S[PHASE] = OVER; say('over', { win: best });
  }
  function nextTurn(S, say) {
    let left = 0; for (let p = 0; p < S[SIDES]; p++) left += !S[at(p) + OUT];
    if (left < 2) return finish(S, say);
    S[DOUBLES] = 0; S[TURNS]++;
    do { S[TURN] = (S[TURN] + 1) % S[SIDES]; if (S[TURN] === S[MARK]) { if (S[ROUND] >= S[LIMIT]) return finish(S, say); S[ROUND]++; } } while (S[at(S[TURN]) + OUT]);
    begin(S);
  }
  // 도착한 칸의 일이 다 끝난 뒤: 더블이면 한 번 더, 아니면 다음 사람
  function settle(S, say) {
    const q = at(S[TURN]);
    if (S[PHASE] === OVER) return;
    if (S[DOUBLES] && !S[q + OUT] && !S[q + JAIL] && !S[q + FLY]) { S[TURNS]++; S[PHASE] = ROLL; S[STAY] = 0; say('again', {}); } else nextTurn(S, say);
  }
  const gain = (S, p, v) => { S[at(p)] += v; };
  // 돈 내기. to: 받는 사람(-1이면 장학 기금). 모자라면 도시를 팔게 하고, 다 팔아도 모자라면 파산
  function pay(S, v, to, say) {
    const p = S[TURN], q = at(p);
    if (S[q] >= v) { S[q] -= v; to < 0 ? S[POT] += v : gain(S, to, v); return true; }
    if (S[q] + salable(S, p) >= v) { S[OWE] = v; S[TO] = to; S[PHASE] = SELL; say('short', { v, to }); return false; }
    const all = S[q] + salable(S, p); if (to < 0) S[POT] += all; else gain(S, to, all);
    S[q] = 0; S[q + OUT] = 1; S[q + FREE] = S[q + KEY] = S[q + JAIL] = S[q + FLY] = 0;
    for (let c = 0; c < CITY.length; c++) if (S[own(c)] === p) { S[own(c)] = -1; S[own(c) + 1] = 0; }
    say('broke', { p, to, v: all }); return true;
  }
  function jail(S, say) { const q = at(S[TURN]); S[q + POS] = ISLAND; S[q + JAIL] = STUCK; S[DOUBLES] = 0; say('jail', {}); }
  function walk(S, n, say) { // 앞으로 n칸. 출발을 지나면 월급
    const q = at(S[TURN]), from = S[q + POS], to = from + n; S[q + POS] = to % CELLS; say('walk', { from, n });
    if (to >= CELLS && to % CELLS) { S[q] += SALARY; say('salary', { v: SALARY }); }
  }
  // 칸에 도착. 고를 것이 있으면 PHASE를 바꾸고 멈추고, 없으면 차례를 끝냅니다.
  function land(S, rnd, say) {
    const p = S[TURN], q = at(p), b = BOARD[S[q + POS]];
    if (b.kind === 'start') { S[q] += 2 * SALARY; say('salary', { v: 2 * SALARY, exact: true }); }
    else if (b.kind === 'island') jail(S, say);
    else if (b.kind === 'fund') { const v = Math.max(10, S[POT]); S[q] += v; S[POT] = 0; say('fund', { v }); }
    else if (b.kind === 'flight') { S[q + FLY] = 1; S[DOUBLES] = 0; say('flight', {}); }
    else if (b.kind === 'card') return draw(S, rnd, say);
    else {
      const c = b.city, o = S[own(c)]; say('city', { c });
      if (o < 0 ? S[q] >= cost(c, 0) : o === p && S[own(c) + 1] < 3 && S[q] >= cost(c, S[own(c) + 1] + 1) - cost(c, S[own(c) + 1])) { S[PHASE] = BUY; return; }
      if (o >= 0 && o !== p) { if (S[q + FREE]) { S[PHASE] = TICKET; return; } return charge(S, c, say); }
    }
    settle(S, say);
  }
  function charge(S, c, say) { const v = toll(S, c); say('toll', { c, v, to: S[own(c)] }); if (pay(S, v, S[own(c)], say)) settle(S, say); }
  function draw(S, rnd, say) {
    const i = Math.floor(rnd() * CARDS.length), [, , kind, v] = CARDS[i], p = S[TURN], q = at(p); say('card', { i });
    if (kind === 'get') S[q] += v;
    else if (kind === 'pay') { if (!pay(S, v, -1, say)) return; }
    else if (kind === 'go') { walk(S, (v - S[q + POS] + CELLS) % CELLS, say); return land(S, rnd, say); }
    else if (kind === 'back') { S[q + POS] -= v; say('walk', { from: S[q + POS] + v, n: -v }); return land(S, rnd, say); }
    else if (kind === 'island') jail(S, say);
    else if (kind === 'free') S[q + FREE] = 1;
    else if (kind === 'key') S[q + KEY] = 1;
    else if (kind === 'each') {
      if (v > 0) for (let o = 0; o < S[SIDES]; o++) { if (o !== p && !S[at(o) + OUT]) { const x = Math.min(v, S[at(o)]); S[at(o)] -= x; S[q] += x; } }
      else for (let o = 0; o < S[SIDES]; o++) if (o !== p && !S[at(o) + OUT]) { const x = Math.min(-v, S[q]); S[q] -= x; S[at(o)] += x; }
    } else if (kind === 'fix') { let n = 0; for (let c = 0; c < CITY.length; c++) if (S[own(c)] === p) n += S[own(c) + 1]; if (n && !pay(S, n * v, -1, say)) return; }
    else if (kind === 'storm') { let hit = -1; for (let c = 0; c < CITY.length; c++) if (S[own(c)] === p && S[own(c) + 1] && (hit < 0 || cost(c, S[own(c) + 1]) >= cost(hit, S[own(hit) + 1]))) hit = c; if (hit >= 0) { S[own(hit) + 1]--; say('storm', { c: hit }); } }
    settle(S, say);
  }

  // 주사위 두 개를 굴린 결과를 받습니다.
  function roll(S, a, b, rnd, say = quiet) {
    const q = at(S[TURN]), two = a === b;
    if (S[q + JAIL]) { // 무인도: 더블이면 나와서 그만큼 갑니다(한 번 더 굴리지는 않음)
      if (!two) { S[q + JAIL]--; say('stuck', { left: S[q + JAIL] }); return nextTurn(S, say); }
      S[q + JAIL] = 0; S[DOUBLES] = 0; say('escape', {});
    } else if (!two) S[DOUBLES] = 0;
    else if (++S[DOUBLES] === 3) { say('triple', {}); jail(S, say); return settle(S, say); }
    walk(S, a + b, say); land(S, rnd, say);
  }
  // 고를 수 있는 것들. BUY는 0 = 안 삼, 1~4 = 땅/별장/빌딩/호텔까지. JAILED는 0 = 더블 노리기, 1 = 구조비, 2 = 신호탄. FLYING은 갈 칸. TICKET은 0 = 돈 냄, 1 = 면제권. SELL은 팔 도시
  function options(S) {
    const p = S[TURN], q = at(p), out = [];
    if (S[PHASE] === BUY) { const c = BOARD[S[q + POS]].city, now = S[own(c)] < 0 ? -1 : S[own(c) + 1], paid = now < 0 ? 0 : cost(c, now); out.push(0); for (let lv = now + 1; lv < 4; lv++) if (cost(c, lv) - paid <= S[q]) out.push(lv + 1); }
    else if (S[PHASE] === JAILED) { out.push(0); if (S[q + KEY]) out.push(2); else if (S[q] >= RESCUE) out.push(1); }
    else if (S[PHASE] === FLYING) { for (let i = 0; i < CELLS; i++) if (i !== FLIGHT) out.push(i); }
    else if (S[PHASE] === TICKET) out.push(0, 1);
    else if (S[PHASE] === SELL) { for (let c = 0; c < CITY.length; c++) if (S[own(c)] === p) out.push(c); }
    return out;
  }
  function choose(S, o, rnd, say = quiet) {
    const p = S[TURN], q = at(p), ph = S[PHASE];
    if (ph === BUY) {
      const c = BOARD[S[q + POS]].city, first = S[own(c)] < 0;
      if (o) { const v = cost(c, o - 1) - (first ? 0 : cost(c, S[own(c) + 1])); S[q] -= v; S[own(c)] = p; S[own(c) + 1] = o - 1; say('buy', { c, lv: o - 1, v, first, alone: alone(S, c) }); } else say('skip', { c });
      settle(S, say);
    } else if (ph === JAILED) {
      if (o === 1) { S[q] -= RESCUE; S[POT] += RESCUE; } if (o === 2) S[q + KEY] = 0;
      if (o) { S[q + JAIL] = 0; say('rescue', { key: o === 2 }); } S[STAY] = o ? 0 : 1; S[PHASE] = ROLL;
    } else if (ph === FLYING) { S[q + FLY] = 0; say('fly', { to: o }); S[PHASE] = ROLL; walk(S, (o - S[q + POS] + CELLS) % CELLS, say); land(S, rnd, say); }
    else if (ph === TICKET) { const c = BOARD[S[q + POS]].city; if (!o) return charge(S, c, say); S[q + FREE] = 0; say('free', { c }); settle(S, say); }
    else if (ph === SELL) {
      const v = sale(o, S[own(o) + 1]); S[q] += v; S[own(o)] = -1; S[own(o) + 1] = 0; say('sell', { c: o, v });
      if (S[q] >= S[OWE]) { const d = S[OWE], to = S[TO]; S[OWE] = 0; S[TO] = -1; pay(S, d, to, say); settle(S, say); }
    }
  }
  // 돈이 모자랄 때 저절로 팔 도시: 통행료에 비해 값이 많이 나오는 것부터
  function toSell(S) {
    const need = S[OWE] - S[at(S[TURN])]; let best = -1, low = Infinity;
    for (const c of options(S)) { const v = sale(c, S[own(c) + 1]), k = toll(S, c) / v + (v >= need ? 0 : 0.6) + v * 1e-4; if (k < low) { low = k; best = c; } }
    return best;
  }

  // ---- 신경망과 학습이 쓰는 부분 ----
  const die = rnd => 1 + Math.floor(rnd() * 6), never = () => 0;
  function chance(S, rnd) { roll(S, die(rnd), die(rnd), rnd); while (S[PHASE] === SELL) choose(S, toSell(S), rnd); }
  // 지금 고를 수 있는 모든 방법과 그 끝의 상태(다음에 누군가 주사위를 굴릴 때). 세계여행으로 카드 칸에 가면 뽑을 카드를 알 수 없으므로 그 칸은 카드 없이 끝난 것으로 봅니다.
  function plans(S) {
    const out = [];
    (function go(T, head) {
      if (T[PHASE] === SELL) { const c = toSell(T), U = clone(T); choose(U, c, never); return stop(U, T) ? out.push({ first: head ?? c, S: U }) : go(U, head ?? c); }
      for (const o of options(T)) {
        const U = clone(T);
        if (T[PHASE] === FLYING && BOARD[o].kind === 'card') { const q = at(U[TURN]); U[q + FLY] = 0; walk(U, (o - U[q + POS] + CELLS) % CELLS, quiet); settle(U, quiet); } else choose(U, o, never);
        stop(U, T) ? out.push({ first: head ?? o, S: U }) : go(U, head ?? o);
      }
    })(S, null);
    return out;
  }
  const stop = (U, T) => U[PHASE] === ROLL || U[PHASE] === OVER || U[TURNS] !== T[TURNS];

  // 신경망 입력. 굴릴 사람부터 순서대로 적습니다. put(번호, 0~255)
  const SEAT = 49, SIZE = 320 + 4 * SEAT + 9, cap = (v, m) => Math.min(255, Math.max(0, Math.round(v / m * 255)));
  function features(S, put) {
    const n = S[SIDES], me = S[TURN], rent = [0, 0, 0, 0], asset = [0, 0, 0, 0];
    for (let c = 0; c < CITY.length; c++) { const o = S[own(c)]; if (o >= 0) { const r = (o - me + n) % n, lv = S[own(c) + 1]; put(c * 16 + r * 4 + lv, 255); rent[r] += toll(S, c); asset[r] += cost(c, lv); } }
    for (let i = 0; i < n; i++) {
      const p = (me + i) % n, q = at(p), b = 320 + i * SEAT; if (S[q + OUT]) continue;
      const v = S[q]; put(b + S[q + POS], 255); if (v) { put(b + 28, cap(v, 40)); put(b + 29, cap(v, 100)); put(b + 30, cap(v, 250)); put(b + 31, cap(v, 700)); }
      put(b + 32, cap(v + asset[i], 900)); if (S[q + JAIL]) put(b + 32 + S[q + JAIL], 255); if (!i && S[STAY]) put(b + 36, 255);
      if (S[q + FLY]) put(b + 37, 255); if (S[q + FREE]) put(b + 38, 255); if (S[q + KEY]) put(b + 39, 255); put(b + 40, 255);
      for (let g = 0; g < 7; g++) if (S[own(MATES[g][0])] === p && alone(S, MATES[g][0])) put(b + 41 + g, 255);
      if (rent[i]) put(b + 48, cap(rent[i], 600));
    }
    const g = 320 + 4 * SEAT, left = S[LIMIT] - S[ROUND]; put(g, cap(left, 30)); if (left < 5) put(g + 1 + left, 255); if (S[POT]) put(g + 6, cap(S[POT], 150)); if (S[DOUBLES]) put(g + 6 + S[DOUBLES], 255);
  }
  // 규칙만으로 두는 쉬운 상대: 돈이 넉넉하면 짓고, 모자라면 땅만 삼
  function easy(S, rnd) {
    const q = at(S[TURN]), o = options(S), ph = S[PHASE];
    if (ph === BUY) { const c = BOARD[S[q + POS]].city, paid = S[own(c)] < 0 ? 0 : cost(c, S[own(c) + 1]), ok = o.filter(k => !k || S[q] - (cost(c, k - 1) - paid) >= 30 + rnd() * 40); return ok.at(-1); }
    if (ph === JAILED) return o.at(-1) && (o.at(-1) === 2 || S[ROUND] < S[LIMIT] / 2) ? o.at(-1) : 0;
    if (ph === FLYING) { const free = CITY.map((_, c) => c).filter(c => S[own(c)] < 0 && S[q] >= cost(c, 0) + 30), mine = CITY.map((_, c) => c).filter(c => S[own(c)] === S[TURN] && S[own(c) + 1] < 3), l = free.length ? free : mine; return l.length ? CELL[l[Math.floor(rnd() * l.length)]] : START; }
    if (ph === TICKET) return toll(S, BOARD[S[q + POS]].city) >= 20 ? 1 : 0;
    return toSell(S);
  }
  const need = S => S[PHASE] === ROLL, node = S => [ROLL, JAILED, FLYING].includes(S[PHASE]); // 굴릴 차례인가 / 한 차례가 막 시작된 판인가(신경망은 이런 판만 봅니다)
  const P = { TURN, ROUND, DOUBLES, POT, PHASE, STAY, OWE, TO, WIN, SIDES, LIMIT, TURNS, MONEY, POS, JAIL, FLY, FREE, KEY, OUT, ROLL, BUY, JAILED, FLYING, TICKET, SELL, OVER };
  return { ...P, at, own, CITY, GROUPS, MATES, BOARD, CELL, CARDS, LEVEL, CELLS, SALARY, RESCUE, cost, sale, fee, toll, alone, worth, start, clone, roll, options, choose, toSell, chance, plans, features, SIZE, easy, need, node, turn: S => S[TURN], sides: S => S[SIDES], win: S => S[WIN] };
})();
if (typeof module !== 'undefined') module.exports = Trip;
