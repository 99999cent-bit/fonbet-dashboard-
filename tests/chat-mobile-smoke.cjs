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
 assert.deepEqual(errors,[],'no unhandled page errors in fixture');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

