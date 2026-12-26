// AI 연결 설정과, 화면 전체를 맡기는 방법 안내.
//
// 이 앱은 로그인을 대신하지 않는다. 사용자가 자기 맥에 직접 설치하고 직접 로그인한 프로그램
// (Claude Code, Codex)을 부르거나, 사용자가 넣은 API 키를 쓴다.

import { h, icon } from './dom.js';
import { check, field, pick, seg } from './controls.js';
import { dialog, toast } from './pop.js';
import { whole } from './hangul.js';
import { AI, frameLogos, logo } from './shell.js';
import { layout } from '../model/seq.js';
import { human } from '../model/time.js';
import { FIRM, TO } from '../ai/names.js';

export const TOOL = { claude: 'Claude Code', gpt: 'Codex' };
const SETUP = {
  claude: { install: 'curl -fsSL https://claude.ai/install.sh | bash', note: '끝에 PATH를 설정하라는 영어 안내가 나와도 그대로 넘어가세요.', name: 'claude', sub: ' auth', how: '브라우저가 열리면 Claude 유료 요금제 계정으로 로그인하세요.', page: 'https://github.com/anthropics/claude-code', keys: 'https://platform.claude.com/keys/api-keys', like: 'sk-ant-…' },
  gpt: { install: 'curl -fsSL https://chatgpt.com/codex/install.sh | sh', note: '끝에 Codex를 켤지 물으면 return만 누르세요.', name: 'codex', sub: '', how: '브라우저가 열리면 ChatGPT 계정으로 로그인하세요.', page: 'https://github.com/openai/codex', keys: 'https://platform.openai.com/api-keys', like: 'sk-…' },
};
/** 로그인 명령. 새 터미널은 막 설치한 프로그램을 이름만으로 찾지 못할 수 있어 있는 자리를 다 적는다 */
const sign = (s, cli) => { const go = (cli?.call || '~/.local/bin/' + s.name) + s.sub; return { login: `${go} login`, swap: `${go} logout && ${go} login` }; };
const web = (app, url, text) => h('button.link', { type: 'button', title: url, onclick: () => app.bridge.openExternal?.(url) }, text, icon('external', 12));
const copy = async (text, said) => {
  try { await navigator.clipboard.writeText(text); toast(said); } catch { toast('복사하지 못했습니다. 글을 직접 골라 복사하세요.', { kind: 'warn' }); }
};
const command = c => h('div.cmd', h('code.sel', c), h('button.btn.sm', { type: 'button', 'aria-label': `명령 복사: ${c}`, onclick: () => copy(c, '복사했습니다. 터미널에 붙여 넣으세요.') }, '복사'));
const step = (done, title, ...body) => h('li', { class: done ? 'done' : '' }, h('i.tick', done ? icon('check', 12) : null), h('div.stackv', h('b', title), done ? null : body));

/* ---------- 연결하는 법: 채팅과 설정 창이 함께 쓴다 ---------- */
const typed = {};                                   // 저장하기 전에 적어 둔 키. 저장하면 바로 지운다
function keyForm(app, t, redraw) {
  const { who } = t, s = SETUP[who], hint = t.link?.key;
  const save = async e => {
    e?.preventDefault(); const v = typed[who]; if (!v) { e?.target?.querySelector?.('input')?.focus(); return; }
    try {
      const r = await t.ask('setKey', v); typed[who] = '';
      for (const el of document.querySelectorAll(`input[data-key=${who}]`)) el.value = '';
      if (!r.kept) toast('이 컴퓨터에서는 암호화 보관을 쓸 수 없어, 앱을 끄면 키를 다시 넣어야 합니다.', { ms: 6000 });
      t.live = false; await t.refresh();
    } catch (x) { toast(x.message, { kind: 'warn', ms: 5000 }); }
    redraw?.();
  };
  const forget = async () => { await t.ask('dropKey'); t.live = false; await t.refresh(); redraw?.(); };
  if (hint) return [h('div.keyrow', icon('apikey', 15), h('span', `키 ${hint}`), h('span.grow'), h('button.btn.sm', { onclick: forget }, '키 지우기')),
    app.bridge.mac ? h('p.faint', "마디를 새 판으로 바꾼 뒤에는 맥이 '마디 Safe Storage'를 쓰겠다며 암호를 한 번 묻습니다. 맥 로그인 암호를 넣고 '항상 허용'을 누르세요.") : null];
  return h('form.stackv', { onsubmit: save },
    h('div.row', h('input.num.long', { type: 'password', 'data-key': who, 'aria-label': `${FIRM[who]} API 키`, placeholder: s.like, autocomplete: 'off', spellcheck: false, oninput: e => { typed[who] = e.target.value.trim(); } }), h('button.btn.pri', { type: 'submit' }, '저장')),
    h('p.faint', '키는 macOS 키체인으로 암호화해 이 맥에만 보관합니다. 쓴 만큼 요금이 나갑니다. ', web(app, s.keys, '키 만들기')));
}
export function guide(app, t, redraw) {
  const { who } = t, s = SETUP[who], c = t.link?.cli; if (t.mode === 'api') return keyForm(app, t, redraw);
  const retry = kind => h(`button.btn${kind}`, { disabled: !!t.checking, onclick: () => t.refresh(true) }, t.checking ? '확인하는 중' : '다시 확인');
  if (c?.found && c.signedIn) {
    const row = h('div.keyrow', icon('check', 15), h('span', `${TOOL[who]} ${c.version || ''} 연결됨`), c.plan ? h('span.faint', c.plan) : null, h('span.grow'), retry('.sm'));
    return !c.billed ? row : h('div.stackv', row, h('div.trb', icon('warn', 15), h('div', h('p', `${TOOL[who]}에 API 계정으로 로그인되어 있어 쓴 만큼 요금이 나갑니다. 요금제로 바꾸려면 터미널에서 아래 명령을 실행하세요.`), command(sign(s, c).swap))));
  }
  return h('div.stackv',
    h('ol.steps',
      step(!!c?.found, `${TOOL[who]} 설치`, h('p.faint', '터미널에 붙여 넣고 return을 누르세요. ' + s.note), command(s.install)),
      step(!!c?.signedIn, '로그인', h('p.faint', s.how), command(sign(s, c).login))),
    h('div.row', h('button.btn', { disabled: !app.bridge.mac, onclick: () => app.bridge.ai.ask('terminal') }, '터미널 열기'), retry('.pri'), h('span.grow'), web(app, s.page, '공식 안내')));
}

/* ---------- 연결 설정 ---------- */
const EFFORT = [['low', '빠르게'], ['medium', '보통'], ['high', '깊게']];
const cost = p => `100만 토큰에 입력 $${p[0]}, 출력 $${p[1]}`;
export function aiSettings(app, o = {}) {
  let who = o.who || app.chatWho || 'claude'; const models = {}, T = () => app.talks[who];
  const put = v => { app.setPref('ai', { ...app.prefs.ai, ...v }); d.update(); };
  const load = async () => {
    const t = T(), k = `${who}-${t.mode}`; if (!t.link) await t.refresh();
    if (!models[k] || (t.mode === 'api' && models[k].key !== t.link?.key)) { const L = await t.ask('models', t.mode).catch(() => []); L.key = t.link?.key; models[k] = L; d.update(); }
  };
  const ways = t => [['cli', '내 요금제로', `이 맥에 설치한 ${TOOL[who]}를 불러 씁니다. 요금제의 사용 한도에서 빠지고, 한도를 넘긴 뒤의 추가 사용을 켜 두지 않았다면 돈이 더 나가지 않습니다.`], ['api', 'API 키로', `${FIRM[who]}에 쓴 만큼 냅니다. 요금제와는 별도입니다.`]].map(([id, n, x]) =>
    h('button', { key: id, role: 'radio', 'aria-checked': String(t.mode === id), class: t.mode === id ? 'on' : '', onclick: () => { put({ mode: { ...app.prefs.ai.mode, [who]: id } }); load(); } }, h('b', n), h('span', x)));
  const body = () => {
    const t = T(), p = app.prefs.ai, s = `${who}-${t.mode}`, L = models[s] || [], cur = p.model[s] || L[0]?.[0] || '', m = L.find(x => x[0] === cur);
    return [
      h('div.whos', { role: 'radiogroup', 'aria-label': '설정할 AI' }, AI.map(([id, n]) => h('button', { key: id, role: 'radio', 'aria-checked': String(id === who), class: id === who ? 'on' : '', onclick: () => { who = id; d.update(); load(); } }, h('i.botlogo', logo(app, id, 20)), n))),
      h('div.stackv', { key: 'c-' + who }, h('h3', '연결 방법'), h('div.ways', { role: 'radiogroup', 'aria-label': '연결 방법' }, ways(t)), t.link ? guide(app, t, () => d.update()) : h('p.faint', '연결을 확인하는 중')),
      h('div.g2.top', { key: 'm-' + s },
        h('div.stackv', h('h3', '모델'),
          L.length ? pick({ v: cur, options: L.map(([id, n, price]) => [id, n, price ? cost(price) : null]), label: '모델', on: v => put({ model: { ...app.prefs.ai.model, [s]: v } }) }) : h('p.faint', '목록을 불러오는 중'),
          t.mode === 'api' ? h('p.faint', m?.[2] ? `${cost(m[2])} (2026년 12월 기준)` : '가격은 확인하지 못했습니다. 공식 가격표를 보세요.') : null),
        h('div.stackv', h('h3', '생각하는 정도'), seg({ v: p.effort[who] || 'medium', label: '생각하는 정도', options: EFFORT, on: v => put({ effort: { ...app.prefs.ai.effort, [who]: v } }) }), h('p.faint', '깊게 할수록 느리고 많이 씁니다.'))),
      h('div.stackv.both', h('h3', '두 AI에 함께 적용'),
        field('편집', seg({ v: p.ask ? 'ask' : 'run', label: '편집 방식', options: [['run', '바로 실행'], ['ask', '물어보고 실행']], on: v => put({ ask: v === 'ask' }) })),
        check({ label: '장면과 화면 그림 보내기', v: p.see !== false, on: v => put({ see: v }) }),
        h('p.faint', p.see !== false ? `AI가 장면을 보거나 화면을 쓸 때 줄인 장면 그림과 창 그림이 ${TO[who]} 갑니다. 영상 파일과 소리 파일은 보내지 않습니다.` : `그림은 나가지 않습니다. 클립 이름과 길이, 자막과 받아쓴 말, 효과 값은 대화를 위해 글로 ${TO[who]} 갑니다.`)),
      h('div.stackv.both', h('h3', '단추 그림'), h('div.row', AI.map(([id, n]) => h('button.btn', { key: id, onclick: () => face('logoPick', id) }, h('i.botlogo', logo(app, id, 18)), `${n} 그림 바꾸기`)), AI.some(([id]) => app.logos?.[id]) ? h('button.btn', { onclick: async () => { for (const [id] of AI) await face('logoClear', id); } }, '처음으로') : null),
        h('p.faint', AI.every(([id]) => app.logos?.[id]) ? '설치할 때 넣은 로고 그림을 모양과 색 그대로 보입니다. 다른 그림 파일로 바꿀 수 있습니다.' : '로고 그림이 없어 글자로 보입니다. 갖고 있는 그림 파일을 고르면 모양과 색을 그대로 둔 채 단추에 보입니다.'))];
  };
  const face = async (what, id) => { try { const L = await app.bridge[what](id); if (L) { app.logos = L; await frameLogos(app); d.update(); } } catch (e) { app.fail(e); } };
  const d = dialog({ title: 'AI 연결 설정', width: 540, cls: 'private aiset', okText: '닫기', cancelText: null, body }), off = app.on('chat', () => d.update());
  d.closed.then(() => { off(); typed.claude = typed.gpt = ''; }); load(); return d;
}

/* ---------- 화면 전체를 맡기기 ---------- */
/** 바깥에서 이 앱을 쓰는 AI에게 줄 요청문 */
const brief = (app, task) => {
  const S = app.S, n = S ? layout(S).all.filter(e => e.it.type === 'clip').length : 0;
  return [
    '이 맥에 열려 있는 영상 편집 앱 "마디"(Madi)에서 작업해 줘.', `할 일: ${task.trim() || '(여기에 할 일을 적으세요)'}`,
    S ? `열린 프로젝트: ${S.name}, ${S.w}×${S.h}, ${human(app.end)}, 클립 ${n}개` : '열린 프로젝트가 없으니 ⌘N으로 새로 만들거나 브라우저에서 두 번 눌러 열어 줘.',
    '', '앱 사용법', '- 파이널 컷 프로와 배치와 단축키가 거의 같다. 왼쪽 위가 브라우저, 가운데가 뷰어, 오른쪽이 인스펙터, 아래가 타임라인이다.', '- ⇧⌘P를 누르면 명령 찾기가 열린다. 한국어 이름(예: 자르기)을 치고 return을 누르는 것이 단추를 찾는 것보다 빠르다.', '- ⌘I 가져오기, E 끝에 붙이기, Q 위에 매달기, ⌘B 자르기, 스페이스 재생, ⌘Z 실행 취소, ⌘E 내보내기. 저장은 저절로 된다.',
    '', '지킬 것', '- 원본 영상 파일을 옮기거나 지우거나 덮어쓰지 않는다.', '- 게시, 보내기, 결제, 삭제는 먼저 나에게 물어본다.', '- 끝나면 무엇을 바꿨는지 짧게 알려 준다.'].join('\n');
};
const HOW = {
  claude: { name: '컴퓨터 사용', need: 'macOS 14 이상, Pro 요금제 이상', page: 'https://code.claude.com/docs/en/computer-use', app: 'Claude 열기', steps: ['Claude 앱의 설정에서 컴퓨터 사용을 켭니다. 터미널의 Claude Code에서는 /mcp를 입력해 computer-use를 켭니다.', '처음에는 손쉬운 사용과 화면 기록 권한을 묻습니다. 시스템 설정에서 허용하세요.', '요청문을 붙여 넣습니다. 멈추려면 esc를 누르세요.'] },
  gpt: { name: '스카이다이브', need: 'macOS 26 이상, ChatGPT 맥 앱, Pro 또는 Business Premium 요금제', page: 'https://help.openai.com/en/articles/20001745-using-skydive-on-mac-and-windows', app: 'ChatGPT 열기', steps: ['ChatGPT 앱을 열고 옆 목록에서 스카이다이브를 고르거나 control+space를 누릅니다.', '처음에는 손쉬운 사용과 화면 기록 권한을 묻습니다. 시스템 설정에서 허용하세요.', '요청문을 붙여 넣습니다. 멈추려면 esc를 두 번 누르세요.'] },
};
let task = '';
export function handover(app) {
  const open = async id => { if (!await app.bridge.ai?.ask('openApp', id)) toast(`${id === 'gpt' ? 'ChatGPT' : 'Claude'} 앱을 찾지 못했습니다.`, { kind: 'warn' }); };
  const one = ([id, n]) => {
    const w = HOW[id];
    return h('section', { key: id }, h('div.row', h('i.botlogo', logo(app, id, 20)), h('div', h('b', `${n} ${w.name}`), h('p.faint', w.need))), h('ol', w.steps.map(s => h('li', s))),
      h('div.row', h('button.btn.pri', { onclick: () => copy(brief(app, task), `요청문을 복사했습니다. ${n}에게 붙여 넣으세요.`) }, '요청문 복사'), h('button.btn', { onclick: () => open(id) }, w.app)), web(app, w.page, '공식 안내'));
  };
  return dialog({ title: '화면 전체를 맡기기', width: 700, cls: 'handy', okText: '닫기', cancelText: null, body: () => [
    h('p.dtext', '마디 안의 채팅은 이 창 안에서만 움직입니다. 파일을 찾아 열거나 다른 앱까지 오가는 일은 각 회사의 기능에 맡기세요. 두 기능 모두 다른 앱에 끼워 넣는 방법을 공개하지 않아, 그 회사의 앱에서 시작해야 합니다.'),
    h('label.stackv', h('b', '할 일'), h('textarea.ta', { rows: 2, 'data-focus': true, placeholder: '예: 다운로드 폴더의 여행 영상들을 마디로 가져와 1분으로 엮고 MP4로 내보내 줘', value: task, oninput: e => { task = whole(e.target.value); } })),
    h('div.hand2', AI.map(one)), h('p.faint', '요금제 조건은 2026년 12월에 확인했습니다. 바뀔 수 있으니 공식 안내를 함께 보세요.')] });
}
export const AI_DIALOGS = { aiSettings, handover };
