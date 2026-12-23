// 픽셀 저장소.
// 그림을 256×256 타일로 나눠 보관한다. 확정된 타일은 절대 고치지 않고,
// 바꿀 때 그 타일만 복사한다. 그래서 되돌리기 기록이 레이어 전체를 복사하지 않는다.

export const TS = 256;                 // 타일 한 변(px)
const OFF = 4096, SPAN = 8192;         // 음수 타일 좌표도 하나의 숫자 키로 만들기 위한 값
let nextId = 1;

export class Tile {
  constructor(d) { this.d = d; this.id = nextId++; }
  bump() { this.id = nextId++; }       // 내용이 바뀌었음을 그래픽 카드 쪽에 알린다
}

export const keyOf = (tx, ty) => (ty + OFF) * SPAN + tx + OFF;
export const keyX = k => (k % SPAN) - OFF;
export const keyY = k => Math.floor(k / SPAN) - OFF;

const solid = new Map();               // 한 가지 값으로 찬 1채널 타일은 하나를 같이 쓴다
export function solidTile(v) {
  let t = solid.get(v);
  if (!t) { t = new Tile(new Uint8ClampedArray(TS * TS).fill(v)); solid.set(v, t); }
  return t;
}

const opaqueCache = new WeakMap();     // 타일 → 내용이 있는 범위(타일 안 좌표)
function tileExtent(t, ch) {
  const hit = opaqueCache.get(t);
  if (hit && hit.id === t.id) return hit.e;
  const d = t.d, step = ch, a0 = ch === 4 ? 3 : 0;
  let x0 = TS, y0 = TS, x1 = -1, y1 = -1;
  for (let y = 0, i = a0; y < TS; y++) {
    let any = false;
    for (let x = 0; x < TS; x++, i += step) {
      if (d[i]) { any = true; if (x < x0) x0 = x; if (x > x1) x1 = x; }
    }
    if (any) { if (y < y0) y0 = y; y1 = y; }
  }
  const e = x1 < 0 ? null : [x0, y0, x1, y1];
  opaqueCache.set(t, { id: t.id, e });
  return e;
}

/** ch가 4면 RGBA(알파를 곱하지 않은 값), 1이면 마스크나 선택 영역. fill은 타일이 없는 곳의 값. */
export class Raster {
  constructor(ch = 4, fill = 0) { this.ch = ch; this.fill = fill; this.map = new Map(); }

  clone() { const r = new Raster(this.ch, this.fill); r.map = new Map(this.map); return r; }
  get empty() { return this.map.size === 0; }

  static fromData(data, w, h, ch = 4, x = 0, y = 0, fill = 0) {
    return new Raster(ch, fill).withRegion(x, y, w, h, data);
  }

  /** 타일 단위 범위 {x0,y0,x1,y1}. 비어 있으면 null */
  tileBounds() {
    if (!this.map.size) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const k of this.map.keys()) {
      const x = keyX(k), y = keyY(k);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return { x0, y0, x1, y1 };
  }

  /** 실제로 내용이 있는 픽셀 범위 {x,y,w,h}. 비어 있으면 null */
  bounds() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [k, t] of this.map) {
      const e = tileExtent(t, this.ch);
      if (!e) continue;
      const bx = keyX(k) * TS, by = keyY(k) * TS;
      if (bx + e[0] < x0) x0 = bx + e[0]; if (by + e[1] < y0) y0 = by + e[1];
      if (bx + e[2] > x1) x1 = bx + e[2]; if (by + e[3] > y1) y1 = by + e[3];
    }
    return x1 < x0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  /** 사각형 영역을 이어진 배열로 꺼낸다 */
  read(x, y, w, h, out) {
    const ch = this.ch;
    out ||= new Uint8ClampedArray(w * h * ch);
    if (this.fill) out.fill(this.fill); else if (out.length) out.fill(0);
    const tx0 = Math.floor(x / TS), ty0 = Math.floor(y / TS);
    const tx1 = Math.floor((x + w - 1) / TS), ty1 = Math.floor((y + h - 1) / TS);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const t = this.map.get(keyOf(tx, ty));
      if (!t) continue;
      const bx = tx * TS, by = ty * TS;
      const ax = Math.max(x, bx), ay = Math.max(y, by);
      const cx = Math.min(x + w, bx + TS), cy = Math.min(y + h, by + TS);
      for (let yy = ay; yy < cy; yy++) {
        const s = ((yy - by) * TS + (ax - bx)) * ch;
        out.set(t.d.subarray(s, s + (cx - ax) * ch), ((yy - y) * w + (ax - x)) * ch);
      }
    }
    return out;
  }

  /** 사각형 영역을 바꾼 새 Raster를 돌려준다. 원본은 그대로다 */
  withRegion(x, y, w, h, data) {
    const r = this.clone(), ch = this.ch, fill = this.fill;
    if (w <= 0 || h <= 0) return r;
    const tx0 = Math.floor(x / TS), ty0 = Math.floor(y / TS);
    const tx1 = Math.floor((x + w - 1) / TS), ty1 = Math.floor((y + h - 1) / TS);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const k = keyOf(tx, ty), old = r.map.get(k);
      const bx = tx * TS, by = ty * TS;
      const ax = Math.max(x, bx), ay = Math.max(y, by);
      const cx = Math.min(x + w, bx + TS), cy = Math.min(y + h, by + TS);
      const full = ax === bx && ay === by && cx === bx + TS && cy === by + TS;
      let d;
      if (old && !full) d = old.d.slice();
      else { d = new Uint8ClampedArray(TS * TS * ch); if (fill && !full) d.fill(fill); }
      for (let yy = ay; yy < cy; yy++) {
        const s = ((yy - y) * w + (ax - x)) * ch;
        d.set(data.subarray(s, s + (cx - ax) * ch), ((yy - by) * TS + (ax - bx)) * ch);
      }
      putTile(r, k, d);
    }
    return r;
  }

  pixel(x, y) {
    const tx = Math.floor(x / TS), ty = Math.floor(y / TS), t = this.map.get(keyOf(tx, ty));
    if (!t) return this.ch === 1 ? this.fill : [0, 0, 0, 0];
    const i = ((y - ty * TS) * TS + (x - tx * TS)) * this.ch;
    return this.ch === 1 ? t.d[i] : [t.d[i], t.d[i + 1], t.d[i + 2], t.d[i + 3]];
  }

  /** 정수 픽셀만큼 옮긴 복사본. 타일 크기의 배수면 타일을 그대로 다시 쓴다 */
  shifted(dx, dy) {
    if (!dx && !dy) return this;
    if (dx % TS === 0 && dy % TS === 0) {
      const r = new Raster(this.ch, this.fill);
      for (const [k, t] of this.map) r.map.set(keyOf(keyX(k) + dx / TS, keyY(k) + dy / TS), t);
      return r;
    }
    const b = this.tileBounds();
    if (!b) return this.clone();
    const x = b.x0 * TS, y = b.y0 * TS, w = (b.x1 - b.x0 + 1) * TS, h = (b.y1 - b.y0 + 1) * TS;
    return new Raster(this.ch, this.fill).withRegion(x + dx, y + dy, w, h, this.read(x, y, w, h));
  }

  /** 주어진 사각형 밖을 버린다 */
  cropped(x, y, w, h) {
    const b = this.fill ? { x, y, w, h } : this.bounds();
    if (!b) return new Raster(this.ch, this.fill);
    const ax = Math.max(x, b.x), ay = Math.max(y, b.y);
    const cx = Math.min(x + w, b.x + b.w), cy = Math.min(y + h, b.y + b.h);
    if (cx <= ax || cy <= ay) return new Raster(this.ch, this.fill);
    if (ax === b.x && ay === b.y && cx === b.x + b.w && cy === b.y + b.h && !this.fill) return this;
    return new Raster(this.ch, this.fill).withRegion(ax, ay, cx - ax, cy - ay, this.read(ax, ay, cx - ax, cy - ay));
  }

  bytes() { let n = 0; for (const t of this.map.values()) n += t.d.length; return n; }
}

function putTile(r, k, d) {
  const n = d.length;
  if (r.ch === 1) {                     // 한 값으로만 찬 타일은 공유본으로 바꾼다
    const v = d[0]; let same = true;
    for (let i = 1; i < n; i++) if (d[i] !== v) { same = false; break; }
    if (same) { if (v === r.fill) r.map.delete(k); else r.map.set(k, solidTile(v)); return; }
  } else {                              // 완전히 투명한 타일은 저장하지 않는다
    let any = false;
    for (let i = 3; i < n; i += 4) if (d[i]) { any = true; break; }
    if (!any) { r.map.delete(k); return; }
  }
  r.map.set(k, new Tile(d));
}

/** 붓질처럼 조금씩 여러 번 고치는 작업용. 처음 건드리는 타일만 복사한다 */
export class RasterEdit {
  constructor(base) { this.base = base; this.r = base.clone(); this.own = new Set(); }
  tile(tx, ty) {
    const k = keyOf(tx, ty);
    let t = this.r.map.get(k);
    if (!this.own.has(k)) {
      const d = t ? t.d.slice() : new Uint8ClampedArray(TS * TS * this.r.ch);
      if (!t && this.r.fill) d.fill(this.r.fill);
      t = new Tile(d);
      this.r.map.set(k, t);
      this.own.add(k);
    }
    return t;
  }
  baseTile(tx, ty) { return this.base.map.get(keyOf(tx, ty)); }
  commit() {
    for (const k of this.own) putTile(this.r, k, this.r.map.get(k).d);
    return this.r;
  }
}

export const interRect = (a, b) => {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x, h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
};
export const unionRect = (a, b) => {
  if (!a) return b; if (!b) return a;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
export const growRect = (r, n) => ({ x: r.x - n, y: r.y - n, w: r.w + 2 * n, h: r.h + 2 * n });
export const outRect = r => {          // 소수 좌표 사각형을 바깥쪽 정수로
  const x = Math.floor(r.x), y = Math.floor(r.y);
  return { x, y, w: Math.ceil(r.x + r.w) - x, h: Math.ceil(r.y + r.h) - y };
};
