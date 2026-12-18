const fs=require('fs'),path=require('path');const {lib}=require('../scripts/chat-learning.cjs');
// Pass a directory containing season_league.json OpenFootball archives.
const directory=process.env.CHAT_ARCHIVE_DIR;if(!directory)throw Error('Set CHAT_ARCHIVE_DIR to a separate archive directory');
const leagues=['en.1','de.1','fr.1','it.1','es.1'];
const load=(season,league)=>JSON.parse(fs.readFileSync(path.join(directory,season+'_'+league+'.json'))).matches;
const prev=s=>(+s.slice(0,4)-1)+'-'+s.slice(2,4);
const file=season=>path.join(directory,'forecasts-'+season+'.json');
const write=(season,rows)=>fs.writeFileSync(file(season),JSON.stringify(rows));
const read=season=>JSON.parse(fs.readFileSync(file(season)));
function collect(season) {
 let all=[];
 for(const league of leagues){const d=lib.chatBlindDataset(load(prev(season),league),load(season,league),'2026-12-17');let n=0,skip=0;
 for(const target of d.schedule){const f=lib.chatBlindForecastOne(d.history.filter(x=>x.date<target.date),target,league),truth=d.truth.get(target.key);if(f.skip||!truth){skip++;continue;}const [x,y]=truth;
 all.push({p:f.p,over:f.over,btts:f.btts,actual:x>y?0:x===y?1:2,overY:Number(x+y>2),bttsY:Number(x>0&&y>0),league,date:target.date});n++;}
 console.log(season,league,'valid',n,'skip',skip);}
 write(season,all);return all;
}
function transform(p,T,D,H){const v=p.map((q,i)=>Math.pow(q,1/T)*(i===0?H:i===1?D:1));const s=v.reduce((x,y)=>x+y,0);return v.map(x=>x/s)}
function binary(p,T,B){const q=Math.pow(p/(1-p),1/T)*B;return q/(1+q);}
function metric(a,predict,kind='1X2'){let correct=0,brier=0,loss=0;for(const r of a){let p=predict(r),y=r.actual;if(kind==='1X2'){correct+=+(p.indexOf(Math.max(...p))===y);brier+=p.reduce((s,x,i)=>s+(x-+(i===y))**2,0)/3;loss-=Math.log(p[y]);}
else{y=r[kind+'Y'];correct+=+((p>=.5)===Boolean(y));brier+=(p-y)**2;loss-=Math.log(y?p:1-p);}}
return {n:a.length,acc:correct/a.length,correct,brier:brier/a.length,logLoss:loss/a.length};}
const range=(min,max,step)=>Array.from({length:Math.round((max-min)/step)+1},(_,i)=>+(min+i*step).toFixed(3));
function train(a){let best;
 for(const T of range(.85,1.3,.05))for(const D of range(.8,1.4,.05))for(const H of range(.85,1.15,.05)){
 const m=metric(a,r=>transform(r.p,T,D,H));const penalty=.01*((T-1)**2+(D-1)**2+(H-1)**2),score=m.logLoss+penalty;
 if(!best||score<best.score)best={T,D,H,score,m};}
 const result={outcome:best};for(const kind of ['over','btts']){best=null;for(const T of range(.85,1.3,.05))for(const B of range(.8,1.25,.05)){const m=metric(a,r=>binary(r[kind],T,B),kind),score=m.logLoss+.01*((T-1)**2+(B-1)**2);if(!best||score<best.score)best={T,B,score,m};}result[kind]=best;}
 return result;
}
function compare(a,c){return{outcome:{base:metric(a,r=>r.p),candidate:metric(a,r=>transform(r.p,c.outcome.T,c.outcome.D,c.outcome.H))},over:{base:metric(a,r=>r.over,'over'),candidate:metric(a,r=>binary(r.over,c.over.T,c.over.B),'over')},btts:{base:metric(a,r=>r.btts,'btts'),candidate:metric(a,r=>binary(r.btts,c.btts.T,c.btts.B),'btts')}}}
const action=process.argv[2];if(action==='train'){const a=collect('2024-25'),c=train(a);fs.writeFileSync(path.join(directory,'frozen-candidate.json'),JSON.stringify(c,null,2),{flag:'wx'});console.log(JSON.stringify({train:compare(a,c),c},null,2));}else if(action==='test'){const c=JSON.parse(fs.readFileSync(path.join(directory,'frozen-candidate.json')));for(const season of ['2025-26','2026-27']){const a=collect(season);console.log(JSON.stringify({season,result:compare(a,c),byLeague:Object.fromEntries(leagues.map(l=>[l,compare(a.filter(r=>r.league===l),c)]))}));}}else throw Error('train or test');
