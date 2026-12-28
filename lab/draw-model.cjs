'use strict';
// Offset multinomial logistic recalibration: no class balancing, no forcing draws.
const assert=require('node:assert/strict');
const ridge=[.01,.05,.2];
const clip=x=>Math.max(1e-8,Math.min(1,x));
const log=x=>Math.log(clip(x));
const check=p=>assert(Array.isArray(p)&&p.length===3&&p.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&Math.abs(p.reduce((a,b)=>a+b)-1)<1e-7);
function features(p,rank,elo,fit,frequency){
 [p,rank,elo,frequency].forEach(check);
 const [h,a]=fit;
 assert(h>0&&a>0);
 return [1,log(p[0])-log(p[2]),log(p[1])-.5*(log(p[0])+log(p[2])),
  log(rank[0])-log(rank[2]),log(rank[1])-.5*(log(rank[0])+log(rank[2])),
  log(elo[0])-log(elo[2]),log(h+a),Math.abs(Math.log(h/a)),
  log(frequency[1])-.5*(log(frequency[0])+log(frequency[2]))];
}
function probability(p,x,w){
 check(p);assert(x.length===9&&x.every(Number.isFinite));
 assert(w.length===3&&w.every(r=>r.length===x.length&&r.every(Number.isFinite)));
 const s=p.map((v,k)=>log(v)+w[k].reduce((z,a,j)=>z+a*x[j],0)),m=Math.max(...s);
 const e=s.map(v=>Math.exp(v-m)),z=e.reduce((a,b)=>a+b);return e.map(v=>v/z);
}
function fit(rows,lambda){
 assert(ridge.includes(lambda)&&rows.length>=100);
 const d=9,w=Array.from({length:3},()=>Array(d).fill(0));
 // Full-batch gradient descent; offset probabilities are the zero-weight model.
 // Bound the step using an upper bound on the softmax Hessian spectral norm.
 const meanNorm=rows.reduce((s,r)=>s+r.x.reduce((a,b)=>a+b*b,0),0)/rows.length;
 const rate=1/(.5*meanNorm+lambda);
 for(let i=0;i<450;i++){
  const g=w.map(r=>r.map(v=>lambda*v));
  for(const {p,x,y} of rows){
   assert(Number.isInteger(y)&&y>=0&&y<3);
   const q=probability(p,x,w);
   for(let k=0;k<3;k++)for(let j=0;j<d;j++)g[k][j]+=(q[k]-Number(k===y))*x[j]/rows.length;
  }
  let max=0;
  for(let k=0;k<3;k++)for(let j=0;j<d;j++){max=Math.max(max,Math.abs(g[k][j]));w[k][j]-=rate*g[k][j];}
  if(max<1e-7)break;
 }
 return w;
}
module.exports={ridge,check,features,probability,fit};
