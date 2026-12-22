// 윷놀이와 세계일주의 신경망(층 세 개)을 WebAssembly(SIMD, 숫자 4개씩 한 번에)로 계산합니다. 고치면 아래처럼 다시 만들어 party-net.js의 WASM에 넣습니다.
//   python3 -m ziglang cc --target=wasm32-freestanding -mcpu=generic+simd128 -O3 -ffast-math -nostdlib -Wl,--no-entry -Wl,--export=run -Wl,--export=heap -Wl,--initial-memory=8388608 -Wl,--strip-all -o party.wasm party.c
//   base64 -w0 party.wasm
// 입력은 대부분 0이라서 0이 아닌 칸만 (번호 idx, 값 val/255)로 받습니다. off[r]~off[r+1]이 r번째 국면의 몫입니다.
// size = {입력, 첫째 층, 둘째 층, 출력}, w = 층마다 가중치(들어오는 칸마다 한 줄)와 편향, y = 국면마다 출력
#include <wasm_simd128.h>
extern unsigned char __heap_base;
int heap(void) { return (int)&__heap_base; }
static void add(int n, float k, const float *w, float *y) {
  const v128_t v = wasm_f32x4_splat(k);
  for (int i = 0; i < n; i += 4) wasm_v128_store(y + i, wasm_f32x4_add(wasm_v128_load(y + i), wasm_f32x4_mul(v, wasm_v128_load(w + i))));
}
static void copy(int n, const float *a, float *b) { for (int i = 0; i < n; i += 4) wasm_v128_store(b + i, wasm_v128_load(a + i)); }
void run(int n, const int *off, const unsigned short *idx, const unsigned char *val, const int *size, const float *w, float *tmp, float *y) {
  const int in = size[0], a = size[1], b = size[2], c = size[3];
  const float *w1 = w, *b1 = w1 + in * a, *w2 = b1 + a, *b2 = w2 + a * b, *w3 = b2 + b, *b3 = w3 + b * c;
  float *h = tmp, *g = tmp + a;
  for (int r = 0; r < n; r++, y += c) {
    copy(a, b1, h); for (int k = off[r]; k < off[r + 1]; k++) add(a, val[k] * (1 / 255.f), w1 + idx[k] * a, h);
    copy(b, b2, g); for (int i = 0; i < a; i++) if (h[i] > 0) add(b, h[i], w2 + i * b, g); // 음수는 0으로 치므로(ReLU) 건너뜀
    copy(c, b3, y); for (int i = 0; i < b; i++) if (g[i] > 0) add(c, g[i], w3 + i * c, y);
  }
}
