// 화면 없이 명령을 돌려 보는 가짜 앱과 가짜 파일들
import { COMMANDS, Ctx } from '../app/commands.js';
import { Doc } from '../app/model/history.js';
import { newLibrary } from '../app/model/doc.js';
import { flick, RATES } from '../app/model/time.js';
import { layout } from '../app/model/seq.js';
import { seqOf } from '../app/model/view.js';

export const FD = RATES.find(r => r[0] === '30')[1];
export function stub() {
  const app = { doc: new Doc(newLibrary('시험')), sel: { items: [], clips: [], range: null, edge: null }, view: null, now: 0, eventId: null, prefs: { still: 4, only: 'all', transDur: 1 }, ranges: new Map(), events: [], pick(o) { Object.assign(this.sel, o); }, openView(v) { this.view = v; }, setEvent(id) { this.eventId = id; }, goto(t) { this.now = t; }, emit(...a) { this.events.push(a); }, get lib() { return this.doc.state; }, get S() { return seqOf(this.lib, this.view); }, get L() { return layout(this.S); },
    async run(id, p = {}, { by = 'me', merge } = {}) { return COMMANDS[id].run(new Ctx(this, by, { merge }), p); }, async work(t, f) { return f(() => {}, new AbortController().signal); }, clipboard: null };
  return app;
}
export const info = (name, kind, dur, o = {}) => ({ path: '/시험/' + name, name, kind, dur: flick(dur), t0: 0, ...(kind === 'audio' ? {} : { video: { w: o.w || 1280, h: o.h || 720, rot: 0, fps: o.fps || 30, ok: true, dur: flick(dur) } }), ...(kind === 'image' || o.mute ? {} : { audio: { ch: 2, rate: 48000, ok: true } }) });
export async function setup() { const app = stub(); const r = await app.run('lib.add', { infos: [info('가.mp4', 'video', 10), info('나.mp4', 'video', 8), info('다.mp4', 'video', 6), info('노래.mp3', 'audio', 60), info('사진.jpg', 'image', 0, { w: 4000, h: 3000 })] }); app.C = r.clips; await app.run('project.new', { name: '첫 영상' }); return app; }
