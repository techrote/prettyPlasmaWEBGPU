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
  const lifecycle=await browser.evaluate(`(()=>{
    const originalHidden=Object.getOwnPropertyDescriptor(document,'hidden');let hidden=false;
    Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
    const read=()=>({ne:sim.ne,etchDepth:sim.etchDepth,maskRemain:sim.maskRemain,processTime:sim.processTime,running:sim.running,rfOn:sim.rfOn});
    const results=[];
    try{for(const resetWhileHidden of [false,true]){
      const base=resetWhileHidden?200000:100000;window.__testNow=base;hidden=false;
      Object.assign(sim,structuredClone(initialSim));processClock.reset(base);processClock.setPaused(false,base);previousFrame=0;
      document.getElementById('toggleRF').click();document.getElementById('startProcess').click();
      const before=processClock.snapshot(),history=[];
      const at=(time,label,action)=>{window.__testNow=base+time;action();history.push({time,label,state:read(),paused:processClock.snapshot().paused});};
      at(73,'visible frame',()=>renderLoop(window.__testNow));
      at(137,'hide',()=>{hidden=true;document.dispatchEvent(new Event('visibilitychange'));});
      const frozen=read();
      at(149,'hidden callback',()=>renderLoop(window.__testNow));
      at(178,'hidden pagehide',()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
      at(225,'hidden callback',()=>renderLoop(window.__testNow));
      at(500,'hidden pageshow',()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
      const beforeHiddenReset=read();
      if(resetWhileHidden){
        at(600,'hidden wafer reset',()=>document.getElementById('resetProcess').click());
        at(620,'hidden start',()=>document.getElementById('startProcess').click());
      }
      const resumedState=read();
      at(713,'duplicate hidden event',()=>document.dispatchEvent(new Event('visibilitychange')));
      at(951,'resume',()=>{hidden=false;document.dispatchEvent(new Event('visibilitychange'));renderLoop(window.__testNow);});
      const justResumed=read();
      at(1001,'duplicate visible pageshow',()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
      at(1018,'visible frame',()=>renderLoop(window.__testNow));
      at(1107,'pagehide before visibility event',()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
      const pageFrozen=read();
      at(30000,'frozen page callback',()=>renderLoop(window.__testNow));
      const stillPageFrozen=read();
      at(61107,'page restored',()=>{window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));renderLoop(window.__testNow);});
      const justRestored=read();
      at(61232,'post-restore frame',()=>renderLoop(window.__testNow));
      const after=processClock.snapshot();
      const elapsed=Object.fromEntries(['simulatedSeconds','pendingSeconds','discardedSeconds','suspendedSeconds','overloads'].map(key=>[key,after[key]-before[key]]));
      results.push({resetWhileHidden,history,frozen,beforeHiddenReset,resumedState,justResumed,pageFrozen,stillPageFrozen,justRestored,final:read(),elapsed});
    }}finally{if(originalHidden)Object.defineProperty(document,'hidden',originalHidden);else delete document.hidden;}
    return results;
  })()`);
  for(const row of lifecycle){
    compare(row.beforeHiddenReset,row.frozen,'hidden interval');compare(row.justResumed,row.resumedState,'resume instant');
    compare(row.stillPageFrozen,row.pageFrozen,'pagehide interval');compare(row.justRestored,row.pageFrozen,'pageshow instant');
    compare(row.final.processTime,row.resetWhileHidden ? .281 : .418,'visible process duration');
    compare(row.elapsed.simulatedSeconds,.418,'admitted clock duration');compare(row.elapsed.suspendedSeconds,60.814,'excluded hidden duration');
    compare(row.elapsed.pendingSeconds,0,'settled fraction');compare(row.elapsed.discardedSeconds,0,'no unreported lost time');assert.equal(row.elapsed.overloads,0);
    assert.ok(row.history.filter(x=>x.label==='hide'||x.label==='hidden pageshow'||x.label==='frozen page callback').every(x=>x.paused));
    assert.ok(row.history.filter(x=>x.label==='resume'||x.label==='page restored').every(x=>!x.paused));
  }
  assert.deepEqual(browser.errors,[]);
  fs.writeFileSync('plasma-process-browser.json',JSON.stringify({htmlSha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),browser:browser.version,scope:'Actual offline Canvas application and event handlers with controlled timestamps, UI events and synthetic visibility/page lifecycle events; no GPU/performance claim',cases,lifecycle,errors:browser.errors},null,2)+'\n');
  console.log('PASS actual UI event-time process replay at 5/10/30/60/144/240 Hz, reset/recipe boundaries and hidden/page lifecycle sequences');
}finally{await browser.close();}
