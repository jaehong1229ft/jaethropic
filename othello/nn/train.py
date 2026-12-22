"""gen.cpp가 만든 교재(data.bin)로 합성곱 신경망을 학습해 ../net.json에 저장합니다.
   python3 train.py data.bin 학습시간(분)          필요한 것: torch, numpy

입력  3장 x 8 x 8 : 내 돌 / 상대 돌 / 전부 1(판의 가장자리를 알려 줌)
출력  policy 64개 : 각 칸이 좋은 수일 점수,   value 1개 : tanh(예상 최종 돌 차이 / 10)
"""
import base64, json, sys, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F

C, BLOCKS = 48, 5
def conv(i, o, k): return nn.Sequential(nn.Conv2d(i, o, k, padding=k // 2, bias=False), nn.BatchNorm2d(o))

class Net(nn.Module):
    def __init__(s):
        super().__init__()
        s.stem = conv(3, C, 3)
        s.body = nn.ModuleList([nn.ModuleList([conv(C, C, 3), conv(C, C, 3)]) for _ in range(BLOCKS)])
        s.pol = nn.Conv2d(C, 1, 3, padding=1)
        s.v1, s.v2, s.v3 = nn.Conv2d(C, 8, 1), nn.Conv2d(8, 32, 8), nn.Conv2d(32, 1, 1)
    def forward(s, x):
        h = F.relu(s.stem(x))
        for a, b in s.body: h = F.relu(h + b(F.relu(a(h))))          # 잔차 연결: 입력을 더해 깊어도 학습이 됨
        v = s.v3(F.relu(s.v2(F.relu(s.v1(h)))))
        return s.pol(h).flatten(1), torch.tanh(v.flatten())

def planes(me, op):
    f = lambda x: np.unpackbits(x.astype('<u8').view(np.uint8).reshape(-1, 8), axis=1, bitorder='little').reshape(-1, 8, 8)
    a, b = f(me), f(op)
    return torch.from_numpy(np.stack([a, b, np.ones_like(a)], 1)).float()

def fused(net):
    """배치 정규화를 합성곱에 합쳐, 실행할 때는 합성곱과 덧셈만 남깁니다."""
    out = []
    def seq(m):
        c, b = m; k = (b.weight / torch.sqrt(b.running_var + b.eps)); out.append((c.weight * k.view(-1, 1, 1, 1), b.bias - b.running_mean * k))
    seq(net.stem)
    for a, b in net.body: seq(a); seq(b)
    out += [(m.weight, m.bias) for m in (net.pol, net.v1, net.v2, net.v3)]
    return [(w.detach().cpu().numpy(), b.detach().cpu().numpy()) for w, b in out]

def save(net, path):
    L = fused(net)
    raw = b''.join(w.astype('<f2').tobytes() + b.astype('<f2').tobytes() for w, b in L)
    json.dump({'layers': [[w.shape[1], w.shape[0], w.shape[2]] for w, _ in L], 'blocks': len(net.body), 'f16': base64.b64encode(raw).decode()}, open(path, 'w'))

if __name__ == '__main__':
    torch.manual_seed(1); torch.set_num_threads(4)
    rec = np.fromfile(sys.argv[1], dtype=[('me', '<u8'), ('op', '<u8'), ('s', '<f4'), ('m', '<i4')])
    limit = float(sys.argv[2]) * 60
    rng = np.random.default_rng(0); rng.shuffle(rec); test, rec = rec[:8000], rec[8000:]
    net = Net().to(memory_format=torch.channels_last); BS = 512
    opt = torch.optim.AdamW(net.parameters(), lr=3e-3, weight_decay=1e-4)
    grid = torch.arange(64).view(8, 8)
    def batch(r, sym):
        x, y = planes(r['me'], r['op']), torch.from_numpy(r['m'].astype(np.int64)); g = grid
        if sym & 1: x, g = x.flip(3), g.flip(1)
        if sym & 2: x, g = x.flip(2), g.flip(0)
        if sym & 4: x, g = x.transpose(2, 3), g.t()
        return x.contiguous(memory_format=torch.channels_last), torch.argsort(g.flatten())[y], torch.tanh(torch.from_numpy(r['s'] / 10))
    def score():
        net.eval()
        with torch.no_grad(): x, y, v = batch(test, 0); p, q = net(x)
        legal = p.argmax(1); net.train(); return (legal == y).float().mean().item(), F.mse_loss(q, v).item()
    t0 = time.time(); i = 0; shown = 0
    while (t := (time.time() - t0) / limit) < 1:
        for g in opt.param_groups: g['lr'] = 3e-3 * min(1, (i + 1) / 200) * (0.5 + 0.5 * np.cos(np.pi * t)) + 1e-5
        x, y, v = batch(rec[rng.integers(0, len(rec), BS)], int(rng.integers(8)))
        p, q = net(x); loss = F.cross_entropy(p, y) + 1.5 * F.mse_loss(q, v)
        opt.zero_grad(set_to_none=True); loss.backward(); nn.utils.clip_grad_norm_(net.parameters(), 2); opt.step(); i += 1
        if t * 12 >= shown: shown += 1; a, e = score(); print(f'{t*100:3.0f}%  {i*BS:>9,}국면  교재와 같은 수 {a*100:.1f}%  형세 오차 {e:.4f}', flush=True); save(net, '../net.json')
    a, e = score(); print(f'끝    {i*BS:>9,}국면  교재와 같은 수 {a*100:.1f}%  형세 오차 {e:.4f}'); save(net, '../net.json')
