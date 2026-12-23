# 세계일주의 그림(trip-*.jpg)을 만듭니다. 실행: cd othello && python3 make_trip.py 원본폴더 (numpy, scipy, Pillow, rasterio, pyshp 필요)
#   사진: 원본폴더/이름.jpg를 잘라 해 질 녘 색에 맞추고, 가운데에 깔 큰 그림 25장과 칸에 넣을 작은 그림 한 장(trip-cells.jpg)을 만든다.
#         없는 사진은 Open Images에서 받는다. 위키미디어는 프로그램이 받아 가는 것을 막으므로, 그 7장은 trip-photo.js의 주소에서 직접 받아 넣는다.
#   지구: 위성이 본 밤 불빛(Light Every Night, 일곱 달의 가운데 값)을 Natural Earth의 해안선과 산 그림자 위에 얹는다(trip-earth.jpg).
# 불빛 자료는 ODbL 1.0, Natural Earth는 퍼블릭 도메인, 사진은 CC BY(찍은 사람은 trip-photo.js)
import concurrent.futures, os, re, sys, urllib.request, zipfile
import numpy as np
from PIL import Image, ImageFilter
SRC = sys.argv[1]; os.makedirs(SRC, exist_ok=True); D = dict

# ---- 사진 ----
# id: Open Images의 번호(없으면 위키미디어), big: 큰 그림에서 남길 가운데 x, y와 폭(원본에 대한 비), cell: 칸 그림에서 남길 자리, grade: 색 손질
PIC = {
    'ulaanbaatar': D(big=(.49, .5, 1), cell=(.55, .5, .8), grade=D(dark=1.35, sat=.9, tint=((38, 44, 110), (240, 140, 84), .42))),
    'tashkent': D(id='999f3c43b24249ec', big=(.5, .3, 1), cell=(.6, .215, .72), grade=D(dark=1.1, con=1.08)),
    'hanoi': D(big=(.41, .5, 1), cell=(.41, .62, .42), grade=D(con=1.1, sat=1.1)),
    'bangkok': D(id='6fd542f85c3a64ea', big=(.6, .55, .8), cell=(.61, .52, .6), grade=D(dark=1.1, sat=1.05)),
    'jakarta': D(id='6f5de6c5e96322fa', big=(.55, .5, 1), cell=(.53, .5, .62)),
    'newdelhi': D(id='334f941ad201a761', big=(.45, .5, 1), cell=(.44, .54, .74)),
    'tehran': D(big=(.56, .5, 1), cell=(.68, .44, .6), grade=D(warm=.4)),
    'cairo': D(big=(.36, .5, 1), cell=(.32, .47, .62), grade=D(dark=1.3, sat=.95, tint=((60, 48, 116), (250, 150, 80), .4))),
    'warsaw': D(big=(.34, .46, .66), cell=(.28, .43, .5), grade=D(dark=1.1, sat=.92)),
    'prague': D(id='19c962101463cf13', big=(.4, .5, .72), cell=(.33, .5, .6), grade=D(dark=1.1)),
    'budapest': D(id='fd476e5a46beeecb', big=(.48, .58, .72), cell=(.46, .5, .62)),
    'lisbon': D(id='5b9c44595e2b96fd', big=(.35, .5, 1), cell=(.35, .5, .5), grade=D(con=1.08)),
    'rome': D(id='cc784797255b2cc7', big=(.47, .5, 1), cell=(.44, .46, .82)),
    'madrid': D(id='d20b6ddbe79f00a9', big=(.52, .5, 1), cell=(.52, .4, .66), grade=D(dark=.86)),
    'berlin': D(id='6eddaf3f512da789', big=(.44, .5, 1), cell=(.44, .5, .8)),
    'london': D(id='14486f17846dc824', big=(.56, .48, .8), cell=(.6, .44, .56), grade=D(sat=1.05)),
    'paris': D(rot=-90, big=(.5, .36, 1), aspect=1.0, cell=(.47, .3, 1), grade=D(dark=1.25, sat=1.15, warm=.25, con=1.05)),
    'beijing': D(id='f200d36c153c5728', big=(.4, .55, .78), cell=(.32, .56, .56)),
    'tokyo': D(big=(.62, .5, 1), cell=(.65, .44, .56)),
    'seoul': D(id='2407bdd46c1d332e', big=(.42, .5, 1), cell=(.3, .5, .6)),
    'start': D(id='fdd72ea4299ab108', big=(.55, .5, 1), cell=(.6, .5, .8), grade=D(dark=1.1)),
    'island': D(id='a93cea500ce86abd', big=(.5, .9, .62), cell=(.58, .66, .54), grade=D(dark=1.3, tint=((60, 66, 130), (255, 170, 100), .35))),
    'fund': D(id='c0f1b92bcd300218', big=(.5, .47, 1), cell=(.6, .5, .5), grade=D(dark=1.25, warm=.2)),
    'flight': D(id='175310f3f18ec562', big=(.5, .47, 1), cell=(.5, .42, .95), grade=D(dark=.85)),
    'card': D(id='b566c1a84e2d8430', big=(.5, .5, 1), cell=(.5, .42, .8), grade=D(dark=1.35, sat=.82)),
}
BIG, CELL = 800 / 690, (264, 220)

def grade(im, warm=0, dark=1.0, sat=1.0, con=1.0, tint=None):
    a = np.asarray(im).astype('float32') / 255
    if dark != 1: a = a ** dark
    l = (a * [0.299, 0.587, 0.114]).sum(-1, keepdims=True); a = l + (a - l) * sat
    a = (a - 0.42) * con + 0.42
    if warm: a = a * np.array([1 + 0.10 * warm, 1 + 0.01 * warm, 1 - 0.13 * warm])
    if tint:  # 낮에 찍은 사진을 위에서 아래로 노을빛으로 물들임: (위 색, 아래 색, 세기)
        t = np.linspace(0, 1, a.shape[0])[:, None, None]; c = np.array(tint[0]) / 255 * (1 - t) + np.array(tint[1]) / 255 * t
        a = a * (1 - tint[2]) + (a * c * 1.08 + (1 - (1 - a) * (1 - c * 0.35)) * 0.28) * tint[2]
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8'))

def cut(im, spot, asp):  # 가운데와 폭으로 잘라 냄. 그림 밖으로 나가면 안으로 밀어 넣음
    (x, y, w), (W, H) = spot, im.size; ww = min(w * W, W, H * asp); hh = ww / asp; x0 = min(max(x * W - ww / 2, 0), W - ww); y0 = min(max(y * H - hh / 2, 0), H - hh)
    return im.crop((round(x0), round(y0), round(x0 + ww), round(y0 + hh)))

def photos():
    miss = [k for k in PIC if not os.path.exists(f'{SRC}/{k}.jpg')]
    for k in miss:
        if 'id' in PIC[k]: urllib.request.urlretrieve(f"https://open-images-dataset.s3.amazonaws.com/train/{PIC[k]['id']}.jpg", f'{SRC}/{k}.jpg')
    miss = [k for k in miss if 'id' not in PIC[k]]
    if miss: sys.exit(f"trip-photo.js의 주소에서 받아 {SRC}에 이름.jpg로 넣으세요: {', '.join(miss)}")
    w, h = CELL; sheet = Image.new('RGB', (5 * w, 5 * h))
    for n, (k, s) in enumerate(PIC.items()):
        im = Image.open(f'{SRC}/{k}.jpg').convert('RGB'); im = im.rotate(s['rot'], expand=True) if 'rot' in s else im; g = s.get('grade', {}); asp = s.get('aspect', BIG)
        b = cut(im, s['big'], asp); bw = min(800 if asp > 1.05 else 730, b.width); grade(b, **g).resize((bw, round(bw / asp)), Image.LANCZOS).save(f'trip-{k}.jpg', quality=76, optimize=True, progressive=True)
        sheet.paste(grade(cut(im, s['cell'], w / h), **g).resize(CELL, Image.LANCZOS).filter(ImageFilter.UnsharpMask(0.8, 60, 2)), (n % 5 * w, n // 5 * h))
    sheet.save('trip-cells.jpg', quality=80, optimize=True, progressive=True)

# ---- 밤 지구 ----
W, H = 5400, 2700
def lights():  # 산불, 오로라, 배의 불빛은 달마다 달라서 가운데 값을 고르면 사라지고 도시만 남음. 북위 75도에서 남위 65도까지
    f = f'{SRC}/lights.npy'
    if os.path.exists(f): return np.load(f)
    os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif'); import rasterio; base = 'https://globalnightlight.s3.amazonaws.com/'
    def month(m):
        keys = re.findall(r'<Key>([^<]*)</Key>', urllib.request.urlopen(f'{base}?list-type=2&prefix=composites/{m}').read().decode())
        with rasterio.open('/vsicurl/' + base + next(k for k in keys if 'slcorr' in k and k.endswith('avg_rade9.tif')), OVERVIEW_LEVEL=3) as d: return d.read(1)[:2100].astype('float32')
    with concurrent.futures.ThreadPoolExecutor(4) as x: a = np.median(np.stack(list(x.map(month, ['j01_202309', 'j01_202311', 'j01_202401', 'j01_202403', 'j01_202410', 'j01_202412', 'j01_202502']))), 0)
    np.save(f, a); return a

def earth():
    import rasterio, rasterio.features, shapefile
    from scipy.ndimage import gaussian_filter as blur, percentile_filter
    def natural(name):  # Natural Earth에서 받아 풀기
        f = name.split('/')[1]
        if not os.path.isdir(f'{SRC}/{f}'): urllib.request.urlretrieve(f'https://naturalearth.s3.amazonaws.com/{name}.zip', f'{SRC}/{f}.zip'); zipfile.ZipFile(f'{SRC}/{f}.zip').extractall(f'{SRC}/{f}')
        return f'{SRC}/{f}/{f}'
    T = rasterio.transform.from_bounds(-180, -90, 180, 90, W, H); shape = lambda n: rasterio.features.rasterize([(s.__geo_interface__, 1) for s in shapefile.Reader(natural(n) + '.shp').shapes()], (H, W), transform=T).astype('float32')
    land, lake = shape('10m_physical/ne_10m_land'), shape('50m_physical/ne_50m_lakes')
    with rasterio.open(natural('50m_raster/GRAY_50M_SR_W') + '.tif') as d: hill = d.read(1, out_shape=(H, W), resampling=rasterio.enums.Resampling.average).astype('float32')
    m = np.zeros((H, W), 'float32'); m[225:2325] = np.maximum(lights(), 0)
    bg = blur(np.kron(percentile_filter(m[::6, ::6], 50, 15, mode='nearest'), np.ones((6, 6), 'float32')), 12)  # 둘레의 희미한 밝기를 빼고
    x = np.clip(np.log1p(np.maximum(m - bg * 1.15 - 0.35, 0) * (blur(land, 3) > 0.02) * 1.6) / np.log1p(112), 0, 1) ** 0.9  # 바다 한가운데의 배와 가스 불꽃도 뺌
    glow = blur(x, 1, mode=('nearest', 'wrap')) * 0.44 + blur(x, 5, mode=('nearest', 'wrap')) * 0.6; e = np.clip(x * 0.95 + glow, 0, 1.6)[..., None]
    sea, soil, dim, lit = (np.array(c, 'float32') for c in ([10, 13, 19], [33, 37, 45], [255, 178, 96], [255, 238, 210])); on = np.clip(blur(land, 0.6) - blur(lake, 0.6), 0, 1)[..., None]
    base = sea + (soil * (1 + 0.30 * np.clip((hill - 171) / 45, -1.3, 1.1)[..., None]) - sea) * on; col = dim + (lit - dim) * np.clip(e * 1.15 - 0.25, 0, 1)
    Image.fromarray(np.clip(base + (col - base) * np.clip(e, 0, 1), 0, 255).astype('uint8')).resize((4096, 2048), Image.LANCZOS).save('trip-earth.jpg', quality=78, subsampling=0, optimize=True, progressive=True)

photos(); earth()
