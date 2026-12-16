/* Offline tests: node tests/chat-v35-regression.cjs */
const fs=require('node:fs'),path=require('node:path');
function run35(index,bridge){
 const passed=[],check=(v,n)=>{if(!v)throw Error(n);passed.push(n);},eq=(x,y)=>Math.abs(x-y)<1e-10;
 const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);if(i<0||j<0)throw Error('Missing '+a);return s.slice(i,j);};
 const audit=new Function(cut(index,'function chatSourceAudit(','function chatCupFit(')+'return chatSourceAudit;')();
 const a={src:'A',lh:1.5,la:1.2,auditRows:[{t:1,h:'a',a:'b',x:1,y:0},{t:2,h:'b',a:'a',x:2,y:2}]};
 const b={...a,src:'B',auditRows:[{t:1,h:'a',a:'b',x:1,y:0},{t:2,h:'b',a:'a',x:2,y:2}]};
 check(audit(a,b).overlap===2&&!audit(a,b).conflict,'matching archive scores');
 const c={...b,auditRows:[{t:1,h:'a',a:'b',x:2,y:0}]};
 check(audit(a,c).mismatches===1&&audit(a,c).conflict,'contradictory score blocks confidence');
 check(audit(a,{...b,auditRows:[]}).overlap===0,'no overlap reported');
 check(audit(a,{...b,lh:3}).lambdaConflict,'parameter conflict detected');
 check(audit(a,null)===null,'missing source not misrepresented');
 const q=new Function(cut(index,'function chatMatchQuality(','function chatHistory(')+'return chatMatchQuality;')();
 const rs=[{p:{mid:'1'},prob:.8,y:1},{p:{mid:'1'},prob:.6,y:1},{p:{mid:'2'},prob:.8,y:0}];
 check(q(rs).n===2&&eq(q(rs).brier,.37),'equal match weighted Brier');
 check(q([]).n===0&&q([]).brier===null,'empty history');
 check(q([{p:{},prob:.5,y:1}]).n===0,'missing match excluded');
 const f=new Function(cut(index,'function chatEventIdentity(','function chatFallbackStats(')+'return {chatEventIdentity,chatMarketSnapshot,chatFreshExternal};')();
 const m={id:1,sportKey:'football',league:'League',team1:'A',team2:'B',start:10,odds:{X:3,'П1':2},status:'upcoming',score:'0:0'},x={identity:f.chatEventIdentity(m),at:1000};
 check(f.chatFreshExternal(m,x,1001),'fresh event statistics');
 check(!f.chatFreshExternal({...m,start:11},x,1001),'rescheduled event rejects statistics');
 check(!f.chatFreshExternal(m,x,1801000),'expired event statistics');
 check(!f.chatFreshExternal(m,x,999),'future cache timestamp rejected');
 check(f.chatMarketSnapshot(m)===f.chatMarketSnapshot({...m,odds:{'П1':2,X:3}}),'odds order irrelevant');
 check(f.chatMarketSnapshot(m)!==f.chatMarketSnapshot({...m,odds:{X:4,'П1':2}}),'price change detected');
 check(f.chatMarketSnapshot(m)!==f.chatMarketSnapshot({...m,team2:'C'}),'participant change detected');
 const live=new Function(cut(index,'function chatLiveInfo(','function chatLiveState(')+'return chatLiveInfo;')();
 check(live({...m,blocked:true}).state===null,'blocked event no forecast');
 check(live(m).state.rem===1,'upcoming unblocked event valid');
 const model=new Function(cut(index,'function chatOpenName(','function chatOpenSeason(')+cut(index,'// v3: date-safe','const chatLigaCache=')+'return {chatLeagueFit,chatJoint,chatPastRows};')();
 const teams=['A','B','C','D','E','F','G','H'],rows=[];
 for(let i=0;i<120;i++){const h=i%8,a=(h+1+Math.floor(i/8)%7)%8;rows.push({date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),team1:teams[h],team2:teams[a],score:{ft:[i%4,(i+1)%3]}});}
 const fit=model.chatLeagueFit(rows,['A','B'],'2026-06-01',180);
 check(!!fit&&fit.A.w+fit.A.d+fit.A.l===fit.A.n&&fit.B.w+fit.B.d+fit.B.l===fit.B.n,'form WDL counts match sample');
 check(fit.A.restDays>=0&&fit.B.restDays>=0,'date interval nonnegative');
 check(eq(model.chatJoint(fit.lh,fit.la,fit.rho).reduce((s,c)=>s+c[2],0),1),'joint probabilities sum to one');
 return passed;
}
const root=path.join(__dirname,'..');const passed=run35(fs.readFileSync(path.join(root,'index.html'),'utf8'),fs.readFileSync(path.join(root,'chat-bridge.user.js'),'utf8'));console.log(passed.join('\n')+'\n'+passed.length+' checks passed');
