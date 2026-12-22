// 쇼기 신경망의 교재를 만듭니다. shogi.js의 규칙과 탐색을 C++로 옮겨 스스로 두게 하고, 국면마다 탐색이 고른 수와 형세를 적습니다.
//   g++ -O3 -march=native -o shogi_gen shogi_gen.cpp
//   ./shogi_gen perft 4                     규칙 검산(시작 국면: 30, 900, 25470, 719731)
//   ./shogi_gen 나갈파일 판수 깊이 씨앗       한 줄기(코어마다 하나씩 띄웁니다)
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cmath>
#include <vector>
using namespace std;
struct Moves { int n = 0, a[600]; void push_back(int m) { a[n++] = m; } void clear() { n = 0; } int size() const { return n; } bool empty() const { return !n; } int *begin() { return a; } int *end() { return a + n; } const int *begin() const { return a; } const int *end() const { return a + n; } int operator[](int i) const { return a[i]; } };
enum { P = 1, L, N, S, G, B, R, K, WALL = 99, MATE = 30000, INF = 32000 };
static int SQ[81], ROW[143], COL[143], DIRS[8] = {-12, -11, -10, -1, 1, 10, 11, 12};
static vector<int> STEP[32], SLIDE[32];
static uint8_t STEPBIT[32], SLIDEBIT[32], bd[143];
static int hnd[2][9], king_[2], turn_ = 0, mat = 0, sp = 0, PST[16][81];
static uint64_t key = 0, Z[32][143], H[2][9][20], T;
static int VAL[16] = {0, 100, 300, 340, 500, 560, 800, 960, 0, 520, 480, 500, 540, 0, 1120, 1320}, HVAL[9] = {0, 112, 320, 370, 540, 610, 890, 1060, 0}, NEAR_[9] = {0, 34, 22, 12, 5, 0, 0, 0, 0};
struct St { int m, cap, mat; uint64_t key; bool chk; }; static St st[1300];
static uint64_t rs = 1; static uint64_t rnd() { rs ^= rs << 13; rs ^= rs >> 7; rs ^= rs << 17; return rs; }
static double uni() { return (rnd() >> 11) * (1.0 / 9007199254740992.0); }
static int base(int p) { int t = p & 15; return t > 8 ? t - 8 : t; }

static void init() {
  for (int i = 0; i < 143; i++) ROW[i] = COL[i] = 0;
  for (int r = 0; r < 9; r++) for (int c = 0; c < 9; c++) { int s = (r + 2) * 11 + c + 1; SQ[r * 9 + c] = s; ROW[s] = r; COL[s] = c; }
  vector<int> diag = {-12, -10, 10, 12}, orth = {-11, -1, 1, 11}, gold = {-12, -11, -10, -1, 1, 11};
  STEP[P] = {-11}; STEP[N] = {-23, -21}; STEP[S] = {-12, -11, -10, 10, 12}; STEP[G] = gold; STEP[K] = vector<int>(DIRS, DIRS + 8);
  SLIDE[L] = {-11}; SLIDE[B] = diag; SLIDE[R] = orth; for (int t : {P, L, N, S}) STEP[t + 8] = gold;
  SLIDE[B + 8] = diag; STEP[B + 8] = orth; SLIDE[R + 8] = orth; STEP[R + 8] = diag;
  for (int p = 1; p < 16; p++) { for (int d : STEP[p]) STEP[p + 16].push_back(-d); for (int d : SLIDE[p]) SLIDE[p + 16].push_back(-d); }
  for (int p = 1; p < 32; p++) for (int i = 0; i < 8; i++) { bool a = count(STEP[p].begin(), STEP[p].end(), DIRS[i]), b = count(SLIDE[p].begin(), SLIDE[p].end(), DIRS[i]); if (a || b) STEPBIT[p] |= 1 << i; if (b) SLIDEBIT[p] |= 1 << i; }
  uint64_t keep = rs; rs = 20261222; for (auto &a : Z) for (auto &x : a) x = rnd(); for (auto &a : H) for (auto &b : a) for (auto &x : b) x = rnd(); T = rnd(); rs = keep;
  for (int r = 0; r < 9; r++) for (int c = 0; c < 9; c++) {
    int i = r * 9 + c, mid = 4 - abs(4 - c);
    PST[P][i] = (6 - r) * 4 + (c == 7 ? (6 - r) * 8 : 0) + (c == 2 && r < 6 ? 16 : 0) - (r < 6 && (c == 0 || c == 8) ? 2 : 0);
    PST[S][i] = (r >= 4 && r <= 6 ? 10 : 0) + mid * 3 - (r == 8 ? 14 : 0); PST[G][i] = (r == 7 ? 12 : r == 8 ? 2 : -10) + mid * 2;
    PST[N][i] = r == 8 ? 0 : r == 6 ? 8 : -4; PST[B][i] = mid * 2; PST[R][i] = r < 3 ? 25 : 0;
    PST[K][i] = r == 8 ? 10 : r == 7 ? (c > 2 && c < 6 ? -34 : 22) : -40 * (7 - r);
  }
}
static void setHand(int side, int t, int n) { int w = hnd[side][t]; key ^= H[side][t][w] ^ H[side][t][n]; mat += (side ? -1 : 1) * (n - w) * HVAL[t]; hnd[side][t] = n; }
static void put(int s, int p) { bd[s] = p; key ^= Z[p][s]; mat += p > 16 ? -VAL[p & 15] : VAL[p]; if ((p & 15) == K) king_[p >> 4] = s; }
static int lift(int s) { int p = bd[s]; bd[s] = 0; key ^= Z[p][s]; mat -= p > 16 ? -VAL[p & 15] : VAL[p]; return p; }
static void make(int m) {
  int to = m & 255, fr = m >> 8 & 255, us = turn_, cap = 0; st[sp].m = m; st[sp].key = key; st[sp].mat = mat;
  if (fr >= 200) { int t = fr - 200; setHand(us, t, hnd[us][t] - 1); put(to, t + us * 16); }
  else { if (bd[to]) { cap = lift(to); int t = base(cap); if (t != K) setHand(us, t, hnd[us][t] + 1); } int p = lift(fr); put(to, m >> 16 ? p + 8 : p); }
  st[sp++].cap = cap; turn_ = us ^ 1; key ^= T;
}
static void unmake() {
  St &x = st[--sp]; int m = x.m, cap = x.cap, to = m & 255, fr = m >> 8 & 255, us = turn_ ^= 1;
  if (fr >= 200) { bd[to] = 0; hnd[us][fr - 200]++; }
  else { int p = m >> 16 ? bd[to] - 8 : bd[to]; bd[fr] = p; bd[to] = cap; if ((p & 15) == K) king_[us] = fr; if (cap) { int t = base(cap); if (t != K) hnd[us][t]--; else king_[us ^ 1] = to; } }
  key = x.key; mat = x.mat;
}
static bool attacked(int s, int side) {
  for (int i = 0; i < 8; i++) {
    int d = DIRS[i], bit = 1 << (7 - i), q = s + d, p = bd[q];
    if (p && p != WALL) { if (p >> 4 == side && STEPBIT[p] & bit) return true; continue; }
    while (!p) { q += d; p = bd[q]; }
    if (p != WALL && p >> 4 == side && SLIDEBIT[p] & bit) return true;
  }
  int k = N + side * 16, f = side ? -1 : 1; return bd[s + 23 * f] == k || bd[s + 21 * f] == k;
}
static bool checked(int side) { return attacked(king_[side], side ^ 1); }
static void gen(Moves &out, bool all, bool caps) {
  out.clear(); int us = turn_, off = us * 16;
  for (int i = 0; i < 81; i++) {
    int fr = SQ[i], p = bd[fr]; if (!p || p >> 4 != us) continue;
    int t = p & 15, rf = us ? 8 - ROW[fr] : ROW[fr];
    auto add = [&](int to) {
      int q = bd[to], rt = us ? 8 - ROW[to] : ROW[to]; bool pro = t < 8 && t != G && (rf < 3 || rt < 3);
      if (caps && !q && !(pro && (t == P || t >= B))) return;
      int m = to | fr << 8; if (pro) out.push_back(m | 1 << 16);
      if (((t == P || t == L) && rt == 0) || (t == N && rt < 2)) return;
      if (pro && !all && (t == P || t == B || t == R || (t == L && rt == 1))) return;
      out.push_back(m);
    };
    for (int d : STEP[p]) { int q = bd[fr + d]; if (q != WALL && (!q || q >> 4 != us)) add(fr + d); }
    for (int d : SLIDE[p]) for (int s = fr + d;; s += d) { int q = bd[s]; if (q == WALL || (q && q >> 4 == us)) break; add(s); if (q) break; }
  }
  if (caps) return;
  for (int t = P; t <= R; t++) if (hnd[us][t]) for (int c = 0; c < 9; c++) {
    if (t == P) { bool two = false; for (int r = 0; r < 9; r++) if (bd[SQ[r * 9 + c]] == P + off) two = true; if (two) continue; }
    for (int r = 0; r < 9; r++) { int s = SQ[r * 9 + c], rr = us ? 8 - r : r; if (bd[s] || (rr == 0 && t <= N) || (rr == 1 && t == N)) continue; out.push_back(s | (200 + t) << 8); }
  }
}
static bool hasReply() { int us = turn_; Moves v; gen(v, true, false); for (int m : v) { make(m); bool ok = !checked(us); unmake(); if (ok) return true; } return false; }
static bool pawnDropMate(int m) { if ((m >> 8 & 255) != 200 + P) return false; int mover = turn_ ^ 1; return (m & 255) + (mover ? 11 : -11) == king_[turn_] && !hasReply(); }
static Moves legal() { int us = turn_; Moves v, o; gen(v, true, false); for (int m : v) { make(m); if (!checked(us) && !pawnDropMate(m)) o.push_back(m); unmake(); } return o; }
static long perft(int d) { Moves v = legal(); if (d == 1) return v.size(); long n = 0; for (int m : v) { make(m); n += perft(d - 1); unmake(); } return n; }

static void load(const char *s) {
  for (int i = 0; i < 143; i++) bd[i] = WALL; for (int q : SQ) bd[q] = 0; memset(hnd, 0, sizeof hnd); key = 0; mat = sp = turn_ = 0;
  int r = 0, c = 0; const char *L_ = " PLNSGBRK";
  for (; *s != ' '; s++) if (*s == '/') { r++; c = 0; } else if (*s >= '1' && *s <= '9') c += *s - '0'; else { bool lo = *s > 'Z'; put(SQ[r * 9 + c++], int(strchr(L_, lo ? *s - 32 : *s) - L_) + (lo ? 16 : 0)); }
  if (s[1] == 'w') { turn_ = 1; key ^= T; } st[0].chk = checked(turn_);
}

static int dist(int a, int b) { return max(abs(ROW[a] - ROW[b]), abs(COL[a] - COL[b])); }
static int evaluate() {
  int v = mat, rook[2] = {-1, -1};
  for (int i = 0; i < 81; i++) {
    int s = SQ[i], p = bd[s]; if (!p) continue; int side = p >> 4, t = p & 15, x = PST[t][side ? 80 - i : i];
    if (t == R) rook[side] = COL[s];
    if (t != K && t != P) { x += NEAR_[dist(s, king_[side ^ 1])]; if (t == G || t == S || (t > 8 && t < 13)) x += NEAR_[dist(s, king_[side])]; if (SLIDEBIT[p]) for (int d : SLIDE[p]) for (int q = s + d; !bd[q]; q += d) x += 3; }
    v += side ? -x : x;
  }
  for (int side = 0; side < 2; side++) {
    int k = king_[side], foe = side ^ 1, *h = hnd[foe], f = side ? 11 : -11, open = 0; double ammo = h[S] + h[G] + h[B] + h[R] + (h[N] + h[L]) / 2.0, x = 0;
    for (int d : DIRS) if (bd[k + d] != WALL && attacked(k + d, foe)) open++;
    x -= open * open * (3 + 2 * ammo); for (int d : {f - 1, f, f + 1}) if (bd[k + d] == P + side * 16) x += 14;
    if (rook[side] >= 0) x += min(5, abs(COL[k] - rook[side])) * 11;
    v += side ? -(int)x : (int)x;
  }
  return turn_ ? -v : v;
}

const int TS = 1 << 18; struct TT { uint64_t k; int m; int16_t s; int8_t d; uint8_t f; }; static TT tt[TS];
static int hist_[32 * 143], killer_[256]; static long nodes;
struct Picker { // 좋아 보이는 수부터 하나씩. 앞에서 가지가 잘리는 일이 많아 전부 정렬하지 않습니다
  Moves &ms; int v[600], i = 0;
  Picker(Moves &m_, int t, int ply) : ms(m_) { for (int k = 0; k < ms.n; k++) { int m = ms.a[k], to = m & 255, fr = m >> 8 & 255, cap = bd[to]; v[k] = m == t ? 1000000000 : cap ? 100000000 + VAL[cap & 15] * 16 - (fr < 200 ? VAL[bd[fr] & 15] : 0) : m >> 16 ? 50000000 + VAL[bd[fr] & 15] : m == killer_[ply] ? 40000000 : min(30000000, hist_[(fr >= 200 ? fr - 200 + turn_ * 16 : bd[fr]) * 143 + to]); } }
  int next() { if (i >= ms.n) return 0; int b = i; for (int k = i + 1; k < ms.n; k++) if (v[k] > v[b]) b = k; int m = ms.a[b], x = v[b]; for (int k = b; k > i; k--) ms.a[k] = ms.a[k - 1], v[k] = v[k - 1]; ms.a[i] = m; v[i++] = x; return m; }
};
static int quiet(int a, int b, int ply, int q) {
  nodes++; int us = turn_, best = -INF; bool inChk = q < 2 && checked(us), any = false;
  if (!inChk) { int rough = turn_ ? -mat : mat; best = rough > b + 700 || rough < a - 1900 ? rough : evaluate(); if (best >= b || q > 5) return best; a = max(a, best); }
  Moves v; gen(v, false, !inChk); Picker pk(v, 0, 255);
  while (int m = pk.next()) {
    int to = m & 255, cap = bd[to], fr = m >> 8 & 255;
    if (!inChk) { int gain = (cap ? VAL[cap & 15] + HVAL[base(cap)] : 0) + (m >> 16 ? 400 : 0); if (best + gain + 150 < a) continue; if (cap && !(m >> 16) && VAL[bd[fr] & 15] > VAL[cap & 15] + 150 && attacked(to, us ^ 1)) continue; }
    make(m); if (checked(us)) { unmake(); continue; } any = true; int x = -quiet(-b, -a, ply + 1, q + 1); unmake();
    if (x > best) { best = x; if (x > a) { a = x; if (x >= b) break; } }
  }
  return inChk && !any ? ply - MATE : best;
}
static int search(int depth, int a, int b, int ply, bool nullOk) {
  nodes++; for (int i = sp - 4; i >= 0 && i >= sp - 24; i -= 2) if (st[i].key == key) return 0;
  int us = turn_; bool inChk = checked(us); if (inChk && ply < 24) depth++; if (depth <= 0) return quiet(a, b, ply, 0);
  TT &e = tt[key & (TS - 1)]; int t = 0;
  if (e.k == key) { t = e.m; if (e.d >= depth) { int v = e.s; if (v > MATE - 500) v -= ply; else if (v < 500 - MATE) v += ply; if (e.f == 0 || (e.f == 1 && v >= b) || (e.f == 2 && v <= a)) return v; } }
  if (nullOk && !inChk && depth >= 3 && b < MATE - 500 && evaluate() >= b) {
    st[sp].m = 0; st[sp].key = key; st[sp].mat = mat; sp++; turn_ ^= 1; key ^= T; int v = -search(depth - 3, -b, 1 - b, ply + 1, false); sp--; turn_ ^= 1; key = st[sp].key; if (v >= b) return v > MATE - 500 ? b : v;
  }
  int best = -INF, bm = 0, n = 0, a0 = a; Moves v; gen(v, false, false); Picker pk(v, t, ply);
  while (int m = pk.next()) {
    bool qm = !bd[m & 255] && !(m >> 16); if (qm && n > 6 + depth * depth * 5 && !inChk && best > 500 - MATE) continue;
    make(m); if (checked(us) || pawnDropMate(m)) { unmake(); continue; } n++; int x;
    if (n == 1) x = -search(depth - 1, -b, -a, ply + 1, true);
    else { int red = qm && !inChk && depth >= 3 && n > 4 ? (n > 14 ? 2 : 1) : 0; x = -search(depth - 1 - red, -a - 1, -a, ply + 1, true); if (x > a && (red || x < b)) x = -search(depth - 1, -b, -a, ply + 1, true); }
    unmake();
    if (x > best) { best = x; bm = m; if (x > a) { a = x; if (x >= b) { if (qm) { killer_[ply] = m; int fr = m >> 8 & 255; hist_[(fr >= 200 ? fr - 200 + us * 16 : bd[fr]) * 143 + (m & 255)] += depth * depth; } break; } } }
  }
  if (!n) return ply - MATE;
  e.k = key; e.m = bm; e.d = depth; e.f = best >= b ? 1 : best > a0 ? 0 : 2; e.s = best > MATE - 500 ? best + ply : best < 500 - MATE ? best - ply : best; return best;
}
static int mateNodes;
static int mateIn(int n) {
  int us = turn_; Moves v; gen(v, false, false);
  for (int m : v) {
    if (--mateNodes < 0) return 0; make(m); bool win = !checked(us) && checked(turn_) && !pawnDropMate(m);
    if (win) { int them = turn_; Moves w; gen(w, true, false); for (int r : w) { make(r); bool ok = !checked(them), lost = ok && (n <= 1 || !mateIn(n - 2)); unmake(); if (lost) { win = false; break; } } }
    unmake(); if (win) return m;
  }
  return 0;
}
static int repetition() { // -1 아님, 2 무승부, 0·1 연속 장군을 부른 쪽
  int first = -1, n = 1; for (int i = sp - 2; i >= 0; i -= 2) if (st[i].key == key) { n++; first = i; }
  if (n < 4) return -1; bool mine = true, theirs = true; for (int i = first + 1; i <= sp; i++) if (!st[i].chk) { if ((sp - i) % 2) mine = false; else theirs = false; }
  return theirs ? turn_ ^ 1 : mine ? turn_ : 2;
}
static pair<int, int> think(const Moves &root0, int depth) {
  for (int n : {1, 3, 5}) { mateNodes = 600; int m = mateIn(n); if (m) return {m, MATE - n}; if (mateNodes < 0) break; }
  memset(killer_, 0, sizeof killer_); for (int &h : hist_) h /= 8; Moves root = root0; { Picker pk(root, 0, 0); while (pk.next()); } int best = 0;
  for (int d = 1; d <= depth; d++) {
    best = -INF; int bm = 0; for (int m : root) { make(m); int v = best == -INF ? -search(d - 1, -INF, INF, 1, true) : -search(d - 1, -best - 1, -best, 1, true); if (best != -INF && v > best) v = -search(d - 1, -INF, -best, 1, true); unmake(); if (v > best) { best = v; bm = m; } }
    rotate(root.begin(), find(root.begin(), root.end(), bm), find(root.begin(), root.end(), bm) + 1); if (abs(best) > MATE - 500 || root.size() == 1) break;
  }
  return {root[0], best};
}
// 신경망이 쓰는 수 번호: 둘 차례인 쪽이 아래에 오도록 돌린 판에서 (움직인 방향 10가지 x 승격 여부, 또는 놓은 기물 7가지) x 도착칸 81
static int code(int m) {
  int to = m & 255, fr = m >> 8 & 255, us = turn_, t = ROW[to] * 9 + COL[to]; if (us) t = 80 - t; if (fr >= 200) return (20 + fr - 201) * 81 + t;
  int dr = ROW[to] - ROW[fr], dc = COL[to] - COL[fr]; if (us) dr = -dr, dc = -dc; int d;
  if (dr == -2 && abs(dc) == 1) d = dc < 0 ? 8 : 9; else { int r = (dr > 0) - (dr < 0), c = (dc > 0) - (dc < 0), k = (r + 1) * 3 + c + 1; d = k > 4 ? k - 1 : k; }
  return (d + (m >> 16 ? 10 : 0)) * 81 + t;
}
#pragma pack(1)
struct Rec { uint8_t b[81], h[14]; int16_t mv, sc; int8_t res; }; // 내 기물 1~15, 상대 기물 17~31
#pragma pack()
int main(int c, char **v) {
  const char *START[] = {"lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b", "lnsgkgsn1/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w", "lnsgkgsnl/1r7/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w", "lnsgkgsnl/7b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w", "lnsgkgsnl/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w", "1nsgkgsn1/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w", "2sgkgs2/9/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w"};
  init(); if (c > 2 && !strcmp(v[1], "perft")) { load(START[0]); for (int d = 1; d <= atoi(v[2]); d++) printf("%d: %ld\n", d, perft(d)); return 0; }
  FILE *f = fopen(v[1], "wb"); int games = atoi(v[2]), depth = atoi(v[3]); rs = 88172645463325252ull + atoll(v[4]) * 1000003ull; for (int i = 0; i < 20; i++) rnd(); long total = 0, wins = 0;
  for (int g = 0; g < games; g++) {
    load(START[uni() < 0.85 ? 0 : 1 + rnd() % 6]); memset(tt, 0, sizeof tt); vector<Rec> rec; vector<int> who; int open = 2 + rnd() % 18, res = 2; double slip = uni() < 0.5 ? 0.03 : 0.12;
    while (sp < 320) {
      int rep = repetition(); if (rep >= 0) { res = rep == 2 ? 2 : rep ^ 1; break; }
      Moves ms = legal(); if (ms.empty()) { res = turn_ ^ 1; break; }
      auto [bm, sc] = think(ms, depth); Rec r; int us = turn_;
      for (int i = 0; i < 81; i++) { int p = bd[SQ[us ? 80 - i : i]]; r.b[i] = p && us ? p ^ 16 : p; }
      for (int t = 0; t < 7; t++) { r.h[t] = hnd[us][t + 1]; r.h[7 + t] = hnd[us ^ 1][t + 1]; }
      r.mv = code(bm); r.sc = sc; rec.push_back(r); who.push_back(us);
      int m = bm; if (sp < open || uni() < slip) { double top = -1e9; for (int x : ms) { make(x); double e = -quiet(-INF, INF, 1, 0) + uni() * (sp <= open ? 180 : 500); unmake(); if (e > top) top = e, m = x; } } // 여러 가지 판이 나오게 가끔 조금 나쁜 수를 둠
      make(m); st[sp].chk = checked(turn_);
    }
    for (size_t i = 0; i < rec.size(); i++) rec[i].res = res == 2 ? 0 : res == who[i] ? 1 : -1; fwrite(rec.data(), sizeof(Rec), rec.size(), f); fflush(f); total += rec.size(); wins += res == 0;
    if ((g + 1) % 50 == 0) printf("%d판 %ld국면 선수승 %.0f%% 노드/국면 %.0f\n", g + 1, total, 100.0 * wins / (g + 1), nodes / (double)total), fflush(stdout);
  }
}
