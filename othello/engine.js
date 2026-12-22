// 오셀로 규칙과 탐색 엔진. 화면(index.html), Web Worker, Node 테스트가 모두 이 파일 하나를 씁니다.
//
// 판은 길이 64의 배열입니다. 칸 번호 = 행 * 8 + 열 (a1 = 0, h8 = 63).
// 값은 흑 1, 백 -1, 빈칸 0. 그래서 상대 색은 항상 -side 입니다.
var Othello = (() => {
  const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

  // RAYS[칸] = 그 칸에서 8방향으로 뻗는 칸 번호 목록. 판 밖 검사를 매번 하지 않으려고 미리 만듭니다.
  const RAYS = Array.from({ length: 64 }, (_, sq) =>
    DIRS.map(([dr, dc]) => {
      const ray = [];
      for (let r = (sq >> 3) + dr, c = (sq & 7) + dc; r >= 0 && r < 8 && c >= 0 && c < 8; r += dr, c += dc)
        ray.push(r * 8 + c);
      return ray;
    }).filter(ray => ray.length > 1)
  );
  const NEAR = Array.from({ length: 64 }, (_, sq) =>
    DIRS.map(([dr, dc]) => [(sq >> 3) + dr, (sq & 7) + dc])
      .filter(([r, c]) => r >= 0 && r < 8 && c >= 0 && c < 8)
      .map(([r, c]) => r * 8 + c)
  );

  // 귀 옆 칸. 귀가 비어 있을 때 X(대각선)나 C(변) 칸에 두면 상대에게 귀를 내주기 쉽습니다.
  const CORNERS = [
    { sq: 0, x: 9, c: [1, 8] },
    { sq: 7, x: 14, c: [6, 15] },
    { sq: 56, x: 49, c: [57, 48] },
    { sq: 63, x: 54, c: [62, 55] },
  ];
  const isCorner = sq => sq === 0 || sq === 7 || sq === 56 || sq === 63;

  const name = sq => (sq < 0 ? '패스' : 'abcdefgh'[sq & 7] + ((sq >> 3) + 1));
  const parse = s => {
    const m = /^\s*([a-h])([1-8])\s*$/i.exec(String(s));
    return m ? (m[2] - 1) * 8 + 'abcdefgh'.indexOf(m[1].toLowerCase()) : -1;
  };

  function start() {
    const b = new Int8Array(64);
    b[27] = b[36] = -1; // d4, e5 백
    b[28] = b[35] = 1; //  e4, d5 흑
    return b;
  }

  // side가 sq에 두면 뒤집히는 칸들. 빈 배열이면 둘 수 없는 자리입니다.
  function flips(b, side, sq) {
    const out = [];
    if (b[sq]) return out;
    for (const ray of RAYS[sq]) {
      let i = 0;
      while (i < ray.length && b[ray[i]] === -side) i++;
      if (i > 0 && i < ray.length && b[ray[i]] === side) for (let k = 0; k < i; k++) out.push(ray[k]);
    }
    return out;
  }

  // flips와 같은 검사지만, 한 방향이라도 뒤집히면 바로 끝냅니다.
  function can(b, side, sq) {
    if (b[sq]) return false;
    for (const ray of RAYS[sq]) {
      if (b[ray[0]] !== -side) continue;
      let i = 1;
      while (i < ray.length && b[ray[i]] === -side) i++;
      if (i < ray.length && b[ray[i]] === side) return true;
    }
    return false;
  }

  function moves(b, side) {
    const out = [];
    for (let sq = 0; sq < 64; sq++) if (can(b, side, sq)) out.push(sq);
    return out;
  }

  function play(b, side, sq) {
    const n = b.slice();
    for (const f of flips(b, side, sq)) n[f] = side;
    n[sq] = side;
    return n;
  }

  function count(b) {
    let black = 0, white = 0;
    for (const v of b) v === 1 ? black++ : v === -1 && white++;
    return { black, white, empty: 64 - black - white };
  }

  // 한 수의 객관적 사실. Claude에게 보내는 표가 이 값으로 만들어집니다(엔진의 점수는 넣지 않습니다).
  function facts(b, side, sq) {
    const n = play(b, side, sq);
    const reply = moves(n, -side);
    const zone = CORNERS.find(k => !b[k.sq] && (k.x === sq || k.c.includes(sq)));
    return {
      sq,
      flips: flips(b, side, sq).length,
      reply: reply.length,
      mine: moves(n, side).length,
      corner: isCorner(sq),
      gives: reply.filter(isCorner),
      zone: zone ? (zone.x === sq ? 'X' : 'C') : '',
    };
  }

  // ---- 탐색 엔진 ----

  // 둘 차례인 side가 유리할수록 큰 값. 가중치는 이론값이 아니라 경험적으로 정한 값입니다.
  function evaluate(b, side) {
    let score = 0, mine = 0, theirs = 0;
    for (const k of CORNERS) {
      if (b[k.sq]) score += 100 * b[k.sq] * side;
      else {
        score -= 45 * b[k.x] * side;
        score -= 15 * (b[k.c[0]] + b[k.c[1]]) * side;
      }
    }
    for (let sq = 0; sq < 64; sq++) {
      if (b[sq]) {
        // 빈칸과 맞닿은 돌(frontier)은 상대에게 둘 자리를 만들어 주므로 감점
        for (const n of NEAR[sq]) if (!b[n]) { score -= 3 * b[sq] * side; break; }
      } else {
        if (can(b, side, sq)) mine++;
        if (can(b, -side, sq)) theirs++;
      }
    }
    return score + 9 * (mine - theirs);
  }

  const ORDER = Array.from({ length: 64 }, (_, sq) =>
    isCorner(sq) ? 9 : CORNERS.some(k => k.x === sq) ? -9 : CORNERS.some(k => k.c.includes(sq)) ? -5 : 0
  );

  function searcher(deadline) {
    let nodes = 0;
    // negamax + alpha-beta: 내 점수 = -(상대가 얻는 최대 점수)
    function search(b, side, depth, alpha, beta, passed) {
      if ((++nodes & 1023) === 0 && Date.now() > deadline) throw 'timeout';
      const list = moves(b, side);
      if (!list.length) {
        if (passed || !moves(b, -side).length) {
          const c = count(b);
          return (c.black - c.white) * side * 1000; // 종국: 돌 차이가 곧 점수
        }
        return -search(b, -side, depth, -beta, -alpha, true);
      }
      if (depth <= 0) return evaluate(b, side);
      list.sort((p, q) => ORDER[q] - ORDER[p]);
      for (const sq of list) {
        const v = -search(play(b, side, sq), -side, depth - 1, -beta, -alpha, false);
        if (v >= beta) return v;
        if (v > alpha) alpha = v;
      }
      return alpha;
    }
    return search;
  }

  const LEVELS = {
    easy: { depth: 1, ms: 1000, noise: 60 },
    mid: { depth: 3, ms: 1500, noise: 0 },
    hard: { depth: 60, ms: 1500, noise: 0 },
  };

  function best(b, side, level = 'hard') {
    const { depth, ms, noise } = LEVELS[level];
    let list = moves(b, side);
    if (list.length < 2) return list.length ? list[0] : -1;
    for (let i = list.length - 1; i > 0; i--) { // 동점일 때 매번 같은 판이 되지 않도록 섞기
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    if (noise) {
      const search = searcher(Infinity);
      const v = sq => -search(play(b, side, sq), -side, depth - 1, -1e9, 1e9, false) + (Math.random() - 0.5) * 2 * noise;
      return list.map(sq => [v(sq), sq]).sort((p, q) => q[0] - p[0])[0][1];
    }
    const search = searcher(Date.now() + ms);
    const empty = count(b).empty;
    let pick = list[0];
    try {
      // 1수, 2수, 3수… 앞으로 점점 깊게 보다가 시간이 끝나면 마지막으로 완료한 깊이의 답을 씁니다.
      for (let d = 1; d <= Math.min(depth, empty); d++) {
        let alpha = -1e9, top = pick;
        for (const sq of list) {
          const v = -search(play(b, side, sq), -side, d - 1, -1e9, -alpha, false);
          if (v > alpha) { alpha = v; top = sq; }
        }
        pick = top;
        list = [pick, ...list.filter(sq => sq !== pick)];
      }
    } catch (e) {
      if (e !== 'timeout') throw e;
    }
    return pick;
  }

  return { start, moves, flips, play, count, facts, best, name, parse, isCorner };
})();

if (typeof module !== 'undefined') module.exports = Othello;
if (typeof importScripts === 'function')
  onmessage = ({ data: { id, board, side, level } }) => postMessage({ id, sq: Othello.best(board, side, level) });
