// 화면과 본체 사이의 창구. 화면은 여기 적힌 일만 부탁할 수 있다.
const { contextBridge, ipcRenderer: ipc, webUtils } = require('electron');
const ask = ch => (...a) => ipc.invoke(ch, ...a).catch(e => { throw new Error(String(e.message).replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '')); });
const tell = ch => (...a) => ipc.send(ch, ...a), hear = ch => fn => { const f = (_, ...a) => fn(...a); ipc.on(ch, f); return () => ipc.removeListener(ch, f); };
contextBridge.exposeInMainWorld('md', {
  mac: process.platform === 'darwin', test: process.env.MADI_TEST === '1',
  pickMedia: ask('pick-media'), expand: ask('expand'), stat: ask('stat'), saveDialog: ask('save-dialog'), reveal: ask('reveal'), openFile: ask('open-file'), readText: ask('read-text'), writeText: ask('write-text'), writeBeside: ask('write-beside'),
  pathOf: f => { const p = webUtils.getPathForFile(f); if (p) ipc.send('grant-drop', p); return p || null; },
  lib: { start: ask('lib-start'), create: ask('lib-create'), open: ask('lib-open'), list: ask('lib-list'), write: ask('lib-write'), backups: ask('lib-backups'), restore: ask('lib-restore'), file: ask('lib-file') },
  out: { open: ask('out-open'), close: ask('out-close') }, toPng: ask('to-png'), toWav: ask('to-wav'), avconvert: ask('avconvert'), stopJob: tell('job-stop'), onJob: hear('job'), dropFile: ask('drop-file'), scratch: ask('scratch'), cache: { size: ask('cache-size'), clear: ask('cache-clear') },
  speech: { state: ask('speech-state'), get: ask('speech-get'), run: ask('speech-run') },
  editRole: tell('edit-role'), nudge: tell('nudge'), title: tell('title'), zoomWindow: tell('zoom-window'), fullscreen: tell('fullscreen'), onFull: hear('full'), openExternal: tell('external'), awake: tell('awake'), progress: tell('progress'), mic: ask('mic'), closeNow: tell('close-now'), logos: ask('logos'), logoPick: ask('logo-pick'), logoClear: ask('logo-clear'), ready: tell('ready'),
  menu: tell('menu'), onMenu: hear('menu'), onOpen: hear('open'), onClose: hear('close'),
  ai: { ask: ask('ai'), tell: tell('ai-tell'), on: hear('ai-event') },
});
