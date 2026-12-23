// AI가 부른 도구를 실행한다. 사용자와 같은 명령(commands.js)을 AI의 이름으로 부르므로, 결과가 사용자의 문서와 기록에 그대로 남는다.

import { COMMANDS } from '../commands.js';
import { findLayer } from '../engine/doc.js';
import { forAI } from './manual.js';
import { describe, shoot, tree, box } from './look.js';
import { STOPPED } from './names.js';

const text = t => ({ type: 'text', text: t }), fail = t => ({ content: [text(t)], error: true }), rest = ms => new Promise(r => setTimeout(r, ms)), J = JSON.stringify;
const BLIND = '사용자가 사진을 보내지 않도록 해 두어 그림을 볼 수 없습니다. get_document, doc.pick, doc.histogram으로 확인하세요.';
const check = s => { if (s?.aborted) throw new Error(STOPPED); };
/** 문서를 바꾸지 않는 명령. 물어보고 실행할 때도 묻지 않는다 */
const quiet = id => id.startsWith('doc.') || id === 'layer.select' || (id.startsWith('select.') && !['select.give', 'select.save'].includes(id));

/* ---------- 명령 검사 ---------- */
const TYPE = { num: '숫자', int: '정수', bool: 'true나 false', str: '글', color: '"#rrggbb"', layer: '레이어 번호', layers: '레이어 번호 목록', points: '[[x,y],…]', rect: '{x,y,w,h}', json: '값' };
function near(id) { const [g, n = ''] = String(id).toLowerCase().split('.'), L = Object.values(COMMANDS).filter(forAI), hit = L.filter(c => n && (c.id.toLowerCase().includes(n) || c.name.includes(n))), same = L.filter(c => c.group === g); return [...new Set([...hit, ...same])].slice(0, 14).map(c => c.id).join(', ') || L.slice(0, 12).map(c => c.id).join(', '); }
const point = p => Array.isArray(p) ? p.map(Number) : p && typeof p === 'object' && 'x' in p ? [Number(p.x), Number(p.y), ...(p.p != null ? [Number(p.p)] : [])] : null;
/** 명령 하나와 값을 살펴 바르게 고친다. 틀린 곳이 있으면 어떻게 써야 하는지 알려 주는 오류를 던진다 */
export function vet(c) {
  const C = COMMANDS[c?.id]; if (!C || !forAI(C)) throw new Error(C ? `'${c.id}'은(는) 사용자만 쓸 수 있는 명령입니다.` : `'${c?.id}' 명령은 없습니다. 비슷한 명령: ${near(c?.id)}`);
  const given = c.params ?? {}, out = {}; if (typeof given !== 'object' || Array.isArray(given)) throw new Error('params는 {값이름: 값} 모양이어야 합니다.'); const by = new Map(C.params.map(p => [p.key, p])), usage = `${C.id}가 받는 값: ${C.spec || '없음'}`;
  for (const [k, v0] of Object.entries(given)) {
    const p = by.get(k); let v = v0; if (!p) throw new Error(`${k}라는 값은 없습니다. ${usage}`); if (v === null || v === undefined) { if (v === null && (p.type === 'color' || p.type === 'json')) out[k] = null; continue; }
    const no = () => { throw new Error(`${k}는 ${p.type === 'enum' ? p.options.join(', ') + ' 가운데 하나' : TYPE[p.type]}여야 하는데 ${J(v0).slice(0, 60)}이(가) 왔습니다. ${usage}`); };
    switch (p.type) {
      case 'num': case 'int': v = typeof v === 'boolean' || v === '' ? NaN : Number(v); if (!Number.isFinite(v)) no(); if (p.type === 'int') v = Math.round(v); break;
      case 'bool': if (v === 'true') v = true; if (v === 'false') v = false; if (typeof v !== 'boolean') no(); break;
      case 'enum': if (!p.options.includes(String(v))) no(); v = String(v); break;
      case 'str': case 'color': if (typeof v === 'object') no(); v = String(v); break;
      case 'layer': v = typeof v === 'object' ? v.id : String(v); if (!v) no(); break;
      case 'layers': v = [].concat(v).map(x => typeof x === 'object' ? x?.id : String(x)); if (!v.length || v.some(x => !x)) no(); break;
      case 'points': { if (typeof v === 'string') try { v = JSON.parse(v); } catch { no(); } if (!Array.isArray(v)) v = point(v); else if (typeof v[0] !== 'number') v = v.map(point); if (!v?.length || v.flat().some(n => !Number.isFinite(n)) || v.some(q => q === null)) no(); break; }
      case 'json': if (typeof v === 'string' && /^\s*[[{]/.test(v)) try { v = JSON.parse(v); } catch { no(); } break;
    }
    out[k] = v;
  }
  const miss = C.params.filter(p => p.need && !(p.key in out)); if (miss.length) throw new Error(`${miss.map(p => p.key).join(', ')} 값이 빠졌습니다. ${usage}`); if (C.id === 'file.new' && !(out.w && out.h)) throw new Error('w와 h를 넣으세요.');
  return { C, p: out };
}
/** 명령이 손대는 자리. AI의 커서를 여기로 옮겨 사용자가 어디를 고치는지 볼 수 있게 한다 */
function spot(app, doc, who, p, r) {
  const ok = q => q && q.every(Number.isFinite) ? q : null, mid = b => b && [b.x + b.w / 2, b.y + b.h / 2]; let q = null;
  if (Array.isArray(p?.points)) q = ok([].concat(p.points[Math.floor(p.points.length / 2)]).slice(0, 2).map(Number)); else if (Array.isArray(p?.to)) q = ok(p.to.slice(0, 2)); else if (p?.x != null && p?.y != null) q = ok([p.x + (p.w || 0) / 2, p.y + (p.h || 0) / 2]); else if (p?.area) q = ok(mid(p.area));
  if (!q && r?.area) q = mid(r.area); if (!q && r?.box) q = mid(r.box); const id = r?.layer || p?.layer || doc.actors[who]?.active.at(-1), L = !q && id && findLayer(doc.state.layers, id), b = L && L.type !== 'adjust' && L.type !== 'fill' && app.comp.bounds(L); if (!q) q = mid(doc.actors[who]?.sel?.b) || mid(b) || null;
  return q && [Math.max(0, Math.min(doc.state.w, q[0])), Math.max(0, Math.min(doc.state.h, q[1]))];
}
function told(doc, r) {
  if (r == null || typeof r !== 'object') return r == null ? '됨' : String(r); const { layer, area, box: b, note, ...more } = r, L = layer && findLayer(doc.state.layers, layer), out = [];
  if (L) out.push(`${L.id} ${J(L.name)}`); if (area !== undefined) out.push(area ? `선택 영역 ${box(area)}` : '선택 영역 없음'); if (b) out.push(box(b)); if (note) out.push(note); const x = J(more); if (x && x !== '{}') out.push(x.slice(0, 1800)); return out.join(', ') || '됨';
}

/**
 * 도구 하나를 실행한다.
 * job: { who, turn, name, input, each, signal, part(채팅에 보일 줄), bump(다시 그리기), allow(물어보기), saw(전체 그림을 보냈다고 적기) }
 */
export async function runTool(app, job) {
  const { name, input = {} } = job, see = app.prefs.ai.see !== false;
  try {
    if (name === 'use_screen' || name === 'see_screen') { if (!see) return fail('사용자가 사진을 보내지 않도록 해 두어 화면을 볼 수 없습니다. edit를 쓰세요.'); return await app.hand.use(job); }
    const doc = job.turn.doc; if (name === 'edit') return await edit(app, job, see); if (!doc || !app.docs.includes(doc)) return fail('열린 문서가 없습니다. file.new로 새 문서를 만들거나, 사용자에게 사진을 열어 달라고 하세요.');
    if (name === 'get_document') return { content: [text(describe(app, doc, job.who))] };
    if (name === 'see_canvas') { if (!see) return fail(BLIND); const s = await shoot(app, doc, { ...input, who: job.who }); if (s.whole && !input.selection) job.saw(doc); job.part.pic = `data:${s.image.mime};base64,${s.image.data}`; return { content: [text(s.text), s.image] }; }
    return fail(`없는 도구입니다: ${name}`);
  } catch (e) { if (!e.soft && !job.signal?.aborted && !(e instanceof Error && /[가-힣]/.test(e.message))) console.error(e); return fail(e.message || String(e)); }
}

async function edit(app, job, see) {
  const { who, turn, input, part, bump, signal } = job, list = input.commands || [], out = []; if (!list.length) return fail('commands가 비어 있습니다.');
  // 하나라도 틀리면 아무것도 하지 않는다. 반만 된 편집은 고치기 더 어렵다
  const ready = []; for (const [i, c] of list.entries()) { try { ready.push(vet(c)); } catch (e) { return fail(`${i + 1}번째 명령 ${c?.id ?? ''}: ${e.message}\n아무 명령도 실행하지 않았습니다.`); } }
  part.note = String(input.note || ready[0].C.name).slice(0, 60); part.lines = ready.map(({ C, p }) => ({ id: C.id, name: C.name, p })); bump();
  if (app.prefs.ai.ask && !ready.every(r => quiet(r.C.id))) { part.state = 'ask'; bump(); if (!await job.allow()) { part.state = 'no'; bump(); return fail('사용자가 이 편집을 하지 않기로 했습니다. 다른 방법을 제안하거나 무엇을 원하는지 물어보세요.'); } part.state = 'run'; bump(); }
  let doc = turn.doc, bad = null, n = 0; const layers = doc?.state.layers;
  for (const [i, { C, p }] of ready.entries()) {
    const row = part.lines[i];
    try {
      check(signal); await calm(app, signal, on => { part.state = on ? 'wait' : 'run'; bump(); }); check(signal);
      if (C.doc && (!doc || !app.docs.includes(doc))) throw new Error(doc ? '작업하던 문서가 닫혔습니다.' : '열린 문서가 없습니다. file.new로 새 문서를 만들거나, 사용자에게 사진을 열어 달라고 하세요.');
      const here = doc && doc === app.doc && !app.atHome, q = here && spot(app, doc, who, p); if (q) { app.view.cursor(who, ...q, C.name); await rest(i < 8 ? 130 : 25); check(signal); }
      row.on = true; bump(); const r = await app.run(C.id, p, { by: who, doc });
      if (C.id === 'file.new') { doc = turn.doc = app.doc; doc.actors[who] = { active: doc.state.active, sel: null }; turn.follow(doc); }
      turn.gather(); if (here) { const e = spot(app, doc, who, p, r); if (e) app.view.cursor(who, ...e, C.name); }
      row.on = false; row.ok = true; row.r = told(doc, r); n++; out.push(`${i + 1}. ${C.id}: ${row.r}`);
    } catch (e) { row.on = false; row.err = e.message; turn.gather(); bad = e; out.push(`${i + 1}. ${C.id} 실패: ${e.message}`); if (i + 1 < ready.length) out.push(`${i + 2}번째부터는 실행하지 않았습니다.`); break; }
    bump();
  }
  if (signal?.aborted) return fail(out.join('\n'));
  if (doc && doc.state.layers !== layers) out.push('지금 레이어(위에서 아래로):\n' + tree(app, doc.state.layers, 40));
  const content = [text(out.join('\n'))], sels = ready.slice(0, n).at(-1)?.C.id.startsWith('select.'), all = ready.every(r => r.C.id.startsWith('doc.') || r.C.id === 'layer.select');
  if (n && see && input.look !== false && !(all && input.look !== true) && doc) { await rest(0); const s = await shoot(app, doc, { who, selection: sels && !!doc.actors[who]?.sel }); content.push(text(s.text), s.image); if (!sels) job.saw(doc); }
  return { content, ...(bad ? { error: true } : {}) };
}
/** 사용자가 그리거나 변형 창을 연 동안은 기다린다 */
async function calm(app, signal, on) {
  if (!app.holds.size) return; on(true); const why = [...new Set(app.holds.values())].join(', '); let t;
  try { await Promise.race([app.idle(signal), new Promise((_, no) => { t = setTimeout(() => no(new Error(`사용자가 화면에서 작업하는 중이라(${why}) 60초를 기다렸지만 편집하지 못했습니다. 사용자에게 알리고 기다리세요.`)), 60000); })]); } finally { clearTimeout(t); on(false); }
}
