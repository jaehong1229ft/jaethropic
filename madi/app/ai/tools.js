// AI가 부른 도구를 실행한다. 사용자와 같은 명령(commands.js)을 AI의 이름으로 부르므로, 결과가 사용자의 타임라인과 기록에 그대로 남는다.

import { COMMANDS } from '../commands.js';
import { layout } from '../model/seq.js';
import { seqOf } from '../model/view.js';
import { SEC } from '../model/time.js';
import { forAI } from './manual.js';
import { describe, frames, itemLine, listen, Q } from './look.js';
import { STOPPED } from './names.js';

const text = t => ({ type: 'text', text: t }), fail = t => ({ content: [text(t)], error: true }), rest = ms => new Promise(r => setTimeout(r, ms)), J = JSON.stringify;
const check = s => { if (s?.aborted) throw new Error(STOPPED); };
/** 타임라인을 바꾸지 않는 명령. 물어보고 실행할 때도 묻지 않는다 */
const quiet = id => ['play.start', 'play.stop', 'play.go'].includes(id), sec = t => +(t / SEC).toFixed(2);

/* ---------- 명령 검사 ---------- */
const TYPE = { num: '숫자', int: '정수', bool: 'true나 false', str: '글', time: '시각(초)', dur: '길이(초)', item: '타임라인 클립 번호', items: '타임라인 클립 번호 목록', clip: '브라우저 클립 번호', clips: '브라우저 클립 번호 목록', event: '이벤트 번호', project: '프로젝트 번호', json: '값', color: '색(#rrggbb)', point: '[가로, 세로]' };
function near(id) { const [g, n = ''] = String(id).toLowerCase().split('.'), L = Object.values(COMMANDS).filter(forAI), hit = L.filter(c => n && (c.id.toLowerCase().includes(n) || c.name.includes(n))), same = L.filter(c => c.group === g); return [...new Set([...hit, ...same])].slice(0, 14).map(c => c.id).join(', ') || L.slice(0, 12).map(c => c.id).join(', '); }
/** 명령 하나와 값을 살펴 바르게 고친다. 틀린 곳이 있으면 어떻게 써야 하는지 알려 주는 오류를 던진다 */
export function vet(c, i = 0) {
  const C = COMMANDS[c?.id]; if (!C || !forAI(C)) throw new Error(C ? `'${c.id}' 명령은 사용자만 쓸 수 있습니다.` : `'${c?.id}' 명령은 없습니다. 비슷한 명령: ${near(c?.id)}`);
  const given = c.params ?? {}, out = {}; if (typeof given !== 'object' || Array.isArray(given)) throw new Error('params는 {값이름: 값} 모양이어야 합니다.'); const by = new Map(C.params.map(p => [p.key, p])), usage = `${C.id}가 받는 값: ${C.spec || '없음'}`;
  for (const [k, v0] of Object.entries(given)) {
    const p = by.get(k); let v = v0; if (!p) throw new Error(`${k}라는 값은 없습니다. ${usage}`); if (v === undefined || v === null) continue; const ref = x => typeof x === 'string' && /^\$\d+$/.test(x); for (const x of [].concat(v)) if (ref(x) && !(+x.slice(1) >= 1 && +x.slice(1) <= i)) throw new Error(`${k}의 ${x}는 앞 명령을 가리켜야 합니다(지금은 ${i + 1}번째 명령).`);
    const no = () => { throw new Error(`${k}는 ${p.type === 'enum' ? p.options.join(', ') + ' 가운데 하나' : TYPE[p.type]}여야 합니다(받은 값: ${J(v0).slice(0, 60)}). ${usage}`); };
    switch (p.type) {
      case 'num': case 'int': v = typeof v === 'boolean' || v === '' ? NaN : Number(v); if (!Number.isFinite(v)) no(); if (p.type === 'int') v = Math.round(v); break;
      case 'bool': if (v === 'true') v = true; if (v === 'false') v = false; if (typeof v !== 'boolean') no(); break;
      case 'enum': if (!p.options.includes(String(v))) no(); v = typeof v === 'number' ? v : String(v); break;
      case 'str': if (typeof v === 'object') no(); v = String(v); break;
      case 'time': case 'dur': if (typeof v !== 'number' && typeof v !== 'string') no(); if (typeof v === 'number' && !Number.isFinite(v)) no(); break;
      case 'item': case 'clip': case 'event': case 'project': v = typeof v === 'object' ? v.id : String(v); if (!v) no(); break;
      case 'items': case 'clips': v = [].concat(v).map(x => typeof x === 'object' ? x?.id : String(x)); if (!v.length || v.some(x => !x)) no(); break;
      case 'json': if (typeof v === 'string' && /^\s*[[{]/.test(v)) try { v = JSON.parse(v); } catch { no(); } break;
    }
    out[k] = v;
  }
  const miss = C.params.filter(p => p.need && !(p.key in out)); if (miss.length) throw new Error(`${miss.map(p => p.key).join(', ')} 값이 빠졌습니다. ${usage}`); return { C, p: out };
}
/** "$1" 같은 말을 앞 명령이 만든 것의 번호로 바꾼다 */
function fill(C, p, res) {
  const out = { ...p }, WHAT = { item: '타임라인 클립을', clip: '브라우저 클립을', project: '프로젝트를', event: '이벤트를', fx: '효과를', trans: '트랜지션을', marker: '마커를' };
  const get = (x, kind) => { if (typeof x !== 'string' || !/^\$\d+$/.test(x)) return [x]; const r = res[+x.slice(1) - 1] || {}, v = r[kind + 's'] || (r[kind] ? [r[kind]] : null); if (!v?.length) throw new Error(`${x}번 명령은 ${WHAT[kind]} 만들지 않았습니다.`); return v; };
  for (const q of C.params) { if (!(q.key in out)) continue; const kind = q.type.replace(/s$/, ''), k = WHAT[kind] ? kind : WHAT[q.key] ? q.key : null; if (!k) continue; const L = [].concat(out[q.key]).flatMap(x => get(x, k)); out[q.key] = /s$/.test(q.type) ? L : L[0]; } return out;
}
function told(app, r) {
  if (r == null || typeof r !== 'object') return r == null ? '됨' : String(r); const L = app.L, { item, items, clip, clips, project, event, trans, transitions, fx, note, ...more } = r, out = [], I = items || (item ? [item] : []);
  if (I.length) out.push('클립 ' + I.slice(0, 20).map(id => { const e = L?.by.get(id); return e ? `${id} ${sec(e.abs)}~${sec(e.end)}초` : id; }).join(', ') + (I.length > 20 ? ` 외 ${I.length - 20}개` : '')); const C = clips || (clip ? [clip] : []); if (C.length) out.push('브라우저 클립 ' + C.slice(0, 20).join(', ')); if (project) out.push(`프로젝트 ${project} ${Q(app.lib.projects[project]?.name, 40)}`); if (event) out.push('이벤트 ' + event); if (trans || transitions) out.push('트랜지션 ' + (transitions || [trans]).join(', ')); if (fx) out.push('효과 ' + [].concat(fx).join(', '));
  const x = J(more); if (x && x !== '{}') out.push(x.slice(0, 1200)); if (note) out.push(note); return out.join(', ') || '됨';
}

/**
 * 도구 하나를 실행한다.
 * job: { who, turn, name, input, each, signal, part(채팅에 보일 줄), bump(다시 그리기), allow(물어보기), saw(곡 전체를 보냈다고 적기) }
 */
export async function runTool(app, job) {
  const { name, input = {}, signal } = job, see = app.prefs.ai.see !== false, blind = () => fail('사용자가 화면 그림을 보내지 않도록 해 두어 볼 수 없습니다. get_project와 listen, edit를 쓰세요.');
  try {
    if (name === 'use_screen' || name === 'see_screen') { if (!see) return blind(); return await app.hand.use(job); }
    const doc = job.turn.doc; if (!doc || app.doc !== doc) return fail(doc ? '작업하던 보관함이 닫혔습니다.' : '열린 보관함이 없습니다. 사용자에게 보관함을 열어 달라고 하세요.');
    if (name === 'edit') return await edit(app, job, doc);
    if (name === 'get_project') { const t = describe(app, doc, job.who, input); if (!input.item && input.from == null && input.what !== 'library') job.saw(doc); return { content: [text(t)] }; }
    if (name === 'see_frames') { if (!see) return blind(); const r = await frames(app, job.who, { ...input, signal }); job.part.pic = `data:${r.image.mime};base64,${r.image.data}`; return { content: [text(r.text), r.image] }; }
    if (name === 'listen') { const r = await listen(app, job.who, { ...input, signal }); return { content: [text(r.text)] }; }
    return fail(`없는 도구입니다: ${name}`);
  } catch (e) { if (!e.soft && !signal?.aborted && !(e instanceof Error && /[가-힣]/.test(e.message))) console.error(e); return fail(e.message || String(e)); }
}

async function edit(app, job, doc) {
  const { who, turn, input, part, bump, signal } = job, list = input.commands || [], out = [], res = []; if (!list.length) return fail('commands가 비어 있습니다.');
  // 하나라도 틀리면 아무것도 하지 않는다. 반만 된 편집은 고치기 더 어렵다
  const ready = []; for (const [i, c] of list.entries()) { try { ready.push(vet(c, i)); } catch (e) { return fail(`${i + 1}번째 명령 ${c?.id ?? ''}: ${e.message}\n아무 명령도 실행하지 않았습니다.`); } }
  // AI가 마지막으로 본 타임라인이 아니면 고치지 않는다. 사용자가 그사이 다른 프로젝트를 열었을 수 있다
  const moved = () => turn.view !== undefined && turn.view !== (app.view?.id || null) ? `사용자가 그사이 ${app.S ? `${Q(app.S.name, 40)} 타임라인을 열었습니다` : '프로젝트를 닫았습니다'}. get_project로 지금 모습을 본 뒤 다시 하세요.` : null, far = !ready.every(r => /^(project|lib|clip)\./.test(r.C.id)); if (far && moved()) return fail(moved());
  part.note = String(input.note || ready[0].C.name).slice(0, 60); part.lines = ready.map(({ C, p }) => ({ id: C.id, name: C.name, p })); bump();
  if (app.prefs.ai.ask && !ready.every(r => quiet(r.C.id))) { part.state = 'ask'; bump(); if (!await job.allow()) { part.state = 'no'; bump(); return fail('사용자가 이 편집을 하지 않기로 했습니다. 다른 방법을 제안하거나 무엇을 원하는지 물어보세요.'); } part.state = 'run'; bump(); }
  let bad = null; const made = new Set();
  for (const [i, { C, p }] of ready.entries()) {
    const row = part.lines[i];
    try {
      check(signal); await calm(app, signal, on => { part.state = on ? 'wait' : 'run'; bump(); }); check(signal); if (app.doc !== doc) throw new Error('작업하던 보관함이 닫혔습니다.'); if (!/^(project|lib|clip)\./.test(C.id) && moved()) throw new Error(moved());
      row.on = true; bump(); const halt = () => { for (const t of app.tasks.values()) if (t.by === who) t.stop(); }; signal?.addEventListener('abort', halt); const q = fill(C, p, res); let r; try { r = await app.run(C.id, q, { by: who }); } finally { signal?.removeEventListener('abort', halt); }
      check(signal); if (/^project\./.test(C.id)) turn.view = app.view?.id || null; res.push({ ...(q.item ? { item: q.item } : {}), ...(q.items ? { items: q.items } : {}), ...(r && typeof r === 'object' ? r : {}) }); turn.gather();
      for (const x of [r?.item, ...(r?.items || []), r?.trans, ...(r?.transitions || []), ...[].concat(q.items || [], q.item || [])]) if (x) made.add(x); app.mark(who, made);
      row.on = false; row.ok = true; row.r = told(app, r); out.push(`${i + 1}. ${C.id}: ${row.r}`);
    } catch (e) { row.on = false; row.err = e.message; turn.gather(); bad = e; out.push(`${i + 1}. ${C.id} 실패: ${e.message}`); if (i + 1 < ready.length) out.push(`${i + 2}번째부터는 실행하지 않았습니다.`); break; }
    bump(); await rest(i < 8 ? 40 : 5);
  }
  if (signal?.aborted) return fail(out.join('\n')); const S = seqOf(app.lib, app.view), L = S && layout(S), E = L ? [...made].map(id => L.by.get(id)).filter(Boolean).slice(0, 14) : [];
  if (E.length) out.push('고친 클립의 지금 모습:', ...E.map(e => itemLine(e, app.lib))); if (S) out.push(`타임라인 길이 ${sec(app.end)}초`); return { content: [text(out.join('\n'))], ...(bad ? { error: true } : {}) };
}
/** 사용자가 끌고 있는 동안은 기다린다 */
async function calm(app, signal, on) {
  if (!app.holds.size) return; on(true); const why = [...new Set(app.holds.values())].join(', '); let t;
  try { await Promise.race([app.idle(signal), new Promise((_, no) => { t = setTimeout(() => no(new Error(`사용자가 화면에서 작업하는 중이라(${why}) 60초를 기다렸지만 편집하지 못했습니다. 사용자에게 알리고 기다리세요.`)), 60000); })]); } finally { clearTimeout(t); on(false); }
}
