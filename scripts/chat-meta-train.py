import json, pathlib, hashlib, sys, numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import log_loss
D=pathlib.Path(sys.argv[2]) if len(sys.argv)>2 else pathlib.Path('.v315-data')
def read(n):return json.loads((D/(n+'.json')).read_text())
def write(n,x):
 p=D/(n+'.json')
 with p.open('x') as h:json.dump(x,h,ensure_ascii=False,separators=(',',':'));h.write('\n')
 print(n,hashlib.sha256(p.read_bytes()).hexdigest())
def data(s,truth):
 rows=read(s+'-features');x=np.array([r['x'] for r in rows]);p=np.array([r['p'] for r in rows])
 if truth:
  y0={r['id']:r['y'] for r in read(s+'-truth')};y=np.array([y0[r['id']] for r in rows])
 else:y=None
 return rows,x,p,y
def scores(y,p):
 return dict(n=len(y),correct=int(np.sum(np.argmax(p,axis=1)==y)),accuracy=float(np.mean(np.argmax(p,axis=1)==y)),brier=float(np.mean((p-np.eye(3)[y])**2)),logLoss=float(log_loss(y,p,labels=[0,1,2])))
def fit(name,x,y):
 if name.startswith('logit'):
  ix=3 if name=='logit-cal' else x.shape[1];sc=StandardScaler().fit(x[:,:ix]);lr=LogisticRegression(C=.08,max_iter=400).fit(sc.transform(x[:,:ix]),y);return (name,sc,lr,ix)
 b=GradientBoostingClassifier(n_estimators=60,max_depth=2,min_samples_leaf=40,learning_rate=.05,random_state=2024).fit(x,y);return (name,b)
def proba(m,x):
 if m[0].startswith('logit'):return m[2].predict_proba(m[1].transform(x[:,:m[3]]))
 return m[1].predict_proba(x)
def serialize(m):
 if m[0].startswith('logit'):
  _,s,l,i=m;return dict(type='logit',name=m[0],mean=s.mean_.tolist(),scale=s.scale_.tolist(),coef=l.coef_.tolist(),intercept=l.intercept_.tolist(),features=i)
 _,g=m
 def tree(t):
  t=t.tree_;return dict(f=t.feature.tolist(),threshold=t.threshold.tolist(),left=t.children_left.tolist(),right=t.children_right.tolist(),values=t.value[:,0,0].tolist())
 return dict(type='boost',name=m[0],learningRate=g.learning_rate,init=np.log(g.init_.class_prior_).tolist(),trees=[[tree(t) for t in stage] for stage in g.estimators_],features=25)
def infer(m,x):
 if m['type']=='logit':
  z=(x[:,:m['features']]-m['mean'])/m['scale'];z=z@np.array(m['coef']).T+np.array(m['intercept'])
 elif m['type']=='boost':
  def value(t,r):
   k=0
   while t['left'][k]>=0:k=t['left'][k] if np.float32(r[t['f'][k]])<=t['threshold'][k] else t['right'][k]
   return t['values'][k]
  z=np.tile(m['init'],(len(x),1))
  for stage in m['trees']:
   for j,t in enumerate(stage):z[:,j]+=m['learningRate']*np.array([value(t,r) for r in x])
 else:raise ValueError()
 z-=z.max(axis=1,keepdims=True);p=np.exp(z);return p/p.sum(axis=1,keepdims=True)
names=['logit-cal','logit-strength','boost']
if sys.argv[1]=='train':
 datasets=[data(season,True) for season in ['2022-23','2023-24','2024-25']]
 rows=sum([r for r,x,p,y in datasets],[]);x=np.concatenate([x for r,x,p,y in datasets]);p=np.concatenate([p for r,x,p,y in datasets]);y=np.concatenate([y for r,x,p,y in datasets]);mask=np.array([r['date']<'2024-07-01' for r in rows]);m0=scores(y[~mask],p[~mask]);rank=[]
 for n in names:
  m=fit(n,x[mask],y[mask]);q=proba(m,x[~mask])
  for w in [.25,.5,.75,1]:
   score=scores(y[~mask],(1-w)*p[~mask]+w*q)
   rank.append(dict(name=n,weight=w,**score))
 eligible=[r for r in rank if r['accuracy']>=m0['accuracy']-.01]
 best=min(eligible or rank,key=lambda r:r['logLoss'])
 model=fit(best['name'],x,y);out=dict(version='goal-margin-meta-v1',train='2022-23 to 2024-25',trainN=len(y),fitN=int(mask.sum()),validationN=int((~mask).sum()),weight=best['weight'],selection=best,validationBase=m0,model=serialize(model),validationCandidates=rank)
 pred=proba(model,x[:15]);exp=infer(out['model'],x[:15]);assert np.max(np.abs(pred-exp))<1e-8
 write('frozen-model-long',out);print('baseline',m0,'chosen',best)
 # Freeze each alternative chosen by development season. Never choose on later test scores.
 alternatives={}
 for n in names:
  rs=[r for r in rank if r['name']==n];choice=min(rs,key=lambda r:r['logLoss']);m=fit(n,x,y);alternatives[n]={'weight':choice['weight'],'selection':choice,'model':serialize(m)}
 write('frozen-alternatives',alternatives)
elif sys.argv[1]=='seal':
 m=read('frozen-model-long')
 for s in ['2025-26','2026-27']:
  rows,x,p,_=data(s,False);q=infer(m['model'],x);w=m['weight'];pred=(1-w)*p+w*q
  alts=read('frozen-alternatives');ap={k:(1-v['weight'])*p+v['weight']*infer(v['model'],x) for k,v in alts.items()};write(s+'-sealed',[{'id':r['id'],'date':r['date'],'league':r['league'],'p':r['p'],'q':a.tolist(),'other':{k:v[i].tolist() for k,v in ap.items()}} for i,(r,a) in enumerate(zip(rows,pred))])
elif sys.argv[1]=='reveal':
 m=read('frozen-model-long');summary=dict(version=m['version'],train=m['train'],trainN=m['trainN'],fitN=m['fitN'],validationN=m['validationN'],weight=m['weight'],name=m['model']['name'],validationBase=m['validationBase'],validationCandidate=m['selection'],tests={})
 for s in ['2025-26','2026-27']:
  rs=read(s+'-sealed');truth={r['id']:r['y'] for r in read(s+'-truth')};p=np.array([r['p'] for r in rs]);q=np.array([r['q'] for r in rs]);y=np.array([truth[r['id']] for r in rs]);paired={}
  for k in ['all','en.1','de.1','es.1','fr.1','it.1']:
   sel=np.array([k=='all' or r['league']==k for r in rs]);paired[k]={'base':scores(y[sel],p[sel]),'candidate':scores(y[sel],q[sel])}
  summary['tests'][s]=dict(paired=paired,alternatives={k:scores(y,np.array([r['other'][k] for r in rs])) for k in names},predictionHash=hashlib.sha256((D/(s+'-sealed.json')).read_bytes()).hexdigest())
 write('report',summary);print(json.dumps(summary,indent=2))
else:raise ValueError()
