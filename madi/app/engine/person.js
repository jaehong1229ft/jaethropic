// 사람과 배경을 나누는 마스크. 구글이 공개한 작은 모델(MediaPipe Selfie Segmenter)을 이 컴퓨터 안에서만 돌린다.

const DIR = '/app/vendor/vision/', S = 256;
let seg = null, job = null;
/** 켤 때까지 기다릴 약속. 이미 켜졌으면 null */
export const personReady = () => seg ? null : job ||= (async () => {
  // 이 부품은 옛 방식(importScripts)으로 나머지를 부른다. 미리 불러 두고 그 자리는 비워 둔다
  self.importScripts = self.custom_dbg = () => {}; await import(DIR + 'vision_wasm_internal.js'); const { ImageSegmenter } = await import(DIR + 'vision_bundle.mjs');
  seg = await ImageSegmenter.createFromOptions({ wasmLoaderPath: DIR + 'vision_wasm_internal.js', wasmBinaryPath: DIR + 'vision_wasm_internal.wasm' }, { baseOptions: { modelAssetPath: DIR + 'person.tflite', delegate: 'CPU' }, runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true });
})().catch(e => { job = null; console.error('사람 구분 부품을 켜지 못함', e); });

export class Person {
  constructor(gl) { this.gl = gl; this.map = new Map(); }
  ready() { return personReady(); }
  /** 효과에 들어온 그림에서 사람인 곳은 1, 배경은 0인 텍스처 */
  mask(c) {
    if (!seg) { personReady(); return null; } const px = this.gl.read(c.src, S, S), r = seg.segment(new ImageData(new Uint8ClampedArray(px.buffer, px.byteOffset, px.length), S, S)), m = r.confidenceMasks.at(-1).getAsFloat32Array(); let e = this.map.get(c.key); if (!e) { this.map.set(c.key, e = { d: new Float32Array(S * S * 4), t: -9 }); if (this.map.size > 12) { const [k, o] = this.map.entries().next().value; this.map.delete(k); this.gl.drop(o.tex); } }
    const near = Math.abs(c.t - e.t) < .12 && c.t !== e.t; e.t = c.t; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, o = ((S - 1 - y) * S + x) * 4, v = m[i]; e.d[o] = e.d[o + 1] = e.d[o + 2] = e.d[o + 3] = near ? e.d[o] * .35 + v * .65 : v; } r.close(); return e.tex = this.gl.table(e.d, S, S, e.tex);
  }
}
