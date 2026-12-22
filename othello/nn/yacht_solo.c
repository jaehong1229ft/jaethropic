// 혼자 하는 요트다이스의 정답: 빈칸(filled)과 상단 합계(0~63)마다 "앞으로 얻을 점수의 기댓값이 가장 큰 방법"으로 했을 때의 기댓값 E[filled][upper]. 신경망의 첫 스승이자 세기를 재는 기준
//   gcc -O3 -o yacht_solo yacht_solo.c && ./yacht_solo > 작업폴더/solo.bin        (규칙은 yacht.js와 같아야 합니다)
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
static int nset, setn[462][7], size_[462], add[462][7], drop[462][7], ndrop[462], pt[12][252]; static int idx[6][6][6][6][6][6];
static float E[4096][64];
static void make(int *n, int k, int left, int sz) { if (k == 6) { n[6] = left; memcpy(setn[nset], n, sizeof(int) * 7); size_[nset] = sz; idx[n[1]][n[2]][n[3]][n[4]][n[5]][n[6]] = nset++; return; } for (int i = left; i >= 0; i--) { n[k] = i; make(n, k + 1, left - i, sz); } }
static int score(const int *n, int c) { if (c < 6) return n[c + 1] * (c + 1); int s = 0, m = 0, pr = 0, run = 0, lg = 0; for (int k = 1; k <= 6; k++) { s += n[k] * k; if (n[k] > m) m = n[k]; if (n[k] == 2) pr = 1; run = n[k] ? run + 1 : 0; if (run > lg) lg = run; } switch (c) { case 6: return s; case 7: return m >= 4 ? s : 0; case 8: return m == 3 && pr ? s : 0; case 9: return lg >= 4 ? 15 : 0; case 10: return lg >= 5 ? 30 : 0; default: return m == 5 ? 50 : 0; } }
int main(void) {
  int n[7] = {0}; for (int s = 5; s >= 0; s--) { memset(n, 0, sizeof n); make(n, 1, s, s); }
  for (int i = 0; i < nset; i++) { int *a = setn[i], b[7]; for (int k = 1; k <= 6; k++) { memcpy(b, a, sizeof b); if (size_[i] < 5) { b[k]++; add[i][k] = idx[b[1]][b[2]][b[3]][b[4]][b[5]][b[6]]; b[k]--; } if (a[k]) { b[k]--; drop[i][ndrop[i]++] = idx[b[1]][b[2]][b[3]][b[4]][b[5]][b[6]]; } } }
  for (int c = 0; c < 12; c++) for (int i = 0; i < 252; i++) pt[c][i] = score(setn[i], c);
  for (int filled = 4094; filled >= 0; filled--) for (int u = 0; u < 64; u++) { // filled: 채운 칸. 큰 수부터 하면 다음 상태가 늘 먼저 계산됨
    float V[462], B[462]; for (int i = 0; i < 252; i++) { float b = -1; for (int c = 0; c < 12; c++) if (!(filled >> c & 1)) { int v = pt[c][i], u2 = c < 6 ? (u + v > 63 ? 63 : u + v) : u; float x = v + (u < 63 && u2 == 63 ? 35 : 0) + E[filled | 1 << c][u2]; if (x > b) b = x; } V[i] = b; }
    float leaf[252]; memcpy(leaf, V, sizeof leaf);
    for (int left = 1; left <= 3; left++) { for (int i = 252; i < 462; i++) { float s = 0; for (int k = 1; k <= 6; k++) s += V[add[i][k]]; V[i] = s / 6; } if (left == 3) break; for (int i = 461; i >= 0; i--) { float b = i < 252 ? leaf[i] : V[i]; for (int k = 0; k < ndrop[i]; k++) if (B[drop[i][k]] > b) b = B[drop[i][k]]; B[i] = b; } memcpy(V, B, sizeof(float) * 252); }
    E[filled][u] = V[461];
  }
  fprintf(stderr, "처음 기댓값 %.3f\n", E[0][0]); fwrite(E, 1, sizeof E, stdout); return 0;
}
