// Native phase-play memory witness. No pixel readback occurs in this runner.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {launchBrowser} from './browser-session.mjs';
import {sampleProcessMemory} from './process-memory.mjs';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';
import {assertDiagnosticOutput} from './diagnostic-paths.mjs';

const input=path.resolve(process.argv[2]||fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url)));
const protectedFiles=[input,new URL(import.meta.url),...['browser-session.mjs','process-memory.mjs','diagnostic-output.mjs','diagnostic-paths.mjs'].map(name=>new URL(name,import.meta.url))];
const output=assertDiagnosticOutput(process.argv[3]||'plasma-reference-phase-memory.json',protectedFiles);
const preference=process.env.MEMORY_REFERENCE_READ_FREQUENTLY||'default',seconds=Number(process.env.MEMORY_SECONDS||60);
if(!['default','on','off'].includes(preference)||!Number.isFinite(seconds)||seconds<5||seconds>120)throw Error('Use default/on/off preference and bounded 5–120 seconds');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),bytes=fs.readFileSync(input);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-reference-memory-')),file=path.join(temp,'plasma-chamber-webgpu.html');fs.writeFileSync(file,bytes);
const ids=['physicalRefB','physicalRefE','physicalRefPhasePlot','physicalRefScalar'];
const report={schema:'prettyplasma.reference-phase-memory/1',startedAt:new Date().toISOString(),status:'starting',samples:[],seconds,
  scope:'Actual rf-cycle lesson and 80ms Play slowed RF phase control with normal 2D WebGPU/Canvas preview continuing. No readbacks or forced GC during measurement. Process RSS is not driver VRAM or hardware performance.',
  htmlSHA256:hash(bytes),harnessSHA256:hash(fs.readFileSync(fileURLToPath(import.meta.url))),
  driverSHA256:hash(fs.readFileSync(new URL('browser-session.mjs',import.meta.url))),samplerSHA256:hash(fs.readFileSync(new URL('process-memory.mjs',import.meta.url))),outputWriterSHA256:hash(fs.readFileSync(new URL('diagnostic-output.mjs',import.meta.url))),
  controls:{referencePreference:preference,referenceCanvasIDs:ids,viewportCSS:[640,360],quality:'low',particles:1000,rfOn:true,threeDInitialization:false,
    lesson:'rf-cycle',lessonDimensionOverride:'2d for this isolation fixture only',faradayDetails:'closed',readbacks:false}};
const persist=()=>writeDiagnosticJSON(output,report);
let browser;
try{
  const firstContext=preference==='default'?'':`(()=>{const original=HTMLCanvasElement.prototype.getContext,ids=new Set(${JSON.stringify(ids)});HTMLCanvasElement.prototype.getContext=function(type,options){return original.call(this,type,type==='2d'&&ids.has(this.id)?{...options,willReadFrequently:${preference==='on'}}:options);};})();`;
  browser=await launchBrowser({file,mode:'swiftshader',width:1440,height:1000,initScript:firstContext+`document.addEventListener('DOMContentLoaded',()=>{
    viewport.style.width='640px';viewport.style.height='360px';sim.dimension='2d';sim.quality='low';sim.particleCount=1000;sim.fxEnabled=false;
    syncVisualUI();resizeView();showRenderer();
  },{once:true});`});
  report.browser=browser.version;report.stage='document and 2D startup';await browser.call('Performance.enable');
  await browser.until(()=>browser.evaluate("document.readyState==='complete'&&!!gpu?.renderer&&sim.dimension==='2d'&&gpuDiagnostics.some(row=>row.stage==='2d-first-submit'&&row.status==='pass')"),30000);
  report.stage='lesson and phase playback';
  report.initial=await browser.evaluate(`(()=>{
    if(gpu.chamber||gpu.pendingChamber||gpu.started3D)throw Error('Phase isolation unexpectedly initialized 3D');
    const index=teachingGallery.steps.findIndex(step=>step.id==='rf-cycle');if(index<0)throw Error('Missing rf-cycle lesson');
    teachingIndex=index;teachingGallery.steps[index].dimension='2d';teachingSetMode('teaching');
    document.getElementById('physicalRefFaraday').open=false;
    const original=physicalReferenceRender;window.__phaseMemory={calls:0,lastPaintMs:0};
    physicalReferenceRender=function(){const start=performance.now();try{return original();}finally{__phaseMemory.calls++;__phaseMemory.lastPaintMs=performance.now()-start;}};
    if(!sim.rfOn)document.getElementById('toggleRF').click();document.getElementById('startProcess').click();
    document.getElementById('physicalRefBView').scrollIntoView({block:'center',behavior:'instant'});
    document.getElementById('physicalRefPlay').click();if(referenceTimer===null)throw Error('Actual phase-play control did not start');
    return {frame:sim.frame,gridBuilds:referenceBuilds,physical:structuredClone(teachingPresentation.physical),
      contextAttributes:Object.fromEntries(${JSON.stringify(ids)}.map(id=>[id,document.getElementById(id).getContext('2d').getContextAttributes()])),
      previewAttributes:preview.getContextAttributes(),adapter:gpuDiagnostics.find(row=>row.stage==='browser-adapter'&&row.status==='pass')?.message,
      status:statusEl.textContent};
  })()`);
  const expected=preference==='default'?null:preference==='on';
  for(const attributes of Object.values(report.initial.contextAttributes))if(expected!==null)assert.equal(attributes.willReadFrequently,expected);
  const take=async()=>{
    const sample=await browser.evaluate(`({frame:sim.frame,phase:teachingPresentation.physical.phase,referencePaints:__phaseMemory.calls,lastReferencePaintMs:__phaseMemory.lastPaintMs,
      gridBuilds:referenceBuilds,phasePlaying:referenceTimer!==null,playPressed:document.getElementById('physicalRefPlay').getAttribute('aria-pressed'),
      status:statusEl.textContent,resources:PlasmaProfile.resources(),pending:PlasmaProfile.pending(),dimension:teachingDimension(),hasChamber:!!gpu?.chamber,hasPendingChamber:!!gpu?.pendingChamber,
      processTime:sim.processTime,processClock:processClock.snapshot()})`);
    const metrics=await browser.call('Performance.getMetrics');sample.heap=Object.fromEntries(metrics.metrics.filter(row=>['JSHeapUsedSize','JSHeapTotalSize','Nodes','Documents','JSEventListeners'].includes(row.name)).map(row=>[row.name,row.value]));
    sample.memory=sampleProcessMemory(browser.processId,[os.tmpdir(),path.dirname(output)]);return sample;
  };
  report.status='running';report.stage='sampling';const start=performance.now();
  while(performance.now()-start<seconds*1000){
    const sample={elapsed:(performance.now()-start)/1000,...await take()};report.samples.push(sample);persist();
    const rss=sample.memory.processes?.find(row=>row.type==='gpu-process')?.residentBytes??0;
    console.log('reference '+sample.elapsed.toFixed(1)+'s GPU RSS '+(rss/1048576).toFixed(1)+'MiB, reference paints '+sample.referencePaints+', callbacks '+(sample.frame-report.initial.frame));
    assert.ok(sample.status.includes('WebGPU active'));assert.ok(sample.phasePlaying);assert.equal(sample.playPressed,'true');
    assert.equal(sample.gridBuilds,report.initial.gridBuilds);assert.equal(sample.hasChamber,false);assert.equal(sample.hasPendingChamber,false);
    if(rss>800*1048576){report.status='stopped-at-memory-budget';break;}
    await delay(Math.min(2000,Math.max(0,seconds*1000-(performance.now()-start))));
  }
  report.last=await take();report.elapsedSeconds=(performance.now()-start)/1000;report.stage='stop and post-interval forced GC';
  assert.ok(report.last.referencePaints>=Math.floor(report.elapsedSeconds*2),'Reference playback did not repeatedly paint');
  assert.ok(new Set([...report.samples,report.last].map(row=>row.phase)).size>1,'Reference phase did not progress');
  assert.ok(report.last.frame>report.initial.frame,'The normal main animation callbacks did not progress');
  await browser.evaluate('(async()=>{referenceStop();drawChamber=()=>{};gpu.renderer.draw=()=>{};await gpu.renderer.device.queue.onSubmittedWorkDone();})()');
  await browser.call('HeapProfiler.collectGarbage');await delay(500);report.afterForcedGC=await take();
  if(report.status==='running')report.status='complete';
  assert.deepEqual(browser.errors,[]);
}catch(error){report.status='failed';report.error=error.stack;report.failedAt=new Date().toISOString();
  if(browser){report.failureMemory=sampleProcessMemory(browser.processId,[os.tmpdir(),path.dirname(output)]);report.failureDiagnostics=browser.diagnostics();}
  process.exitCode=1;}
finally{
  try{
    if(browser){
      try{report.closed=await browser.evaluate('(()=>{referenceStop();const ledger=PlasmaProfile.session()?.ledger;gpuSession?.abort();return ledger?.snapshot()??null;})()');
        if(report.closed?.trackedLiveCount!==0){report.teardownError='Tracked allocations remain after teardown';report.status='failed';process.exitCode=1;}}
      catch(error){report.teardownError=error.message;report.status='failed';process.exitCode=1;}
      report.exceptions=[...browser.errors];report.diagnostics=browser.diagnostics();await browser.close();
    }
    report.finishedAt=new Date().toISOString();
    persist();
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
