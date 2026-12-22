/*
 * 쇼기(일본 장기) 규칙 + 탐색 엔진. 따로 만든 "Clawd와 쇼기" 페이지의 엔진을 가져와, 신경망용 함수(code, planes, key, mate, back)를 더했다.
 *
 * 전체가 함수 하나(ShogiCore)인 이유: 페이지는 이 함수를 그대로 호출해 규칙 판정에 쓰고,
 * 같은 소스를 문자열로 바꿔 Web Worker에도 넣어 탐색을 돌린다. 규칙 코드가 한 벌만 존재한다.
 *
 * 판 표현: 11열 x 13행 "울타리 판"(mailbox). 바깥 칸은 WALL이라 범위 검사가 필요 없다.
 * 기물 번호: 보1 향2 계3 은4 금5 각6 비7 왕8, 승격 +8, 후수 +16.
 * 수(move) 정수: 도착칸 | 출발칸<<8 | 승격<<16. 손기물 놓기는 출발칸 = 200 + 기물 번호.
 */
function ShogiCore() {
  'use strict';
  const WALL = 99, MATE = 30000, INF = 32000;
  const P = 1, L = 2, N = 3, S = 4, G = 5, B = 6, R = 7, K = 8;
  const START = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1';
  const LETTER = ' PLNSGBRK';

  // ---------- 좌표표 ----------
  const SQ = new Uint8Array(81), ROW = new Int8Array(143), COL = new Int8Array(143);
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const s = (r + 2) * 11 + c + 1;
    SQ[r * 9 + c] = s; ROW[s] = r; COL[s] = c;
  }

  // ---------- 기물 움직임 (선수 기준, 위쪽 = -11) ----------
  const DIRS = [-12, -11, -10, -1, 1, 10, 11, 12];       // i의 반대 방향은 7-i
  const DIAG = [-12, -10, 10, 12], ORTH = [-11, -1, 1, 11];
  const GOLD = [-12, -11, -10, -1, 1, 11];
  const STEP = Array.from({ length: 32 }, () => []), SLIDE = Array.from({ length: 32 }, () => []);
  STEP[P] = [-11]; STEP[N] = [-23, -21]; STEP[S] = [-12, -11, -10, 10, 12]; STEP[G] = GOLD; STEP[K] = DIRS;
  SLIDE[L] = [-11]; SLIDE[B] = DIAG; SLIDE[R] = ORTH;
  for (const t of [P, L, N, S]) STEP[t + 8] = GOLD;
  SLIDE[B + 8] = DIAG; STEP[B + 8] = ORTH; SLIDE[R + 8] = ORTH; STEP[R + 8] = DIAG;
  for (let p = 1; p < 16; p++) { STEP[p + 16] = STEP[p].map(d => -d); SLIDE[p + 16] = SLIDE[p].map(d => -d); }
  const STEPBIT = new Uint8Array(32), SLIDEBIT = new Uint8Array(32);
  for (let p = 1; p < 32; p++) DIRS.forEach((d, i) => {
    if (STEP[p].includes(d) || SLIDE[p].includes(d)) STEPBIT[p] |= 1 << i;
    if (SLIDE[p].includes(d)) SLIDEBIT[p] |= 1 << i;
  });

  // ---------- 국면 해시(Zobrist) ----------
  let seed = 20261222;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return (t ^ t >>> 14) | 0; };
  const table = n => Int32Array.from({ length: n }, rnd);
  const ZA = table(32 * 143), ZB = table(32 * 143), HA = table(2 * 9 * 20), HB = table(2 * 9 * 20), TA = rnd(), TB = rnd();

  // ---------- 국면 상태 ----------
  const bd = new Uint8Array(143), hand = [new Int8Array(9), new Int8Array(9)], king = [0, 0];
  let turn = 0, ka = 0, kb = 0, mat = 0, sp = 0;
  const MAXPLY = 1200;
  const stM = new Int32Array(MAXPLY), stC = new Uint8Array(MAXPLY), stA = new Int32Array(MAXPLY), stB = new Int32Array(MAXPLY), stV = new Int32Array(MAXPLY), stChk = new Uint8Array(MAXPLY);

  // 판 위 가치 / 손에 든 가치 (손기물은 어디든 놓을 수 있어 조금 비싸다)
  const VAL = [0, 100, 300, 340, 500, 560, 800, 960, 0, 520, 480, 500, 540, 0, 1120, 1320];
  const HVAL = [0, 112, 320, 370, 540, 610, 890, 1060, 0];
  const base = p => { const t = p & 15; return t > 8 ? t - 8 : t; };

  function setHand(side, t, n) {
    const o = (side * 9 + t) * 20, was = hand[side][t];
    ka ^= HA[o + was] ^ HA[o + n]; kb ^= HB[o + was] ^ HB[o + n];
    mat += (side ? -1 : 1) * (n - was) * HVAL[t];
    hand[side][t] = n;
  }
  function put(s, p) { bd[s] = p; ka ^= ZA[p * 143 + s]; kb ^= ZB[p * 143 + s]; mat += p > 16 ? -VAL[p & 15] : VAL[p]; if ((p & 15) === K) king[p >> 4] = s; }
  function lift(s) { const p = bd[s]; bd[s] = 0; ka ^= ZA[p * 143 + s]; kb ^= ZB[p * 143 + s]; mat -= p > 16 ? -VAL[p & 15] : VAL[p]; return p; }

  function make(m) {
    const to = m & 255, fr = m >> 8 & 255, us = turn;
    stM[sp] = m; stA[sp] = ka; stB[sp] = kb; stV[sp] = mat;
    let cap = 0;
    if (fr >= 200) { const t = fr - 200; setHand(us, t, hand[us][t] - 1); put(to, t + us * 16); }
    else {
      if (bd[to]) { cap = lift(to); const t = base(cap); if (t !== K) setHand(us, t, hand[us][t] + 1); }
      const p = lift(fr); put(to, m >> 16 ? p + 8 : p);
    }
    stC[sp++] = cap; turn = us ^ 1; ka ^= TA; kb ^= TB;
  }
  function unmake() {
    const m = stM[--sp], cap = stC[sp], to = m & 255, fr = m >> 8 & 255, us = turn ^= 1;
    if (fr >= 200) { bd[to] = 0; hand[us][fr - 200]++; }
    else {
      const p = m >> 16 ? bd[to] - 8 : bd[to];
      bd[fr] = p; bd[to] = cap;
      if ((p & 15) === K) king[us] = fr;
      if (cap) { const t = base(cap); if (t !== K) hand[us][t]--; else king[us ^ 1] = to; }
    }
    ka = stA[sp]; kb = stB[sp]; mat = stV[sp];
  }

  // side가 s칸을 공격하는가: s에서 거꾸로 광선을 쏴 본다
  function attacked(s, side) {
    for (let i = 0; i < 8; i++) {
      const d = DIRS[i], bit = 1 << (7 - i);
      let q = s + d, p = bd[q];
      if (p && p !== WALL) { if (p >> 4 === side && STEPBIT[p] & bit) return true; continue; }
      while (!p) { q += d; p = bd[q]; }
      if (p !== WALL && p >> 4 === side && SLIDEBIT[p] & bit) return true;
    }
    const k = N + side * 16, f = side ? -1 : 1;
    return bd[s + 23 * f] === k || bd[s + 21 * f] === k;
  }
  const checked = side => attacked(king[side], side ^ 1);

  // 의사 합법수 생성. all=false면 탐색용으로 의미 없는 "승격 안 함"을 뺀다.
  function gen(all, capsOnly) {
    const out = [], us = turn, off = us * 16;
    for (let i = 0; i < 81; i++) {
      const fr = SQ[i], p = bd[fr];
      if (!p || p >> 4 !== us) continue;
      const t = p & 15, rf = us ? 8 - ROW[fr] : ROW[fr];
      const add = to => {
        const q = bd[to], rt = us ? 8 - ROW[to] : ROW[to];
        const canPro = t < 8 && t !== G && (rf < 3 || rt < 3);
        if (capsOnly && !q && !(canPro && (t === P || t >= B))) return;
        const m = to | fr << 8;
        if (canPro) out.push(m | 1 << 16);
        const dead = (t === P || t === L) && rt === 0 || t === N && rt < 2;
        if (dead) return;
        if (canPro && !all && (t === P || t === B || t === R || t === L && rt === 1)) return;
        out.push(m);
      };
      for (const d of STEP[p]) { const q = bd[fr + d]; if (q !== WALL && (!q || q >> 4 !== us)) add(fr + d); }
      for (const d of SLIDE[p]) for (let s = fr + d; ; s += d) {
        const q = bd[s];
        if (q === WALL || q && q >> 4 === us) break;
        add(s); if (q) break;
      }
    }
    if (capsOnly) return out;
    const h = hand[us];
    for (let t = P; t <= R; t++) if (h[t]) for (let c = 0; c < 9; c++) {
      if (t === P) { let two = false; for (let r = 0; r < 9; r++) if (bd[SQ[r * 9 + c]] === P + off) two = true; if (two) continue; } // 이보(二歩)
      for (let r = 0; r < 9; r++) {
        const s = SQ[r * 9 + c], rr = us ? 8 - r : r;
        if (bd[s] || rr === 0 && t <= N || rr === 1 && t === N) continue; // 갈 곳 없는 기물
        out.push(s | 200 + t << 8);
      }
    }
    return out;
  }
  function hasReply() {
    const us = turn;
    for (const m of gen(true)) { make(m); const ok = !checked(us); unmake(); if (ok) return true; }
    return false;
  }
  // 방금 둔 수(make 이후)가 타보외통(打ち歩詰め)인가
  function pawnDropMate(m) {
    if ((m >> 8 & 255) !== 200 + P) return false;
    const mover = turn ^ 1;
    return (m & 255) + (mover ? 11 : -11) === king[turn] && !hasReply();
  }
  function legal() {
    const us = turn;
    return gen(true).filter(m => { make(m); const ok = !checked(us) && !pawnDropMate(m); unmake(); return ok; });
  }
  function perft(d) { const ms = legal(); if (d === 1) return ms.length; let n = 0; for (const m of ms) { make(m); n += perft(d - 1); unmake(); } return n; }

  // ---------- 표기 ----------
  const sqName = s => (9 - COL[s]) + 'abcdefghi'[ROW[s]];
  const usi = m => (m >> 8 & 255) >= 200 ? LETTER[(m >> 8 & 255) - 200] + '*' + sqName(m & 255) : sqName(m >> 8 & 255) + sqName(m & 255) + (m >> 16 ? '+' : '');
  const parse = u => { u = String(u).trim(); return legal().find(m => usi(m) === u) || 0; };
  function load(sfen, moves) {
    const [b, t, h] = (sfen || START).split(' ');
    bd.fill(WALL); for (const s of SQ) bd[s] = 0;
    hand[0].fill(0); hand[1].fill(0); ka = kb = mat = sp = turn = 0;
    let r = 0, c = 0, pro = 0;
    for (const ch of b) {
      if (ch === '/') { r++; c = 0; } else if (ch === '+') pro = 8;
      else if (ch >= '1' && ch <= '9') c += +ch;
      else { put(SQ[r * 9 + c++], LETTER.indexOf(ch.toUpperCase()) + pro + (ch > 'Z' ? 16 : 0)); pro = 0; }
    }
    let n = '';
    if (h !== '-') for (const ch of h) if (ch <= '9') n += ch; else { setHand(ch > 'Z' ? 1 : 0, LETTER.indexOf(ch.toUpperCase()), +n || 1); n = ''; }
    if (t === 'w') { turn = 1; ka ^= TA; kb ^= TB; }
    stChk[0] = checked(turn) ? 1 : 0;
    for (const u of moves || []) if (!play(parse(u))) throw new Error('illegal ' + u);
  }
  function play(m) { if (!m) return false; make(m); stChk[sp] = checked(turn) ? 1 : 0; return true; }
  function sfen() {
    const rows = [];
    for (let r = 0; r < 9; r++) {
      let s = '', e = 0;
      for (let c = 0; c < 9; c++) {
        const p = bd[SQ[r * 9 + c]];
        if (!p) { e++; continue; }
        if (e) { s += e; e = 0; }
        const ch = LETTER[base(p)];
        s += ((p & 15) > 8 ? '+' : '') + (p > 16 ? ch.toLowerCase() : ch);
      }
      rows.push(s + (e || ''));
    }
    let h = '';
    for (const side of [0, 1]) for (const t of [R, B, G, S, N, L, P]) { const n = hand[side][t]; if (n) h += (n > 1 ? n : '') + (side ? LETTER[t].toLowerCase() : LETTER[t]); }
    return rows.join('/') + (turn ? ' w ' : ' b ') + (h || '-') + ' ' + (sp + 1);
  }

  // ---------- 천일수(같은 국면 4회) ----------
  // null: 아님 / 'draw': 무승부 / 0·1: 연속 장군을 부른 쪽(그 쪽의 반칙패)
  function repetition() {
    let first = -1, n = 1;
    for (let i = sp - 2; i >= 0; i -= 2) if (stA[i] === ka && stB[i] === kb) { n++; first = i; }
    if (n < 4) return null;
    let mine = true, theirs = true;                // theirs: 상대가 둔 뒤 내가 늘 장군 상태였는가
    for (let i = first + 1; i <= sp; i++) if (!stChk[i]) { if ((sp - i) % 2) mine = false; else theirs = false; }
    return theirs ? turn ^ 1 : mine ? turn : 'draw';
  }
  // ---------- 입옥 선언(27점법): 둘 차례에만 선언 가능 ----------
  function declaration() {
    const us = turn, inZone = s => (us ? 8 - ROW[s] : ROW[s]) < 3;
    let n = 0, pts = 0;
    for (const s of SQ) { const p = bd[s]; if (p && p >> 4 === us && (p & 15) !== K && inZone(s)) { n++; pts += base(p) >= B ? 5 : 1; } }
    for (let t = P; t <= R; t++) pts += hand[us][t] * (t >= B ? 5 : 1);
    return { ok: inZone(king[us]) && n >= 10 && pts >= (us ? 27 : 28) && !checked(us), n, pts };
  }

  // ---------- 평가 ----------
  const PST = Array.from({ length: 16 }, () => new Int16Array(81));
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const i = r * 9 + c, mid = 4 - Math.abs(4 - c);
    PST[P][i] = (6 - r) * 4 + (c === 7 ? (6 - r) * 8 : 0) + (c === 2 && r < 6 ? 16 : 0) - (r < 6 && (c === 0 || c === 8) ? 2 : 0);
    PST[S][i] = (r >= 4 && r <= 6 ? 10 : 0) + mid * 3 - (r === 8 ? 14 : 0);
    PST[G][i] = (r === 7 ? 12 : r === 8 ? 2 : -10) + mid * 2;
    PST[N][i] = r === 8 ? 0 : r === 6 ? 8 : -4;
    PST[B][i] = mid * 2; PST[R][i] = r < 3 ? 25 : 0;
    PST[K][i] = r === 8 ? 10 : r === 7 ? (c > 2 && c < 6 ? -34 : 22) : -40 * (7 - r);
  }
  const NEAR = [0, 34, 22, 12, 5, 0, 0, 0, 0];
  const dist = (a, b) => Math.max(Math.abs(ROW[a] - ROW[b]), Math.abs(COL[a] - COL[b]));
  function evaluate() {
    let v = mat;
    const rook = [-1, -1];
    for (let i = 0; i < 81; i++) {
      const s = SQ[i], p = bd[s];
      if (!p) continue;
      const side = p >> 4, t = p & 15, sg = side ? -1 : 1;
      let x = PST[t][side ? 80 - i : i];
      if (t === R) rook[side] = COL[s];
      if (t !== K && t !== P) {
        x += NEAR[dist(s, king[side ^ 1])];
        if (t === G || t === S || t > 8 && t < 13) x += NEAR[dist(s, king[side])];
        for (const d of SLIDE[p]) for (let q = s + d; !bd[q]; q += d) x += 3;
      }
      v += sg * x;
    }
    for (const side of [0, 1]) {
      const k = king[side], foe = side ^ 1, h = hand[foe], f = side ? 11 : -11;
      const ammo = h[S] + h[G] + h[B] + h[R] + (h[N] + h[L]) / 2;
      let x = 0, open = 0;
      for (let i = 0; i < 8; i++) {
        const s = k + DIRS[i];
        if (bd[s] === WALL) continue;
        if (attacked(s, foe)) open++;
      }
      x -= open * open * (3 + 2 * ammo);
      for (const d of [f - 1, f, f + 1]) if (bd[k + d] === P + side * 16) x += 14;
      if (rook[side] >= 0) x += Math.min(5, Math.abs(COL[k] - rook[side])) * 11; // 왕은 비차에서 멀리
      v += side ? -x : x;
    }
    return Math.round(turn ? -v : v);
  }

  // ---------- 탐색: 반복 심화 알파-베타 ----------
  const TS = 1 << 18, ttK = new Int32Array(TS), ttM = new Int32Array(TS), ttS = new Int16Array(TS), ttD = new Int8Array(TS), ttF = new Uint8Array(TS);
  const hist = new Int32Array(32 * 143), killer = new Int32Array(256);
  let nodes = 0, stop = false, deadline = 0;
  const clock = () => performance.now();
  const tick = () => { if ((++nodes & 511) === 0 && clock() > deadline) stop = true; return stop; };

  function order(ms, tt, ply) {
    const sc = ms.map(m => {
      if (m === tt) return 1e9;
      const to = m & 255, fr = m >> 8 & 255, cap = bd[to];
      if (cap) return 1e7 + VAL[cap & 15] * 16 - VAL[bd[fr] & 15];
      if (m >> 16) return 5e6 + VAL[bd[fr] & 15];
      if (m === killer[ply]) return 4e6;
      return hist[(fr >= 200 ? fr - 200 + turn * 16 : bd[fr]) * 143 + to];
    });
    return ms.map((_, i) => i).sort((a, b) => sc[b] - sc[a]).map(i => ms[i]);
  }
  function quiet(alpha, beta, ply, q) {
    if (tick()) return 0;
    const us = turn, inChk = q < 2 && checked(us);
    let best = -INF;
    if (!inChk) { best = evaluate(); if (best >= beta || q > 7) return best; if (best > alpha) alpha = best; }
    let any = false;
    for (const m of order(gen(false, !inChk), 0, 255)) {
      const to = m & 255, cap = bd[to], pv = m >> 8 & 255;
      if (!inChk) {
        const gain = (cap ? VAL[cap & 15] + HVAL[base(cap)] : 0) + (m >> 16 ? 400 : 0);
        if (best + gain + 150 < alpha) continue;
        if (cap && !(m >> 16) && VAL[bd[pv] & 15] > VAL[cap & 15] + 150 && attacked(to, us ^ 1)) continue;
      }
      make(m);
      if (checked(us)) { unmake(); continue; }
      any = true;
      const v = -quiet(-beta, -alpha, ply + 1, q + 1);
      unmake();
      if (stop) return 0;
      if (v > best) { best = v; if (v > alpha) { alpha = v; if (v >= beta) break; } }
    }
    return inChk && !any ? ply - MATE : best;
  }
  function search(depth, alpha, beta, ply, nullOk) {
    if (tick()) return 0;
    for (let i = sp - 4; i >= 0 && i >= sp - 24; i -= 2) if (stA[i] === ka && stB[i] === kb) return 0;
    const us = turn, inChk = checked(us);
    if (inChk && ply < 24) depth++;
    if (depth <= 0) return quiet(alpha, beta, ply, 0);
    const ti = ka & TS - 1; let tt = 0;
    if (ttK[ti] === kb) {
      tt = ttM[ti];
      if (ttD[ti] >= depth) {
        let v = ttS[ti]; if (v > MATE - 500) v -= ply; else if (v < 500 - MATE) v += ply;
        const f = ttF[ti];
        if (f === 0 || f === 1 && v >= beta || f === 2 && v <= alpha) return v;
      }
    }
    if (nullOk && !inChk && depth >= 3 && beta < MATE - 500 && evaluate() >= beta) {
      stM[sp] = 0; stA[sp] = ka; stB[sp] = kb; stV[sp] = mat; sp++; turn ^= 1; ka ^= TA; kb ^= TB;
      const v = -search(depth - 3, -beta, 1 - beta, ply + 1, false);
      sp--; turn ^= 1; ka = stA[sp]; kb = stB[sp];
      if (stop) return 0;
      if (v >= beta) return v > MATE - 500 ? beta : v;
    }
    let best = -INF, bm = 0, n = 0; const a0 = alpha;
    for (const m of order(gen(false), tt, ply)) {
      const quietMove = !bd[m & 255] && !(m >> 16);
      if (quietMove && n > 6 + depth * depth * 5 && !inChk && best > 500 - MATE) continue; // 얕은 깊이의 늦은 수 생략
      make(m);
      if (checked(us) || pawnDropMate(m)) { unmake(); continue; }
      n++;
      let v;
      if (n === 1) v = -search(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        const red = quietMove && !inChk && depth >= 3 && n > 4 ? (n > 14 ? 2 : 1) : 0;
        v = -search(depth - 1 - red, -alpha - 1, -alpha, ply + 1, true);
        if (v > alpha && (red || v < beta) && !stop) v = -search(depth - 1, -beta, -alpha, ply + 1, true);
      }
      unmake();
      if (stop) return 0;
      if (v > best) {
        best = v; bm = m;
        if (v > alpha) {
          alpha = v;
          if (v >= beta) {
            if (quietMove) { killer[ply] = m; const fr = m >> 8 & 255; hist[(fr >= 200 ? fr - 200 + us * 16 : bd[fr]) * 143 + (m & 255)] += depth * depth; }
            break;
          }
        }
      }
    }
    if (!n) return ply - MATE;
    ttK[ti] = kb; ttM[ti] = bm; ttD[ti] = depth; ttF[ti] = best >= beta ? 1 : best > a0 ? 0 : 2;
    ttS[ti] = best > MATE - 500 ? best + ply : best < 500 - MATE ? best - ply : best;
    return best;
  }
  // 장군만 연속으로 부르는 외통(詰み) 탐색. 찾으면 첫 수를 돌려준다.
  let mateNodes = 0;
  function mateIn(n) {
    const us = turn;
    for (const m of gen(false)) {
      if (--mateNodes < 0) return 0;
      make(m);
      let win = !checked(us) && checked(turn) && !pawnDropMate(m);
      if (win) {
        const them = turn;
        for (const r of gen(true)) {
          make(r);
          const ok = !checked(them), lost = ok && (n <= 1 || !mateIn(n - 2));
          unmake();
          if (lost) { win = false; break; }
        }
      }
      unmake();
      if (win) return m;
    }
    return 0;
  }
  function line(m, len) {
    const out = [m]; make(m);
    while (out.length < len) {
      const i = ka & TS - 1, t = ttK[i] === kb ? ttM[i] : 0;
      if (!t || !legal().includes(t)) break;
      make(t); out.push(t);
    }
    for (let i = out.length; i--;) unmake();
    return out.map(usi);
  }
  /*
   * 현재 국면의 후보수. opts: {time(ms), depth, margin(최선수와의 허용 점수차), max(후보 개수)}
   * 점수는 둘 차례인 쪽 기준이며 보(歩) 1개가 약 100점.
   */
  function think(opts) {
    const o = Object.assign({ time: 1000, depth: 20, margin: 0, max: 1 }, opts);
    const t0 = clock(); deadline = t0 + o.time; nodes = 0; stop = false; killer.fill(0); hist.fill(0); ttK.fill(0); ttM.fill(0);
    let root = legal().map(m => {
      make(m); stChk[sp] = checked(turn) ? 1 : 0;
      const rep = repetition(), fixed = rep === null ? null : rep === 'draw' ? 0 : rep === (turn ^ 1) ? -MATE + 1 : MATE - 1;
      unmake();
      return { m, fixed, v: 0 };
    });
    if (!root.length) return { cands: [], depth: 0, nodes };
    let done = 0;
    if (o.depth >= 3) for (const n of [1, 3, 5, 7]) {
      mateNodes = 12000; const m = mateIn(n);
      if (m) return { cands: [{ usi: usi(m), score: MATE - n, pv: [usi(m)] }], depth: n, nodes };
      if (mateNodes < 0) break;
    }
    root = order(root.map(x => x.m), 0, 0).map(m => root.find(x => x.m === m));
    for (let d = 1; d <= o.depth; d++) {
      let best = -INF; const got = [];
      for (const x of root) {
        const alpha = Math.max(-INF, best - o.margin - 1);
        let v = x.fixed;
        if (v === null) { make(x.m); v = -search(d - 1, -INF, -alpha, 1, true); unmake(); }
        if (stop) break;
        got.push({ m: x.m, fixed: x.fixed, v, inexact: v <= alpha, pv: v > alpha ? line(x.m, 5) : [usi(x.m)] });
        if (v > best) best = v;
      }
      if (stop && done) break;
      if (stop) for (const x of root) if (!got.some(g => g.m === x.m)) got.push({ m: x.m, fixed: x.fixed, v: -INF, inexact: true, pv: [usi(x.m)] });
      root = got.map((x, i) => [x, i]).sort((a, b) => b[0].v - a[0].v || a[1] - b[1]).map(x => x[0]);
      done = d;
      if (best > MATE - 500 || best < 500 - MATE || root.length === 1) break;
    }
    const top = root[0].v;
    const cands = root.filter((x, i) => !i || !x.inexact && x.v >= top - o.margin).slice(0, o.max).map(x => ({ usi: usi(x.m), score: x.v, pv: x.pv }));
    return { cands, depth: done, nodes, ms: Math.round(clock() - t0) };
  }

  // ---------- 신경망(net.js)용 ----------
  // 수 번호: 둘 차례인 쪽이 아래에 오도록 돌린 판에서 (움직인 방향 10가지 x 승격 여부, 또는 놓은 기물 7가지) x 도착칸 81. nn/shogi_gen.cpp와 같아야 한다.
  function code(m) {
    const to = m & 255, fr = m >> 8 & 255, us = turn, i = ROW[to] * 9 + COL[to], t = us ? 80 - i : i;
    if (fr >= 200) return (fr - 181) * 81 + t;
    const f = us ? -1 : 1, dr = (ROW[to] - ROW[fr]) * f, dc = (COL[to] - COL[fr]) * f, k = (Math.sign(dr) + 1) * 3 + Math.sign(dc) + 1;
    return ((dr === -2 && Math.abs(dc) === 1 ? (dc < 0 ? 8 : 9) : k > 4 ? k - 1 : k) + (m >> 16 ? 10 : 0)) * 81 + t;
  }
  // 둘 차례인 쪽에서 본 판: 81칸 + 내 손기물 7종 + 상대 손기물 7종. 내 기물 1~15, 상대 기물 17~31
  function view() {
    const v = new Uint8Array(95), us = turn;
    for (let i = 0; i < 81; i++) { const p = bd[SQ[us ? 80 - i : i]]; v[i] = p && us ? p ^ 16 : p; }
    for (let t = 0; t < 7; t++) { v[81 + t] = hand[us][t + 1]; v[88 + t] = hand[us ^ 1][t + 1]; }
    return v;
  }
  const KIND = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15], CAP = [18, 4, 4, 4, 4, 2, 2];
  function planes() {
    const v = view(), x = new Float32Array(43 * 81);
    for (let i = 0; i < 81; i++) if (v[i]) x[(KIND.indexOf(v[i] & 15) + (v[i] > 16 ? 14 : 0)) * 81 + i] = 1;
    for (let h = 0; h < 14; h++) if (v[81 + h]) x.fill(v[81 + h] / CAP[h % 7], (28 + h) * 81, (29 + h) * 81);
    return x.fill(1, 42 * 81);
  }

  // 난이도. margin은 "최선수보다 이만큼까지 나쁜 수도 후보로 인정"하는 폭(보 1개 = 100)
  const LEVELS = [
    { name: '입문', depth: 1, time: 300, margin: 260, max: 8 },
    { name: '초급', depth: 2, time: 500, margin: 160, max: 6 },
    { name: '중급', depth: 4, time: 1200, margin: 80, max: 5 },
    { name: '상급', depth: 30, time: 3000, margin: 30, max: 4 }
  ];
  // 후보 안에서 무작위 흔들림을 더해 하나를 고른다(난이도가 낮을수록 크게 흔들린다)
  const pick = (cands, margin, rand) => cands.map(c => [c, c.score + rand() * margin]).sort((x, y) => y[1] - x[1])[0][0];

  load(START);
  return {
    LEVELS, pick, START, MATE, load, legal, play, back: () => unmake(), code, planes, key: () => String.fromCharCode(...view().map(n => n + 48)), mate: (n, limit) => { mateNodes = limit; return mateIn(n); }, parse, usi, sfen, perft, think, repetition, declaration, evaluate,
    turn: () => turn, ply: () => sp, inCheck: () => checked(turn), kingAt: side => ({ r: ROW[king[side]], c: COL[king[side]] }),
    at: (r, c) => bd[SQ[r * 9 + c]], hand: side => Array.from(hand[side]),
    info: m => { const f = m >> 8 & 255, t = m & 255; return { drop: f >= 200 ? f - 200 : 0, from: f >= 200 ? null : [ROW[f], COL[f]], to: [ROW[t], COL[t]], pro: m >> 16 === 1, piece: f >= 200 ? f - 200 + turn * 16 : bd[f], cap: bd[t] }; },
    moves: p => ({ step: STEP[p], slide: SLIDE[p] })
  };
}
if (typeof module !== 'undefined') module.exports = ShogiCore;

// Web Worker로 띄우면: 국면을 받아 후보수를 돌려준다
if (typeof importScripts === 'function') {
  const core = ShogiCore();
  onmessage = ({ data: { id, sfen, moves, opts } }) => { core.load(sfen, moves); postMessage({ id, r: core.think(opts) }); };
}
