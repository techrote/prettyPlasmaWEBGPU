// Real browser event handlers and render loop, with deterministic timestamps.
// This is a timing/correctness witness, not a throughput benchmark.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './browser-session.mjs';
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const browser=await launchBrowser({file,initScript:`window.__testNow=0;Object.defineProperty(performance,'now',{value:()=>window.__testNow});window.requestAnimationFrame=()=>1;window.cancelAnimationFrame=()=>{};`});
try{
  await browser.until(()=>browser.evaluate("document.readyState==='complete'&&typeof processClock!=='undefined'"));
  const cases=await browser.evaluate(`(()=>{
    const results=[],read=()=>({ne:sim.ne,ni:sim.ni,etchDepth:sim.etchDepth,maskRemain:sim.maskRemain,processTime:sim.processTime,running:sim.running,rfOn:sim.rfOn,power:sim.icpPower});
    let base=0;
    for(const hz of [5,10,30,60,144,240]){
      base+=10000;window.__testNow=base;Object.assign(sim,structuredClone(initialSim));processClock.reset(base);previousFrame=0;
      const clicks=[[15,'toggleRF'],[105,'startProcess'],[333,'power'],[481,'recipe'],[755,'stopProcess'],[803,'startProcess'],[911,'toggleRF'],[1003,'toggleRF'],[1127,'resetProcess'],[1175,'startProcess']];
      const frames=Array.from({length:Math.floor(hz*1.5)},(_,i)=>({t:(i+1)*1000/hz,frame:true}));
      const events=[...frames,...clicks.map(([t,id])=>({t,id}))].sort((a,b)=>a.t-b.t||Number(a.frame)-Number(b.frame));
      const history=[];
      for(const event of events){window.__testNow=base+event.t;
        if(event.frame)renderLoop(window.__testNow);
        else{
          if(event.id==='power'){const e=document.getElementById('icpPower');e.value='2000';e.dispatchEvent(new Event('change',{bubbles:true}));}
          else if(event.id==='recipe'){document.getElementById('gasRecipe').value='si_shallow';document.getElementById('applyRecipe').click();}
          else document.getElementById(event.id).click();
          history.push({event:event.id,t:event.t,state:read()});
        }
      }
      window.__testNow=base+1500;settleProcessInputs();results.push({hz,history,final:read()});
    }
    return results;
  })()`);
  function compare(a,b,location){
    if(typeof a==='number')assert.ok(Math.abs(a-b)<=2e-11*Math.max(1,Math.abs(a),Math.abs(b)),location+': '+a+' vs '+b);
    else if(a&&typeof a==='object')for(const key of Object.keys(a))compare(a[key],b[key],location+'.'+key);
    else assert.equal(a,b,location);
  }
  for(const row of cases.slice(1)){compare(row.history,cases[0].history,row.hz+' Hz events');compare(row.final,cases[0].final,row.hz+' Hz final');}
  assert.deepEqual(browser.errors,[]);
  fs.writeFileSync('plasma-process-browser.json',JSON.stringify({htmlSha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),browser:browser.version,scope:'Actual offline Canvas application with controlled timestamps and UI events; no GPU/performance claim',cases,errors:browser.errors},null,2)+'\n');
  console.log('PASS actual UI event-time process replay at 5/10/30/60/144/240 Hz, reset and recipe boundaries');
}finally{await browser.close();}
