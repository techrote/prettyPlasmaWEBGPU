// Native reference-canvas keys and the real opt-in browser recovery debounce.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {findChromium,launchBrowser} from './browser-session.mjs';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';
if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No Chromium executable');
  console.log('SKIP reference recovery browser smoke: set CHROME_BIN');process.exit(0);
}
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const browser=await launchBrowser({file,initScript:`
  window.requestAnimationFrame=()=>1;window.cancelAnimationFrame=()=>{};
  window.__referenceRecoveryWrites=[];
  const originalWrite=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){const result=originalWrite.call(this,key,value);if(key==='prettyplasma.teaching-recovery/1')__referenceRecoveryWrites.push({at:performance.now(),value});return result;};
`}),run=browser.evaluate;
const evidence={scope:'Actual Chromium Canvas arrow keys, native checkbox actions and real localStorage writes; controlled animation clock, no GPU or crash-recovery claim',browser:browser.version.product,
  htmlSha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),started:new Date().toISOString(),selections:[]};
const persist=()=>writeDiagnosticJSON('plasma-reference-recovery-browser.json',evidence);
async function ready(){await browser.until(()=>run("document.readyState==='complete'&&typeof teachingRecoveryFlush==='function'"));}
async function key(name){
  const [code,vk,text]=name==='Space'?['Space',32,' ']:[name,{ArrowRight:39,ArrowLeft:37}[name]];
  await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key:name==='Space'?' ':name,code,windowsVirtualKeyCode:vk,...(text?{text}:{})});
  await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key:name==='Space'?' ':name,code,windowsVirtualKeyCode:vk});
}
async function focus(id){await run('(()=>{const e=document.getElementById('+JSON.stringify(id)+');e.focus();if(document.activeElement!==e||!e.getClientRects().length)throw Error("Unavailable keyboard target");})()');}
async function setup(){await run(`(()=>{
  teachingSetMode('teaching');referenceStop();
  Object.assign(teachingPresentation.physical,{enabled:true,B:true,E:true,heat:true,scalarKind:'B',profileKind:'B',profileAxis:'u',profileAtlas:true,faradaySweep:'radius',probeU:0,probeV:0,offset:0,faradayRadius:40});
  for(const detail of document.querySelectorAll('#teachingPanel details'))detail.open=true;
  physicalReferenceRender();window.__referenceRecoveryLab=JSON.stringify(sim);
})()`);}
async function before(){return run('({physical:JSON.stringify(teachingPresentation.physical),stored:localStorage.getItem(TEACHING_RECOVERY_KEY),writes:__referenceRecoveryWrites.length,at:performance.now()})');}
async function after(prior){return run(`(()=>{
  const text=localStorage.getItem(TEACHING_RECOVERY_KEY),stored=text?JSON.parse(text):null;
  const step=stored?(stored.drafts.find(d=>d.id===stored.selected)||stored.gallery.steps.find(s=>s.id===stored.selected)):null;
  return {physical:JSON.stringify(teachingPresentation.physical),stored:text,writes:__referenceRecoveryWrites.length-${prior.writes},
    firstWriteMs:__referenceRecoveryWrites[${prior.writes}]?.at-${prior.at},pending:teachingRecoveryTimer!==null,
    copyMatches:!!step&&JSON.stringify(step.physical)===JSON.stringify(teachingPresentation.physical),labUnchanged:JSON.stringify(sim)===__referenceRecoveryLab};
})()`);}
const waitDebounce=()=>run('new Promise(resolve=>setTimeout(resolve,900))');
try{
  await ready();await setup();await focus('teachingRecoveryEnabled');await key('Space');
  assert.equal(await run("document.getElementById('teachingRecoveryEnabled').checked&&localStorage.getItem(TEACHING_RECOVERY_PREF)==='1'"),true);
  await run('teachingRecoveryFlush();true');
  for(const id of ['physicalRefB','physicalRefE','physicalRefHeat','physicalRefScalar','physicalRefProfile','physicalRefAtlas','physicalRefFluxSweep','physicalRefEmfSweep']){
    await focus(id);const prior=await before();await key('ArrowRight');
    const immediate=await after(prior);await waitDebounce();const result=await after(prior);
    const row={id,changed:result.physical!==prior.physical,queued:immediate.pending,immediateWrites:immediate.writes,...result};evidence.selections.push(row);persist();
    assert.ok(row.changed&&row.queued&&row.copyMatches&&row.labUnchanged,id+' must recover the actual keyboard selection');
    assert.equal(row.immediateWrites,0);assert.equal(row.writes,1);assert.ok(row.firstWriteMs>=700);assert.equal(row.pending,false);
  }
  await focus('physicalRefB');const burstBefore=await before();const timers=[];
  for(let i=0;i<3;i++){await key('ArrowRight');timers.push(await run('teachingRecoveryTimer'));}
  const burstImmediate=await after(burstBefore);await waitDebounce();evidence.burst={...await after(burstBefore),timers,immediateWrites:burstImmediate.writes};
  assert.ok(timers.every(value=>value!==null&&value===timers[0]));assert.equal(evidence.burst.immediateWrites,0);assert.equal(evidence.burst.writes,1);assert.ok(evidence.burst.copyMatches&&evidence.burst.labUnchanged);

  await focus('teachingRecoveryEnabled');await key('Space');const offBefore=await before();await focus('physicalRefB');await key('ArrowLeft');await waitDebounce();
  evidence.optOut=await after(offBefore);assert.equal(evidence.optOut.writes,0);assert.equal(evidence.optOut.pending,false);assert.equal(evidence.optOut.stored,offBefore.stored);assert.notEqual(evidence.optOut.physical,offBefore.physical);assert.ok(evidence.optOut.labUnchanged);

  // Reload with a prior enabled copy: startup protection must win over the
  // new key handler, even while the freshly opened lesson changes locally.
  await run("localStorage.setItem(TEACHING_RECOVERY_PREF,'1');true");await browser.call('Page.reload');await ready();await setup();
  assert.equal(await run('teachingRecoveryPending&&document.getElementById("teachingRecoveryEnabled").checked'),true);
  const protectedBefore=await before();await focus('physicalRefB');await key('ArrowRight');await waitDebounce();
  evidence.protectedCopy=await after(protectedBefore);assert.equal(evidence.protectedCopy.writes,0);assert.equal(evidence.protectedCopy.pending,false);assert.equal(evidence.protectedCopy.stored,protectedBefore.stored);assert.notEqual(evidence.protectedCopy.physical,protectedBefore.physical);assert.ok(evidence.protectedCopy.labUnchanged);
  evidence.errors=browser.errors;assert.deepEqual(evidence.errors,[]);evidence.status='passed';evidence.ended=new Date().toISOString();persist();
  console.log('PASS eight native reference-key recovery routes, one-write debounce, opt-out, protected reload and unchanged Laboratory state');
}catch(error){evidence.status='failed';evidence.error=error.stack;evidence.errors=browser.errors;evidence.ended=new Date().toISOString();persist();throw error;}
finally{await browser.close();}
