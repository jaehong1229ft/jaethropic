// AI와 이야기하는 판을 그린다. 대화의 내용과 진행은 app/ai/chat.js가 갖고 있고, 여기서는 보여 주고 받아 적기만 한다.

import { h, icon, later, render, rest } from './dom.js';
import { ib } from './controls.js';
import { menu, toast, toastClear } from './pop.js';
import { logo } from './shell.js';
import { moved, whole } from './hangul.js';
import { guide, TOOL } from './ai-dialogs.js';
import { b64 } from '../ai/look.js';
import { COMMANDS } from '../commands.js';
import { FX, GENS, TRANS } from '../engine/fxdefs.js';
import { AFX } from '../engine/dsp.js';
import { TITLES } from '../engine/text.js';
import { NAME, FIRM, TO } from '../ai/names.js';

/* ---------- 글: 간단한 마크다운만. HTML을 끼워 넣지 않고 글자 마디로 만든다 ---------- */
const MARK = /\*\*([^*\n]+)\*\*|`([^`\n]+)`|\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)|(https:\/\/[^\s<>()'"]+)/g;
function inline(app, s) {
  const out = []; let i = 0, m; MARK.lastIndex = 0; const go = (url, t) => h('a', { href: url, title: url, onclick: e => { e.preventDefault(); app.bridge.openExternal?.(url); } }, t);
  while ((m = MARK.exec(s))) { if (m.index > i) out.push(s.slice(i, m.index)); out.push(m[1] ? h('b', m[1]) : m[2] ? h('code', m[2]) : m[3] ? go(m[4], m[3]) : go(m[5], m[5])); i = MARK.lastIndex; }
  if (i < s.length) out.push(s.slice(i)); return out;
}
export function md(app, text) {
  const out = []; let list = null, para = [], code = null; const flush = () => { if (para.length) { out.push(h('p', para.flatMap((l, i) => i ? [h('br'), ...inline(app, l)] : inline(app, l)))); para = []; } if (list) { out.push(h(list.t, list.t === 'ol' ? { start: list.n } : {}, list.k)); list = null; } };
  for (const l of String(text).split('\n')) {
    if (/^\s*```/.test(l)) { if (code) { out.push(h('pre', code.join('\n'))); code = null; } else { flush(); code = []; } continue; } if (code) { code.push(l); continue; }
    const b = /^\s*[-*•]\s+(.*)$/.exec(l), n = /^\s*(\d+)[.)]\s+(.*)$/.exec(l), t = b ? 'ul' : n ? 'ol' : null;
    if (t) { if (list?.t !== t) { flush(); list = { t, n: n ? +n[1] : 1, k: [] }; } else if (para.length) para = []; list.k.push(h('li', inline(app, b ? b[1] : n[2]))); } else if (!l.trim()) flush(); else if (list && /^\s{2,}/.test(l)) list.k.at(-1).k.push(h('br'), ...inline(app, l.trim()).map(x => typeof x === 'string' ? h('span', x) : x)); else { if (list) flush(); para.push(l.replace(/^#{1,6}\s+/, '')); }
  }
  if (code) out.push(h('pre', code.join('\n'))); flush(); return out;
}

/* ---------- AI가 한 일 ---------- */
const LOOK = new Set(['get_project', 'see_frames', 'listen', 'see_screen']), KINDS = { 'fx.add': FX, 'sound.fx': AFX, 'trans.add': TRANS, 'trans.set': TRANS, 'title.add': TITLES, 'title.gen': GENS };
const short = v => typeof v === 'number' ? +v.toFixed(2) : v === true ? '켬' : v === false ? '끔' : String(v).slice(0, 40), word = d => (d || '').split(/[(,.:;]|이나 |비우면/)[0].trim().slice(0, 9);
/** 명령에 넘긴 값을 한 줄로: '산책', 자리 12.5초, 속도 50 */
function values(app, { id, p }) {
  const C = COMMANDS[id]; if (!p || !C) return ''; const out = [], def = KINDS[id]?.[p.kind], ref = x => typeof x === 'string' && /^\$\d+$/.test(x), name = x => { const e = app.L?.by.get(x), k = app.lib?.clips[x], q = app.lib?.projects[x]; return (e?.it.p?.t || e?.it.name || k?.name || q?.name || '').split('\n')[0].slice(0, 18); }; if (def) out.push(def.name);
  for (const q of C.params) {
    const v = p[q.key]; if (v == null || v === '' || out.length > 6 || (q.key === 'kind' && def)) continue; const w = word(q.desc) || q.key;
    if (/^(item|clip|project|event)s?$/.test(q.type)) { const L = [].concat(v).filter(x => !ref(x)), N = [...new Set(L.map(name).filter(Boolean))]; if (N.length) out.push(`'${N[0]}'` + (L.length > 1 ? ` 외 ${L.length - 1}개` : '')); }
    else if (q.type === 'time' || q.type === 'dur') out.push(`${w} ${typeof v === 'number' ? short(v) + '초' : short(v)}`); else if (q.type === 'json') { if (Array.isArray(v)) out.push(`${v.length}개`); else for (const [k, x] of Object.entries(v).slice(0, 4)) { const d = def?.p?.[k]; if (typeof x !== 'object') out.push(`${d ? d[0] : k} ${d?.[1] === 'o' ? (d[3]?.find?.(o => o[0] === x)?.[1] ?? short(x)) : short(x)}`); } }
    else if (Array.isArray(v)) out.push(`${w} ${v.map(short).join(', ')}`); else if (q.type === 'str') out.push(q.key === 'text' || q.key === 'text2' ? `"${short(v)}"` : short(v)); else if (q.type === 'enum') { const m = new RegExp(`${v}=([^,;()|]+)`).exec(q.desc || ''); out.push(m ? m[1].trim() : `${w} ${v}`); } else out.push(`${w} ${short(v)}`);
  }
  return out.filter(Boolean).join(', ');
}
const STATE = p => { const n = p.lines.length; return { run: n > 1 ? `${p.lines.filter(l => l.ok).length}/${n}` : '하는 중', wait: '손을 떼길 기다리는 중', ask: '허락이 필요합니다', no: '하지 않음', stop: '멈춤', fail: '실패' }[p.state] || (n > 1 ? `${n}가지` : ''); };
const answers = (t, p, yes) => h('div.askb', h('button.btn.sm.pri', { onclick: () => p.answer?.(true) }, yes), h('button.btn.sm', { onclick: () => p.answer?.(false) }, '하지 않기'));
/** 명령 하나가 조각 하나다. 접으면 한 줄로 이어지고, 펼치면 제 줄 옆에 놓인다 */
function act(app, t, p) {
  if (p.tool === 'confirm') return h('div.act.confirm', { key: p.key, class: p.state }, h('div.asay', h('b', p.note), h('p', p.say || '')), p.state === 'ask' ? answers(t, p, '허락') : h('p.faint', p.state === 'ok' ? '허락함' : '하지 않음'));
  const open = p.open ?? p.state === 'ask', L = p.lines, bad = p.err || L.find(l => l.err)?.err, live = ['run', 'wait'].includes(p.state);
  return h('div.act', { key: p.key, class: [p.state, open ? 'open' : ''].join(' ') },
    h('span.stk', { 'aria-hidden': 'true' }, (L.length ? L : [{}]).map((l, i, A) => h('i', { key: 's' + i, class: l.err ? 'bad' : l.ok || p.state === 'ok' ? '' : l.on || (live && !L.length) ? 'on' : 'todo', style: { '--i': i, '--n': A.length } }))),
    h('button.ah', { 'aria-expanded': String(!!open), onclick: () => { p.open = !open; t.draw(); } }, h('b', p.note), h('span', STATE(p)), icon('down', 13)),
    open && L.length ? h('div.aclist', L.map((l, i) => h('div.acline', { key: 'l' + i, class: l.err ? 'bad' : l.ok || p.state === 'ok' ? '' : 'todo', title: l.r || '' }, h('span', l.name), h('small', values(app, l))))) : null,
    bad ? h('p.aerr.sel', { title: bad }, L.length || p.tool !== 'edit' ? String(bad).split('\n')[0] : '명령을 잘못 적어 실행하지 않았습니다. 고쳐서 다시 할 수 있습니다.') : null, open && p.pic ? h('figure', h('img', { src: p.pic, alt: 'AI가 받은 결과 그림' }), h('figcaption', `${NAME[t.who]}가 받은 그림`)) : null,
    p.state === 'ask' ? h('div', answers(t, p, '실행'), h('button.link', { onclick: () => { app.setPref('ai', { ...app.prefs.ai, ask: false }); p.answer?.(true); } }, '앞으로 묻지 않고 실행')) : null);
}
/** 보기만 한 일은 한 줄로 묶는다 */
function look(t, L) {
  const p = L.at(-1), bad = p.state === 'fail' && (p.err || '보지 못했습니다'), pic = L.findLast(x => x.pic)?.pic, live = L.some(x => x.state === 'run');
  return h('div.lk', { key: L[0].key, class: live ? 'run' : '' }, h(pic ? 'button' : 'div', { ...(pic ? { 'aria-expanded': String(!!L[0].open), onclick: () => { L[0].open = !L[0].open; t.draw(); } } : {}) }, icon(p.tool === 'listen' ? 'wave' : p.tool === 'get_project' ? 'timeline' : 'eye', 14), h('span', bad || `${p.note}${L.length > 1 ? ` ${L.length}번` : ''}`)), L[0].open && pic ? h('img', { src: pic, alt: 'AI가 본 그림' }) : null);
}

/* ---------- 한 번의 말에 대한 일: 전후 비교와 되돌리기 ---------- */
function foot(app, t, turn) {
  if (!turn.done) return null; const r = turn.result;
  if (r) return h('div.tf', h('p.undone', icon('undo', 14), r.n ? '이 작업을 되돌렸습니다' : '되돌릴 것이 없습니다'), r.left.length ? h('ul', r.left.map(x => h('li', x))) : null);
  if (!turn.made.length || turn.gone) return null; const before = turn.before, id = app.view?.id, was = before && id && (before.projects[id] || before.clips[id]), can = was && was !== (app.lib.projects[id] || app.lib.clips[id]), on = peeking === turn;
  return h('div.tf', h('div.row', can ? h('button.btn.sm', { 'aria-pressed': String(on), class: on ? 'on' : '', title: 'AI가 손대기 전의 영상을 뷰어에서 봅니다. 다시 누르면 지금으로 돌아옵니다', onclick: () => { peekAt(app, on ? null : turn, before); t.draw(); } }, icon('compare', 13), on ? '지금으로' : '전 모습 보기') : null, h('button.btn.sm', { onclick: () => { peekAt(app, null); try { const r = turn.undo(); if (r.copies?.length) app.openView({ kind: 'project', id: app.view?.id }); } catch (e) { app.fail(e); } t.draw(); } }, icon('undo', 13), '되돌리기')));
}
/** 전 모습 보기: 뷰어에만 하기 전의 영상을 보인다. 타임라인은 지금 그대로다 */
let peeking = null;
const peekAt = (app, turn, before) => { if (turn || peeking) app.setPeek(turn ? () => before : null, 'ai'); peeking = turn; };
const again = (t, x) => h('button.btn.sm', { disabled: t.busy, onclick: () => t.again(x) }, '다시 보내기');
function trouble(app, t, x) {
  const set = n => h('button.btn.sm', { onclick: () => app.dlg('aiSettings', { who: t.who }) }, n), b = { login: set('연결 설정'), install: set('연결 설정'), billing: set('연결 설정'), model: set('모델 바꾸기'), long: h('button.btn.sm', { onclick: () => t.reset() }, '새 대화') }[x.code];
  return h('div.trb', { key: x.key, role: 'alert' }, icon('warn', 15), h('div', h('p.sel', x.text), h('div.row', b, x.again ? again(t, x) : null)));
}
function item(app, t, x) {
  if (x.kind === 'me') return h('div.me', { key: x.key }, x.pics.length ? h('div.pics', x.pics.map((p, i) => h('img', { key: i, src: p.url, alt: '붙인 그림' }))) : null, x.text ? h('p.sel', x.text) : null, x.wait ? h('small', '지금 일이 끝나면 보냅니다') : x.mid ? h('small', '일하는 중에 전했습니다') : null);
  if (x.kind === 'info') return h('p.inf', { key: x.key }, x.text); if (x.kind === 'err') return trouble(app, t, x);
  const out = []; let g = null; for (const p of x.parts) { if (p.kind === 'act' && LOOK.has(p.tool) && p.state !== 'ask') { if (g) g.push(p); else out.push(g = [p]); } else { g = null; out.push(p); } }
  const last = t.items.findLast(i => i.kind === 'ai' && i.turn === x.turn) === x;
  return h('div.ai', { key: x.key }, out.map(p => Array.isArray(p) ? look(t, p) : p.kind === 'act' ? act(app, t, p) : h(p.kind === 'note' ? 'div.md.sub.sel' : 'div.md.sel', { key: p.key }, md(app, p.text))), last ? foot(app, t, x.turn) : null);
}

/* ---------- 머리글 ---------- */
const cap = s => s && s[0].toUpperCase() + s.slice(1);
export const modelName = id => !id ? '' : /^claude-/.test(id) ? id.slice(7).replace(/^([a-z]+)-(\d+)(?:-(\d{1,2}))?(-.*)?$/, (_, n, a, b) => `${cap(n)} ${a}${b ? '.' + b : ''}`) : /^gpt-/.test(id) ? id.replace(/^gpt-([\d.]+)-?(.*)$/, (_, v, n) => `GPT-${v}${n ? ' ' + cap(n) : ''}`) : cap(id);
const many = n => n >= 1e6 ? (n / 1e6).toFixed(1) + '백만' : n >= 1e4 ? Math.round(n / 1e4) + '만' : String(n);
function stateLine(t) {
  if (t.ready == null) return '연결을 확인하는 중'; if (!t.ready) return '아직 연결하지 않았습니다'; const m = modelName(t.model || t.cfg.model), u = t.use, L = t.limit;
  if (t.mode === 'cli') { const c = t.link.cli, how = c.billed ? 'API 요금으로 사용' : L?.used != null ? `요금제 한도 ${Math.round(L.used * 100)}% 사용` : c.plan ? '요금제로 사용' : m ? `${TOOL[t.who]}로 사용` : '연결됨'; return `${m || TOOL[t.who]}, ${how}`; }
  return `${m ? m + ', ' : ''}${!u.n ? 'API 키로 사용' : u.blind ? `${many(u.in + u.out)} 토큰 사용` : u.usd < .01 ? '1센트 미만 사용' : `약 $${u.usd.toFixed(2)} 사용`}`;
}
const ideas = app => {
  const S = app.S, E = S ? app.L.all : [], C = E.filter(e => e.it.type === 'clip'), have = Object.keys(app.lib?.clips || {}).length, one = app.sel.items.length === 1 && app.L?.by.get(app.sel.items[0])?.it;
  if (!C.length) return have ? ['가져온 클립을 보고 30초짜리 영상으로 엮어 줘', '클립마다 무엇이 찍혔는지 알려 줘', '흔들리거나 어두운 장면을 골라 줘'] : ['처음 영상을 만드는 순서를 알려 줘', '이 앱으로 할 수 있는 일을 알려 줘'];
  return [one?.type === 'clip' ? `'${one.name}' 색을 자연스럽게 보정해 줘` : '클립마다 다른 색을 자연스럽게 맞춰 줘', '말이 없는 곳을 잘라 내고 이어 줘', E.some(e => e.it.type === 'cap') ? '자막의 틀린 말을 고쳐 줘' : '말을 받아써서 자막을 넣어 줘', '이 영상을 처음부터 보고 고칠 점을 짚어 줘'];
};

/* ---------- 판 ---------- */
export function mountChat(app, host) {
  app.chatWho = null; app.chatOpen = false; const talk = () => app.talks[app.chatWho]; let stick = true, log = null, box = null, sr = '';
  const paint = () => { if (!app.chatOpen) return; const t = talk(), n = NAME[t.who]; host.className = t.who; host.setAttribute('aria-label', `${n}와 채팅`);
    render(host, h('header.chd', h('i.botlogo', logo(app, t.who, 19)), h('div.grow', h('b', n), h('small', { title: stateLine(t) }, stateLine(t))), ib('new', '새 대화', () => t.reset(), { size: 17, off: !t.items.length }), ib('settings', 'AI 연결 설정', () => app.dlg('aiSettings', { who: t.who }), { size: 17 }), ib('x', '채팅 닫기', () => app.chat(t.who), { size: 16 })),
      h('div.clog', { key: 'log-' + t.who, role: 'log', 'aria-live': 'off', tabIndex: 0, 'aria-label': '대화', mount: el => { log = el; }, onscroll: e => { const el = e.currentTarget; stick = el.scrollHeight - el.scrollTop - el.clientHeight < 48; } },
        t.items.length ? t.items.map(x => item(app, t, x)) : h('div.empty', { key: 'empty' }, t.ready === false ? [h('h2', `${n}를 연결하세요`), h('p', t.mode === 'cli' ? `이 맥에 설치한 ${TOOL[t.who]}로 대화합니다. 로그인은 그 프로그램에서 직접 하고, 이 앱은 계정 정보를 보지 않습니다.` : `${FIRM[t.who]} API 키로 대화합니다.`), guide(app, t, draw), h('button.link', { onclick: () => app.setPref('ai', { ...app.prefs.ai, mode: { ...app.prefs.ai.mode, [t.who]: t.mode === 'cli' ? 'api' : 'cli' } }) }, t.mode === 'cli' ? 'API 키로 연결하기' : `요금제로 연결하기(${TOOL[t.who]})`)] : t.ready ? [h('h2', '무엇을 편집할까요?'), h('p', `${n}가 타임라인을 읽고 직접 편집합니다. 언제든 되돌릴 수 있고, 그동안 함께 손으로 고쳐도 됩니다. ${n}는 영상을 멈춘 장면 몇 장으로 보고 소리는 숫자로 재므로, 마지막 판단은 직접 재생해 보고 하세요.`), h('div.ideas', ideas(app).map(s => h('button', { key: s, onclick: () => { t.draft = s; box.value = s; box.focus(); draw(); } }, s))), t.mode === 'cli' && t.link.cli.billed ? guide(app, t, draw) : null, h('p.faint', '대화는 앱을 끄면 사라집니다.')] : h('p', '연결을 확인하는 중입니다.')),
        t.items.length && t.ready === false && !t.busy ? h('div.empty.low', { key: 'guide' }, guide(app, t, draw)) : null, t.busy && t.hint ? h('div.nowcard', { key: 'now' }, h('i.beat'), h('span', t.hint), t.thought && t.hint === '생각하는 중' ? h('p', t.thought.replace(/\*\*/g, '').trim().split('\n').at(-1).slice(-160)) : null) : null),
      stick ? null : h('button.btn.sm.tolow', { onclick: () => { stick = true; log.scrollTop = log.scrollHeight; draw(); } }, '맨 아래로'),
      composer(t), h('div.sr', { role: 'status' }, sr));
    if (stick && log) log.scrollTop = log.scrollHeight;
  };
  const draw = later(paint);
  const send = () => { const t = talk(), text = whole(box.value).trim(); if (!text && !t.pics.length) return; if (t.ready === null) { if (t.soon) return; t.soon = true; const wait = () => { if (t.ready === null && talk() === t) return setTimeout(wait, 100); t.soon = false; if (talk() === t) send(); }; return wait(); } if (!t.ready) return; const pics = t.pics; t.draft = ''; t.pics = []; box.value = ''; moved(); stick = true; t.send(text, pics); draw(); };
  const attach = async files => { const t = talk(); for (const f of [...files].slice(0, 4)) try { t.pics.push(await shrink(app, f)); } catch (e) { toast(`${f.name}: ${e.message}`, { kind: 'warn' }); } t.pics.splice(6); draw(); box?.focus(); };
  function composer(t) {
    const p = app.prefs.ai, see = p.see !== false, off = t.ready === false, has = !!(t.draft.trim() || t.pics.length);
    return h('div.cbox', { key: 'box-' + t.who, class: off ? 'off' : '' }, t.pics.length ? h('div.pics', t.pics.map((x, i) => h('span', { key: x.id }, h('img', { src: x.url, alt: '보낼 그림' }), h('button.mini', { 'aria-label': '그림 빼기', onclick: () => { t.pics.splice(i, 1); draw(); } }, icon('x', 12))))) : null,
      h('textarea', { rows: 1, 'aria-label': `${NAME[t.who]}에게 보낼 말`, placeholder: off ? '먼저 연결하세요' : t.busy ? '더 할 말이 있으면 적으세요' : '무엇을 편집할지 적으세요', disabled: off && !t.draft, value: t.draft, mount: el => { box = el; }, oninput: e => { t.draft = whole(e.target.value); draw(); },
        onkeydown: e => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (t.busy) t.stop(); else { e.currentTarget.blur(); rest(); } } },
        onpaste: e => { const f = [...e.clipboardData.files].filter(f => f.type.startsWith('image/')); if (f.length) { e.preventDefault(); attach(f); } } }),
      h('div.cbar', ib('attach', '그림 붙이기', () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.multiple = true; i.onchange = () => attach(i.files); i.click(); }, { size: 17, off }),
        ib(see ? 'eye' : 'eyeoff', see ? `장면과 화면 그림을 ${TO[t.who]} 보낼 수 있음. 누르면 막음` : '장면과 화면 그림을 보내지 않음. 누르면 허용', () => app.setPref('ai', { ...p, see: !see }), { size: 17, on: see }),
        h('button.how', { 'aria-haspopup': 'menu', title: '편집 방식', onclick: e => menu(e.currentTarget, [{ label: '바로 실행', check: !p.ask, hint: '되돌릴 수 있으므로 묻지 않고 고칩니다', on: () => app.setPref('ai', { ...p, ask: false }) }, { label: '물어보고 실행', check: !!p.ask, hint: '편집할 때마다 채팅에서 허락을 받습니다', on: () => app.setPref('ai', { ...p, ask: true }) }]) }, p.ask ? '물어보고 실행' : '바로 실행', icon('down', 12)), h('span.grow'),
        t.busy ? h('button.sendb.stop', { key: 'stop', 'aria-label': '멈추기', title: '멈추기 (esc)', disabled: !!t.halt, onclick: () => t.stop() }, icon('stop', 15)) : null, !t.busy || has ? h('button.sendb', { key: 'send', 'aria-label': '보내기', title: '보내기 (return)', disabled: off || !has, onclick: send }, icon('send', 16)) : null));
  }
  app.chat = (who, stay) => {
    if (app.chatOpen && app.chatWho === who && !stay) { app.chatOpen = false; app.emit('shell'); rest(); return; }
    if (box && app.chatWho) app.talks[app.chatWho].draft = whole(box.value); app.chatOpen = true; app.chatWho = who; toastClear(); stick = true; sr = ''; app.emit('shell'); paint(); const t = talk(), enter = () => box?.focus({ preventScroll: true });
    // 연결을 확인하는 동안에도 쓸 수 있다. 연결이 안 됐다가 되면 잠겼던 칸이 풀리므로 다시 커서를 넣는다. 그사이 다른 칸에 쓰고 있으면 뺏지 않는다
    if (!t.ready) t.refresh().then(() => { if (!app.chatOpen || talk() !== t) return; paint(); if (!document.activeElement?.matches('input, textarea')) enter(); }); enter();
  };
  app.closeChat = () => { if (app.chatOpen) app.chat(app.chatWho); };
  app.chatDrop = files => { const L = [...files], P = L.filter(f => f.type.startsWith('image/')); if (P.length) attach(P); if (P.length < L.length) toast('채팅에는 그림만 붙일 수 있습니다. 영상과 소리는 브라우저나 타임라인에 놓으세요', { kind: 'warn' }); };
  app.on('chat', who => { if (who === app.chatWho) draw(); }); app.on('prefs shell state lib view sel', draw); app.on('state lib view', () => { if (peeking) peekAt(app, null); }); app.on('peek', () => { if (app.peekWho !== 'ai') peeking = null; draw(); });
  const elsewhere = who => !app.chatOpen || app.chatWho !== who || document.hidden;
  app.on('aiask', who => { if (elsewhere(who)) toast(`${NAME[who]}가 허락을 기다립니다`, { ms: 9000, action: { label: '보기', on: () => app.chat(who, true) } }); else { stick = true; draw(); } });
  app.on('aidone', who => { const x = app.talks[who].items.at(-1), said = x?.kind === 'ai' ? x.parts.findLast(p => p.kind === 'text')?.text : x?.text; if (elsewhere(who)) toast(x?.kind === 'err' ? `${NAME[who]}: ${x.text}` : `${NAME[who]}가 답했습니다`, { kind: x?.kind === 'err' ? 'warn' : '', ms: 6000, action: { label: '보기', on: () => app.chat(who, true) } }); else { sr = said ? `${NAME[who]}: ${said.slice(0, 300)}` : ''; draw(); } });
  // 터미널에서 설치나 로그인을 마치고 돌아오면 저절로 다시 확인한다
  addEventListener('focus', () => { const t = app.chatOpen && talk(); if (t && t.ready === false && t.mode === 'cli' && !t.checking && !t.busy) t.refresh(true); });
}
let pid = 0;
/** 채팅에 붙일 그림: 긴 변 1568px 아래로 줄인 JPEG */
async function shrink(app, file) {
  const im = await createImageBitmap(file).catch(() => { throw new Error('읽을 수 없는 그림입니다'); }), k = Math.min(1, 1568 / Math.max(im.width, im.height)), w = Math.max(1, Math.round(im.width * k)), H = Math.max(1, Math.round(im.height * k));
  const c = new OffscreenCanvas(w, H), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, H); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, H); im.close();
  const data = await b64(await c.convertToBlob({ type: 'image/jpeg', quality: .88 })); return { id: 'g' + ++pid, mime: 'image/jpeg', data, url: `data:image/jpeg;base64,${data}` };
}
