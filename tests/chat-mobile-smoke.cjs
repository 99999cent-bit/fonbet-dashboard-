/* Run with: npm install --no-save playwright && npx playwright install chromium && node tests/chat-mobile-smoke.cjs */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.join(__dirname,'..'),bridge=fs.readFileSync(path.join(root,'chat-bridge.user.js'),'utf8'),index=fs.readFileSync(path.join(root,'index.html'),'utf8');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
 const context=await browser.newContext({viewport:{width:412,height:915},deviceScaleFactor:2,isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{const original=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){return original.call(this,{...options,mode:'open'});};window.GM_getValue=()=>null;window.GM_setValue=()=>{};window.GM_deleteValue=()=>{};window.testClicks=0;document.addEventListener('click',()=>window.testClicks++,true);});
 const fixture='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:16px sans-serif}section{margin:18px 0;padding:12px}button{padding:10px}</style><h1>Alpha</h1><h2>Beta</h2><section><h3>Тотал угловых</h3><div><button>Больше 2.5 1.90</button></div></section><section id="goal"><h3>Тотал (основное время)</h3><div><button id="pick" data-event-id="123" data-factor-id="456" data-line="2.5">Больше 2.5 1.90</button><button>Меньше 2.5 1.90</button></div></section><section><h3>Исход (основное время)</h3><div><button>1 2.00</button></div></section>';
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.hostname==='fon.bet'&&route.request().isNavigationRequest())return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:fixture});
  if(u.hostname==='99999cent-bit.github.io'&&route.request().isNavigationRequest())return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:index});
  if(u.hostname==='relay.example'&&u.pathname==='/api/openai/models'){
    if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'https://99999cent-bit.github.io','Access-Control-Allow-Headers':'Authorization','Access-Control-Allow-Methods':'GET, OPTIONS'}});
    assert.equal(route.request().headers().authorization,'Bearer '+'r'.repeat(40));
    return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'https://99999cent-bit.github.io','Access-Control-Allow-Headers':'Authorization','Access-Control-Allow-Methods':'GET, OPTIONS'},body:JSON.stringify({data:[{id:'gpt-6.1-terra'},{id:'gpt-6.2-sol'}]})});
  }
  return route.fulfill({status:200,contentType:'application/json',body:'{}'});
 });
 const payload={v:1,mid:'123',eid:'123',at:Date.now(),t1:'Alpha',t2:'Beta',market:'ТБ(2.5)',period:'',description:'Больше 2.5',condition:'',odd:1.9,factor:'456',line:'2.5'};
 await page.goto('https://fon.bet/sports/football/123#chatbridge='+encodeURIComponent(JSON.stringify(payload)));
 await page.addScriptTag({content:bridge});
 const overlay=page.locator('[data-chat-bridge-outline]');
 const green=overlay.locator('.frame:not(.uncertain)'),cell=overlay.locator('.cell');
 await green.waitFor({state:'visible',timeout:6000});await cell.waitFor({state:'visible',timeout:6000});
 assert.equal(await overlay.locator('.heading-mark.other').count(),0,'unrelated sections not highlighted');
 const targetRect=await page.locator('#pick').boundingBox(),cellRect=await cell.boundingBox();
 assert.ok(targetRect&&cellRect&&Math.abs(targetRect.x-cellRect.x)<8,'yellow highlight follows exact button');
 assert.equal(await page.evaluate(()=>window.testClicks),0,'never clicked a market');
 await page.locator('#pick').evaluate(e=>e.textContent='Больше 2.5 1.95');
 await page.locator('[data-chat-bridge] .guide').waitFor({state:'visible'});
 await page.waitForFunction(()=>document.querySelector('[data-chat-bridge]').shadowRoot.querySelector('.guide').textContent.includes('коэффициент изменился'));
 await cell.waitFor({state:'visible',timeout:6000});
 await page.locator('#pick').evaluate(e=>e.textContent='Больше 2.5 1.90');
 await cell.waitFor({state:'visible',timeout:6000});
 await page.locator('#pick').evaluate(e=>e.disabled=true);
 await cell.waitFor({state:'hidden',timeout:4000});
 await page.locator('#pick').evaluate(e=>e.disabled=false);
 await cell.waitFor({state:'visible',timeout:6000});
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
 await cell.waitFor({state:'hidden',timeout:4000});
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
 await cell.waitFor({state:'visible',timeout:6000});
 await page.locator('#goal').evaluate(e=>e.remove());
 await green.waitFor({state:'hidden',timeout:6000});await cell.waitFor({state:'hidden',timeout:6000});
 assert.equal(await page.evaluate(()=>window.testClicks),0,'never clicked after DOM changes');
 await page.evaluate(()=>{history.pushState({},'', '/sports/football/999');window.dispatchEvent(new PopStateEvent('popstate'));});
 await overlay.waitFor({state:'hidden',timeout:4000});
 console.log('PASS mobile Bridge goal vs corners, exact outcome, coefficient change, removed section, no click');
 // The screenshot layout: generic goal-total heading, separate team and line
 // selectors, plus plain More/Less cells. No factor IDs on the bookmaker DOM.
 const splitFixture=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
 <style>body{font:16px sans-serif;margin:8px}section{margin:12px 0;padding:8px;border:1px solid #ddd}
 .row{display:flex;gap:4px}.row>div,.row>button{padding:9px;flex:1;background:#eee;color:#666;text-align:center;border:1px solid transparent}
 .teams .chosen{color:#002a78;background:#fff}.lines .chosen{border:1px solid #002a78;background:#fff}
 .tabs .chosen{border-bottom:3px solid #119b4d;color:#222}.odds>div{color:#222}</style>
 <h1>Лидс</h1><h2>Эвертон</h2>
 <div class="row tabs"><div id="popular" class="chosen">Популярное</div><div id="matchTab">Матч</div><div id="half">1-й тайм</div></div>
 <section><h3>Исход матча (основное время)</h3><div>1 1.80</div></section>
 <section><h3>Индивидуальные тоталы угловых</h3><div>Меньше 2.30</div></section>
 <section id="individual"><h3>Индивидуальные тоталы голов</h3>
 <div class="row teams"><div id="leeds" class="chosen">Лидс</div><div id="everton">Эвертон</div></div>
 <div class="row lines"><div id="line05">0.5</div><div id="line1">1</div><div id="line15" class="chosen">1.5</div><div id="line2">2</div></div>
 <div class="row odds"><div id="over"><span>Больше</span> <span>2.30</span></div><div id="under"><span>Меньше</span> <span>2.30</span></div></div></section>
 <section><h3>Исход и статистика</h3><div>Меньше 2.30</div></section>
 <script>document.querySelectorAll('.teams,.lines,.tabs').forEach(row=>row.addEventListener('click',e=>{const el=e.target.closest('.row>div');if(!el)return;row.querySelectorAll('.chosen').forEach(x=>x.classList.remove('chosen'));el.classList.add('chosen');}));</script>`;
 let split={...payload,at:Date.now(),t1:'Лидс',t2:'Эвертон',market:'ИТ2М(0.5)',description:'Эвертон: забьёт меньше 0.5',odd:2.3,factor:'891',line:'0.5'};
 await page.route('https://fon.bet/sports/football/123',route=>route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:splitFixture}));
 await page.goto('https://fon.bet/sports/football/123#chatbridge='+encodeURIComponent(JSON.stringify(split)));
 await page.addScriptTag({content:bridge});
 const step=async(type,id)=>{
   const marked=overlay.locator('.cell[data-step="'+type+'"]');
   await marked.waitFor({state:'visible',timeout:6000});
   await page.waitForFunction(({type,id})=>{const m=document.querySelector('[data-chat-bridge-outline]').shadowRoot.querySelector('.cell');const a=m.getBoundingClientRect(),b=document.getElementById(id).getBoundingClientRect();return !m.hidden&&m.dataset.step===type&&Math.abs(a.x-Math.max(2,b.x-3))<5&&Math.abs(a.y-Math.max(2,b.y-3))<5;},{type,id});
 };
 await step('tab','matchTab');
 assert.equal(await page.evaluate(()=>window.testClicks),0,'never navigates automatically');
 await page.locator('#matchTab').click();
 await step('team','everton');
 await page.locator('#everton').click();
 await step('line','line05');
 await page.locator('#line05').click();
 await step('outcome','under');
 assert.equal(await page.evaluate(()=>window.testClicks),3,'only manual navigation actions');
 assert.equal(await overlay.locator('.heading-mark.other').count(),0);
 await page.locator('#under span').last().evaluate(e=>e.textContent='2.45');
 await step('outcome','under');
 await page.waitForFunction(()=>document.querySelector('[data-chat-bridge]').shadowRoot.querySelector('.guide').textContent.includes('коэффициент изменился'));
 await page.locator('#line15').click();await step('line','line05');
 await page.locator('#line05').click();await step('outcome','under');
 await page.locator('#under').evaluate(e=>e.setAttribute('aria-disabled','true'));
 await cell.waitFor({state:'hidden',timeout:6000});
 await page.locator('#under').evaluate(e=>e.removeAttribute('aria-disabled'));await step('outcome','under');
 await page.locator('#leeds').click();await step('team','everton');
 await page.locator('#half').click();await step('tab','matchTab');
 assert.equal(await page.evaluate(()=>window.testClicks),7,'no automatic outcome click');
 console.log('PASS mobile Bridge split controls, CSS-selected team/line/tab, same-price sides, changed odds, disabled cell and wrong period');
 await page.goto('https://99999cent-bit.github.io/fonbet-dashboard-/?test=1',{waitUntil:'domcontentloaded'});
 await page.locator('.logo').waitFor({state:'visible',timeout:6000});
 assert.match(await page.locator('.logo').textContent(),/V3\.21/);
 await page.evaluate(()=>document.getElementById('chatDiagButton').click());
 await page.waitForFunction(()=>document.getElementById('chatDiagStatus').textContent.includes('ключ не задан'),{timeout:10000});
 assert.match(await page.locator('#chatDiagStatus').textContent(),/нет подтверждённого доступа/);
 const values=await page.evaluate(()=>({xg:typeof chatApiXg==='function',prospective:typeof chatProspectiveSample==='function',age:typeof chatDataAge==='function',adaptive:typeof chatAdaptiveAdvance==='function',meta:typeof chatMetaPredict==='function'}));
 assert.deepEqual(values,{xg:true,prospective:true,age:true,adaptive:true,meta:true});
 console.log('PASS mobile dashboard loads V3.21 and analytics functions');
 await page.locator('#aiProvMain').selectOption('chat');
 await page.locator('#chatPartnerMain').waitFor({state:'visible'});
 assert.equal(await page.locator('#chatPartnerMain').inputValue(),'off');
 assert.equal(await page.locator('#modelSelect').isDisabled(),true);
 for(const p of ['deepseek','gemini','qwen','claude','openai']){
   await page.locator('#chatPartnerMain').selectOption(p);
   await page.waitForFunction(p=>document.getElementById('chatPartner').value===p,p);
   assert.match(await page.locator('#keyStatus').textContent(),/автономный Chat/);
 }
 await page.locator('#btnGear').click();
 await page.locator('details[data-prov="openai"]').evaluate(e=>e.open=true);
 await page.locator('#openaiRelayUrl').fill('https://relay.example');
 await page.locator('#openaiRelayToken').fill('r'.repeat(40));
 await page.locator('[data-kact="relaycheck"]').click();
 await page.waitForFunction(()=>document.getElementById('keyStatus').textContent.includes('доступно моделей: 2'));
 await page.locator('#btnCloseSettings').click();
 await page.locator('#modelSelect').selectOption('gpt-6.2-sol');
 assert.equal(await page.evaluate(()=>aiCfg.model.openai),'gpt-6.2-sol');
 assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('r'.repeat(40))),false);
 await page.locator('#chatPartnerMain').selectOption('claude');
 await page.locator('#chatPartnerMain').selectOption('openai');
 await page.waitForFunction(()=>document.getElementById('keyStatus').textContent.includes('доступно моделей: 2'));
 assert.equal(await page.locator('#modelSelect').inputValue(),'gpt-6.2-sol');
 await page.locator('#chatDepthMain').selectOption('deep');
 assert.equal(await page.evaluate(()=>aiCfg.chatDepth),'deep');
 assert.equal(await page.locator('#chatDepth').inputValue(),'deep');
 await page.locator('#chatStrongModel').click();
 assert.equal(await page.locator('#modelSelect').inputValue(),'gpt-6.2-sol');
 await page.locator('#chatDepthMain').selectOption('standard');
 await page.locator('#chatPartnerMain').selectOption('off');
 assert.equal(await page.locator('#modelSelect').isDisabled(),true);
 console.log('PASS mobile hybrid choice, autonomous fallback, relay model selection and retention');
 const shared=await page.evaluate(()=>{
   setRiskSel(['low','medium','high']);
   document.querySelector('#expressPanel [data-risk="high"]').click();
   document.querySelector('#scanFilters [data-scan-risk="medium"]').click();
   const active=q=>Array.from(document.querySelectorAll(q)).filter(b=>b.classList.contains('active')).map(b=>b.dataset.risk||b.dataset.scanRisk);
   const v={single:getRiskSel(),scan:readScan().risks,express:active('#expressPanel [data-risk]'),common:active('#scanFilters [data-scan-risk]'),stored:JSON.parse(localStorage.getItem('fb_risk_sel'))};
   setRiskSel(['low','medium','high']);return v;
 });
 assert.deepEqual(shared,{single:['low'],scan:['low'],express:['low'],common:['low'],stored:['low']});
 console.log('PASS synchronized risk filters on mobile');

 await page.evaluate(()=>{document.getElementById('statsBar').open=true;renderStats();});
 const blind=page.locator('#chatBlindHost');
 await blind.waitFor({state:'visible',timeout:6000});
 assert.match(await page.locator('#predictionReport').textContent(),/Автоматическое обучение Chat/);
 assert.match(await page.locator('#predictionReport').textContent(),/Автопроверка на вашем устройстве/);
 const learn=await page.evaluate(()=>({engine:typeof chatLocalEngine.advance==='function',n:chatStudyRows().length}));assert.deepEqual(learn,{engine:true,n:0});
 await page.evaluate(()=>{
  chatBlindState.run={sealed:JSON.stringify([{key:'fixture',date:'2026-09-01',h:'Alpha',a:'Beta',p:[.6,.2,.2],base:[.4,.3,.3],mode:[1,0],over:.4,btts:.3}]),truth:new Map([['fixture',[4,3]]]),league:'en.1',season:'2026-27',last:'2026-09-01',scheduled:1,completed:1,skipped:{insufficient:0,stale:0}};
  chatBlindState.phase='sealed';chatBlindPaint();
 });
 assert.match(await blind.textContent(),/Факт скрыт/);
 assert.doesNotMatch(await blind.textContent(),/Факт 4:3/);
 await blind.locator('[data-blind="reveal"]').click();
 assert.match(await blind.textContent(),/Факт 4:3/);
 assert.match(await blind.textContent(),/Проверено 1 матчей/);
 assert.match(await blind.textContent(),/П1 60%/);
 console.log('PASS mobile blind replay hides scores until reveal, preserves predicted probability');
 // Saved express: each pending leg must carry its own event, market, period
 // and original quote; the parent express may already be lost.
 await page.evaluate(()=>{
   paused=true;clearTimeout(pollTimer);localStorage.setItem('fb_bridge_enabled','1');
   const now=Date.now(),start=Math.floor(now/1000)+3600;
   const mk=(id,t1,t2,odds,subs=[],factors={})=>({id,seg:'100',alias:'football',sportKey:'football',sport:'Футбол',sportIcon:'⚽',league:'Fixture',team1:t1,team2:t2,start,status:'upcoming',score:'0:0',blocked:false,odds,subs,bridgeFactors:factors});
   matchById['901']=mk('901','Alpha','Beta',{'ИТ2М(0.5)':2.45},[],{'ИТ2М(0.5)':[ {factor:'71',line:'0.5',odd:2.45} ]});
   matchById['902']=mk('902','Gamma','Delta',{'П1':2},[{id:'920',name:'1-й тайм',odds:{'ТБ(0.5)':1.65},bridgeFactors:{'ТБ(0.5)':[ {factor:'72',line:'0.5',odd:1.65} ]}}]);
   const leg=(id,mid,t1,t2,market,sub,odd,state='pending')=>({pid:id,eid:'express-bridge-fixture',src:'express',mid,t1,t2,sk:'football',seg:'100',alias:'football',league:'Fixture',ms:start,at:now,market,sub,odd,risk:'low',desc:market,state,final:state==='lost'?'0:1':''});
   const ps=[leg('leg-alpha','901','Alpha','Beta','ИТ2М(0.5)','',2.30),leg('leg-gamma','902','Gamma','Delta','ТБ(0.5)','1-й тайм',1.60),leg('leg-result','903','Old','Match','П1','',2,'lost'),leg('leg-offline','904','Other','Match','П1','',2)];
   preds.push(...ps);exps.push({eid:'express-bridge-fixture',at:now,legs:ps.map(p=>p.pid),stake:100,total:ps.reduce((a,p)=>a*p.odd,1)});
   Object.assign(HF,{per:'all',res:'all',q:''});currentStatusTab='history';historyPanelOpen.add('ticket-e-express-bridge-fixture');renderMatches();
   window.handoffs=[];window.clears=0;document.addEventListener('chatbridge:handoff',e=>window.handoffs.push(JSON.parse(e.detail)));document.addEventListener('chatbridge:clear',()=>window.clears++);
   // Inspect the actual delegated click and hyperlink without opening the real site.
   document.addEventListener('click',e=>{if(e.target.closest('a[data-pick-pid]'))e.preventDefault();},true);
   window.beforeExpress=JSON.stringify({p:ps,e:exps.find(x=>x.eid==='express-bridge-fixture')});
 });
 const ticket=page.locator('[data-history-fold="ticket-e-express-bridge-fixture"]');
 if(!await ticket.evaluate(e=>e.open))await ticket.locator(':scope > summary').click();
 const first=ticket.locator('[data-pick-pid="leg-alpha"]'),second=ticket.locator('[data-pick-pid="leg-gamma"]'),missing=ticket.locator('[data-pick-pid="leg-offline"]');
 await first.waitFor({state:'visible'});await second.waitFor({state:'visible'});
 assert.match(await first.textContent(),/Chat Bridge/);assert.match(await second.textContent(),/Chat Bridge/);
 assert.equal(await ticket.locator('[data-pick-pid="leg-result"]').count(),0);
 await first.click();await second.click();
 let calls=await page.evaluate(()=>window.handoffs);assert.equal(calls.length,2);
 assert.deepEqual(calls.map(x=>[x.mid,x.eid,x.market,x.period,x.factor,x.line,x.odd]),[['901','901','ИТ2М(0.5)','','71','0.5',2.3],['902','920','ТБ(0.5)','1-й тайм','72','0.5',1.6]]);
 assert.equal(new URL(await first.getAttribute('href')).pathname,'/sports/football/100/901');
 assert.equal(new URL(await second.getAttribute('href')).pathname,'/sports/football/100/902');
 assert.match(await missing.textContent(),/рынок недоступен/);
 await missing.click();assert.equal(await page.evaluate(()=>window.clears),1);
 assert.equal(new URL(await missing.getAttribute('href')).hash,'');
 // Recheck at tap: a vanished market or mismatched participant must not send
 // a stale handoff, even if the old link is still displayed.
 await page.evaluate(()=>{matchById['901'].odds={};});await first.click();
 assert.equal(await page.evaluate(()=>window.clears),2);
 assert.equal(new URL(await first.getAttribute('href')).hash,'');
 await page.evaluate(()=>{matchById['902'].team2='Wrong team';});await second.click();
 assert.equal(await page.evaluate(()=>window.clears),3);
 assert.equal(await page.evaluate(()=>window.handoffs.length),2);
 assert.equal(await page.evaluate(()=>JSON.stringify({p:preds.filter(p=>p.eid==='express-bridge-fixture'),e:exps.find(e=>e.eid==='express-bridge-fixture')})===window.beforeExpress),true);
 console.log('PASS saved express individual Bridge links including pending legs of a lost ticket, exact period, immutable price, stale and offline safety');
 // Manual record form and history: no prediction, no paid provider, no coupon.
 await page.evaluate(()=>{
   const now=Date.now(),start=Math.floor(now/1000)-7200;
   matchById['905']={id:'905',seg:'100',alias:'football',sportKey:'football',sport:'Футбол',sportIcon:'⚽',sportCategory:'футбол',league:'Fixture',team1:'Manual A',team2:'Manual B',start,status:'live',score:'0:0',scoreKnown:true,feedAt:now,timerAt:now,timerSeconds:300,timerDir:0,blocked:false,odds:{'П1':2,'X':3.5,'П2':4,'1X':1.2,'12':1.3,'X2':1.9,'ТБ(2.5)':1.8,'ТМ(2.5)':2.05,'ТБ(0.5)':1.1,'Ф1(-1.5)':3,'Ф2(+1.5)':1.4,'ИТ1Б(0.5)':1.5,'ИТ1М(0.5)':2.8,'ИТ2М(1.5)':1.7,'ОЗ да':1.9,'ОЗ нет':1.9,'неизвестный':2},oddsDir:{},prim:[],extra:[{label:'#999',v:2}],subs:[{id:'950',name:'1-й тайм',score:'0:0',odds:{'ТМ(0.5)':2.2},extra:[],bridgeFactors:{'ТМ(0.5)':[ {factor:'81',line:'0.5',odd:2.2} ]}},{id:'951',name:'Угловые',score:'0:0',odds:{'ТБ(8.5)':1.9,'ТМ(8.5)':1.9},extra:[]},{id:'952',name:'2-й тайм',blocked:true,odds:{'П1':2},extra:[]}],bridgeFactors:{'П1':[ {factor:'80',line:null,odd:2} ]}};
   openMatchModal('905');
 });
 const entry=page.locator('#matchModalBody .manual-entry');
 await entry.locator('summary').click();
 const form=entry.locator('[data-manual-form]'),amount=form.locator('[data-manual-amount]'),save=form.locator('[data-cact="manualsave"]');
 const pick=(period,key)=>form.locator('[data-manual-pick='+JSON.stringify(JSON.stringify([period,key]))+']');
 const choose=(period,key)=>form.locator('[data-manual-pick]').evaluateAll((els,v)=>{const a=els.filter(e=>e.dataset.manualPick===v);return a.length;},JSON.stringify([period,key]));
 await form.waitFor();assert.equal(await amount.inputValue(),'500');assert.equal(await save.isDisabled(),true);
 assert.equal(await form.locator('select').count(),0,'no market dropdown');
 assert.equal(await form.locator('[data-manual-pick]').count(),16,'all supported match outcomes shown, unsupported omitted');
 assert.equal(await form.locator('[data-manual-period="2-й тайм"]').count(),0,'blocked period omitted');
 assert.equal(await form.locator('[data-manual-category]').count(),7);
 await form.locator('[data-manual-category="total"]').click();
 assert.equal(await form.locator('[data-manual-pick]').count(),3);
 assert.deepEqual(await form.locator('.manual-market-line').allTextContents(),['0.5','2.5']);
 assert.equal(await choose('','ТМ(2.5)'),1);
 await form.locator('[data-manual-category="handicap"]').click();
 assert.equal(await form.locator('.manual-market-row').count(),1,'opposite handicap signs share a row');
 assert.match(await form.locator('.manual-market-row').innerText(),/П1 -1.5/);
 assert.match(await form.locator('.manual-market-row').innerText(),/П2 \+1.5/);
 await form.locator('[data-manual-category="team"]').click();
 assert.deepEqual(await form.locator('h4').allTextContents(),['Инд. тотал — Manual A','Инд. тотал — Manual B']);
 await form.locator('[data-manual-period="Угловые"]').click();
 assert.equal(await form.locator('[data-manual-pick]').count(),2);
 assert.equal(await choose('Угловые','ТБ(8.5)'),1);
 await form.locator('[data-manual-period=""]').click();
 await form.locator('[data-manual-category="result"]').click();
 await pick('','П1').click();
 assert.equal(await pick('','П1').getAttribute('aria-pressed'),'true');
 assert.match(await form.locator('.manual-selection').innerText(),/Manual A/);
 assert.equal(await page.evaluate(()=>preds.filter(p=>p.src==='manual').length),0,'clicking coefficient does not save');
 await form.locator('[data-manual-category="total"]').click();
 assert.match(await form.locator('.manual-selection').innerText(),/Manual A/,'selection retained across filters');
 await form.locator('[data-manual-category="result"]').click();
 assert.equal(await pick('','П1').getAttribute('aria-pressed'),'true');
 // Mobile grid stays within the market panel.
 assert.equal(await form.locator('[data-manual-browser]').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 await page.evaluate(()=>{matchById['905'].odds['П1']=2.1;matchById['905'].bridgeFactors['П1'][0].odd=2.1;});
 await save.click();assert.equal(await page.evaluate(()=>preds.filter(p=>p.src==='manual').length),0,'changed quote requires review');
 await save.click();
 await page.waitForFunction(()=>preds.filter(p=>p.src==='manual').length===1&&!manualSaving.size);
 assert.deepEqual(await page.evaluate(()=>{const p=preds.find(p=>p.src==='manual');return [p.market,p.odd,p.stake,p.prob,p.aiProv,p.virtual,p.state];}),['П1',2.1,500,null,'',false,'pending']);
 await form.locator('[data-manual-period="1-й тайм"]').click();
 await pick('1-й тайм','ТМ(0.5)').click();
 assert.equal(await pick('1-й тайм','ТМ(0.5)').getAttribute('aria-pressed'),'true');
 await form.locator('[data-manual-clear]').click();
 assert.equal(await save.isDisabled(),true);
 await pick('1-й тайм','ТМ(0.5)').click();await amount.fill('250');
 await page.evaluate(()=>{matchById['905'].subs[0].blocked=true;});await save.click();
 assert.equal(await page.evaluate(()=>preds.filter(p=>p.src==='manual').length),1,'blocked selection cannot save');
 await page.evaluate(()=>{matchById['905'].subs[0].blocked=false;refreshMatchModal();});
 await amount.fill('250');await save.click();
 await page.waitForFunction(()=>preds.filter(p=>p.src==='manual').length===2&&!manualSaving.size);
 await page.locator('#btnCloseMatch').click();await page.locator('[data-tab="manual"]').click();
 const manualTickets=page.locator('#matchesContainer [data-history-fold^="ticket-m-"]');
 assert.equal(await manualTickets.count(),2);
 assert.match(await manualTickets.first().innerText(),/Ручная ставка · без аналитики/);
 assert.equal(await page.evaluate(()=>singleHistoryRows(activeAnalyses(),{from:0,to:Infinity}).some(r=>r.p.src==='manual')),false);
 const firstManual=await page.evaluate(()=>preds.find(p=>p.src==='manual'&&p.market==='П1').pid);
 const mTicket=page.locator('[data-history-fold="ticket-m-'+firstManual+'"]');
 await mTicket.locator('summary').click();
 const mBridge=mTicket.locator('a[data-pick-pid]');
 assert.equal(await mBridge.count(),1);
 assert.match(await mBridge.getAttribute('class'),/bridge-open/);
 await mBridge.click();assert.equal(await page.evaluate(()=>window.handoffs.at(-1).mid),'905');
 // Wrong participant and unofficial sources cannot settle manual picks.
 const settledManual=await page.evaluate(async()=>{
   const p=preds.find(p=>p.src==='manual'),result={identity:{mid:String(p.mid),ms:resultTimeMs(p.ms),t1:p.t1,t2:p.t2,t1id:String(p.t1id||''),t2id:String(p.t2id||'')},finished:true,a:2,b:0,subs:{'1-й тайм':{a:1,b:0}}};
   applyServerResults({'905':result},'server');const before=preds.filter(p=>p.src==='manual').map(p=>p.state);
   applyServerResults({'905':{...result,identity:{...result.identity,t2:'Wrong',t2id:'987654321'}}},'fonbet');const bad=preds.filter(p=>p.src==='manual').map(p=>p.state);
   applyServerResults({'905':result},'fonbet');await durableTail;
   const ps=preds.filter(p=>p.src==='manual'),data=await durableReadAll(durableDB);
   return {before,bad,after:ps.map(p=>[p.market,p.state,p.resultVerified,predMoney(p).profit]),saved:JSON.parse(data.get('fb_preds')).filter(p=>p.src==='manual').length,sample:reportSample(ps.map(p=>({...p,prob:90}))).length,eligible:eligibleUnknown(true).some(p=>p.src==='manual')};
 });
 assert.deepEqual(settledManual.before,['pending','pending']);assert.deepEqual(settledManual.bad,['pending','pending']);
 assert.deepEqual(settledManual.after,[['П1','won',true,550],['ТМ(0.5)','lost',true,-250]]);
 assert.equal(settledManual.saved,2);assert.equal(settledManual.sample,0);assert.equal(settledManual.eligible,false);
 assert.equal(await page.locator('#matchesContainer [data-history-fold^="ticket-m-"][data-outcome="won"]').count(),1);
 assert.equal(await page.locator('#matchesContainer [data-history-fold^="ticket-m-"][data-outcome="lost"]').count(),1);
 console.log('PASS manual market grid: categories, periods, opposite lines, mobile layout, clear, blocked and changed quotes, separate durable journal and verified settlement');
 assert.deepEqual(errors,[],'no unhandled page errors in fixture');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

