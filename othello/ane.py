"""맥의 뉴럴엔진(Apple Neural Engine)으로 오셀로 신경망을 돌리는 도우미.

맥 앱 버전의 화면이 이 파일을 실행합니다. 하는 일은 네 가지입니다.
  1. net.json의 가중치를 읽어 Core ML 모델을 만든다 (처음 한 번, 이후에는 저장해 둔 것을 씀)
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
    """신경망의 모양. 계산 함수(conv 등)를 바꿔 끼우면 Core ML 모델도, numpy 계산도 됩니다."""
    it = iter(layers)
    h = relu(conv(x, next(it), 'same'))
    for _ in range(blocks):
        a = relu(conv(h, next(it), 'same'))
        h = relu(add(h, conv(a, next(it), 'same')))   # 잔차 연결
    policy = conv(h, next(it), 'same')                # 칸마다 "좋은 수" 점수
    v = relu(conv(h, next(it), 'valid'))
    v = relu(conv(v, next(it), 'valid'))
    return policy, tanh(conv(v, next(it), 'valid'))   # 형세: tanh(예상 돌 차이 / 10)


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
    import coremltools as ct
    from coremltools.converters.mil import Builder as mb

    @mb.program(input_specs=[mb.TensorSpec(shape=(BATCH, 3, 8, 8))], opset_version=ct.target.macOS13)
    def program(board):
        return network(board, layers, blocks,
                       conv=lambda x, wb, pad: mb.conv(x=x, weight=wb[0], bias=wb[1], pad_type=pad),
                       relu=lambda x: mb.relu(x=x), add=lambda a, b: mb.add(x=a, y=b), tanh=lambda x: mb.tanh(x=x))

    model = ct.convert(program, convert_to='mlprogram', minimum_deployment_target=ct.target.macOS13,
                       compute_precision=ct.precision.FLOAT16, skip_model_load=True)
    model.save(path)


def planes(boards):
    """'X'(내 돌) 'O'(상대 돌) '.'(빈칸) 64글자를 3장짜리 입력으로."""
    import numpy as np
    x = np.zeros((BATCH, 3, 8, 8), 'float32')
    x[:, 2] = 1
    for n, b in enumerate(boards):
        a = np.frombuffer(b.encode(), 'uint8').reshape(8, 8)
        x[n, 0], x[n, 1] = a == ord('X'), a == ord('O')
    return x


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


def main():
    import numpy as np
    say(step='신경망 읽는 중')
    path = os.path.join(HERE, 'net.json')
    layers, blocks = weights(path)
    tag = hashlib.sha256(open(path, 'rb').read() + str(BATCH).encode()).hexdigest()[:12]
    package = os.path.join(HERE, 'othello-%s.mlpackage' % tag)

    import coremltools as ct
    if not os.path.exists(package):
        say(step='Core ML 모델 만드는 중')
        build(layers, blocks, package)
    say(step='뉴럴엔진에 올리는 중')
    model = ct.models.MLModel(package, compute_units=ct.ComputeUnit.CPU_AND_NE)
    names = list(model.output_description)  # 출력 이름은 변환기가 정하므로 크기로 구분

    def predict(x):
        out = model.predict({'board': x})
        p, v = sorted((np.asarray(out[n]) for n in names), key=lambda a: -a.size)
        return p.reshape(BATCH, 64), v.reshape(BATCH)

    # 검산: 무작위 판 32개를 numpy와 비교. 뉴럴엔진은 16비트 소수라 끝자리는 조금 다릅니다.
    rng = np.random.default_rng(0)
    test = planes([''.join(rng.choice(list('XO.'), 64)) for _ in range(BATCH)])
    p, v = predict(test)
    p0, v0 = by_numpy(test, layers, blocks)
    gap = max(float(np.abs(p - p0.reshape(BATCH, 64)).max()), float(np.abs(v - v0.reshape(BATCH)).max()))
    if not gap < 0.5:
        raise RuntimeError('검산 실패: numpy 계산과 %.3f 차이' % gap)
    t = time.perf_counter()
    for _ in range(20):
        predict(test)
    ms = (time.perf_counter() - t) / 20 * 1000
    say(ready=True, plan=placement(model, ct), ms=round(ms, 2), batch=BATCH, gap=round(gap, 4), chip=platform.processor() or platform.machine(), macos=platform.mac_ver()[0])
    if '--check' in sys.argv:
        return

    for line in sys.stdin:
        try:
            q = json.loads(line)
        except ValueError:
            continue
        try:
            boards = q['boards'][:BATCH]
            p, v = predict(planes(boards))
            n = len(boards)
            raw = np.concatenate([p[:n], v[:n, None]], 1).astype('<f4').tobytes()  # 판마다 policy 64개 + value 1개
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
