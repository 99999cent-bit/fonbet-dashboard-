/* Offline Bridge checks: node tests/chat-bridge-v0111.cjs */
const fs=require('node:fs'),path=require('node:path');
function bridgeChecks(index,bridge){
 const checks=[],check=(v,n)=>{if(!v)throw Error(n);checks.push(n);};
 const a=bridge.indexOf('function bridgeOwnMutation('),b=bridge.indexOf('function drawRegion(',a);
 const own=new Function(bridge.slice(a,b)+'return bridgeOwnMutation;')();
 const child={},host={contains:x=>x===child},other={};
 check(own({target:host},[host]),'own host ignored');
 check(own({target:child},[host]),'own descendant ignored');
 check(!own({target:other},[host,null]),'external change observed');
 check(!own({target:other},[]),'empty ownership not ignored');
 check(bridge.includes('characterData:true'),'text changes observed');
 check(bridge.includes('targetCell=null;schedule()'),'changed DOM clears target');
 check(bridge.includes('requestAnimationFrame'),'scroll frames coalesced');
 check(index.includes("v==='0.11.2'")&&bridge.includes('@version      0.11.2'),'bridge handshake version synchronized');
 return checks;
}
const root=path.join(__dirname,'..');const checks=bridgeChecks(fs.readFileSync(path.join(root,'index.html'),'utf8'),fs.readFileSync(path.join(root,'chat-bridge.user.js'),'utf8'));console.log(checks.join('\n')+'\n'+checks.length+' checks passed');
