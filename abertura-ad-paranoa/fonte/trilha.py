# Trilha original sintetizada. 75 BPM, Re maior, 20 compassos = 64s. python3 trilha.py saida.wav
import numpy as np,sys
from scipy.signal import butter,sosfilt,fftconvolve
from scipy.io import wavfile
SR=48000;BAR=3.2;T=64;N=SR*T;TAIL=SR*6;rng=np.random.default_rng(3)
dry=np.zeros((2,N+TAIL));wet=np.zeros((2,N+TAIL))
f=lambda m:440*2**((m-69)/12)
def lp(x,c,o=2,k='low'):return sosfilt(butter(o,c,k,fs=SR,output='sos'),x)
def put(x,t,g=1,pan=0,send=.4):
    i=max(0,int(t*SR));x=x[:N+TAIL-i];p=np.array([np.cos((pan+1)*np.pi/4),np.sin((pan+1)*np.pi/4)])[:,None]*1.414*g
    dry[:,i:i+len(x)]+=x*p;wet[:,i:i+len(x)]+=x*p*send
def tt(d):return np.arange(int(d*SR))/SR
def pad(m,t,d,g,c):
    n=tt(d+1.6);e=np.clip(n/1.0,0,1)**1.5*np.clip((d+1.6-n)/1.6,0,1)**1.5
    for pan in(-.8,.8):
        x=sum((((n*f(m)*(1+dt))+rng.random())%1)*2-1 for dt in(-.004,-.0012,.0015,.0045))/4
        put(lp(x,c)*e*(1+.12*np.sin(2*np.pi*.31*n+pan)),t,g,pan,.55)
def keys(m,t,g,pan=0,d=3.5):
    n=tt(d);F=f(m);x=sum(a*np.sin(2*np.pi*F*k*(1+.0004*k*k)*n)*np.exp(-n*(1.1+.8*k)) for k,a in((1,1),(2,.42),(3,.16),(4,.09),(5,.03)))
    put(x*np.clip(n/.006,0,1)*np.clip((d-n)/.3,0,1),t,g,pan,.75)
def bass(m,t,d,g):
    n=tt(d);x=np.sin(2*np.pi*f(m)*n)+.25*np.sin(4*np.pi*f(m)*n);put(x*np.clip(n/.05,0,1)*np.clip((d-n)/.25,0,1),t,g,0,.05)
def kick(t,g):
    n=tt(.55);put(np.sin(2*np.pi*(45*n+9*(1-np.exp(-n*28))/2.2))*np.exp(-n*8)*np.clip(n/.002,0,1),t,g,0,.12)
def hat(t,g,p):
    n=tt(.12);put(lp(rng.standard_normal(len(n)),7000,2,'high')*np.exp(-n*45),t,g,p,.3)
def snap(t,g):
    n=tt(.4);put(lp(lp(rng.standard_normal(len(n)),900,2,'high'),5000)*np.exp(-n*17),t,g,0,.9)
def riser(t,d,g):
    n=tt(d);w=rng.standard_normal(len(n));u=n/d;x=lp(w,600,2,'high')*u**3+lp(w,500)*u*(1-u);put(x*np.clip((d-n)/.04,0,1),t-d,g,0,.7)
def impact(t,g):
    n=tt(3);put(np.sin(2*np.pi*(36*n+6*(1-np.exp(-n*9))/2))*np.exp(-n*1.9)*np.clip(n/.004,0,1),t,g,0,.35)
    put(lp(rng.standard_normal(len(n)),3500)*np.exp(-n*3.2),t,g*.16,0,1)
C=dict(D=(38,[50,57,62,66]),A=(37,[52,57,61,64]),B=(35,[50,54,59,66]),G=(31,[50,55,59,62]),g=(31,[55,59,62,69]),F=(30,[50,57,62,66]),a=(33,[52,57,61,69]))
prog="D D G  D A B  G D a  B G D  F G a  B g G  g D".replace(" ","")
lift=[700,800,950, 1200,1300,1400, 1700,1800,2000, 1300,1500,1700, 2200,2600,3000, 800,900,1100, 900,700]
for i,ch in enumerate(prog):
    t=i*BAR;b,v=C[ch]
    for m in v:pad(m,t,BAR,.075,lift[i])
    if 12<=i<15 or 6<=i<9:
        for m in v[2:]:pad(m+12,t,BAR,.03,2600)
    if i>=3 and i!=19:bass(b if b>=33 else b+12 if i>16 else b,t,BAR,.2 if i<15 else .13)
    # piano
    top=[m+12 for m in v]
    pat={0:[(0,2),(4,3)],1:[(0,1),(3,2),(5,3)]}[i%2] if i<3 or i>=15 else [(0,3),(2,1),(3,2),(5,3),(6,0),(7,2)]
    for s,k in pat:keys(top[k],t+s*.4+rng.normal(0,.006),.13 if i<3 or i>=15 else .12,(k-1.5)*.35)
    # arpejo em semicolcheia
    if 6<=i<9 or 12<=i<15:
        for s in range(16):keys(top[[0,2,1,3][s%4]]+12,t+s*.2,.028*(1+.4*(s%4==0)),.6*np.sin(s),1.2)
    # pulso
    if 3<=i<15:
        for s in([0,2] if i<6 or 9<=i<12 else [0,1.5,2,3]):kick(t+s*.8,.42 if s in(0,2) else .24)
    if 6<=i<9 or 12<=i<15:
        for s in range(8):hat(t+s*.4+.2*(0),.035 if s%2 else .018,.3*(-1)**s)
        for s in(1,3):snap(t+s*.8,.11)
for k,g in((9.6,.5),(19.2,.6),(28.8,.42),(38.4,.65),(48,.45),(57.6,.3)):impact(k,g);riser(k,2.2,.075)
# batida de coracao junto com o coracao do logo pulsando
for t in(6.4,24,25.6):kick(t,.4);kick(t+.32,.28)
n=np.arange(int(4.5*SR))/SR
out=dry.copy()
for c in(0,1):
    ir=rng.standard_normal(len(n))*np.exp(-n*1.5)*np.clip(n/.02,0,1);ir=lp(lp(ir,5200),180,2,'high');ir/=np.sqrt((ir**2).sum())
    out[c]+=fftconvolve(wet[c],ir)[:N+TAIL]*.55
out=out[:,:N];q=np.arange(N)/SR
out*=np.clip(q/.6,0,1)*np.clip((T-q)/3.2,0,1)**1.4
out=np.array([lp(x,28,2,'high') for x in out]);out/=np.percentile(abs(out),99.9);out=np.tanh(out*.9)/np.tanh(1.3)*.8
print('pico',abs(out).max());wavfile.write(sys.argv[1],SR,(out.T*32767).astype(np.int16))
