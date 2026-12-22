"""맥의 뉴럴엔진(Apple Neural Engine)으로 오셀로와 쇼기 신경망을 돌리는 도우미.

맥 앱 버전의 화면이 이 파일을 실행합니다. 하는 일은 네 가지입니다.
  1. net.json(오셀로)과 shogi-net.json(쇼기)의 가중치를 읽어 Core ML 모델을 만든다 (처음 한 번, 이후에는 저장해 둔 것을 씀)
  2. 계산 장치를 CPU와 뉴럴엔진으로 제한해서 불러온다 (GPU는 쓰지 않음)
  3. 같은 판을 numpy로도 계산해 답이 같은지 확인한다
  4. 화면이 표준입력으로 보내는 판을 계산해 표준출력으로 돌려준다 (한 줄에 JSON 하나)

직접 실행해 볼 수도 있습니다:  python3 ane.py --check
"""
import base64, hashlib, json, os, platform, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
BATCH = 32  # 한 번에 계산하는 판의 수. 뉴럴엔진은 크기가 고정된 묶음에서 빠릅니다.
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


class Net:
    def __init__(self, name, title, ct):
        import numpy as np
        say(step='%s 신경망 읽는 중' % title)
        path = os.path.join(HERE, name)
        layers, blocks = weights(path)
        tag = hashlib.sha256(open(path, 'rb').read() + str(BATCH).encode()).hexdigest()[:12]
        package = os.path.join(HERE, '%s-%s.mlpackage' % (name.split('.')[0], tag))
        if not os.path.exists(package):
            say(step='%s Core ML 모델 만드는 중' % title)
            build(layers, blocks, package)
        say(step='%s 신경망을 뉴럴엔진에 올리는 중' % title)
        self.model = ct.models.MLModel(package, compute_units=ct.ComputeUnit.CPU_AND_NE)
        self.names = list(self.model.output_description)  # 출력 이름은 변환기가 정하므로 크기로 구분

        # 검산: 무작위 판 32개를 numpy와 비교. 뉴럴엔진은 16비트 소수라 끝자리는 조금 다릅니다.
        x = planes(samples(layers[2 * blocks + 3][0].shape[2]))
        p, v = self.predict(x)
        p0, v0 = by_numpy(x, layers, blocks)
        gap = max(float(np.abs(p - p0.reshape(BATCH, -1)).max()), float(np.abs(v - v0.reshape(BATCH)).max()))
        if not gap < 0.5:
            raise RuntimeError('%s 검산 실패: numpy 계산과 %.3f 차이' % (title, gap))
        t = time.perf_counter()
        for _ in range(20):
            self.predict(x)
        self.info = {'plan': placement(self.model, ct), 'ms': round((time.perf_counter() - t) / 20 * 1000, 2), 'gap': round(gap, 4)}

    def predict(self, x):
        import numpy as np
        out = self.model.predict({'board': x})
        p, v = sorted((np.asarray(out[n]) for n in self.names), key=lambda a: -a.size)
        return p.reshape(BATCH, -1), v.reshape(BATCH)


def main():
    import coremltools as ct
    import numpy as np
    nets = {64: Net('net.json', '오셀로', ct), 95: Net('shogi-net.json', '쇼기', ct)}  # 화면이 보낸 글자 수로 놀이를 구분
    say(ready=True, othello=nets[64].info, shogi=nets[95].info, batch=BATCH, chip=platform.processor() or platform.machine(), macos=platform.mac_ver()[0])
    if '--check' in sys.argv:
        return

    for line in sys.stdin:
        try:
            q = json.loads(line)
        except ValueError:
            continue
        try:
            boards = q['boards'][:BATCH]
            p, v = nets[len(boards[0])].predict(planes(boards))
            # 판마다: 화면이 물은 수(at)의 점수들 + 형세 1개. 쇼기는 수 번호가 2187가지라 필요한 것만 보냅니다.
            raw = np.concatenate([np.append(p[i][np.array(at, dtype='int64')], v[i]) for i, at in enumerate(q['at'][:BATCH])]).astype('<f4').tobytes()
            say(id=q['id'], f32=base64.b64encode(raw).decode())
        except Exception as e:
            say(id=q.get('id'), error=repr(e))


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        import traceback
        traceback.print_exc()
        say(fatal='%s: %s' % (type(e).__name__, e))
        sys.exit(1)
