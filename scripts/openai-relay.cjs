'use strict';
// OpenAI credentials remain in the server environment. Browser sends only
// a separate application access token, held in a session, to this fixed API.
const crypto=require('node:crypto');
const DEFAULT_MODELS=['gpt-6.1-terra','gpt-6-luna','gpt-6.2-sol','gpt-6.3-astra'];
function createOpenAIRelay({env=process.env,fetcher=globalThis.fetch,now=Date.now}={}){
 const key=String(env.OPENAI_API_KEY||'').trim(),token=String(env.OPENAI_RELAY_TOKEN||'').trim();
 const enabled=key.length>0&&token.length>=32&&!/^sk-/i.test(token)&&key!==token;
 const models=[...new Set(String(env.OPENAI_RELAY_MODELS||DEFAULT_MODELS.join(',')).split(',').map(x=>x.trim()).filter(x=>/^[a-zA-Z0-9._:-]{1,100}$/.test(x)))].slice(0,30);
 const origins=new Set(String(env.OPENAI_RELAY_ORIGINS||'https://99999cent-bit.github.io').split(',').map(x=>x.trim()).filter(Boolean));
 const cap=(v,d,min,max)=>Math.min(max,Math.max(min,parseInt(v,10)||d)),perMin=cap(env.OPENAI_RELAY_RPM,20,1,100),perDay=cap(env.OPENAI_RELAY_DAILY,150,1,10000);
 let calls=[],daily=0,day='',active=0,cache=null;
 function auth(req){const h=String(req.headers.authorization||''),expected='Bearer '+token;const a=Buffer.from(h),b=Buffer.from(expected);return a.length===b.length&&crypto.timingSafeEqual(a,b);}
 const fail=(res,status,message)=>res.status(status).json({error:{message}});
 async function upstream(endpoint,init={},timeout=85000){
  const res=await fetcher('https://api.openai.com/v1/'+endpoint,{...init,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},signal:AbortSignal.timeout(timeout),redirect:'error'});
  let data;try{data=await res.json();}catch(e){throw Object.assign(Error('OpenAI returned an invalid response'),{status:502});}
  if(!res.ok)throw Object.assign(Error(res.status===401||res.status===403?'OpenAI credentials or permission rejected':res.status===429?'OpenAI rate limit or balance exhausted':res.status===400?'OpenAI rejected the model or request': 'OpenAI service error'),{status:res.status===401||res.status===403?502:res.status===429?429:res.status===400?400:502});
  return data;
 }
 return async function openAIRelay(req,res){
  res.set('Cache-Control','no-store');const origin=req.headers.origin;
  if(origin&&!origins.has(origin))return fail(res,403,'Relay origin not allowed');
  if(origin){res.set('Access-Control-Allow-Origin',origin);res.set('Vary','Origin');}
  res.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');res.set('Access-Control-Allow-Headers','Authorization, Content-Type');
  if(req.method==='OPTIONS')return res.status(204).end();
  if(!enabled)return fail(res,503,'OpenAI relay is not configured on server');
  if(!auth(req))return fail(res,401,'Invalid relay access token');
  try{
   if(req.method==='GET'&&req.path==='/models'){
    const t=now();
    if(!cache||t-cache.at>5*60000){const result=await upstream('models');if(!Array.isArray(result.data))return fail(res,502,'Model list unavailable');const available=new Set(result.data.map(x=>x.id));cache={at:t,data:models.filter(x=>available.has(x)).map(id=>({id}))};}
    return res.json({data:cache.data});
   }
   if(req.method!=='POST'||req.path!=='/responses')return fail(res,404,'Unknown relay route');
   const b=req.body;
   if(!b||!models.includes(b.model)||typeof b.prompt!=='string'||!b.prompt.trim()||b.prompt.length>60000||b.system!=null&&(typeof b.system!=='string'||b.system.length>8000))return fail(res,400,'Model is not allowed or invalid request');
   if(b.search)return fail(res,400,'Web search is not enabled for this relay');
   const t=now(),today=new Date(t).toISOString().slice(0,10);if(day!==today){day=today;daily=0;}calls=calls.filter(x=>t-x<60000);if(active>=3||calls.length>=perMin||daily>=perDay)return fail(res,429,'Relay request quota reached');
   calls.push(t);daily++;active++;
   try{
    const high=b.effort==='high'&&DEFAULT_MODELS.some(m=>b.model===m||b.model.startsWith(m+'-')),budget=cap(b.maxTokens,3500,256,high?16000:8000),input=b.prompt+(b.json?'\n\nReturn a valid JSON object, no outside text.':'');
    const body={model:b.model,input,store:false,max_output_tokens:budget,reasoning:{effort:high?'high':'low'}};
    if(b.system)body.instructions=b.system;
    if(b.json)body.text={format:{type:'json_object'}};
    const data=await upstream('responses',{method:'POST',body:JSON.stringify(body)},high?155000:85000);
    const output=Array.isArray(data.output)?data.output:[],text=output.flatMap(x=>Array.isArray(x.content)?x.content:[]).filter(x=>x.type==='output_text'&&typeof x.text==='string').map(x=>x.text).join('');
    if(data.status!=='completed'||!text.trim())return fail(res,502,'OpenAI returned an incomplete or empty response');
    if(b.json){try{const x=JSON.parse(text);if(!x||typeof x!=='object'||Array.isArray(x))throw Error('JSON');}catch(e){return fail(res,502,'OpenAI returned invalid JSON');}}
    return res.json({text,model:b.model});
   }finally{active--;}
  }catch(e){return fail(res,e.status||502,e.status?e.message:'OpenAI relay temporarily unavailable');}
 };
}
module.exports={createOpenAIRelay,DEFAULT_MODELS};
