// 3x3 합성곱 한 겹을 WebAssembly(SIMD, 숫자 4개씩 한 번에)로 계산합니다. net.js의 conv3와 같은 답을 냅니다. 고치면 아래처럼 다시 만들어 net.js의 WASM에 넣습니다.
//   python3 -m ziglang cc --target=wasm32-freestanding -mcpu=generic+simd128 -O3 -ffast-math -nostdlib -Wl,--no-entry -Wl,--export=conv3 -Wl,--export=heap -Wl,--initial-memory=8388608 -Wl,--strip-all -o conv.wasm conv.c
//   base64 -w0 conv.wasm
// x: 입력 ni장 x n칸 x n칸(n은 12까지), w: 가중치 no x ni x 3 x 3, b: 편향, add: 더할 장(0이면 없음), y: 출력, pad: 여유 공간
#include <wasm_simd128.h>
extern unsigned char __heap_base;
int heap(void) { return (int)&__heap_base; }
#define V v128_t
#define LD(p) wasm_v128_load(p)
#define MA(t, k, p) t = wasm_f32x4_add(t, wasm_f32x4_mul(k, LD(p)))
void conv3(int n, int ni, int no, const float *x, const float *w, const float *b, const float *add, float *y, float *pad, int relu) {
  const int s = 16, row = s * ni, nn = n * n;                          // 같은 줄의 모든 장을 이어 두어 메모리를 차례로 읽게 함
  for (int i = 0; i < (n + 2) * row + 16; i++) pad[i] = 0;
  for (int c = 0; c < ni; c++) for (int r = 0; r < n; r++) for (int q = 0; q < n; q++) pad[(r + 1) * row + c * s + q + 1] = x[c * nn + r * n + q];
  for (int o = 0; o < no; o++) for (int r = 0; r < n; r++) {
    V t0 = wasm_f32x4_splat(b[o]), t1 = t0, t2 = t0; const float *k = w + o * ni * 9, *p0 = pad + r * row, *p1 = p0 + row, *p2 = p1 + row;
    for (int c = 0; c < ni; c++, k += 9, p0 += s, p1 += s, p2 += s) {
#define ROW(p, i) { V a = wasm_f32x4_splat(k[i]), e = wasm_f32x4_splat(k[i + 1]), f = wasm_f32x4_splat(k[i + 2]); \
      MA(t0, a, p); MA(t0, e, p + 1); MA(t0, f, p + 2); MA(t1, a, p + 4); MA(t1, e, p + 5); MA(t1, f, p + 6); if (n > 8) { MA(t2, a, p + 8); MA(t2, e, p + 9); MA(t2, f, p + 10); } }
      ROW(p0, 0) ROW(p1, 3) ROW(p2, 6)
    }
    float f[12]; wasm_v128_store(f, t0); wasm_v128_store(f + 4, t1); wasm_v128_store(f + 8, t2);
    for (int j = 0; j < n; j++) { int z = o * nn + r * n + j; float v = f[j] + (add ? add[z] : 0); y[z] = relu && v < 0 ? 0 : v; }
  }
}
