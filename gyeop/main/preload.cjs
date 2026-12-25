// 화면과 본체 사이의 창구. 화면은 여기 적힌 일만 부탁할 수 있다.
const { contextBridge, ipcRenderer: ipc, webUtils } = require('electron');
const ask = ch => (...a) => ipc.invoke(ch, ...a).catch(e => { throw new Error(String(e.message).replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '')); });
const tell = ch => (...a) => ipc.send(ch, ...a), hear = ch => fn => { const f = (_, ...a) => fn(...a); ipc.on(ch, f); return () => ipc.removeListener(ch, f); };
contextBridge.exposeInMainWorld('gy', {
  mac: process.platform === 'darwin',
  openDialog: ask('open-dialog'), saveDialog: ask('save-dialog'), folderDialog: ask('folder-dialog'), read: ask('read'), write: ask('write'), reveal: ask('reveal'), convert: ask('convert'),
  pathOf: f => { const p = webUtils.getPathForFile(f); if (p) ipc.send('grant-drop', p); return p || null; },
  recent: { list: ask('recent-list'), add: ask('recent-add'), drop: ask('recent-drop') },
  autosave: { write: ask('auto-write'), list: ask('auto-list'), read: ask('auto-read'), drop: ask('auto-drop') },
  clipWrite: ask('clip-write'), clipRead: ask('clip-read'), editRole: tell('edit-role'), nudge: tell('nudge'), renew: ask('ime-renew'), theme: tell('theme'), title: tell('title'), zoomWindow: tell('zoom-window'), openExternal: tell('external'), closeNow: tell('close-now'), logos: ask('logos'), ready: tell('ready'),
  menu: tell('menu'), onMenu: hear('menu'), onOpen: hear('open'), onClose: hear('close'), onError: hear('error-text'),
  ai: { ask: ask('ai'), tell: tell('ai-tell'), on: hear('ai-event') },
});
