"""맥의 뉴럴엔진(Apple Neural Engine)으로 보드게임 신경망을 돌리는 도우미.

맥 앱 버전의 화면이 이 파일을 실행합니다. 인터넷 없이 여는 버전에서는 offline.py가 이 파일을 불러 씁니다. 하는 일은 네 가지입니다.
  1. 놀이마다 하나씩 있는 가중치 파일(*net.json)을 읽어 Core ML 모델을 만든다 (처음 한 번, 이후에는 저장해 둔 것을 씀)
  2. 계산 장치를 CPU와 뉴럴엔진으로 제한해서 불러온다 (GPU는 쓰지 않음)
  3. 같은 판을 numpy로도 계산해 답이 같은지 확인한다
  4. 화면이 표준입력으로 보내는 판을 계산해 표준출력으로 돌려준다 (한 줄에 JSON 하나)

직접 실행해 볼 수도 있습니다:  python3 ane.py --check
"""
import base64, hashlib, json, os, platform, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
NETS = [('othello', 'net.json', '오셀로'), ('shogi', 'shogi-net.json', '쇼기'), ('yut', 'yut-net.json', '윷놀이'), ('trip', 'trip-net.json', '세계일주'), ('yacht', 'yacht-net.json', '요트다이스')]
BATCH = 32   # 한 번에 계산하는 판의 수(오셀로, 쇼기). 뉴럴엔진은 크기가 고정된 묶음에서 빠릅니다.
MANY = 512   # 윷놀이, 세계일주, 요트다이스는 신경망이 작아서 한 번에 512판씩
OUT = os.fdopen(os.dup(1), 'w', encoding='utf-8')
os.dup2(2, 1)  # coremltools가 화면에 찍는 글이 답과 섞이지 않게 표준출력을 갈라 둠


def say(**message):
    OUT.write(json.dumps(message) + '\n')  # 한글은 \uXXXX로 바뀌므로 글자가 중간에 잘려도 깨지지 않음
    OUT.flush()


def weights(path):
    import numpy as np
    spec = json.load(open(path, encoding='utf-8'))
    raw = np.frombuffer(base64.b64decode(spec['f16']), '<f2').astype('float32')
    layers, at = [], 0
    for i, o, k in spec['layers']:
        n = o * i * k * k
        layers.append((raw[at:at + n].reshape(o, i, k, k), raw[at + n:at + n + o]))
        at += n + o
    return layers, spec['blocks']


def network(x, layers, blocks, conv, relu, add, tanh):
    """신경망의 모양(두 놀이가 같고, 판의 크기와 장 수만 다름). 계산 함수(conv 등)를 바꿔 끼우면 Core ML 모델도, numpy 계산도 됩니다."""
    it = iter(layers)
    h = relu(conv(x, next(it), 'same'))
    for _ in range(blocks):
        a = relu(conv(h, next(it), 'same'))
        h = relu(add(h, conv(a, next(it), 'same')))   # 잔차 연결
    policy = conv(h, next(it), 'same')                # 칸마다 "좋은 수" 점수
    v = relu(conv(h, next(it), 'valid'))
    v = relu(conv(v, next(it), 'valid'))
    return policy, tanh(conv(v, next(it), 'valid'))   # 형세: -1(진다) ~ 1(이긴다)


def by_numpy(x, layers, blocks):
    import numpy as np

    def conv(x, wb, pad):
        w, b = wb
        k = w.shape[2]
        if pad == 'same' and k > 1:
            x = np.pad(x, ((0, 0), (0, 0), (k // 2, k // 2), (k // 2, k // 2)))
        win = np.lib.stride_tricks.sliding_window_view(x, (k, k), axis=(2, 3))
        return np.einsum('nchwij,ocij->nohw', win, w, optimize=True) + b[None, :, None, None]
    return network(x, layers, blocks, conv, lambda x: np.maximum(x, 0), lambda a, b: a + b, np.tanh)


def build(layers, blocks, path):
    n = layers[2 * blocks + 3][0].shape[2]            # 판 한 변의 칸 수: 형세를 내는 층이 판 전체를 덮음
    c = layers[0][0].shape[1]                         # 입력 장 수
    import coremltools as ct
    from coremltools.converters.mil import Builder as mb

    @mb.program(input_specs=[mb.TensorSpec(shape=(BATCH, c, n, n))], opset_version=ct.target.macOS13)
    def program(board):
        return network(board, layers, blocks,
                       conv=lambda x, wb, pad: mb.conv(x=x, weight=wb[0], bias=wb[1], pad_type=pad),
                       relu=lambda x: mb.relu(x=x), add=lambda a, b: mb.add(x=a, y=b), tanh=lambda x: mb.tanh(x=x))

    model = ct.convert(program, convert_to='mlprogram', minimum_deployment_target=ct.target.macOS13,
                       compute_precision=ct.precision.FLOAT16, skip_model_load=True)
    model.save(path)


def planes(boards):
    """화면이 보낸 글자를 신경망 입력으로. shogi.js와 net.js의 planes()와 같아야 합니다."""
    import numpy as np
    a = np.stack([np.frombuffer(b.encode(), 'uint8') for b in boards]).astype('int32')
    if a.shape[1] == 64:                              # 오셀로: 'X'(내 돌) 'O'(상대 돌) '.'(빈칸) 64글자
        x = np.zeros((BATCH, 3, 8, 8), 'float32')
        b = a.reshape(-1, 8, 8)
        x[:len(b), 0], x[:len(b), 1], x[:, 2] = b == ord('X'), b == ord('O'), 1
        return x
    x = np.zeros((BATCH, 43, 9, 9), 'float32')        # 쇼기: 81칸의 기물 번호 + 손기물 14가지의 개수 (모두 '0'을 더한 글자)
    a = a - ord('0')
    n, b = len(a), a[:, :81].reshape(-1, 9, 9)
    for i, k in enumerate([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15]):
        x[:n, i], x[:n, 14 + i] = b == k, b == k + 16
    x[:n, 28:42] = (a[:, 81:] / np.array([18, 4, 4, 4, 4, 2, 2] * 2, 'float32'))[:, :, None, None]
    x[:, 42] = 1
    return x


def samples(n):
    """검산에 쓸 무작위 판 32개."""
    import numpy as np
    rng = np.random.default_rng(0)
    if n == 8:
        return [''.join(rng.choice(list('XO.'), 64)) for _ in range(BATCH)]
    return [''.join(chr(48 + int(k)) for k in np.concatenate([rng.choice([0] * 40 + [k for k in range(32) if k % 16 not in (0, 13)], 81), rng.integers(0, 3, 14)])) for _ in range(BATCH)]


def placement(model, ct):
    """Core ML이 연산마다 어느 장치를 고르는지 셉니다. macOS 14.4부터 알려 주며, 그 전이면 None."""
    try:
        from coremltools.models.compute_plan import MLComputePlan
        plan = MLComputePlan.load_from_path(path=model.get_compiled_model_path(), compute_units=ct.ComputeUnit.CPU_AND_NE)
        ops, ne = 0, 0
        for op in plan.model_structure.program.functions['main'].block.operations:
            use = plan.get_compute_device_usage_for_mlprogram_operation(op)
            if use is not None:
                ops += 1
                ne += 'NeuralEngine' in type(use.preferred_compute_device).__name__
        return {'ops': ops, 'ne': ne} if ops else None
    except Exception as e:
        print('compute plan:', repr(e), file=sys.stderr)
        return None


def package(name):
    """가중치 파일이 같으면 만들어 둔 Core ML 모델을 다시 씁니다. 돌려주는 것: 모델을 둘 곳"""
    path = os.path.join(HERE, name)
    tag = hashlib.sha256(open(path, 'rb').read() + str(BATCH).encode()).hexdigest()[:12]
    return os.path.join(HERE, '%s-%s.mlpackage' % (name.split('.')[0], tag))


def measure(net, x, ct, gap, batch, limit, title):
    """검산 결과를 확인하고, 한 묶음을 계산하는 시간과 장치 배치를 잽니다. 뉴럴엔진은 16비트 소수라 numpy와 끝자리는 조금 다릅니다."""
    if not gap < limit:
        raise RuntimeError('%s 검산 실패: numpy 계산과 %.3f 차이' % (title, gap))
    t = time.perf_counter()
    for _ in range(20):
        net.predict(x)
    return {'ms': round((time.perf_counter() - t) / 20 * 1000, 2), 'plan': placement(net.model, ct), 'gap': round(gap, 4), 'batch': batch}


class Conv:
    """오셀로와 쇼기: 판을 그림처럼 보는 합성곱 신경망. 판마다 수의 점수들과 형세 하나를 냅니다."""
    def __init__(self, name, title, ct, tell):
        import numpy as np
        layers, blocks = weights(os.path.join(HERE, name))
        path = package(name)
        if not os.path.exists(path):
            tell('%s Core ML 모델 만드는 중' % title)
            build(layers, blocks, path)
        tell('%s 신경망을 뉴럴엔진에 올리는 중' % title)
        self.model = ct.models.MLModel(path, compute_units=ct.ComputeUnit.CPU_AND_NE)
        self.names = list(self.model.output_description)  # 출력 이름은 변환기가 정하므로 크기로 구분
        x = planes(samples(layers[2 * blocks + 3][0].shape[2]))
        p, v = self.predict(x)
        p0, v0 = by_numpy(x, layers, blocks)
        gap = max(float(np.abs(p - p0.reshape(BATCH, -1)).max()), float(np.abs(v - v0.reshape(BATCH)).max()))
        self.info = measure(self, x, ct, gap, BATCH, 0.5, title)

    def predict(self, x):
        import numpy as np
        out = self.model.predict({'board': x})
        p, v = sorted((np.asarray(out[n]) for n in self.names), key=lambda a: -a.size)
        return p.reshape(BATCH, -1), v.reshape(BATCH)

    def answer(self, q):
        import numpy as np
        p, v = self.predict(planes(q['boards'][:BATCH]))
        # 판마다: 화면이 물은 수(at)의 점수들 + 형세 1개. 쇼기는 수 번호가 2187가지라 필요한 것만 보냅니다.
        return np.concatenate([np.append(p[i][np.array(at, dtype='int64')], v[i]) for i, at in enumerate(q['at'][:BATCH])])


class Dense:
    """윷놀이, 세계일주, 요트다이스: 판을 숫자 몇백 개로 적어 넣으면 편마다 이길 점수 네 개를 내는 완전연결 신경망(party-net.js와 같은 것)."""
    def __init__(self, name, title, ct, tell):
        import numpy as np
        spec = json.load(open(os.path.join(HERE, name), encoding='utf-8'))
        raw, size, at, self.layers = np.frombuffer(base64.b64decode(spec['f16']), '<f2').astype('float32'), spec['size'], 0, []
        for i, o in zip(size, size[1:]):
            self.layers.append((raw[at:at + i * o].reshape(i, o), raw[at + i * o:at + i * o + o]))
            at += i * o + o
        path = package(name)
        if not os.path.exists(path):
            tell('%s Core ML 모델 만드는 중' % title)
            self.build(path)
        tell('%s 신경망을 뉴럴엔진에 올리는 중' % title)
        self.model = ct.models.MLModel(path, compute_units=ct.ComputeUnit.CPU_AND_NE)
        self.name = list(self.model.output_description)[0]
        rng = np.random.default_rng(0)                    # 검산: 실제 판처럼 대부분 0인 무작위 입력
        x = ((rng.random((size[0], MANY)) < 0.12) * rng.integers(0, 256, (size[0], MANY)) / 255).astype('float32')
        y = x.T
        for k, (w, b) in enumerate(self.layers):
            y = (np.maximum(y, 0) if k else y) @ w + b
        self.info = measure(self, x, ct, float(np.abs(self.predict(x) - y).max()), MANY, 0.25, title)

    def build(self, path):
        import coremltools as ct
        from coremltools.converters.mil import Builder as mb

        # 뉴럴엔진은 합성곱에 맞춰 만든 장치라, 완전연결층을 1×1 합성곱으로 적습니다. 판 512개를 가로로 늘어놓으면 판마다 같은 계산을 합니다.
        @mb.program(input_specs=[mb.TensorSpec(shape=(1, len(self.layers[0][0]), 1, MANY))], opset_version=ct.target.macOS13)
        def program(boards):
            h = boards
            for k, (w, b) in enumerate(self.layers):
                h = mb.conv(x=mb.relu(x=h) if k else h, weight=w.T[:, :, None, None].copy(), bias=b.copy(), pad_type='valid')
            return h

        ct.convert(program, convert_to='mlprogram', minimum_deployment_target=ct.target.macOS13,
                   compute_precision=ct.precision.FLOAT16, skip_model_load=True).save(path)

    def predict(self, x):
        import numpy as np
        return np.asarray(self.model.predict({'boards': x[None, :, None]})[self.name]).reshape(4, MANY).T

    def answer(self, q):
        """입력은 0이 아닌 칸만 옵니다: r번째 판은 idx와 val의 off[r]부터 off[r+1] 앞까지. party-net.js의 pack()을 보세요."""
        import numpy as np
        off, idx, val = (np.frombuffer(base64.b64decode(q[k]), t) for k, t in (('off', '<i4'), ('idx', '<u2'), ('val', 'u1')))
        out = []
        for a in range(0, len(off) - 1, MANY):
            o = off[a:a + MANY + 1]
            x = np.zeros((len(self.layers[0][0]), MANY), 'float32')
            x[idx[o[0]:o[-1]], np.repeat(np.arange(len(o) - 1), np.diff(o))] = val[o[0]:o[-1]] / np.float32(255)
            out.append(self.predict(x)[:len(o) - 1])
        return np.concatenate(out).ravel()


class Engine:
    """놀이마다 신경망 하나씩. 하나가 안 되더라도 나머지는 쓸 수 있게 따로 올립니다."""
    def __init__(self, tell):
        import coremltools as ct
        self.nets, self.info = {}, {}
        for key, name, title in NETS:
            tell('%s 신경망 읽는 중' % title)
            try:
                self.nets[key] = (Dense if key in ('yut', 'trip', 'yacht') else Conv)(name, title, ct, tell)
                self.info[key] = self.nets[key].info
            except Exception as e:
                import traceback
                traceback.print_exc()
                self.info[key] = {'error': ('%s: %s' % (type(e).__name__, e))[:300]}
        if not self.nets:
            raise RuntimeError(self.info['othello']['error'])
        self.info.update(ready=True, batch=BATCH, chip=platform.processor() or platform.machine(), macos=platform.mac_ver()[0])

    def answer(self, q):
        """화면이 보낸 질문 하나의 답. boards가 있으면 오셀로나 쇼기(글자 수로 구분), 없으면 game에 놀이 이름이 있습니다."""
        try:
            key = q.get('game') or {64: 'othello', 95: 'shogi'}[len(q['boards'][0])]
            if key not in self.nets:
                raise RuntimeError(self.info.get(key, {}).get('error', '모르는 놀이'))
            return {'id': q.get('id'), 'f32': base64.b64encode(self.nets[key].answer(q).astype('<f4').tobytes()).decode()}
        except Exception as e:
            return {'id': q.get('id'), 'error': str(e) or repr(e)}


def main():
    engine = Engine(lambda text: say(step=text))
    say(**engine.info)
    if '--check' in sys.argv:
        return
    for line in sys.stdin:
        try:
            q = json.loads(line)
        except ValueError:
            continue
        say(**engine.answer(q))


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        import traceback
        traceback.print_exc()
        say(fatal='%s: %s' % (type(e).__name__, e))
        sys.exit(1)
