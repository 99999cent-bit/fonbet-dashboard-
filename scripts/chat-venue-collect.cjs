// Rebuild new venue features using the previously fixed cohort; strictly pre-day histories.
// Usage: node scripts/chat-venue-collect.cjs SEASON ARCHIVE_DIR BASE_FEATURE_DIR OUTPUT_DIR
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);return html.slice(i,j);};
const lib=new Function(cut('function chatOpenName(','function chatOpenSeason(')+cut('function chatPastRows(','function chatJointMarket(')+cut('/* Historical replay:','function chatProspectiveSample(')+'return {chatBlindDataset,chatBlindScore,chatVenueFeatures};')();
const [season,archive,base,out]=process.argv.slice(2);
if(!/^20\d\d-\d\d$/.test(season||'')||!archive||!base||!out)throw Error('arguments');
const prev=(+season.slice(0,4)-1)+'-'+season.slice(2,4),load=(s,l)=>JSON.parse(fs.readFileSync(path.join(archive,s+'_'+l+'.json'))).matches;
const cohort=JSON.parse(fs.readFileSync(path.join(base,season+'-features.json'))),rows=[];
for(const league of [...new Set(cohort.map(r=>r.league))]){
 const d=lib.chatBlindDataset(load(prev,league),load(season,league),'2026-12-17'),by=new Map(d.schedule.map(t=>[league+'|'+t.key,t]));
 for(const r of cohort.filter(r=>r.league===league)){
  const t=by.get(r.id);if(!t)throw Error('missing fixture '+r.id);
  const past=d.history.filter(g=>g.date<t.date&&lib.chatBlindScore(g)),f=lib.chatVenueFeatures(past,[t.h,t.a],t.date,r.x);
  rows.push({...r,venue:f});
 }
 console.log(season,league,rows.length);
}
const b=JSON.stringify(rows)+'\n';fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,season+'-venue.json'),b,{flag:'wx'});console.log(rows.length,rows.filter(r=>r.venue).length,crypto.createHash('sha256').update(b).digest('hex'));
