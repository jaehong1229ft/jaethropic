// Clawd: 달력(절기·명절), 옷장, 표정, 동작. 화면(index.html)과 Node 테스트가 함께 씁니다.
//
// Clawd는 집 안 식탁 건너편에 앉아 있습니다. 눈·비·꽃잎·눈사람은 창밖(yard, air)에만 나옵니다.
// 그림은 전부 사각형입니다. "색 x y 너비 높이"를 |로 이어 쓰며, 도화지는 64 x 48칸이고, 식탁 모서리가 y=40, 식탁 위 물건의 바닥이 y=44입니다.
// Clawd의 몸은 12 x 8 픽셀 원형을 두 배로 키운 24 x 16칸입니다.
var Clawd = (() => {
  const COLOR = {
    c: '#da7758', d: '#b85a3e', k: '#121214', g: '#55555d', m: '#9b9ba4', l: '#d9d9df', w: '#ffffff',
    r: '#d8402f', R: '#98271c', q: '#5e2723', p: '#f5a3b7', y: '#f4c542', o: '#ee8427', n: '#8b5a32', N: '#54371f',
    t: '#e6c48c', M: '#f3dfd0', V: '#a3b05c', e: '#4d9a55', b: '#66b6e8', B: '#2b57a8',
  };
  const px = s => !s ? '' : s.split('|').map(p => {
    const [c, x, y, w, h] = p.trim().split(' ');
    return `<rect fill="${COLOR[c]}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
  }).join('');
  const heart = (c, x, y) => `${c} ${x + 1} ${y} 2 1|${c} ${x + 4} ${y} 2 1|${c} ${x} ${y + 1} 7 2|${c} ${x + 1} ${y + 3} 5 1|${c} ${x + 2} ${y + 4} 3 1|${c} ${x + 3} ${y + 5} 1 1`;

  // ---- 표정: 눈(깜빡임) + 입·눈썹·땀 ----
  const EYE = 'k 24 28 2 4|k 38 28 2 4';
  const FACES = {
    calm: [EYE, ''],
    think: ['k 26 26 2 4|k 40 26 2 4', 'k 32 35 4 1'],
    focus: ['k 24 29 2 3|k 38 29 2 3', 'k 22 26 3 1|k 24 27 3 1|k 39 26 3 1|k 37 27 3 1|k 30 35 4 1'],
    happy: ['k 22 30 1 2|k 23 29 1 2|k 24 28 2 2|k 26 29 1 2|k 27 30 1 2|k 36 30 1 2|k 37 29 1 2|k 38 28 2 2|k 40 29 1 2|k 41 30 1 2', 'k 28 34 1 1|k 29 35 6 1|k 35 34 1 1'],
    proud: ['k 24 30 2 2|k 38 30 2 2', 'k 22 29 6 1|k 36 29 6 1|k 30 35 4 1|k 34 34 2 1'],
    worry: ['k 24 29 2 3|k 38 29 2 3', 'k 22 27 2 1|k 24 26 3 1|k 40 27 2 1|k 37 26 3 1|k 28 35 2 1|k 30 34 2 1|k 32 35 2 1|k 34 34 2 1|b 42 28 1 1|b 41 29 2 3'],
    shock: ['k 23 26 4 6|w 24 27 1 2|k 37 26 4 6|w 38 27 1 2', 'k 30 34 4 3'],
    sad: ['k 24 29 2 3|k 38 29 2 3', 'k 22 27 2 1|k 24 26 3 1|k 40 27 2 1|k 37 26 3 1|k 28 36 1 1|k 29 35 6 1|k 35 36 1 1|b 24 32 2 5|b 38 32 2 5'],
    sleep: ['k 22 30 6 1|k 36 30 6 1', 'k 31 35 2 1'],
    love: [heart('r', 21, 27) + '|' + heart('r', 36, 27), 'k 29 35 1 1|k 30 36 4 1|k 34 35 1 1'],
    sip: ['k 22 30 6 1|k 36 30 6 1', ''],
  };

  // ---- 옷장 ----
  const HAT = {
    santa: 'r 22 17 20 6|r 25 13 15 4|r 29 10 12 3|r 36 8 7 3|r 41 11 3 5|w 40 15 5 5|w 19 22 26 3|l 19 24 26 1',
    straw: 't 22 14 20 7|t 24 12 16 2|k 22 18 20 3|t 13 21 38 2|n 13 23 38 1',
    beret: 'k 18 18 28 5|k 21 15 21 3|k 30 13 3 2|g 21 15 21 1',
    beanie: 'w 30 8 4 1|w 29 9 6 3|l 29 11 6 1|k 27 12 10 1|k 24 13 16 1|k 23 14 18 1|k 22 15 20 6|r 22 16 20 1|r 22 18 20 1|g 20 20 24 5|m 20 20 24 1',
    blossom: 'p 24 15 4 4|p 20 18 4 4|p 28 18 4 4|p 21 21 4 3|p 27 21 4 3|y 24 19 4 3|p 38 19 3 5|p 37 20 5 3|y 39 21 1 1',
    party: 'k 25 19 14 5|w 27 16 10 3|k 29 12 6 4|w 30 9 4 3|y 30 5 4 4|y 29 6 6 2',
    gat: 'k 22 9 20 12|g 22 9 20 1|g 24 11 1 9|k 9 21 46 2|g 9 21 46 1|k 20 23 1 13|k 43 23 1 13|r 20 35 1 2|r 43 35 1 2',
    cap: 'r 22 17 10 6|y 32 17 10 6|k 19 23 26 2|g 31 13 2 4|b 21 11 10 2|e 33 11 10 2',
    rabbit: 'w 22 7 6 17|m 22 7 1 17|p 24 10 3 13|w 36 7 6 17|m 41 7 1 17|p 37 10 3 13',
    king: 'k 24 11 16 6|k 20 17 24 7|g 24 11 16 1|g 20 17 24 1|k 18 7 4 11|k 42 7 4 11|g 18 7 4 1|g 42 7 4 1',
    witch: 'k 11 21 42 3|k 22 15 20 6|k 26 9 15 6|k 33 5 11 4|k 41 6 6 3|o 22 18 20 3|y 30 18 4 3|g 11 21 42 1',
    hearts: 'k 21 22 22 2|m 25 17 1 5|m 38 17 1 5|' + heart('r', 22, 11) + '|' + heart('r', 35, 11),
    comb: 'r 26 20 12 4|r 25 17 4 4|r 30 15 4 6|r 35 17 4 4',
    helmet: 'e 21 17 22 7|e 24 14 16 3|k 19 23 26 2',
  };
  const WEAR = {
    scarf: 'B 19 37 26 3|w 23 37 2 3|w 30 37 2 3|w 37 37 2 3|B 34 40 6 5|w 34 42 6 1|B 34 45 1 1|B 36 45 1 1|B 39 45 1 1',
    hanbok: 'B 20 36 24 4|w 26 35 3 2|w 28 37 3 3|w 35 35 3 2|w 33 37 3 3|r 31 38 2 5|r 33 40 2 4',
    royal: 'r 20 36 24 4|y 28 36 8 4|o 30 37 4 2|k 20 39 24 1',
    carnation: 'r 37 33 6 4|r 38 32 4 6|R 39 34 2 2|e 39 38 1 3|e 40 39 2 1',
    disguise: 'k 21 23 8 2|k 35 23 8 2|k 21 26 8 1|k 21 33 8 1|k 21 26 1 8|k 28 26 1 8|k 35 26 8 1|k 35 33 8 1|k 35 26 1 8|k 42 26 1 8|k 29 28 6 1|p 30 29 4 5|k 25 34 14 3',
    beak: 'y 29 33 6 2|o 30 35 4 1',
  };
  const LEFT = {
    tree: 'e 5 20 4 4|e 3 24 8 5|e 1 29 12 5|e 0 34 14 5|n 5 39 4 5|y 6 16 2 4|y 5 17 4 2|r 4 26 2 2|w 8 27 2 2|y 3 31 2 2|r 9 31 2 2|w 2 36 2 2|y 7 35 2 2|r 11 36 2 2',
    flag: 'g 15 12 1 32|m 0 11 15 11|w 1 12 13 9|r 6 14 3 1|r 5 15 5 2|B 5 17 5 1|B 6 18 3 1|r 5 17 2 1|k 2 13 2 1|k 11 13 2 1|k 2 19 2 1|k 11 19 2 1',
    balloon: 'r 3 8 9 9|r 4 7 7 11|w 5 9 2 2|R 7 18 1 1|m 7 19 1 5|m 8 24 1 4|m 10 28 1 3|m 12 31 2 1|m 14 32 2 1',
    lantern: 'n 15 11 1 24|n 7 11 8 1|m 7 12 1 5|p 4 17 7 14|p 2 19 11 10|r 2 23 11 2|w 4 19 2 3|y 5 31 5 3',
    stick: 't 13 27 3 8|N 13 9 3 18|n 13 9 1 18|w 14 12 1 1|w 13 16 1 1|w 15 20 1 1|w 14 23 1 1',
  };
  const RIGHT = {
    gift: 'k 50 34 12 10|w 55 34 2 10|w 50 37 12 1|r 53 31 3 3|r 57 31 3 3',
    rice: 'w 51 35 10 3|y 52 35 3 1|e 57 35 2 1|r 55 36 2 1|k 49 38 14 3|k 51 41 10 2|k 53 43 6 1|g 49 38 14 1',
    patjuk: 'q 51 35 10 3|w 52 34 3 3|w 57 34 3 3|l 52 36 3 1|l 57 36 3 1|k 49 38 14 3|k 51 41 10 2|k 53 43 6 1|g 49 38 14 1',
    samgye: 't 52 33 9 4|w 54 31 4 4|e 58 32 3 2|r 52 35 2 1|k 49 36 14 6|k 51 42 10 2|g 49 36 14 1|k 47 38 2 2|k 63 38 1 2',
    songpyeon: 'w 53 34 5 3|e 50 37 5 3|p 56 37 5 3|e 48 40 5 2|w 53 40 5 2|p 58 40 5 2|k 47 42 17 2',
    melon: 'r 55 32 4 2|r 53 34 8 3|r 51 37 12 4|k 56 34 1 1|k 54 38 1 1|k 58 37 1 1|k 60 39 1 1|k 56 39 1 1|w 50 41 14 1|e 50 42 14 2',
    pumpkin: 'e 55 30 3 4|o 51 33 11 11|o 49 35 15 7|k 52 36 3 3|k 58 36 3 3|k 52 40 9 2|o 54 40 2 1|o 58 41 2 1',
    books: 'k 49 40 14 4|w 50 41 12 1|r 51 36 12 4|w 52 37 10 1|g 50 32 11 4|w 51 33 9 1',
    pot: 'e 56 33 1 7|e 53 35 3 2|e 57 34 3 2|p 53 28 7 4|p 55 26 3 8|y 55 29 3 2|k 51 39 11 2|k 52 41 9 3',
    nuts: 'n 50 34 5 6|n 49 35 7 4|N 52 34 1 6|t 57 33 4 7|t 56 35 6 4|n 58 35 1 3|N 54 36 3 3|k 47 39 17 2|k 49 41 13 2|k 52 43 7 1|g 47 39 17 1',
    scroll: 'n 47 22 17 2|w 49 24 13 18|n 47 42 17 2|k 51 26 5 1|k 55 27 1 4|k 58 26 1 6|k 59 28 2 1|k 51 34 1 5|k 51 38 5 1|k 58 34 1 6|k 59 36 2 1',
    choco: 'q 51 32 5 2|q 58 32 5 2|q 50 34 14 4|q 52 38 10 2|q 54 40 6 2|q 56 42 2 2|n 52 34 3 1|p 54 36 6 1',
  };
  const YARD = { snowman: 'w 2 35 11 9|w 4 28 7 7|l 2 42 11 2|l 4 33 7 1|k 5 30 1 1|k 8 30 1 1|o 7 32 4 1|r 3 34 9 2|k 7 38 1 1|k 7 40 1 1|k 3 27 9 1|k 5 22 5 5' };
  const PROP = {
    fan: 'm 46 14 14 14|m 48 12 10 18|w 47 15 12 12|w 49 13 8 16|r 50 17 6 4|B 50 21 6 4|r 50 21 3 1|B 53 20 3 1|n 52 30 2 7',
  };
  // 접어서 벽에 기대 둔 우산
  const UMBRELLA = 'n 70 9 4 2|n 73 11 1 3|n 70 11 2 5|k 68 16 6 5|k 67 21 7 17|g 69 16 1 22|g 72 21 1 17|m 70 38 1 6';
  // 마실 것. 계절과 날씨로 하나를 골라 Clawd의 잔과 내 잔(mine)에 똑같이 담습니다.
  // pix = Clawd의 잔에 담긴 픽셀 색, top = 위에 띄운 것의 픽셀 색, liq와 edge = 내 잔에 담긴 색
  const DRINK = {
    cocoa: { name: '코코아', pix: 'N', top: 'M', liq: '#5b3524', edge: '#7d4c34', slurp: '후루룩', after: '따뜻하다' },
    yuja: { name: '유자차', pix: 'y', top: 'o', liq: '#e2a83c', edge: '#f0c468', slurp: '후루룩', after: '따뜻하다' },
    green: { name: '녹차', pix: 'V', liq: '#a3b05c', edge: '#c0ca82', slurp: '호로록', after: '향 좋다' },
    latte: { name: '카페라테', pix: 'n', top: 't', liq: '#b98658', edge: '#d3a77c', slurp: '호로록', after: '고소하다' },
    lemon: { name: '레모네이드', cold: true, pix: 'y', liq: '#ecd772', edge: '#f7eaa6', slurp: '쪼로록', after: '새콤하다' },
    coffee: { name: '아이스커피', cold: true, pix: 'N', liq: '#40281b', edge: '#6b4630', slurp: '쪼로록', after: '시원하다' },
  };
  const drink = (feel, sky, season) => feel === 'hot' ? 'coffee' : feel === 'cold' || sky === 'snow' ? 'cocoa' : sky === 'rain' ? 'yuja' : { spring: 'green', summer: 'lemon', autumn: 'latte', winter: 'cocoa' }[season];
  // 평소에는 식탁 위에 놓인 Clawd의 잔
  const mug = d => d.cold
    ? `l 10 34 8 10|${d.pix} 11 36 6 7|t 12 36 2 2|t 14 39 2 2|r 15 29 1 7`
    : `w 10 36 8 8|l 10 42 8 2|${d.pix} 11 36 6 2${d.top === 'M' ? '|M 12 35 2 2|M 15 36 1 1' : d.top ? `|${d.top} 13 36 2 1` : ''}|w 8 37 2 1|w 7 38 1 3|w 8 41 2 1`;
  const cup = d => d.cold
    ? `d 20 37 7 3|d 37 37 7 3|r 33 27 1 5|l 27 31 10 11|${d.pix} 28 33 8 7|t 29 33 2 2|t 33 34 2 2|t 30 37 2 2`
    : `d 20 37 6 3|d 38 37 6 3|w 26 33 11 8|l 26 39 11 2|${d.pix} 27 33 9 2${d.top === 'M' ? '|M 28 32 2 2|M 32 33 2 1' : d.top ? `|${d.top} 30 33 3 1` : ''}|w 37 34 3 1|w 39 35 1 3|w 37 38 3 1`;

  // hat·wear·left·right가 옷과 소품, air는 흩날리는 것, note는 Claude에게 알려 주는 지금 차림입니다.
  const OUTFITS = {
    spring: { name: '봄', hat: 'blossom', right: 'pot', air: 'petal', note: '머리에 벚꽃을 꽂고 식탁에 화분을 둠' },
    summer: { name: '여름', hat: 'straw', right: 'melon', note: '밀짚모자를 쓰고 식탁에 수박을 둠' },
    autumn: { name: '가을', hat: 'beret', right: 'books', air: 'leaf', note: '베레모를 쓰고 식탁에 책을 쌓아 둠' },
    winter: { name: '겨울', hat: 'beanie', right: 'books', yard: 'snowman', note: '털모자를 쓰고 식탁에 책을 쌓아 둠. 마당에 눈사람을 세워 둠' },
    newyear: { name: '새해 첫날', hat: 'party', right: 'gift', note: '새해 고깔모자를 씀' },
    seollal: { name: '설날', hat: 'gat', wear: 'hanbok', right: 'rice', note: '갓과 한복 차림으로 떡국을 앞에 둠' },
    fullmoon: { name: '정월대보름', right: 'nuts', moon: true, note: '보름달 아래 부럼을 쌓아 둠' },
    valentine: { name: '밸런타인데이', hat: 'hearts', right: 'choco', note: '하트 머리띠를 하고 초콜릿을 둠' },
    taegeuk: { name: '태극기 다는 날', left: 'flag', note: '태극기를 들고 있음' },
    fools: { name: '만우절', wear: 'disguise', note: '코 안경과 콧수염으로 변장해 다른 사람인 척함' },
    children: { name: '어린이날', hat: 'cap', left: 'balloon', note: '바람개비 모자를 쓰고 풍선을 듦' },
    thanks: { name: '카네이션 다는 날', wear: 'carnation', right: 'pot', note: '가슴에 카네이션을 담' },
    buddha: { name: '부처님오신날', left: 'lantern', note: '연등을 들고 있음' },
    boknal: { name: '복날', hat: 'comb', wear: 'beak', right: 'samgye', note: '닭으로 변장한 채 삼계탕 앞에 있음' },
    chuseok: { name: '추석', hat: 'rabbit', right: 'songpyeon', moon: true, note: '달토끼로 변장하고 송편을 둠' },
    hangeul: { name: '한글날', hat: 'king', wear: 'royal', right: 'scroll', note: '세종대왕으로 변장하고 한글 두루마리를 둠' },
    halloween: { name: '핼러윈', hat: 'witch', right: 'pumpkin', note: '마녀로 변장하고 호박 등을 둠' },
    stick: { name: '막대과자 날', left: 'stick', note: '긴 막대과자를 들고 있음' },
    donji: { name: '동지', right: 'patjuk', yard: 'snowman', note: '일 년 중 밤이 가장 긴 날이라 식탁에 팥죽을 둠. 마당에 눈사람을 세워 둠' },
    christmas: { name: '크리스마스', hat: 'santa', left: 'tree', right: 'gift', note: '산타로 변장하고 트리 옆에 있음' },
  };

  // ---- 달력 (한국 시각 기준) ----
  const DAY = 864e5, KST = 9 * 36e5;
  const noon = (y, m, d) => new Date(Date.UTC(y, m - 1, d, 3)); // 그날 낮 12시(한국)
  const ymd = date => { const k = new Date(+date + KST); return [k.getUTCFullYear(), k.getUTCMonth() + 1, k.getUTCDate()]; };
  const md = date => ymd(date).slice(1).join('/');
  let dangi = null;
  try { dangi = new Intl.DateTimeFormat('en-u-ca-dangi', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Seoul' }); } catch {}
  const lunar = date => {
    if (!dangi || dangi.resolvedOptions().calendar !== 'dangi') return '';
    return dangi.formatToParts(date).filter(p => p.type === 'month' || p.type === 'day').map(p => p.value).join('/');
  };
  // 태양 황경(도). 약식 천문식이라 절입 시각에 수십 분 오차가 있을 수 있습니다.
  const sun = t => {
    const n = t / DAY + 2440587.5 - 2451545, rad = Math.PI / 180, g = (357.528 + 0.9856003 * n) * rad;
    return (((280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) % 360) + 360) % 360;
  };
  // 해의 고도(도). 그 지역의 낮·노을·밤을 정합니다. lat/lon = 위도·경도
  const altitude = (t, lat, lon) => {
    const R = Math.PI / 180, l = sun(t) * R, e = 23.437 * R, n = t / DAY + 2440587.5 - 2451545;
    const dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
    const h = (280.46062 + 360.98564737 * n + lon) * R - ra;
    return Math.asin(Math.sin(lat * R) * Math.sin(dec) + Math.cos(lat * R) * Math.cos(dec) * Math.cos(h)) / R;
  };
  // 황경이 deg에 닿는 날(절기). m/d는 대략의 날짜.
  const term = (y, deg, m, d) => {
    for (let t = +noon(y, m, d) - 5 * DAY; ; t += DAY) {
      const end = sun(t + DAY / 2); // 그날 밤 12시
      if (((end - deg + 540) % 360) - 180 >= 0) return new Date(t);
    }
  };
  const stem = date => (Math.round(+date / DAY - 0.125) + 7) % 10; // 천간 0=갑 … 6=경
  const boknal = y => {
    const geng = from => { let t = +from; while (stem(new Date(t)) !== 6) t += DAY; return t; };
    const first = geng(term(y, 90, 6, 21)), last = geng(term(y, 135, 8, 7));
    return [first + 20 * DAY, first + 30 * DAY, last].map(t => new Date(t));
  };

  function today(date) {
    const [y, m, d] = ymd(date), day = noon(y, m, d), on = `${m}/${d}`;
    const near = l => [-1, 0, 1].some(k => lunar(new Date(+day + k * DAY)) === l); // 연휴 사흘
    const is = (...l) => l.includes(on);
    if (near('1/1')) return 'seollal';
    if (near('8/15')) return 'chuseok';
    if (lunar(day) === '1/15') return 'fullmoon';
    if (lunar(day) === '4/8') return 'buddha';
    if (is('12/31', '1/1')) return 'newyear';
    if (is('2/14')) return 'valentine';
    if (is('3/1', '8/15')) return 'taegeuk';
    if (is('4/1')) return 'fools';
    if (is('5/5')) return 'children';
    if (is('5/8', '5/15')) return 'thanks';
    if (is('10/9')) return 'hangeul';
    if (is('11/11')) return 'stick';
    if (m === 10 && d >= 25) return 'halloween';
    if ((m === 7 || m === 8) && boknal(y).some(b => md(b) === on)) return 'boknal';
    if (m === 12 && md(term(y, 270, 12, 21)) === on) return 'donji';
    if (m === 12 && d >= 18 && d <= 25) return 'christmas';
    return m < 3 || m === 12 ? 'winter' : m < 6 ? 'spring' : m < 9 ? 'summer' : 'autumn';
  }

  // 서울 월평균 기온 평년값(1991~2020, 기상청). 실제 날씨를 모를 때만 씁니다.
  const NORMAL = [-1.9, 0.7, 6.1, 12.6, 18.2, 22.7, 25.3, 26.1, 21.6, 15, 7.5, 0.2];

  // 날짜와 날씨를 옷차림과 창밖 풍경으로. w = {temp, sky, lat, lon} 또는 null(모름)
  function look(date, w, pick) {
    const id = OUTFITS[pick] ? pick : today(date), o = OUTFITS[id], month = ymd(date)[1], mean = NORMAL[month - 1];
    const feel = w ? (w.temp >= 27 ? 'hot' : w.temp <= 9 ? 'cold' : 'mild') : mean >= 25 ? 'hot' : mean <= 9 ? 'cold' : 'mild';
    const sky = w?.sky || '', alt = altitude(+date, w?.lat ?? 37.5, w?.lon ?? 127);
    const phase = alt > 5 ? 'day' : alt > -6 ? 'dusk' : 'night';
    const season = month < 3 || month === 12 ? 'winter' : month < 6 ? 'spring' : month < 9 ? 'summer' : 'autumn', pour = drink(feel, sky, season);
    const extra = [
      feel === 'cold' && !o.wear && '목도리를 두름', feel === 'hot' && '부채질을 하는 중',
      sky === 'rain' && '젖은 우산을 옆에 세워 둠', `사용자와 똑같이 ${DRINK[pour].name}를 한 잔씩 놓고 마심`,
    ].filter(Boolean);
    return {
      id, name: o.name, feel, sky, phase, moon: !!o.moon,
      season,
      hat: o.hat || (feel === 'cold' ? 'beanie' : feel === 'hot' ? 'straw' : ''),
      wear: o.wear || (feel === 'cold' ? 'scarf' : ''),
      left: o.left || '', right: o.right || '', yard: o.yard || (sky === 'snow' ? 'snowman' : ''),
      umbrella: sky === 'rain', prop: feel === 'hot' ? 'fan' : '', cup: pour,
      air: sky === 'rain' || sky === 'snow' ? sky : o.air || '',
      note: [o.note, ...extra].join(', '),
    };
  }

  const g = (cls, art) => `<g class="${cls}">${px(art)}</g>`;
  const box = body => `<svg viewBox="0 -4 64 52" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
  // 식탁 뒤: Clawd와 바닥에 선 것들. 다리는 식탁에 가려집니다.
  const back = k => box(`${px(LEFT[k.left])}${k.umbrella ? px(UMBRELLA) : ''}
<g class="hop">${px('c 22 40 2 4|c 26 40 2 4|c 36 40 2 4|c 40 40 2 4')}
<g class="bob">${g('armL', 'c 16 32 4 4')}${g('armR', 'c 44 32 4 4')}${px('c 20 24 24 16')}
<g class="face"></g>${px(WEAR[k.wear])}${px(HAT[k.hat])}${g('prop ' + k.prop, PROP[k.prop])}${k.feel === 'hot' ? g('sweat', 'b 21 25 1 1|b 20 26 3 2') : ''}
<g class="cup">${px(cup(DRINK[k.cup]))}</g></g></g>`);
  // 식탁 위: 음식·책·잔, 그리고 Clawd가 놓는 돌
  const shade = (x, w) => `<rect fill="#000" opacity=".42" x="${x}" y="43.4" width="${w}" height="1.6"/>`;
  const front = k => box(`<g class="near">${k.right ? shade(47, 18) : ''}${px(RIGHT[k.right])}</g><g class="mug">${shade(8, 11)}${px(mug(DRINK[k.cup]))}</g><g class="stone"></g>`);
  // 내 쪽 식탁에 놓인 잔. 판, 주사위처럼 위에서 내려다본 무광 물건으로 그립니다. 마시면 .in이 작아지며 바닥 쪽으로 내려갑니다.
  const TOPS = {
    cocoa: '<g fill="#f6ebe1" stroke="#d9c3b2" stroke-width=".8"><rect x="31" y="27" width="11" height="10" rx="3.4" transform="rotate(-14 36 32)"/><rect x="46" y="31" width="11" height="10" rx="3.4" transform="rotate(22 51 36)"/><rect x="36" y="40" width="10" height="9" rx="3.2" transform="rotate(8 41 44)"/></g>',
    yuja: '<g fill="none" stroke-linecap="round" stroke-width="3.4"><path d="M31 32q8-6 14 0" stroke="#f6d47a"/><path d="M44 44q8 1 12-6" stroke="#c9821f"/><path d="M33 43q3 4 7 3" stroke="#f6d47a"/></g>',
    green: '', latte: '<path d="M44 49C33 41 31 35 35.5 31.5C39 29 43 31 44 34.5C45 31 49 29 52.5 31.5C57 35 55 41 44 49z" fill="#f3e6d6"/>',
    lemon: '<circle cx="38" cy="40" r="9.4" fill="#f7e27a" stroke="#e3b92e" stroke-width="2"/><path d="M38 32v16M31 36l14 8M45 36l-14 8" stroke="#fff7cf" stroke-width="1.3"/>', coffee: '',
  };
  const ICE = '<g fill="#fff" fill-opacity=".34" stroke="#fff" stroke-opacity=".55"><rect x="43" y="26" width="13" height="12" rx="3" transform="rotate(16 49 32)"/><rect x="28" y="30" width="12" height="11" rx="3" transform="rotate(-20 34 35)"/><rect x="41" y="41" width="12" height="11" rx="3" transform="rotate(-8 47 46)"/></g>';
  const mine = id => {
    const d = DRINK[id], cold = d.cold, wet = `<g class="in"><ellipse cx="44" cy="38" rx="26" ry="21.4" fill="${d.edge}"/><ellipse cx="44" cy="38.6" rx="24.4" ry="19.8" fill="${d.liq}"/><g class="tops">${id === 'lemon' ? ICE + TOPS.lemon : cold ? ICE : TOPS[id]}</g></g>`;
    return `<svg viewBox="0 0 92 88" aria-hidden="true"><defs><linearGradient id="mug"><stop stop-color="#d7d5d1"/><stop offset=".45" stop-color="#f1f0ed"/><stop offset="1" stop-color="#bcb9b4"/></linearGradient><linearGradient id="deep" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#a9a6a1"/><stop offset="1" stop-color="#e2e0dc"/></linearGradient><clipPath id="well"><ellipse cx="44" cy="38" rx="26.4" ry="21.8"/></clipPath></defs>
<ellipse cx="50" cy="${cold ? 66 : 64}" rx="33" ry="19" fill="#000" opacity=".34" style="filter:blur(4px)"/>
${cold ? `<path d="M13.5 38V55C15 71 29 78 44 78S73 71 74.5 55V38z" fill="${d.liq}" opacity=".62"/><path d="M13.5 38V55C15 71 29 78 44 78S73 71 74.5 55V38" fill="#fff" fill-opacity=".14" stroke="#fff" stroke-opacity=".5" stroke-width="1.4"/><path d="M20 52C22 62 27 67 34 70" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2.4" stroke-linecap="round"/>`
    : `<path d="M71 40C88 37 91 47 87 55C83 63 73 64 67 61" fill="none" stroke="#b5b2ad" stroke-width="8" stroke-linecap="round"/><path d="M71 38.5C88 35.5 90 45 86 53C82 60 73 61 67 58.5" fill="none" stroke="#efeeeb" stroke-width="6" stroke-linecap="round"/><path d="M13 38C13 60 18 76 44 76S75 60 75 38z" fill="url(#mug)"/>`}
<ellipse cx="44" cy="38" rx="31" ry="25.6" fill="${cold ? 'rgb(255 255 255/.34)' : '#fbfaf8'}"/><ellipse cx="44" cy="38" rx="26.4" ry="21.8" fill="${cold ? 'rgb(28 28 30/.5)' : 'url(#deep)'}"/><g clip-path="url(#well)">${wet}</g>
${cold ? '<ellipse cx="44" cy="38" rx="31" ry="25.6" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.2"/><path d="M50 41L68 9" stroke="#0f0f11" stroke-width="5.4" stroke-linecap="round"/><path d="M49.5 39.5L66.5 9.3" stroke="#4b4b50" stroke-width="1.3" stroke-linecap="round"/>' : '<g class="steam" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"><path d="M36 30q-6-7 0-13t0-13"/><path d="M52 27q-6-7 0-13t0-11"/></g>'}</svg>`;
  };
  const yard = k => px(YARD[k.yard]);
  const face = f => { const [eyes, rest] = FACES[f] || FACES.calm; return `<g class="eyes">${px(eyes)}</g>${px(rest)}`; };
  const stone = side => px(side === 'koma' ? 'k 10 16 10 6|k 11 22 8 2|k 13 24 4 2|w 13 18 4 3' : side === 1 ? 'k 12 17 6 8|k 11 18 8 6|g 13 18 3 1' : 'm 12 16 6 10|m 10 18 10 6|w 12 17 6 8|w 11 18 8 6');

  return { today, look, back, front, mine, yard, face, stone, altitude, boknal, term, lunar, md, noon, OUTFITS, FACES: Object.keys(FACES), NORMAL, DRINK };
})();
if (typeof module !== 'undefined') module.exports = Clawd;
