"""Chronological research replay. Existing cohorts retained; missing candidate falls back to baseline.
Fit 2022/23–23/24; choose on 2024/25; seal 2025/26 and 2026/27 before loading their labels.
Usage: python scripts/chat-venue-train.py FEATURE_DIR TRUTH_DIR OUTPUT_DIR
"""
import sys,json,hashlib
from pathlib import Path
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
feature,truth,out=map(Path,sys.argv[1:]); out.mkdir(exist_ok=True,parents=True)
def load(s):return json.loads((feature/(s+'-venue.json')).read_text())
def labels(s,rs):
    ys={r['id']:r['y'] for r in json.loads((truth/(s+'-truth.json')).read_text())}
    assert len(ys)==len(rs) and set(ys)=={r['id'] for r in rs}
    return np.array([ys[r['id']] for r in rs])
def metrics(p,y):
    p=np.asarray(p); z=p.argmax(1); n=len(y);hit=int((z==y).sum()); a=hit/n;t=1.959963984540054
    return dict(n=n,correct=hit,accuracy=a,brier=float(np.mean((p-np.eye(3)[y])**2)),logLoss=float(-np.log(p[np.arange(n),y]).mean()),lower95=(a+t*t/(2*n)-t*np.sqrt(a*(1-a)/n+t*t/(4*n*n)))/(1+t*t/n),drawActual=int((y==1).sum()),drawPredicted=int((z==1).sum()),drawCorrect=int(((z==1)&(y==1)).sum()))
def arrays(rs):
    mask=np.array([r['venue'] is not None for r in rs]);return np.array([r['p'] for r in rs]),mask,np.array([r['venue']['x'] for r in rs if r['venue'] is not None]),np.array([r['venue']['p'] for r in rs if r['venue'] is not None])
def freeze(p,name):
    b=(json.dumps(p,separators=(',',':'),allow_nan=False)+'\n').encode()
    with (out/name).open('xb') as f:f.write(b)
    return hashlib.sha256(b).hexdigest()
ss=['2022-23','2023-24']; train=[r for s in ss for r in load(s)]; yt=np.concatenate([labels(s,load(s)) for s in ss]);_,mask,X,_=arrays(train); y=yt[mask];sc=StandardScaler().fit(X);Xt=sc.transform(X)
models={'raw':None}
def fit(C,kind):
    if kind=='multiclass':
        l=LogisticRegression(C=C,max_iter=500).fit(Xt,y);return dict(type=kind,coef=l.coef_.tolist(),intercept=l.intercept_.tolist())
    d=LogisticRegression(C=C,max_iter=500).fit(Xt,(y==1).astype(int)); h=LogisticRegression(C=C,max_iter=500).fit(Xt[y!=1],(y[y!=1]==0).astype(int))
    return dict(type=kind,coef=[d.coef_[0].tolist(),h.coef_[0].tolist()],intercept=[float(d.intercept_[0]),float(h.intercept_[0])])
for kind in ['multiclass','conditional']:
    for C in [.01,.1,1.]:models[f'{kind}-{C}']=fit(C,kind)
def predict(rs,name,w):
    p,mask,x,q=arrays(rs);m=models[name]
    if m is not None:
        z=sc.transform(x)@np.array(m['coef']).T+np.array(m['intercept'])
        if m['type']=='conditional':
            d,h=(1/(1+np.exp(-z))).T;q=np.array([(1-d)*h,d,(1-d)*(1-h)]).T
        else:
            exp=np.exp(z-z.max(1,keepdims=True));q=exp/exp.sum(1,keepdims=True)
    o=p.copy();o[mask]=(1-w)*p[mask]+w*q;return o
val=load('2024-25');yv=labels('2024-25',val);base=metrics(np.asarray([r['p'] for r in val]),yv); candidates=[]
for name in models:
    for w in [.1,.25,.5,.75,1.]:
        m=metrics(predict(val,name,w),yv);candidates.append(dict(name=name,weight=w,**m))
# Prefer validation improvements on all metrics, otherwise retain best log loss as shadow only.
good=[r for r in candidates if r['correct']>=base['correct'] and r['brier']<base['brier'] and r['logLoss']<base['logLoss']]
chosen=min(good or candidates,key=lambda r:(r['logLoss'],r['brier'],-r['correct']))
name,w=chosen['name'],chosen['weight'];frozen=dict(version='venue-draw-v1',name=name,weight=w,model=models[name],mean=sc.mean_.tolist(),scale=sc.scale_.tolist(),features=37,training=int(mask.sum()),validation='2024-25')
modelhash=freeze(frozen,'frozen.json')
report=dict(historicalOnly=True,note='Repeated retrospective cohorts, not fresh prospective evidence. All fixed eligible rows evaluated, missing candidate falls back to baseline.',train=len(train),trainFeatures=int(mask.sum()),validation=dict(base=base,chosen=chosen,candidates=candidates),modelSHA256=modelhash,holdouts={})
for s in ['2025-26','2026-27']:
    rs=load(s); b=np.asarray([r['p'] for r in rs]); q=predict(rs,name,w)
    sealed=[dict(id=r['id'],date=r['date'],p=r['p'],candidate=z.tolist(),available=r['venue'] is not None) for r,z in zip(rs,q)]
    seal=freeze(sealed,s+'-sealed.json');y=labels(s,rs)
    report['holdouts'][s]=dict(sealSHA256=seal,coverage=len(rs),candidateAvailable=sum(r['venue'] is not None for r in rs),base=metrics(b,y),candidate=metrics(q,y))
freeze(report,'report.json')
print(json.dumps({**report,'validation':{'base':base,'chosen':chosen}},indent=2))
