# 받은 글에서 가르칠 글(train.txt)과 시험할 글(test.txt)을 고른다. pick.py <일할 폴더> <가르칠 때 뺄 문장>
# 한 줄에 한 토막이다. 문장부호에서 끊고, 숫자는 0으로, 로마자는 a로 바꾸고, 한글이 적은 토막은 버린다.
import csv, io, os, random, re, sys, zipfile
DIR, HOLD = sys.argv[1], {l.strip() for l in open(sys.argv[2], encoding='utf8')}
at = lambda f: os.path.join(DIR, f); read = lambda f: open(at(f), encoding='utf8'); hangul = lambda s: len(re.findall('[가-힣]', s))

def pieces(s, least):
    s = re.sub(r'\([^)]*\)', ' ', s); s = re.sub(r'[A-Za-z]', 'a', re.sub(r'[0-9]', '0', s))
    for t in re.split(r'[^0a가-힣 ]+', s):
        t = re.sub(r' +', ' ', t).strip()
        if hangul(t) >= least: yield t

def columns(f, cols):
    for l in read(f):
        c = l.rstrip('\n').split('\t')
        for i in cols:
            if i < len(c): yield c[i]

def corpora():  # 말뭉치마다 글을 차례로. 시험 글(nli-dev, nli-test)과 겹치는 것은 아래에서 뺀다
    yield from columns('snli.tsv', [0, 1]); yield from columns('mnli.tsv', [0, 1]); yield from columns('sts.tsv', [5, 6])
    for f in ['kaist.conllu', 'gsd.conllu']: yield from (l[9:] for l in read(f) if l.startswith('# text = '))
    for r in csv.reader(read('chat.csv')): yield r[0]; yield r[1]

def wiki(most):  # 위키백과에서는 본문 문장만 고른다. 제목, 표, 목록과 외국 글자가 많은 줄은 버린다
    z = zipfile.ZipFile(at('wiki.zip')); name = max(z.namelist(), key=lambda x: z.getinfo(x).file_size); n = 0; random.seed(2)
    for l in io.TextIOWrapper(z.open(name), encoding='utf8', errors='ignore'):
        if random.random() > .12: continue
        l = l.strip(); h = hangul(l)
        if not re.search(r'[다요]\.$', l) or l[0] in '=*#|{<' or h < 12 or h < .7 * len(l.replace(' ', '')): continue
        for t in pieces(l, 6):
            if hangul(t) / len(t) > .7: n += hangul(t); yield t
        if n > most: return

test = {t for f in ['nli-dev.tsv', 'nli-test.tsv'] for s in columns(f, [0, 1]) for t in pieces(s, 4)}
plain = {t for s in corpora() for t in pieces(s, 4)} - test - HOLD
page = set(wiki(24_000_000)) - test - HOLD
film = {t for s in read('nsmc-spaced.txt') for t in pieces(re.sub('[ㄱ-ㅎㅏ-ㅣ]+', '.', s), 5) if max(map(len, t.split())) <= 12} - test - HOLD
train = sorted(plain) + sorted(page) + sorted(film) * 2  # 감상평은 입말에 가까워서 두 번 넣는다
random.seed(1); random.shuffle(train)
for f, L in [('train.txt', train), ('test.txt', sorted(test))]: open(at(f), 'w', encoding='utf8').write('\n'.join(L) + '\n'); print(f, len(L), '토막', sum(len(t.replace(' ', '')) for t in L), '글자')
