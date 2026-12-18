'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const h=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);assert.ok(i>=0&&j>i,a);return h.slice(i,j);};
const names=['gemini','deepseek','qwen','claude','openai'];
let count=0;function ck(t,v){assert.ok(v,t);console.log(t);count++;}
const pick=new Function('AI_LIST',cut('function chatPartnerValue(','const chatUsesPartner=')+'return chatPartnerValue;')(names);
ck('old enabled DeepSeek migrates',pick({chatDeepSeek:true})==='deepseek');ck('old disabled stays local',pick({chatDeepSeek:false})==='off');for(const n of names)ck('valid partner '+n,pick({chatPartner:n})===n);
ck('invalid partner falls back to local',pick({chatPartner:'fake'})==='off');
const storage=new Map(),sessionStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
const aiCfg={base:{},model:{}};
const client=new Function('aiCfg','sessionStorage','URL','saveAi','fetch',cut('function openaiRelayBase(','function openaiKeyBlock(')+'return {openaiRelayAuth,openaiRelayStore,openaiRelayBase,openaiRelayRequest};')(aiCfg,sessionStorage,URL,()=>{},async(u,init)=>{assert.match(u,/^https:\/\/relay\.example\/api\/openai\/models$/);assert.equal(init.headers.Authorization,'Bearer '+'x'.repeat(32));assert.equal(init.redirect,'error');return {ok:true,json:async()=>({data:[{id:'gpt-6.2-sol'}]})};});
(async()=>{
 ck('HTTP remote and embedded credentials rejected',client.openaiRelayBase('http://bad.example')===''&&client.openaiRelayBase('https://x:pw@relay.example')==='');
 client.openaiRelayStore('https://relay.example','sk-'+'x'.repeat(40));ck('OpenAI API key rejected in browser token field',client.openaiRelayAuth()===null);
 client.openaiRelayStore('https://relay.example','x'.repeat(32));ck('separate session token retained',!!client.openaiRelayAuth());
 ck('credential absent from settings backup',!JSON.stringify(aiCfg).includes('x'.repeat(32)));
 ck('relay model list works', (await client.openaiRelayRequest('models',null)).data[0].id==='gpt-6.2-sol');
 aiCfg.base.openai='https://other.example';ck('token bound to configured server',!client.openaiRelayAuth());
 // Verify the exact selected provider and model are frozen across all hybrid stages.
 const calls=[],cfg={p:'claude',model:'claude-test',ready:true};
 const P=Object.fromEntries(names.map(p=>[p,{name:p}]));
 let fail=false;
 const run=new Function('PROV','chatPartnerConfig','chatAutoWeights','chatLocal','chatEvidenceText','chatRolePrompt','aiRequest','parseBets','whenText','normMk',cut('function chatPartnerErrorReason(','function finalizeChatBets(')+'return runChatAnalysis;')(P,()=>({...cfg}),()=>{},(_,notes)=>({model:'local',data:{calculation:{},evaluation:null,bets:[]},notes}),()=>'',()=>'',async(prompt,o)=>{calls.push(o);if(fail)throw Error('network');return {text:JSON.stringify({summary:'ok',bets:[],facts:[],notes:'',data_quality:'medium'})};},JSON.parse,()=>'',String);
 const m={odds:{},subs:[],team1:'A',team2:'B'};
 for(const p of names){calls.length=0;cfg.p=p;cfg.model=p+'-chosen';const ans=await run(m,{},[],()=>{},[],false);ck('six stages use only '+p,calls.length===6&&calls.every(o=>o.prov===p&&o.model===cfg.model)&&ans.model.includes(cfg.model));}
 calls.length=0;cfg.p='off';let ans=await run(m,{},[],()=>{},[],false);ck('autonomous mode makes no external calls',calls.length===0&&ans.model==='local');
 cfg.p='openai';cfg.ready=false;calls.length=0;ans=await run(m,{},[],()=>{},[],false);ck('missing credentials fall back',calls.length===0&&ans.model==='local');
 cfg.ready=true;fail=true;let notes=[];ans=await run(m,{},notes,()=>{},[],false);ck('provider failure returns autonomous result',ans.model==='local'&&notes.some(n=>n.includes('автономный')));
 // Relay unit test without real paid requests.
 const {createOpenAIRelay}=require('../scripts/openai-relay.cjs'),secret='sk-test-server-secret',token='r'.repeat(40),seen=[];
 const relay=createOpenAIRelay({env:{OPENAI_API_KEY:secret,OPENAI_RELAY_TOKEN:token,OPENAI_RELAY_MODELS:'gpt-6.2-sol,gpt-6.1-terra',OPENAI_RELAY_DAILY:'1'},fetcher:async(url,init)=>{seen.push({url,init});assert.equal(init.headers.Authorization,'Bearer '+secret);return {ok:true,json:async()=>url.endsWith('models')?{data:[{id:'gpt-6.2-sol'},{id:'unlisted'}]}:{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"summary":"ok"}'}]}]}};}});
 async function invoke(path,method='GET',auth=token,body=null,origin='https://99999cent-bit.github.io'){const res={statusCode:200,headers:{},set(k,v){this.headers[k]=v;return this;},status(c){this.statusCode=c;return this;},json(x){this.body=x;return this;},end(){return this;}};await relay({path,method,headers:{authorization:'Bearer '+auth,origin},body},res);return res;}
 ck('relay rejects missing token',(await invoke('/models','GET','wrong')).statusCode===401&&seen.length===0);
 ck('relay rejects unexpected origin',(await invoke('/models','GET',token,null,'https://evil.example')).statusCode===403&&seen.length===0);
 let r=await invoke('/models');ck('relay intersects actual access and allowlist',r.body.data.length===1&&r.body.data[0].id==='gpt-6.2-sol');
 ck('relay refuses arbitrary model',(await invoke('/responses','POST',token,{model:'unlisted',prompt:'hi'})).statusCode===400);
 r=await invoke('/responses','POST',token,{model:'gpt-6.2-sol',prompt:'JSON output',json:true,maxTokens:4000});
 ck('valid response and server key never in response',r.statusCode===200&&r.body.model==='gpt-6.2-sol'&&!JSON.stringify(r.body).includes(secret));
 const b=JSON.parse(seen.at(-1).init.body);ck('Responses API disables storage and uses low reasoning',b.store===false&&b.reasoning.effort==='low'&&b.text.format.type==='json_object');
 ck('daily quota enforced',(await invoke('/responses','POST',token,{model:'gpt-6.2-sol',prompt:'again'})).statusCode===429);
 console.log(count+' hybrid/relay checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
