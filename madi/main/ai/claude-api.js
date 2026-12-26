// Claude API로 대화한다(API 키, 쓴 만큼 요금). 공식 SDK의 Messages API를 직접 돌린다.
// 규칙: 대화 기록은 뒤에 덧붙이기만 한다. 앞을 고치면 생각 블록의 서명이 맞지 않아 거절된다.

const { Anthropic, APIError } = require('../vendor/anthropic.cjs');
const { fromClaude, explain, pause, ROUNDS } = require('./common.js');

/** 100만 토큰당 달러: 입력, 출력, 캐시 읽기, 캐시 쓰기. 2026년 12월 기준 */
const MODELS = {
  'claude-opus-5-6': { name: 'Opus 5.6', price: [4, 20, .2, 5], notes: true, fall: true }, 'claude-sonnet-5-6': { name: 'Sonnet 5.6', price: [2, 10, .1, 2.5], notes: true, fall: true },
  'claude-haiku-5-5': { name: 'Haiku 5.5', price: [.1, .5, .01, .125], long: 5 }, 'claude-fable-5-2': { name: 'Fable 5.2', price: [8, 40, .2, 10], notes: true, fall: true },
};
const NOT_RUN = 'Not executed: an earlier action in this turn failed.', CUT = 'This part of the response was interrupted before it finished.';

class ClaudeApi {
  constructor(o) {
    Object.assign(this, o); this.model ||= 'claude-opus-5-6'; this.messages = []; this.queue = []; this.plain = false;
    this.client = new Anthropic({ apiKey: this.key, authToken: null, ...(this.base ? { baseURL: this.base } : {}) });
    this.defs = this.tools.filter(t => !t.screen).map(t => ({ name: t.name, description: t.description, input_schema: t.schema, eager_input_streaming: true })).concat({ type: 'computer_toolset_20260801' });
  }
  body() {
    const m = MODELS[this.model] || {}, extra = !this.plain, betas = [];
    if (extra) betas.push('compact-2026-01-12'); if (extra && m.fall) betas.push('server-side-fallback-2026-07-01'); if (extra && m.notes) betas.push('thinking-display-updates-2026-08-18');
    return { model: this.model, max_tokens: 64000, system: this.system, tools: this.defs, messages: this.messages, cache_control: { type: 'ephemeral' }, thinking: { type: 'adaptive', ...(extra && m.notes ? { display: 'updates' } : {}) }, output_config: { effort: this.effort || 'medium' }, ...(extra && m.fall ? { fallbacks: 'default' } : {}), ...(extra ? { context_management: { edits: [{ type: 'compact_20260112' }] } } : {}), ...(betas.length ? { betas } : {}) };
  }
  static say({ text, images = [] }) { return [...images.map(m => ({ type: 'image', source: { type: 'base64', media_type: m.mime, data: m.data } })), { type: 'text', text }]; }

  async turn(m) {
    this.ac = new AbortController(); this.busy = true; const mark = this.messages.length; this.queue = [];
    this.messages.push({ role: 'user', content: [...(this.note ? [{ type: 'text', text: this.note }] : []), ...ClaudeApi.say(m)] }); this.note = null;
    try { return await this.loop(mark); }
    catch (e) { if (this.messages.length === mark + 1) this.messages.length = mark; if (this.ac.signal.aborted) { this.note = '[앱] 바로 앞의 요청은 사용자가 중간에 멈췄습니다.'; return { stop: 'stopped' }; } return { error: explain(e, 'claude') }; }
    finally { this.busy = false; }
  }
  steer(m) { if (!this.busy) return false; this.queue.push(m); return true; }
  stop() { this.ac?.abort(); }
  close() { this.stop(); }

  async once(tries = 0) {
    const h = this.host, s = this.client.beta.messages.stream(this.body(), { signal: this.ac.signal });
    s.on('streamEvent', e => {
      if (e.type === 'message_start') h.emit({ type: 'model', name: e.message.model });
      else if (e.type === 'content_block_start') { const k = e.content_block.type; if (['text', 'thinking', 'tool_use'].includes(k)) h.emit({ type: 'block', kind: k === 'text' ? 'text' : k === 'thinking' ? 'note' : 'tool' }); else if (k === 'compaction') h.emit({ type: 'status', text: '긴 대화를 줄이는 중' }); }
      else if (e.type === 'content_block_delta') { if (e.delta.type === 'text_delta') h.emit({ type: 'text', text: e.delta.text }); else if (e.delta.type === 'thinking_delta' && e.delta.thinking && e.delta.thinking !== CUT) h.emit({ type: 'note', text: e.delta.thinking }); }
    });
    try { return await s.finalMessage(); } catch (e) {
      if (this.ac.signal.aborted) throw e;
      if (e instanceof APIError && e.status === 400 && !this.plain && /beta|fallback|context_management|compact|display|updates/i.test(e.message)) { this.plain = true; h.emit({ type: 'again' }); return this.once(tries); }   // 시험 기능이 바뀌었으면 기본 기능만으로
      if (e instanceof APIError && e.status != null || tries >= 2) throw e;
      h.emit({ type: 'again' }); h.emit({ type: 'status', text: '연결이 끊겨 다시 보내는 중' }); await pause(800 * 2 ** tries, this.ac.signal); return this.once(tries + 1);
    }
  }
  spend(m) {
    const u = m.usage || {}, p = MODELS[m.model] || MODELS[this.model], all = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), k = p?.long && all > 1e5 ? p.long : 1;
    this.host.emit({ type: 'usage', in: all, out: u.output_tokens || 0, usd: p ? k * ((u.input_tokens || 0) * p.price[0] + (u.output_tokens || 0) * p.price[1] + (u.cache_read_input_tokens || 0) * p.price[2] + (u.cache_creation_input_tokens || 0) * p.price[3]) / 1e6 : null });
  }

  async loop(mark) {
    let long = 0;
    for (let n = 0; ; n++) {
      const m = await this.once(); this.spend(m); const calls = m.content.filter(b => b.type === 'tool_use');
      if (m.stop_reason === 'refusal') { if (this.messages.length === mark + 1) this.messages.length = mark; else this.note = '[앱] 바로 앞 요청에는 답이 거절되었습니다.'; this.host.emit({ type: 'again' }); return { error: { message: 'Claude가 안전 규칙에 따라 이 요청에 답하지 않았습니다. 요청을 바꿔 다시 보내세요.', code: 'refusal' } }; }
      if (m.stop_reason === 'schema_enforcement_failed') { if (long++ < 2) { this.host.emit({ type: 'again' }); continue; } return { error: { message: 'Claude의 답이 형식에 맞지 않았습니다. 다시 보내세요.' } }; }
      this.messages.push({ role: 'assistant', content: m.content });
      if (m.stop_reason === 'pause_turn') continue;
      if (!calls.length) { if (this.queue.length) { this.messages.push({ role: 'user', content: this.queue.splice(0).flatMap(ClaudeApi.say) }); continue; } return m.stop_reason === 'max_tokens' ? { stop: 'cut' } : m.stop_reason === 'model_context_window_exceeded' ? { error: { message: '대화가 너무 길어졌습니다. 새 대화를 시작하세요.', code: 'long' } } : { stop: 'end' }; }
      // 도구를 부른 답은 반드시 결과를 모두 붙여야 다음 요청이 받아들여진다. 멈췄을 때도 마찬가지다
      const why = m.stop_reason !== 'tool_use' ? '답이 중간에 잘려 실행하지 않았습니다. 작업을 더 작게 나눠 다시 부르세요.' : n >= ROUNDS ? '사용자의 확인을 기다려야 합니다.' : null, out = why ? calls.map(c => this.result(c, [{ type: 'text', text: why }], true)) : await this.runAll(calls), more = this.queue.splice(0);
      this.messages.push({ role: 'user', content: [...out, ...more.flatMap(ClaudeApi.say)] });
      if (this.ac.signal.aborted) return { stop: 'stopped' }; if (n >= ROUNDS) return { stop: 'rounds' }; if (m.stop_reason !== 'tool_use' && long++ >= 2) return { stop: 'cut' };
    }
  }
  result(c, content, bad) { return { type: 'tool_result', tool_use_id: c.id, ...(c.toolset_name ? { toolset_name: c.toolset_name } : {}), content: content.map(x => x.type === 'image' ? { type: 'image', source: { type: 'base64', media_type: x.mime, data: x.data } } : { type: 'text', text: x.text }), ...(bad ? { is_error: true } : {}) }; }
  /** 부른 순서대로 한다. 이어진 화면 동작은 한 묶음으로 보내 사용자가 한 번만 허락하게 한다 */
  async runAll(calls) {
    const out = []; let failed = false;
    for (let i = 0; i < calls.length;) {
      const c = calls[i];
      if (c.toolset_name !== 'computer') { const r = await this.host.tool(c.name, c.input, this.ac.signal, c.id); out.push(this.result(c, r.content, r.error)); i++; continue; }
      const run = []; while (i < calls.length && calls[i].toolset_name === 'computer') run.push(calls[i++]);
      if (failed) { out.push(...run.map(c => this.result(c, [{ type: 'text', text: NOT_RUN }], true))); continue; }
      let actions, bad = -1; try { actions = run.map((c, k) => { bad = k; return fromClaude(c.name, c.input); }); bad = -1; } catch (e) { out.push(...run.map((c, k) => this.result(c, [{ type: 'text', text: k === bad ? e.message : NOT_RUN }], true))); failed = true; continue; }
      const r = await this.host.tool('use_screen', { actions }, this.ac.signal, run[0].id, true), S = r.steps || [];
      run.forEach((c, k) => { const s = S[k]; out.push(this.result(c, s?.image ? [{ type: 'image', ...s.image }] : [{ type: 'text', text: s ? s.text || (s.error ? '실패' : 'OK') : S.some(s => s?.error) ? NOT_RUN : r.content?.[0]?.text || '실행하지 못했습니다' }], !s || !!s.error)); }); if (S.length < run.length || S.some(s => s?.error)) failed = true;
    }
    return out;
  }
}
module.exports = { ClaudeApi, MODELS };
