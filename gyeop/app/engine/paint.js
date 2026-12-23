// 붓 엔진. 한 번의 붓질(stroke) 동안 찍은 자국의 진하기를 따로 모아 두었다가
// 원본 타일 위에 한 번에 합친다. 그래서 불투명도 50%로 같은 곳을 겹쳐 칠해도 50%를 넘지 않는다.

import { TS, RasterEdit, keyOf, unionRect } from './tiles.js';
import { blendRGB } from './blend.js';

export const BRUSH_DEFAULT = {
  size: 40, hard: .8, op: 1, flow: 1, spacing: .12, angle: 0, round: 1, smooth: .2,
  tip: 'round', scatter: 0, sizeJitter: 0, angleJitter: 0, opJitter: 0,
  pSize: true, pOp: false, mode: 'normal',
};

/* ---------- 붓 끝 모양: 전부 계산으로 만든다 ---------- */
const N = 96;
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
const tips = {
  chalk: r => (x, y, d) => d > 1 ? 0 : Math.max(0, Math.min(1, (1.15 - d) * 2)) * (r() < .62 - d * .18 ? 1 : .08),
  spray: r => (x, y, d) => d > 1 ? 0 : r() < .22 * (1 - d * d) ? 1 : 0,
  bristle: r => { const line = Array.from({ length: N }, () => r() < .55 ? .35 + r() * .65 : 0); return (x, y, d) => d > 1 ? 0 : line[Math.round((y + 1) / 2 * (N - 1))] * Math.min(1, (1 - d) * 4); },
  square: () => (x, y) => Math.max(Math.abs(x), Math.abs(y)) > .98 ? 0 : 1,
  star: () => (x, y, d) => { const a = Math.atan2(y, x), k = .55 + .45 * Math.cos(a * 5); return d < k * .95 ? 1 : 0; },
  leaf: () => (x, y) => Math.abs(y) < .42 * (1 - x * x) && Math.abs(y) > .025 ? 1 : 0,
  cloud: r => { const b = Array.from({ length: 14 }, () => [r() * 1.3 - .65, r() * 1.1 - .55, .2 + r() * .3]); return (x, y) => { let v = 0; for (const [a, c, s] of b) v = Math.max(v, 1 - Math.hypot(x - a, y - c) / s); return Math.max(0, Math.min(1, v * 1.4)); }; },
};
export const TIPS = [['round', '둥근 붓'], ['chalk', '분필'], ['bristle', '강모'], ['spray', '스프레이'], ['cloud', '구름'], ['square', '사각'], ['star', '별'], ['leaf', '잎']];
const tipCache = new Map();
export function tipBitmap(name) {
  let t = tipCache.get(name);
  if (!t) {
    const f = tips[name](rng(name.length * 7919 + 13));
    t = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = (x + .5) / N * 2 - 1, v = (y + .5) / N * 2 - 1; t[y * N + x] = f(u, v, Math.hypot(u, v)); }
    tipCache.set(name, t);
  }
  return t;
}
export function addTip(name, w, h, alpha) {  // 불러온 붓 모양(정사각형으로 맞춘다)
  const t = new Float32Array(N * N), m = Math.max(w, h);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const sx = Math.floor((x + .5) / N * m - (m - w) / 2), sy = Math.floor((y + .5) / N * m - (m - h) / 2);
    t[y * N + x] = sx >= 0 && sy >= 0 && sx < w && sy < h ? alpha[sy * w + sx] / 255 : 0;
  }
  tipCache.set(name, t);
}

/* ---------- 붓질 ---------- */
/**
 * kind: paint | erase | clone | history | dodge | burn | sponge | blur | sharpen | tint
 * base: 고칠 Raster, ox/oy: 그 레이어의 위치(문서 좌표)
 */
export class Stroke {
  constructor(o) {
    Object.assign(this, { kind: 'paint', color: [0, 0, 0], ox: 0, oy: 0, sel: null, lockAlpha: false, pencil: false, amount: .5, range: 'mid', symmetry: null }, o);
    this.b = { ...BRUSH_DEFAULT, ...o.brush };
    this.edit = new RasterEdit(o.base);
    this.edit.r.live = true;
    this.cov = new Map();
    this.pend = new Map();              // 이번에 다시 합쳐야 할 타일 안 범위
    this.area = null; this.left = 0; this.rand = rng(o.seed || (Date.now() & 0xffffff) + 1);
    this.selCache = new Map(); this.auxCache = new Map();
    this.max = this.kind === 'paint' || this.kind === 'erase' ? 1 : 1;
  }

  start(x, y, p = 1) { this.x = this.sx = x; this.y = this.sy = y; this.p = p; this.dab(x, y, p); this.left = this.step(p); return this.flush(); }

  step(p) { const s = this.b.size * (this.b.pSize ? Math.max(.08, p) : 1); return Math.max(.6, s * Math.max(.02, this.b.spacing) * Math.max(.25, this.b.round)); }

  /** 마우스가 (x,y)로 움직였다. 간격마다 자국을 찍고, 바뀐 문서 영역을 돌려준다 */
  to(x, y, p = 1, raw = false) {
    if (!raw && this.b.smooth > 0) {     // 손떨림 줄이기: 목표 지점을 조금씩 따라간다
      const k = 1 - this.b.smooth * .92;
      x = this.sx += (x - this.sx) * k; y = this.sy += (y - this.sy) * k;
    }
    const dx = x - this.x, dy = y - this.y, len = Math.hypot(dx, dy);
    if (!len) return null;
    let at = this.left;
    const p0 = this.p;
    while (at <= len) {
      const t = at / len, q = p0 + (p - p0) * t;
      this.dir = Math.atan2(dy, dx);
      this.dab(this.x + dx * t, this.y + dy * t, q);
      at += this.step(q);
    }
    this.left = at - len; this.x = x; this.y = y; this.p = p;
    return this.flush();
  }

  dab(x, y, p) {
    this.stamp(x, y, p);
    const s = this.symmetry;            // 대칭 그리기
    if (s) {
      if (s.x != null) this.stamp(2 * s.x - x, y, p);
      if (s.y != null) this.stamp(x, 2 * s.y - y, p);
      if (s.x != null && s.y != null) this.stamp(2 * s.x - x, 2 * s.y - y, p);
    }
  }

  stamp(cx, cy, p) {
    const b = this.b, R = this.rand;
    let r = b.size / 2 * (b.pSize ? Math.max(.04, p) : 1);
    if (b.sizeJitter) r *= 1 - b.sizeJitter * R();
    if (b.scatter) { const a = R() * 6.2832, d = b.scatter * b.size * R(); cx += Math.cos(a) * d; cy += Math.sin(a) * d; }
    let flow = b.flow * (b.pOp ? p : 1);
    if (b.opJitter) flow *= 1 - b.opJitter * R();
    let ang = b.angle * Math.PI / 180;
    if (b.angleJitter) ang += (R() - .5) * 6.2832 * b.angleJitter;
    cx -= this.ox; cy -= this.oy;
    r = Math.max(.35, r);
    const ca = Math.cos(ang), sa = Math.sin(ang), inv = 1 / Math.max(.05, b.round), pad = r + 1.5;
    const x0 = Math.floor(cx - pad), y0 = Math.floor(cy - pad), x1 = Math.ceil(cx + pad), y1 = Math.ceil(cy + pad);
    const h = this.pencil ? 1 : Math.min(.999, Math.max(0, b.hard)), tip = b.tip !== 'round' ? tipBitmap(b.tip) : null;
    const plain = b.round === 1 && !tip, r2out = (r + 1) * (r + 1), span = 1 / (1 - h || 1e-3), pencil = this.pencil;
    const tx0 = Math.floor(x0 / TS), ty0 = Math.floor(y0 / TS), tx1 = Math.floor(x1 / TS), ty1 = Math.floor(y1 / TS);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const bx = tx * TS, by = ty * TS;
      const ax = Math.max(x0, bx), ay = Math.max(y0, by), ex = Math.min(x1, bx + TS - 1), ey = Math.min(y1, by + TS - 1);
      if (ax > ex || ay > ey || !this.inRoom(bx + this.ox, by + this.oy)) continue;
      const k = keyOf(tx, ty);
      let c = this.cov.get(k); if (!c) this.cov.set(k, c = new Float32Array(TS * TS));
      for (let y = ay; y <= ey; y++) {
        const dy = y + .5 - cy; let i = (y - by) * TS + (ax - bx);
        for (let x = ax; x <= ex; x++, i++) {
          const dx = x + .5 - cx; let a;
          if (plain) {
            const d2 = dx * dx + dy * dy;
            if (d2 >= r2out) continue;
            const d = Math.sqrt(d2), n = d / r;
            a = r - d; if (a > 1) a = 1; else if (a <= 0) continue;
            if (n > h) { const t = (n - h) * span; if (t >= 1) a = Math.min(a, .02); else a *= 1 - t * t * (3 - 2 * t); }
          } else {
            const u = (dx * ca + dy * sa) / r, v = (dy * ca - dx * sa) / r * inv;
            if (tip) {
              if (u <= -1 || v <= -1 || u >= 1 || v >= 1) continue;
              const fx = (u + 1) / 2 * N - .5, fy = (v + 1) / 2 * N - .5, ix = Math.max(0, Math.min(N - 2, Math.floor(fx))), iy = Math.max(0, Math.min(N - 2, Math.floor(fy)));
              const gx = Math.max(0, Math.min(1, fx - ix)), gy = Math.max(0, Math.min(1, fy - iy)), j = iy * N + ix;
              a = (tip[j] * (1 - gx) + tip[j + 1] * gx) * (1 - gy) + (tip[j + N] * (1 - gx) + tip[j + N + 1] * gx) * gy;
            } else {
              const n = Math.hypot(u, v); a = (1 - n) * r; if (a > 1) a = 1; else if (a <= 0) continue;
              if (n > h) { const t = (n - h) * span; if (t >= 1) a = Math.min(a, .02); else a *= 1 - t * t * (3 - 2 * t); }
            }
          }
          if (pencil) { if (a >= .5) c[i] = Math.max(c[i], flow); } else c[i] += a * flow * (1 - c[i]);
        }
      }
      const q = this.pend.get(k);
      if (q) { q[0] = Math.min(q[0], ax - bx); q[1] = Math.min(q[1], ay - by); q[2] = Math.max(q[2], ex - bx); q[3] = Math.max(q[3], ey - by); }
      else this.pend.set(k, [ax - bx, ay - by, ex - bx, ey - by, tx, ty]);
    }
  }

  /** 캔버스 밖 타일에는 칠하지 않는다 */
  inRoom(x, y) { const m = this.room; return !m || (x < m.w && y < m.h && x + TS > 0 && y + TS > 0); }

  selTile(k, tx, ty) {
    if (!this.sel) return null;
    let s = this.selCache.get(k);
    if (!s) { s = this.sel.r.read(tx * TS + this.ox, ty * TS + this.oy, TS, TS); this.selCache.set(k, s); }
    return s;
  }
  auxTile(k, tx, ty) {                   // 복제 도장·기록 붓이 가져올 그림, 흐림 붓의 흐린 그림
    let a = this.auxCache.get(k);
    if (!a) { a = this.aux(tx * TS, ty * TS, TS); this.auxCache.set(k, a); }
    return a;
  }

  /** 모아 둔 진하기를 원본에 합친다 */
  flush() {
    let area = null;
    const ch = this.edit.r.ch;
    for (const [k, [x0, y0, x1, y1, tx, ty]] of this.pend) {
      const t = this.edit.tile(tx, ty), base = this.edit.baseTile(tx, ty)?.d || null, c = this.cov.get(k), s = this.selTile(k, tx, ty);
      if (ch === 1) this.mixGray(t.d, base, c, s, x0, y0, x1, y1); else this.mix(t.d, base, c, s, x0, y0, x1, y1, k, tx, ty);
      t.bump();
      area = unionRect(area, { x: tx * TS + x0 + this.ox, y: ty * TS + y0 + this.oy, w: x1 - x0 + 1, h: y1 - y0 + 1 });
    }
    this.pend.clear();
    if (area) this.area = unionRect(this.area, area);
    return area;
  }

  mixGray(d, b, c, s, x0, y0, x1, y1) {
    const v = this.kind === 'erase' ? this.eraseTo ?? 0 : this.gray, op = this.b.op, f = this.edit.r.fill;
    for (let y = y0; y <= y1; y++) for (let x = x0, i = y * TS + x0; x <= x1; x++, i++) {
      if (!c[i]) continue;
      const a = c[i] * op * (s ? s[i] / 255 : 1), q = b ? b[i] : f;
      d[i] = q + (v - q) * a;
    }
  }

  mix(d, b, c, s, x0, y0, x1, y1, k, tx, ty) {
    const { kind, lockAlpha: lock } = this, op = this.b.op, mode = this.b.mode, [cr, cg, cb] = this.color;
    const aux = ['clone', 'history', 'blur', 'sharpen'].includes(kind) ? this.auxTile(k, tx, ty) : null;
    const amt = this.amount;
    for (let y = y0; y <= y1; y++) for (let x = x0, i = y * TS + x0, j = i * 4; x <= x1; x++, i++, j += 4) {
      if (!c[i]) continue;
      let a = c[i] * op; if (s) a *= s[i] / 255;
      const br = b ? b[j] : 0, bg = b ? b[j + 1] : 0, bb = b ? b[j + 2] : 0, ba = b ? b[j + 3] / 255 : 0;
      if (a <= 0) { d[j] = br; d[j + 1] = bg; d[j + 2] = bb; d[j + 3] = ba * 255; continue; }
      if (kind === 'erase') { const n = ba * (1 - a); d[j] = n > 0 ? br : 0; d[j + 1] = n > 0 ? bg : 0; d[j + 2] = n > 0 ? bb : 0; d[j + 3] = n * 255; continue; }
      let r, g, bl;
      if (kind === 'paint') { r = cr; g = cg; bl = cb; }
      else if (aux) {
        r = aux[j]; g = aux[j + 1]; bl = aux[j + 2]; const sa = aux[j + 3] / 255;
        if (kind === 'blur' || kind === 'sharpen') {
          const q = a * amt, oa = ba + (sa - ba) * q; let mr = r, mg = g, mb = bl;
          if (kind === 'sharpen') { mr = br + (br - r) * 1.4; mg = bg + (bg - g) * 1.4; mb = bb + (bb - bl) * 1.4; }
          else if (ba <= 0) { d[j] = r; d[j + 1] = g; d[j + 2] = bl; d[j + 3] = sa * q * 255; continue; }
          d[j] = br + (mr - br) * q; d[j + 1] = bg + (mg - bg) * q; d[j + 2] = bb + (mb - bb) * q; d[j + 3] = (kind === 'sharpen' || lock ? ba : oa) * 255; continue;
        }
        if (kind === 'history') {        // 예전 상태로 되돌리듯 섞는다(투명도 포함)
          const oa = ba + (sa - ba) * a;
          if (oa <= 0) { d[j] = d[j + 1] = d[j + 2] = d[j + 3] = 0; continue; }
          d[j] = (br * ba * (1 - a) + r * sa * a) / oa; d[j + 1] = (bg * ba * (1 - a) + g * sa * a) / oa; d[j + 2] = (bb * ba * (1 - a) + bl * sa * a) / oa; d[j + 3] = oa * 255; continue;
        }
        a *= sa;
      } else {                           // 닷지, 번, 스펀지, 색 바꾸기: 원래 색을 계산으로 바꾼다
        if (ba <= 0) continue;
        [r, g, bl] = tone(kind, this.range, amt, br, bg, bb, this.color);
        d[j] = br + (r - br) * a; d[j + 1] = bg + (g - bg) * a; d[j + 2] = bb + (bl - bb) * a; d[j + 3] = ba * 255; continue;
      }
      if (mode !== 'normal' && ba > 0) {
        const m = blendRGB(mode, [br / 255, bg / 255, bb / 255], [r / 255, g / 255, bl / 255]);
        r = r + (m[0] * 255 - r) * ba; g = g + (m[1] * 255 - g) * ba; bl = bl + (m[2] * 255 - bl) * ba;
      }
      if (lock) { d[j] = br + (r - br) * a; d[j + 1] = bg + (g - bg) * a; d[j + 2] = bb + (bl - bb) * a; d[j + 3] = ba * 255; if (!ba) d[j] = d[j + 1] = d[j + 2] = 0; continue; }
      const oa = a + ba * (1 - a), q = ba * (1 - a);
      d[j] = (r * a + br * q) / oa; d[j + 1] = (g * a + bg * q) / oa; d[j + 2] = (bl * a + bb * q) / oa; d[j + 3] = oa * 255;
    }
  }

  end() { this.flush(); this.edit.r.live = false; return this.edit.commit(); }
}

function tone(kind, range, amt, r, g, b, col) {
  if (kind === 'sponge') {
    const l = .3 * r + .59 * g + .11 * b, k = range === 'more' ? 1 + amt : 1 - amt;
    return [l + (r - l) * k, l + (g - l) * k, l + (b - l) * k];
  }
  if (kind === 'tint') return blendRGB('color', [r / 255, g / 255, b / 255], col.map(v => v / 255)).map(v => v * 255);
  const f = v => {
    v /= 255;
    const w = range === 'shadows' ? (1 - v) * (1 - v) : range === 'highlights' ? v * v : 4 * v * (1 - v);
    const k = amt * .6 * w;
    return 255 * (kind === 'dodge' ? v + (1 - v) * k * (range === 'shadows' ? .6 : 1) : v * (1 - k));
  };
  return [f(r), f(g), f(b)];
}

/** 손가락 도구: 찍을 때마다 앞에서 묻은 색을 끌고 간다 */
export class Smudge {
  constructor(o) { Object.assign(this, { ox: 0, oy: 0, sel: null, strength: .5 }, o); this.b = { ...BRUSH_DEFAULT, ...o.brush }; this.edit = new RasterEdit(o.base); this.edit.r.live = true; this.area = null; }
  start(x, y) { this.x = x; this.y = y; this.left = 0; this.carry = null; this.dab(x, y); return null; }
  to(x, y) {
    const dx = x - this.x, dy = y - this.y, len = Math.hypot(dx, dy), step = Math.max(1, this.b.size * .06);
    let area = null, at = step - this.left;
    for (; at <= len; at += step) area = unionRect(area, this.dab(this.x + dx * at / len, this.y + dy * at / len));
    this.left = len - (at - step); this.x = x; this.y = y;
    this.area = unionRect(this.area, area);
    return area;
  }
  dab(cx, cy) {
    const r = this.b.size / 2, n = Math.ceil(r * 2) + 2, x0 = Math.floor(cx - this.ox - n / 2), y0 = Math.floor(cy - this.oy - n / 2);
    const cur = this.edit.r.read(x0, y0, n, n), first = !this.carry;
    if (first) this.carry = Float32Array.from(cur, (v, i) => i % 4 === 3 ? v : v * cur[i | 3] / 255);
    const s = this.sel ? this.sel.r.read(x0 + this.ox, y0 + this.oy, n, n) : null, C = this.carry, h = this.b.hard;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const d = Math.hypot(x + .5 - n / 2, y + .5 - n / 2) / r; if (d >= 1) continue;
      const i = y * n + x, j = i * 4, t = d > h ? (d - h) / (1 - h) : 0, a = this.strength * (1 - t * t * (3 - 2 * t)) * (s ? s[i] / 255 : 1);
      const al = cur[j + 3] / 255, oa = cur[j + 3] + (C[j + 3] - cur[j + 3]) * a;
      for (let q = 0; q < 3; q++) { const v = cur[j + q] * al, m = v + (C[j + q] - v) * a; C[j + q] = m; cur[j + q] = oa > 0 ? Math.min(255, m * 255 / oa) : 0; }
      C[j + 3] = oa; cur[j + 3] = oa;
    }
    if (!first) {
      const X1 = Math.floor((x0 + n - 1) / TS), Y1 = Math.floor((y0 + n - 1) / TS);
      for (let ty = Math.floor(y0 / TS); ty <= Y1; ty++) for (let tx = Math.floor(x0 / TS); tx <= X1; tx++) {
        const t = this.edit.tile(tx, ty), bx = tx * TS, by = ty * TS;
        const ax = Math.max(x0, bx), ay = Math.max(y0, by), ex = Math.min(x0 + n, bx + TS), ey = Math.min(y0 + n, by + TS);
        for (let y = ay; y < ey; y++) { const q = ((y - y0) * n + ax - x0) * 4; t.d.set(cur.subarray(q, q + (ex - ax) * 4), ((y - by) * TS + ax - bx) * 4); }
        t.bump();
      }
    }
    return { x: x0 + this.ox, y: y0 + this.oy, w: n, h: n };
  }
  end() { this.edit.r.live = false; return this.edit.commit(); }
}

/** 흐림·선명 붓이 쓸 흐린 그림을 필요한 타일만 만든다 */
export function blurAux(base, radius = 4) {
  return (x, y, n) => {
    const m = radius * 2, W = n + m * 2, src = base.read(x - m, y - m, W, W), p = new Float32Array(W * W * 4);
    for (let i = 0; i < src.length; i += 4) { const a = src[i + 3] / 255; p[i] = src[i] * a; p[i + 1] = src[i + 1] * a; p[i + 2] = src[i + 2] * a; p[i + 3] = src[i + 3]; }
    let a = p, b = new Float32Array(p.length);
    for (let k = 0; k < 2; k++) { box1(a, b, W, W, radius); box1(b, a, W, W, radius); }
    const out = new Uint8ClampedArray(n * n * 4);
    for (let yy = 0; yy < n; yy++) for (let xx = 0; xx < n; xx++) {
      const i = ((yy + m) * W + xx + m) * 4, j = (yy * n + xx) * 4, al = a[i + 3];
      if (al > 0) { out[j] = a[i] * 255 / al; out[j + 1] = a[i + 1] * 255 / al; out[j + 2] = a[i + 2] * 255 / al; out[j + 3] = al; }
    }
    return out;
  };
}
function box1(src, dst, w, h, r) {        // 가로로 흐리면서 가로세로를 바꿔 쓴다. 두 번 하면 원래 방향이 된다
  const k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) for (let c = 0; c < 4; c++) {
    let s = src[(y * w) * 4 + c] * (r + 1);
    for (let i = 1; i <= r; i++) s += src[(y * w + Math.min(w - 1, i)) * 4 + c];
    for (let x = 0; x < w; x++) {
      dst[(x * h + y) * 4 + c] = s * k;
      s += src[(y * w + Math.min(w - 1, x + r + 1)) * 4 + c] - src[(y * w + Math.max(0, x - r)) * 4 + c];
    }
  }
}
