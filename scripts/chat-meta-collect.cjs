const fs=require('fs'),path=require('path'),crypto=require('crypto');
const out=process.argv[3]||'.v315-data',input=process.argv[4]||'.v313-data';fs.mkdirSync(out,{recursive:true});
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);return html.slice(i,j);};
const lib=new Function(cut('function chatOpenName(','function chatOpenSeason(')+cut('function chatPastRows(','function chatJointMarket(')+cut('/* Historical replay:','function chatProspectiveSample(')+'return {chatBlindDataset,chatBlindScore,chatModelBundle,chatForecastDist,chatJointThree,chatMetaFeatures};')();
const leagues=['en.1','de.1','fr.1','it.1','es.1'],load=(s,l)=>JSON.parse(fs.readFileSync(path.join(input,s+'_'+l+'.json'))).matches,prev=s=>(+s.slice(0,4)-1)+'-'+s.slice(2,4);
const season=process.argv[2];if(!['2022-23','2023-24','2024-25','2025-26','2026-27'].includes(season))throw Error('season');
const features=[],truth=[],skips={};for(const league of leagues){const d=lib.chatBlindDataset(load(prev(season),league),load(season,league),'2026-12-17');let n=0,s=0;
 for(const t of d.schedule){if(!d.truth.has(t.key))continue;const past=d.history.filter(r=>r.date<t.date&&lib.chatBlindScore(r));const S=lib.chatModelBundle(past,[t.h,t.a],t.date,league);
 if(!S?.variants||S.A.restDays>45||S.B.restDays>45||(Date.parse(t.date)-S.lastLeague)/864e5>35){s++;continue;}
 const F=lib.chatForecastDist(S,{sportKey:'football',status:'upcoming'},{rem:1}),x=lib.chatMetaFeatures(S,past,[t.h,t.a],t.date);if(!F?.dist||!x){s++;continue;}
 const id=league+'|'+t.key;features.push({id,date:t.date,league,x,p:lib.chatJointThree(F.dist)});const [a,b]=d.truth.get(t.key);truth.push({id,y:a>b?0:a===b?1:2});n++;
 }skips[league]=s;console.log(season,league,n,s);}
const write=(k,x)=>{const file=path.join(out,season+'-'+k+'.json');const b=JSON.stringify(x)+'\n';fs.writeFileSync(file,b,{flag:'wx'});console.log(k,crypto.createHash('sha256').update(b).digest('hex'));};
write('features',features);write('truth',truth);console.log('counts',features.length,JSON.stringify(skips));
