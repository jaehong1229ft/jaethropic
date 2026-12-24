// 내레이션 녹음 창. 창을 연 채로 재생 헤드를 옮기고 편집할 수 있다.

import { h, icon } from './dom.js';
import { check, field, pick } from './controls.js';
import { dialog } from './pop.js';
import { SEC, tc } from '../model/time.js';
import { Voice } from '../voice.js';

let open = null;
const at = d => Math.max(0, Math.min(1, (d + 60) / 60));              // −60 dB ~ 0 dB를 막대 길이로
const SAY = [[-1, '소리가 깨집니다. 마이크에서 조금 떨어지세요.', 'bad'], [-24, '알맞은 크기입니다.', ''], [-42, '작습니다. 마이크에 조금 더 가까이 대세요.', 'low'], [-999, '', '']];

export function voice(app) {
  if (open) return open; const p = { count: true, mute: false, mic: '', ...app.prefs.voice }; let mics = [], bad = '', bar, dot, num, said, best = -100, live = false;
  const keep = o => { Object.assign(p, o); app.setPref('voice', { count: p.count, mute: p.mute, mic: p.mic }); d.update(); }, opt = () => ({ count: p.count ? 3 : 0, mute: p.mute });
  const V = new Voice(app, (k, m) => {
    if (k === 'error') { bad = m; d.update(); } else if (k === 'state') { if (V.state === 'rec' || V.state === 'count') { bad = ''; best = -100; } d.update(); }
    else { if (!live) { live = true; d.update(); } best = Math.max(best - .12, V.peak); if (bar) { bar.style.width = at(V.peak) * 100 + '%'; bar.dataset.k = V.peak > -1 ? 'bad' : V.peak > -6 ? 'hot' : ''; dot.style.left = at(V.hold) * 100 + '%'; } const s = SAY.find(x => best > x[0]); if (said && said.textContent !== s[1]) { said.textContent = s[1]; said.className = 'say ' + s[2]; } if (num && V.state === 'rec') num.textContent = tc(V.sec * SEC, app.S?.fd || 23520000); }
  });
  const guard = f => (...a) => Promise.resolve(f(...a)).catch(e => { bad = e.message; V.state = V.state === 'save' ? '' : V.state; d.update(); });
  const listen = guard(async () => { V.id = p.mic; live = false; try { await V.open(p.mic); } catch (e) { if (!p.mic) throw e; p.mic = V.id = ''; await V.open(''); } mics = await V.mics; bad = ''; d.update(); });
  const press = guard(() => V.state ? V.stop() : V.start(opt())), again = guard(() => V.again(opt()));
  const d = open = dialog({
    title: '내레이션 녹음', width: 352, modal: false, at: { x: Math.max(8, innerWidth - 392), y: 70 }, okText: '닫기', cancelText: null, cls: 'voicedlg',
    onKey: e => { if (e.key !== 'Escape' || !V.state || V.state === 'save') return false; e.preventDefault(); e.stopPropagation(); press(); return true; },
    body: () => { const s = V.state, on = s === 'rec', t = V.take, busy = !!s; return [
      h('div.vmain', { key: 'm' }, h('button.recbtn', { class: s, 'data-focus': true, 'aria-label': busy ? '녹음 멈추기' : '녹음', disabled: s === 'save', onclick: press }, s === 'count' ? h('b', String(V.left)) : h('i')),
        h('div.vtext', h('div.vnum', { mount: e => { num = e; } }, tc(on ? V.sec * SEC : t && !busy ? t.sec * SEC : 0, app.S?.fd || 23520000)), h('p.faint', s === 'count' ? '곧 시작합니다' : on ? '스페이스나 단추로 멈춥니다' : s === 'save' ? '타임라인에 넣는 중' : t ? `${tc(t.at, app.S?.fd || 23520000)}에 넣었습니다` : '재생 헤드가 있는 곳부터 녹음합니다')), t && !busy ? h('button.btn.sm', { onclick: again, title: '방금 것을 빼고 같은 자리에서 다시 녹음' }, '다시') : null),
      h('div.vmeter', { key: 'l', role: 'img', 'aria-label': '입력 크기' }, h('div.vbar', { mount: e => { bar = e; } }), h('i.vpk', { mount: e => { dot = e; } }), [-48, -24, -12, -6].map(x => h('span', { key: x, style: { left: at(x) * 100 + '%' } }, String(x)))), h('p.say', { key: 's', mount: e => { said = e; } }),
      field('마이크', pick({ v: p.mic, options: [['', '맥에서 고른 입력'], ...mics], label: '마이크', disabled: busy, on: v => { p.mic = v; keep({}); listen(); } })),
      field(null, check({ label: '셋을 세고 시작', v: p.count, disabled: busy, on: v => keep({ count: v }) })), field(null, check({ label: '녹음하는 동안 영상 소리 끄기', v: p.mute, disabled: busy, on: v => keep({ mute: v }) })),
      p.mute ? null : h('p.faint', { key: 'n' }, '스피커로 들으면 영상 소리가 함께 녹음됩니다. 이어폰을 쓰거나 위 칸을 켜세요.'), bad ? h('div.derr', { key: 'e', role: 'alert' }, icon('warn', 15), bad) : null]; },
  });
  const off = app.on('view', () => d.update()); d.voice = V; listen(); d.closed.then(async () => { open = null; off(); if (V.state === 'rec') await V.stop().catch(e => app.fail(e)); V.close(); }); return d;
}
export const VOICE_DIALOGS = { voice };
