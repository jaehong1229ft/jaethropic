// 네 가지 연결이 함께 쓰는 것: 입력 검사, 창 동작 번역, 오류를 우리말로 바꾸기.

/** 모델이 보낸 도구 입력이 약속한 모양인지 본다. 맞으면 null, 아니면 어디가 틀렸는지 */
function check(s, v, at = '입력') {
  if (!s) return null; const kind = v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v, T = s.type && [].concat(s.type);
  if (T && !T.includes(kind) && !(kind === 'integer' && T.includes('number'))) return `${at}: ${T.join(' 또는 ')}이어야 하는데 ${kind}입니다`;
  if (s.enum && !s.enum.includes(v)) return `${at}: ${s.enum.join(', ')} 중 하나여야 합니다`;
  if (kind === 'object') { for (const k of s.required || []) if (v[k] === undefined) return `${at}.${k}: 빠졌습니다`; for (const [k, x] of Object.entries(v)) { const p = s.properties?.[k]; if (p) { const e = check(p, x, `${at}.${k}`); if (e) return e; } else if (s.additionalProperties === false) return `${at}.${k}: 없는 항목입니다`; } }
  if (kind === 'array') { if (s.minItems && v.length < s.minItems) return `${at}: ${s.minItems}개 이상이어야 합니다`; if (s.maxItems && v.length > s.maxItems) return `${at}: ${s.maxItems}개까지입니다`; if (s.items) for (let i = 0; i < v.length; i++) { const e = check(s.items, v[i], `${at}[${i}]`); if (e) return e; } }
  return null;
}

const mods = t => t ? String(t).split('+').map(s => s.trim()).filter(Boolean) : [];
/** Claude의 컴퓨터 도구(computer_toolset_20260801)가 부른 동작 → 우리 동작 */
function fromClaude(name, i = {}) {
  const c = i.coordinate || [], at = i.coordinate ? { x: c[0], y: c[1] } : {}, keys = mods(i.text), click = (button, count = 1) => ({ type: 'click', button, count, ...at, keys });
  switch (name) {
    case 'left_click': return click('left'); case 'right_click': return click('right'); case 'middle_click': return click('middle'); case 'double_click': return click('left', 2); case 'triple_click': return click('left', 3);
    case 'mouse_move': return { type: 'move', ...at }; case 'left_mouse_down': return { type: 'down' }; case 'left_mouse_up': return { type: 'up' };
    case 'left_click_drag': return { type: 'drag', path: [i.start_coordinate, i.coordinate], keys };
    case 'scroll': { const n = (i.scroll_amount || 3) * 60, d = i.scroll_direction; return { type: 'scroll', ...at, dx: d === 'left' ? -n : d === 'right' ? n : 0, dy: d === 'up' ? -n : d === 'down' ? n : 0, keys }; }
    case 'type': return { type: 'type', text: i.text }; case 'key': return { type: 'key', key: String(i.text ?? '').split(/\s+(?=\S)/), repeat: i.repeat }; case 'hold_key': return { type: 'hold', key: i.text, sec: i.duration };
    case 'wait': return { type: 'wait', sec: i.duration }; case 'screenshot': return { type: 'screenshot' }; case 'zoom': return { type: 'zoom', region: i.region }; case 'cursor_position': return { type: 'where' };
    default: throw new Error(`모르는 동작: ${name}`);
  }
}
/** OpenAI의 컴퓨터 도구(computer_call)가 부른 동작 → 우리 동작 */
function fromOpenAI(a) {
  const keys = a.keys || [];
  switch (a.type) {
    case 'click': return { type: 'click', button: a.button === 'wheel' ? 'middle' : a.button, count: 1, x: a.x, y: a.y, keys }; case 'double_click': return { type: 'click', button: 'left', count: 2, x: a.x, y: a.y, keys };
    case 'drag': return { type: 'drag', path: a.path, keys }; case 'move': return { type: 'move', x: a.x, y: a.y, keys }; case 'scroll': return { type: 'scroll', x: a.x, y: a.y, dx: a.scroll_x, dy: a.scroll_y, keys };
    case 'keypress': return { type: 'key', key: [(a.keys || []).join('+')] }; case 'type': return { type: 'type', text: a.text }; case 'wait': return { type: 'wait', sec: 2 }; case 'screenshot': return { type: 'screenshot' };
    default: throw new Error(`모르는 동작: ${a.type}`);
  }
}

/** SDK 오류 → { message, code }. code가 login이면 화면이 연결 설정으로 안내한다 */
function explain(e, who) {
  const s = e?.status, body = e?.error?.error || e?.error || {}, type = body.type || body.code || e?.code || '', site = who === 'claude' ? 'Claude Console(platform.claude.com)' : 'OpenAI 콘솔(platform.openai.com)', raw = String(body.message || e?.message || e).slice(0, 300);
  if (s === 401) return { message: `API 키가 맞지 않습니다. ${site}에서 키를 확인하세요.`, code: 'login' };
  if (/insufficient_quota|billing|credit balance/i.test(type + raw)) return { message: `API 잔액이 없습니다. ${site}에서 결제 상태를 확인하세요.`, code: 'billing' };
  if (s === 403) return { message: `이 키로는 할 수 없는 요청입니다: ${raw}`, code: 'login' };
  if (s === 404) return { message: `이 모델을 쓸 수 없습니다. AI 설정에서 다른 모델을 고르세요. (${raw})`, code: 'model' };
  if (s === 429) return { message: '요청 한도에 걸렸습니다. 잠시 뒤에 다시 보내세요.', code: 'limit' };
  if (s === 413 || /too large|too long|context/i.test(raw) && s === 400) return { message: '대화가 너무 길어졌습니다. 새 대화를 시작하세요.', code: 'long' };
  if (s >= 500) return { message: 'AI 서버가 바쁩니다. 잠시 뒤에 다시 보내세요.', code: 'busy' };
  if (s === 400) return { message: `요청이 거절되었습니다: ${raw}` };
  if (/ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|fetch failed|Connection error|network|terminated|socket/i.test(raw + (e?.cause?.code || ''))) return { message: '인터넷 연결이 끊겼습니다. 연결을 확인하고 다시 보내세요.', code: 'net' };
  return { message: raw };
}
/** Claude Code와 Codex가 영어로 알려 온 까닭 → { message, code }. kind는 Codex가 붙여 준 이름표. 한도가 언제 다시 차는지가 원문에 적혀 있으므로 원문도 남긴다 */
function explainCli(text, who, kind) {
  const raw = String(text || '').trim().slice(0, 300), all = raw + ' ' + JSON.stringify(kind ?? ''), say = (m, code) => ({ message: raw ? `${m} (${raw})` : m, code }); if (/[가-힣]/.test(raw)) return { message: raw };
  if (/unauthorized|\b401\b|log(ged)? ?in|authenticat|oauth|api key/i.test(all)) return say(`${who === 'claude' ? 'Claude Code' : 'Codex'}의 로그인이 풀렸습니다. 연결 설정에 적힌 명령으로 다시 로그인하세요.`, 'login');
  if (/billing|credit balance/i.test(all) && !/quota/i.test(all)) return say('결제 상태 때문에 답을 받지 못했습니다. 그 회사의 계정 화면에서 결제를 확인하세요.', 'billing');
  if (/limit|\b429\b|quota|usage credits/i.test(all) && !/context/i.test(all)) return say('사용 한도에 닿았습니다. 한도가 다시 찬 뒤에 보내거나, 연결 설정에서 API 키로 바꾸세요.', 'limit');
  if (/contextWindow|context (window|length)|too long|too large/i.test(all)) return say('대화가 너무 길어졌습니다. 새 대화를 시작하세요.', 'long');
  if (/modelNotFound|model.*(not (exist|found|support|available)|access)/i.test(all)) return say('이 모델을 쓸 수 없습니다. AI 설정에서 다른 모델을 고르세요.', 'model');
  if (/overload|internalServer|server_error|capacity|\b5\d\d\b/i.test(all)) return say('AI 서버가 바쁩니다. 잠시 뒤에 다시 보내세요.', 'busy');
  if (/ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|fetch failed|connect|network|timed? ?out|offline/i.test(all)) return say('인터넷 연결이 끊겼습니다. 연결을 확인하고 다시 보내세요.', 'net');
  return { message: raw || '답을 받지 못했습니다.' };
}
const pause = (ms, signal) => new Promise(ok => { const t = setTimeout(ok, ms); signal?.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
/** 사용자의 말 한 번에 도구를 이만큼 쓰면 멈추고 묻는다. API는 쓴 만큼 돈이 나가기 때문이다 */
const ROUNDS = 60;
module.exports = { check, fromClaude, fromOpenAI, explain, explainCli, pause, ROUNDS };
