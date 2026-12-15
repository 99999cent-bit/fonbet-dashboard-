// ==UserScript==
// @name         Chat Bridge — подсказка исхода
// @namespace    https://github.com/99999cent-bit/fonbet-dashboard-
// @version      0.4.0
// @description  Показывает переданный исход; выделяет только точно идентифицированный элемент. Не нажимает и не оформляет ставки.
// @match        https://fon.bet/sports/*
// @match        https://www.fon.bet/sports/*
// @match        https://fon.bet/live/*
// @match        https://www.fon.bet/live/*
// @match        https://99999cent-bit.github.io/fonbet-dashboard-/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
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
function routeMatches(path,p){const a=path.split('/').filter(Boolean);return (a[0]==='sports'||a[0]==='live')&&(a.length===3||a.length===4)&&a[a.length-1]===p.mid;}
function normLine(v){const x=String(v??'').trim().replace(',','.').replace('−','-');return /^[+-]?\d+(?:\.\d+)?$/.test(x)?Number(x):null;}
function sameLine(a,b){const x=normLine(a),y=normLine(b);return x!==null&&y!==null&&x===y;}
function exactIdentity(d,p){
  if(!p.factor||d.event!==p.eid||d.factor!==p.factor)return false;
  const lineMarket=/\((-?\+?\d+(?:[.,]\d+)?)\)$/.test(p.market);
  if(lineMarket)return p.line!==null&&sameLine(d.line,p.line);
  // A line on a non-line market is not a trusted match.
  return (p.line===null||p.line==='')&&(d.line===null||d.line==='');
}
const HANDOFF='chatbridge_pending_02';
const SOURCE=location.origin==='https://99999cent-bit.github.io'&&location.pathname.startsWith('/fonbet-dashboard-/');
function readPending(){try{return GM_getValue(HANDOFF,null);}catch(e){return null;}}
function clearPending(){try{GM_deleteValue(HANDOFF);}catch(e){}}
function writePending(raw){
  if(typeof raw!=='string'||raw.length>9000)return false;
  const p=parsePayload('#chatbridge='+encodeURIComponent(raw));
  if(!p)return false;
  try{GM_setValue(HANDOFF,raw);return true;}catch(e){return false;}
}
if(SOURCE){
  document.addEventListener('chatbridge:handoff',e=>{clearPending();writePending(e.detail);});
  document.addEventListener('chatbridge:clear',clearPending);
  document.addEventListener('chatbridge:probe',()=>document.dispatchEvent(new CustomEvent('chatbridge:ready',{detail:'0.4.0'})));
  return;
}
if(!['https://fon.bet','https://www.fon.bet'].includes(location.origin))return;
function selectPayload(hash,pending,path,now=Date.now()){
  const direct=parsePayload(hash,now);
  if(direct&&routeMatches(path,direct))return {p:direct,source:'ссылка'};
  const backup=typeof pending==='string'?parsePayload('#chatbridge='+encodeURIComponent(pending),now):null;
  if(backup&&now-backup.at<=60000&&routeMatches(path,backup))return {p:backup,source:'резервная передача'};
  return null;
}
const incoming=selectPayload(location.hash,readPending(),location.pathname);
let payload=incoming?.p||null,transport=incoming?.source||'';
if(payload){clearPending();if(location.hash.startsWith('#chatbridge='))try{history.replaceState(history.state,'',location.pathname+location.search);}catch(e){}}
const looksLikeMatch=()=>{const a=location.pathname.split('/').filter(Boolean);return (a[0]==='sports'||a[0]==='live')&&(a.length===3||a.length===4)&&/^\d{1,18}$/.test(a[a.length-1]);};
if(!payload&&!looksLikeMatch())return;
let panel,shadow,status,highlight=null,observer,timer,scheduled=false,closed=false,scrolled=false;
const original=new WeakMap();
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[\s\u00a0]+/g,' ').trim();
const visible=e=>!!e&&e.isConnected&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none';
function smallText(e){return norm(e?.innerText||e?.textContent||'');}
function teamNamesFound(p,texts){return [p.t1,p.t2].every(t=>texts.includes(norm(t)));}
const hasTeams=()=>{
  // The mobile match header may contain two ordinary text elements, not an h1.
  const text=[...document.querySelectorAll('h1,h2,h3,[role="heading"],div,span')].filter(e=>visible(e)&&!panel?.contains(e)&&e.children.length<=3&&!e.closest('nav,footer,aside,[role="dialog"]')).map(smallText).filter(t=>t.length>0&&t.length<=150);
  return teamNamesFound(payload,text)||text.some(t=>t===norm(payload.t1+' — '+payload.t2));
};
const readAttr=(e,names)=>{for(const n of names){const v=e.getAttribute(n);if(v!==null)return v;}return null;};
function identity(e){
  const eventNode=e.closest('[data-event-id]');
  return {event:eventNode?.getAttribute('data-event-id')??null,factor:readAttr(e,['data-factor-id','data-factor']),line:readAttr(e,['data-line','data-param','data-pt'])};
}
// Accessible-label fallback: the entire market and explicitly identified period
// must match, not just a price, a team name or the words 'more/less'.
const normalizeLabel=s=>norm(s).replace(/[−–]/g,'-').replace(/(\d),(\d)/g,'$1.$2').replace(/[:;|·]/g,' ').replace(/\s+/g,' ').trim();
function labelMatches(raw,p){
  const label=normalizeLabel(raw);
  if(!label||label.length>250)return false;
  const period=p.period?[normalizeLabel(p.period)]:['основное время','весь матч','матч'];
  const desc=normalizeLabel(p.description);
  const key=normalizeLabel(p.market);
  const choices=new Set([desc,key]);
  const strip=desc.startsWith(normalizeLabel(p.period)+' ')?desc.slice(normalizeLabel(p.period).length+1):desc;
  if(p.period&&strip!==desc)choices.add(strip);
  // A standalone outcome code is accepted only with its full period label.
  for(const scope of period)for(const market of choices){
    if(!market)continue;
    if(label===scope+' '+market||label===market+' '+scope)return true;
  }
  return false;
}
function accessibleCandidates(p){
  if(!hasTeams())return [];
  return [...document.querySelectorAll('button[aria-label],[role="button"][aria-label],button[title],[role="button"][title]')].filter(e=>{
    if(!visible(e)||e.closest('[aria-disabled="true"],[disabled]')||panel?.contains(e))return false;
    const d=identity(e);
    if(d.event!==null&&d.event!==p.eid)return false;
    if(d.factor!==null&&p.factor!==null&&d.factor!==p.factor)return false;
    if(d.line!==null&&p.line!==null&&!sameLine(d.line,p.line))return false;
    return ['aria-label','title'].some(k=>labelMatches(e.getAttribute(k),p));
  });
}
// Visible-text fallback: only identify a whole market section or a self-contained
// outcome label inside a uniquely scoped section. Never use odds as identity.
function marketSpec(p){
  const k=normalizeLabel(p.market).replace(/\s/g,'');
  const simple={'п1':['исход','1'],'x':['исход','x'],'х':['исход','х'],'п2':['исход','2'],'1x':['двойной шанс','1x'],'1х':['двойной шанс','1х'],'x2':['двойной шанс','x2'],'х2':['двойной шанс','х2'],'12':['двойной шанс','12'],'озда':['обе забьют','да'],'ознет':['обе забьют','нет']};
  if(simple[k])return {group:simple[k][0],side:simple[k][1],line:null,team:''};
  const m=k.match(/^(ит[12][бм]|т[бм]|ф[12])\(([+-]?\d+(?:\.\d+)?)\)$/);
  if(!m)return null;
  const type=m[1],team=type.includes('2')?p.t2:type.includes('1')?p.t1:'';
  return {group:type.startsWith('ит')?'индивидуальный тотал':type.startsWith('ф')?'фора':'тотал',side:type.startsWith('ф')?'':type.endsWith('б')?'больше':'меньше',line:Number(m[2]),team};
}
function scopeOf(text,p){
  const t=normalizeLabel(text),period=normalizeLabel(p.period);
  const detected=/(?:[1-9]\s*[- ]?\s*(?:й|я|ый|ая)?\s*(?:тайм|период|четверть|сет)|дополнительное время|овертайм|серия пенальти)/.test(t);
  if(period)return t.includes(period)?'exact':detected?'wrong':'unknown';
  if(detected)return 'wrong';
  return /основное время|весь матч/.test(t)?'exact':'unknown';
}
function groupMatches(text,spec,p){
  const t=normalizeLabel(text);
  if(!spec||!t||t.length>160||scopeOf(t,p)==='wrong')return false;
  const team=normalizeLabel(spec.team);
  if(spec.group==='индивидуальный тотал')return (t.includes('индивидуальный тотал')||t.includes('тотал команды')||t.startsWith('тотал '+team))&&t.includes(team);
  if(spec.group==='тотал')return /^тотал(?:\s|\(|$)/.test(t)&&!t.includes('команд')&&!t.includes(normalizeLabel(p.t1))&&!t.includes(normalizeLabel(p.t2))&&!/индивидуальн/.test(t);
  if(spec.group==='исход')return /^исход(?: матча)?(?:\s*\([^)]*\))?$/.test(t);
  if(spec.group==='двойной шанс')return /^(?:двойной шанс|исход матча)(?:\s*\((?:основное время|весь матч)\))?$/.test(t)||/^двойной шанс\s*\([^)]*\)$/.test(t)&&scopeOf(t,p)==='exact';
  if(spec.group==='обе забьют')return /^(?:обе (?:команды )?забьют|обе забьют)(?:\s|\(|$)/.test(t);
  if(spec.group==='фора')return /^фора(?:\s|\(|$)/.test(t);
  return false;
}
function cellTextMatches(raw,spec){
  const t=normalizeLabel(raw);
  if(!spec||!t||t.length>90||spec.group==='фора')return false;
  if(spec.line===null){const side=spec.side.replace(/[xх]/g,'[xх]');return new RegExp('^'+side+'\\s+\\d{1,4}\\.\\d{1,4}$').test(t);}
  const m=t.match(/^(больше|меньше)\s+([+-]?\d+(?:\.\d+)?)\s+(\d{1,4}\.\d{1,4})$/)||t.match(/^([+-]?\d+(?:\.\d+)?)\s+(больше|меньше)\s+(\d{1,4}\.\d{1,4})$/);
  return !!m&&((m[1]===spec.side&&Number(m[2])===spec.line)||(m[2]===spec.side&&Number(m[1])===spec.line));
}
function smallest(nodes){return nodes.filter(e=>!nodes.some(x=>x!==e&&e.contains(x)));}
function textsOf(e){
  const parts=[...e.children].map(c=>c.innerText||c.textContent||'').filter(Boolean);
  return [e.innerText||'',e.textContent||'',parts.join(' ')].filter(Boolean);
}
function anyMarketHeading(t){
  t=normalizeLabel(t);
  return t.length<=160&&/^(?:исход(?: матча)?|двойной шанс|проход|тотал(?: команды)?|индивидуальный тотал|фора|обе (?:команды )?забьют|точный счет|результат|четный|нечетный)(?:\s|\(|$)/.test(t)&&!/\d+\.\d+$/.test(t);
}
function nodeTextMatch(e,spec){return textsOf(e).some(t=>cellTextMatches(t,spec));}
function available(e){return visible(e)&&!panel?.contains(e)&&!e.closest('nav,footer,aside,[role="dialog"],[disabled],[aria-disabled="true"]');}
function sectionCells(heading,spec){
  // Walk only following sibling branches of the title; never the entire event.
  // Stop before a second market heading, including ordinary div/span headings.
  let branch=heading;
  for(let i=0;branch?.parentElement&&i<6;i++,branch=branch.parentElement){
    const root=branch.parentElement;
    if(root===document.body||smallText(root).length>3000)break;
    const siblings=[...root.children],after=siblings.slice(siblings.indexOf(branch)+1);
    const cells=[];
    for(const node of after){
      if(!available(node))continue;
      const elems=[node,...node.querySelectorAll('h1,h2,h3,h4,[role="heading"],button,[role="button"],div,span')].filter(available);
      if(elems.some(e=>anyMarketHeading(smallText(e))))break;
      cells.push(...smallest(elems.filter(e=>nodeTextMatch(e,spec))));
    }
    if(cells.length)return [...new Set(cells)];
    // Do not climb out of a section when a following market was encountered.
    if(after.some(e=>available(e)&&[e,...e.querySelectorAll('h1,h2,h3,h4,[role="heading"],div,span')].some(x=>available(x)&&anyMarketHeading(smallText(x)))))break;
  }
  return [];
}
function visibleMarket(p){
  const spec=marketSpec(p);if(!spec||!hasTeams())return {groups:[],cells:[]};
  const groups=smallest([...document.querySelectorAll('h1,h2,h3,h4,[role="heading"],button,div,span')].filter(e=>available(e)&&e.children.length<=5&&groupMatches(smallText(e),spec,p)));
  const exact=groups.filter(e=>scopeOf(smallText(e),p)==='exact');
  if(exact.length!==1)return {groups,cells:[]};
  const cells=sectionCells(exact[0],spec);
  return {groups:exact,cells};
}
let groupTarget=null,highlightGroup=false;
function clearHighlight(){
  if(!highlight)return;
  const o=original.get(highlight);
  if(o)for(const [k,v,priority] of o){if(v)highlight.style.setProperty(k,v,priority);else highlight.style.removeProperty(k);}
  highlight=null;
}
function mark(e,group=false){
  if(highlight===e&&highlightGroup===group)return;
  clearHighlight();
  const css={'outline':'3px solid '+(group?'#e5b34b':'#38e8a0'),'outline-offset':'2px','box-shadow':group?'0 0 0 4px rgba(229,179,75,.22)':'0 0 0 5px rgba(56,232,160,.23)'};
  original.set(e,Object.keys(css).map(k=>[k,e.style.getPropertyValue(k),e.style.getPropertyPriority(k)]));
  for(const [k,v] of Object.entries(css))e.style.setProperty(k,v,'important');
  highlight=e;highlightGroup=group;
  if(!scrolled){scrolled=true;e.scrollIntoView({block:'center',inline:'nearest',behavior:'smooth'});}
}
function stop(message){
  clearHighlight();observer?.disconnect();clearInterval(timer);closed=true;if(status)status.textContent=message;
}
function scan(){
  if(closed||!payload)return;
  if(Date.now()-payload.at>TTL){stop('Подсказка устарела. Вернитесь в программу и откройте матч заново.');return;}
  if(!routeMatches(location.pathname,payload)){stop('Открыт другой матч. Подсветка отключена.');return;}
  const ids=[...document.querySelectorAll('[data-factor-id],[data-factor]')].filter(e=>visible(e)&&!e.closest('[aria-disabled="true"],[disabled]'));
  let candidates=ids.filter(e=>exactIdentity(identity(e),payload)),method='идентификаторы';
  if(!candidates.length){candidates=accessibleCandidates(payload);method='точная подпись рынка и периода';}
  groupTarget=null;
  if(!candidates.length){
    const visibleMatch=visibleMarket(payload);
    if(visibleMatch.cells.length===1){candidates=visibleMatch.cells;method='точная видимая подпись и период';}
    else if(visibleMatch.groups.length===1){
      groupTarget=visibleMatch.groups[0];mark(groupTarget,true);
      status.textContent='Найден раздел рынка (жёлтая рамка), но конкретная ячейка не подтверждена. Сверьте период и линию. Если раздел не раскрыт, откройте его вручную.';
      return;
    }
  }
  if(candidates.length!==1){
    clearHighlight();const explanation=candidates.length?'Несколько совпадений — выделение отключено.':!payload.factor?'В исходной ленте нет однозначного ID фактора.':!ids.length?'На странице нет доступных атрибутов ID коэффициента.':'ID события, исхода или линии не совпали с элементами страницы.';
    status.textContent=explanation+' Передача: '+transport+'. Команды по заголовку: '+(hasTeams()?'найдены':'не подтверждены')+'. Элементов с ID: '+ids.length+'. Откройте вкладку «Матч» (или нужный тайм), раскройте соответствующий рынок и нажмите «Найти».';
    return;
  }
  const node=candidates[0];
  const raw=String(node.innerText||node.textContent||'').trim();
  const price=raw.match(/(?:^|\s)(\d{1,4}[.,]\d{1,4})\s*$/);const observed=price?Number(price[1].replace(',','.')):null;
  mark(node);
  status.textContent='Исход найден: '+method+'. '+(observed!==null&&observed>1?(Math.abs(observed-payload.odd)>1e-8?'Внимание: отображаемый коэффициент изменился ('+payload.odd+' → '+observed+'). ':'Отображаемый коэффициент: '+observed+'. '):'Текущий коэффициент не удалось однозначно прочитать. ')+'Сверьте название и период. Никаких действий в купоне не выполнено.';
}
function mount(){
  if(!document.body||closed||panel)return;
  panel=document.createElement('div');panel.setAttribute('data-chat-bridge','1');
  panel.style.cssText='position:fixed;bottom:12px;left:8px;right:8px;max-width:480px;margin:auto;z-index:2147483647;pointer-events:none';
  shadow=panel.attachShadow({mode:'closed'});
  const style=document.createElement('style');style.textContent=':host{all:initial}section{pointer-events:auto;background:#182129;color:#fff;border:1px solid #68b7c8;border-radius:12px;padding:12px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 6px 20px #0007;max-height:32vh;overflow:auto} header{display:flex;align-items:center;justify-content:space-between;gap:8px}button{font:inherit;background:#303e49;color:white;border:1px solid #718795;border-radius:5px;padding:5px 9px;cursor:pointer}p{margin:6px 0;overflow-wrap:anywhere} .muted{color:#c6d5db;font-size:12px} .market{font-weight:bold;font-size:15px}';
  shadow.append(style);
  const section=document.createElement('section'),header=document.createElement('header'),title=document.createElement('b'),close=document.createElement('button');
  title.textContent='Chat Bridge 0.4';close.textContent='Закрыть';close.type='button';close.addEventListener('click',()=>{stop('');panel.remove();});header.append(title,close);section.append(header);
  const add=(value,cls='')=>{const el=document.createElement('p');el.className=cls;el.textContent=value;section.append(el);return el;};
  if(!payload){
    status=add('Модуль 0.4 установлен, но исход не получен. Вернитесь в программу, включите Chat Bridge и откройте матч через кнопку исхода.','muted');
    shadow.append(section);document.body.append(panel);return;
  }
  add((payload.period||'Матч')+' · '+payload.market,'market');add(payload.description);
  const detail=document.createElement('details'),ds=document.createElement('summary');ds.textContent='Диагностика и условия';detail.append(ds);
  const info=(v)=>{const el=document.createElement('p');el.textContent=v;detail.append(el);};
  info('Данные получены: '+transport);info(payload.t1+' — '+payload.t2);if(payload.condition)info(payload.condition);info('Исходный коэффициент: '+payload.odd+'. Текущий может отличаться.');
  status=add('Проверяю страницу…','muted');section.append(detail);
  const retry=document.createElement('button');retry.type='button';retry.textContent='Найти';retry.addEventListener('click',()=>{scrolled=false;scan();});section.append(retry);const minimize=document.createElement('button');minimize.type='button';minimize.textContent='Свернуть';minimize.style.marginLeft='6px';minimize.addEventListener('click',()=>{const hidden=status.hidden;for(const child of section.children)if(child!==header&&child!==minimize)child.hidden=!hidden;minimize.textContent=hidden?'Свернуть':'Развернуть';});section.append(minimize);shadow.append(section);document.body.append(panel);
  const schedule=()=>{if(scheduled||closed)return;scheduled=true;setTimeout(()=>{scheduled=false;scan();},250);};
  observer=new MutationObserver(schedule);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-event-id','data-factor-id','data-factor','data-line','data-param','data-pt','disabled','aria-disabled']});
  timer=setInterval(scan,1500);scan();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
