'use strict';
const assert=require('node:assert/strict');
const r=require('../sealed/market-report.json'),z=require('../sealed/zero-report.json');
assert.equal(r.active,false);assert.equal(z.active,false);
for(const [i,[name,v]] of Object.entries(Object.entries(r.periods))){
 assert.equal(v.total,[9029,3652,3494,1751][i]);assert.equal(v.n,[8242,3347,3226,1626][i]);
 assert.equal(Object.keys(v.markets).length,62);
 for(const m of Object.values(v.markets)){
  assert.equal(m.counts.reduce((x,y)=>x+y),v.n);
  for(const a of [m.program,m.trained,m.frequency])assert(a.n===v.n&&a.correct+a.errors===a.n&&a.logLoss>0&&a.brier>0);
 }
 console.log(name,v.total,v.n,v.seal);
}
const p=r.periods.final.markets;
assert.equal(r.model.weight,.25);
assert.equal(p['1X2'].program.correct,839);assert.equal(p['1X2'].trained.correct,838);
assert.equal(p['H1.5'].program.correct,977);assert.equal(p['H1.5'].trained.correct,992);
assert.equal(p['T0.5'].program.correct,1524);assert.equal(p['T0.5'].frequency.correct,1524);
assert.equal(z.next.n,145);assert.equal(z.next.program.actual,8);
console.log('Final',JSON.stringify(p['1X2']),JSON.stringify(z.next));
