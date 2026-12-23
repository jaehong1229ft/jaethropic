// 매크로. 사람이 한 일을 녹화해 두었다가 다른 레이어나 다른 사진에서 되풀이한다.
//
// 레이어 번호는 문서마다 다르다. 그래서 단계마다 '그때 고른 레이어가 무엇이었는지'(이름, 종류, 아래에서 몇 번째)를 함께 적는다.
//   - 녹화를 시작할 때 골라 둔 레이어   → 실행할 때 골라 둔 레이어
//   - 녹화하는 동안 새로 만든 레이어     → 실행하면서 새로 만든 레이어(만든 순서대로)
//   - 녹화하는 동안 따로 고른 레이어     → 이름과 종류가 같은 레이어, 없으면 같은 높이에 있는 같은 종류의 레이어

import { M3 } from './engine/gl.js';
import { unionRect } from './engine/tiles.js';
import { flatLayers, makeLayer } from './engine/doc.js';
import { COMMANDS, applyTransform, def } from './commands.js';
import * as LY from './layers.js';
import { toast } from './ui/pop.js';

const soft = (m, o) => Object.assign(new Error(m), { soft: true, ...o }), copy = v => JSON.parse(JSON.stringify(v ?? {}));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** 되풀이하지 않는 묶음과 명령 */
const SKIP = new Set(['file', 'view', 'app', 'macro', 'doc']);
const NOT = new Set(['edit.undo', 'edit.redo', 'edit.freeTransform', 'edit.freeWarp', 'select.quick', 'select.give', 'select.take', 'layer.select']);
/** 레이어 번호가 들어가는 값의 이름 */
const REFS = ['layer', 'layers', 'above', 'below', 'into'], refs = p => REFS.flatMap(k => p[k] == null ? [] : p[k]);

/* ---------- 녹화 ---------- */
export class Recorder {
  constructor(app) {
    this.app = app; this.items = []; this.mine = new WeakSet(); this.old = new WeakSet(app.docs.flatMap(d => d.history));
    this.from = new Map(app.docs.map(d => [d, [...d.state.active]]));
  }
  get count() { return this.items.length; }

  /** 명령을 실행하기 직전. 어느 레이어에 하는 일인지 적어 둔다. 되풀이할 일이 아니면 null */
  begin(id, p, o, doc) {
    if (!doc || SKIP.has(COMMANDS[id].group) || NOT.has(id) || (o.quiet && !o.merge)) return null;
    const { active, target, layers } = doc.state, flat = flatLayers(layers), want = new Set([...active, ...refs(p)]);
    const who = flat.flatMap((l, i) => want.has(l.id) ? [{ id: l.id, name: l.name, type: l.type, i, ...(target === 'mask' && l.mask ? { mask: true } : {}) }] : []);
    const step = { id, p: copy(p), on: [...active], target, who };
    if (id === 'edit.matrix' && !M3.isMove(p.m)) step.p.box = boxOf(this.app.ctx('me', { doc }), refs(p).map(x => doc.layer(x)).filter(Boolean), p.sel);
    return { doc, step, state: doc.state, last: doc.history[doc.hi], had: new Set(flat.map(l => l.id)), soft: o.quiet ? o.merge : null };
  }
  /** 명령이 끝난 직후 */
  end({ doc, step, state, last, had, soft }) {
    const H = doc.history; step.made = flatLayers(doc.state.layers).filter(l => !had.has(l.id)).map(l => l.id);
    for (let i = Math.max(0, H.indexOf(last)); i <= doc.hi; i++) if (H[i] !== last || last.state !== state) this.mine.add(H[i]);      // last는 앞의 기록에 합쳐졌을 때만
    // 슬라이더를 끄는 동안의 중간값은 마지막 값 하나로 줄인다
    const q = this.items.at(-1), more = q?.soft && q.doc === doc && q.step.id === step.id && (!soft || soft === q.soft) && same(q.step.on, step.on) && same(refs(q.step.p), refs(step.p)) && same(Object.keys(q.step.p), Object.keys(step.p));
    if (more) this.items.pop();
    this.items.push({ doc, step, soft, at: doc.state !== state ? H[doc.hi] : more ? q.at : null }); this.app.emit('macro');
  }
  /** 되돌린 일은 빼고 돌려준다. missed는 붓질처럼 되풀이할 수 없어서 빠진 일의 이름 */
  finish() {
    const live = this.items.filter(x => !x.at || (!x.at.dead && x.doc.history.indexOf(x.at) <= x.doc.hi)), missed = new Set();
    for (const d of this.app.docs) for (const [i, e] of d.history.entries()) if (i > 0 && i <= d.hi && e.by === 'me' && !this.old.has(e) && !this.mine.has(e)) missed.add(e.label);
    return { start: this.from.get(live[0]?.doc) || live[0]?.step.on || [], steps: live.map(x => x.step), missed: [...missed] };
  }
}

/* ---------- 실행 ---------- */
export async function play(app, m, doc = app.doc) {
  const start = m.start || [], cur = doc.state.active.filter(id => doc.layer(id)), map = new Map(), first = doc.history[doc.hi], ids = new Set(flatLayers(doc.state.layers).map(l => l.id)), was = { active: doc.state.active, target: doc.state.target };
  if (cur.length === start.length) start.forEach((id, i) => map.set(id, cur[i])); else if (start.length === 1 && cur.length) map.set(start[0], cur.at(-1));

  /** 녹화한 레이어 번호를 이 문서의 레이어 번호로 바꾼다 */
  const find = (s, id) => {
    const got = map.get(id); if (got && doc.layer(got)) return got;
    const w = s.who.find(x => x.id === id); if (!w) return doc.layer(id) ? id : null;
    const like = l => l.type === w.type && l.name === w.name, own = doc.layer(id); if (own && like(own)) return id;
    const flat = flatLayers(doc.state.layers), far = l => Math.abs(flat.indexOf(l) - w.i), hit = flat.filter(like).sort((a, b) => far(a) - far(b))[0] || (flat[w.i]?.type === w.type ? flat[w.i] : null); return hit?.id || null;
  };
  const need = (s, id) => { const got = find(s, id), w = s.who.find(x => x.id === id), name = w?.name || '고른'; if (!got) throw soft(`'${name}' 레이어가 이 문서에 없습니다.`); if (w?.mask && !doc.layer(got).mask) throw soft(`'${doc.layer(got).name}' 레이어에 마스크가 없습니다.`); return got; };
  const list = (s, ids) => same(ids, start) && cur.length ? cur.filter(id => doc.layer(id)) : ids.map(id => need(s, id));

  app.hold('macro', '매크로');
  try {
    for (const [n, s] of m.steps.entries()) {
      const C = COMMANDS[s.id], p = copy(s.p), had = new Set(flatLayers(doc.state.layers).map(l => l.id));
      try {
        for (const k of REFS) if (p[k] != null) p[k] = Array.isArray(p[k]) ? list(s, p[k]) : need(s, p[k]);
        if (p.path && !doc.state.paths?.some(x => x.id === p.path)) delete p.path;
        const about = !refs(p).length && C.params.some(q => q.key === 'layer' || q.key === 'layers'), on = about ? list(s, s.on) : s.on.map(id => find(s, id)).filter(Boolean);
        if (on.length) doc.soft({ active: on, target: s.target });
        await app.run(s.id, p, { doc, raise: true, quiet: true });
      } catch (e) { if (!e.soft) console.error(e); throw soft(`${n + 1}번째 단계 '${C?.name || s.id}'에서 멈췄습니다. ${e.message}`, { fix: !e.fix?.p?.layer || ids.has(e.fix.p.layer) ? e.fix : null }); }
      const made = flatLayers(doc.state.layers).filter(l => !had.has(l.id)); s.made.forEach((id, i) => { if (made[i]) map.set(id, made[i].id); });
    }
    // 여러 단계를 기록 한 칸으로 합친다. ⌘Z 한 번이면 매크로 전체가 되돌아간다
    const i = doc.history.indexOf(first);
    if (i >= 0 && doc.hi > i) { const last = doc.history[doc.hi]; for (const e of doc.history.splice(i + 1, doc.hi - i - 1)) { e.dead = true; last.bytes += e.bytes; } doc.hi = i + 1; Object.assign(last, { label: m.name, merge: null }); restore(doc, first, was); } else doc.soft(was);
  } catch (e) {
    const i = doc.history.indexOf(first); if (i >= 0) { for (const x of doc.history.splice(i + 1)) x.dead = true; doc.hi = i; restore(doc, first, was); doc.state = first.state; doc.live = null; } throw e;
  } finally { app.release('macro'); doc.emit('state'); }
}
/** 매크로가 첫 단계를 하려고 바꿔 둔 '고른 레이어'를 원래대로 */
function restore(doc, e, was) { const s = { ...e.state, ...was }; if (doc.savedState === e.state) doc.savedState = s; e.state = s; }

/* ---------- 명령 ---------- */
const own = { ai: false, doc: false };
def('macro.record', '작업 녹화 시작', '', c => { c.app.rec = new Recorder(c.app); c.app.emit('macro'); }, own);
def('macro.stop', '녹화 끝내기', '', c => {
  const { app } = c, r = app.rec; app.rec = null; app.emit('macro'); if (!r) return;
  const { start, steps, missed } = r.finish(), out = missed.length ? ` 되풀이할 수 없어 뺀 일: ${missed.slice(0, 3).join(', ')}${missed.length > 3 ? ' 등' : ''}` : '';
  if (!steps.length) { toast('저장할 작업이 없습니다.' + out, { ms: out ? 7000 : 3200 }); return; }
  let n = app.prefs.macros.length + 1; while (app.prefs.macros.some(x => x.name === '매크로 ' + n)) n++;
  const m = { name: '매크로 ' + n, start, steps }; app.prefs.macros = [...app.prefs.macros, m]; app.savePrefs(); app.emit('macro');
  toast(`'${m.name}'에 ${steps.length}단계를 저장했습니다.${out}`, { ms: 7000, action: { label: '이름 바꾸기', on: () => app.open('rename', { value: m.name, on: v => { m.name = v; app.savePrefs(); app.emit('macro'); } }) } });
}, own);
def('macro.play', '매크로 실행', 'index!:int', async (c, p) => {
  const m = c.app.prefs.macros[p.index]; if (!m) throw soft('매크로가 없습니다.'); if (c.app.rec) throw soft('녹화를 끝낸 뒤에 실행하세요.');
  try { await play(c.app, m, c.doc); } catch (e) { e.message += ' 문서는 실행하기 전 그대로입니다.'; throw e; }
}, { ai: false });

/* ---------- 도구가 끝낸 일을 되풀이하는 명령 ----------
   변형 손잡이나 글자 입력처럼 화면에서 바로 하는 일도 명령으로 끝나야 매크로에 남는다. AI의 사용 설명서에는 싣지 않는다 */
const boxOf = (c, L, sel) => sel ? c.sel?.b : L.reduce((b, l) => { const q = c.ops.c.bounds(l); return q && b ? unionRect(b, q) : q || b; }, null);
def('edit.matrix', '변형', 'm!:json 변환 행렬; box:json 녹화할 때의 자리; sel:bool; dup:bool; resample:str; label:str; layer:layer; layers:layers', (c, p) => {
  const L = c.list(p); let T = p.m; if (p.sel && !c.sel) throw soft('먼저 선택 영역을 만드세요.');
  // 크기를 바꾸거나 돌리는 변형은 그림마다 자리가 다르다. 녹화할 때의 자리(box)를 지금 그림의 가운데와 크기에 맞춰 옮긴다
  if (p.box) { const o = p.box, b = boxOf(c, L, p.sel); if (!b) throw soft('변형할 내용이 없습니다.'); const k = Math.sqrt(b.w * b.h / (o.w * o.h)), A = M3.mul(M3.move(b.x + b.w / 2, b.y + b.h / 2), M3.mul(M3.scale(k), M3.move(-o.x - o.w / 2, -o.y - o.h / 2))); T = M3.mul(A, M3.mul(T, M3.inv(A))); }
  return applyTransform(c, L.map(l => l.id), T, { sel: p.sel ? c.sel : null, dup: !!p.dup, resample: p.resample || undefined, label: p.label || '변형' });
}, { ai: false });
const head = s => s.trim().split('\n')[0].slice(0, 24);
def('layer.putText', '글자', 't!:json 글자 값 전체; layer:layer', (c, p) => {
  const put = (L, name) => LY.rebuild({ ...L, name, text: p.t }, c.ops, c.size); if (!p.layer) return c.add('글자', put(makeLayer('text'), head(p.t.str)));
  const L = c.free(c.one(p)); if (L.type !== 'text') throw soft('글자 레이어가 아닙니다.'); return c.patch('글자 고치기', L, put(L, L.name === head(L.text.str) ? head(p.t.str) : L.name));
}, { ai: false });
