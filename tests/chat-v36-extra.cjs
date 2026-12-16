/* Offline regression checks: node tests/chat-v36-extra.cjs */
const fs=require('node:fs'),path=require('node:path');
function run36Extra(s,bridge){
 const check=(v,n)=>{if(!v)throw Error(n);checks.push(n)},checks=[],cut=(z,a,b)=>{const i=z.indexOf(a),j=z.indexOf(b,i+a.length);if(i<0||j<0)throw Error(a);return z.slice(i,j)};
 const f=new Function(cut(s,'function chatProspectiveMetrics(','function chatProspectiveHtml(')+'return {chatTemperature,chatCalibrationAudit};')();
 const p=f.chatTemperature([.6,.3,.1],1.1);check(Math.abs(p.reduce((a,b)=>a+b,0)-1)<1e-10&&p[0]<.6,'temperature preserves simplex');
 check(!f.chatCalibrationAudit([]).ready,'insufficient calibration history');
 const rows=Array.from({length:300},(_,i)=>({at:100+i*100,verifiedAt:150+i*100,method:'Ансамбль 180/360 дней + поправка низких счетов',p:[.6,.3,.1],y:i%3}));
 check(f.chatCalibrationAudit(rows).ready,'chronological training and two holdout blocks');
 check(!f.chatCalibrationAudit(rows.map(x=>({...x,verifiedAt:1000000}))).ready,'delayed outcomes cannot leak into training');
 const stable=f.chatCalibrationAudit(rows);check(stable.scores.length===2&&stable.train===200&&stable.test===100,'two independent holdout blocks');
 const name=cut(bridge,'const norm=s=>','const visible='),norm=cut(bridge,'const normalizeLabel=','function labelMatches(');
 const helpers=cut(bridge,'function scopeOf(','function cellTextMatches(');
 const g=new Function(name+norm+helpers+'return groupMatches;')();
 const q={period:'',t1:'Alpha',t2:'Beta'},tot={group:'тотал',team:''},hand={group:'фора',team:''};
 check(g('Тотал (основное время)',tot,q),'goal total recognized');
 check(!g('Тотал угловых',tot,q),'corners total not confused with goals');
 check(!g('Тотал жёлтых карточек',tot,q),'cards total not confused with goals');
 check(!g('Фора по ударам',hand,q),'shot handicap not confused with goals');
 check(s.includes("activeAnalyses().filter(a=>a.prov==='chat'&&(!a.final||a.snapshot?.evaluation&&a.via!=='fonbet')"),'official result queue includes no-pick reports');
 check(s.includes("if(source==='fonbet')x.verifiedAt=Date.now()"),'official result time recorded');
 check(s.includes("v==='0.11.2'")&&bridge.includes('@version      0.11.2'),'Bridge handshake');
 new Function(bridge);for(const m of s.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))if(m[1].trim())new Function(m[1]);check(true,'script syntax');
 return checks;
}
const root=path.join(__dirname,'..'),checks=run36Extra(fs.readFileSync(path.join(root,'index.html'),'utf8'),fs.readFileSync(path.join(root,'chat-bridge.user.js'),'utf8'));console.log(checks.join('\n')+'\n'+checks.length+' checks passed');
