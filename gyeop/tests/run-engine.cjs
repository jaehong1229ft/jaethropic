// 엔진 시험을 Electron 안에서 실행한다.
//   electron --no-sandbox tests/run-engine.cjs [이름에 포함된 글자]
const { app, BrowserWindow, protocol, net } = require('electron');
const path = require('node:path'), { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
if (process.env.GYEOP_ANGLE) app.commandLine.appendSwitch('use-angle', process.env.GYEOP_ANGLE);
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
const only = process.argv.slice(2).find(a => !a.startsWith('-') && !a.endsWith('.cjs')) || '';
app.whenReady().then(async () => {
  protocol.handle('app', req => net.fetch(pathToFileURL(path.join(root, decodeURIComponent(new URL(req.url).pathname))).href));
  const w = new BrowserWindow({ show: false, width: 1000, height: 800, webPreferences: { backgroundThrottling: false } });
  w.webContents.on('console-message', e => console.log(e.message));
  w.webContents.on('render-process-gone', (_, d) => { console.log('렌더러 종료', d.reason); app.exit(2); });
  await w.loadURL('app://gyeop/tests/engine.html?only=' + encodeURIComponent(only));
  // 시험을 시작하지도 못했으면 done이 없다. 그때를 통과로 세지 않는다
  const fail = await w.webContents.executeJavaScript('window.done');
  if (fail === undefined) console.log('✗ 엔진을 시작하지 못해 시험을 하나도 돌리지 못했습니다');
  app.exit(fail === 0 ? 0 : 1);
});
