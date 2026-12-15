// ==UserScript==
// @name         Chat Bridge — подсказка исхода
// @namespace    https://github.com/99999cent-bit/fonbet-dashboard-
// @version      0.1.0
// @description  Показывает переданный исход; выделяет только точно идентифицированный элемент. Не нажимает и не оформляет ставки.
// @match        https://fon.bet/sports/*
// @match        https://www.fon.bet/sports/*
// @run-at       document-start
// @grant        none
// @noframes
// @updateURL    https://raw.githubusercontent.com/99999cent-bit/fonbet-dashboard-/main/chat-bridge.user.js
// @downloadURL  https://raw.githubusercontent.com/99999cent-bit/fonbet-dashboard-/main/chat-bridge.user.js
// ==/UserScript==
(function(){
'use strict';
const TTL=5*60*1000;
const id=x=>typeof x==='string'&&/^\d{1,18}$/.test(x);
function parsePayload(hash,now=Date.now()){
  if(typeof hash!=='string'||!hash.startsWith('#chatbridge=')||hash.length>10000)return null;
  try{
    const p=JSON.parse(decodeURIComponent(hash.slice(12)));
    if(!p||p.v!==1||!id(p.mid)||!id(p.eid)||!Number.isFinite(p.at)||now-p.at>TTL||p.at>now+10000)return null;
    for(const k of ['t1','t2','market','period','description','condition'])if(typeof p[k]!=='string'||p[k].length>1000)return null;
    if(!p.t1.trim()||!p.t2.trim()||!p.market.trim()||!Number.isFinite(p.odd)||p.odd<=1)return null;
    if(p.factor!==null&&!id(p.factor))return null;
    if(p.line!==null&&(typeof p.line!=='string'||p.line.length>40))return null;
    if(p.eid!==p.mid&&!p.period||p.eid===p.mid&&p.period)return null;
    return p;
  }catch(e){return null;}
}
function routeMatches(path,p){const a=path.split('/').filter(Boolean);return a.length===4&&a[0]==='sports'&&a[3]===p.mid;}
function normLine(v){const x=String(v??'').trim().replace(',','.').replace('−','-');return /^[+-]?\d+(?:\.\d+)?$/.test(x)?Number(x):null;}
function sameLine(a,b){const x=normLine(a),y=normLine(b);return x!==null&&y!==null&&x===y;}
function exactIdentity(d,p){
  if(!p.factor||d.event!==p.eid||d.factor!==p.factor)return false;
  const lineMarket=/\((-?\+?\d+(?:[.,]\d+)?)\)$/.test(p.market);
  if(lineMarket)return p.line!==null&&sameLine(d.line,p.line);
  // A line on a non-line market is not a trusted match.
  return (p.line===null||p.line==='')&&(d.line===null||d.line==='');
}
const payload=parsePayload(location.hash);
if(!payload||!routeMatches(location.pathname,payload))return;
try{history.replaceState(history.state,'',location.pathname+location.search);}catch(e){}
let panel,shadow,status,highlight=null,observer,timer,scheduled=false,closed=false,scrolled=false;
const original=new WeakMap();
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[\s\u00a0]+/g,' ').trim();
const visible=e=>!!e&&e.isConnected&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none';
const hasTeams=()=>{
  // Read only visible match heading, not the coupon, account or entire document.
  const a=norm(payload.t1),b=norm(payload.t2);
  return [...document.querySelectorAll('h1,h2,[role="heading"]')].some(e=>{
    if(!visible(e)||panel?.contains(e))return false;
    const t=norm(e.innerText||e.textContent);
    return t.length<=450&&t.includes(a)&&t.includes(b);
  });
};
const readAttr=(e,names)=>{for(const n of names){const v=e.getAttribute(n);if(v!==null)return v;}return null;};
function identity(e){
  const eventNode=e.closest('[data-event-id]');
  return {event:eventNode?.getAttribute('data-event-id')??null,factor:readAttr(e,['data-factor-id','data-factor']),line:readAttr(e,['data-line','data-param','data-pt'])};
}
function clearHighlight(){
  if(!highlight)return;
  const o=original.get(highlight);
  if(o)for(const [k,v,priority] of o){if(v)highlight.style.setProperty(k,v,priority);else highlight.style.removeProperty(k);}
  highlight=null;
}
function mark(e){
  if(highlight===e)return;
  clearHighlight();
  const css={'outline':'3px solid #38e8a0','outline-offset':'2px','box-shadow':'0 0 0 5px rgba(56,232,160,.23)'};
  original.set(e,Object.keys(css).map(k=>[k,e.style.getPropertyValue(k),e.style.getPropertyPriority(k)]));
  for(const [k,v] of Object.entries(css))e.style.setProperty(k,v,'important');
  highlight=e;
  if(!scrolled){scrolled=true;e.scrollIntoView({block:'center',inline:'nearest',behavior:'smooth'});}
}
function stop(message){
  clearHighlight();observer?.disconnect();clearInterval(timer);closed=true;if(status)status.textContent=message;
}
function scan(){
  if(closed)return;
  if(Date.now()-payload.at>TTL){stop('Подсказка устарела. Вернитесь в программу и откройте матч заново.');return;}
  if(!routeMatches(location.pathname,payload)){stop('Открыт другой матч. Подсветка отключена.');return;}
  if(!hasTeams()){clearHighlight();status.textContent='Не удалось подтвердить названия команд по заголовку страницы. Сверьте матч и используйте подсказку вручную.';return;}
  const candidates=[...document.querySelectorAll('[data-factor-id],[data-factor]')].filter(e=>visible(e)&&exactIdentity(identity(e),payload)&&!e.closest('[aria-disabled="true"],[disabled]'));
  // Nested matching wrappers are ambiguous as well. Never choose by coefficient alone.
  if(candidates.length!==1){clearHighlight();status.textContent=candidates.length?'Найдено несколько совпадений. Автоподсветка отключена.':'Точное совпадение рынка не найдено. Найдите исход по названию ниже.';return;}
  const node=candidates[0];
  const raw=String(node.innerText||node.textContent||'').trim();
  const observed=/^\d{1,4}[.,]\d{1,4}$/.test(raw)?Number(raw.replace(',','.')):null;
  mark(node);
  status.textContent='Найден элемент с точным ID события, рынка и линии. '+(observed!==null&&observed>1?(Math.abs(observed-payload.odd)>1e-8?'Внимание: отображаемый коэффициент изменился ('+payload.odd+' → '+observed+'). ':'Отображаемый коэффициент: '+observed+'. '):'Текущий коэффициент не удалось однозначно прочитать. ')+'Сверьте название и период. Никаких действий в купоне не выполнено.';
}
function mount(){
  if(!document.body||closed)return;
  panel=document.createElement('div');panel.setAttribute('data-chat-bridge','1');
  panel.style.cssText='position:fixed;bottom:12px;left:8px;right:8px;max-width:480px;margin:auto;z-index:2147483647;pointer-events:none';
  shadow=panel.attachShadow({mode:'closed'});
  const style=document.createElement('style');style.textContent=':host{all:initial}section{pointer-events:auto;background:#182129;color:#fff;border:1px solid #68b7c8;border-radius:12px;padding:12px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 6px 20px #0007;max-height:42vh;overflow:auto} header{display:flex;align-items:center;justify-content:space-between;gap:8px}button{font:inherit;background:#303e49;color:white;border:1px solid #718795;border-radius:5px;padding:5px 9px;cursor:pointer}p{margin:6px 0;overflow-wrap:anywhere} .muted{color:#c6d5db;font-size:12px} .market{font-weight:bold;font-size:15px}';
  shadow.append(style);
  const section=document.createElement('section'),header=document.createElement('header'),title=document.createElement('b'),close=document.createElement('button');
  title.textContent='Chat Bridge · подсказка исхода';close.textContent='Закрыть';close.type='button';close.addEventListener('click',()=>{stop('');panel.remove();});header.append(title,close);section.append(header);
  const add=(value,cls='')=>{const el=document.createElement('p');el.className=cls;el.textContent=value;section.append(el);return el;};
  add(payload.t1+' — '+payload.t2);add((payload.period||'Рынок матча')+' · '+payload.market,'market');add(payload.description);if(payload.condition)add(payload.condition);
  add('Коэффициент в приложении: '+payload.odd+' · текущий может отличаться.','muted');
  status=add('Проверяю страницу…','muted');add('Модуль не нажимает коэффициенты и не оформляет ставки.','muted');
  const retry=document.createElement('button');retry.type='button';retry.textContent='Проверить ещё раз';retry.addEventListener('click',()=>{scrolled=false;scan();});section.append(retry);shadow.append(section);document.body.append(panel);
  const schedule=()=>{if(scheduled||closed)return;scheduled=true;setTimeout(()=>{scheduled=false;scan();},250);};
  observer=new MutationObserver(schedule);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-event-id','data-factor-id','data-factor','data-line','data-param','data-pt','disabled','aria-disabled']});
  timer=setInterval(scan,1500);scan();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
