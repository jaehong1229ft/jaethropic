"""인터넷 없이 여는 보드게임. 이 컴퓨터 안에서만 도는 작은 웹 서버입니다. 파이썬에 딸려 오는 것만 씁니다(뉴럴엔진 계산에는 coremltools가 더 필요).

  python3 offline.py --open     서버를 띄우고(이미 떠 있으면 그대로 두고) 브라우저로 연다
  python3 offline.py            서버만 띄운다. 주소는 http://127.0.0.1:8717/
  python3 offline.py --page     이 버전의 화면 파일(offline.html)을 표준출력으로 내보낸다. build_mac.sh가 씁니다

하는 일
  1. 이 폴더의 화면 파일을 127.0.0.1(이 컴퓨터 자신)에만 내준다. 같은 와이파이의 다른 기기에서는 열리지 않는다
  2. 화면이 보낸 판을 ane.py의 신경망으로 계산해 돌려준다
  3. 화면이 30분 동안 조용하면(탭을 닫으면) 스스로 꺼진다
"""
import hashlib, http.client, http.server, json, os, re, subprocess, sys, threading, time

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get('CLAWD_PORT', 8717))  # 두던 판은 브라우저가 주소마다 따로 저장하므로, 번호를 바꾸면 새로 시작하게 됩니다
IDLE = 30 * 60
KINDS = {'html': 'text/html; charset=utf-8', 'js': 'text/javascript; charset=utf-8', 'css': 'text/css; charset=utf-8', 'json': 'application/json', 'jpg': 'image/jpeg'}
# 화면이 바깥 주소로는 아무것도 보내거나 받지 못하게 막는 규칙
POLICY = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:"


def page():
    """화면 파일. 웹 버전(index.html)에서 인터넷 글꼴을 빼고, 이 버전이라는 표시를 넣은 것입니다."""
    ready = os.path.join(HERE, 'offline.html')
    if os.path.exists(ready):
        return open(ready, 'rb').read()
    text = open(os.path.join(HERE, 'index.html'), encoding='utf-8').read()
    text = re.sub(r'<link [^>]*href="https://[^>]*>\n', '', text)
    text = re.sub(r'<meta name="claude:search"[^>]*>\n', '', text)
    text = re.sub(r'<(title|h1)>[^<]*</\1>', r'<\1>Clawd 보드게임</\1>', text)
    text = text.replace('<meta charset="utf-8">\n', '<meta charset="utf-8">\n<meta name="clawd-local" content="offline.py">\n', 1)
    return text.encode()


def version():
    """화면이나 프로그램이 바뀌었는지 알아보는 표시. 예전 서버가 떠 있으면 이것이 달라서 새로 띄웁니다."""
    h = hashlib.sha256()
    for name in sorted(os.listdir(HERE)):
        if re.fullmatch(r'[\w-]+\.(py|html|js|css|json|jpg)', name):
            h.update(name.encode() + open(os.path.join(HERE, name), 'rb').read())
    return h.hexdigest()[:12]


STATE = {'app': 'clawd-board', 'version': version(), 'step': '준비 중'}
LOCK, SEEN, ENGINE = threading.Lock(), [time.time()], []


def load():
    try:
        import ane
        ENGINE.append(ane.Engine(lambda text: STATE.update(step=text)))
        STATE.update(ENGINE[0].info)
    except Exception as e:
        STATE.update(fatal='coremltools가 없습니다.' if isinstance(e, ImportError) else '%s: %s' % (type(e).__name__, e))


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def reply(self, code, body=b'', kind='application/json'):
        self.send_response(code)
        for k, v in (('Content-Type', kind), ('Content-Length', str(len(body))), ('Cache-Control', 'no-store'), ('Content-Security-Policy', POLICY), ('X-Content-Type-Options', 'nosniff')):
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def mine(self):
        """이 화면이 보낸 것만 받습니다. 다른 웹사이트가 이 주소로 몰래 보내는 요청은 Host나 Origin이 달라서 걸러집니다."""
        homes = ['127.0.0.1:%d' % PORT, 'localhost:%d' % PORT]
        return self.headers.get('Host') in homes and self.headers.get('Origin') in [None] + ['http://' + h for h in homes]

    def do_GET(self):
        path = self.path.split('?')[0]
        if not self.mine():
            return self.reply(403)
        if path == '/status':
            SEEN[0] = time.time()
            return self.reply(200, json.dumps(STATE).encode())
        if path == '/':
            return self.reply(200, page(), KINDS['html'])
        m = re.fullmatch(r'/([\w-]+\.(js|css|json|jpg))', path)  # 이 폴더의 화면 파일만. 다른 폴더로는 갈 수 없음
        file = m and os.path.join(HERE, m[1])
        if not file or not os.path.isfile(file):
            return self.reply(404)
        self.reply(200, open(file, 'rb').read(), KINDS[m[2]])

    def do_POST(self):
        size = int(self.headers.get('Content-Length') or 0)
        if not self.mine() or size > 8e6:
            self.close_connection = True
            return self.reply(403)
        body = self.rfile.read(size)
        SEEN[0] = time.time()
        if self.path == '/quit':
            self.reply(200, b'{}')
            return threading.Timer(0.2, os._exit, [0]).start()
        if self.path != '/ane':
            return self.reply(404)
        if not ENGINE:
            return self.reply(200, json.dumps({'error': STATE.get('fatal', '아직 준비 중입니다.')}).encode())
        with LOCK:
            answer = ENGINE[0].answer(json.loads(body))
        self.reply(200, json.dumps(answer).encode())

    def log_message(self, *a):
        pass


def ask(method, path):
    """이미 떠 있는 서버에 묻습니다. 없으면 None, 다른 프로그램이 쓰는 번호면 {}"""
    try:
        c = http.client.HTTPConnection('127.0.0.1', PORT, timeout=3)
        c.request(method, path, body=b'' if method == 'POST' else None)
        return json.loads(c.getresponse().read())
    except (ConnectionError, TimeoutError):
        return None
    except (OSError, ValueError, http.client.HTTPException):
        return {}


def open_page():
    s = ask('GET', '/status')
    if s is not None and s.get('app') != STATE['app']:
        sys.exit('%d번 포트를 다른 프로그램이 쓰고 있습니다.' % PORT)
    if s and s['version'] != STATE['version']:
        ask('POST', '/quit')
        for _ in range(50):
            time.sleep(0.1)
            if ask('GET', '/status') is None:
                break
        s = None
    if not s:
        log = open(os.path.join(HERE, 'offline.log'), 'ab')
        subprocess.Popen([sys.executable, os.path.abspath(__file__)], stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
        for _ in range(100):
            time.sleep(0.1)
            s = ask('GET', '/status')
            if s:
                break
        else:
            sys.exit('서버가 뜨지 않았습니다. offline.log를 보세요.')
    subprocess.run(['open' if sys.platform == 'darwin' else 'xdg-open', 'http://127.0.0.1:%d/' % PORT], check=True)


def main():
    if '--page' in sys.argv:
        return sys.stdout.buffer.write(page())
    if '--open' in sys.argv:
        return open_page()
    server = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    server.daemon_threads = True
    threading.Thread(target=load, daemon=True).start()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    print('http://127.0.0.1:%d/' % PORT, flush=True)
    while time.time() - SEEN[0] < IDLE:
        time.sleep(5)
    os._exit(0)


if __name__ == '__main__':
    main()
