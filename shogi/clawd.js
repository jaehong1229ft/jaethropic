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

  // ---------- 방: 매끈한 도형으로 그린다. 빛은 왼쪽 창에서 들어온다 ----------
  const box = (x, y, w, h, c, q = 0, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${q}" fill="${c}" ${more}/>`;
  const dot = (x, y, q, c, more = '') => `<circle cx="${x}" cy="${y}" r="${q}" fill="${c}" ${more}/>`;
  const oval = (x, y, a, b, c, more = '') => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${c}" ${more}/>`;
  const shape = (d, c, more = '') => `<path d="${d}" fill="${c}" ${more}/>`;
  const wire = (d, c, w, more = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" ${more}/>`;
  const fade = (id, a, b, more = 'x2="0" y2="1"') => `<linearGradient id="${id}" ${more}><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

  const mix = (a, b, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

  // 통창(250 x 190): 하늘 -> 먼 건물 -> 가까운 건물 -> 언덕 -> 나무 -> 창틀과 커튼
  function windowView(o) {
    const { season, sky, phase, moon } = o, night = phase === 'night';
    const clear = { day: ['#6fb7e6', '#e3f2f8'], dawn: ['#8791cf', '#ffd2b5'], dusk: ['#50498c', '#ffa27a'], night: ['#0b1430', '#30447a'] }[phase];
    const grey = night ? null : { cloudy: ['#a5b4bf', '#e2e7e9'], rain: ['#667784', '#aab6bd'], snow: ['#b3c1cd', '#edf1f3'] }[sky];
    const [far, near] = grey ? ['#bcc7ce', '#8b9aa5'] : { day: ['#bcd3e1', '#86a2b7'], dawn: ['#c0a9c6', '#8a83ac'], dusk: ['#9a6f98', '#4f4470'], night: ['#22315f', '#131d3e'] }[phase];
    const dim = night ? ['#0b1430', .55] : phase === 'dusk' ? ['#5a2f6b', .3] : phase === 'dawn' ? ['#7a5b8c', .16] : grey ? ['#5f6f7b', .18] : ['#ffffff', 0], shade = c => mix(c, ...dim);   // 시각과 날씨에 따라 땅과 나무 색을 어둡게 섞는다
    const hill = shade({ spring: '#9dc18b', summer: '#3d8b60', autumn: '#bd8443', winter: '#eef3f6' }[season]), wood = shade('#574438');
    const [leaf, lit] = { spring: ['#eda4b8', '#f9cdd8'], summer: ['#2a7550', '#4fa273'], autumn: ['#c65f27', '#ea9548'], winter: ['#3b6152', '#ffffff'] }[season].map(shade);
    const orb = night ? (moon ? dot(206, 44, 22, '#fff2c4', 'opacity=".18"') + dot(206, 44, 15, '#fff2c4') + dot(201, 40, 3, '#ecdca4') + dot(211, 49, 2.2, '#ecdca4') : shape('M202 26a15 15 0 1 0 17 20a12 12 0 1 1-17-20z', '#fff2c4')) : sky !== 'clear' ? '' : ((y, c) => dot(206, y, 24, c, 'opacity=".22"') + dot(206, y, 14, c))(phase === 'day' ? 42 : 98, phase === 'day' ? '#fff0b8' : '#ffdf9e');
    const stars = night && sky === 'clear' ? [[64, 22], [88, 46], [112, 18], [134, 52], [212, 24], [228, 58], [146, 28]].map(([x, y], i) => dot(x, y, i % 2 ? .9 : 1.3, '#fff')).join('') : '';
    const cloud = (x, y, k, a) => `<g transform="translate(${x} ${y}) scale(${k})" opacity="${a}">${box(0, 10, 58, 13, '#fff', 6.5) + box(13, 0, 28, 20, '#fff', 10)}</g>`;
    const clouds = night && sky === 'clear' ? '' : sky === 'clear' ? cloud(74, 34, .8, .85) + cloud(176, 80, .5, .7) : cloud(58, 20, 1.1, .55) + cloud(140, 38, 1.3, .5) + cloud(108, 62, .8, .4);
    const block = (list, c, base) => list.map(([x, w, h]) => box(x, base - h, w, h + 40, c)).join('');
    const lamps = night || phase === 'dusk' ? [[58, 118], [58, 128], [66, 123], [96, 104], [96, 114], [104, 109], [104, 124], [146, 112], [154, 118], [146, 128], [204, 100], [212, 106], [204, 116], [212, 126], [230, 122]].map(([x, y]) => box(x, y, 3.4, 4.6, '#ffd98c')).join('') : '';
    const tree = season === 'winter'
      ? (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})">${box(-1.6, -6, 3.2, 12, wood) + shape('M0-52C4-36 12-20 18-6H-18C-12-20-4-36 0-52z', leaf) + shape('M0-52C-4-36-12-20-18-6H-9C-7-22-3-38 0-52z', lit, 'opacity=".92"') + shape('M0-52C2-44 5-36 8-29L2-32L-3-28z', lit)}</g>`
      : (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})">${box(-1.8, -22, 3.6, 28, wood, 1) + oval(0, -34, 18, 20, leaf) + oval(-5, -39, 11, 13, lit)}</g>`;
    const kind = { rain: 'rain', snow: 'snow' }[sky] || { spring: 'drift', autumn: 'drift' }[season];
    const speck = { rain: (x, y) => box(x, y, 1, 11, '#e6f3fb', .5, 'opacity=".75"'), snow: (x, y, i) => dot(x, y, 1.3 + i % 3 * .6, '#fff'), drift: (x, y, i) => oval(x, y, 2.6, 1.5, lit, `transform="rotate(${i * 40} ${x} ${y})"`) }[kind];
    const spread = (i, q, from) => (i * q + from + .5) % 1;   // 뭉치지 않고 고르게 퍼지는 수열(R2)
    const fall = kind ? steps(2, k => `<g class="fall ${kind}" style="animation-delay:${k ? '-50%' : 0}">${steps(kind === 'drift' ? 9 : 34, i => speck(+(6 + spread(i, .754878, k * .37) * 238).toFixed(1), +(-190 + spread(i, .56984, k * .61) * 190).toFixed(1), i))}</g>`) : '';
    return `<svg viewBox="0 0 250 190" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>${fade('skyfill', ...(grey || clear))}<clipPath id="pane"><path d="M4 4h242v186H4z"/></clipPath></defs>
<g clip-path="url(#pane)">${box(4, 4, 242, 186, 'url(#skyfill)') + stars + orb + clouds + block([[40, 22, 44], [70, 14, 66], [118, 20, 58], [142, 12, 38], [186, 16, 72], [222, 26, 46]], far, 150) + box(76, 72, 1.6, 14, far) + block([[52, 24, 38], [90, 24, 54], [140, 24, 44], [198, 24, 58], [226, 22, 34]], near, 156) + lamps}
${shape('M0 158C60 138 120 150 170 144S240 136 256 142V192H0z', hill) + shape('M0 172C70 158 150 168 256 156V192H0z', mix(hill, '#1b2430', .1))}${tree(66, 178, .95) + tree(104, 184, 1.2) + tree(214, 178, 1.1) + tree(238, 186, .85)}${fall}
${night ? '' : shape('M150 4h34L96 190H62z', '#fff', 'opacity=".07"')}</g>
<path d="M2.5 190V2.5h245V190M164 3v187M164 128h84" fill="none" stroke="var(--steel)" stroke-width="5"/>
${steps(5, i => shape(`M${i * 10 - 1} 0h11q3 95 0 190h-11q-3-95 0-190z`, i % 2 ? 'var(--sheer2)' : 'var(--sheer)'))}</svg>`;
  }

  // 바닥에 두는 계절 물건(너비 110, 바닥 y190). 색은 밝은 면과 그늘 면 두 단계로 나눈다
  const bulbs = list => list.map(([x, y], i) => `<g class="fx-lamp" style="animation-delay:${i * -.35}s">${dot(x, y, 5, '#ffd27a', 'opacity=".3"') + dot(x, y, 2.3, '#ffe7ae')}</g>`).join('');
  const gourd = (x, y, k, a, b) => `<g transform="translate(${x} ${y}) scale(${k})">${wire('M0-34q1-8 7-10', '#5f6b45', 4) + oval(-15, -16, 14, 17, a) + oval(15, -16, 14, 17, b) + oval(8, -16, 13, 18, b) + oval(-6, -16, 13, 18.5, a) + wire('M1-34q6 18 0 36', b, 1.6)}</g>`;
  const PROP = {
    tree: box(51, 160, 7, 34, '#7a5436') + shape('M54 14C64 58 82 112 98 164Q54 176 10 164C26 112 44 58 54 14z', '#2c6a50') + shape('M54 14C44 58 26 112 10 164Q30 170 48 171C44 120 48 60 54 14z', '#3f8a69') + wire('M36 78Q56 92 72 74M26 112Q58 134 84 108M16 146Q56 172 94 142', '#1f5440', 1.4) + bulbs([[36, 79], [54, 85], [71, 75], [26, 113], [46, 122], [66, 121], [83, 109], [17, 147], [38, 158], [62, 160], [92, 143]]) + shape('M54 4l2.6 6.4 6.8.4-5.3 4.3 1.8 6.6-5.9-3.7-5.9 3.7 1.8-6.6-5.3-4.3 6.8-.4z', '#ffd27a'),
    fan: box(51, 96, 6, 100, '#c3c8cb', 2) + box(51, 96, 2, 100, '#fff', 1) + dot(54, 62, 40, 'var(--object)') + dot(54, 62, 40, 'none', 'stroke="#c3c8cb" stroke-width="3"') + `<g class="fx-rotor">${steps(4, i => `<path transform="rotate(${i * 90} 54 62)" d="M54 62C46 46 48 30 60 27C72 30 70 50 54 62z" fill="var(--cab)"/>`)}</g>` + dot(54, 62, 27, 'none', 'stroke="#c3c8cb" stroke-width="1"') + dot(54, 62, 14, 'none', 'stroke="#c3c8cb" stroke-width="1"') + dot(54, 62, 7, '#8d9498') + dot(52, 60, 2.4, '#fff'),
    vase: wire('M55 146C54 110 58 70 52 34M54 104Q38 90 30 74M55 88Q72 76 80 58', '#5a4a3a', 3) + [[52, 30, -8], [30, 68, -48], [80, 52, 40], [36, 96, -70], [74, 84, 62], [44, 52, -40], [64, 58, 34], [52, 72, 6]].map(([x, y, a], i) => `<g transform="translate(${x} ${y}) rotate(${a})">${shape('M0 14C-13 4-12-14 0-24C12-14 13 4 0 14z', i % 2 ? '#2f7350' : '#3b8a60') + shape('M0 14C-13 4-12-14 0-24z', i % 2 ? '#48976d' : '#5aad7d')}</g>`).join('') + shape('M30 144H80L74 196H36z', 'var(--object)') + shape('M60 144H80L74 196H58z', '#000', 'opacity=".1"'),
    books: box(28, 150, 4, 46, '#8d9498') + box(76, 150, 4, 46, '#8d9498') + oval(54, 148, 46, 7, 'var(--object)') + shape('M8 148v5q46 13 92 0v-5q-46 13-92 0z', '#000', 'opacity=".14"') + box(24, 132, 60, 10, '#2f4a5e', 1.5) + box(28, 122, 52, 10, '#e7e4dc', 1.5) + box(26, 113, 56, 9, '#c65f27', 1.5) + box(70, 113, 12, 29, '#000', 0, 'opacity=".12"') + [[42, 101], [62, 102]].map(([x, y], i) => oval(x, y, 11 - i, 10 - i, '#e2752c') + oval(x - 3, y - 3, 5, 4, '#f39a55') + shape(`M${x - 6} ${y - 9}q6-4 12 0l-6 4z`, '#4a6b45')).join(''),
    heater: wire('M34 92Q54 58 74 92', '#8d9498', 3) + box(20, 90, 68, 104, '#33393d', 12) + box(20, 90, 20, 104, '#4a5257', 12) + box(30, 108, 48, 56, '#191412', 7) + `<g class="fx-glow">${oval(54, 144, 20, 17, '#ff8a3c', 'opacity=".35"') + shape('M54 116C66 132 70 142 66 152Q54 162 42 152C38 142 46 134 54 116z', '#ff8a3c') + shape('M54 132C60 142 62 148 59 154Q54 158 49 154C46 148 50 142 54 132z', '#ffe08a')}</g>` + dot(54, 178, 4, '#8d9498') + shape('M36 110h8L36 162h-6V116z', '#fff', 'opacity=".12"'),
    pumpkins: box(8, 156, 92, 40, 'var(--object)', 2) + box(72, 156, 28, 40, '#000', 0, 'opacity=".12"') + gourd(38, 155, 1.15, '#ee8a35', '#cf6a1c') + gourd(80, 155, .72, '#f4f1ea', '#d5d0c4') + `<g class="fx-glow">${shape('M24 134l8-6 2 8zM52 134l-8-6-2 8zM24 143q14 12 29 0-14 4-29 0z', '#ffe08a')}</g>`
  };
  // ---------- 우주 소품 ----------
  // 행성: 바탕색 원 + 오른쪽 아래 그늘
  const planet = (x, y, q, c, dark, more = '') => { const n = k => +(k * q).toFixed(1); return dot(x, y, q, c) + more + shape(`M${x + n(.35)} ${y - n(.937)}A${q} ${q} 0 1 1 ${x - n(.7)} ${y + n(.714)}A${n(1.2)} ${n(1.2)} 0 0 0 ${x + n(.35)} ${y - n(.937)}z`, dark, 'opacity=".55"'); };
  const hang = (x, y, inner, i) => `<g class="fx-sway" style="transform-origin:${x}px -26px;animation-delay:${-i * 1.7}s">${wire(`M${x} -30V${y}`, 'var(--string)', 1.2) + inner}</g>`;
  const saturn = (x, y) => `<g transform="translate(${x} ${y}) rotate(-14)">${oval(0, 0, 35, 8.5, 'none', 'stroke="#b98a52" stroke-width="4"') + planet(0, 0, 18, '#efc98d', '#b87f42') + wire('M-35 0A35 8.5 0 0 0 35 0', '#e0b377', 4)}</g>`;
  const jupiter = (x, y) => planet(x, y, 14, '#e9d3b4', '#a8764a', box(x - 13, y - 6, 26, 3, '#c98e5c', 1.5) + box(x - 13.5, y + 1, 27, 4, '#c17f4c', 2) + oval(x + 4, y + 3, 3.4, 1.8, '#a8512f'));
  const rocket = x => `<g transform="translate(${x} 0)">${oval(0, 119, 19, 3.6, '#8d9498') + box(-1.5, 98, 3, 20, '#aeb5b9') + shape('M-15 74C-28 84-31 98-29 110L-13 98zM15 74C28 84 31 98 29 110L13 98z', 'var(--cab)') + shape('M15 74C28 84 31 98 29 110L13 98z', '#000', 'opacity=".18"') + box(-8, 95, 16, 7, '#3a4144', 2) + shape('M0 16C17 34 21 62 17 97H-17C-21 62-17 34 0 16z', '#fbfbfa') + shape('M0 16C17 34 21 62 17 97H5C10 62 8 34 0 16z', '#c9cecf') + shape('M0 16C8 25 13 34 15.5 44H-15.5C-13 34-8 25 0 16z', 'var(--cab)') + shape('M0 16C8 25 13 34 15.5 44H7C6 34 4 25 0 16z', '#000', 'opacity=".18"') + dot(0, 60, 8, '#8d9498') + dot(0, 60, 5.6, '#2b4a63') + shape('M-4 58A5 5 0 0 1 1 55z', '#bfe3f2') + box(-18, 82, 36, 3.4, 'var(--cab)') + shape('M-2.500 78h5l2 34h-9z', 'var(--cab)') + box(0, 78, 2.5, 34, '#000', 0, 'opacity=".18"')}</g>`;
  const astronaut = x => `<g transform="translate(${x} 0)">${box(-14, 94, 28, 18, '#aeb5b9', 5) + box(-9, 106, 7.5, 14, '#e3e6e6', 3) + box(1.5, 106, 7.5, 14, '#c9cecf', 3) + box(-10.5, 116, 9.5, 5, '#5b6469', 2) + box(1, 116, 9.5, 5, '#4a5257', 2) + wire('M-9 98L-17 90M9 98L15 107', '#e3e6e6', 6) + dot(-18, 89, 3.4, 'var(--cab)') + dot(15.5, 108, 3.4, 'var(--cab)') + box(-10, 93, 20, 19, '#fbfbfa', 6) + box(4, 93, 6, 19, '#c9cecf', 4) + box(-5, 100, 10, 6, '#3a4144', 1.5) + dot(-2, 103, 1.2, '#ff8a6b') + dot(2, 103, 1.2, '#8fe0c0') + dot(0, 83, 13, '#fbfbfa') + shape('M5 71A13 13 0 0 1 5 95A16 16 0 0 0 5 71z', '#c9cecf') + box(-9, 76, 18, 14, '#1d2b3f', 6.5) + shape('M-6 80q2-3 7-3l-5 6z', '#8fb8d8')}</g>`;
  const lit = o => o.phase !== 'day' || o.sky !== 'clear';
  // Clawd 뒤 벽에 거는 달 모양 벽등(200 x 200). 어두워지거나 흐리면 켜진다
  function moonLamp(o) {
    const on = lit(o), [c, pit, dark] = on ? ['#ffe9b8', '#f3d393', '#e2b264'] : ['#dadcd8', '#c4c7c2', '#a3a8a5'];
    const pits = [[72, 66, 11], [116, 54, 7], [132, 88, 14], [84, 104, 8], [60, 122, 10], [108, 134, 12], [142, 122, 6], [98, 80, 4]].map(([x, y, q]) => dot(x, y, q, pit) + wire(`M${x - q * .8} ${y - q * .55}A${q} ${q} 0 0 1 ${x + q * .5} ${y - q * .85}`, dark, 1.6, 'opacity=".55"')).join('');
    return `<svg viewBox="0 0 200 200" aria-hidden="true">${on ? `<defs><radialGradient id="halo"><stop offset=".55" stop-color="#ffd27d" stop-opacity=".6"/><stop offset="1" stop-color="#ffd27d" stop-opacity="0"/></radialGradient></defs>${dot(100, 100, 100, 'url(#halo)')}` : dot(104, 106, 72, '#000', 'opacity=".1"')}${planet(100, 100, 70, c, pit, pits)}</svg>`;
  }
  // 창가의 천체망원경(110 x 150). 왼쪽 위 하늘을 본다
  const telescope = () => `<svg viewBox="0 0 110 150" aria-hidden="true">${wire('M58 74L30 152M62 74L64 152M66 74L94 152', '#8a5e3c', 5) + wire('M67 76L95 152', '#5f3f27', 2) + wire('M45 112H79', '#aeb5b9', 2.4) + box(55, 60, 14, 18, '#3a4144', 3)}<g transform="translate(62 54) rotate(32)">${box(-50, -11, 68, 22, 'var(--object)', 3) + box(-50, 2, 68, 9, '#000', 3, 'opacity=".14"') + box(-56, -13, 12, 26, '#2a3034', 3) + box(-22, -11.5, 9, 23, 'var(--cab)') + box(16, -7.5, 18, 15, '#5b6469', 2) + box(34, -5, 10, 10, '#2a3034', 2) + box(-14, -20, 26, 7, '#3a4144', 2) + box(-4, -14, 3, 4, '#8d9498')}</g></svg>`;
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  // 오른쪽 벽(436 x 216, 바닥 y190): 계절 물건, 시계, 수납장, 우주 모형. 좁은 화면은 오른쪽 끝(로켓, 우주비행사, 토성)만 잘라 보여준다
  function props(o) {
    const spines = ['#2f4a5e', '#e7e4dc', '#c65f27', '#e7e4dc', '#7d8a68', '#2c2f31', '#d7a93a', '#e7e4dc', '#2f4a5e', '#a63f3a', '#2c2f31', '#7d8a68'];
    const door = x => box(x, 124, 100, 70, 'var(--cab)') + box(x + 80, 124, 20, 70, '#000', 0, 'opacity=".1"') + dot(x + 50, 146, 3.4, '#e9edef');
    return `<svg viewBox="0 -26 436 216" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">${PROP[o.prop] || ''}
${door(126) + box(226, 124, 100, 70, '#24282a') + spines.map((c, i) => box(231 + i * 7.4, 138 + i * 5 % 4, 6.4, 60, c)).join('') + door(326)}
<path d="M124 190V122H428V190M226 122V190M326 122V190" fill="none" stroke="#aeb5b9" stroke-width="4"/><path d="M124 120.6H428" stroke="#e8ecee" stroke-width="1.4"/>
${box(126, 58, 136, 62, '#1d2123', 6) + box(131, 63, 126, 52, '#eceeea', 3)}<g font-family="'IBM Plex Sans KR',sans-serif" fill="#1d2123"><text x="139" y="88" font-size="24" font-weight="700">${o.month}.${o.day}</text><text x="250" y="87" font-size="13.500" text-anchor="end">${o.known ? '' : '약 '}${Math.round(o.temp)}°</text><text x="139" y="107" font-size="13.500" font-weight="500">${esc(o.note || o.dow)}</text></g>
${hang(150, 26, planet(150, 32, 9, '#5fb0b5', '#24666e'), 0) + hang(210, 14, jupiter(210, 28), 1) + hang(302, 28, saturn(302, 42), 2)}
${astronaut(302) + rocket(392)}</svg>`;
  }
  // 천장에 거는 줄 조명(가로로 반복). 명절에는 청사초롱
  const GARLAND = { xmas: ['#ffcf7a', '#d8433a', '#ffcf7a', '#3c8a63'], party: ['#ffcf7a', '#f08a5d', '#6aa9c9', '#e6789b'], spooky: ['#f08a35', '#7a5ba6', '#f08a35', '#4a4150'], lantern: [], love: ['#e6789b', '#ffd3dc', '#d8485f', '#ffd3dc'] };
  function garland(kind) {
    const c = GARLAND[kind]; if (!c) return '';
    const bulb = (x, y, k) => box(x - 2, y, 4, 4, 'var(--string)', 1) + dot(x, y + 9, 5.4, k) + dot(x - 1.700, y + 7.400, 1.600, '#fff', 'opacity=".7"');
    const lantern = x => wire(`M${x} 13v4M${x} 39v7`, 'var(--string)', 1.500) + `<g>${shape(`M${x - 9} 28V22q0-5 5-5h8q5 0 5 5v6z`, '#cf3b34') + shape(`M${x - 9} 28v6q0 5 5 5h8q5 0 5-5v-6z`, '#2f5aa0') + shape(`M${x + 3} 17h1q5 0 5 5v12q0 5-5 5h-1z`, '#000', 'opacity=".15"') + oval(x - 3, 28, 2.200, 7, '#fff', 'opacity=".35"')}</g>`;
    return `<svg width="100%" height="48" aria-hidden="true"><defs><pattern id="garp" width="128" height="48" patternUnits="userSpaceOnUse">${wire('M0 4Q64 22 128 4', 'var(--string)', 1.500)}${kind === 'lantern' ? lantern(64) : [[16, 8], [48, 12], [80, 12], [112, 8]].map(([x, y], i) => bulb(x, y, c[i])).join('')}</pattern></defs><rect width="100%" height="48" fill="url(#garp)"/></svg>`;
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
    idle: [['hum', '흠흠.'], ['calm', '천천히 봐도 돼. 나 어디 안 가.'], ['wink', '막히면 힌트 눌러도 돼. 안 놀릴게.'], ['calm', '둘 데가 안 보이면 왕부터 챙겨.'], ['hum', '이 방 마음에 든다. 로켓도 있고.'], ['calm', '밤 되면 저 망원경으로 달 보자.'], ['wink', '저 우주비행사, 아까부터 네 수 보고 있어.']],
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
  return { clawd, windowView, props, moonLamp, telescope, garland, dress, eventOf, EVENTS, DRINK, MOOD, HAT, line, greet, call, PIECE };
}
if (typeof module !== 'undefined') module.exports = ClawdArt;
