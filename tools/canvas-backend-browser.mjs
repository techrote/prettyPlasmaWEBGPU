// Native browser pixel comparison of the Canvas first-context preference.
// Fresh contexts and a same-preference repeat distinguish backend rasterization
// differences from mutable drawing state. This readback test is not a memory run.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './browser-session.mjs';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';
import {assertDiagnosticOutput} from './diagnostic-paths.mjs';

const input=path.resolve(process.argv[2]||fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url)));
const protectedFiles=[input,new URL(import.meta.url),...['browser-session.mjs','diagnostic-output.mjs','diagnostic-paths.mjs'].map(name=>new URL(name,import.meta.url))];
const output=assertDiagnosticOutput(process.argv[3]||'plasma-canvas-backend.json',protectedFiles);
const imageLabels=['schematic-720x480-0','schematic-320x240-0',...['physicalRefB','physicalRefE','physicalRefPhasePlot','physicalRefScalar'].map(id=>id+'-45'),'field-45-1'];
const imagePaths=new Map(imageLabels.flatMap(label=>['off','on'].map(preference=>{
  const key=label+'.'+preference;return [key,assertDiagnosticOutput(output+'.'+key+'.png',protectedFiles)];
})));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const inputBytes=fs.readFileSync(input),temp=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-canvas-pixels-')),file=path.join(temp,'plasma-chamber-webgpu.html');fs.writeFileSync(file,inputBytes);
const report={schema:'prettyplasma.canvas-backend-pixels/1',startedAt:new Date().toISOString(),status:'starting',
  scope:'Actual Chromium/SwiftShader Canvas pixels using fresh contexts with explicit willReadFrequently false/true. A same-false repeat checks deterministic paint. Readbacks occur after each paint; these observations are not memory or physical-hardware performance evidence.',
  htmlSHA256:hash(inputBytes),harnessSHA256:hash(fs.readFileSync(fileURLToPath(import.meta.url))),
  driverSHA256:hash(fs.readFileSync(new URL('browser-session.mjs',import.meta.url))),
  controls:{raf:'disabled for deterministic paints',webgpu:'normal 2D host startup and first submission',threeDInitialization:false,referenceCanvasReplacement:'isolated paint only; does not qualify replaced event handlers'},
  schematic:[],reference:[],field:[]};
let browser;
const persist=()=>writeDiagnosticJSON(output,report);
function saveImages(row,label){
  if(!row.images)return row;
  row.png={};for(const [preference,data] of Object.entries(row.images)){
    const key=label+'.'+preference;assert.ok(imagePaths.has(key),'Unregistered Canvas screenshot: '+key);
    const file=assertDiagnosticOutput(imagePaths.get(key),protectedFiles),bytes=Buffer.from(data.split(',')[1],'base64');
    fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,bytes);row.png[preference]={file,sha256:hash(bytes)};
  }
  delete row.images;return row;
}
try{
  browser=await launchBrowser({file,mode:'swiftshader',width:1440,height:1000,
    initScript:'window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{};'});
  report.browser=browser.version;report.stage='startup';
  await browser.until(()=>browser.evaluate("document.readyState==='complete'&&typeof drawChamber==='function'"));
  report.startup=await browser.evaluate(`(async()=>{
    sim.dimension='2d';sim.quality='low';sim.particleCount=1000;sim.fxEnabled=false;syncVisualUI();resizeView();showRenderer();
    await startGPU();if(!gpu?.renderer||gpu.chamber||gpu.pendingChamber)throw Error('Expected only the normal 2D WebGPU host');
    const hash=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
    const sample=async (canvas,png=false)=>{
      const ctx=canvas.getContext('2d'),bytes=ctx.getImageData(0,0,canvas.width,canvas.height).data;
      return {bytes,width:canvas.width,height:canvas.height,attributes:ctx.getContextAttributes(),sha256:await hash(bytes),png:png?canvas.toDataURL('image/png'):null};
    };
    const compare=(a,b)=>{
      if(a.width!==b.width||a.height!==b.height)throw Error('Mismatched pixel dimensions');
      let changedChannels=0,changedPixels=0,maxChannelDelta=0,squared=0,compositedSquared=0,compositedMaxDelta=0,compositedChangedPixels=0;
      const background=[8,19,27];
      for(let p=0;p<a.bytes.length;p+=4){let changed=false;for(let c=0;c<4;c++){
        const delta=Math.abs(a.bytes[p+c]-b.bytes[p+c]);if(delta){changedChannels++;changed=true;}
        maxChannelDelta=Math.max(maxChannelDelta,delta);squared+=delta*delta;
      }if(changed)changedPixels++;
        let visibleChange=false;for(let c=0;c<3;c++){
          const blend=x=>Math.round((x.bytes[p+c]*x.bytes[p+3]+background[c]*(255-x.bytes[p+3]))/255);
          const delta=Math.abs(blend(a)-blend(b));if(delta)visibleChange=true;compositedSquared+=delta*delta;compositedMaxDelta=Math.max(compositedMaxDelta,delta);
        }if(visibleChange)compositedChangedPixels++;
      }
      return {changedChannels,changedPixels,maxChannelDelta,meanSquareError:squared/a.bytes.length,
        composited:{backgroundRGB:background,changedPixels:compositedChangedPixels,maxChannelDelta:compositedMaxDelta,meanSquareError:compositedSquared/(a.bytes.length/4*3)}};
    };
    const summarise=(off,repeat,on)=>({width:off.width,height:off.height,offSHA256:off.sha256,offRepeatSHA256:repeat.sha256,onSHA256:on.sha256,
      offAttributes:off.attributes,onAttributes:on.attributes,samePreferenceRepeat:compare(off,repeat),differentPreference:compare(off,on),images:off.png&&on.png?{off:off.png,on:on.png}:undefined});
    const layerNames=['glass','base','chuck','supports','wafer','gas','volume','sheath','neutral','ions','electrons','products','top','showerhead','field','coil','etch'];
    const presentations=[null,{layers:Object.fromEntries(layerNames.map(key=>[key,true]))},{layers:{field:true}},{layers:{coil:true}},{layers:{field:true,coil:true,glass:true,wafer:true}},{layers:{}}];
    const mount=document.createElement('section');mount.style='position:fixed;inset:0;background:#08131b;z-index:2147483647;overflow:auto';document.body.append(mount);
    const make=(width,height,frequent)=>{const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;mount.replaceChildren(canvas);canvas.getContext('2d',{willReadFrequently:frequent});return canvas;};
    const replace=(id,frequent)=>{const old=document.getElementById(id),canvas=old.cloneNode(false);old.replaceWith(canvas);canvas.getContext('2d',{willReadFrequently:frequent});return canvas;};
    window.__canvasPreferenceWitness={sample,compare,summarise,presentations,make,replace,mount};
    return {status:statusEl.textContent,diagnostics:gpuDiagnostics,contextAttributes:preview.getContextAttributes()};
  })()`);
  persist();report.stage='schematic paints';
  for(const [width,height] of [[720,480],[320,240],[1440,960]])for(let index=0;index<6;index++){
    const row=await browser.evaluate(`(async()=>{
      const a=__canvasPreferenceWitness,state={...structuredClone(initialSim),rfOn:true,running:false,time:2.125};PlasmaProcess.advance(state,1.25);
      const render=async frequent=>{const canvas=a.make(${width},${height},frequent);drawChamber(canvas,a.presentations[${index}],state,true);return a.sample(canvas,${index===0&&width<=720});};
      const off=await render(false),repeat=await render(false),on=await render(true);
      return {case:${index},...a.summarise(off,repeat,on)};
    })()`);
    report.schematic.push(saveImages(row,'schematic-'+width+'x'+height+'-'+index));persist();
  }
  report.stage='reference preparation';
  report.referenceSetup=await browser.evaluate(`(()=>{
    const a=__canvasPreferenceWitness;a.mount.remove();
    const index=teachingGallery.steps.findIndex(step=>step.id==='rf-cycle');if(index<0)throw Error('Missing rf-cycle lesson');
    teachingIndex=index;teachingGallery.steps[index].dimension='2d';teachingSetMode('teaching');
    document.getElementById('physicalRefFaraday').open=false;
    return {id:teachingPresentation.id,dimension:teachingDimension(),gridBuilds:referenceBuilds,physical:structuredClone(teachingPresentation.physical)};
  })()`);
  for(const phase of [0,45,90,180,270]){
    report.stage='reference phase '+phase;
    const rows=await browser.evaluate(`(async()=>{
      const a=__canvasPreferenceWitness,ids=['physicalRefB','physicalRefE','physicalRefPhasePlot','physicalRefScalar'];
      teachingPresentation.physical.phase=${phase};
      const render=async frequent=>{
        const canvases=ids.map(id=>a.replace(id,frequent));referenceScalarDrawKey=null;physicalReferenceRender();
        return Promise.all(canvases.map(canvas=>a.sample(canvas,${phase===45})));
      };
      const off=await render(false),repeat=await render(false),on=await render(true);
      return ids.map((id,i)=>({id,phase:${phase},...a.summarise(off[i],repeat[i],on[i])}));
    })()`);
    report.reference.push(...rows.map(row=>saveImages(row,row.id+'-'+phase)));persist();
  }
  report.stage='teaching field paints';
  for(const angle of [0,45,90])for(const polarity of [1,-1]){
    const row=await browser.evaluate(`(async()=>{
      const a=__canvasPreferenceWitness;teachingPresentation.fieldStudy=true;
      document.getElementById('teachingFieldPlane').value=${JSON.stringify(String(angle))};
      document.getElementById('teachingFieldPolarity').value=${JSON.stringify(String(polarity))};
      if(document.getElementById('teachingFieldPlane').value!==${JSON.stringify(String(angle))}||document.getElementById('teachingFieldPolarity').value!==${JSON.stringify(String(polarity))})throw Error('Unsupported field-study control value');
      const render=async frequent=>{const canvas=a.replace('teachingFieldCanvas',frequent);teachingFieldDrawn=false;teachingFieldRender();return a.sample(canvas,${angle===45&&polarity===1});};
      const off=await render(false),repeat=await render(false),on=await render(true);
      return {angle:${angle},polarity:${polarity},...a.summarise(off,repeat,on)};
    })()`);
    report.field.push(saveImages(row,'field-'+angle+'-'+polarity));persist();
  }
  report.stage='validation';
  const cases=[...report.schematic,...report.reference,...report.field];
  for(const row of cases){
    assert.equal(row.offAttributes.willReadFrequently,false);assert.equal(row.onAttributes.willReadFrequently,true);
    assert.equal(row.offSHA256,row.offRepeatSHA256,'Same-preference fresh paints differ: '+JSON.stringify(row));
  }
  report.pixelExact=cases.every(row=>row.offSHA256===row.onSHA256);
  report.changedCases=cases.filter(row=>row.offSHA256!==row.onSHA256).length;
  report.referenceFinal=await browser.evaluate('({gridBuilds:referenceBuilds,hasChamber:!!gpu?.chamber,hasPendingChamber:!!gpu?.pendingChamber})');
  assert.equal(report.referenceFinal.gridBuilds,report.referenceSetup.gridBuilds);
  assert.equal(report.referenceFinal.hasChamber,false);assert.equal(report.referenceFinal.hasPendingChamber,false);
  assert.deepEqual(browser.errors,[]);
  report.status='complete';
  console.log('COMPLETE '+cases.length+' native Canvas context-preference comparisons; '+report.changedCases+' differ, all same-preference repeat controls identical');
  if(process.env.REQUIRE_EXACT_CANVAS_PIXELS==='1')assert.equal(report.pixelExact,true,'Context preferences produce different pixels; inspect recorded deltas');
}catch(error){report.status='failed';report.error=error.stack;process.exitCode=1;}
finally{
 try{
  if(browser){
    try{report.closed=await browser.evaluate('(()=>{referenceStop();const ledger=PlasmaProfile.session()?.ledger;gpuSession?.abort();return ledger?.snapshot()??null;})()');
      if(report.closed?.trackedLiveCount!==0){report.status='failed';report.teardownError='Tracked allocations remain after teardown';process.exitCode=1;}}
    catch(error){report.teardownError=error.message;report.status='failed';process.exitCode=1;}
    report.exceptions=[...browser.errors];report.diagnostics=browser.diagnostics();await browser.close();
  }
  report.finishedAt=new Date().toISOString();
  persist();
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
