'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{})});
 try{
  const page=await browser.newPage({viewport:{width:360,height:800},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const html=fs.readFileSync('index.html','utf8');
  await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html; charset=utf-8',body:html}):r.abort());
  await page.goto('https://dashboard.test/');page.setDefaultTimeout(5000);
  await page.locator('#goalPanel>summary').click();
  assert.match(await page.locator('#gmOutput').innerText(),/93,73%/);
  assert.equal(await page.locator('#gmLine option').count(),62);
  await page.locator('#gmOutput summary').filter({hasText:'по 100'}).click();
  await page.locator('#gmPrice').fill('1.10');
  assert.match((await page.locator('#gmProfit').textContent()).replace(/\s/g,''),/5040₽/);
  if(process.env.CAPTURE)await page.locator('#goalPanel').screenshot({path:'/tmp/panel.png'});
  await page.selectOption('#gmLine','H1.5');await page.selectOption('#gmPeriod','de.1');
  assert.match(await page.locator('#gmOutput').innerText(),/286 из 306/);
  const checks=await page.evaluate(()=>{
   const at=Date.now(),m={id:'108',start:Math.floor(at/1000)+7200,sport:'Футбол',sportKey:'football',league:'Англия. Премьер-лига',team1:'Alpha',team2:'Beta',status:'upcoming',feedAt:at,odds:{'ТБ(0,5)':1.05,'ТМ(0.5)':10,'П1':2.1,X:3.1,'П2':4.2},subs:[],score:'0 : 0'};
   const day=chatMatchDay(m);
   const past=Array.from({length:160},(_,i)=>({date:new Date(Date.parse(day)-(i+2)*86400000).toISOString().slice(0,10),team1:i%2?'Alpha':'Beta',team2:i%2?'Beta':'Alpha',score:{ft:[i%4,(i%7)%3]}}));
   const S={...chatModelBundle(past,['Alpha','Beta'],day,'en.1'),src:'openfootball',league:'en.1',day,matchNames:'Alpha|Beta',fetchedAt:at,fdWanted:false};
   chatOpenStats.set('108',S);matchById['108']=m;
   const local=chatLocal(m,[]);
   aiResults[m.id]={state:'done',mode:'chat',data:{...local.data,bets:[]},notes:[],at};
   const host=document.createElement('div');host.id='fixture';document.body.prepend(host);
   host.innerHTML=aiBox(m);
   const F=chatForecastDist(S,m,{rem:1});
   const rec=GoalPanel.snapshot(m,S,F,at);
   const r={marketV1:rec,at,ms:m.start,verifiedAt:at+86400000,score:[1,0],raw:chatJointThree(F.dist)};
   const j=GoalResearch.specs.findIndex(z=>z.id==='T0.5');
   const t=GoalPanel.paper([r,{...r,score:[0,0]},{...r,marketV1:{...rec,q:{}}},{...r,verifiedAt:at-1}],j);
   const stale=GoalPanel.quotes({...m,feedAt:at-100000},at);
   const live=GoalPanel.match({...m,status:'live'},local.data.goalGrid);
   const conflict=GoalPanel.quotes({...m,odds:{...m.odds,'ТБ(0.50)':1.30}},at);
   return [t.n,t.priced,Math.round(t.net),Object.keys(stale).length,live,conflict['ТБ(0.5)']??null];
  });
  assert.deepEqual(checks,[3,2,-95,0,'',null]);
  const box=page.locator('#fixture .gm-match');assert.match(await box.innerText(),/Математика матча/);
  await box.locator('summary').filter({hasText:'Общий тотал 0.5'}).first().click();
  assert.match(await box.innerText(),/ТБ\(0.5\)/);
  assert(await box.evaluate(e=>e.scrollWidth<=e.clientWidth));
  if(process.env.CAPTURE)await box.screenshot({path:'/tmp/match.png'});
  assert.deepEqual(errors,[]);console.log('Mobile main panel, research grid, live guards and mixed price coverage: OK');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
