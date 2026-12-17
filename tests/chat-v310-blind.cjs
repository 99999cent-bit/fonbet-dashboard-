/* Blind replay: no target or future score is passed to the predictor. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const s=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const cut=(a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);if(i<0||j<0)throw Error(a);return s.slice(i,j);};
const lib=new Function('setTimeout',cut('function chatOpenName(','function chatOpenSeason(')+cut('function chatPastRows(','function chatJointMarket(')+cut('/* Historical replay:','function chatProspectiveSample(')+'return {chatBlindDataset,chatBlindClean,chatBlindForecastOne,chatBlindForecasts,chatBlindReveal,chatBlindMetrics};')(setTimeout);

(async()=>{
 const team=['Alpha FC','Beta FC','Gamma FC','Delta FC','Epsilon FC','Zeta FC'],past=[];
 const row=(day,h,a,ft)=>({date:new Date(Date.UTC(2026,0,1+day)).toISOString().slice(0,10),team1:h,team2:a,score:ft?{ft}:null});
 for(let i=0;i<120;i++){let h=i%6,g=(h+1+Math.floor(i/6)%5)%6;past.push(row(i,h===g?team[0]:team[h],team[g],[i%4,(i+2)%3]));}
 const target=row(120,team[0],team[1],[2,1]),sameDay=row(120,team[2],team[3],[3,0]),later=row(121,team[0],team[4],[5,4]);
 const d=lib.chatBlindDataset(past,[target,sameDay,later],later.date);
 assert.equal(d.completed,3);
 assert.ok(d.schedule.every(x=>!Object.hasOwn(x,'score')));
 const x=d.schedule.find(x=>x.h===target.team1&&x.date===target.date);
 const p=lib.chatBlindForecastOne(d.history,x,'en.1');
 assert.ok(p.p,'sample predicted');
 assert.ok(!Object.hasOwn(p,'score'));
 assert.ok(Math.abs(p.p.reduce((a,b)=>a+b,0)-1)<1e-10);
 const changed=lib.chatBlindDataset(past,[{...target,score:{ft:[0,8]}},{...sameDay,score:{ft:[11,0]}},{...later,score:{ft:[1,1]}}],later.date);
 assert.deepEqual(lib.chatBlindForecastOne(changed.history,x,'en.1'),p,'same-day, target and future scores do not affect forecast');
 assert.deepEqual(lib.chatBlindForecastOne(past,x,'en.1'),p,'only strictly earlier rows needed');
 const out=await lib.chatBlindForecasts([x],d.history,'en.1');
 assert.deepEqual(JSON.parse(out.sealed),[p]);
 assert.ok(!Object.hasOwn(JSON.parse(out.sealed)[0],'score'));
 const reveal=lib.chatBlindReveal(out.sealed,d.truth),other=lib.chatBlindReveal(out.sealed,changed.truth);
 assert.deepEqual(reveal[0].score,[2,1]);assert.deepEqual(other[0].score,[0,8]);
 assert.deepEqual(reveal[0].p,other[0].p);assert.equal(out.sealed,JSON.stringify([p]));
 assert.equal(lib.chatBlindMetrics(reveal).n,1);
 assert.equal(lib.chatBlindMetrics([]).hit,null);
 assert.equal(lib.chatBlindReveal(out.sealed,new Map()).length,0);
 assert.equal(lib.chatBlindClean([target,target]).length,1);
 assert.equal(lib.chatBlindClean([target,{...target,score:{ft:[0,8]}}]).length,0);
 assert.equal(lib.chatBlindClean([target,{...target,score:null}]).length,1);
 assert.equal(lib.chatBlindDataset([], [row(1,team[0],team[1],null)],later.date).schedule.length,0);
 await assert.rejects(lib.chatBlindForecasts([x],d.history,'en.1',()=>{},()=>true),/Отменено/);
 console.log('PASS Chat V3.10 historical replay isolation, score reveal, archive conflicts, metrics and cancel');
})().catch(e=>{console.error(e);process.exitCode=1;});
