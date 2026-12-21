/* Shared by the pre-match screen, the replay and the on-device journal.
   All calculations concern regulation time, never in-play prices. */
const GoalResearch=(()=>{
 'use strict';
 const version='score-grid-1';
 const specs=[],yes=['Да','Нет'],res=['П1','X','П2'],out=(h,a)=>h>a?0:h===a?1:2;
 function add(id,group,title,labels,settle,keys=[]){
  specs.push({id,group,title,labels,settle,keys});
 }
 const event=(id,g,s,f,keys)=>add(id,g,s,yes,(h,a)=>f(h,a)?0:1,keys);
 add('1X2','Исход','Победитель',res,out,res);
 event('1X','Исход','Хозяева не проиграют',(h,a)=>h>=a,['1X','П2']);
 event('X2','Исход','Гости не проиграют',(h,a)=>h<=a,['X2','П1']);
 event('12','Исход','Без ничьей',(h,a)=>h!==a,['12','X']);
 event('BTTS','Голы','Обе забьют',(h,a)=>h*a>0,['ОЗ да','ОЗ нет']);
 event('both2','Голы','Обе забьют минимум дважды',(h,a)=>Math.min(h,a)>=2);
 event('one','Голы','Забьёт ровно одна команда',(h,a)=>(h>0)!==(a>0));
 event('none','Голы','Никто не забьёт',(h,a)=>h+a===0,['ТМ(0.5)','ТБ(0.5)']);
 event('homeClean','Голы','Сухая победа хозяев',(h,a)=>h>0&&a===0);
 event('awayClean','Голы','Сухая победа гостей',(h,a)=>a>0&&h===0);
 const grade=['Полный выигрыш','Половина выигрыша','Возврат','Половина проигрыша','Полный проигрыш'];
 function line(id,group,title,get,x,keys,lab=['Больше','Меньше']){
  const q=!Number.isInteger(2*x),whole=Number.isInteger(x);
  if(!whole&&!q)return add(id,group,title,lab,(h,a)=>get(h,a)>x?0:1,keys);
  const levels=whole?[0,2,4]:x-Math.floor(x)===.25?[0,3,4]:[0,1,4];
  add(id,group,title,whole?[lab[0],'Возврат',lab[1]]:levels.map(i=>grade[i]),
   (h,a)=>{const d=get(h,a)-x;return Math.abs(d)<=.25?1:d>0?0:2},[keys[0],null,keys[1]]);
  specs.at(-1).levels=levels;
 }
 for(const [id,title,get,key] of [['T','Общий тотал',(h,a)=>h+a,'Т'],['H','Тотал хозяев',h=>h,'ИТ1'],['A','Тотал гостей',(h,a)=>a,'ИТ2']]){
  for(let i=1;i<=(id==='T'?11:7);i++){
   const x=i/2;
   line(id+x,title,title+' '+x,get,x,[key+'Б('+x+')',key+'М('+x+')']);
  }
 }
 for(let i=-8;i<=8;i++){
  const x=i/4,s=x>0?'+'+x:String(x);
  line('AH'+x,'Форы','Фора хозяев '+s,(h,a)=>h-a,-x,['Ф1('+x+')','Ф2('+(-x)+')'],['Хозяева','Гости']);
  if(i%4===0&&i!==0)add('EH'+x,'Форы','Европейская фора хозяев '+s,res,(h,a)=>out(h+x,a));
 }
 add('margin','Счёт и сочетания','Разница голов',['П1 в 3+','П1 в 2','П1 в 1','Ничья','П2 в 1','П2 в 2','П2 в 3+'],(h,a)=>Math.max(0,Math.min(6,3+a-h)));
 add('score','Счёт и сочетания','Точный счёт',[...Array.from({length:81},(_,i)=>Math.floor(i/9)+':'+i%9),'Другой (9+)'],(h,a)=>h>8||a>8?81:h*9+a);
 add('range','Счёт и сочетания','Всего голов',['0–1','2–3','4–5','6+'],(h,a)=>Math.min(3,Math.floor((h+a)/2)));
 add('resultTotal','Счёт и сочетания','Исход и тотал 2.5',res.flatMap(x=>[x+' и ТМ',x+' и ТБ']),(h,a)=>2*out(h,a)+Number(h+a>2));
 add('resultBoth','Счёт и сочетания','Исход и обе забьют',res.flatMap(x=>[x+' и нет',x+' и да']),(h,a)=>2*out(h,a)+Number(h*a>0));
 event('bothOver','Счёт и сочетания','Обе забьют и больше 2.5',(h,a)=>h*a>0&&h+a>=3);
 const classes=new Map();
 function actual(h,a){
  const k=h*1024+a;
  if(!classes.has(k))classes.set(k,specs.map(s=>s.settle(h,a)));
  return classes.get(k);
 }
 function project(dist){
  const ps=specs.map(s=>Array(s.labels.length).fill(0));
  let sum=0;
  for(const [x,y,w] of dist){
   if(!Number.isInteger(x)||!Number.isInteger(y)||Math.min(x,y)<0||Math.max(x,y)>100||!(w>=0&&w<=1))throw Error('Invalid score distribution');
   sum+=w;const bins=actual(x,y);
   for(let j=0;j<ps.length;j++)ps[j][bins[j]]+=w;
  }
  if(Math.abs(sum-1)>1e-7)throw Error('Non-unit distribution');
  return ps.map(p=>p.map(x=>Math.min(1,x/sum)));
 }
 function inputs(S){
  if(!S?.variants||!S.rankProb)return null;
  return {fit:S.variants.map(f=>[f.lh,f.la,f.rho]),rank:S.rankProb,avg:[S.avg.h,S.avg.a],rest:[S.A.restDays,S.B.restDays]};
 }
 function features(s,i){
  const [fast,b,slow]=s.fit, j=1-i, mu=k=>(b[k]+slow[k])/2;
  const delta=Math.log(s.rank[2*i]/s.rank[2*j]);
  return [1,Math.log(mu(i)),Math.log(mu(j)),Math.log(fast[i]/slow[i]),Math.log(fast[j]/slow[j]),
   Math.log(s.avg[i]),Math.log(s.avg[j]),delta,Math.min(s.rest[i],14)/7,Math.min(s.rest[j],14)/7];
 }
 function rates(s,coef){
  return coef.map((c,i)=>Math.min(6,Math.max(.15,Math.exp(features(s,i).reduce((v,x,k)=>v+c[k]*x,0)))));
 }
 function revised(s,model,base,joint){
  if(!model||!s?.rank||model.version!==version||model.weight===0)return base;
  const [h,a]=rates(s,model.coef),alt=joint(h,a,s.fit[1][2]);
  return base.map(([x,y,p])=>[x,y,p*(1-model.weight)]).concat(alt.map(([x,y,p])=>[x,y,p*model.weight]));
 }
 function zeroFeatures(s){
  const [fast,b,slow]=s.fit,mu=i=>(b[i]+slow[i])/2;
  const n=mu(0)+mu(1),off=Math.log(s.rank[0]/s.rank[2]);
  const p0=(Math.exp(-b[0]-b[1])*(1-b[0]*b[1]*b[2])+Math.exp(-slow[0]-slow[1])*(1-slow[0]*slow[1]*slow[2]))/2;
  const prior=Math.log(Math.max(.000001,p0)/Math.max(.000001,1-p0));
  return {prior,x:[1,n-2.7,Math.abs(off),s.avg[0]+s.avg[1]-2.7,fast[0]+fast[1]-slow[0]-slow[1],b[2]]};
 }
 function zero(s,coef){
  const {prior,x}=zeroFeatures(s);return 1/(1+Math.exp(-x.reduce((v,t,j)=>v+coef[j]*t,prior)));
 }
 const best=p=>p.indexOf(Math.max(...p));
 return {version,specs,actual,project,inputs,features,rates,revised,zeroFeatures,zero,best};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=GoalResearch;
