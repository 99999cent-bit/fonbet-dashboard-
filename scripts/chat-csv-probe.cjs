// Optional read-only smoke check, no real forecasts persisted.
const L=require('./chat-learning.cjs'),{runCsv}=require('./chat-csv.cjs');
const now=Date.now();
runCsv(L,{alternates:{}},L.season(new Date(now).toISOString().slice(0,10)),now).then(r=>{
 console.log(JSON.stringify({sources:r.sources,observed:r.observed,captured:r.total}));
 if(!Object.values(r.sources).some(s=>s.status==='ok'&&s.fixtures==='ok'))throw Error('No current league with fixtures feed');
}).catch(e=>{console.error(e.message);process.exitCode=1;});
