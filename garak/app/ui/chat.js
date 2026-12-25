// AI와 이야기하는 판을 그린다. 대화의 내용과 진행은 app/ai/chat.js가 갖고 있고, 여기서는 보여 주고 받아 적기만 한다.

import { h, icon, later, render, clamp } from './dom.js';
import { drag, ib } from './controls.js';
import { menu, toast, toastClear } from './pop.js';
import { logo } from './top.js';
import { moved } from './hangul.js';
import { guide, TOOL } from './ai-dialogs.js';
import { b64 } from '../ai/look.js';
import { FX, INST, MFX } from './params.js';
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
const LOOK = new Set(['get_project', 'listen', 'see_screen']), short = v => typeof v === 'number' ? +v.toFixed(2) : v === true ? '켬' : v === false ? '끔' : v;
const WORD = { vol: '음량', pan: '팬', name: '이름', bpm: 'BPM', at: '자리', len: '길이', from: '부터', to: '까지', times: '번', bars: '마디', grid: '칸', strength: '세기', swing: '스윙', amount: '양', repeat: '되풀이', mute: '음소거', solo: '솔로', on: '', cx: '복잡함', ld: '세기', hum: '흐트러짐', fill: '필인', tr: '반음', up: '반음', vel: '세기', loud: '목표 LUFS', tone: '음색', oct: '옥타브' };
/** 명령에 넘긴 값을 한 줄로: 손가락 베이스, 자리 5:1 */
function values({ id, p }) {
  if (!p) return ''; const out = [], def = p.type && (FX[p.type] || MFX[p.type] || INST[p.type]) || null, names = new Map((def?.params || []).map(x => [x.k, x])); if (def) out.push(def.name);
  const add = (k, v) => { if (v == null || v === '' || out.length > 5 || /^\$\d+$/.test(v)) return; if (Array.isArray(v)) { out.push(k === 'notes' ? `음 ${v.length}개` : k === 'points' ? `점 ${v.length}개` : ''); return; } if (typeof v === 'object') { out.push(k === 'rows' ? `${Object.keys(v).length}줄` : ''); return; } const d = names.get(k); if (d) { const o = d.opts?.find(o => o[0] === String(v)); out.push(`${d.name} ${o ? o[1] : typeof v === 'number' && d.min < 0 && v > 0 ? '+' + short(v) : short(v)}`); } else out.push(typeof v === 'number' || typeof v === 'boolean' || ['at', 'len', 'from', 'to'].includes(k) ? `${WORD[k] ?? k} ${short(v)}`.trim() : String(v).slice(0, 44)); };
  for (const [k, v] of Object.entries(p)) if (!['type', 'params', 'track', 'tracks', 'region', 'regions', 'fx', 'midi', 'keepFx'].includes(k)) add(k, v); if (p.params) for (const [k, v] of Object.entries(p.params)) add(k, v); return out.filter(Boolean).join(', ');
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
    open && L.length ? h('div.aclist', L.map((l, i) => h('div.acline', { key: 'l' + i, class: l.err ? 'bad' : l.ok || p.state === 'ok' ? '' : 'todo', title: l.r || '' }, h('span', l.name), h('small', values(l))))) : null,
    bad ? h('p.aerr.sel', { title: bad }, L.length || p.tool !== 'edit' ? String(bad).split('\n')[0] : '명령을 잘못 적어 실행하지 않았습니다. 고쳐서 다시 할 수 있습니다.') : null, open && p.pic ? h('figure', h('img', { src: p.pic, alt: 'AI가 받은 결과 그림' }), h('figcaption', `${NAME[t.who]}가 받은 그림`)) : null,
    p.state === 'ask' ? h('div', answers(t, p, '실행'), h('button.link', { onclick: () => { app.setPref('ai', { ...app.prefs.ai, ask: false }); p.answer?.(true); } }, '앞으로 묻지 않고 실행')) : null);
}
/** 보기만 한 일은 한 줄로 묶는다 */
function look(t, L) {
  const p = L.at(-1), bad = p.state === 'fail' && (p.err || '보지 못했습니다'), pic = L.findLast(x => x.pic)?.pic, live = L.some(x => x.state === 'run');
  return h('div.lk', { key: L[0].key, class: live ? 'run' : '' }, h(pic ? 'button' : 'div', { ...(pic ? { 'aria-expanded': String(!!L[0].open), onclick: () => { L[0].open = !L[0].open; t.draw(); } } : {}) }, icon(p.tool === 'listen' ? 'wave' : 'eye', 14), h('span', bad || `${p.note}${L.length > 1 ? ` ${L.length}번` : ''}`)), L[0].open && pic ? h('img', { src: pic, alt: p.tool === 'listen' ? '위는 파형, 아래는 시간에 따른 높낮이' : 'AI가 본 그림' }) : null);
}

/* ---------- 한 번의 말에 대한 일: 전후 비교와 되돌리기 ---------- */
function foot(app, t, turn) {
  if (!turn.done) return null; const r = turn.result;
  if (r) return h('div.tf', h('p.undone', icon('undo', 14), r.n ? '이 작업을 되돌렸습니다' : '되돌릴 것이 없습니다'), r.left.length ? h('ul', r.left.map(x => h('li', x))) : null);
  if (!turn.made.length || turn.gone) return null; const before = turn.before, on = app.peek && app.peek === before;
  return h('div.tf', h('div.row', before ? h('button.btn.sm', { 'aria-pressed': String(!!on), class: on ? 'on' : '', title: '하기 전의 곡을 보고 듣습니다. 다시 누르면 지금으로 돌아옵니다', onclick: () => { app.peekAt(on ? null : before); t.draw(); } }, icon('compare', 13), on ? '지금으로' : '전 모습 듣기') : null, h('button.btn.sm', { onclick: () => { app.peekAt(null); try { turn.undo(); } catch (e) { app.fail(e); } t.draw(); } }, icon('undo', 13), '되돌리기')));
}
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
const ideas = app => { const P = !app.atHome && app.P, T = P ? P.tracks.filter(t => ['audio', 'inst'].includes(t.kind)) : []; return !P ? ['이 앱으로 할 수 있는 일을 알려 줘', '처음 곡을 만드는 순서를 알려 줘'] : !T.some(t => t.regions.length) ? ['여름밤 드라이브 느낌으로 8마디 반주를 만들어 줘', '로파이 비트를 80 BPM으로 깔아 줘', '화음 진행을 세 가지 제안해 줘'] : app.region?.r.kind === 'audio' ? ['이 녹음의 음정을 자연스럽게 고쳐 줘', '목소리가 앞으로 나오게 효과를 걸어 줘', '이 소리에 어울리는 화음을 찾아 줘'] : ['이 곡을 재 보고 믹스에서 고칠 점을 짚어 줘', '화음에 맞는 멜로디를 새 트랙에 써 줘', app.track ? `'${app.track.name}'에 어울리는 베이스를 넣어 줘` : '베이스를 넣어 줘', '후렴을 만들고 앞에 필인을 넣어 줘']; };

/* ---------- 판 ---------- */
export function mountChat(app, host) {
  app.chatWho = null; app.chatOpen = false; const talk = () => app.talks[app.chatWho]; let stick = true, log = null, box = null, sr = '';
  const paint = () => { if (!app.chatOpen) return; const t = talk(), n = NAME[t.who]; host.className = 'plate ' + t.who; host.style.width = app.prefs.chatW + 'px'; document.body.style.setProperty('--chatw', app.prefs.chatW + 'px'); host.setAttribute('aria-label', `${n}와 채팅`);
    render(host, h('header.chd', h('i.botlogo', logo(app, t.who, 19)), h('div.grow', h('b', n), h('small', { title: stateLine(t) }, stateLine(t))), ib('new', '새 대화', () => t.reset(), { size: 17, off: !t.items.length }), ib('settings', 'AI 연결 설정', () => app.dlg('aiSettings', { who: t.who }), { size: 17 }), ib('x', '채팅 닫기', () => app.chat(t.who), { size: 16 })),
      h('div.clog', { key: 'log-' + t.who, role: 'log', 'aria-live': 'off', tabIndex: 0, 'aria-label': '대화', mount: el => { log = el; }, onscroll: e => { const el = e.currentTarget; stick = el.scrollHeight - el.scrollTop - el.clientHeight < 48; } },
        t.items.length ? t.items.map(x => item(app, t, x)) : h('div.empty', { key: 'empty' }, t.ready === false ? [h('h2', `${n}를 연결하세요`), h('p', t.mode === 'cli' ? `이 맥에 설치한 ${TOOL[t.who]}로 대화합니다. 로그인은 그 프로그램에서 직접 하고, 이 앱은 계정 정보를 보지 않습니다.` : `${FIRM[t.who]} API 키로 대화합니다.`), guide(app, t, draw), h('button.link', { onclick: () => app.setPref('ai', { ...app.prefs.ai, mode: { ...app.prefs.ai.mode, [t.who]: t.mode === 'cli' ? 'api' : 'cli' } }) }, t.mode === 'cli' ? 'API 키로 연결하기' : `요금제로 연결하기(${TOOL[t.who]})`)] : t.ready ? [h('h2', '무엇을 만들까요?'), h('p', `${n}가 이 곡을 읽고 직접 고칩니다. 언제든 되돌릴 수 있고, 함께 손으로 고쳐도 됩니다. ${n}는 소리를 귀로 듣지 못하고 숫자로 재므로, 마지막 판단은 직접 들어 보고 하세요.`), h('div.ideas', ideas(app).map(s => h('button', { key: s, onclick: () => { t.draft = s; box.value = s; box.focus(); draw(); } }, s))), t.mode === 'cli' && t.link.cli.billed ? guide(app, t, draw) : null, h('p.faint', '대화는 앱을 끄면 사라집니다.')] : h('p', '연결을 확인하는 중입니다.')),
        t.items.length && t.ready === false && !t.busy ? h('div.empty.low', { key: 'guide' }, guide(app, t, draw)) : null, t.busy && t.hint ? h('div.nowcard', { key: 'now' }, h('i.beat'), h('span', t.hint), t.thought && t.hint === '생각하는 중' ? h('p', t.thought.replace(/\*\*/g, '').trim().split('\n').at(-1).slice(-160)) : null) : null),
      stick ? null : h('button.btn.sm.tolow', { onclick: () => { stick = true; log.scrollTop = log.scrollHeight; draw(); } }, '맨 아래로'),
      composer(t), h('div.sr', { role: 'status' }, sr), h('div.wgrip', { role: 'separator', 'aria-label': '채팅 너비', 'aria-orientation': 'vertical', onpointerdown: e => { const w = app.prefs.chatW; drag(e, (m, dx) => { app.prefs.chatW = Math.round(clamp(w - dx, 300, 560)); app.savePrefs(); draw(); app.layout?.(); }); } }));
    if (stick && log) log.scrollTop = log.scrollHeight;
  };
  const draw = later(paint);
  const send = () => { const t = talk(), text = box.value.trim(); if ((!text && !t.pics.length) || !t.ready) return; const pics = t.pics; t.draft = ''; t.pics = []; box.value = ''; moved(); stick = true; t.send(text, pics); draw(); };
  const attach = async files => { const t = talk(); for (const f of [...files].slice(0, 4)) try { t.pics.push(await shrink(app, f)); } catch (e) { toast(`${f.name}: ${e.message}`, { kind: 'warn' }); } t.pics.splice(6); draw(); box?.focus(); };
  function composer(t) {
    const p = app.prefs.ai, see = p.see !== false, off = !t.ready, has = !!(t.draft.trim() || t.pics.length);
    return h('div.cbox', { key: 'box-' + t.who, class: off ? 'off' : '' }, t.pics.length ? h('div.pics', t.pics.map((x, i) => h('span', { key: x.id }, h('img', { src: x.url, alt: '보낼 그림' }), h('button.mini', { 'aria-label': '그림 빼기', onclick: () => { t.pics.splice(i, 1); draw(); } }, icon('x', 12))))) : null,
      h('textarea', { rows: 1, 'aria-label': `${NAME[t.who]}에게 보낼 말`, placeholder: off ? '먼저 연결하세요' : t.busy ? '더 할 말이 있으면 적으세요' : '무엇을 만들거나 고칠지 적으세요', disabled: off, value: t.draft, mount: el => { box = el; }, oninput: e => { t.draft = e.target.value; draw(); },
        onkeydown: e => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (t.busy) t.stop(); else app.rest?.(); } },
        onpaste: e => { const f = [...e.clipboardData.files].filter(f => f.type.startsWith('image/')); if (f.length) { e.preventDefault(); attach(f); } } }),
      h('div.cbar', ib('attach', '그림 붙이기', () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.multiple = true; i.onchange = () => attach(i.files); i.click(); }, { size: 17, off }),
        ib(see ? 'eye' : 'eyeoff', see ? `화면 그림을 ${TO[t.who]} 보낼 수 있음. 누르면 막음` : '화면 그림을 보내지 않음. 누르면 허용', () => app.setPref('ai', { ...p, see: !see }), { size: 17, on: see }),
        h('button.how', { 'aria-haspopup': 'menu', title: '편집 방식', onclick: e => menu(e.currentTarget, [{ label: '바로 실행', check: !p.ask, hint: '되돌릴 수 있으므로 묻지 않고 고칩니다', on: () => app.setPref('ai', { ...p, ask: false }) }, { label: '물어보고 실행', check: !!p.ask, hint: '편집할 때마다 채팅에서 허락을 받습니다', on: () => app.setPref('ai', { ...p, ask: true }) }]) }, p.ask ? '물어보고 실행' : '바로 실행', icon('down', 12)), h('span.grow'),
        t.busy ? h('button.sendb.stop', { key: 'stop', 'aria-label': '멈추기', title: '멈추기 (esc)', disabled: !!t.halt, onclick: () => t.stop() }, icon('stop', 15)) : null, !t.busy || has ? h('button.sendb', { key: 'send', 'aria-label': '보내기', title: '보내기 (return)', disabled: off || !has, onclick: send }, icon('send', 16)) : null));
  }
  app.chat = (who, stay) => {
    if (app.chatOpen && app.chatWho === who && !stay) { app.chatOpen = false; host.hidden = true; app.emit('shell'); app.rest?.(); return; }
    if (box && app.chatWho) app.talks[app.chatWho].draft = box.value; app.chatOpen = true; app.chatWho = who; if (app.prefs.sideR) app.setPref('sideR', ''); host.hidden = false; toastClear(); stick = true; sr = ''; app.emit('shell'); paint(); const t = talk(), enter = () => box?.focus({ preventScroll: true });
    // 연결을 확인하는 동안에는 글 칸이 잠겨 있다. 확인이 끝나면 다시 그려서 푼 뒤 커서를 넣는다.
    // 그사이 다른 곳을 눌렀거나 다른 칸, 메뉴, 대화상자로 옮겨 갔으면 뺏지 않는다
    if (!t.ready) {
      let left = false; const away = e => { if (e.target !== window && !host.contains(e.target)) left = true; }, on = ['pointerdown', 'focusin']; for (const k of on) addEventListener(k, away, true);
      t.refresh().then(() => { for (const k of on) removeEventListener(k, away, true); if (!app.chatOpen || talk() !== t) return; paint(); if (!left) enter(); });
    }
    enter();
  };
  app.closeChat = () => { if (app.chatOpen) app.chat(app.chatWho); };
  app.chatDrop = files => { const L = [...files], P = L.filter(f => f.type.startsWith('image/')); if (P.length) attach(P); if (P.length < L.length) toast('채팅에는 그림만 붙일 수 있습니다. 소리는 트랙에 놓으세요', { kind: 'warn' }); };
  app.on('chat', who => { if (who === app.chatWho) draw(); }); app.on('prefs shell state doc', draw); app.on('closed', draw);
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
