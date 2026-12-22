# 식탁 질감 table.jpg를 만듭니다. 실행: cd othello && python3 make_table.py (numpy, Pillow 필요)
# 흑단처럼 검게 태운 참나무 상판. 가로로 늘인 잡음을 겹쳐 나뭇결을 만든다.
import numpy as np
from PIL import Image
rng=np.random.default_rng(7); H,W=1100,1800
fy=np.fft.fftfreq(H)[:,None]; fx=np.fft.fftfreq(W)[None,:]
def noise(sy,sx):
    f=np.fft.fft2(rng.standard_normal((H,W)))*np.exp(-2*np.pi**2*((fy*sy)**2+(fx*sx)**2))
    n=np.real(np.fft.ifft2(f)); return n/n.std()
y=np.arange(H)[:,None]/H; plank=(np.arange(H)//275)[:,None]
out=np.zeros((H,W))
warp=noise(60,420)*26+noise(18,160)*3
for p in range(4):
    m=(plank==p)
    shift=rng.uniform(0,900); tone=rng.uniform(-.05,.05)
    ring=np.sin((y*H*(.16+.03*p)+warp*(1+.3*p)+shift)*1.0)
    out+=m*(.5+tone+.07*ring)
pores=noise(.7,26); out-=.075*np.clip(pores-.7,0,3)      # 가는 물관
out+=.03*noise(1.4,120)+.025*noise(7,300)
seam=np.minimum(np.arange(H)%275,274-np.arange(H)%275)[:,None]
out*=1-.75*np.exp(-(seam/1.3)**2)
out=np.clip((out-.5)*1.0+.42,0,1)
lo=np.array([13,12,12]); hi=np.array([74,68,64])
rgb=lo+(hi-lo)*out[...,None]+rng.normal(0,1.1,(H,W,1))
im=Image.fromarray(np.clip(rgb,0,255).astype('uint8')); im.save('table.jpg',quality=80,optimize=True,progressive=True)
