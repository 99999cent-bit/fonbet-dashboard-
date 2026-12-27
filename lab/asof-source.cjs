'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {hash,plan}=require('./asof-download.cjs'),pins=require('./asof-pins.json');
const {split,codes}=require('../scripts/chat-csv.cjs');
const iso=x=>new Date(x).toISOString().slice(0,10);
const stamp=x=>{
 if(typeof x!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)?$/.test(x))return null;
 const bare=!/(Z|[+-]\d\d:\d\d)$/.test(x);
 // Unzoned local update: add a full day to the same wall time interpreted as UTC.
 const t=Date.parse(x+(bare?'Z':''));return Number.isFinite(t)?t+(bare?86400000:0):null;
};
function ligaRow(r,l,y){
 assert(r.leagueShortcut===l&&+r.leagueSeason===y&&r.matchIsFinished===true&&Number.isInteger(r.matchID));
 const start=Date.parse(r.matchDateTimeUTC),date=iso(start);
 assert(r.matchDateTimeUTC.endsWith('Z')&&date>=y+'-07-01'&&date<(y+1)+'-08-01',l+' '+y+' '+date);
 const ids=[r.team1.teamId,r.team2.teamId];assert(ids.every(x=>Number.isInteger(x)&&x>0)&&ids[0]!==ids[1]);
 function pair(id){
  const a=r.matchResults.filter(s=>+s.resultTypeID===id);
  if(a.length!==1)return null;
  const v=[a[0].pointsTeam1,a[0].pointsTeam2];
  return v.every(x=>Number.isInteger(x)&&x>=0&&x<=20)?v:null;
 }
 const ft=pair(2),ht=pair(1),score=ft?{ft}:null;
 if(ft&&ht&&ht.every((v,i)=>v<=ft[i]))score.ht=ht;
 const a=stamp(r.lastUpdateDateTime);
 return {id:String(r.matchID),date,start,team1:'t'+ids[0],team2:'t'+ids[1],season:y,
  at:a&&a>=start+90*60000?a:null,score};
}
function loadLiga(l){
 const rows=[],[a,b]=plan[l];
 for(let y=a;y<=b;y++){
  const k=l+'-'+y,buf=fs.readFileSync('asof-input/'+k+'.json');
  assert.equal(hash(buf),pins[k],'OpenLigaDB snapshot changed: '+k);
  const games=JSON.parse(buf);assert.equal(games.length,306);
  rows.push(...games.map(r=>ligaRow(r,l,y)));
 }
 return rows;
}
function csvRows(csv,c,y,at){
 const lines=csv.replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim()),header=split(lines[0]);
 const rows=[],by=new Map();
 for(const line of lines.slice(1)){
  const fields={},cells=split(line),get=k=>cells[header.indexOf(k)]||'';
  if(get('Div')!==c)continue;
  const [dd,mm,yy]=get('Date').split('/'),date=[yy.length===2?'20'+yy:yy,mm.padStart(2,'0'),dd.padStart(2,'0')].join('-');
  assert(iso(Date.parse(date))===date&&date>=y+'-07-01'&&date<(y+1)+(y===2019?'-09-01':'-07-01'));
  const team1=get('HomeTeam'),team2=get('AwayTeam');assert(team1&&team2&&team1!==team2);
  const id=JSON.stringify([date,team1,team2]);
  if(!by.has(id))rows.push({date,team1,team2});
  for(const [field,k] of Object.entries({shots:'S',onTarget:'ST',corners:'C',fouls:'F',yellow:'Y',red:'R',offside:'O'})){
   const v=['H'+k,'A'+k].map(t=>header.filter(n=>n===t).length===1&&/^\d{1,2}$/.test(get(t))?Number(get(t)):null);
   if(v.every(z=>Number.isInteger(z)&&z<=80))fields[field]=v;
  }
  if(fields.onTarget&&fields.shots&&fields.onTarget.some((x,i)=>x>fields.shots[i])){delete fields.onTarget;delete fields.shots;}
  if(by.has(id))assert.deepEqual(by.get(id),fields,'conflicting event stats');
  by.set(id,fields);
 }
 assert.equal(rows.length,by.size);
 assert(rows.length>=270&&rows.length<=380);
 return rows.map(({date,team1,team2})=>{
  const id=JSON.stringify([date,team1,team2]),fields=by.get(id);assert(fields);
  return {id,date,team1,team2,fields,season:y,at:at>Date.parse(date)?at:null};
 });
}
function loadCSV(c){
 const sources=JSON.parse(fs.readFileSync('csv-input/manifest.json')),a=[];
 for(let y=2018;y<=2025;y++){
  const k=c+'-'+y,entry=sources[k];assert(entry.sha256,k+' absent');
  const b=fs.readFileSync('csv-input/'+k+'.csv');assert.equal(hash(b),entry.sha256);
  let csv;try{csv=new TextDecoder('utf-8',{fatal:true}).decode(b);}catch{csv=new TextDecoder('windows-1252').decode(b);}
  a.push(...csvRows(csv,c,y,entry.at));
 }
 return a;
}
function load(kind,league){
 const rows=kind==='liga'?loadLiga(league):loadCSV(league);
 assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
 assert.equal(new Set(rows.map(r=>JSON.stringify([r.date,r.team1,r.team2]))).size,rows.length);
 return rows.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
function history(rows,date,season,kind){
 const key=kind==='liga'?'score':'fields',end=Date.parse(date),begin=end-(kind==='liga'?540:1095)*864e5;
 const lo=iso(begin),hi=iso(end-2*864e5);
 return rows.filter(r=>r.date>=lo&&r.date<=hi&&r.at&&r.at<end&&r[key]&&(kind==='liga'||r.season<season))
  .map(r=>({date:r.date,team1:r.team1,team2:r.team2,at:r.at,...(kind==='csv'?{season:r.season}:{}),[key]:r[key]}));
}
const groups=kind=>kind==='liga'?Object.keys(plan):Object.values(codes);
module.exports={load,history,groups,ligaRow,csvRows,stamp};
