// OpenAI API로 대화한다(API 키, 쓴 만큼 요금). 공식 SDK의 Responses API를 직접 돌린다.
// 대화를 OpenAI 서버에 남기지 않으려고 store를 끄고, 앞의 내용은 매번 이쪽에서 다시 보낸다.

const { OpenAI, APIError } = require('../vendor/openai.cjs');
const { fromOpenAI, explain, pause, ROUNDS } = require('./common.js');

/** 요금은 공식 요금표에서 확인한 모델만 적는다. 나머지는 토큰 수만 보여 준다 */
const MODELS = { 'gpt-6.2-sol': { name: 'GPT-6.2 Sol' }, 'gpt-6.3-astra': { name: 'GPT-6.3 Astra', price: [8, 40, .4, 10], long: [16, 60] }, 'gpt-6.2-astra': { name: 'GPT-6.2 Astra' }, 'gpt-6.1-terra': { name: 'GPT-6.1 Terra' }, 'gpt-6-luna': { name: 'GPT-6 Luna' } };

class OpenAiApi {
  constructor(o) { Object.assign(this, o); this.model ||= 'gpt-6.2-sol'; this.items = []; this.queue = []; this.native = true; this.id = 'garak-' + Math.random().toString(36).slice(2); this.client = new OpenAI({ apiKey: this.key, ...(this.base ? { baseURL: this.base } : {}) }); }
  get defs() { const f = this.tools.filter(t => !this.native || !t.screen).map(t => ({ type: 'function', name: t.name, description: t.description, parameters: t.schema, strict: false })); return this.native ? [...f, { type: 'computer' }] : f; }
  static say({ text, images = [] }) { return { type: 'message', role: 'user', content: [{ type: 'input_text', text }, ...images.map(m => ({ type: 'input_image', image_url: `data:${m.mime};base64,${m.data}`, detail: 'auto' }))] }; }

  async turn(m) {
    this.ac = new AbortController(); this.busy = true; this.queue = []; const mark = this.items.length;
    if (this.note) this.items.push({ type: 'message', role: 'user', content: [{ type: 'input_text', text: this.note }] }); this.note = null; this.items.push(OpenAiApi.say(m)); const said = this.items.length;
    try { return await this.loop(); } catch (e) { if (this.items.length === said) this.items.length = mark; if (this.ac.signal.aborted) { this.note = '[앱] 바로 앞의 요청은 사용자가 중간에 멈췄습니다.'; return { stop: 'stopped' }; } return { error: explain(e, 'gpt') }; } finally { this.busy = false; }
  }
  steer(m) { if (!this.busy) return false; this.queue.push(m); return true; }
  stop() { this.ac?.abort(); }
  close() { this.stop(); }

  async once(tries = 0) {
    const h = this.host, items = []; let end = null;
    try {
      const s = await this.client.responses.create({ model: this.model, instructions: this.system, input: this.items, tools: this.defs, store: false, include: ['reasoning.encrypted_content'], reasoning: { effort: this.effort || 'medium', summary: 'auto' }, context_management: [{ type: 'compaction', compact_threshold: 200000 }], prompt_cache_key: this.id, stream: true }, { signal: this.ac.signal });
      for await (const e of s) {
        if (e.type === 'response.created') h.emit({ type: 'model', name: e.response.model });
        else if (e.type === 'response.output_item.added') { const k = e.item.type; if (k === 'message') h.emit({ type: 'block', kind: e.item.phase === 'commentary' ? 'note' : 'text' }); else if (k === 'function_call' || k === 'computer_call') h.emit({ type: 'block', kind: 'tool' }); this.aside = e.item.phase === 'commentary'; }
        else if (e.type === 'response.output_text.delta') h.emit({ type: this.aside ? 'note' : 'text', text: e.delta });
        else if (e.type === 'response.refusal.delta') h.emit({ type: 'text', text: e.delta });
        else if (e.type === 'response.reasoning_summary_part.added') h.emit({ type: 'block', kind: 'think' });
        else if (e.type === 'response.reasoning_summary_text.delta') h.emit({ type: 'think', text: e.delta });
        else if (e.type === 'response.output_item.done') items.push(e.item);
        else if (['response.completed', 'response.incomplete', 'response.failed'].includes(e.type)) end = e.response;
        else if (e.type === 'error') throw Object.assign(new Error(e.message || 'OpenAI 오류'), { code: e.code });
      }
      if (!end) throw new Error('Connection error: 답이 끝나기 전에 끊겼습니다'); if (end.status === 'failed') throw Object.assign(new Error(end.error?.message || '답을 만들지 못했습니다'), { code: end.error?.code, status: end.error?.code === 'rate_limit_exceeded' ? 429 : 500 });
      return { ...end, output: items.length ? items : end.output || [] };
    } catch (e) {
      if (this.ac.signal.aborted) throw e;
      if (e instanceof APIError && e.status === 400 && this.native && /computer/i.test(e.message)) { this.native = false; h.emit({ type: 'again' }); return this.once(tries); }   // 컴퓨터 도구가 없는 모델이면 우리 화면 도구로
      if (e instanceof APIError && e.status != null && e.status < 500 || tries >= 2) throw e;
      h.emit({ type: 'again' }); h.emit({ type: 'status', text: '연결이 끊겨 다시 보내는 중' }); await pause(800 * 2 ** tries, this.ac.signal); return this.once(tries + 1);
    }
  }
  spend(r) {
    const u = r.usage || {}, all = u.input_tokens || 0, hit = u.input_tokens_details?.cached_tokens || 0, wrote = u.input_tokens_details?.cache_write_tokens || 0, p = Object.entries(MODELS).find(([k, m]) => m.price && String(r.model).startsWith(k))?.[1]; if (!u.input_tokens && !u.output_tokens) return;
    const [i, o] = p && all > 272000 ? p.long : p?.price || []; this.host.emit({ type: 'usage', in: all, out: u.output_tokens || 0, usd: p ? ((all - hit - wrote) * i + hit * p.price[2] + wrote * p.price[3] + (u.output_tokens || 0) * o) / 1e6 : null });
  }

  async loop() {
    let cut = 0;
    for (let n = 0; ; n++) {
      const r = await this.once(); this.spend(r); const calls = r.output.filter(x => x.type === 'function_call' || x.type === 'computer_call');
      if (r.status === 'incomplete') { const ok = r.output.filter(x => x.type === 'message' && x.status !== 'incomplete'); this.items.push(...ok); if (r.incomplete_details?.reason === 'content_filter') return { error: { message: 'GPT가 안전 규칙에 따라 이 요청에 답하지 않았습니다. 요청을 바꿔 다시 보내세요.', code: 'refusal' } }; if (calls.length && cut++ < 2) { this.items.push(OpenAiApi.say({ text: '[앱] 앞의 답이 길이 때문에 잘려 실행하지 않았습니다. 작업을 더 작게 나누세요.' })); continue; } return { stop: 'cut' }; }
      // 위험할 수 있는 화면 동작은 사용자가 직접 허락해야 한다
      const risky = calls.flatMap(c => c.pending_safety_checks || []); if (risky.length && !await this.host.confirm(risky.map(s => s.message || s.code).join('\n'), this.ac.signal)) { this.note = '[앱] 바로 앞의 화면 동작은 사용자가 허락하지 않아 실행하지 않았습니다.'; return { stop: 'stopped' }; }
      this.items.push(...r.output);
      if (!calls.length) { if (this.queue.length) { this.items.push(...this.queue.splice(0).map(OpenAiApi.say)); continue; } return { stop: 'end' }; }
      for (const c of calls) this.items.push(n >= ROUNDS ? { type: c.type + '_output', call_id: c.call_id, output: c.type === 'computer_call' ? await this.blank() : '사용자의 확인을 기다려야 합니다.' } : await this.run(c));
      this.items.push(...this.queue.splice(0).map(OpenAiApi.say)); if (this.ac.signal.aborted) return { stop: 'stopped' }; if (n >= ROUNDS) return { stop: 'rounds' };
    }
  }
  async blank() { const s = await this.host.look(); return { type: 'computer_screenshot', image_url: `data:${s.mime};base64,${s.data}` }; }
  async run(c) {
    if (c.type === 'computer_call') {
      let r; try { r = await this.host.tool('use_screen', { actions: (c.actions || [c.action]).filter(Boolean).map(fromOpenAI) }, this.ac.signal, c.call_id, true); } catch (e) { r = { error: true, content: [{ type: 'text', text: e.message }] }; }
      const im = r.steps?.at(-1)?.image || r.content.find(x => x.type === 'image'), bad = r.error && r.content.find(x => x.type === 'text')?.text; if (bad) this.queue.push({ text: '[앱] 화면 동작 실패: ' + bad });
      return { type: 'computer_call_output', call_id: c.call_id, output: im ? { type: 'computer_screenshot', image_url: `data:${im.mime};base64,${im.data}` } : await this.blank(), ...(c.pending_safety_checks?.length ? { acknowledged_safety_checks: c.pending_safety_checks } : {}) };
    }
    let i; try { i = JSON.parse(c.arguments || '{}'); } catch { return { type: 'function_call_output', call_id: c.call_id, output: '입력이 JSON이 아닙니다. 다시 부르세요.' }; }
    const r = await this.host.tool(c.name, i, this.ac.signal, c.call_id);
    return { type: 'function_call_output', call_id: c.call_id, output: [...(r.error ? [{ type: 'input_text', text: '실패:' }] : []), ...r.content.map(x => x.type === 'image' ? { type: 'input_image', image_url: `data:${x.mime};base64,${x.data}`, detail: 'auto' } : { type: 'input_text', text: x.text })] };
  }
}
module.exports = { OpenAiApi, MODELS };
