// ==UserScript==
// @name         Chat Bridge — подсказка исхода
// @namespace    https://github.com/99999cent-bit/fonbet-dashboard-
// @version      0.11.4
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
const TTL=30*60*1000;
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
  document.addEventListener('chatbridge:probe',()=>document.dispatchEvent(new CustomEvent('chatbridge:ready',{detail:'0.11.4'})));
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
  if(/с учетом дополнительного|включая дополнительное|с учетом овертайма|дополнительное время|овертайм|серия пенальти|по пенальти/.test(t)&&!period)return 'wrong';
  const detected=/(?:[1-9]\s*[- ]?\s*(?:й|я|ый|ая)?\s*(?:тайм|период|четверть|сет)|дополнительное время|овертайм|серия пенальти)/.test(t);
  if(period)return t.includes(period)?'exact':detected||/основное время|весь матч/.test(t)?'wrong':'unknown';
  if(detected)return 'wrong';
  return /основное время|весь матч/.test(t)?'exact':'unknown';
}
// Distinguish a team-specific heading from a generic individual-totals group.
function individualRank(raw,p){
  const t=normalizeLabel(raw),k=normalizeLabel(p.market).replace(/\s/g,''),m=k.match(/^ит([12])[бм]\(/);
  if(!m||!t||t.length>160||scopeOf(t,p)==='wrong')return 0;
  const n=m[1],other=n==='1'?'2':'1',team=normalizeLabel(n==='1'?p.t1:p.t2),opponent=normalizeLabel(n==='1'?p.t2:p.t1);
  const individual=/^(?:индивидуальн(?:ый|ые|ого)\s+тотал(?:ы)?|инд\.?\s*тотал(?:ы)?|тотал(?:ы)?\s+(?:команд(?:ы)?|[12]\s*[- ]?\s*(?:й|ой|ая)?\s*команды)|ит\s*[12](?:\s|$|\())/.test(t);
  const named=(/^(?:тотал|голы)(?:\s|\()/.test(t)||((t.startsWith(team)||t.startsWith(opponent))&&/\bтотал\b|тотал|голы/.test(t)))&&(t.includes(team)||t.includes(opponent));
  if(/углов|карточ|удар|офсайд|фол|аут|сейв|точн|четн|нечетн|пенальти|сочетан|комбинир/.test(t))return 0;
  if(!individual&&!named&&!/^тотал\s+голов\s+команд[ы]?\s*[12]/.test(t))return 0;
  const numbered=x=>new RegExp('(?:^ит\\s*'+x+'(?:\\s|$|\\()|(?:команды?\\s*'+x+'|'+x+'\\s*[- ]?\\s*(?:й|ой|ая)?\\s*команды)|^(?:индивидуальный|инд\\.?\\s*)\\s*тотал\\s*'+x+'(?:\\s|$|\\())').test(t);
  const yes=!!team&&t.includes(team),no=!!opponent&&t.includes(opponent);
  if((no&&!yes)||numbered(other)&&!numbered(n))return 0;
  if((yes&&!no)||numbered(n)&&!numbered(other))return 2;
  // A generic heading may contain both teams; never claim it identifies one.
  return individual?1:0;
}
// Standalone both-teams-to-score heading, not a combination with a total or result.
function bttsHeading(raw){
  const t=normalizeLabel(raw).replace(/\s*[?？]\s*/g,' ').trim();
  const base=t.replace(/\s*\((?:основное время|весь матч|матч|[1-9]\s*[- ]?\s*(?:й|я|ый|ая)?\s*(?:тайм|период|четверть|сет))\)\s*$/,'').trim();
  return /^(?:обе (?:команды )?забьют(?: (?:гол|голы))?|забьют ли обе команды(?: гол)?|голы обеих команд|обе команды забьют голы|обе команды забьют по голу)(?:\s+да\s*[/\-]\s*нет)?$/.test(base);
}
function groupMatches(text,spec,p){
  const t=normalizeLabel(text);
  if(!spec||!t||t.length>160||scopeOf(t,p)==='wrong')return false;
  const team=normalizeLabel(spec.team);
  if(spec.group==='индивидуальный тотал')return individualRank(t,p)>0;
  if(spec.group==='тотал')return /^тотал(?:\s|\(|$)/.test(t)&&!t.includes('команд')&&!t.includes(normalizeLabel(p.t1))&&!t.includes(normalizeLabel(p.t2))&&!/индивидуальн|углов|карточ|удар|офсайд|фол|аут|сейв|четн|нечетн|чётн|нечётн|пенальти|сочетан|комбинир/.test(t);
  if(spec.group==='исход')return /^исход(?: матча)?(?:\s*\([^)]*\))?$/.test(t);
  if(spec.group==='двойной шанс')return /^(?:двойной шанс|исход матча)(?:\s*\((?:основное время|весь матч)\))?$/.test(t)||/^двойной шанс\s*\([^)]*\)$/.test(t)&&scopeOf(t,p)==='exact';
  if(spec.group==='обе забьют')return bttsHeading(t);
  if(spec.group==='фора')return /^фора(?:\s|\(|$)/.test(t)&&!/углов|карточ|удар|офсайд|фол|аут|сейв|сочетан|комбинир/.test(t);
  return false;
}
function cellTextMatches(raw,spec){
  const t=normalizeLabel(raw);
  if(!spec||!t||t.length>90||spec.group==='фора')return false;
  if(spec.line===null){const side=spec.side.replace(/[xх]/g,'[xх]');return new RegExp('^'+side+'\\s+\\d{1,4}(?:\\.\\d{1,4})?$').test(t);}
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
  if(bttsHeading(t))return true;
  return t.length<=160&&/^(?:исход(?: матча)?|двойной шанс|проход|тотал(?: команды)?|индивидуальн(?:ый|ые) тотал(?:ы)?|инд\.?\s*тотал(?:ы)?|ит\s*[12]|фора|обе (?:команды )?забьют|точный счет|результат|четный|нечетный)(?:\s|\(|$)/.test(t)&&!/\d+\.\d+$/.test(t);
}
function nodeTextMatch(e,spec){return textsOf(e).some(t=>cellTextMatches(t,spec));}
function available(e){return visible(e)&&!panel?.contains(e)&&!e.closest('nav,footer,aside,[role="dialog"],[disabled],[aria-disabled="true"]');}
// Locate the market section, not a price. Stop at the next market heading.
function sectionRegion(heading){
  let branch=heading;
  for(let i=0;branch?.parentElement&&i<6;i++,branch=branch.parentElement){
    const root=branch.parentElement;
    if(root===document.body||smallText(root).length>6000)break;
    const siblings=[...root.children],after=siblings.slice(siblings.indexOf(branch)+1),content=[];
    let boundary=false;
    for(const node of after){
      if(!available(node))continue;
      const elems=[node,...node.querySelectorAll('h1,h2,h3,h4,[role="heading"],button,div,span')].filter(available);
      if(elems.some(e=>anyMarketHeading(smallText(e)))){boundary=true;break;}
      content.push(node);
    }
    // A numeric grid establishes the layout, not the identity or value of the odds.
    if(content.some(node=>/\d{1,4}[.,]\d{1,4}/.test(textsOf(node).join(' '))))return {heading,nodes:[branch,...content],complete:true};
    if(boundary)break;
  }
  return {heading,nodes:[heading],complete:false};
}
const HEADING_SELECTOR='h1,h2,h3,h4,[role="heading"],button,div,span';
let tappedTab='',tappedTabAt=0;
function tabIsSelected(node){
  for(let e=node,i=0;e&&i<3;e=e.parentElement,i++){
    if(i>0&&smallText(e)!==smallText(node))break;
    if(selectedSignal(e))return true;
    if(e.matches('[aria-selected="false"],[aria-pressed="false"],[data-active="false"],[data-selected="false"],[data-state="inactive"]'))return false;
  }
  // Some mobile navigation bars use a green underline rather than ARIA.
  // Require a unique underline in the real sibling tab row.
  const label=t=>/^(?:популярное|матч|[1-9]\s*[- ]?\s*(?:й|я|ый|ая)?\s*(?:тайм|период|четверть|сет))$/.test(t);
  const accent=c=>{const a=rgb(c);return blue(c)||!!a&&a[1]>=90&&a[1]-a[0]>=30&&a[1]-a[2]>=15;};
  for(let root=node.parentElement,i=0;root&&i<5;root=root.parentElement,i++){
    const tabs=[...root.children].filter(e=>visible(e)&&label(smallText(e)));
    const texts=tabs.map(smallText);
    if(!texts.includes('популярное')||!texts.includes('матч')||tabs.length<3||new Set(texts).size!==texts.length)continue;
    const decorated=tabs.filter(e=>[e,...e.querySelectorAll('div,span,button,a')].filter(x=>smallText(x)===smallText(e)).some(x=>{
      const c=getComputedStyle(x);
      if(c.borderBottomStyle==='solid'&&parseFloat(c.borderBottomWidth)>=2&&accent(c.borderBottomColor))return true;
      return ['::before','::after'].some(k=>{const p=getComputedStyle(x,k);return p.content!=='none'&&p.content!=='normal'&&parseFloat(p.height)>=2&&parseFloat(p.height)<=8&&accent(p.backgroundColor);});
    }));
    return decorated.length===1&&decorated[0].contains(node);
  }
  return false;
}
function targetTabSelected(p){
  const tab=findMarketTab(p);if(!tab)return false;
  if(tabIsSelected(tab))return true;
  // A manual tap is only a navigation hint. It does not confirm the period
  // of an otherwise ambiguous market; semantic selection is required for that.
  return false;
}
function headingScope(e,p){
  const scope=scopeOf(smallText(e),p);
  if(scope!=='unknown')return scope;
  const t=normalizeLabel(smallText(e));
  // Only an actually selected period tab establishes the scope of a plain market.
  // Popular may mix periods. Never infer scope for statistical/combined markets.
  const spec=marketSpec(p);
  if(targetTabSelected(p)&&spec&&groupMatches(t,spec,p)&&
     (bttsHeading(t)||spec.group==='индивидуальный тотал'||spec.group==='тотал'||
      spec.group==='исход'||spec.group==='двойной шанс'))return 'exact';
  return scope;
}
function matchingHeadings(p){
  const spec=marketSpec(p);if(!spec||!hasTeams())return [];
  return smallest([...document.querySelectorAll(HEADING_SELECTOR)].filter(e=>available(e)&&e.children.length<=5&&groupMatches(smallText(e),spec,p))).slice(0,20);
}
function locateSection(p){
  const spec=marketSpec(p);if(!spec)return null;
  let groups=matchingHeadings(p);
  if(!groups.length)return null;
  const rank=e=>spec.group==='индивидуальный тотал'?individualRank(smallText(e),p):2;
  const best=Math.max(...groups.map(rank));groups=groups.filter(e=>rank(e)===best);
  const exact=groups.filter(e=>headingScope(e,p)==='exact');
  const chosen=exact.length===1?exact[0]:exact.length===0&&groups.length===1?groups[0]:null;
  if(!chosen)return null;
  return {...sectionRegion(chosen),verified:headingScope(chosen,p)==='exact',generic:best===1};
}
function wantedTab(p){return normalizeLabel(p.period||'Матч');}
function findMarketTab(p){
  // A navigation row must contain the known sibling tabs from the match screen.
  // Never identify a button by a price or an outcome code.
  const target=wantedTab(p);
  if(!/^(?:матч|[1-9]\s*[- ]?\s*(?:й|я|ый|ая)?\s*(?:тайм|период|четверть|сет))$/.test(target))return null;
  const pool=smallest([...document.querySelectorAll('[role="tab"],button,a,div,span')].filter(e=>visible(e)&&!panel?.contains(e)&&smallText(e)===target));
  const hits=[];
  for(const node of pool){
    for(let root=node.parentElement,i=0;root&&i<5;root=root.parentElement,i++){
      if(root===document.body||smallText(root).length>300)break;
      const labels=[...root.querySelectorAll('[role="tab"],button,a,div,span')].filter(e=>visible(e)).map(smallText);
      if(!labels.includes('популярное')||!labels.includes('матч')||!labels.some(x=>/^[1-9]\s*[- ]?\s*(?:й|я|ый|ая)?\s*(?:тайм|период|четверть|сет)$/.test(x)))continue;
      const control=node.closest('[role="tab"],button,a')||node;
      if(!root.contains(control)||smallText(control)!==target||control.closest('[disabled],[aria-disabled="true"]'))break;
      hits.push(control);break;
    }
  }
  const unique=[...new Set(hits)];return unique.length===1?unique[0]:null;
}
function recordTabTap(e){
  if(!e.isTrusted||!payload)return;
  const labels=['Матч','1-й тайм','2-й тайм','Популярное'];
  for(const name of labels){
    const tab=findMarketTab({...payload,period:name==='Матч'?'':name});
    if(tab&&tab.contains(e.target)){
      tappedTab=wantedTab({...payload,period:name==='Матч'?'':name});tappedTabAt=Date.now();scrolled=false;
      setTimeout(scan,350);setTimeout(scan,1100);return;
    }
  }
  // Popular may not be a valid target for findMarketTab; clear any tap hint.
  if(e.target?.closest&&smallText(e.target.closest('button,[role="tab"],a')||e.target)==='популярное'){tappedTab='';tappedTabAt=0;}
}
function marketHeadingNodes(){
  return smallest([...document.querySelectorAll(HEADING_SELECTOR)].filter(e=>available(e)&&e.children.length<=5&&anyMarketHeading(smallText(e)))).slice(0,150);
}
function classifyHeadings(all,matches,verified){
  // Only the uniquely chosen market; unrelated headings are never decorated.
  return verified?[{node:verified,kind:'verified'}]:matches.length===1?[{node:matches[0],kind:'uncertain'}]:[];
}
// Price is reported separately from semantic identity.
function displayedPrice(e){
  const values=textsOf(e).map(t=>normalizeLabel(t).match(/(?:^|\s)(\d{1,4}(?:\.\d{1,4})?)$/)?.[1]).filter(x=>x!=null).map(Number).filter(x=>Number.isFinite(x)&&x>1);
  const unique=[...new Set(values)];return unique.length===1?unique[0]:null;
}
function regionPool(r){
  return [...new Set(r.nodes.flatMap(node=>[node,...node.querySelectorAll('button,[role="button"],[role="tab"],[data-factor-id],[data-factor],div,span,label,a')]))].filter(e=>available(e)&&!e.contains(r.heading)&&!r.heading.contains(e));
}
function compatibleCell(e,p){
  const d=identity(e);
  return (d.event===null||d.event===p.eid)&&(d.factor===null||p.factor===null||d.factor===p.factor)&&(d.line===null||p.line===null||sameLine(d.line,p.line));
}
function uniqueNode(pool,predicate){
  const nodes=smallest(pool.filter(predicate));return nodes.length===1?nodes[0]:null;
}
function selectedSignal(e){
  if(e.matches('input:checked,[aria-selected="true"],[aria-pressed="true"],[aria-current="true"],[aria-current="page"],[data-active="true"],[data-selected="true"],[data-state="active"],[data-state="checked"]'))return true;
  if(e.matches('[aria-selected="false"],[aria-pressed="false"],[data-active="false"],[data-selected="false"],[data-state="inactive"]'))return false;
  const cls=String(e.getAttribute('class')||'');
  return /(?:^|[\s_-])(?:active|selected|current)(?:$|[\s_-])/i.test(cls)&&!/(?:inactive|unselected|not[-_]active)/i.test(cls);
}
function rgb(s){const a=String(s).match(/rgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/);return a?a.slice(1).map(Number):null;}
function blue(s){const c=rgb(s);return !!c&&c[2]>=65&&c[2]-c[0]>=35&&c[2]-c[1]>=20;}
function white(s){const c=rgb(s);return !!c&&c.every(v=>v>=247)&&!String(s).includes('rgba(');}
function activeChoice(row,kind){
  const semantic=row.filter(e=>[e,...e.querySelectorAll('button,[role="tab"],[role="button"],input,div,span')].some(selectedSignal));
  if(semantic.length)return semantic.length===1?semantic[0]:null;
  // Do not contradict an explicit inactive state. For custom non-ARIA controls,
  // recognize only the distinctive styles of a single choice in a sibling row.
  if(row.some(e=>[e,...e.querySelectorAll('[aria-selected],[aria-pressed],[data-active],[data-selected],[data-state]')].some(x=>x.matches('[aria-selected],[aria-pressed],[data-active],[data-selected],[data-state]'))))return null;
  const styles=row.map(e=>[e,...e.querySelectorAll('button,div,span')].filter(x=>smallText(x)===smallText(e)).map(x=>getComputedStyle(x)));
  const marked=styles.map(ss=>kind==='line'?ss.some(x=>x.borderTopStyle==='solid'&&parseFloat(x.borderTopWidth)>=1&&blue(x.borderTopColor)):kind==='team'?ss.some(x=>blue(x.color))&&ss.some(x=>white(x.backgroundColor)):false);
  return marked.filter(Boolean).length===1?row[marked.indexOf(true)]:null;
}
function choiceGroup(pool,kind,p){
  const names=[norm(p.t1),norm(p.t2)];
  const all=[];
  for(const node of pool){
    const row=[...node.children].filter(e=>visible(e)&&smallText(e));
    const labels=row.map(smallText);
    if(kind==='team'){
      if(row.length!==2||new Set(labels).size!==2||!names.every(x=>labels.includes(x)))continue;
    }else{
      // A carousel is a sorted sequence of at least three line values, not an
      // odds pair. Ignore arbitrary numeric grids elsewhere in the section.
      const ns=labels.map(normLine);
      if(ns.length<3||ns.some(x=>x===null||Math.abs(x)>20)||!ns.slice(1).every((x,i)=>x>ns[i]&&x-ns[i]<=1&&Number.isInteger(4*(x-ns[i]))))continue;
    }
    all.push({node,row,labels});
  }
  const inner=all.filter(a=>!all.some(b=>a!==b&&a.node.contains(b.node)));
  return inner.length===1?inner[0]:null;
}
function splitSide(pool,spec,p,lineRow){
  const side=s=>uniqueNode(pool,e=>compatibleCell(e,p)&&textsOf(e).some(t=>new RegExp('^'+s+'\\s+\\d{1,4}[.,]\\d{1,4}$').test(normalizeLabel(t)))&&displayedPrice(e)!==null);
  const first=side('больше'),second=side('меньше');
  if(!first||!second||first===second)return null;
  let common=first.parentElement;
  while(common&&!common.contains(second))common=common.parentElement;
  if(!common||!pool.includes(common)||common.contains(lineRow.node)||!(lineRow.node.compareDocumentPosition(common)&Node.DOCUMENT_POSITION_FOLLOWING))return null;
  return spec.side==='больше'?first:second;
}
function guidance(r,p){
  const spec=marketSpec(p),none=(text,node=null,step='wait')=>({text,node,step});
  if(!r||!spec)return none('Точный рынок не найден.');
  if(spec.line!==null&&p.line!==null&&!sameLine(spec.line,p.line))return none('Линия в переданных данных не совпадает.');
  if(r.nav)return none('Откройте вкладку «'+(p.period||'Матч')+'».',r.heading,'tab');
  if(!r.complete)return none('Раскройте нужный раздел.',r.heading,'expand');
  if(!r.verified){
    const tab=findMarketTab(p);
    if(tab&&!targetTabSelected(p))return none('Откройте вкладку «'+(p.period||'Матч')+'», чтобы подтвердить период.',tab,'tab');
    return none('Проверьте игровой период: точное совпадение не подтверждено.');
  }
  const pool=regionPool(r);
  const teamGroup=spec.team?choiceGroup(pool,'team',p):null;
  if(spec.team&&(r.generic||teamGroup)){
    if(!teamGroup)return none('Не удалось однозначно определить переключатель команды «'+spec.team+'».');
    const target=teamGroup.row[teamGroup.labels.indexOf(norm(spec.team))];
    if(!target||!available(target))return none('Команда «'+spec.team+'» недоступна.');
    if(activeChoice(teamGroup.row,'team')!==target)return none('Выберите команду «'+spec.team+'».',target,'team');
  }
  const lineGroup=spec.line!==null&&spec.group!=='фора'?choiceGroup(pool,'line',p):null;
  if(lineGroup){
    const target=lineGroup.row.find(e=>sameLine(smallText(e),spec.line));
    if(!target||!available(target))return none('Линия '+spec.line+' не найдена. Проверьте список значений.');
    if(activeChoice(lineGroup.row,'line')!==target)return none('Выберите линию '+spec.line+'.',target,'line');
  }
  const ids=pool.filter(e=>compatibleCell(e,p)&&exactIdentity(identity(e),p));
  const candidates=ids.length?smallest(ids):smallest(pool.filter(e=>compatibleCell(e,p)&&nodeTextMatch(e,spec)));
  let node=candidates.length===1?candidates[0]:null;
  if(!node&&!candidates.length&&lineGroup&&spec.side)node=splitSide(pool,spec,p,lineGroup);
  if(!node)return none('Точная ячейка исхода не подтверждена.');
  const odd=displayedPrice(node);
  if(odd===null)return none('Коэффициент недоступен.');
  const changed=Math.abs(odd-p.odd)>1e-8;
  return none('Найден нужный исход: '+p.market+' · '+odd+(changed?' (коэффициент изменился, был '+p.odd+').':'.'),node,'outcome');
}
function exactCell(r,p){const g=guidance(r,p);return g.step==='outcome'?g.node:null;}
let overlay=null,outlineBox=null,cellBox=null,headingLayer=null,headingTargets=[],region=null,targetCell=null,tabButton=null,headingInfo=null,guideText=null,lastRegionKind='',lastStep='';
function clearHighlight(){region=null;targetCell=null;lastStep='';if(outlineBox)outlineBox.hidden=true;if(cellBox)cellBox.hidden=true;if(overlay)overlay.hidden=!headingTargets.length;}
function regionRect(nodes,w,h){
  const rs=nodes.filter(e=>e.isConnected&&e.getClientRects().length).map(e=>e.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
  if(!rs.length)return null;
  const left=Math.max(2,Math.min(...rs.map(r=>r.left))-3),right=Math.min(w-2,Math.max(...rs.map(r=>r.right))+3);
  const top=Math.max(2,Math.min(...rs.map(r=>r.top))-3),bottom=Math.min(h-2,Math.max(...rs.map(r=>r.bottom))+3);
  return right-left<6||bottom-top<6?null:{left,top,width:right-left,height:bottom-top};
}
function makeOverlay(){
  if(overlay)return;
  overlay=document.createElement('div');overlay.setAttribute('data-chat-bridge-outline','1');
  overlay.style.cssText='all:initial;position:fixed;inset:0;pointer-events:none!important;z-index:2147483646!important';
  const sh=overlay.attachShadow({mode:'closed'}),style=document.createElement('style');
  style.textContent=':host{pointer-events:none!important}:host([hidden]){display:none!important}.frame,.cell,.heading-mark{position:absolute;box-sizing:border-box;pointer-events:none!important}.frame{border:5px solid #00b84c;border-radius:12px;box-shadow:0 0 0 2px #fff,0 0 0 5px #007b32,0 0 18px #00b84c99}.frame.uncertain{border-color:#e4a300;box-shadow:0 0 0 2px #fff,0 0 0 5px #8f6200}.cell{border:4px solid #ffd400;border-radius:8px;box-shadow:0 0 0 1px #684e00,0 0 12px #ffd400;animation:cbPulse 1.4s ease-in-out infinite}.frame[hidden],.cell[hidden]{display:none!important}.heading-mark{border:3px solid #00a84a;border-radius:7px;box-shadow:0 0 0 1px #fff,0 0 8px #00a84a88}.heading-mark.uncertain{border-color:#e4a300;box-shadow:0 0 0 1px #fff,0 0 6px #b17a00}@keyframes cbPulse{0%,100%{opacity:1}50%{opacity:.42}}@media(prefers-reduced-motion:reduce){.cell{animation:none}}';
  outlineBox=document.createElement('div');outlineBox.className='frame';
  cellBox=document.createElement('div');cellBox.className='cell';cellBox.hidden=true;
  headingLayer=document.createElement('div');sh.append(style,outlineBox,headingLayer,cellBox);outlineBox.hidden=true;
  overlay.hidden=true;document.body.append(overlay);
}
let framePending=false;
function scheduleDraw(){if(framePending||closed)return;framePending=true;requestAnimationFrame(()=>{framePending=false;if(!closed)drawRegion();});}
function bridgeOwnMutation(record,owned){return owned.some(e=>e&&(record.target===e||e.contains(record.target)));}
function drawRegion(){
  if(!overlay||closed||document.hidden)return;
  if(!routeMatches(location.pathname,payload)){headingTargets=[];headingLayer.replaceChildren();clearHighlight();return;}
  if(region&&!region.heading.isConnected)clearHighlight();
  const rect=region?regionRect(region.nodes,window.innerWidth,window.innerHeight):null;
  outlineBox.hidden=!rect;
  headingLayer.replaceChildren();
  let visibleHeads=0;
  for(const item of headingTargets){const hr=regionRect([item.node],window.innerWidth,window.innerHeight);if(!hr)continue;const box=document.createElement('div');box.className='heading-mark'+(item.kind==='verified'?'':' '+item.kind);Object.assign(box.style,{left:hr.left+'px',top:hr.top+'px',width:hr.width+'px',height:hr.height+'px'});headingLayer.append(box);visibleHeads++;}
  overlay.hidden=!rect&&!visibleHeads;
  if(rect)Object.assign(outlineBox.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'});
  const current=region?guidance(region,payload):null;
  const valid=targetCell&&targetCell.isConnected&&available(targetCell)&&current?.node===targetCell&&current.step===lastStep;
  const cr=valid?regionRect([targetCell],window.innerWidth,window.innerHeight):null;
  cellBox.hidden=!cr;
  overlay.hidden=!rect&&!visibleHeads&&!cr;
  if(cr)Object.assign(cellBox.style,{left:cr.left+'px',top:cr.top+'px',width:cr.width+'px',height:cr.height+'px'});
}
function showStatus(message){
  if(status&&status.textContent!==message)status.textContent=message;
  if(guideText&&guideText.textContent!==message)guideText.textContent=message;
}
function markRegion(r){
  makeOverlay();region=r;
  outlineBox.className='frame'+(r.verified?'':' uncertain');
  const g=guidance(r,payload);
  const next=g.node||r.heading;
  const changed=lastStep!==g.step;
  targetCell=g.node;lastStep=g.step;cellBox.dataset.step=g.step;
  showStatus(g.text);
  drawRegion();
  // Scroll to the next control on step change, not on every scan.
  if(!scrolled||changed){scrolled=true;next.scrollIntoView({block:'center',inline:'nearest',behavior:'smooth'});}
}
function bridgeResume(){
  if(closed||!payload)return;
  if(document.hidden){if(cellBox)cellBox.hidden=true;if(outlineBox)outlineBox.hidden=true;if(overlay)overlay.hidden=true;return;}
  // Re-check identity and the current DOM before showing any overlay on return.
  scrolled=true;scan();
}
function stop(message){
  headingTargets=[];if(headingLayer)headingLayer.replaceChildren();clearHighlight();observer?.disconnect();document.removeEventListener('click',recordTabTap,true);clearInterval(timer);window.removeEventListener('scroll',scheduleDraw,true);window.removeEventListener('resize',scheduleDraw);document.removeEventListener('visibilitychange',bridgeResume);window.removeEventListener('pageshow',bridgeResume);window.removeEventListener('popstate',bridgeResume);window.visualViewport?.removeEventListener('resize',scheduleDraw);closed=true;showStatus(message);
}
function scan(){
  if(closed||!payload||document.hidden)return;
  if(Date.now()-payload.at>TTL){stop('Подсказка устарела. Вернитесь в программу и откройте матч заново.');return;}
  if(!routeMatches(location.pathname,payload)){stop('Открыт другой матч. Подсветка отключена.');return;}
  const r=locateSection(payload);
  const all=hasTeams()?marketHeadingNodes():[];
  // A single outline only; do not mark unrelated or ambiguous headings.
  headingTargets=[];
  const headings=[...new Set(all.map(smallText))].slice(0,30);
  if(headingInfo)headingInfo.textContent=headings.length?'Видимые заголовки рынков: '+headings.join(' · '):'Видимые заголовки рынков пока не распознаны.';
  if(!r){
    const tab=hasTeams()?findMarketTab(payload):null;
    const selected=tab&&targetTabSelected(payload),recentTap=tappedTab===wantedTab(payload)&&Date.now()-tappedTabAt<60000;
    if(tabButton)tabButton.hidden=!tab||selected||recentTap;
    if(tab&&!selected&&!recentTap){
      if(lastRegionKind!=='nav')scrolled=false;
      lastRegionKind='nav';markRegion({heading:tab,nodes:[tab],verified:false,nav:true});return;
    }
    lastRegionKind='';clearHighlight();drawRegion();
    showStatus('Точный рынок пока не найден. Проверьте вкладку «'+(payload.period||'Матч')+'» и раскройте нужный раздел.');
    return;
  }
  if(tabButton)tabButton.hidden=true;
  if(lastRegionKind!=='market')scrolled=false;
  lastRegionKind='market';markRegion(r);
}
// The panel's visibility is independent of the locator and its overlays.
function setPanelCollapsed(section,content,toggle,collapsed){
  content.hidden=collapsed;
  section.classList.toggle('collapsed',collapsed);
  toggle.textContent=collapsed?'Развернуть ▾':'Свернуть ▴';
  toggle.setAttribute('aria-expanded',String(!collapsed));
}
function mount(){
  if(!document.body||closed||panel)return;
  panel=document.createElement('div');panel.setAttribute('data-chat-bridge','1');
  panel.style.cssText='position:fixed;bottom:12px;left:8px;right:8px;max-width:480px;margin:auto;z-index:2147483647;pointer-events:none';
  shadow=panel.attachShadow({mode:'closed'});
  const style=document.createElement('style');style.textContent=':host{all:initial}section{pointer-events:auto;background:#182129;color:#fff;border:1px solid #68b7c8;border-radius:12px;padding:12px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 6px 20px #0007;max-height:32vh;overflow:auto} header{display:flex;align-items:center;justify-content:space-between;gap:8px}button{font:inherit;background:#303e49;color:white;border:1px solid #718795;border-radius:5px;padding:5px 9px;cursor:pointer}p{margin:6px 0;overflow-wrap:anywhere} .muted{color:#c6d5db;font-size:12px} .market{font-weight:bold;font-size:15px} [hidden]{display:none!important} section.collapsed{padding:7px 9px} header{flex-wrap:wrap} header b{flex:1;min-width:80px} header button{white-space:nowrap}.guide{color:#ffe28a;font-weight:600;margin:5px 0 0}';
  shadow.append(style);
  const section=document.createElement('section'),header=document.createElement('header'),title=document.createElement('b'),close=document.createElement('button'),content=document.createElement('div'),toggle=document.createElement('button');
  title.textContent='Chat Bridge 0.11.4';close.textContent='Закрыть';close.type='button';close.addEventListener('click',()=>{stop('');overlay?.remove();panel.remove();});toggle.type='button';toggle.setAttribute('aria-controls','cb-panel-content');content.id='cb-panel-content';header.append(title,toggle,close);section.append(header,content);
  guideText=document.createElement('p');guideText.className='guide';guideText.setAttribute('role','status');section.insertBefore(guideText,content);
  toggle.addEventListener('click',()=>setPanelCollapsed(section,content,toggle,!content.hidden));
  setPanelCollapsed(section,content,toggle,true);
  const add=(value,cls='')=>{const el=document.createElement('p');el.className=cls;el.textContent=value;content.append(el);return el;};
  if(!payload){
    status=add('Модуль 0.11.4 установлен, но исход не получен. Вернитесь в программу, включите Chat Bridge и откройте матч через кнопку исхода.','muted');
    shadow.append(section);document.body.append(panel);return;
  }
  add((payload.period||'Матч')+' · '+payload.market,'market');add(payload.description);
  const detail=document.createElement('details'),ds=document.createElement('summary');ds.textContent='Диагностика и условия';detail.append(ds);
  const info=(v)=>{const el=document.createElement('p');el.textContent=v;detail.append(el);};
  info('Зелёная рамка — нужный раздел; жёлтая пульсирующая рамка — следующий элемент для ручного выбора. Если раздел не подтверждён, его рамка жёлтая. Другие рынки не выделяются.');info('Данные получены: '+transport);info(payload.t1+' — '+payload.t2);if(payload.condition)info(payload.condition);info('Исходный коэффициент: '+payload.odd+'. Текущий может отличаться.');
  status=add('Проверяю страницу…','muted');headingInfo=document.createElement('p');headingInfo.className='muted';detail.append(headingInfo);content.append(detail);
  tabButton=document.createElement('button');tabButton.type='button';tabButton.textContent='Показать вкладку «'+(payload.period||'Матч')+'»';tabButton.hidden=true;
  tabButton.addEventListener('click',()=>{scrolled=false;scan();const tab=findMarketTab(payload);if(tab)tab.scrollIntoView({block:'center',inline:'nearest',behavior:'smooth'});});
  content.append(tabButton);
  const retry=document.createElement('button');retry.type='button';retry.textContent='Найти';retry.addEventListener('click',()=>{scrolled=false;scan();});content.append(retry);shadow.append(section);document.body.append(panel);
  document.addEventListener('click',recordTabTap,true);
  const schedule=()=>{if(scheduled||closed)return;scheduled=true;setTimeout(()=>{scheduled=false;scan();},250);};
  observer=new MutationObserver(records=>{if(records.every(record=>bridgeOwnMutation(record,[panel,overlay])))return;if(cellBox)cellBox.hidden=true;targetCell=null;schedule();});observer.observe(document.body,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['data-event-id','data-factor-id','data-factor','data-line','data-param','data-pt','disabled','aria-disabled','aria-selected','aria-current','data-state','data-active','data-selected','aria-pressed','aria-expanded','style','class','hidden']});
  window.addEventListener('scroll',scheduleDraw,{capture:true,passive:true});window.addEventListener('resize',scheduleDraw,{passive:true});window.visualViewport?.addEventListener('resize',scheduleDraw,{passive:true});document.addEventListener('visibilitychange',bridgeResume);window.addEventListener('pageshow',bridgeResume);window.addEventListener('popstate',bridgeResume);timer=setInterval(scan,1500);scan();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
