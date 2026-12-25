// 띄어쓰기 점수표를 가르친다. 글자와 글자 사이마다 둘레에 있는 글자 조각 19개의 점수를 더해 띄울지 정한다(로지스틱 회귀).
//   train <가르칠 글> <시험할 글> <만들 파일> <남길 조각 수>
// 한 바퀴는 모든 조각으로 가르치고, 쓸모가 큰 조각만 남긴 뒤 한 바퀴 더 가르친다.
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define PIECES 19
#define SIZE (1u << 24)
#define LONGEST 4000
// 조각의 자리 {처음, 길이}. 둘레 여덟 글자를 0~7로 셀 때 3번이 사이의 바로 앞 글자, 4번이 바로 뒤 글자다. main/spacing.js와 같아야 한다
static const int P[PIECES][2] = {{3,1},{4,1},{2,1},{5,1},{2,2},{3,2},{4,2},{1,3},{2,3},{3,3},{4,3},{0,4},{1,4},{2,4},{3,4},{4,4},{1,5},{2,5},{1,6}};
static float *w, *g2, *seen; // 점수, 지금까지의 기울기 제곱 합, 나온 횟수
static uint8_t *keep;        // 남길 조각이면 1

/** 글자 조각을 표의 칸 번호로 바꾼다 */
static inline uint32_t slot(const uint16_t *c, int k) {
  uint32_t h = 2166136261u ^ (uint32_t)(k * 0x9E3779B1u);
  for (int i = 0; i < P[k][1]; i++) { h ^= c[P[k][0] + i]; h *= 16777619u; h ^= h >> 15; }
  h *= 0x85EBCA6Bu; h ^= h >> 13; return h & (SIZE - 1);
}
/** 한 줄을 읽어 글자(c)와 '앞을 띄웠나'(y)로 나눈다. 앞뒤에는 처음(1)과 끝(2)을 뜻하는 글자를 넷씩 붙인다. 글자 수를 돌려준다 */
static int line(FILE *f, uint16_t *c, uint8_t *y) {
  static char buf[1 << 16]; if (!fgets(buf, sizeof buf, f)) return -1; int n = 0, gap = 0;
  for (unsigned char *p = (unsigned char *)buf; *p && *p != '\n' && n < LONGEST;) {
    uint32_t u; if (*p < 0x80) u = *p++; else if (*p < 0xE0) { u = (*p & 31) << 6 | (p[1] & 63); p += 2; } else if (*p < 0xF0) { u = (*p & 15) << 12 | (p[1] & 63) << 6 | (p[2] & 63); p += 3; } else { p += 4; continue; }
    if (u == ' ') { gap = 1; continue; }
    c[4 + n] = (uint16_t)u; y[n++] = gap; gap = 0;
  }
  for (int i = 0; i < 4; i++) { c[i] = 1; c[4 + n + i] = 2; }
  return n;
}
static float score(const uint16_t *c, uint32_t *h) { float z = 0; for (int k = 0; k < PIECES; k++) { h[k] = slot(c, k); z += w[h[k]]; } return z; }

static void test(const char *file, const char *say) {
  static uint16_t c[LONGEST + 8]; static uint8_t y[LONGEST]; uint32_t h[PIECES]; FILE *f = fopen(file, "r"); int n; long all = 0, cut = 0, stick = 0;
  while ((n = line(f, c, y)) >= 0) for (int i = 1; i < n; i++) { int p = score(c + i, h) > 0; all++; cut += p && !y[i]; stick += !p && y[i]; }
  fclose(f); printf("%s: 사이 %ld곳 가운데 틀림 %.2f%% (낱말 안을 띄움 %.2f%%, 띄울 곳을 붙임 %.2f%%)\n", say, all, 100. * (cut + stick) / all, 100. * cut / all, 100. * stick / all); fflush(stdout);
}
/** 한 바퀴 가르친다(AdaGrad). 횟수를 세는 것은 첫 바퀴뿐이다 */
static void teach(const char *file, int count) {
  static uint16_t c[LONGEST + 8]; static uint8_t y[LONGEST]; uint32_t h[PIECES]; const float step = .12f, shrink = 2e-7f; FILE *f = fopen(file, "r"); int n;
  while ((n = line(f, c, y)) >= 0) for (int i = 1; i < n; i++) {
    float d = 1 / (1 + expf(-score(c + i, h))) - y[i];
    for (int k = 0; k < PIECES; k++) { uint32_t q = h[k]; if (!keep[q]) continue; float g = d + shrink * w[q]; g2[q] += g * g; w[q] -= step * g / sqrtf(g2[q]); if (count) seen[q]++; }
  }
  fclose(f);
}
static int down(const void *a, const void *b) { float x = *(const float *)a, y = *(const float *)b; return x < y ? 1 : x > y ? -1 : 0; }
/** 쓸모(점수의 크기 × 나온 횟수의 제곱근)가 큰 조각만 most개 남긴다. 세 번도 안 나온 조각은 버린다 */
static void prune(long most) {
  float *use = malloc(SIZE * 4), *order = malloc(SIZE * 4); for (uint32_t i = 0; i < SIZE; i++) use[i] = seen[i] < 3 ? 0 : fabsf(w[i]) * sqrtf(seen[i]);
  memcpy(order, use, SIZE * 4); qsort(order, SIZE, 4, down); for (uint32_t i = 0; i < SIZE; i++) if (use[i] <= order[most]) { keep[i] = 0; w[i] = 0; }
  free(use); free(order);
}
/** 쓰는 칸마다 앞 칸과의 거리(7비트씩, 이어지면 맨 위 비트가 1)와 점수(1/16 단위, 8비트)를 적는다 */
static void save(const char *file) {
  FILE *o = fopen(file, "wb"); uint32_t at = 0; long used = 0;
  for (uint32_t i = 0; i < SIZE; i++) { int q = (int)fmaxf(-127, fminf(127, roundf(w[i] * 16))); w[i] = q / 16.f; if (!q) continue; uint32_t d = i - at; at = i; while (d > 127) { fputc(128 | (d & 127), o); d >>= 7; } fputc(d, o); fputc((uint8_t)(int8_t)q, o); used++; }
  printf("조각 %ld개, %ld바이트\n", used, ftell(o)); fclose(o);
}
int main(int argc, char **argv) {
  if (argc < 5) { fprintf(stderr, "train <가르칠 글> <시험할 글> <만들 파일> <남길 조각 수>\n"); return 1; }
  w = calloc(SIZE, 4); g2 = calloc(SIZE, 4); seen = calloc(SIZE, 4); keep = malloc(SIZE); memset(keep, 1, SIZE); for (uint32_t i = 0; i < SIZE; i++) g2[i] = 1e-3f;
  teach(argv[1], 1); test(argv[2], "모든 조각"); prune(atol(argv[4])); teach(argv[1], 0); test(argv[2], "골라 담은 뒤"); save(argv[3]); test(argv[2], "8비트로 줄인 뒤"); return 0;
}
