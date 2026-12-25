// 세션 연주자: 드러머, 베이시스트, 건반 연주자. 정해진 규칙과 씨앗(seed)으로 음을 만든다.
// 같은 설정이면 늘 같은 연주가 나오므로 저장본에는 설정만 남는다. 'MIDI로 바꾸기'를 하면 음이 되어 하나씩 고칠 수 있다.
//
// 무늬는 한 마디를 16칸으로 적는다. x 세게, o 보통, g 아주 여리게, . 쉼

import { rng } from '../engine/dsp.js';
import { chordAt, voice, CHORDS, SCALES } from './theory.js';

const D = (name, kit, o) => ({ name, kit, sw: 0, ...o });
export const DRUM_STYLES = {
  pop: D('팝', '단단한 팝 키트', { k: ['x.......x.......', 'x.......x.x.....', 'x..x....x.x..o..'], s: '....x.......x...', h: ['x...x...x...x...', 'x.o.x.o.x.o.x.o.', 'xgogxgogxgogxgog'] }),
  rock: D('록', '파워 록 키트', { k: ['x.......x.......', 'x.....x.x.......', 'x..x..x.x.x...o.'], s: '....x.......x...', h: ['x...x...x...x...', 'x.x.x.x.x.x.x.x.', 'x.x.x.x.x.xox.xo'] }),
  ballad: D('발라드', '스튜디오 키트', { k: ['x...............', 'x.......o.......', 'x.......o.o.....'], s: '........x.......', h: ['x...o...x...o...', 'x.o.x.o.x.o.x.o.', 'xgogogogxgogogog'], rim: true }),
  funk: D('펑크', '스튜디오 키트', { k: ['x.....x...x.....', 'x..x..x...x..x..', 'x..x..x..xx..x.o'], s: '....x..g.g..x..g', h: ['x.x.x.x.x.x.x.x.', 'xoxoxoxoxoxoxoxo', 'xoxoxoxoxoxoxoxo'], open: 14 }),
  boombap: D('붐뱁 힙합', '로파이 키트', { sw: 34, k: ['x.......x.......', 'x..x....x.o.....', 'x..x...ox.x..o..'], s: '....x.......x...', h: ['x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.x.xo', 'x.xox.x.x.xox.xo'] }),
  trap: D('트랩', '트랩 킷', { k: ['x.........x.....', 'x..x......x.....', 'x..x..x...x..x..'], s: '........x.......', h: ['x.x.x.x.x.x.x.x.', 'xoxoxoxoxoxoxoxo', 'xoxoxoxoxoxoxoxo'], roll: true, clap: true }),
  house: D('하우스', '하우스 킷', { k: ['x...x...x...x...', 'x...x...x...x...', 'x...x...x...x..o'], s: '....x.......x...', h: ['..x...x...x...x.', '..x.o.x...x.o.x.', 'g.xog.xog.xog.xo'], openAll: true, clap: true }),
  techno: D('테크노', '펀치 909', { k: ['x...x...x...x...', 'x...x...x...x...', 'x...x...x...x.o.'], s: '....o.......o...', h: ['..x...x...x...x.', 'o.x.o.x.o.x.o.x.', 'oxxooxxooxxooxxo'], clap: true }),
  disco: D('디스코', '스튜디오 키트', { k: ['x...x...x...x...', 'x...x...x...x...', 'x...x...x..xx...'], s: '....x.......x...', h: ['..x...x...x...x.', 'xoxoxoxoxoxoxoxo', 'xoxoxoxoxoxoxoxo'], openOff: true }),
  rnb: D('R&B', '딥 808', { sw: 22, k: ['x......x........', 'x..x...x..o.....', 'x..x...x.ox..o..'], s: '....x.......x...', h: ['x...x...x...x...', 'x.x.x.x.x.x.x.x.', 'xoxxxoxoxxxoxoxx'], clap: true }),
  lofi: D('로파이', '로파이 키트', { sw: 42, k: ['x.......x.......', 'x.....o.x.......', 'x..o..o.x.o.....'], s: '....x.......x...', h: ['x...x...x...x...', 'x.o.x.o.x.o.x.o.', 'x.oox.o.x.oox.o.'] }),
  jazz: D('재즈 스윙', '재즈 키트', { sw: 66, k: ['o...............', 'o.........g.....', 'o..g......g...g.'], s: '................', gs: '...g....g.....g.', h: ['x...x.o.x...x.o.', 'x...x.o.x...x.o.', 'x...x.o.x.o.x.o.'], ride: true, pedal: true }),
  bossa: D('보사노바', '브러시 키트', { k: ['x.....ox......o.', 'x.....ox......o.', 'x.....ox..o...o.'], s: 'x..x..x...x..x..', h: ['x.x.x.x.x.x.x.x.', 'xoxoxoxoxoxoxoxo', 'xoxoxoxoxoxoxoxo'], rim: true }),
  reggae: D('레게', '룸 키트', { sw: 20, k: ['........x.......', '........x.......', '........x.....o.'], s: '........x.......', h: ['....x.......x...', '..x.x.x...x.x.x.', '..xox.xo..xox.xo'], rim: true }),
  march: D('영화·관현악', '관현악 타악', { k: ['x...............', 'x.......x.......', 'x..x..x.x..x..x.'], s: '................', h: ['................', '................', '................'], toms: ['x...............', 'x...o.o.x...o.o.', 'x.o.o.x.o.o.x.oo'] }),
};
const VEL = { x: 1, o: .74, g: .34 };
const KICK = 36, SNARE = 38, RIM = 37, CLAP = 39, CH = 42, PD = 44, OH = 46, CR = 49, RD = 51, SH = 70, TA = 54;
export const DRUM_DEF = { style: 'pop', cx: 40, ld: 62, fill: 35, sw: null, hat: 'auto', hum: 25, seed: 1, k: true, s: true, h: true, c: true, t: true, perc: 'none' };
export function drums(q, len, bar) {
  q = { ...DRUM_DEF, ...q }; const S = DRUM_STYLES[q.style] || DRUM_STYLES.pop, out = [], n16 = Math.max(4, Math.round(bar * 4)), lv = q.cx < 30 ? 0 : q.cx < 68 ? 1 : 2, loud = .5 + q.ld / 100 * .62, sw = (q.sw ?? S.sw) / 100 * .167, bars = Math.ceil(len / bar - 1e-6), hatP = q.hat === 'auto' ? (S.ride ? RD : CH) : { closed: CH, open: OH, ride: RD, shaker: SH, none: 0 }[q.hat];
  for (let b = 0; b < bars; b++) {
    const r = rng(q.seed * 131 + b * 17 + 3), last = b === bars - 1 || b % 4 === 3, big = b % 8 === 7 || b === bars - 1, fill = q.fill > 4 && last && r() * 100 < q.fill * (big ? 2.4 : 1.1) && bars > 1, fl = fill ? (big && q.fill > 45 ? 8 : 4) : 0, from = n16 - fl, bv = [0, 1, 2, 3].includes(b % 4) ? r() : 0;
    const put = (i, p, v, l = .2) => { const t = b * bar + i * .25 + (i % 2 ? sw : 0) + (r() - .5) * q.hum / 100 * .035; if (t < len) out.push({ b: Math.max(0, t), l, p, v: Math.max(4, Math.min(127, Math.round(v * loud * 104 * (1 + (r() - .5) * q.hum / 100 * .28)))) }); };
    for (let i = 0; i < n16; i++) {
      const j = i % 16, inF = i >= from; if (q.k && !inF) { const c = S.k[lv][j]; if (c !== '.') put(i, KICK, VEL[c]); else if (q.cx > 55 && b % 2 && i % 2 === 0 && i > 8 && r() * 100 < (q.cx - 50) * .5) put(i, KICK, .62); }
      if (q.s && !inF) { const c = S.s[j], gh = S.gs?.[j]; if (c && c !== '.') put(i, S.rim && q.ld < 70 ? RIM : S.clap ? CLAP : SNARE, VEL[c]); if (c && c !== '.' && S.clap && q.ld > 60) put(i, SNARE, VEL[c] * .7); if (gh && gh !== '.') { if (r() * 100 < 40 + q.cx * .5) put(i, SNARE, .36); } else if (q.cx > 60 && !S.clap && (!c || c === '.') && r() * 100 < (q.cx - 58) * .55) put(i, SNARE, .24 + r() * .14); }
      if (q.h && hatP && !(inF && fl > 4)) { const c = S.h[lv][j]; if (c !== '.') { const on = S.openAll || (S.openOff && j % 4 === 2) || (S.open === j) || (hatP === CH && lv === 2 && j === 14 && b % 2 === 1); put(i, on && hatP === CH ? OH : hatP, VEL[c] * (hatP === RD ? .82 : .78) * (j % 4 === 0 ? 1 : .88)); if (S.roll && lv && r() * 100 < q.cx * .22 && i % 2 === 0) { const m = r() < .5 ? 3 : 2; for (let k = 1; k < m; k++) put(i + k / m * (r() < .5 ? 1 : 2) , hatP, VEL[c] * .5); } } }
      if (S.pedal && q.h && (i % 8 === 4)) put(i, PD, .55); if (S.toms && q.t && !inF) { const c = S.toms[lv][j]; if (c !== '.') put(i, i % 4 === 0 ? 41 : 45, VEL[c]); }
      if (q.perc !== 'none') { const p = { shaker: SH, tamb: TA, conga: 63, bell: 56 }[q.perc]; if (q.perc === 'shaker' ? i % 2 === 0 || q.cx > 50 : q.perc === 'tamb' ? j % 8 === 4 || (q.cx > 50 && i % 2 === 0) : q.perc === 'conga' ? 'x..x..x...x.x...'[j] === 'x' : i % 4 === 0) put(i, p, i % 4 === 0 ? .62 : .42); }
      if (inF) { const x = (i - from) / fl, snr = SNARE; if (S.clap || S.toms) { if (q.s && (i % 2 === 0 || r() < .5)) put(i, S.toms ? 41 : snr, .5 + x * .5); } else if (q.t && x >= .4 && fl > 4) put(i, x < .6 ? 48 : x < .8 ? 45 : 41, .78 + x * .2); else if (q.s && (i % 2 === 0 || r() * 100 < 30 + q.cx * .6)) put(i, fl === 4 && q.t && i - from >= 2 ? (i - from === 2 ? 48 : 41) : snr, .62 + x * .36); }
    }
    if (q.c && !S.ride && (b === 0 ? q.ld > 40 : b % 8 === 0 || (b % 4 === 0 && q.ld > 78 && bv > .5))) put(0, CR, .82, 1);
  } return tidy(out);
}
const tidy = N => { N.sort((a, b) => a.b - b.b || a.p - b.p); const o = []; for (const n of N) { const p = o.findLast(x => x.p === n.p); if (p && n.b - p.b < .03) { p.v = Math.max(p.v, n.v); continue; } o.push(n); } return o; };

/* ── 베이스 ── 1 으뜸음, 5 다섯째, 3 셋째, 7 일곱째, 8 옥타브 위, a 다음 화음으로 다가가기, - 이어짐 */
const B = (name, patch, pats, o = {}) => ({ name, patch, pats, sw: 0, ...o });
export const BASS_STYLES = {
  pop: B('팝', '핑거 베이스', ['1-------1-------', '1-----1-1-----5.', '1-.1--1-1-.5--8.']), eight: B('8분 연타', '피크 베이스', ['1-1-1-1-1-1-1-1-', '1-1-1-1-1-1-1-5-', '1-1-1-1-1-3-5-a-']),
  long: B('긴 음', '핑거 베이스', ['1---------------', '1-----------5---', '1-------5---a---']), funk: B('펑크', '슬랩 베이스', ['1..1....1..8....', '1..1..8.1..5..7.', '1..18.1..7.5.8.a']),
  octave: B('디스코 옥타브', '피크 베이스', ['1.8.1.8.1.8.1.8.', '1.8.1.8.1.8.5.8.', '118.118.118.5.a.']), house: B('하우스 엇박', '톱니 베이스', ['..1...1...1...1.', '..1...1...1..81.', '..11..1..11..81.']),
  walk: B('재즈 워킹', '업라이트 베이스', ['walk'], { sw: 60 }), boom: B('붐뱁', '업라이트 베이스', ['1-----..1-......', '1-----.51-....8.', '1--.5-.81-..7-5.'], { sw: 30 }), reggae: B('레게', '핑거 베이스', ['....1-.1--..5-..', '..1-1-.1--.35-..', '..1-1-.1-.35-7-.'], { sw: 18 }),
  trap: B('808', '808 베이스', ['1---------------', '1-----1---------', '1--.1---..1-..8-']), acid: B('애시드 16분', '애시드', ['1.1.1.1.1.1.1.1.', '1.18.1.1.18.1.5.', '1181.1181.5181.7']), bossa: B('보사', '업라이트 베이스', ['1-----5-1-----5-', '1-----5-5-----1-', '1--.--5-5--.--a-']),
};
export const BASS_DEF = { style: 'pop', cx: 40, ld: 65, sw: null, hum: 20, len: 80, oct: 0, seed: 1 };
const lowRoot = c => { let p = (c.bass ?? c.root) + 24; while (p < 28) p += 12; while (p > 40) p -= 12; return p; };
export function bass(q, len, bar, ctx) {
  q = { ...BASS_DEF, ...q }; const S = BASS_STYLES[q.style] || BASS_STYLES.pop, out = [], n16 = Math.round(bar * 4), sw = (q.sw ?? S.sw) / 100 * .167, lv = Math.min(S.pats.length - 1, q.cx < 30 ? 0 : q.cx < 68 ? 1 : 2), r = rng(q.seed * 77 + 5), at = t => chordAt(ctx.chords, ctx.b + t, ctx.key), bars = Math.ceil(len / bar - 1e-6), v0 = 52 + q.ld * .62, put = (t, l, p, v = 1) => { if (t < len) out.push({ b: Math.max(0, t + (r() - .5) * q.hum / 100 * .03), l: Math.max(.08, Math.min(l * q.len / 100, len - t)), p: Math.max(12, Math.min(72, p + q.oct * 12)), v: Math.round(Math.min(127, v0 * v * (1 + (r() - .5) * q.hum / 100 * .22))) }); };
  if (S.pats[0] === 'walk') { let last = null; for (let t = 0; t < len; t += 1) { const c = at(t), nx = at(t + 1), root = lowRoot(c), iv = CHORDS[c.type][1], ch = t % bar < .01 || !same(c, at(t - .5)); let p; if (ch || last == null) p = root; else if (!same(c, nx) || Math.abs((t + 1) % bar) < .01) { const g = lowRoot(nx); p = g + (r() < .5 ? -1 : r() < .6 ? 1 : 7); if (Math.abs(p - last) > 9) p = g - 1; } else { const T = [...iv.map(i => root + i), ...iv.map(i => root + i - 12), root + 2, root + 9]; T.sort((a, b) => Math.abs(a - last - 3) - Math.abs(b - last - 3)); p = T.filter(x => x !== last && x > 24)[Math.floor(r() * 3)] || root; } put(t, .92, p, t % 2 === 1 ? 1.05 : .95); if (q.cx > 55 && r() * 100 < q.cx * .3) put(t + .66, .25, p, .6); last = p; } return out; }
  for (let b = 0; b < bars; b++) { const pat = S.pats[lv]; for (let i = 0; i < n16; i++) { const c = pat[i % pat.length]; if (c === '.' || c === '-') continue; const t = b * bar + i * .25; let l = 1; while (i + l < n16 && pat[(i + l) % pat.length] === '-') l++; const ch = at(t), root = lowRoot(ch), iv = CHORDS[ch.type][1], nx = at(b * bar + bar); let p = { 1: root, 5: root + (iv[2] ?? 7), 3: root + (iv[1] ?? 4), 7: root + (iv[3] ?? 10), 8: root + 12, a: lowRoot(nx) + (r() < .6 ? -1 : 2) }[c]; if (c === '5' && p > 43) p -= 12; put(t + (i % 2 ? sw : 0), l * .25, p, i % 8 === 0 ? 1.06 : .94); if (l >= 8 && t + l * .25 < len) { const mid = at(t + l * .125 + .01); if (!same(mid, ch)) { const o = out.at(-1), h = l * .125; o.l = h * q.len / 100; put(t + h, h, lowRoot(mid)); } } } } return out;
}
const same = (a, b) => a && b && a.root === b.root && a.type === b.type && a.bass === b.bass;

/* ── 건반 ── C 세게 짚기, c 여리게, 1~8 분산화음의 몇째 음, L 왼손 뿌리음, l 왼손 옥타브, - 이어짐 */
const K = (name, patch, pats, o = {}) => ({ name, patch, pats, sw: 0, ...o });
export const KEYS_STYLES = {
  block: K('화음 길게', '스튜디오 그랜드', [['C---------------'], ['C-------c-------'], ['C-------c---c---']]), pop: K('팝 8분', '밝은 그랜드', [['C---c---C---c---'], ['C-c-c-c-C-c-c-c-'], ['C-c-c-C-c-c-C-c-']], { lh: 'L-------L-------' }), ballad: K('발라드', '스튜디오 그랜드', [['1---2---3---2---'], ['1-2-3-4-3-2-3-2-'], ['1-2-3-4-5-4-3-2-']], { lh: 'L-------l-------', wide: true }),
  arp: K('분산화음', '짧은 플럭', [['1-2-3-2-1-2-3-2-'], ['1-2-3-4-1-2-3-4-'], ['12341234' + '12341234']]), arp16: K('위로 달리기', '크리스털 EP', [['1-2-3-4-5-4-3-2-'], ['1234543212345432'], ['1235432512354325']]), house: K('하우스 스탭', '댄스 코드', [['..C...C...C...C.'], ['C..C..C...C..C..'], ['C..C..C..C.C..C.']], { short: true }),
  jazz: K('재즈 컴핑', '빈티지 틴', [['C-----c.........'], ['..C.....C-......'], ['C..c....C-..c...']], { sw: 55, rand: true }), strum: K('스트로크', '스틸 기타', [['C-------C---c---'], ['C---C-c---c-C-c-'], ['C-c-C-cc--c-C-cc']], { strum: true, six: true }), reggae: K('레게 엇박', '클린 일렉', [['....C.......C...'], ['..C...C...C...C.'], ['..Cc..C...Cc..C.']], { short: true, sw: 16 }),
  pad: K('패드', '따뜻한 패드', [['C---------------'], ['C---------------'], ['C---------------']], { hold: true }), strings: K('현악 받치기', '현악 합주', [['C---------------'], ['C-------c-------'], ['C-------c---c---']], { hold: true, wide: true }), sync: K('당김음', '폴리 신스', [['C-----C---------'], ['C--c--C---c-----'], ['C--c--C-c-C--c--']]),
};
export const KEYS_DEF = { style: 'block', cx: 40, ld: 60, sw: null, hum: 20, len: 95, oct: 0, left: true, seed: 1, voices: 4 };
export function keys(q, len, bar, ctx) {
  q = { ...KEYS_DEF, ...q }; const S = KEYS_STYLES[q.style] || KEYS_STYLES.block, out = [], n16 = Math.round(bar * 4), sw = (q.sw ?? S.sw) / 100 * .167, lv = q.cx < 30 ? 0 : q.cx < 68 ? 1 : 2, r = rng(q.seed * 53 + 9), bars = Math.ceil(len / bar - 1e-6), at = t => chordAt(ctx.chords, ctx.b + t, ctx.key), v0 = 44 + q.ld * .66, vo = new Map(); let prev = null; const vc = c => { const k = c.root + c.type + (c.bass ?? ''); if (!vo.has(k)) { let v = voice(c, prev, 55, 76, q.voices); if (S.six) { const g = []; let x = (c.bass ?? c.root) + 36; while (x < 40) x += 12; g.push(x); const iv = CHORDS[c.type][1].map(i => (c.root + i) % 12); for (let p = x + 1; g.length < 6 && p < 78; p++) if (iv.includes(p % 12) && p - g.at(-1) >= 3) g.push(p); v = g; } vo.set(k, v); } return prev = vo.get(k); };
  const put = (t, l, p, v) => { if (t < len - .01) out.push({ b: Math.max(0, t + (r() - .5) * q.hum / 100 * .025), l: Math.max(.06, Math.min(l * q.len / 100, len - t)), p: Math.max(12, Math.min(108, p + q.oct * 12)), v: Math.max(8, Math.min(127, Math.round(v0 * v * (1 + (r() - .5) * q.hum / 100 * .2)))) }); };
  // 화음이 바뀌는 자리에서는 이어지는 음도 새로 짚는다
  for (let b = 0; b < bars; b++) { const V = S.pats[lv], pat = S.rand && r() < .4 ? S.pats[Math.floor(r() * 3)][0] : V[0]; for (let i = 0; i < n16; i++) { const c = pat[i % pat.length], t = b * bar + i * .25, chg = !same(at(t), at(t - .25)) && i > 0 && c === '-'; if (c === '.' || (c === '-' && !chg)) continue; let l = 1; while (i + l < n16 && pat[(i + l) % pat.length] === '-' && same(at(t), at(t + l * .25))) l++; const ch = at(t), v = vc(ch), tt = t + (i % 2 ? sw : 0), d = l * .25; if (c >= '1' && c <= '8') { const k = +c - 1, m = v.length; put(tt, S.wide ? Math.max(d, .9) : d * .95, v[k % m] + 12 * Math.floor(k / m), i % 4 === 0 ? 1 : .84); } else { const st = c === 'c' ? .78 : 1, up = S.strum && i % 4 !== 0; (up ? [...v].reverse().slice(0, 4) : v).forEach((p, k) => put(tt + (S.strum ? k * .011 : 0), S.short ? .2 : d, p, st)); if (S.wide && !S.lh) put(tt, d, v[0] - 12, .8); } }
    if (S.lh && q.left) for (let i = 0; i < n16; i++) { const c = S.lh[i % 16]; if (c !== 'L' && c !== 'l') continue; let l = 1; while (i + l < n16 && S.lh[(i + l) % 16] === '-') l++; const t = b * bar + i * .25, ch = at(t), p = lowRoot(ch) + 12; put(t, l * .25, c === 'l' ? p + (CHORDS[ch.type][1][2] ?? 7) : p, .85); if (c === 'L' && q.cx > 40) put(t, l * .25, p - 12, .7); } }
  if (S.hold) { out.sort((a, b) => a.p - b.p || a.b - b.b); const o = []; for (const n of out) { const p = o.at(-1); if (p && p.p === n.p && n.b - (p.b + p.l) < .2) p.l = n.b + n.l - p.b; else o.push({ ...n }); } return o.sort((a, b) => a.b - b.b); } return out;
}

export const PLAYERS = { drums: { name: '드러머', styles: DRUM_STYLES, def: DRUM_DEF, run: drums }, bass: { name: '베이시스트', styles: BASS_STYLES, def: BASS_DEF, run: bass }, keys: { name: '건반 연주자', styles: KEYS_STYLES, def: KEYS_DEF, run: keys } };
export const playerPatch = q => { const s = PLAYERS[q.role]?.styles[q.style]; return s?.kit || s?.patch; };

/* ── 멜로디 무늬 ── 음계의 몇째 음인지로 적는다(0이 으뜸음, 7이 한 옥타브 위). 빈칸은 쉼, -는 이어짐 */
export function melody(text, key, base = 60, step = .5, vel = 92) { const S = SCALES[key.scale]?.[1] || SCALES.major[1], n = S.length, out = []; let t = 0; for (const w of text.trim().split(/\s+/)) { if (w === '-') { if (out.length) out.at(-1).l += step; } else if (w !== '.') { const d = parseInt(w), o = Math.floor(d / n), p = base + key.root + S[((d % n) + n) % n] + 12 * o; out.push({ b: t, l: step * .95, p, v: vel - (Math.round(t / step) % 2) * 10 }); } t += step; } return out; }
