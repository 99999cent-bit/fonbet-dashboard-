'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{})});
 try{
  const context=await browser.newContext({viewport:{width:360,height:800},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const html=fs.readFileSync('index.html','utf8'),origin='https://history.test';
  await context.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html; charset=utf-8',body:r.request().url().endsWith('/seed')?'<!doctype html><title>legacy</title>':html}):r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>{errors.push(String(e));console.error(e)});
  await page.goto(origin+'/seed');
  const legacy=await page.evaluate(()=>{
   const now=Date.now(),past=now-3*864e5,future=now+2*864e5,ps=[],es=[];
   function leg(eid,id,state,ms,note=''){
    const p={eid,pid:id,src:'express',mid:id,sk:'football',ms:Math.floor(ms/1000),at:past,t1:'Alpha '+id,t2:'Beta',league:'League',market:'П1',state,odd:2,stake:0,virtual:false,desc:'П1',risk:'low',final:state==='won'?'2:0':state==='lost'?'0:1':'',note,via:state==='won'||state==='lost'?'fonbet':'',resultVerified:state==='won'||state==='lost'};
    ps.push(p);return id;
   }
   function ticket(id,legs,stake=100){es.push({eid:id,at:past,legs,stake,total:Math.pow(2,legs.length)});}
   ticket('next',[leg('next','old','won',past),leg('next','future','unknown',future,'Матч исчез из ленты или счёт недоступен. Ожидается официальный результат Фонбета.')],250);
   ticket('partial',[leg('partial','pending','pending',future),'missing-leg'],300);
   ticket('lost',[leg('lost','loss','lost',past),leg('lost','future-loss','pending',future)],150);
   ticket('unknown',[leg('unknown','old-unknown','unknown',past)],200);
   ticket('cancel',[leg('cancel','cancel-leg','unknown',future,'Фонбет: матч отменён или не состоялся. Требуется проверка фактического расчёта.')]);
   ticket('deleted',[leg('deleted','deleted-leg','pending',future)]);
   leg('orphan','orphan-leg','pending',future);
   const ledger={'e:deleted':{deleted:true,at:now,batch:'fixture'},'p:deleted-leg':{deleted:true,at:now,batch:'fixture'}};
   for(const [k,v] of Object.entries({fb_preds:ps,fb_exps:es,fb_analyses:[],fb_track:{},fb_trash_state:ledger,fb_srchfix:1,fb_scout:{},fb_chat_study_v1:{}}))localStorage.setItem(k,JSON.stringify(v));
   // Real browser quota, not an artificial stub. The historical results are not discarded.
   let lo=0,hi=6*1024*1024;
   while(hi-lo>1){const n=Math.floor((lo+hi)/2);try{localStorage.setItem('fb_hist',JSON.stringify([{id:'archive',at:past,padding:'x'.repeat(n)}]));lo=n;}catch(e){hi=n;}}
   let full=false;try{localStorage.setItem('quota-probe','x'.repeat(4096));localStorage.removeItem('quota-probe');}catch(e){full=true;}
   return {full,bytes:localStorage.getItem('fb_hist').length,count:ps.length};
  });
  assert(legacy.full&&legacy.bytes>4*1024*1024,JSON.stringify(legacy));
  await page.goto(origin+'/');await page.waitForFunction(()=>durableReady&&activeExps().length===6);
  assert.deepEqual(await page.evaluate(()=>[!!durableDB,localStorage.getItem('fb_preds'),localStorage.getItem('fb_hist'),hist[0].padding.length>4*1024*1024,trashExps.length,preds.length+trashPreds.length]),[true,null,null,true,1,legacy.count]);
  await page.evaluate(()=>{currentStatusTab='history';Object.assign(HF,{per:'today',res:'lost',q:'nothing'});renderMatches();});
  const wait=page.locator('[data-hf-waiting]');
  assert.match(await wait.innerText(),/Все ожидающие \(3\)/);
  await wait.click();
  const keys=await page.locator('#matchesContainer .history-ticket').evaluateAll(xs=>xs.map(e=>[e.dataset.historyFold,e.dataset.outcome,e.querySelector('summary').innerText]));
  assert.deepEqual(keys.map(x=>x[0]).sort(),['ticket-e-next','ticket-e-orphan','ticket-e-partial']);
  assert(keys.every(x=>x[1]==='pending'));assert.match(keys.find(x=>x[0]==='ticket-e-next')[2],/250\s*₽/);
  assert.match(keys.find(x=>x[0]==='ticket-e-orphan')[2],/Полный состав и сумма не подтверждены/);
  const state=await page.evaluate(()=>{
    const e=exps.find(e=>e.eid==='next'),p=preds.find(p=>p.pid==='future');
    const pm=new Map(preds.map(p=>[p.pid,p])),d=new Date(p.ms*1000),day=ymd(d);
    Object.assign(HF,{per:'custom',from:day,to:day,res:'all',q:''});
    const h=histBody();return [p.state,expStatus(e,pm),expStatus(exps.find(x=>x.eid==='lost'),pm),expHistoryState(exps.find(x=>x.eid==='cancel'),pm),expStatus(exps.find(x=>x.eid==='unknown'),pm),h.includes('ticket-e-next'),expMult(exps.find(x=>x.eid==='orphan'),pm)];
  });
  assert.deepEqual(state,['unknown','pending','lost','cancelled','unknown',true,null]);
  // Update tracking without the event in a healthy feed: a game that hasn't started must not become unknown.
  assert.equal(await page.evaluate(()=>{const p=preds.find(p=>p.pid==='pending');track[p.mid]={a:0,b:0};settleMatch(p.mid,'gone');return p.state;}),'pending');
  // Durable transaction including amount, links, legacy trash, and original results.
  const saved=await page.evaluate(async()=>{
    const p={...preds.find(p=>p.pid==='pending'),pid:'new-leg',eid:'new-ticket',mid:'new',state:'pending'};
    preds.push(p);exps.push({eid:'new-ticket',at:Date.now(),legs:[p.pid],stake:777,total:2});
    const st=chatStudyState('openfootball');st.storageFixture='preserve';
    const ok=await saveStore(),studyOK=await chatStudySave(),data=backupSnapshot(false);
    return [ok,studyOK,JSON.parse(data.fb_exps).find(e=>e.eid==='new-ticket').stake,JSON.parse(data.fb_hist)[0].padding.length,JSON.parse(data.fb_chat_study_v1).openfootball.storageFixture,JSON.parse(data.fb_trash_state)['e:deleted'].deleted];
  });
  assert.deepEqual([saved[0],saved[1],saved[2],saved[4],saved[5]],[true,true,777,'preserve',true]);assert(saved[3]>4*1024*1024);
  await page.reload();await page.waitForFunction(()=>durableReady&&exps.some(e=>e.eid==='new-ticket'));
  assert.deepEqual(await page.evaluate(()=>[exps.find(e=>e.eid==='new-ticket').stake,preds.some(p=>p.pid==='new-leg'),chatStudy.openfootball?.storageFixture,trashExps.length]),[777,true,'preserve',1]);
  // Simulate a competing tab: transaction must fail as a whole; no partial tickets.
  const second=await context.newPage();await second.goto(origin+'/');await second.waitForFunction(()=>durableReady&&exps.some(e=>e.eid==='new-ticket'));
  assert.equal(await page.evaluate(async()=>{exps.find(e=>e.eid==='new-ticket').stake=888;return await saveStore();}),true);
  const conflict=await second.evaluate(async()=>{exps.find(e=>e.eid==='new-ticket').stake=999;preds.push({...preds[0],pid:'stale-only'});return await saveStore();});
  assert.equal(conflict,false);
  const actual=await second.evaluate(async()=>{const data=await durableReadAll(durableDB);return [JSON.parse(data.get('fb_exps')).find(e=>e.eid==='new-ticket').stake,JSON.parse(data.get('fb_preds')).some(p=>p.pid==='stale-only'),!$('storageWarning').hidden];});
  assert.deepEqual(actual,[888,false,true]);
  assert.deepEqual(errors,[]);
  console.log('History persistence: real localStorage quota, migration, pending and recovered express, backup, reload, atomic multi-tab conflict: OK');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
