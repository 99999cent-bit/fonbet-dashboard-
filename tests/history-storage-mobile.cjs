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
  await second.close();
  // Actual confirmation path. Fail the main IndexedDB transaction AFTER the synchronous reserve is written.
  const failed=await page.evaluate(async()=>{
    await durableTail;
    const at=Date.now(),legs=[1,2].map((n)=>{
      const m={id:'reserve-match-'+n,start:Math.floor(at/1000)+86400,sport:'Футбол',sportKey:'football',sportIcon:'⚽',league:'League',team1:'Reserve '+n,team2:'Beta '+n,status:'upcoming',feedAt:at,odds:{'П1':n===1?2:1.75},subs:[],score:'0:0'};
      matchById[m.id]=m;return {id:m.id,market:'П1',title:m.team1+' — '+m.team2,odd:m.odds['П1'],risk:'low',desc:'П1',reason:'Fixture',p:.6,snapshot:{large:'large original evidence'}};
    });
    expResult={state:'done',kind:'express',at,legs,total:3.5,mode:'chat',saved:null,summary:'Fixture'};
    stakeDraft['exp:new']='540';renderExpressResult(false);await saveExpDraft();
    durableTransaction=()=>Promise.reject(Error('Simulated abrupt browser write failure'));
    await confirmExpress();await durableTail;
    const e=exps.find(e=>e.eid===expResult.saved),r=reserveParse(localStorage.getItem(reserveKey(e.eid)),reserveKey(e.eid)),primary=await durableReadAll(durableDB);
    return {id:e.eid,stake:r.e.stake,total:r.e.total,count:r.p.length,stillMissing:!JSON.parse(primary.get('fb_exps')).some(x=>x.eid===e.eid),reserveOnly:expResult.reserveOnly,label:$('exResult').innerText,hasSnapshot:!!r.p[0].snapshot};
  });
  assert.equal(failed.stake,540);assert.equal(failed.total,3.5);assert.equal(failed.count,2);assert(failed.stillMissing&&failed.reserveOnly&&!failed.hasSnapshot);
  assert.match(failed.label,/Сохранён в резервном журнале/);
  // Close the entire tab, not just rerender. History must recover the real saved amount and both IDs.
  await page.close();
  const recovered=await context.newPage();recovered.on('pageerror',e=>{errors.push(String(e));console.error(e)});await recovered.goto(origin+'/');
  await recovered.waitForFunction(id=>durableReady&&exps.some(e=>e.eid===id),failed.id);
  const check=await recovered.evaluate(async id=>{
    await durableTail;const e=exps.find(x=>x.eid===id),pm=new Map(preds.map(p=>[p.pid,p])),db=await durableReadAll(durableDB);
    return [e.stake,e.total,e.legs.length,expHistoryState(e,pm),reserveRecovered,JSON.parse(db.get('fb_exps')).filter(x=>x.eid===id).length,expResult?.saved,trashExps.length];
  },failed.id);
  assert.deepEqual(check,[540,3.5,2,'pending',1,1,failed.id,1]);
  // Old tab wrote a different localStorage copy after migration: preserve both, merge missing ids,
  // keep active learning journal unchanged and archive the conflicting original values.
  await recovered.evaluate(()=>{
    const p={...preds.find(x=>x.src==='express'),pid:'legacy-extra-leg',eid:'legacy-extra',mid:'legacy-extra',state:'pending',final:'',note:''};
    localStorage.setItem('fb_preds',JSON.stringify([p]));
    localStorage.setItem('fb_exps',JSON.stringify([{eid:'legacy-extra',at:Date.now(),legs:[p.pid],stake:321,total:2}]));
    localStorage.setItem('fb_chat_study_v1',JSON.stringify({openfootball:{version:1,model:CHAT_LEARN_MODEL,rows:[],storageFixture:'old-twin'}}));
  });
  await recovered.reload();await recovered.waitForFunction(()=>durableReady&&exps.some(e=>e.eid==='legacy-extra'));
  const merged=await recovered.evaluate(async id=>{
    await durableTail;const db=await durableReadAll(durableDB);return [exps.find(e=>e.eid==='legacy-extra').stake,exps.some(e=>e.eid===id),trashExps.length,chatStudy.openfootball.storageFixture,[...db.keys()].some(k=>String(k).startsWith('recovery:')),localStorage.getItem('fb_exps')];
  },failed.id);
  assert.deepEqual(merged,[321,true,1,'preserve',true,null]);
  // An old migration conflict snapshot can still contain a ticket missing from
  // every current list. Recover actual saved IDs/legs; respect trash tombstones.
  await recovered.evaluate(async()=>{
    await durableTail;
    const at=Date.now()-864e5,ps=['archive-live','archive-trash'].map((eid,i)=>({...preds.find(p=>p.src==='express'),pid:eid+'-leg',eid,mid:eid,at,state:'pending',final:'',note:''}));
    const es=ps.map((p,i)=>({eid:p.eid,at,legs:[p.pid],stake:411+i,total:2}));
    const t={'e:archive-trash':{deleted:true,at:Date.now(),batch:'historic'},'p:archive-trash-leg':{deleted:true,at:Date.now(),batch:'historic'}};
    const conflicts=Object.fromEntries(Object.entries({fb_preds:ps,fb_exps:es,fb_trash_state:t}).map(([k,v])=>[k,{base:JSON.stringify(v),legacy:k==='fb_trash_state'?'{}':'[]'}]));
    if(exps.some(e=>e.eid==='archive-live'))throw Error('fixture unexpectedly present');
    await durableWrite([['recovery:archive-fixture',JSON.stringify({at,conflicts})]]);
  });
  await recovered.reload();await recovered.waitForFunction(()=>durableReady&&exps.some(e=>e.eid==='archive-live'));
  assert.deepEqual(await recovered.evaluate(async()=>{await durableTail;return [archiveRecovered,exps.find(e=>e.eid==='archive-live').stake,trashExps.find(e=>e.eid==='archive-trash').stake,activeExps().some(e=>e.eid==='archive-trash')];}),[2,411,412,false]);
  // The new receipt is independent of BOTH the large main-history write and
  // localStorage. Simulate a full reserve, a competing/failed history write,
  // and a tab close; recover the exact ticket on the next launch.
  const receiptOnly=await recovered.evaluate(async()=>{
    await durableTail;
    const at=Date.now(),legs=[1,2].map(n=>{
      const m={id:'receipt-match-'+n,start:Math.floor(at/1000)+86400,sport:'Футбол',sportKey:'football',sportIcon:'⚽',league:'League',team1:'Receipt '+n,team2:'Beta '+n,status:'upcoming',feedAt:at,odds:{'П1':n===1?2:1.75},subs:[],score:'0:0'};
      matchById[m.id]=m;return {id:m.id,market:'П1',title:m.team1+' — '+m.team2,odd:m.odds['П1'],risk:'low',desc:'П1',reason:'Fixture',p:.6};
    });
    expResult={state:'done',kind:'express',at,legs,total:3.5,mode:'chat',saved:null,summary:'Receipt fixture'};
    stakeDraft['exp:new']='680';renderExpressResult(false);await saveExpDraft();
    reserveWriteRecord=()=>false;durableTransaction=()=>Promise.reject(Error('Simulated competing tab'));
    await confirmExpress();await durableTail;
    const id=expResult.saved,stored=await durableReadAll(durableDB),r=readExpressReceipts(stored).records.find(x=>x.e.eid===id);
    return {id,main:JSON.parse(stored.get('fb_exps')).some(e=>e.eid===id),local:localStorage.getItem(reserveKey(id)),stake:r.e.stake,legs:r.p.length,reserveOnly:expResult.reserveOnly,label:$('exResult').innerText};
  });
  assert.equal(receiptOnly.main,false);assert.equal(receiptOnly.local,null);assert.equal(receiptOnly.stake,680);assert.equal(receiptOnly.legs,2);assert(receiptOnly.reserveOnly);assert.match(receiptOnly.label,/Сохранён в резервном журнале/);
  await recovered.close();
  const last=await context.newPage();last.on('pageerror',e=>{errors.push(String(e));console.error(e)});await last.goto(origin+'/');
  await last.waitForFunction(id=>durableReady&&exps.some(e=>e.eid===id),receiptOnly.id);
  assert.deepEqual(await last.evaluate(async id=>{await durableTail;const db=await durableReadAll(durableDB),r=exps.find(e=>e.eid===id);return [receiptRecovered,r.stake,r.legs.length,JSON.parse(db.get('fb_exps')).filter(e=>e.eid===id).length,trashExps.some(e=>e.eid==='archive-trash')];},receiptOnly.id),[1,680,2,1,true]);
  // The secondary cache must not bring back localStorage exhaustion.
  assert.equal(await last.evaluate(()=>{
    const all=trashAll(),base=reserveBatch(all,trashState)[0],r={...base,e:{...base.e,eid:'budget-only'},p:base.p.map(p=>({...p,eid:'budget-only'}))};
    const ok=reserveWriteRecord(r,{used:RESERVE_BUDGET});return !ok&&localStorage.getItem(reserveKey('budget-only'))===null;
  }),true);
  await last.evaluate(()=>{currentStatusTab='history';Object.assign(HF,{per:'today',res:'pending',q:'not-present'});renderMatches();});
  await last.locator('[data-hf-all-express]').click();
  assert.deepEqual(await last.evaluate(()=>[HF.per,HF.res,HF.q]),['all','all','']);
  await last.locator('[data-express-storage]').click();
  await last.locator('#hBody [role="status"]').filter({hasText:'Основная база:'}).waitFor();
  const diag=await last.locator('#hBody [role="status"]').innerText();assert.match(diag,/резервный журнал:/);assert.match(diag,/независимые квитанции:/);assert.match(diag,/Вчера, .*по дате создания/);
  const download=last.waitForEvent('download');await last.locator('[data-express-export]').click();const file=await download,out=JSON.parse(fs.readFileSync(await file.path(),'utf8'));
  assert.equal(out.keys,false);assert(out.expressRecovery.dates);assert.deepEqual(Object.keys(out.data).sort(),['fb_exps','fb_preds','fb_trash_state']);
  assert(JSON.parse(out.data.fb_exps).some(e=>e.eid===receiptOnly.id&&e.stake===680));assert(JSON.parse(out.data.fb_trash_state)['e:archive-trash'].deleted);
  // A genuinely saved old draft must not vanish just because it is over six hours old.
  await last.evaluate(async()=>{const p=preds.find(p=>p.eid==='archive-live');expResult={state:'done',kind:'express',at:Date.now()-24*3600e3,legs:[{id:p.mid,title:'Old draft',market:p.market,odd:2,risk:'low',desc:'Draft',reason:'Fixture'}],total:2,mode:'chat',saved:null};await saveExpDraft();});
  await last.reload();await last.waitForFunction(()=>durableReady&&expResult?.state==='done'&&expResult.legs[0]?.title==='Old draft');
  assert.equal(await last.evaluate(()=>!!expResult.saved),false);
  assert.deepEqual(errors,[]);
  console.log('History persistence: quota, migration, pending, tab close, atomic conflict, independent receipt, archived-copy recovery, old draft, diagnostic dates and portable express export: OK');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
