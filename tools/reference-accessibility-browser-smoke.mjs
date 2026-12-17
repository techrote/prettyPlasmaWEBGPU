// Computed Chromium semantics and native keyboard controls on the actual
// standalone reference lab. This does not claim spoken screen-reader testing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {findChromium,launchBrowser} from './browser-session.mjs';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';
import {teachingScrollFixture} from './teaching-scroll-fixture.mjs';

if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No Chromium executable');
  console.log('SKIP reference accessibility browser smoke: set CHROME_BIN');process.exit(0);
}
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const browser=await launchBrowser({file,initScript:'window.requestAnimationFrame=()=>1;window.cancelAnimationFrame=()=>{};'}),run=browser.evaluate;
const evidence={scope:'Actual Canvas document, computed Chromium accessibility tree, native keys and observed DOM mutations; no spoken assistive-technology or GPU qualification',
  browser:browser.version.product,htmlSha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),controls:[],ranges:[],checkboxes:[],selections:[]};
const persist=()=>writeDiagnosticJSON('plasma-reference-accessibility-browser.json',evidence);
async function semantics(selector){
  const object=await browser.call('Runtime.evaluate',{expression:'document.querySelector('+JSON.stringify(selector)+')'});
  const tree=await browser.call('Accessibility.getPartialAXTree',{objectId:object.result.objectId,fetchRelatives:false});
  const node=tree.nodes.find(node=>!node.ignored);
  if(!node)throw Error('Control is absent from the accessibility tree: '+selector);
  return {role:node.role.value,name:node.name?.value,value:node.value?.value,properties:Object.fromEntries((node.properties??[]).map(p=>[p.name,p.value.value]))};
}
async function focus(selector){
  await run('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');e.scrollIntoView({block:"center",behavior:"instant"});e.focus({preventScroll:true});if(document.activeElement!==e)throw Error("Control did not receive focus");})()');
}
async function press(name){
  const modifiers=name==='Shift+Tab'?8:0;
  const [key,code,vk,text]=({Enter:['Enter','Enter',13,'\r'],Space:[' ','Space',32,' '],Tab:['Tab','Tab',9],ArrowRight:['ArrowRight','ArrowRight',39],ArrowLeft:['ArrowLeft','ArrowLeft',37],ArrowUp:['ArrowUp','ArrowUp',38]})[modifiers?'Tab':name];
  await browser.call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:vk,modifiers,...(text?{text}:{})});
  await browser.call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk,modifiers});
}
try{
  await browser.until(()=>run("document.readyState==='complete'&&typeof physicalReferenceRender==='function'"));
  const setup=await run(`(()=>{
    teachingSetMode('teaching');window.__referenceAXLab=JSON.stringify(sim);
    const p=teachingPresentation.physical;
    Object.assign(p,{enabled:true,B:true,E:true,heat:true,trace:true,neutral:true,electron:true,ion:true,production:true,potential:true,sheath:true,impact:true,
      slab:true,energy:true,energyUseProbe:false,worldFields:true,worldSection:true,worldProbe:true,worldFaraday:true,scalarKind:'B',scalarScale:'fixed',profileKind:'B',profileAtlas:true,
      gauss:true,gaussWorld:true,gaussConvergence:true,faradaySweep:'radius',mode:'rf',phase:0});
    for(const d of document.querySelectorAll('#physicalRefPanel details'))d.open=true;physicalReferenceRender();
    let index=0;for(const e of document.querySelectorAll('#physicalRefPanel input,#physicalRefPanel select,#physicalRefPanel button'))e.dataset.axWitness=String(++index);
    return {controls:[...document.querySelectorAll('#physicalRefPanel input,#physicalRefPanel select,#physicalRefPanel button')].filter(e=>e.getClientRects().length).map(e=>({
      selector:'[data-ax-witness="'+e.dataset.axWitness+'"]',id:e.id,key:e.dataset.phys??null,type:e.type,disabled:e.disabled,
      value:e.type==='checkbox'?e.checked:e.value,min:e.type==='range'?Number(e.min):null,max:e.type==='range'?Number(e.max):null})),
      outputs:[...document.querySelectorAll('#physicalRefPanel output')].filter(e=>e.getClientRects().length).map(e=>e.id),
      actionStatuses:[...document.querySelectorAll('#physicalRefPanel p[role="status"]')].filter(e=>e.getClientRects().length).map(e=>e.id)};
  })()`);
  for(const control of setup.controls){
    const row={...control,ax:await semantics(control.selector)};evidence.controls.push(row);
    assert.ok(row.ax.name?.trim(),'Unnamed reference control: '+JSON.stringify(control));
    if(control.type==='range'){
      assert.equal(row.ax.role,'slider');
      // Chromium exposes these bounds through its float accessibility values.
      assert.ok(Math.abs(row.ax.properties.valuemin-control.min)<1e-6);assert.ok(Math.abs(row.ax.properties.valuemax-control.max)<1e-6);
      assert.ok(Math.abs(Number(row.ax.value)-Number(control.value))<1e-6,control.key+' accessible value');
    }else if(control.type==='checkbox'){
      assert.equal(row.ax.role,'checkbox');assert.equal(row.ax.properties.checked,String(control.value));
    }
  }
  assert.ok(evidence.controls.length>=116,'The audit must expose every reference instrument');
  evidence.outputs=[];for(const id of setup.outputs){
    const row={id,ax:await semantics('#'+id),explicitLive:await run('document.getElementById('+JSON.stringify(id)+').getAttribute("aria-live")')};evidence.outputs.push(row);
    assert.equal(row.ax.role,'status');assert.equal(row.explicitLive,'off');assert.ok(!row.ax.properties.live||row.ax.properties.live==='off',id+' passive readout');
  }
  assert.equal(evidence.outputs.length,15);
  evidence.actionStatuses=[];for(const id of setup.actionStatuses){
    const row={id,ax:await semantics('#'+id)};evidence.actionStatuses.push(row);assert.equal(row.ax.role,'status');assert.equal(row.ax.properties.live,'polite',id+' deliberate action status');
  }

  // All currently visible, enabled generated ranges take an ordinary keyboard
  // increment and return exactly to their original UI/model value and focus.
  for(const control of setup.controls.filter(c=>c.type==='range'&&!c.disabled)){
    await focus(control.selector);
    const before=await run('(()=>{const e=document.querySelector('+JSON.stringify(control.selector)+');return {value:Number(e.value),step:Number(e.step),max:Number(e.max)};})()');
    const forward=before.value+before.step<=before.max?'ArrowRight':'ArrowLeft',back=forward==='ArrowRight'?'ArrowLeft':'ArrowRight',direction=forward==='ArrowRight'?1:-1;
    await press(forward);
    const after=await run('({input:Number(document.querySelector('+JSON.stringify(control.selector)+').value),model:teachingPresentation.physical['+JSON.stringify(control.key)+'],focused:document.activeElement===document.querySelector('+JSON.stringify(control.selector)+')})');
    await press(back);
    const restored=await run('Number(document.querySelector('+JSON.stringify(control.selector)+').value)');
    const row={key:control.key,before:before.value,expected:before.value+direction*before.step,...after,restored};evidence.ranges.push(row);
    assert.ok(Math.abs(row.input-row.expected)<1e-8&&Math.abs(row.model-row.expected)<1e-8,control.key+' keyboard update');
    assert.ok(row.focused);assert.ok(Math.abs(restored-before.value)<1e-8,control.key+' return');
  }
  // The two conditional fixed-scale ranges use the same native path when their
  // corresponding magnitude-map quantity is selected.
  for(const [kind,key] of [['E','scalarEExp'],['heat','scalarHeatExp']]){
    await run('(()=>{const e=document.querySelector("[data-phys=scalarKind]");e.value='+JSON.stringify(kind)+';e.dispatchEvent(new Event("change",{bubbles:true}));})()');
    const selector='[data-phys='+key+']',ax=await semantics(selector);assert.ok(ax.name);assert.equal(ax.role,'slider');
    await focus(selector);const before=await run('teachingPresentation.physical['+JSON.stringify(key)+']');await press('ArrowRight');
    const after=await run('teachingPresentation.physical['+JSON.stringify(key)+']');await press('ArrowLeft');
    evidence.ranges.push({key,before,after,conditional:true});assert.equal(after,before+.25);
  }
  await run('(()=>{const e=document.querySelector("[data-phys=scalarKind]");e.value="B";e.dispatchEvent(new Event("change",{bubbles:true}));})()');
  for(const key of ['B','neutral','worldFields','energyUseProbe','gaussConvergence']){
    const selector='[data-phys='+key+']';await focus(selector);const before=await run('teachingPresentation.physical['+JSON.stringify(key)+']');await press('Space');
    const row=await run('({key:'+JSON.stringify(key)+',checked:document.querySelector('+JSON.stringify(selector)+').checked,model:teachingPresentation.physical['+JSON.stringify(key)+'],focused:document.activeElement===document.querySelector('+JSON.stringify(selector)+')})');
    evidence.checkboxes.push(row);assert.equal(row.checked,!before);assert.equal(row.model,!before);assert.ok(row.focused);await press('Space');
  }

  for(const phase of [0,90,180,270]){
    const selector='[data-reference-phase="'+phase+'"]';await focus(selector);await press('Enter');
    assert.equal(await run('teachingPresentation.physical.phase'),phase);assert.equal((await semantics(selector)).properties.pressed,'true');
  }
  evidence.phaseKeys=true;
  for(const id of ['physicalRefB','physicalRefE','physicalRefHeat','physicalRefScalar','physicalRefProfile','physicalRefAtlas','physicalRefFluxSweep','physicalRefEmfSweep']){
    await focus('#'+id);await press('ArrowRight');
    const row=await run('({id:'+JSON.stringify(id)+',focused:document.activeElement.id==='+JSON.stringify(id)+',message:document.getElementById("physicalRefSelectionStatus").textContent,visible:!!document.getElementById("physicalRefSelectionStatus").getClientRects().length})');
    evidence.selections.push(row);assert.ok(row.focused&&row.visible);assert.match(row.message,/^Selected /);
  }
  await run('teachingPresent(true);teachingOpenInstrument("faraday",true);true');await focus('#physicalRefFluxSweep');await press('ArrowLeft');
  evidence.lectureSelection=await run('({visible:!!document.getElementById("physicalRefSelectionStatus").getClientRects().length,focused:document.activeElement.id==="physicalRefFluxSweep",message:document.getElementById("physicalRefSelectionStatus").textContent})');
  assert.ok(evidence.lectureSelection.visible&&evidence.lectureSelection.focused);assert.match(evidence.lectureSelection.message,/Selected disk radius/);
  await run('teachingPresent(false);teachingFocusInstrument=null;teachingReferenceUX();true');
  // A held/repeated boundary key must not repeatedly replace an identical live
  // message, and a conductor-excluded point must not be announced as valid.
  evidence.excluded=await run(`(()=>{
    const p=teachingPresentation.physical,found=referenceGrid.samples.find(s=>!s.g&&s.u>-135);
    if(!found)return null;p.probeU=found.u-15;p.probeV=found.v;physicalReferenceRender();return {u:found.u,v:found.v};
  })()`);
  assert.ok(evidence.excluded,'The sampled grid must include a conductor-excluded keyboard target');
  await focus('#physicalRefB');await press('ArrowRight');evidence.excluded.message=await run('document.getElementById("physicalRefSelectionStatus").textContent');assert.match(evidence.excluded.message,/Conductor-excluded sample/);
  await run('(()=>{teachingPresentation.physical.probeU=135;physicalReferenceRender();})()');await focus('#physicalRefB');await press('ArrowRight');
  await run('window.__sampleMutations=0;window.__sampleObserver=new MutationObserver(rows=>__sampleMutations+=rows.length);__sampleObserver.observe(document.getElementById("physicalRefSelectionStatus"),{childList:true,characterData:true,subtree:true});true');
  await press('ArrowRight');assert.equal(await run('__sampleMutations'),0);await run('__sampleObserver.disconnect();true');

  // Count actual mutations while the real 80ms Play control is running. Passive
  // telemetry continues to update, but no polite status is continuously reset.
  await run(`(()=>{
    window.__referenceLiveMutations={};for(const e of document.querySelectorAll('#physicalRefPanel output,#physicalRefPanel p[role=status]'))__referenceLiveMutations[e.id]=0;
    window.__referenceObserver=new MutationObserver(rows=>{for(const row of rows){const e=row.target.nodeType===1?row.target:row.target.parentElement;const target=e.closest?.('output,p[role=status]');if(target&&Object.hasOwn(__referenceLiveMutations,target.id))__referenceLiveMutations[target.id]++;}});
    __referenceObserver.observe(document.getElementById('physicalRefPanel'),{subtree:true,childList:true,characterData:true});
    window.__selectionBeforePlayback=document.getElementById('physicalRefSelectionStatus').textContent;window.__phaseBeforePlayback=teachingPresentation.physical.phase;
  })()`);
  await focus('#physicalRefPlay');await press('Space');
  assert.equal((await semantics('#physicalRefPlay')).properties.pressed,'true');
  await run('new Promise(resolve=>setTimeout(resolve,480))');
  evidence.playback=await run('({phase:teachingPresentation.physical.phase,advanced:teachingPresentation.physical.phase!==__phaseBeforePlayback,selectionRetained:document.getElementById("physicalRefSelectionStatus").textContent===__selectionBeforePlayback,mutations:__referenceLiveMutations})');
  await focus('[data-phys=phase]');await press('ArrowRight');
  evidence.playback.stoppedByPhaseKey=await run('referenceTimer===null&&document.getElementById("physicalRefPlay").getAttribute("aria-pressed")==="false"');
  await run('__referenceObserver.disconnect();true');
  persist();assert.ok(evidence.playback.advanced&&evidence.playback.selectionRetained&&evidence.playback.stoppedByPhaseKey);
  assert.ok(evidence.playback.mutations.physicalRefCost>=2,'The witness must observe actual repeated paints');
  for(const id of setup.actionStatuses)assert.equal(evidence.playback.mutations[id],0,id+' changed during automatic playback');
  assert.equal(await run('document.activeElement.dataset.phys'),'phase');
  await run('(()=>{teachingPresentation.physical.probeV=0;physicalReferenceRender();})()');
  assert.equal(await run('document.getElementById("physicalRefSelectionStatus").textContent'),'','Changed geometry clears the previous selection status');

  // Browser preference changes can arrive while the page is idle. They must
  // update actual button availability without an unrelated reference edit.
  await focus('#physicalRefPlay');await press('Space');
  assert.equal(await run('referenceTimer!==null'),true);
  await browser.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await browser.until(()=>run('referenceTimer===null&&document.getElementById("physicalRefPlay").disabled'));
  evidence.reducedMotion={stoppedPhase:await run('teachingPresentation.physical.phase'),disabled:(await semantics('#physicalRefPlay')).properties.disabled};
  assert.equal(evidence.reducedMotion.disabled,true);
  await run('new Promise(resolve=>setTimeout(resolve,180))');
  assert.equal(await run('teachingPresentation.physical.phase'),evidence.reducedMotion.stoppedPhase,'reduced motion stops automatic phase changes');
  await focus('[data-reference-phase="270"]');await press('Enter');
  await focus('[data-phys=phase]');await press('ArrowRight');
  evidence.reducedMotion.manualPhase=await run('teachingPresentation.physical.phase');assert.equal(evidence.reducedMotion.manualPhase,271);
  await browser.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await browser.until(()=>run('!document.getElementById("physicalRefPlay").disabled'));
  evidence.reducedMotion.noAutomaticResume=await run('referenceTimer===null');assert.ok(evidence.reducedMotion.noAutomaticResume);
  await focus('#physicalRefPlay');await press('Enter');assert.equal(await run('referenceTimer!==null'),true);await press('Enter');
  evidence.reducedMotion.nativeRestartAndPause=await run('referenceTimer===null&&document.getElementById("physicalRefPlay").getAttribute("aria-pressed")==="false"');
  assert.ok(evidence.reducedMotion.nativeRestartAndPause);
  evidence.scroll={};await teachingScrollFixture({run,press,until:browser.until,
    resize:(width,height)=>browser.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false})},evidence.scroll);
  evidence.labUnchanged=await run('JSON.stringify(sim)===__referenceAXLab');assert.ok(evidence.labUnchanged);
  evidence.errors=browser.errors;assert.deepEqual(evidence.errors,[]);evidence.status='passed';persist();
  console.log('PASS '+evidence.controls.length+' named reference controls, '+evidence.ranges.length+' native ranges, checkboxes/phase/sample keys, quiet live telemetry and retained deliberate feedback');
}catch(error){evidence.status='failed';evidence.error=error.stack;evidence.errors=browser.errors;persist();throw error;}
finally{await browser.close();}
