"""shogi_gen이 만든 교재로 쇼기 신경망을 학습해 ../shogi-net.json에 저장합니다. 구조와 학습법은 train.py(오셀로)와 같습니다.
   python3 shogi_train.py 학습시간(분) 교재1.bin 교재2.bin ...          필요한 것: torch, numpy

입력  43장 x 9 x 9 : 내 기물 14종 / 상대 기물 14종 / 내 손기물 7종 / 상대 손기물 7종(개수에 비례) / 전부 1
출력  policy 27 x 9 x 9 : 도착칸마다 (온 방향 10가지 x 승격 여부, 놓은 기물 7가지),   value 1개 : tanh(형세 점수 / 1200)
"""
import sys, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
from train import conv, save

C, BLOCKS = 64, 5
KIND = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15]            # 13(승격한 금)은 없음
CAP = np.array([18, 4, 4, 4, 4, 2, 2] * 2, np.float32)             # 손기물 개수를 0~1로
REC = np.dtype([('b', 'u1', 81), ('h', 'u1', 14), ('mv', '<i2'), ('sc', '<i2'), ('res', 'i1')])
FLIP = [2, 1, 0, 4, 3, 7, 6, 5, 9, 8]                              # 판을 좌우로 뒤집으면 방향도 뒤집힘
PLANE = np.array(FLIP + [10 + d for d in FLIP] + list(range(20, 27)))

class Net(nn.Module):
    def __init__(s):
        super().__init__()
        s.stem = conv(43, C, 3)
        s.body = nn.ModuleList([nn.ModuleList([conv(C, C, 3), conv(C, C, 3)]) for _ in range(BLOCKS)])
        s.pol = nn.Conv2d(C, 27, 1)
        s.v1, s.v2, s.v3 = nn.Conv2d(C, 8, 1), nn.Conv2d(8, 48, 9), nn.Conv2d(48, 1, 1)
    def forward(s, x):
        h = F.relu(s.stem(x))
        for a, b in s.body: h = F.relu(h + b(F.relu(a(h))))
        return s.pol(h).flatten(1), torch.tanh(s.v3(F.relu(s.v2(F.relu(s.v1(h))))).flatten())

LUT = np.zeros((32, 28), np.float32)
for i, k in enumerate(KIND): LUT[k, i] = 1; LUT[k + 16, 14 + i] = 1

def batch(r, mirror):
    n = len(r); b, mv = r['b'].reshape(n, 9, 9), r['mv'].astype(np.int64)
    if mirror: b = b[:, :, ::-1]; pl, t = mv // 81, mv % 81; mv = PLANE[pl] * 81 + t // 9 * 9 + 8 - t % 9
    x = np.ones((n, 43, 9, 9), np.float32); x[:, :28] = LUT[b].transpose(0, 3, 1, 2); x[:, 28:42] = (r['h'] / CAP)[:, :, None, None]
    v = 0.75 * np.tanh(r['sc'] / 1200) + 0.25 * r['res']           # 탐색이 본 형세에 실제 승패를 조금 섞음
    return torch.from_numpy(x).contiguous(memory_format=torch.channels_last), torch.from_numpy(mv), torch.from_numpy(v.astype(np.float32))

if __name__ == '__main__':
    torch.manual_seed(1); torch.set_num_threads(4)
    rec = np.concatenate([np.fromfile(p, REC, count=__import__('os').path.getsize(p) // REC.itemsize) for p in sys.argv[2:]]); test, rec = rec[:6000], rec[6000:]   # 시험 국면은 다른 판에서
    limit = float(sys.argv[1]) * 60; rng = np.random.default_rng(0); print(f'교재 {len(rec):,}국면', flush=True)
    net = Net().to(memory_format=torch.channels_last); BS = 512; opt = torch.optim.AdamW(net.parameters(), lr=3e-3, weight_decay=2e-4)
    def score():
        net.eval()
        with torch.no_grad(): x, y, v = batch(test, False); p, q = net(x)
        net.train(); return (p.argmax(1) == y).float().mean().item() * 100, (p.topk(5, 1).indices == y[:, None]).any(1).float().mean().item() * 100, F.mse_loss(q, v).item()
    def show(name): a, k, e = score(); print(f'{name}  {i*BS:>9,}국면  교재와 같은 수 {a:.1f}% (다섯 손가락 안 {k:.1f}%)  형세 오차 {e:.4f}', flush=True); save(net, '../shogi-net.json')
    t0 = time.time(); i = shown = 0
    while (t := (time.time() - t0) / limit) < 1:
        for g in opt.param_groups: g['lr'] = 3e-3 * min(1, (i + 1) / 200) * (0.5 + 0.5 * np.cos(np.pi * t)) + 1e-5
        x, y, v = batch(rec[rng.integers(0, len(rec), BS)], bool(rng.integers(2)))
        p, q = net(x); loss = F.cross_entropy(p, y) + 1.5 * F.mse_loss(q, v)
        opt.zero_grad(set_to_none=True); loss.backward(); nn.utils.clip_grad_norm_(net.parameters(), 2); opt.step(); i += 1
        if t * 12 >= shown: shown += 1; show(f'{t*100:3.0f}%')
    show('끝  ')
