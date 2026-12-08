// Real WebGPU qualification of the existing graph in a second, planar host.
// No chamber renderer, process model, application UI or remote runtime loads.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './browser-session.mjs';
import {assertInlineSource} from './build-standalone.mjs';
import {assertDiagnosticOutput} from './diagnostic-paths.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const files=['src/profiling.js','src/vendor/xenofield.js','src/render/capture.js','tests/fixtures/optical-host.js'];
const sources=files.map(name=>{const text=fs.readFileSync(path.join(root,name),'utf8');assertInlineSource(text,name);return {name,text,sha256:createHash('sha256').update(text).digest('hex')};});
const protectedFiles=[...files.map(name=>path.join(root,name)),new URL(import.meta.url),...['browser-session.mjs','build-standalone.mjs','diagnostic-paths.mjs'].map(name=>new URL(name,import.meta.url))];
const output=assertDiagnosticOutput(process.argv[2]??'plasma-optical-host-browser.json',protectedFiles);
const imagePaths=new Map(['normal','plain','masked','degraded'].map(name=>[name,assertDiagnosticOutput(output+'.'+name+'.png',protectedFiles)]));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-optical-host-'));
const html='<!doctype html><meta charset="utf-8"><title>Independent optical host fixture</title><canvas id="output"></canvas>'+sources.map(s=>'<script>\n'+s.text+'</script>').join('');
const file=path.join(temp,'fixture.html');fs.writeFileSync(file,html);
const browser=await launchBrowser({file,mode:'swiftshader',width:640,height:480});
try{
  await browser.until(()=>browser.evaluate("document.readyState==='complete'&&typeof OpticalFixtureHost==='function'"));
  const result=await browser.evaluate(`(async()=>{
    if(typeof sim!=='undefined'||typeof PlasmaProcess!=='undefined'||typeof ChamberRenderer3D!=='undefined')throw Error('Fixture imports chamber/model state');
    const adapter=await navigator.gpu.requestAdapter();if(!adapter)throw Error('No WebGPU adapter');
    const timestamps=adapter.features.has('timestamp-query'),device=await adapter.requestDevice({requiredFeatures:timestamps?['timestamp-query']:[]});
    const validation=[];device.addEventListener('uncapturederror',e=>validation.push(e.error.message));
    const info=Object.fromEntries(['vendor','architecture','device','description','isFallbackAdapter'].map(key=>[key,adapter.info?.[key]??null]));
    const session=PlasmaProfile.attach(device,info),canvas=document.getElementById('output'),format=navigator.gpu.getPreferredCanvasFormat();
    const wait=async()=>{
      await device.queue.onSubmittedWorkDone();const deadline=performance.now()+4000;
      while(PlasmaProfile.pending()||PlasmaProfile.mode().readbacksPending){if(performance.now()>deadline)throw Error('Fixture queue/readback did not drain');await new Promise(r=>setTimeout(r,5));}
    };
    const capture=async(host,settings)=>{
      const frame=await host.draw(settings,0,'capture',true),bytes=frame.pixels;
      const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
      const pixel=(x,y)=>Array.from(bytes.subarray((Math.floor(y)*frame.width+Math.floor(x))*4,(Math.floor(y)*frame.width+Math.floor(x))*4+4));
      const colors=new Set();let nonblack=0;
      for(let i=0;i<bytes.length;i+=4){if(Math.max(bytes[i],bytes[i+1],bytes[i+2])>8)nonblack++;if(colors.size<4096)colors.add((bytes[i]<<16)|(bytes[i+1]<<8)|bytes[i+2]);}
      return {width:frame.width,height:frame.height,pixelSHA256:hash,colors:colors.size,nonblack,left:pixel(frame.width*.25,frame.height*.5),right:pixel(frame.width*.75,frame.height*.5),image:gpuReadbackCanvas(frame).toDataURL('image/png').split(',')[1]};
    };
    const neutral={depthEnabled:false,volumeEnabled:false,procCloudEnabled:false,distortionEnabled:false,feedbackEnabled:false,
      positiveEnabled:false,darkEnabled:false,colourEnabled:false,temporalEnabled:false,temporalSamples:'off',kineticDebug:'final',maskEnabled:false};
    const active={volumeEnabled:true,procCloudEnabled:true,feedbackEnabled:true};
    const host=new OpticalFixtureHost(device,canvas,format);device.pushErrorScope('validation');await host.init();
    PlasmaProfile.setMode(true,timestamps);PlasmaProfile.beginSample();
    for(let i=0;i<17;i++){host.draw(active);await wait();}
    const measured=PlasmaProfile.endSample(),metrics=host.graph.metrics(),normal=await capture(host,active),beforeResize=PlasmaProfile.resources();
    host.resize(160,80);host.draw(active);await wait();const resized={width:host.width,height:host.height,histories:host.graph.metrics().historyTracks};
    host.resize(128,96);host.draw(active);await wait();const afterResize=PlasmaProfile.resources();
    const plain=await capture(host,neutral),maskSettings={...neutral,maskEnabled:true,maskSourceA:'chamber-wall',maskSourceB:'constant'};
    host.draw(maskSettings);await wait();const masked=await capture(host,maskSettings),maskMetrics=host.graph.metrics();
    host.dispose();PlasmaProfile.setMode(false,false);await wait();const closed=PlasmaProfile.resources();
    const scoped=await device.popErrorScope();if(scoped)validation.push(scoped.message);

    // An explicitly injected unavailable effect must report degradation and
    // preserve this independent host's base image, including BGRA/RGBA readback.
    const otherFormat=format==='rgba8unorm'?'bgra8unorm':'rgba8unorm',compile=device.createRenderPipelineAsync;
    const second=new OpticalFixtureHost(device,canvas,otherFormat);device.pushErrorScope('validation');
    try{device.createRenderPipelineAsync=desc=>desc.label==='Kinetic distortion'?Promise.reject(Error('fixture injected unavailable distortion')):compile.call(device,desc);await second.init();}
    finally{device.createRenderPipelineAsync=compile;}
    const degraded={format:otherFormat,warnings:second.warnings,errors:second.graph.metrics().errors,frame:await capture(second,{...neutral,distortionEnabled:true})};
    const captureAtDisposal=second.draw(neutral,0,'capture',true).then(()=>({status:'fulfilled'}),e=>({status:'rejected',message:e.message}));
    second.dispose();await wait();const secondScoped=await device.popErrorScope();if(secondScoped)validation.push(secondScoped.message);
    PlasmaProfile.detach(device);const finalLedger=session.ledger.snapshot();device.destroy();
    return {scope:'Actual canonical optical graph in an independent planar host; real software WebGPU; controlled effect failure; no physical throughput claim',
      adapter:info,timestamps,format,measured,metrics,normal,resized,beforeResize,afterResize,plain,masked,maskMetrics,closed,degraded,finalLedger,captureAtDisposal:await captureAtDisposal,validation};
  })()`);
  for(const [name,frame] of [['normal',result.normal],['plain',result.plain],['masked',result.masked],['degraded',result.degraded.frame]]){
    fs.mkdirSync(path.dirname(output),{recursive:true});
    fs.writeFileSync(assertDiagnosticOutput(imagePaths.get(name),protectedFiles),Buffer.from(frame.image,'base64'));delete frame.image;
  }
  const report={schema:'prettyplasma.independent-optical-host/1',browser:browser.version,fixtureSHA256:createHash('sha256').update(html).digest('hex'),sources:sources.map(({name,sha256})=>({name,sha256})),...result,exceptions:browser.errors};
  fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
  assert.deepEqual(browser.errors,[]);assert.deepEqual(result.validation,[]);assert.deepEqual(result.metrics.errors,{});
  for(const pass of ['SceneAux','Depth Pyramid','Mask Router','Volume Density','Volume Light','Volume Raymarch','Cloud Density','Cloud Raymarch','Temporal','Depth FX','Volume Composite','Cloud Composite','Feedback','Positive Bloom','fixture HDR scene','fixture presentation'])assert.ok(result.measured.encodedPasses[pass]>0,'required native optical pass: '+pass);
  for(const frame of [result.normal,result.plain,result.masked,result.degraded.frame])assert.ok(frame.colors>32&&frame.nonblack>frame.width*frame.height*.8);
  assert.equal(result.beforeResize.totalBytes,result.afterResize.totalBytes);assert.equal(result.beforeResize.trackedLiveCount,result.afterResize.trackedLiveCount);
  assert.equal(result.resized.width,160);assert.equal(result.resized.height,80);
  assert.ok(result.maskMetrics.active);assert.equal(result.maskMetrics.passes['Mask Router'],1);
  assert.deepEqual(result.masked.left,result.plain.left,'wall mask preserves the selected left material');
  assert.ok(result.masked.right[0]<result.plain.right[0]-8,'wall mask attenuates the unselected right material');
  assert.equal(result.degraded.frame.pixelSHA256,result.plain.pixelSHA256,'unavailable distortion preserves base pixels in the other presentation format');
  assert.match(result.degraded.errors.distortion,/injected unavailable/);assert.equal(result.degraded.warnings.length,1);
  assert.equal(result.closed.totalBytes,0);assert.equal(result.closed.trackedLiveCount,0);assert.equal(result.finalLedger.totalBytes,0);assert.equal(result.finalLedger.trackedLiveCount,0);
  assert.equal(result.captureAtDisposal.status,'rejected');
  assert.match(result.captureAtDisposal.message,/destroyed|unmapped|retired/i);
  if(result.timestamps)assert.ok(result.measured.counts.timestampSamples>=2);else assert.equal(result.measured.counts.timestampSamples,0);
  assert.equal(result.measured.counts.timestampErrors,0);
  console.log('PASS independent optical host: native formats, semantic routing, volume/temporal passes, timestamps, resize, degradation, restart and complete teardown');
}finally{await browser.close();fs.rmSync(temp,{recursive:true,force:true});}
