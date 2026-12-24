// 인스펙터: 고른 조각의 값, 트랙의 값, 채널 스트립 둘(이 트랙과 나가는 곳)

import { h, icon, render, later } from './dom.js';
import { slider, pick, ib, check } from './controls.js';
import { strip, meters } from './mixer.js';
import { gridPick, slide } from './editors.js';
import { trackOf } from '../model/project.js';
import { inline } from './arrange.js';
import { noteName } from '../music/theory.js';

export function mountInspector(app, host) {
  const fold = app.prefs.fold ||= {}, mt = meters(app, host), Box = (k, title, ...c) => h('section.ibox', { key: k }, h('button.ihd', { 'aria-expanded': String(!fold[k]), class: fold[k] ? '' : 'on', onclick: () => { fold[k] = !fold[k]; app.savePrefs(); draw(); } }, icon('right', 12), h('b', title)), fold[k] ? null : h('div.ibody', c));
  const draw = later(() => {
    const on = !app.atHome && !!app.P && app.prefs.inspector; host.hidden = !on; if (!on) return; const f = app.region, t = app.track, P = app.P, r = f?.r, many = app.sel.regions.length > 1, S = k => slide(app, 'region.set', v => ({ regions: app.sel.regions.length ? app.sel.regions : [r.id], [k]: v }), 'ir' + k), set = p => app.run('region.set', { regions: app.sel.regions.length ? app.sel.regions : [r.id], ...p }), out = t && trackOf(P, t.in || t.out || 'master') || trackOf(P, 'master');
    render(host, h('div.iscroll', r && (app.sel.regions.length || f.cell) ? Box('region', many ? `조각 ${app.sel.regions.length}개` : `조각: ${r.name || f.t.name}`, h('div.fd', h('label', '음소거'), check({ label: '', v: r.mute, on: v => set({ mute: v }) })), r.kind === 'player' || f.cell ? null : h('div.fd', h('label', '되풀이'), check({ label: '', v: !!r.lp, on: () => app.run('region.loop') })), ['midi', 'player', 'steps'].includes(r.kind) ? [h('div.fd', h('label', '맞춤'), gridPick(r.q, q => set({ q }))), r.q ? slider({ label: '스윙', v: r.sw, min: 0, max: 100, unit: '%', def: 0, on: S('sw') }) : null, slider({ label: '음 옮기기', v: r.tr || 0, min: -24, max: 24, def: 0, on: S('tr') }), slider({ label: '세기', v: r.vo || 0, min: -60, max: 60, def: 0, on: S('vo') })] : [slider({ label: '음량', v: r.g || 0, min: -30, max: 24, step: .1, unit: 'dB', def: 0, on: S('g') }), slider({ label: '높이', v: r.st || 0, min: -24, max: 24, unit: '반음', def: 0, on: S('st') }), slider({ label: '시작 페이드', v: r.fi || 0, min: 0, max: 10, step: .01, unit: '초', def: 0, on: S('fi') }), slider({ label: '끝 페이드', v: r.fo || 0, min: 0, max: 10, step: .01, unit: '초', def: 0, on: S('fo') })]) : null,
      t ? Box('track', '트랙: ' + t.name, h('div.fd', h('label', '이름'), h('button.tname', { onclick: e => inline(e.currentTarget, t.name, v => v && app.run('track.set', { track: t.id, name: v })) }, t.name)), t.kind === 'inst' ? h('div.fd', h('label', '악기'), h('span.sm', t.patch || '직접 만든 소리')) : null, t.kind === 'audio' ? [h('div.fd', h('label', '입력'), pick({ v: String(t.input || 0), options: [['0', '1번(또는 스테레오)'], ['1', '2번']], on: v => app.run('track.set', { track: t.id, input: +v }) })), h('div.fd', h('label', '입력 듣기'), check({ label: '', v: t.mon, hint: '헤드폰을 쓰세요. 스피커면 소리가 되먹임됩니다', on: v => app.run('track.set', { track: t.id, mon: v }) }))] : null, t.kind !== 'master' ? h('div.fd', h('label', '오토메이션'), pick({ v: t.amode || 'read', options: [['read', '읽기'], ['touch', '움직이면 적기'], ['off', '끄기']], on: v => app.run('auto.mode', { track: t.id, mode: v }) })) : null) : null),
      t ? h('div.istrips', strip(app, t), out && out.id !== t.id ? strip(app, out) : null) : null); mt.scan(); });
  app.on('doc state sel prefs shell', draw); draw(); void ib; void noteName;
}
