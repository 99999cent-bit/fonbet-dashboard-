/* Offline regression checks: node tests/chat-v34-regression.cjs */
const fs=require('node:fs'),path=require('node:path');
function run(index,bridge){
 const check=(v,name)=>{if(!v)throw Error(name);passed.push(name);};
 const passed=[];
 for(const m of index.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)){if(m[1].trim())new Function(m[1]);}
 check(true,'index inline script syntax');
 new Function(bridge);check(true,'Bridge syntax');
 const cut=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+a.length);if(x<0||y<0)throw Error('Missing '+a);return s.slice(x,y);};
 const f=new Function('const CHAT_FD_CODES={"en.1":"PL"};let fd=false;const provHasKeys=()=>fd;'+cut(index,'function chatCyber(','function chatOpenName(')+'return {chatMatchDay,chatArchiveMatches,chatOpenLeague,setFD:v=>fd=v};')();
 const m={team1:'A',team2:'B',sportKey:'football',league:'England Premier League',start:Date.parse('2026-12-16T18:00Z')/1000},now=100000000;
 const O={day:'2026-12-16',matchNames:'A|B',league:'en.1',fdWanted:false,fetchedAt:now-1000};
 check(f.chatMatchDay(m)==='2026-12-16','match UTC day');
 check(f.chatMatchDay({...m,start:1e30})===null,'invalid timestamp rejected');
 check(f.chatArchiveMatches(m,O,now),'valid archive');
 check(!f.chatArchiveMatches({...m,team2:'C'},O,now),'changed teams rejected');
 check(!f.chatArchiveMatches({...m,start:m.start+86400},O,now),'changed date rejected');
 check(!f.chatArchiveMatches(m,{...O,fetchedAt:now-21600000},now),'expired cache rejected');
 check(!f.chatArchiveMatches(m,{...O,fetchedAt:now+1},now),'future cache rejected');
 f.setFD(true);check(!f.chatArchiveMatches(m,O,now),'source config change invalidates cache');f.setFD(false);
 const cup={...m,league:'England FA Cup'};
 check(f.chatArchiveMatches(cup,{...O,cupPreview:true},now),'cup preview valid');
 check(!f.chatArchiveMatches(m,{...O,cupPreview:true},now),'cup preview cannot become league model');
 check(f.chatOpenLeague({...m,league:'Spain La Liga Copa'})===null,'copa excluded from league');
 const g=new Function(cut(bridge,'function classifyHeadings(','// Price is reported')+'return classifyHeadings;')();
 const a={},b={},c={};
 const x=g([a,b],[b,c],b);
 check(x.length===1&&x[0].node===b&&x[0].kind==='verified','only chosen heading classified');
 check(g([a],[],null).length===0,'unrelated heading not marked');
 check(g([a,a],[a],null).length===1&&g([a,b],[a,b],null).length===0,'only unique uncertain heading');
 check(index.includes("const old = r?.prov==='chat'?[]:analyses.filter"),'Chat does not delete other analyst history');
 return passed;
}
const root=path.join(__dirname,'..');const passed=run(fs.readFileSync(path.join(root,'index.html'),'utf8'),fs.readFileSync(path.join(root,'chat-bridge.user.js'),'utf8'));console.log(passed.join('\n')+'\n'+passed.length+' checks passed');
