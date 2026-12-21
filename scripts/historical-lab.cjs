'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),{lib}=require('./chat-learning.cjs');
const leagues=['en.1','de.1','fr.1','it.1','es.1'];
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
(async()=>{
 const sources={},rows=[],truth=new Map();let total=0;
 for(const league of leagues){
  let history=[];
  for(let year=2015;year<=2024;year++){
   const season=year+'-'+String(year+1).slice(-2),url='https://raw.githubusercontent.com/openfootball/football.json/master/'+season+'/'+league+'.json';
   const response=await fetch(url,{signal:AbortSignal.timeout(60000)});if(!response.ok)throw Error(url+' '+response.status);
   const raw=await response.text();sources[url]=hash(raw);
   const games=lib.chatBlindClean(JSON.parse(raw).matches).filter(r=>lib.chatBlindScore(r)).sort((a,b)=>a.date.localeCompare(b.date));
   const expected=league==='fr.1'&&season==='2019-20'?279:league==='fr.1'&&year>=2023?306:league==='de.1'?306:380;
   if(games.length<expected*.95)throw Error('Incomplete archive '+url+' '+games.length+'/'+expected);
   console.log('Archive coverage',league,season,games.length,expected);
   for(const r of games){
    if(year===2015)continue;
    total++;
    const key=league+'|'+lib.chatBlindKey(r),t={key,date:r.date,h:r.team1,a:r.team2};
    const p=lib.chatBlindForecastOne([...history,...games].filter(g=>g.date<t.date),t,league);
    if(p.skip)continue;
    if(truth.has(key))throw Error('Duplicate '+key);
    truth.set(key,lib.chatBlindScore(r));rows.push({key,date:r.date,league,p:p.p,over:p.over,btts:p.btts});
   }
   history=[...history,...games];console.log(league,season,rows.length);
  }
 }
 rows.sort((a,b)=>a.date.localeCompare(b.date)||a.key.localeCompare(b.key));
 if(total<10000||rows.length<10000)throw Error('Insufficient coverage '+rows.length);
 const sealed=JSON.stringify(rows);fs.writeFileSync('historical-predictions.json',sealed);
 const metrics={};
 function add(group,name,p,y){if(!Array.isArray(p)||p.some(x=>!Number.isFinite(x)||x<0||x>1)||Math.abs(p.reduce((a,b)=>a+b,0)-1)>1e-5)return;const m=metrics[group+'|'+name]??={n:0,correct:0,brier:0,logLoss:0};m.n++;m.correct+=Number(p.indexOf(Math.max(...p))===y);m.brier+=p.reduce((s,v,i)=>s+(v-Number(i===y))**2,0)/p.length;m.logLoss-=Math.log(Math.max(1e-12,p[y]));}
 for(const r of JSON.parse(sealed)){
  const [h,a]=truth.get(r.key),y=h>a?0:h===a?1:2,period=r.date<'2021-07-01'?'development':r.date<'2023-07-01'?'validation':'final';
  for(const g of ['all',period,period+'|'+r.league]){
   add(g,'1X2',r.p,y);
   if(Number.isFinite(r.over))add(g,'total 2.5',[1-r.over,r.over],Number(h+a>2));
   if(Number.isFinite(r.btts))add(g,'BTTS',[1-r.btts,r.btts],Number(h>0&&a>0));
  }
 }
 for(const m of Object.values(metrics)){m.accuracy=m.correct/m.n;m.brier/=m.n;m.logLoss/=m.n;const z=1.959964,p=m.accuracy,n=m.n;m.lower95=(p+z*z/(2*n)-z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n)))/(1+z*z/n);}
 const report={historicalOnly:true,source:'OpenFootball CC0',total,eligible:rows.length,coverage:rows.length/total,seal:hash(sealed),sources,metrics,limitations:['Same-process replay; not an isolated evaluator','No candidate training or activation','Only markets exposed by current model']};
 fs.writeFileSync('historical-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
})().catch(e=>{console.error(e);process.exitCode=1;});
