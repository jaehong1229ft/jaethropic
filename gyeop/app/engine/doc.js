// 문서 상태와 되돌리기.
// 상태(state)는 한 번 만들면 고치지 않는 객체다. 바꿀 때마다 새 상태를 만들고
// 기록에 쌓는다. 되돌리기는 예전 상태를 가리키기만 하면 된다.

import { Raster } from './tiles.js';

let seq = 1;
export const uid = (p = 'L') => p + (seq++).toString(36);
export const reserveIds = ids => {       // 저장 파일을 연 뒤 번호가 겹치지 않게 한다
  for (const id of ids) { const n = parseInt(String(id).slice(1), 36); if (n >= seq) seq = n + 1; }
};

export const TYPE_NAMES = {
  raster: '픽셀', group: '그룹', adjust: '조정', fill: '칠', text: '글자', shape: '모양', smart: '원본 유지',
};

export function makeLayer(type, props = {}) {
  const base = {
    id: uid(), type, name: TYPE_NAMES[type], by: 'me',
    vis: true, op: 1, fill: 1, mode: 'normal', clip: false,
    lock: { all: false, px: false, alpha: false, pos: false },
    x: 0, y: 0, mask: null, fx: null, tag: null,
  };
  if (type === 'group') Object.assign(base, { kids: [], open: true, mode: 'pass' });
  if (type === 'raster') base.r = new Raster(4);
  return Object.assign(base, props);
}

export const makeMask = (r, x = 0, y = 0) => ({ r, x, y, on: true, link: true });

/* ---------- 레이어 나무 다루기 (모두 새 배열을 돌려준다) ---------- */

export function* walk(list, depth = 0, parent = null) {
  for (const l of list) {
    yield { layer: l, depth, parent };
    if (l.kids) yield* walk(l.kids, depth + 1, l);
  }
}
export function findLayer(list, id) {
  for (const l of list) {
    if (l.id === id) return l;
    if (l.kids) { const f = findLayer(l.kids, id); if (f) return f; }
  }
  return null;
}
export function parentOf(list, id, parent = null) {
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) return { parent, list, index: i };
    if (list[i].kids) { const f = parentOf(list[i].kids, id, list[i]); if (f) return f; }
  }
  return null;
}
export function mapLayers(list, fn) {
  let changed = false;
  const out = [];
  for (const l of list) {
    let n = l;
    if (l.kids) { const k = mapLayers(l.kids, fn); if (k !== l.kids) n = { ...l, kids: k }; }
    n = fn(n);
    if (n !== l) changed = true;
    if (Array.isArray(n)) out.push(...n); else if (n) out.push(n);
  }
  return changed ? out : list;
}
export const updateLayer = (list, id, patch) =>
  mapLayers(list, l => l.id === id ? (typeof patch === 'function' ? patch(l) : { ...l, ...patch }) : l);
export const removeLayers = (list, ids) => {
  const s = new Set(ids);
  return mapLayers(list, l => s.has(l.id) ? null : l);
};
/** aboveId 바로 위에 넣는다. 그룹 안이면 같은 그룹 안에 들어간다. aboveId가 없으면 맨 위 */
export function insertAbove(list, aboveId, add) {
  const items = Array.isArray(add) ? add : [add];
  if (aboveId && findLayer(list, aboveId)) {
    const at = parentOf(list, aboveId);
    if (at) return mapLayers(list, l => l.id === aboveId ? [l, ...items] : l);
  }
  return [...list, ...items];
}
export const insertInto = (list, groupId, add) =>
  updateLayer(list, groupId, g => ({ ...g, kids: [...g.kids, ...(Array.isArray(add) ? add : [add])] }));

export const flatLayers = list => [...walk(list)].map(e => e.layer);

/** 여러 레이어를 고른 경우, 그룹 안에 이미 포함된 것은 뺀다 */
export function topMost(list, ids) {
  const s = new Set(ids), out = [];
  const go = (arr, inside) => {
    for (const l of arr) {
      if (s.has(l.id) && !inside) { out.push(l); continue; }
      if (l.kids) go(l.kids, inside);
    }
  };
  go(list, false);
  return out;
}

/* ---------- 문서 ---------- */

// 자동 저장본의 이름으로도 쓰므로, 앱을 다시 켜도 겹치지 않게 켠 시각을 붙인다
const RUN = Date.now().toString(36);
let docSeq = 1;
export class Doc {
  constructor({ name = '제목 없음', w, h, dpi = 72, layers = [], active }) {
    this.key = `D${RUN}-${docSeq++}`;
    this.name = name;
    this.file = null;                   // 저장된 위치
    this.state = {
      w, h, dpi, layers,
      active: active || (layers.length ? [layers[layers.length - 1].id] : []),
      target: 'px',                     // 'px' 또는 'mask'
      sel: null, guides: { h: [], v: [] }, paths: [], path: null, saved: [],
    };
    this.history = [{ label: '열기', state: this.state, by: 'me', t: Date.now(), bytes: 0 }];
    this.hi = 0;
    this.savedState = this.state;
    this.view = { zoom: 1, cx: w / 2, cy: h / 2, rot: 0, fresh: true };
    this.live = null;                   // 확정 전 미리보기
    this.listeners = new Set();
    this.limit = { count: 120, bytes: 1.5e9 };
    this.actors = {};                   // Claude와 GPT가 따로 가지는 '고른 레이어'와 '선택 영역'
    this.lastSel = null;
  }

  /** AI의 작업 자리. 처음 쓸 때 사용자가 고른 것을 그대로 물려받는다 */
  actor(by) { return this.actors[by] ||= { active: this.state.active, sel: this.state.sel }; }

  get dirty() { return this.savedState !== this.state; }
  get active() { return this.state.active.length ? findLayer(this.state.layers, this.state.active[0]) : null; }
  layer(id) { return findLayer(this.state.layers, id); }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(kind = 'state') { for (const fn of this.listeners) fn(kind, this); }

  /** 새 상태를 기록에 남긴다. merge가 직전 기록과 같으면 합친다(슬라이더 드래그용) */
  push(label, patch, { by = 'me', merge = null } = {}) {
    if (by === 'me' && Doc.hand) by = Doc.hand;      // AI가 화면을 직접 눌러 만든 변화도 그 AI의 이름으로 남긴다
    const next = { ...this.state, ...patch };
    const last = this.history[this.hi];
    if (merge && last.merge === merge && last.by === by && this.hi === this.history.length - 1 && this.hi > 0) {
      last.state = next; last.t = Date.now();
    } else {
      for (const e of this.history.splice(this.hi + 1)) e.dead = true;      // 되돌린 뒤 새로 고치면 앞서 되돌린 기록은 사라진다
      this.history.push({ label, state: next, by, t: Date.now(), merge, bytes: newBytes(this.state, next) });
      this.hi++;
      this.trim();
    }
    this.state = next;
    this.live = null;
    this.emit('state');
    return next;
  }
  /** 고른 레이어처럼 되돌리기 대상이 아닌 값을 바꾼다 */
  soft(patch) {
    const next = { ...this.state, ...patch };
    this.history[this.hi].state = next;
    if (this.savedState === this.state) this.savedState = next;
    this.state = next;
    this.emit('state');
  }
  setLive(live) { this.live = live; this.emit('live'); }
  closeMerge() { const e = this.history[this.hi]; if (e) e.merge = null; }

  jump(i) {
    if (i < 0 || i >= this.history.length || i === this.hi) return false;
    this.hi = i;
    this.state = this.history[i].state;
    this.live = null;
    this.emit('state');
    return true;
  }
  undo() { return this.jump(this.hi - 1); }
  redo() { return this.jump(this.hi + 1); }

  trim() {
    let sum = this.history.reduce((a, e) => a + e.bytes, 0);
    while (this.history.length > 2 && this.hi > 0 && (this.history.length > this.limit.count || sum > this.limit.bytes)) {
      sum -= this.history.shift().bytes; this.hi--;
    }
  }
}

function rastersOf(state) {
  const out = [];
  for (const { layer: l } of walk(state.layers)) {
    if (l.r) out.push(l.r);
    if (l.mask) out.push(l.mask.r);
    if (l.smart) out.push(l.smart.src);
  }
  if (state.sel) out.push(state.sel.r);
  for (const s of state.saved || []) out.push(s.r);
  return out;
}
function newBytes(prev, next) {          // 이번 작업으로 새로 생긴 타일의 크기
  const old = new Set(rastersOf(prev)), seen = new Set();
  let n = 0;
  for (const r of old) for (const t of r.map.values()) seen.add(t);
  for (const r of rastersOf(next)) if (!old.has(r)) for (const t of r.map.values()) if (!seen.has(t)) { seen.add(t); n += t.d.length; }
  return n;
}
/** 지금 화면을 쓰는 손: 사용자면 null, 화면을 쓰는 AI가 있으면 그 이름 */
Doc.hand = null;
export { rastersOf };
