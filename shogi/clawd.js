/*
 * Clawd: 표정, 변장, 소품, 방 풍경, 날짜·날씨에 따른 옷차림, 준비된 대사.
 *
 * 그림은 모두 픽셀 격자 위의 사각형이다. 글자 하나가 한 칸이고 '.'은 빈칸이다.
 * Clawd 격자(56 x 40): 몸 x15~38 y18~33, 팔 y26~29, 다리 y34~37, 눈 x19·x33.
 */
function ClawdArt() {
  'use strict';
  const PAL = { o: '#d97757', d: '#b75c3f', k: '#2b1b18', K: '#4a3632', w: '#ffffff', c: '#fff0d2', r: '#e0353f', R: '#a81f2d', y: '#ffd43b', Y: '#e0a100', g: '#3fae6a', G: '#25794a', b: '#3f7be0', B: '#23408f', p: '#ffa3bd', P: '#e8638c', n: '#8a5633', N: '#5b351d', t: '#eec58d', s: '#c3cad6', S: '#6b7385', v: '#7b52c7', V: '#4b2f86', a: '#8fe0ee', A: '#3fb3c9', q: '#f58634' };
  // 문자 그림 -> SVG. 같은 색의 이어진 칸을 한 줄로 합친다.
  function px(x, y, rows) {
    const by = {};
    rows.forEach((row, j) => { for (let i = 0; i < row.length;) { const c = row[i]; let n = 1; while (row[i + n] === c) n++; if (PAL[c]) (by[c] ||= []).push(`M${x + i} ${y + j}h${n}v1h${-n}z`); i += n; } });
    return Object.entries(by).map(([c, d]) => `<path fill="${PAL[c]}" d="${d.join('')}"/>`).join('');
  }
  const r = (x, y, w, h, c) => `<path fill="${PAL[c] || c}" d="M${x} ${y}h${w}v${h}h${-w}z"/>`;
  const steps = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');

  // ---------- 표정 ----------
  const L = 19, Q = 33;                                   // 두 눈의 왼쪽 칸
  const both = f => f(L, 0) + f(Q, 1);
  const EYE = {
    open: both(x => r(x, 22, 2, 4, 'k')),
    up: both(x => r(x + 1, 20, 2, 4, 'k')),
    down: both(x => r(x, 24, 2, 3, 'k')),
    wide: both(x => r(x - 1, 21, 4, 5, 'k') + r(x + 1, 22, 1, 2, 'w')),
    smile: both(x => px(x - 1, 23, ['.kk.', 'k..k'])),
    shut: both(x => r(x - 1, 24, 4, 1, 'k')),
    half: both(x => r(x - 1, 22, 4, 1, 'k') + r(x, 23, 2, 2, 'k')),
    wink: px(L - 1, 23, ['.kk.', 'k..k']) + r(Q, 22, 2, 4, 'k')
  };
  const blush = r(16, 27, 3, 1, 'p') + r(35, 27, 3, 1, 'p');
  const M = { smile: px(24, 27, ['k....k', '.kkkk.']), grin: px(24, 26, ['kkkkkk', 'kPPPPk', '.kkkk.']), o: px(25, 27, ['.kk.', 'kRRk', '.kk.']), flat: r(25, 28, 4, 1, 'k'), wave: px(24, 27, ['.k..k.', 'k.kk.k']), frown: px(24, 27, ['.kkkk.', 'k....k']), side: px(25, 27, ['....k', 'kkkk.']) };
  const FX = {
    sweat: `<g class="fx-drop">${px(40, 18, ['.a.', 'aaa', 'awa', '.a.'])}</g>`,
    tear: `<g class="fx-drop">${px(35, 27, ['a', 'a', 'a'])}${px(18, 27, ['a', 'a', 'a'])}</g>`,
    bang: `<g class="fx-pop">${r(44, 9, 2, 6, 'r') + r(44, 16, 2, 2, 'r')}</g>`,
    dots: `<g class="fx-dots">${r(42, 14, 2, 2, 'k')}${r(46, 14, 2, 2, 'k')}${r(50, 14, 2, 2, 'k')}</g>`,
    zzz: `<g class="fx-float">${px(41, 12, ['kkkk', '..k.', '.k..', 'kkkk'])}${px(47, 6, ['kkkk', '..k.', '.k..', 'kkkk'])}</g>`,
    note: `<g class="fx-float">${px(43, 9, ['.kkkkk', '.k...k', '.k...k', 'kk..kk', 'kk..kk'])}</g>`,
    spark: `<g class="fx-pop">${px(6, 12, ['..y..', '..y..', 'yywyy', '..y..', '..y..'])}${px(44, 8, ['..y..', '..y..', 'yywyy', '..y..', '..y..'])}</g>`
  };
  const MOOD = {
    calm: EYE.open, happy: EYE.smile + M.grin + blush, wink: EYE.wink + M.side + blush, smug: EYE.half + M.side,
    think: EYE.up + M.flat + FX.dots, surprised: EYE.wide + M.o + FX.bang, worried: EYE.open + M.wave + FX.sweat + px(18, 19, ['..kk', 'kk..']) + px(32, 19, ['kk..', '..kk']),
    sad: EYE.down + M.frown + FX.tear + px(18, 20, ['..kk', 'kk..']) + px(32, 20, ['kk..', '..kk']), sleepy: EYE.shut + M.o + FX.zzz, sip: EYE.shut + blush, hum: EYE.smile + M.smile + FX.note, win: EYE.smile + M.grin + blush + FX.spark
  };

  // ---------- 모자와 얼굴 소품 ----------
  const HAT = {
    none: '',
    santa: px(14, 7, ['...........rrrrr..........', '.........rrrrrrrrr........', '........rrrrrrrrrrr.......', '.......rrrrrrrrrrrrrr.....', '......rrrrrrrrrrrrRrrrr...', '.....rrrrrrrrrrrrrRRrrrr..', '....rrrrrrrrrrrrrrr.RRrr..', '...rrrrrrrrrrrrrrrrr.www..', '..rrrrrrrrrrrrrrrrrrwwwww.', '.wwwwwwwwwwwwwwwwwwwwwwww.', 'wwwwwwwwwwwwwwwwwwwwwwwww.', '.sssssssssssssssssssss....']),
    cone: steps(13, i => r(26 - (i >> 1), 5 + i, 2 + (i >> 1) * 2, 1, 'yyPPaayyPPaay'[i])) + px(24, 1, ['.w.w..', 'wwwwww', '.wwww.', 'w.ww.w']),
    gat: r(20, 5, 14, 11, 'k') + r(20, 13, 14, 2, 'K') + r(8, 16, 38, 2, 'k') + r(12, 15, 30, 1, 'k') + steps(6, i => r(15, 18 + i * 2, 1, 1, i % 2 ? 'r' : 'k') + r(38, 18 + i * 2, 1, 1, i % 2 ? 'r' : 'k')),
    witch: px(14, 2, ['................vvvv......', '..............vvvvvvv.....', '............vvvvvv.vvv....', '...........vvvvvvv........', '..........vvvvvvvv........', '.........vvvvvvvvvv.......', '........vvvvvvvvvvv.......', '.......vvvvvvvvvvvvv......', '......vvvvvvvvvvvvvvv.....', '.....vvvvvvvvvvvvvvvvv....', '.....qqqqqqyyyyqqqqqqq....', '.....qqqqqqyqqyqqqqqqq....', '....qqqqqqqyyyyqqqqqqqq...']) + r(8, 15, 38, 2, 'v') + r(11, 17, 32, 1, 'V'),
    straw: r(19, 8, 16, 7, 'y') + r(21, 7, 12, 1, 'y') + r(19, 13, 16, 2, 'r') + r(9, 15, 36, 2, 'y') + r(12, 17, 30, 1, 'Y'),
    rain: r(21, 8, 12, 2, 'y') + r(18, 10, 18, 3, 'y') + r(16, 13, 22, 3, 'y') + r(11, 16, 32, 2, 'y') + r(11, 18, 32, 1, 'Y') + r(26, 6, 2, 2, 'Y'),
    beanie: px(23, 2, ['..wwww..', '.wwwwww.', 'wwwwwwww', '.wwwwww.']) + r(20, 6, 14, 2, 'b') + r(17, 8, 20, 3, 'b') + r(16, 11, 22, 2, 'w') + r(15, 13, 24, 2, 'b') + steps(12, i => r(15 + i * 2, 15, 2, 3, i % 2 ? 'B' : 'b')),
    propeller: `<g class="fx-spin">${r(15, 6, 11, 2, 'r') + r(28, 6, 11, 2, 'b')}</g>` + r(26, 6, 2, 5, 'S') + r(21, 11, 12, 2, 'y') + r(17, 13, 7, 5, 'r') + r(24, 12, 6, 6, 'y') + r(30, 13, 7, 5, 'b') + r(37, 16, 6, 2, 'r'),
    night: px(14, 5, ['.........BBBBBBBB.........', '.......BBBBBBBBBBBB.......', '......BBByBBBBBBBBBBB.....', '.....BBBBBBBBByBBBBBBBB...', '....BBBBBBBBBBBBBBB.BBBB..', '...BBBBBByBBBBBBBBBB.BBB..', '..BBBBBBBBBBBBByBBBBB.BB..', '..BBByBBBBBBBBBBBBBBBwwww.', '.BBBBBBBBByBBBBBBByBBwwww.', '.BBBBBBBBBBBBBBBBBBBBBww..', '.aaaaaaaaaaaaaaaaaaaaaaa..', '.aaaaaaaaaaaaaaaaaaaaaaa..', '.........................']),
    ribbon: px(20, 12, ['.rrrr....rrrr.', 'rrrrrr..rrrrrr', 'rrrrrrRRrrrrrr', 'rrRrrrRRrrrRrr', 'rrrrrrRRrrrrrr', '.rrrr.RR.rrrr.']),
    blossom: px(30, 11, ['..pp..pp.', '.pppppppp', '.pppyyppp', 'ppppyyyp.', 'pppppppp.', '.pp.ppp..', '....pp...']),
    maple: px(30, 9, ['....r....', '..r.r.r..', '..rrrrr..', 'rrrrrrrrr', '.rrrqrrr.', '..rrqrr..', '.rr.q.rr.', '....q....', '....n....']),
    sejong: r(17, 9, 20, 9, 'k') + r(19, 7, 16, 2, 'k') + r(17, 5, 4, 5, 'K') + r(18, 3, 3, 2, 'K') + r(33, 5, 4, 5, 'K') + r(33, 3, 3, 2, 'K') + r(17, 15, 20, 1, 'Y')
  };
  const ring = x => r(x - 2, 20, 6, 1, 'k') + r(x - 2, 27, 6, 1, 'k') + r(x - 3, 21, 1, 6, 'k') + r(x + 4, 21, 1, 6, 'k');
  const FACE = {
    glasses: both(ring) + r(24, 23, 6, 1, 'k'),
    shades: r(15, 21, 24, 1, 'k') + both(x => r(x - 3, 22, 8, 4, 'k') + r(x - 1, 23, 2, 1, 'w')),
    groucho: both(ring) + r(24, 23, 6, 1, 'k') + r(25, 24, 4, 4, 'p') + px(20, 28, ['..kkkkk.kkkkk..', '.kkkkkkkkkkkkk.', 'kk...........kk'])
  };
  const NECK = {
    scarf: steps(13, i => r(14 + i * 2, 30, 2, 3, i % 3 === 1 ? 'w' : 'r')) + r(18, 33, 4, 6, 'r') + r(18, 35, 4, 1, 'w') + px(18, 39, ['r.rr']),
    hanbok: r(15, 29, 24, 5, 'b') + px(22, 29, ['wwww..wwww', '.wwwwwwww.', '...wwww...']) + px(26, 31, ['rrrr', '.rrr', '.rr.', '.rr.', '.rr.', '.r..']) + r(11, 26, 4, 2, 'r') + r(39, 26, 4, 2, 'r'),
    cape: r(15, 30, 24, 3, 'V') + r(13, 31, 2, 6, 'V') + r(39, 31, 2, 6, 'V') + r(25, 30, 4, 2, 'q')
  };
  const EARS = r(15, 15, 24, 2, 'B') + both((_, i) => r(i ? 38 : 11, 19, 5, 7, 'w') + r(i ? 39 : 12, 20, 3, 5, 'a'));

  // ---------- 손에 드는 것 (탁자 위 x45~55, 바닥 y38) ----------
  const steam = `<g class="fx-steam">${px(47, 24, ['w...', '.w..', 'w..w', '..w.', '.w..'])}</g>`;
  const bowl = (fill, top) => steam + px(44, 31, ['.' + fill.repeat(9) + '.', 'wwwwwwwwwww', '.wwwwwwwww.', '.wbwwbwwbw.', '..wwwwwww..', '...sssss...']) + (top || '');
  const DRINK = {
    cocoa: ['코코아', steam + px(45, 30, ['nnnnnnn...', 'wrwrwww...', 'wrrrwwwww.', 'wwrwwww.w.', 'wwwwwww.w.', 'wwwwwwwww.', 'wwwwwww...', '.sssss....'])],
    tea: ['따뜻한 차', steam + px(45, 31, ['GGGGGGG...', 'ggggggg...', 'ggggggggg.', 'ggggggg.g.', 'ggggggggg.', 'ggggggg...', '.GGGGG....'])],
    iced: ['아이스 아메리카노', px(45, 23, ['.....r..', '....r...', '....r...', 'wwwwwwww', '.aNaNNa.', '.NNwwNN.', '.NwwNNN.', '.NNNNwN.', '.NNNNNN.', '.NNNNNN.', '.nNNNNn.', '..nnnn..', '..ssss..'])],
    patjuk: ['팥죽', bowl('R', r(46, 31, 2, 1, 'w') + r(50, 31, 2, 1, 'w'))],
    tteokguk: ['떡국', bowl('c', r(46, 31, 2, 1, 'y') + r(49, 31, 2, 1, 'g') + r(52, 31, 1, 1, 'r'))],
    songpyeon: ['송편', px(44, 30, ['...wwww....', '..gggwww...', '.pppwwggg..', '.ppppggggg.', 'sssssssssss', '.wwwwwwwww.', '...sssss...'])],
    choco: ['초콜릿', px(45, 29, ['.nn...nn.', 'nnnn.nnnn', 'nPnnnnnnn', 'nnnnnnnnn', '.nnnnnnn.', '..nnnnn..', '...nnn...', '....n....'])],
    candy: ['사탕', px(46, 24, ['.PPPPP.', 'PPwwwPP', 'PwPPPwP', 'PwPwPwP', 'PwPPwPP', 'PPwwPPP', '.PPPPP.', '...w...', '...w...', '...w...', '...w...', '...w...', '...w...'])],
    pepero: ['빼빼로', px(45, 23, ['..N..N...', '..N..N.N.', '..N..N.N.', '..N..N.N.', '..N..N.N.', 'rrrrrrrrr', 'rwwrrrwwr', 'rrwwrwwrr', 'rrrwwwrrr', 'rrrrwrrrr', 'rrrrrrrrr', 'rrrrrrrrr', 'rrrrrrrrr', 'RRRRRRRRR'])],
    pumpkin: ['호박 바구니', px(44, 26, ['...kkkkk...', '..k.....k..', '.k...G...k.', '.qqqqGqqqq.', 'qqqqqqqqqqq', 'qkkqqqqqkkq', 'qkkkqqqkkkq', 'qqqqqkqqqqq', 'qkqkqkqkqkq', 'qqkqkqkqkqq', '.qqqqqqqqq.', '..YYYYYYY..'])],
    straw: ['딸기', px(44, 29, ['.GgG..GgG..', 'rrrrrGrrrr.', 'ryrrrrrryrr', 'rrryrryrrrr', '.rrrrrrrrr.', 'sssssssssss', '.wwwwwwwww.', '...sssss...'])],
    melon: ['수박', px(44, 28, ['.....r.....', '....rrr....', '...rrkrr...', '..rrrrrrr..', '.rkrrkrrkr.', 'rrrrrrrrrrr', 'wwwwwwwwwww', 'ggggggggggg', '.GGGGGGGGG.'])],
    persim: ['감', px(45, 29, ['...GgG...', '.qqGGGqq.', 'qqqqqqqqq', 'qcqqqqqqq', 'qqqqqqqqq', 'qqqqqqqqq', '.qqqqqqq.', '..YYYYY..'])],
    bung: ['붕어빵', px(43, 29, ['....tttttt...', '..tttttttttt.', 't.tktttYtYttt', 'tttttttYtYtt.', 'tttttttYtYttt', 't.tttttttttt.', '....tttttt...', '....YYYYY....'])]
  };
  const FAN = `<g class="fx-fan">${px(0, 12, ['...rrrrrr...', '.rrrrrrrrrr.', '.rrwwrrwwrr.', 'rrrwwrrwwrrr', 'rrrrrwwrrrrr', 'rrrrrwwrrrrr', 'rrrwwrrwwrrr', '.rrwwrrwwrr.', '.rrrrrrrrrr.', '...rrrrrr...', '......nn....', '.......nn...', '........nn..', '.........nn.', '..........nn'])}</g>`;

  function clawd(o) {
    const m = MOOD[o.mood] || MOOD.calm, drink = DRINK[o.drink];
    return `<svg viewBox="0 0 56 40" shape-rendering="crispEdges" aria-hidden="true"><g class="legs">${r(17, 34, 2, 4, 'o') + r(31, 34, 2, 4, 'o')}</g><g class="legs two">${r(21, 34, 2, 4, 'o') + r(35, 34, 2, 4, 'o')}</g>
<g class="torso">${r(15, 18, 24, 16, 'o') + r(11, 26, 4, 4, 'o')}${NECK[o.neck] || ''}<g class="face">${m}</g>${FACE[o.face] || ''}${o.ears && (!o.hat || o.hat === 'none') ? EARS : ''}${HAT[o.hat] || ''}${o.fan ? FAN : ''}</g>
<g class="hand">${r(39, 26, 4, 4, 'o')}${o.neck === 'hanbok' ? r(39, 26, 4, 2, 'r') : ''}${drink ? drink[1] : ''}</g></svg>`;
  }

  // ---------- 창밖 ----------
  function windowView(o) {
    const { season, sky, phase, moon } = o;
    const SKY = { day: ['#6fc6ff', '#a5defc'], dawn: ['#8a8fd8', '#ffc2a8'], dusk: ['#7a5bb0', '#ff9d6e'], night: ['#16204f', '#2a3a7c'] }[phase];
    const grey = { cloudy: ['#9fb0bf', '#c0ccd6'], rain: ['#6f8296', '#91a3b4'], snow: ['#a9bbd4', '#cfdbea'] }[sky];
    const [c1, c2] = phase === 'night' ? SKY : grey || SKY;
    const hill = { spring: ['#a7dd8b', '#7cc26a'], summer: ['#4fbf77', '#2f9a5b'], autumn: ['#e7a94b', '#c9762f'], winter: ['#f6faff', '#d7e4f5'] }[season];
    const leaf = { spring: ['#ffb6cb', '#ff8fb0'], summer: ['#3fae6a', '#25794a'], autumn: ['#f08a35', '#d14a2c'], winter: null }[season];
    const cloud = (x, y) => r(x, y + 2, 12, 3, '#ffffff') + r(x + 3, y, 6, 2, '#ffffff');
    const orb = phase === 'night' ? r(33, 7, 6, 6, '#ffe9a8') + r(32, 8, 8, 4, '#ffe9a8') + (moon ? r(31, 6, 10, 8, '#ffe9a8') + r(33, 5, 6, 10, '#ffe9a8') : r(31, 6, 5, 5, c1)) : sky === 'clear' ? `<g transform="translate(0 ${phase === 'day' ? 0 : 16})">${r(33, 6, 6, 8, '#ffd43b') + r(32, 7, 8, 6, '#ffd43b')}</g>` : '';
    const stars = phase === 'night' && sky === 'clear' ? [[8, 8], [15, 13], [22, 7], [27, 15], [43, 17], [11, 19]].map(([x, y]) => r(x, y, 1, 1, '#ffffff')).join('') : '';
    const kind = sky === 'rain' ? ['#d6ecff', 1, 3, 'rain'] : sky === 'snow' ? ['#ffffff', 2, 2, 'snow'] : season === 'spring' ? ['#ff9fbb', 2, 1, 'drift'] : season === 'autumn' ? ['#e8622f', 2, 1, 'drift'] : null;
    const fall = kind ? steps(2, k => `<g class="fall ${kind[3]}" style="animation-delay:${k ? '-50%' : 0}">${steps(kind[3] === 'drift' ? 6 : 14, i => r(5 + (i * 17 + k * 9) % 42, 4 + (i * 11 + k * 5) % 34 - 36, kind[1], kind[2], kind[0]))}</g>`) : '';
    const pine = [[13, 7, 3], [11, 10, 7], [9, 14, 11], [7, 18, 15], [5, 22, 19]].map(([x, y, w], k) => r(x, y, w, k ? 4 : 3, 'G') + r(x, y, w, 1, 'w') + (k ? r(x + 1, y + 1, 2, 1, 'w') + r(x + w - 4, y + 1, 3, 1, 'w') : '')).join('');
    const tree = r(13, 24, 3, 12, 'N') + (leaf ? r(6, 14, 17, 8, leaf[0]) + r(9, 11, 11, 3, leaf[0]) + r(8, 22, 13, 3, leaf[0]) + r(8, 24, 13, 1, leaf[1]) + [[9, 15], [15, 13], [18, 17], [11, 19]].map(([x, y]) => r(x, y, 2, 1, leaf[1])).join('') : pine);
    return `<svg viewBox="0 0 52 46" shape-rendering="crispEdges" aria-hidden="true"><defs><clipPath id="pane"><path d="M4 4h44v34H4z"/></clipPath></defs>${r(0, 0, 52, 42, 'var(--frame)')}<g clip-path="url(#pane)">${r(4, 4, 44, 16, c1) + r(4, 20, 44, 18, c2)}${orb}${stars}${sky !== 'clear' ? cloud(6, 6) + cloud(30, 9) : phase === 'day' ? cloud(5, 5) : ''}${r(26, 27, 22, 11, hill[1]) + r(30, 25, 14, 2, hill[1]) + r(4, 32, 44, 6, hill[0]) + r(10, 30, 20, 2, hill[0])}${tree}${fall}</g>${r(25, 4, 2, 34, 'var(--frame)') + r(4, 20, 44, 2, 'var(--frame)') + r(-1, 42, 54, 3, 'var(--frame2)')}</svg>`;
  }

  // ---------- 방 소품: 계절 물건, 달력, 온도계, 선반 ----------
  const PROP = {
    tree: r(14, 38, 5, 8, 'n') + [[13, 5, 7], [10, 10, 13], [7, 17, 19], [4, 24, 25], [1, 31, 31]].map(([x, y, w]) => r(x, y, w, 7, 'G') + r(x + 2, y, w - 4, 3, 'g')).join('') + px(13, 0, ['...y...', '..yyy..', 'yyyyyyy', '.yyyyy.', '.yy.yy.']) + [[11, 14, 'r'], [19, 12, 'y'], [9, 22, 'b'], [20, 21, 'r'], [14, 28, 'y'], [24, 29, 'b'], [6, 34, 'r'], [17, 35, 'p'], [27, 35, 'y']].map(([x, y, c], i) => `<g class="fx-lamp" style="animation-delay:${i * -.37}s">${r(x, y, 2, 2, c)}</g>`).join('') + r(24, 39, 10, 7, 'r') + r(28, 39, 2, 7, 'y') + r(24, 38, 10, 2, 'R'),
    fan: r(14, 26, 4, 14, 'w') + r(8, 40, 16, 4, 'w') + r(8, 43, 16, 2, 's') + r(7, 4, 18, 22, 's') + r(5, 7, 22, 16, 's') + r(8, 6, 16, 18, 'c') + `<g class="fx-rotor">${r(14, 7, 4, 7, 'A') + r(14, 16, 4, 7, 'A') + r(8, 13, 7, 4, 'A') + r(17, 13, 7, 4, 'A')}</g>` + r(14, 13, 4, 4, 'b'),
    vase: r(11, 32, 11, 12, 'a') + r(13, 29, 7, 3, 'a') + r(11, 36, 11, 2, 'w') + r(15, 12, 2, 18, 'N') + r(10, 16, 6, 2, 'N') + r(8, 10, 2, 7, 'N') + r(17, 20, 6, 2, 'N') + r(22, 14, 2, 7, 'N') + [[6, 7], [13, 8], [20, 11], [8, 14], [24, 17], [17, 16], [4, 12]].map(([x, y]) => r(x, y, 5, 4, 'p') + r(x + 1, y - 1, 3, 6, 'p') + r(x + 2, y + 1, 1, 2, 'y')).join(''),
    books: r(2, 39, 28, 5, 'B') + r(4, 34, 24, 5, 'r') + r(3, 29, 25, 5, 'g') + r(6, 40, 3, 3, 'y') + r(8, 35, 3, 3, 'w') + r(7, 30, 3, 3, 'c') + `<g transform="translate(-34 -8)">${DRINK.persim[1]}</g>`,
    heater: r(3, 14, 26, 28, 'S') + r(5, 16, 22, 22, 'k') + steps(3, i => `<g class="fx-glow" style="animation-delay:${i * -.6}s">${r(7, 19 + i * 6, 18, 3, 'q') + r(7, 20 + i * 6, 18, 1, 'y')}</g>`) + r(5, 42, 4, 3, 'k') + r(23, 42, 4, 3, 'k'),
    pumpkins: px(3, 16, ['............GG..........', '...........GG...........', '......qqqqqGGqqqqq......', '...qqqqYqqqqqqqqYqqqq...', '..qqqqYqqqqYYqqqqYqqqq..', '.qqqqqYqqqYqqYqqqYqqqqq.', '.qqqyyyqqqYqqYqqyyyqqqq.', 'qqqyyyyyqqYqqYqyyyyyqqqq', 'qqqqyyyqqqqqqqqqyyyqqqqq', 'qqqqqqqqqqyyqqqqqqqqqqqq', 'qqyqqqqqqqqqqqqqqqqqyqqq', 'qqyyyqyyyqyyyyqyyyqyyqqq', 'qqqyyyyyyyyyyyyyyyyyyqqq', '.qqqyyqyyyqyyqyyyqyyqqq.', '.qqqqqqqqqqqqqqqqqqqqqq.', '..qqqqqqqqqqqqqqqqqqqq..', '....YYYYYYYYYYYYYYYY....']) + r(4, 33, 22, 12, 'n') + r(6, 35, 18, 2, 'N')
  };
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  function props(o) {
    const lvl = Math.max(1, Math.min(22, Math.round((o.temp + 15) / 55 * 22)));
    const n = (o.note || o.dow).length, small = n > 7 ? 3.1 : n > 5 ? 4 : 5;   // 긴 이름은 달력 칸에 맞게 줄인다
    return `<svg viewBox="0 0 118 46" shape-rendering="crispEdges" aria-hidden="true">${PROP[o.prop] || ''}
${r(42, 5, 26, 31, '#ffffff') + r(42, 5, 26, 7, 'r') + r(47, 2, 2, 5, 'S') + r(61, 2, 2, 5, 'S')}<g font-family="Jua,sans-serif" text-anchor="middle"><text x="55" y="10.8" font-size="5.4" fill="#fff">${o.month}월</text><text x="55" y="26" font-size="15" fill="#2b1b18">${o.day}</text><text x="55" y="33" font-size="${small}" fill="#c0262f">${esc(o.note || o.dow)}</text></g>
${r(76, 5, 7, 27, '#ffffff') + r(75, 29, 9, 8, '#ffffff') + r(77, 30, 5, 5, 'r') + r(78.5, 30 - lvl, 2, lvl, 'r') + steps(5, i => r(81.5, 8 + i * 4, 1.5, .7, 'S'))}
${r(90, 27, 27, 2, 'n') + r(92, 29, 2, 3, 'N') + r(113, 29, 2, 3, 'N') + r(92, 15, 4, 12, 'b') + r(96, 13, 3, 14, 'y') + r(99, 16, 4, 11, 'P') + r(106, 21, 8, 6, 'w') + r(107, 13, 2, 8, 'G') + r(111, 11, 2, 10, 'G') + r(104, 14, 4, 3, 'g') + r(112, 9, 4, 4, 'g') + r(108, 17, 4, 3, 'g')}</svg>`;
  }
  // 벽에 거는 줄 장식(가로로 반복)
  const GARLAND = { xmas: ['r', 'y', 'b', 'g'], party: ['P', 'y', 'a', 'v'], spooky: ['q', 'V', 'q', 'k'], lantern: ['r', 'y', 'r', 'g'], love: ['r', 'p', 'r', 'P'] };
  function garland(kind) {
    const c = GARLAND[kind]; if (!c) return '';
    const flag = kind === 'party' || kind === 'spooky', one = (i, k) => flag ? steps(4, j => r(i * 12 + 2 + j, 3 + (i % 2) + j, 8 - j * 2, 1, k)) : kind === 'lantern' ? r(i * 12 + 3, 4, 6, 5, k) + r(i * 12 + 4, 3, 4, 7, k) + r(i * 12 + 5, 10, 2, 2, 'y') : `<g class="fx-lamp" style="animation-delay:${i * -.4}s">${r(i * 12 + 4, 4, 3, 4, k)}</g>` + r(i * 12 + 4, 2, 3, 2, 'G');
    return `<svg width="100%" height="48" aria-hidden="true" shape-rendering="crispEdges"><defs><pattern id="garp" width="48" height="12" patternUnits="userSpaceOnUse" patternTransform="scale(4)">${r(0, 2, 48, 1, 'var(--string)')}${c.map((k, i) => one(i, k)).join('')}</pattern></defs><rect width="100%" height="48" fill="url(#garp)"/></svg>`;
  }

  // ---------- 날짜 ----------
  let lunarFmt; try { lunarFmt = new Intl.DateTimeFormat('en-u-ca-dangi', { month: 'numeric', day: 'numeric' }); } catch { lunarFmt = null; }
  function lunar(d) { if (!lunarFmt) return null; const p = {}; for (const x of lunarFmt.formatToParts(d)) p[x.type] = x.value; return /^\d+$/.test(p.month) ? [+p.month, +p.day] : null; }
  const add = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
  const dongji = y => Math.floor(y % 100 * .2422 + 21.94) - Math.floor(y % 100 / 4);
  const EVENTS = {
    newyear: { name: '새해', hat: 'cone', garland: 'party', drink: 'cocoa', line: '새해 복 많이 받아! 올해 첫 판은 나랑 두는 거지?' },
    yearend: { name: '한 해 마지막 날', hat: 'cone', garland: 'party', drink: 'cocoa', line: '오늘이 올해 마지막 날이래. 마무리로 한 판 두자.' },
    seollal: { name: '설날', hat: 'gat', neck: 'hanbok', garland: 'lantern', drink: 'tteokguk', line: '설이라 갓 쓰고 왔어. 떡국도 있어.' },
    valentine: { name: '밸런타인데이', hat: 'ribbon', garland: 'love', drink: 'choco', line: '초콜릿 들고 왔어. 이기는 사람이 큰 거 먹기.' },
    school: { name: '개강', face: 'glasses', drink: 'tea', line: '개강이라 안경 써봤어. 좀 똑똑해 보여?' },
    white: { name: '화이트데이', hat: 'ribbon', garland: 'love', drink: 'candy', line: '사탕 가져왔어. 머리 쓸 때는 단 게 필요하잖아.' },
    fools: { name: '만우절', face: 'groucho', line: '안녕하십니까. 저는 Clawd가 아니라 지나가던 쇼기 명인입니다.' },
    kids: { name: '어린이날', hat: 'propeller', garland: 'party', line: '어린이날이라 프로펠러 모자! 돌아가는 거 보여?' },
    chuseok: { name: '추석', hat: 'gat', neck: 'hanbok', garland: 'lantern', drink: 'songpyeon', moon: true, line: '송편 가져왔어. 이따 창밖에 보름달도 봐.' },
    hangul: { name: '한글날', hat: 'sejong', line: '한글날이라 세종대왕 모자 써봤어. 오늘은 한글 기물로 둘래?' },
    halloween: { name: '핼러윈', hat: 'witch', neck: 'cape', garland: 'spooky', drink: 'pumpkin', prop: 'pumpkins', line: '과자 안 주면 네 비차 가져간다!' },
    pepero: { name: '빼빼로데이', drink: 'pepero', line: '빼빼로 한 통 가져왔어. 보 하나 잡을 때마다 한 개씩.' },
    dongji: { name: '동지', hat: 'santa', garland: 'xmas', drink: 'patjuk', prop: 'tree', line: '오늘 동지라 팥죽 싸 왔어. 밤이 제일 긴 날이니까 천천히 두자.' },
    xmas: { name: '크리스마스', hat: 'santa', garland: 'xmas', drink: 'cocoa', prop: 'tree', line: '산타 모자 어때? 트리 옆에서 한 판 두자.' }
  };
  function eventOf(d) {
    const m = d.getMonth() + 1, day = d.getDate(), md = m * 100 + day;
    for (const k of [0, 1, -1]) { const l = lunar(add(d, k)); if (l && l[0] === 1 && l[1] === 1) return 'seollal'; if (l && l[0] === 8 && l[1] === 15) return 'chuseok'; }
    if (m === 12 && day === dongji(d.getFullYear())) return 'dongji';
    if (md === 1231) return 'yearend';
    if (md <= 102) return 'newyear';
    if (md >= 1218 && md <= 1225) return 'xmas';
    if (md >= 1025 && md <= 1031) return 'halloween';
    return { 214: 'valentine', 302: 'school', 314: 'white', 401: 'fools', 505: 'kids', 1009: 'hangul', 1111: 'pepero' }[md] || null;
  }
  const seasonOf = d => ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][d.getMonth()];
  const USUAL = [2, 5, 11, 18, 24, 28, 29, 30, 26, 20, 12, 4];   // 날씨를 모를 때 쓰는 서울 낮 기온 어림값
  function phaseOf(d) { const h = d.getHours() + d.getMinutes() / 60, m = d.getMonth(), late = 18.6 - Math.cos((m - 5.5) / 6 * Math.PI) * -1.2, up = 6.4 - Math.cos((m - 5.5) / 6 * Math.PI) * 1.2; return h < up - .6 || h > late + .7 ? 'night' : h < up + .8 ? 'dawn' : h > late - .8 ? 'dusk' : 'day'; }

  // 날짜 + 날씨 + 직접 고른 변장 -> 오늘의 방과 옷차림
  function dress(d, w, pickHat) {
    const season = seasonOf(d), id = eventOf(d), ev = EVENTS[pickHat] || EVENTS[id] || {}, hour = d.getHours();
    const temp = w && isFinite(w.temp) ? w.temp : USUAL[d.getMonth()], sky = w && w.sky || 'clear', hot = temp >= 28, cold = temp <= 8;
    const o = { known: !!w, season, event: EVENTS[pickHat] ? pickHat : id, temp, sky, hot, cold, phase: phaseOf(d), moon: !!ev.moon, month: d.getMonth() + 1, day: d.getDate(), dow: '일월화수목금토'[d.getDay()] + '요일' };
    o.note = ev.name; o.hat = ev.hat; o.face = ev.face; o.garland = ev.garland;
    if (!o.hat && !o.face) o.hat = sky === 'rain' ? 'rain' : cold && (sky === 'snow' || temp <= -5) ? 'beanie' : hour < 5 ? 'night' : hot || season === 'summer' && sky === 'clear' ? 'straw' : { spring: 'blossom', autumn: 'maple' }[season];
    if (!o.face && !ev.hat && hot && sky === 'clear' && o.phase === 'day') o.face = 'shades';
    o.neck = ev.neck || (cold ? 'scarf' : '');
    o.ears = cold && !o.hat; o.fan = hot;
    o.drink = ev.drink || (temp >= 24 ? 'iced' : temp <= 10 ? 'cocoa' : 'tea');
    o.snack = { spring: 'straw', summer: 'melon', autumn: 'persim', winter: 'bung' }[season];
    o.prop = ev.prop || { spring: 'vase', summer: 'fan', autumn: 'books', winter: 'heater' }[season];
    return o;
  }

  // ---------- 준비된 대사 (Claude를 부르지 않는다) ----------
  const LINES = {
    poke: [['wink', '왜 찔러.'], ['surprised', '깜짝이야!'], ['happy', '간지러워.'], ['smug', '찔러도 수는 안 알려줘.'], ['hum', '심심해? 한 수 두면 바로 놀아줄게.']],
    check: [['surprised', '어, 장군이네?'], ['worried', '잠깐, 내 왕 어디로 가지.'], ['surprised', '헉. 이건 급하다.']],
    bigcap: [['sad', '내 {p}…'], ['worried', '아, {p} 거기 있는 거 깜빡했어.'], ['surprised', '{p} 가져가는 거야?']],
    smallcap: [['calm', '{p} 하나는 줄게.'], ['think', '음, {p} 가져갔네.']],
    promo: [['worried', '승격했네. 이제 까다로워졌어.'], ['surprised', '오, 뒤집었다.']],
    ponder: [['think', '음… 잠깐만.'], ['think', '이건 생각 좀 해야겠는데.'], ['think', '어디 보자.'], ['think', '그렇게 나오는구나.']],
    myCheck: [['smug', '장군!'], ['wink', '장군이야. 왕 챙겨.']],
    myBig: [['smug', '{p} 잘 쓸게.'], ['happy', '{p} 가져간다!']],
    win: [['win', '이겼다! 한 판 더 하자, 이번엔 네가 먼저 골라.'], ['win', '내가 이겼네. 어디서 갈렸는지 같이 볼래?']],
    lose: [['sad', '졌다… 한 판 더 해.'], ['sad', '이번 판은 네가 이겼어. 복기하면서 어디가 문제였는지 보자.']],
    draw: [['calm', '비겼네. 다음 판에서 결판내자.']],
    undo: [['wink', '한 수 물러줄게.'], ['smug', '못 본 걸로 할게.']],
    sip: [['sip', '{d} 한 입만.'], ['sip', '{d} 앞에 두고 볼게. 천천히 둬.'], ['sip', '너도 뭐 마실 거 가져와.']],
    hot: [['worried', '부채질하면서 기다릴게.'], ['worried', '{t}도래. 물 마시면서 둬.']],
    cold: [['calm', '{t}도래. 목도리 하고 오길 잘했어.'], ['hum', '이런 날은 방에서 쇼기지.']],
    rain: [['calm', '빗소리 들으면서 두니까 좋다.'], ['hum', '비 오네. 나갈 때 우산 챙겨.']],
    snow: [['happy', '창밖 봐, 눈 와.'], ['hum', '눈 오는 날은 코코아지.']],
    idle: [['hum', '흠흠.'], ['calm', '천천히 봐도 돼. 나 어디 안 가.'], ['wink', '막히면 힌트 눌러도 돼. 안 놀릴게.'], ['calm', '둘 데가 안 보이면 왕부터 챙겨.'], ['hum', '이 탁자보 마음에 든다.']],
    late: [['sleepy', '벌써 이 시간이야. 이 판만 두고 자자.'], ['sleepy', '하암… 졸린데 지기는 싫어.']],
    back: [['happy', '돌아왔구나.'], ['calm', '어디까지 했더라.']]
  };
  const PIECE = ['', '보병', '향차', '계마', '은장', '금장', '각행', '비차', '왕', '토금', '성향', '성계', '성은', '', '용마', '용왕'];
  // 기온을 모르면(v.t 없음) 기온을 말하는 대사는 뺀다
  function line(kind, v) { const set = LINES[kind].filter(x => v?.t != null || !x[1].includes('{t}')), [mood, t] = set[Math.floor(Math.random() * set.length)]; return { mood, text: t.replace('{p}', v?.p ? PIECE[v.p] : '').replace('{d}', v?.d || '').replace('{t}', v?.t ?? '') }; }
  const call = name => { if (!name) return ''; const c = name.charCodeAt(name.length - 1) - 0xac00; return c < 0 || c > 11171 ? name + ', ' : name + (c % 28 ? '아, ' : '야, '); };
  // 첫인사: 시각, 며칠 만인지, 전적, 행사, 날씨를 실제 기록에서 가져온다
  function greet(d, room, pal) {
    const h = d.getHours(), days = pal.last ? Math.round((add(d, 0) - add(new Date(pal.last), 0)) / 864e5) : null;
    const hi = days === null ? '안녕, 나 Clawd야. 놀러 왔어.' : days === 0 ? '또 왔네.' : days === 1 ? '어제 보고 또 보네.' : `${days}일 만이네.`;
    const { w, l } = pal.rec, rec = w + l && days ? ` 전적은 네가 ${w}승 ${l}패야.` : '';
    const now = room.event ? EVENTS[room.event].line : h < 5 ? '이 시간까지 안 자고 뭐 해. 딱 한 판만 두자.' : room.sky === 'rain' ? '비 맞고 왔어. 오늘은 방에서 쇼기 두자.' : room.sky === 'snow' ? '오다가 눈 맞았어. 따뜻하게 한 판 두자.' : room.known && room.hot ? '밖에 너무 더워. 부채질하면서 한 판 두자.' : room.known && room.cold ? '밖에 춥다. 목도리 하고 왔어. 한 판 두자.' : { spring: '머리에 꽃 꽂고 왔어. 한 판 두자.', summer: '여름이라 밀짚모자 쓰고 왔어. 한 판 두자.', autumn: '단풍잎 주워 왔어. 한 판 두자.', winter: '겨울이라 목도리 하고 왔어. 한 판 두자.' }[room.season];
    return { mood: room.event === 'fools' ? 'smug' : days > 1 ? 'happy' : 'hum', text: `${call(pal.name)}${hi}${rec} ${now}` };
  }
  return { clawd, windowView, props, garland, dress, eventOf, EVENTS, DRINK, MOOD, HAT, line, greet, call, PIECE };
}
if (typeof module !== 'undefined') module.exports = ClawdArt;
