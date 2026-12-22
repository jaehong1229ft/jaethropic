// 신경망의 교재를 만드는 프로그램. 컴퓨터끼리 오셀로를 두고 (판, 좋은 수, 예상 돌 차이)를 기록합니다.
//   g++ -O3 -march=native -pthread gen.cpp -o gen
//   ./gen tune  weights.bin 라운드 판수        자기 대국 → 결과로 평가표 고치기 → 다시 자기 대국 …
//   ./gen label weights.bin data.bin 판수 깊이  고친 평가표로 깊게 읽어 교재 쓰기
// 판은 비트보드(64비트 정수 두 개: 내 돌, 상대 돌)입니다. 0번 비트 = a1, 63번 비트 = h8.
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <immintrin.h>
#include <random>
#include <string>
#include <thread>
#include <vector>
using u64 = uint64_t;
struct B { u64 me, op; };

static const u64 NA = 0xfefefefefefefefeULL, NH = 0x7f7f7f7f7f7f7f7fULL;
template <int D> static inline u64 sh(u64 x) {
  if (D == 0) return x << 8; if (D == 1) return x >> 8; if (D == 2) return (x << 1) & NA; if (D == 3) return (x >> 1) & NH;
  if (D == 4) return (x << 9) & NA; if (D == 5) return (x >> 9) & NH; if (D == 6) return (x << 7) & NH; return (x >> 7) & NA;
}
template <int D> static inline u64 mv(u64 a, u64 o) { u64 t = sh<D>(a) & o; for (int i = 0; i < 5; i++) t |= sh<D>(t) & o; return sh<D>(t); }
static inline u64 moves(B b) {
  u64 a = b.me, o = b.op;
  return (mv<0>(a, o) | mv<1>(a, o) | mv<2>(a, o) | mv<3>(a, o) | mv<4>(a, o) | mv<5>(a, o) | mv<6>(a, o) | mv<7>(a, o)) & ~(a | o);
}
template <int D> static inline u64 fl(u64 m, u64 a, u64 o) { u64 f = 0, t = sh<D>(m); while (t & o) { f |= t; t = sh<D>(t); } return (t & a) ? f : 0; }
static inline B play(B b, int s) {
  u64 m = 1ULL << s, a = b.me, o = b.op;
  u64 f = fl<0>(m, a, o) | fl<1>(m, a, o) | fl<2>(m, a, o) | fl<3>(m, a, o) | fl<4>(m, a, o) | fl<5>(m, a, o) | fl<6>(m, a, o) | fl<7>(m, a, o);
  return { o & ~f, a | f | m };
}
static inline int pc(u64 x) { return __builtin_popcountll(x); }
static inline int empties(B b) { return 64 - pc(b.me | b.op); }
static inline int diff(B b) { return pc(b.me) - pc(b.op); }

// ---- 평가표: 판의 일부(모양 11가지)가 어떤 상태일 때 최종 돌 차이가 평균 얼마였는가 ----
static u64 flipV(u64 x) { return __builtin_bswap64(x); }
static u64 flipH(u64 x) {
  x = ((x >> 1) & 0x5555555555555555ULL) | ((x & 0x5555555555555555ULL) << 1);
  x = ((x >> 2) & 0x3333333333333333ULL) | ((x & 0x3333333333333333ULL) << 2);
  return ((x >> 4) & 0x0f0f0f0f0f0f0f0fULL) | ((x & 0x0f0f0f0f0f0f0f0fULL) << 4);
}
static u64 flipD(u64 x) {
  u64 t = 0x0f0f0f0f00000000ULL & (x ^ (x << 28)); x ^= t ^ (t >> 28);
  t = 0x3333000033330000ULL & (x ^ (x << 14)); x ^= t ^ (t >> 14);
  t = 0x5500550055005500ULL & (x ^ (x << 7)); return x ^ t ^ (t >> 7);
}
static const int NP = 11, NF = NP * 8, STAGES = 11;
static const u64 MASK[NP] = {
  0x00000000000042ffULL, 0x000000000000ff00ULL, 0x0000000000ff0000ULL, 0x00000000ff000000ULL, // 변+X, 2~4줄
  0x8040201008040201ULL, 0x0080402010080402ULL, 0x0000804020100804ULL, 0x0000008040201008ULL, 0x0000000080402010ULL, // 대각선
  0x0000000000070707ULL, 0x0000000000001f1fULL }; // 귀 3x3, 귀 2x5
static int T3[1024], OFF[NP + 1];
static std::vector<float> W;
static void init() {
  for (int i = 0; i < 1024; i++) { int v = 0, p = 1; for (int k = 0; k < 10; k++, p *= 3) if (i >> k & 1) v += p; T3[i] = v; }
  for (int i = 0; i < NP; i++) { int p = 1; for (int k = pc(MASK[i]); k--;) p *= 3; OFF[i + 1] = OFF[i] + p; }
  W.assign((size_t)STAGES * OFF[NP], 0.f);
}
static inline int stage(B b) { return (60 - empties(b)) / 6; }
static inline void feats(B b, int *f) {
  u64 a[8], o[8];
  auto all = [](u64 x, u64 *r) { r[0] = x; r[1] = flipV(x); r[2] = flipH(x); r[3] = flipV(r[2]); r[4] = flipD(x); r[5] = flipV(r[4]); r[6] = flipH(r[4]); r[7] = flipV(r[6]); };
  all(b.me, a); all(b.op, o);
  for (int s = 0; s < 8; s++) for (int p = 0; p < NP; p++) *f++ = OFF[p] + T3[_pext_u64(a[s], MASK[p])] + 2 * T3[_pext_u64(o[s], MASK[p])];
}
static inline float eval(B b) {
  int f[NF]; feats(b, f); const float *w = &W[(size_t)stage(b) * OFF[NP]];
  float v = 0; for (int i = 0; i < NF; i++) v += w[f[i]]; return v;
}

// ---- 탐색: 점수는 "둘 차례인 쪽의 최종 돌 차이" ----
static const u64 CORNER = 0x8100000000000081ULL;
static int solve(B b, int al, int be, bool passed) { // 끝까지 읽기
  u64 m = moves(b);
  if (!m) { if (passed) return diff(b); return -solve({ b.op, b.me }, -be, -al, true); }
  int e = empties(b), best = -99, n = 0; struct { int k; B c; } L[32];
  while (m) { int s = __builtin_ctzll(m); m &= m - 1; B c = play(b, s); int k = e > 5 ? pc(moves(c)) * 4 - ((1ULL << s & CORNER) ? 12 : 0) : 0; int i = n++; while (i && L[i - 1].k > k) { L[i] = L[i - 1]; i--; } L[i] = { k, c }; }
  for (int i = 0; i < n; i++) { int v = -solve(L[i].c, -be, -al, false); if (v > best) { best = v; if (v > al) al = v; if (al >= be) break; } }
  return best;
}
static float search(B b, int d, float al, float be, bool passed) {
  u64 m = moves(b);
  if (!m) { if (passed) return diff(b); return -search({ b.op, b.me }, d, -be, -al, true); }
  if (d <= 0) return eval(b);
  int n = 0; float best = -999; struct { float k; B c; } L[32];
  while (m) { int s = __builtin_ctzll(m); m &= m - 1; B c = play(b, s); float k = d > 2 ? eval(c) : pc(moves(c)); int i = n++; while (i && L[i - 1].k > k) { L[i] = L[i - 1]; i--; } L[i] = { k, c }; }
  for (int i = 0; i < n; i++) { float v = -search(L[i].c, d - 1, -be, -al, false); if (v > best) { best = v; if (v > al) al = v; if (al >= be) break; } }
  return best;
}
static float bestMove(B b, int depth, int exact, int &pick) {
  u64 m = moves(b); float best = -999; int e = empties(b); pick = -1;
  std::vector<std::pair<float, int>> L;
  while (m) { int s = __builtin_ctzll(m); m &= m - 1; L.push_back({ eval(play(b, s)), s }); }
  std::sort(L.begin(), L.end());
  for (auto &[k, s] : L) { B c = play(b, s); float v = e <= exact ? -(float)solve(c, -65, best < -64 ? 65 : -(int)best, false) : -search(c, depth - 1, -999, -best, false); if (v > best) { best = v; pick = s; } }
  return best;
}

struct Rec { u64 me, op; float score; int32_t move; };
template <class F> static void selfplay(int games, int depth, int exact, double wild, unsigned seed, F done) {
  std::atomic<int> left(games); std::vector<std::thread> T; int nt = std::thread::hardware_concurrency();
  for (int t = 0; t < nt; t++) T.emplace_back([&, t] {
    std::mt19937 r(seed * 1000 + t); std::vector<Rec> g;
    while (left-- > 0) {
      g.clear(); B b{ 0x0000000810000000ULL, 0x0000001008000000ULL }; int open = 2 + r() % 14, ply = 0; bool passed = false; int side = 1; std::vector<int> sides;
      for (;; ply++) {
        u64 m = moves(b);
        if (!m) { if (passed) break; passed = true; b = { b.op, b.me }; side = -side; continue; }
        passed = false; int s = -1; float v = 0;
        auto rnd = [&] { int k = r() % pc(m); u64 x = m; while (k--) x &= x - 1; return __builtin_ctzll(x); };
        if (ply >= open) { v = bestMove(b, depth, exact, s); g.push_back({ b.me, b.op, v, s }); sides.push_back(side); }
        if (ply < open || std::uniform_real_distribution<>()(r) < wild) s = rnd();
        b = play(b, s); side = -side;
      }
      done(t, g, sides, diff(b) * side);
    } });
  for (auto &x : T) x.join();
}

int main(int c, char **a) {
  init(); std::string mode = c > 1 ? a[1] : "";
  if (FILE *f = fopen(a[2], "rb")) { if (fread(W.data(), 4, W.size(), f)) {} fclose(f); }
  if (mode == "tune") {
    int rounds = atoi(a[3]), games = atoi(a[4]); int nt = std::thread::hardware_concurrency();
    for (int r = 0; r < rounds; r++) {
      std::vector<std::vector<Rec>> D(nt);
      // 앞쪽은 실제 결과, 끝 10칸은 끝까지 읽은 값으로 고칩니다.
      selfplay(games, r < 2 ? 2 : 4, 10, 0.05, 100 + r + time(0) % 1000, [&](int t, std::vector<Rec> &g, std::vector<int> &sd, int end) {
        for (size_t i = 0; i < g.size(); i++) { if (empties({ g[i].me, g[i].op }) > 10) g[i].score = 0.5f * g[i].score * (r > 0) + (r > 0 ? 0.5f : 1.f) * end * sd[i]; D[t].push_back(g[i]); } });
      std::vector<Rec> A; for (auto &d : D) A.insert(A.end(), d.begin(), d.end());
      std::mt19937 rg(r); std::shuffle(A.begin(), A.end(), rg); size_t hold = A.size() / 20; double err = 0;
      for (int ep = 0; ep < 6; ep++) { float lr = 0.15f / NF / (1 + ep); // 대칭 판에서는 같은 칸이 8번까지 겹쳐 더해지므로 작게
        for (size_t i = hold; i < A.size(); i++) { B b{ A[i].me, A[i].op }; int f[NF]; feats(b, f); float *w = &W[(size_t)stage(b) * OFF[NP]]; float v = 0; for (int k : f) v += w[k]; float e = (A[i].score - v) * lr; for (int k : f) w[k] += e; } }
      for (size_t i = 0; i < hold; i++) err += std::abs(A[i].score - eval({ A[i].me, A[i].op }));
      printf("라운드 %d: 국면 %zu, 안 본 국면의 평균 오차 %.2f개\n", r + 1, A.size(), err / hold); fflush(stdout);
      FILE *f = fopen(a[2], "wb"); fwrite(W.data(), 4, W.size(), f); fclose(f);
    }
  } else if (mode == "label") {
    int nt = std::thread::hardware_concurrency(); std::vector<std::vector<Rec>> D(nt);
    selfplay(atoi(a[4]), atoi(a[5]), 12, 0.12, c > 6 ? atoi(a[6]) : 7, [&](int t, std::vector<Rec> &g, std::vector<int> &, int) { D[t].insert(D[t].end(), g.begin(), g.end()); });
    FILE *f = fopen(a[3], "ab"); size_t n = 0; for (auto &d : D) { fwrite(d.data(), sizeof(Rec), d.size(), f); n += d.size(); } fclose(f); printf("국면 %zu\n", n);
  }
}
