// assets/icon.svg를 맥 아이콘(icon.icns)과 앱 안에서 쓰는 그림(icon.png)으로 만든다. 그림을 고쳤을 때만 쓴다.
// 쓰는 법: NODE_PATH=$(npm root -g) node tools/icon.cjs   (Playwright와 Chromium이 필요하다)
const { chromium } = require('playwright'), fs = require('node:fs'), path = require('node:path'), A = path.join(__dirname, '../assets');
// icns 안의 이름표와 화소. ic11~ic14는 두 배로 촘촘한 화면용
const KIND = [['icp4', 16], ['icp5', 32], ['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256], ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]];
(async () => {
  const b = await chromium.launch(), p = await b.newPage(), svg = fs.readFileSync(path.join(A, 'icon.svg'), 'utf8'), png = {};
  for (const n of new Set(KIND.map(k => k[1]))) { await p.setViewportSize({ width: n, height: n }); await p.setContent(`<style>body{margin:0}svg{width:${n}px;height:${n}px;display:block}</style>${svg}`); png[n] = await p.screenshot({ omitBackground: true }); }
  await b.close(); const head = (t, n) => { const h = Buffer.alloc(8); h.write(t, 0, 'latin1'); h.writeUInt32BE(n + 8, 4); return h; }, body = Buffer.concat(KIND.flatMap(([t, n]) => [head(t, png[n].length), png[n]]));
  fs.writeFileSync(path.join(A, 'icon.icns'), Buffer.concat([head('icns', body.length), body])); fs.writeFileSync(path.join(A, 'icon.png'), png[256]); console.log('icon.icns', body.length + 8, 'icon.png', png[256].length);
})();
