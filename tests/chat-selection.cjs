'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const h=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);assert.ok(i>=0&&j>i,a);return h.slice(i,j);};
const rankCode=cut('function scanRank(','function scanConfigText('),marketCode=cut('function scanMarketAllowed(','function readScan(');
const evOf=(p,push,odd)=>p*odd+push-1,riskFrom=new Function(h.match(/function riskFrom\(p\)\{[^\n]*\}/)[0]+';return riskFrom;')();
const divOf=new Function(cut('function divOf(','/* как обычно заканчиваются')+'return divOf;')();
const core=new Function('divOf','riskFrom','normMk','evOf','kellyOf',marketCode+rankCode+cut('function finalizeChatBets(','async function analyzeSingleMatch(')+'return {chatSelectBets,chatSelectionInfo,chatSelectionDelta,scanRank,finalizeChatBets};')(divOf,riskFrom,String,evOf,()=>0);
const {chatSelectBets,finalizeChatBets}=core;
const f=(policy='safe',min=.7,risks=['low','medium','high'],types=[])=>({policy,min,risks:risks.slice(),types:new Set(types),limit:60,topN:10,date:{},sports:new Set(),sport:'all'});
const b=(market,prob,odds)=>({market,prob,odds,reason:'synthetic fixture'});
const all=[b('ИТ2М(0.5)',50.6,2.3),b('ИТ2М(1.5)',85.1,1.27),b('ТБ(2.5)',72,1.6),b('П1',66,1.9)];
const model=()=>({allBets:all,data:{chatMarkets:all,calculation:{lambdaAway:.68},evaluation:null,facts:[],summary:'fixture',no_bet_reason:''}});
const initial=JSON.stringify(all);
assert.equal(chatSelectBets(all,f())[0].market,'ИТ2М(1.5)');
assert.equal(chatSelectBets(all,f('value',.5,['medium'],['Инд. тотал']))[0].market,'ИТ2М(0.5)');
assert.deepEqual(chatSelectBets(all,f('safe',.9)),[]);
assert.deepEqual(chatSelectBets(all,f('safe',.7,['low'],['Тотал больше'])).map(x=>x.market),['ТБ(2.5)']);
assert.equal(chatSelectBets(all,f('value',.5,['low']))[0].market,'ТБ(2.5)');
assert.deepEqual(chatSelectBets([b('Z',80,1.5),b('A',80,1.5)],f()).map(x=>x.market),['A','Z']);
assert.deepEqual(chatSelectBets([b('A',80,1.5),b('Z',80,1.5)],f()).map(x=>x.market),['A','Z']);
assert.deepEqual(chatSelectBets([b('x',NaN,2),b('y',80,Infinity),b('z',100,2)],f()),[]);
assert.equal(JSON.stringify(all),initial,'candidate probabilities must not be changed');
const outside=[b('A',50,3),b('B',55,3),b('C',60,3),b('D',90,1.2)];
assert.deepEqual(chatSelectBets(outside,f('value',.7,['low'])).map(x=>x.market),['D'],'filter must run before top-three truncation');
const capture=(cfg,rows)=>({selection:core.chatSelectionInfo(cfg,rows,chatSelectBets(rows,cfg),chatSelectBets(rows,cfg).slice(0,3)),chatMarkets:rows.map(x=>({...x,odd:x.odds}))});
assert.match(core.chatSelectionDelta(capture(f(),all),capture(f(),all)),/не изменились/);
assert.match(core.chatSelectionDelta(capture(f(),all),capture(f('value',.5),all)),/изменились фильтры/);
assert.match(core.chatSelectionDelta(capture(f(),all),capture(f(),all.map(x=>({...x,odds:x.odds+.01,prob:x.prob-.01})))),/изменилась линия рынков; изменились расчётные вероятности/);

for(const policy of ['safe','value','balanced']){
  const cfg=f(policy,.5),d={bets:[{market:'unrelated',prob:99,odds:10}]},local=model();
  finalizeChatBets({},d,null,cfg,local,true);
  assert.deepEqual(d.bets.map(x=>[x.market,x.prob,x.odds]),chatSelectBets(all,cfg).slice(0,3).map(x=>[x.market,x.prob,x.odds]));
  assert.equal(d.selection.ranked[0].market,d.bets[0].market);
  assert.equal(d.calculation.lambdaAway,.68);
}
{
  const d={bets:[{market:'ТБ(2.5)',prob:99}]};
  finalizeChatBets({},d,{bets:[{market:'ИТ2М(1.5)',keep:false}]},f(),model(),true);
  assert.equal(d.bets.length,0,'critic must not substitute a different first market');
  assert.match(d.no_bet_reason,/остановила/);
  const x={bets:[],no_bet_reason:'insufficient information'};
  finalizeChatBets({},x,null,f(),model(),true);
  assert.equal(x.bets.length,0);
}
{
  const d={bets:[]};
  finalizeChatBets({},d,null,f('safe',.9),model(),false);
  assert.equal(d.bets.length,0);assert.equal(d.selection.matched,0);
}
// Exercise the real express pipeline on two independent synthetic fixtures.
const m1={id:'1',team1:'A',team2:'B',sportKey:'football',status:'upcoming',score:'0:0',odds:Object.fromEntries(all.map(x=>[x.market,x.odds])),league:'Test',sportIcon:'',start:123};
const m2={...m1,id:'2',team1:'C',team2:'D',odds:{...m1.odds}};
const byId={'1':m1,'2':m2};
const snap=m=>JSON.stringify([m.id,m.status,m.score,Object.entries(m.odds).sort()]);
const deps={
  readScan:()=>f(),chatCyber:()=>false,ssisFor:async()=>null,chatCanLoadArchive:()=>false,chatLoadOpen:async()=>null,
  poolMap:async(xs,n,fn)=>Promise.all(xs.map(fn)),matchById:byId,scanEventAllowed:()=>true,chatLocal:()=>model(),
  chatMarketSnapshot:snap,chatSelectBets:core.chatSelectBets,chatSelectionInfo:core.chatSelectionInfo,scanRank:core.scanRank,
  scanConfigText:()=>'',normName:String,betConditions:()=>null,analysisSnapshot:x=>x.data,
  ssisText:()=>'',describeBet:(m,k)=>k,evOf,chatEventIdentity:m=>m.id,fmtStart:()=>'',chatPartnerConfig:()=>({ready:false}),
  chatLiveInfo:()=>({state:{rem:1}}),expressMath:()=>null
};
const express=new Function(...Object.keys(deps),cut('async function buildChatExpressResult(','async function buildExpress(')+'return buildChatExpressResult;')(...Object.values(deps));
// Real top-line selection, with a minimal UI and no network.
const topOutput={innerHTML:'',textContent:'',html:'',insertAdjacentHTML(where,html){this.html=html;}},no=()=>{};
const topDeps={...deps,parsedMatches:[m1,m2],topScore:()=>0,$:()=>topOutput,Date:{now:()=>0},aiCfg:{analyst:'chat'},window:{scrollTo:no},
  analysisJob:()=>({state:'loading'}),analysisStage:no,analysisFinish:Object.assign,analysisProgressHtml:()=>'',pickHeadingAttrs:(id,k)=>' data-test="'+id+'|'+k+'"',
  fmtTimer:()=>'',pct:p=>String(p),esc:String,betConditionHtml:()=>'',compactFb:()=>'',pickNavButton:()=>'',keyOrder:()=>[],modelOf:()=>null};
const makeTop=new Function(...Object.keys(topDeps),'let topAnalysisJob=null;'+cut('async function analyzeTopLine(','</script>')+'return analyzeTopLine;');
(async()=>{
  for(const policy of ['safe','value','balanced']){
    const cfg=f(policy,.5),expected=chatSelectBets(all,cfg)[0];
    const d={bets:[]};finalizeChatBets({},d,null,cfg,model());
    const result=await express([m1,m2],2,false,cfg.risks,()=>{},cfg);
    assert.deepEqual(result.legs.map(x=>x.market),[expected.market,expected.market]);
    assert.deepEqual(result.legs.map(x=>x.p),[d.bets[0].prob/100,d.bets[0].prob/100]);
    assert.equal(result.legs[0].snapshot.selection.ranked[0].market,expected.market);
    topOutput.html='';await makeTop(...Object.values({...topDeps,readScan:()=>cfg}))('upcoming');
    assert.match(topOutput.html,new RegExp('data-test="1\\|'+expected.market.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'"'));
    assert.equal((topOutput.html.match(/data-test=/g)||[]).length,2);
  }
  // Old filter snapshots are immutable when UI settings change.
  const info=core.chatSelectionInfo(f(),all,chatSelectBets(all,f()),chatSelectBets(all,f()).slice(0,1));
  assert.equal(info.min,.7);assert.equal(info.ranked[0].market,'ИТ2М(1.5)');
  assert.equal(JSON.stringify(all),initial);
  console.log('Unified Chat selection: single, express, top, filter before cutoff, stable ties, external veto, frozen probabilities OK');
})().catch(e=>{console.error(e);process.exitCode=1;});
