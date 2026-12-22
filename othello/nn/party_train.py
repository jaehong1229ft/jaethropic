"""윷놀이·세계일주·요트다이스 신경망 학습: 자가 대국(party_gen.js)과 학습을 번갈아 되풀이합니다.

  python party_train.py yut  작업폴더 세대수      → 작업폴더/yut-net.json
  python party_train.py trip 작업폴더 세대수
  python party_train.py yacht 작업폴더 세대수     (작업폴더에 yacht_solo.c가 만든 solo.bin이 있어야 합니다. 첫 세대는 그 전략끼리 둔 판으로 배웁니다)

신경망은 판 하나를 보고 숫자 네 개를 냅니다. 소프트맥스(softmax)를 거치면 "던질 차례인 사람부터 차례로, 이길 확률"이 됩니다.
"""
import base64, json, os, subprocess, sys, time
import numpy as np
import torch
from torch import nn

HERE = os.path.dirname(os.path.abspath(__file__))
name, work, gens = sys.argv[1], sys.argv[2], int(sys.argv[3])
SIZE = {'yut': [306, 256, 128, 4], 'trip': [525, 384, 192, 4], 'yacht': [326, 256, 128, 4]}[name]
W, GAMES = int(os.environ.get('W', 4)), int(os.environ.get('GAMES', 16000))
os.makedirs(work, exist_ok=True)
torch.manual_seed(1)


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        i, a, b, c = SIZE
        self.w1 = nn.EmbeddingBag(i, a, mode='sum', include_last_offset=True)  # 0이 아닌 입력만 골라 더하는 완전연결층
        self.b1 = nn.Parameter(torch.zeros(a))
        self.l2, self.l3 = nn.Linear(a, b), nn.Linear(b, c)
        nn.init.normal_(self.w1.weight, 0, 0.06)
        nn.init.zeros_(self.l3.weight)

    def forward(self, idx, off, val):
        h = torch.relu(self.w1(idx, off, per_sample_weights=val) + self.b1)
        return self.l3(torch.relu(self.l2(h)))

    def save(self, path):
        with torch.no_grad():
            parts = [self.w1.weight, self.b1, self.l2.weight.T, self.l2.bias, self.l3.weight.T, self.l3.bias]
            raw = np.concatenate([p.detach().numpy().ravel() for p in parts]).astype('<f2').tobytes()
        json.dump({'size': SIZE, 'f16': base64.b64encode(raw).decode()}, open(path, 'w'))


def read(path):
    raw = open(path, 'rb').read()
    n, k = np.frombuffer(raw, '<i4', 2)
    at, out = 8, []
    for t, m in (('<i4', n + 1), ('<f4', n * 4), ('<u2', k), ('u1', k), ('u1', n)):
        out.append(np.frombuffer(raw, t, m, at)); at += out[-1].nbytes
    os.remove(path)
    return out


def generate(g, net, lam, noise):
    jobs = [subprocess.Popen(['node', f'{HERE}/party_gen.js', name, net, f'{work}/g{w}.bin', str(GAMES // W), str(g * 100 + w + 1), str(lam), str(noise)], stdout=subprocess.DEVNULL) for w in range(W)]
    if any(j.wait() for j in jobs):
        raise SystemExit('자가 대국 실패')
    return [read(f'{work}/g{w}.bin') for w in range(W)]


def batches(data, size):
    order = np.concatenate([np.stack([np.full(len(d[4]), i, 'int32'), np.arange(len(d[4]), dtype='int32')], 1) for i, d in enumerate(data)])
    np.random.shuffle(order)
    for s in range(0, len(order) - size + 1, size):
        part = order[s:s + size]
        part = part[np.argsort(part[:, 0], kind='stable')]
        I, V, L, Y, X = [], [], [], [], []
        for i in np.unique(part[:, 0]):
            off, y, idx, val, sides = data[i]
            r = part[part[:, 0] == i, 1]
            a, n = off[r], off[r + 1] - off[r]
            pos = np.repeat(a - np.concatenate([[0], np.cumsum(n)[:-1]]), n) + np.arange(n.sum())
            I.append(idx[pos]); V.append(val[pos]); L.append(n); Y.append(y.reshape(-1, 4)[r]); X.append(sides[r])
        L = np.concatenate(L)
        yield (torch.from_numpy(np.concatenate(I).astype('int64')), torch.from_numpy(np.concatenate([[0], np.cumsum(L)]).astype('int64')),
               torch.from_numpy(np.concatenate(V).astype('float32') / 255), torch.from_numpy(np.concatenate(Y).copy()), torch.from_numpy(np.concatenate(X).astype('int64')))


def match(a, b, n, seed=5):
    return json.loads(subprocess.run(['node', f'{HERE}/party_gen.js', name, a, b, 'match', str(n), str(seed)], capture_output=True, text=True, check=True).stdout)


FIRST = f'{work}/solo.bin' if name == 'yacht' else '-'
net, pool, t0 = Net(), [], time.time()
opt = torch.optim.Adam(net.parameters(), lr=1e-3)
seats = torch.arange(4)[None]
for g in range(gens):
    k = g / max(1, gens - 1)
    lam, noise = (0.9 if g < 3 else 0.7), 0.08 * (1 - k) + 0.02
    pool.append([x for x in generate(g, f'{work}/net.json' if g else FIRST, lam, noise)])
    pool = pool[-4:] if g > 3 else pool[-2:]                    # 오래된 판(약할 때 둔 것)은 버림
    for q in opt.param_groups:
        q['lr'] = 1e-3 * (1 - k) ** 1.5 + 3e-5
    loss_sum, base, steps = 0., 0., 0
    for idx, off, val, y, sides in batches([d for p in pool for d in p], 2048):
        z = net(idx, off, val).masked_fill(seats >= sides[:, None], -30)
        loss = -(y * torch.log_softmax(z, 1)).sum(1).mean()
        opt.zero_grad(set_to_none=True); loss.backward()
        nn.utils.clip_grad_norm_(net.parameters(), 1.0)
        opt.step()
        loss_sum += loss.item(); steps += 1
    net.save(f'{work}/net.json')
    if g % 4 == 3 or g == gens - 1:
        net.save(f'{work}/net{g}.json')
    line = {'gen': g, 'loss': round(loss_sum / steps, 4), 'steps': steps, 'sec': round(time.time() - t0)}
    if g % 2 == 1 or g == gens - 1:
        line['vs_easy'] = match(f'{work}/net.json', 'easy', 400)
        if name == 'yacht':
            line['vs_solo'] = match(f'{work}/net.json', FIRST, 600)
        if os.path.exists(f'{work}/net{g - 4}.json'):
            line['vs_4_ago'] = match(f'{work}/net.json', f'{work}/net{g - 4}.json', 400)
    print(json.dumps(line, ensure_ascii=False), flush=True)
os.replace(f'{work}/net.json', f'{work}/{name}-net.json')
