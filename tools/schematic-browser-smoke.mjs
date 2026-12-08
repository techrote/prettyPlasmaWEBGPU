// Real Canvas parity for retained versus direct projected schematic geometry.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './browser-session.mjs';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const browser=await launchBrowser({file,initScript:'window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{};'});
const evidence={scope:'Actual offline Chromium Canvas retained/direct path pixel comparison; not GPU memory or hardware performance evidence',
  browser:browser.version,htmlSHA256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),
  harnessSHA256:createHash('sha256').update(fs.readFileSync(fileURLToPath(import.meta.url))).digest('hex')};
try{
  await browser.until(()=>browser.evaluate("document.readyState==='complete'&&typeof getSchematicICPPaths==='function'"));
  evidence.cases=await browser.evaluate(`(async()=>{
    const Constructor=window.Path2D,results=[];
    const layers=['glass','base','chuck','supports','wafer','gas','volume','sheath','neutral','ions','electrons','products','top','showerhead','field','coil','etch'];
    const presentations=[null,{layers:Object.fromEntries(layers.map(key=>[key,true]))},{layers:{field:true}},{layers:{coil:true}},{layers:{field:true,coil:true,glass:true,wafer:true}},{layers:{}}];
    const hash=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(value=>value.toString(16).padStart(2,'0')).join('');
    try{
      for(const [width,height] of [[720,480],[320,240],[1440,960]])for(const [index,presentation] of presentations.entries()){
        const state={...structuredClone(initialSim),rfOn:true,running:false,time:2.125};PlasmaProcess.advance(state,1.25);
        const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
        window.Path2D=Constructor;drawChamber(canvas,presentation,state,true);const cached=canvas.getContext('2d').getImageData(0,0,width,height).data;
        window.Path2D=undefined;drawChamber(canvas,presentation,state,true);const direct=canvas.getContext('2d').getImageData(0,0,width,height).data;
        let changed=0,maxDelta=0,square=0;for(let i=0;i<cached.length;i++){const delta=Math.abs(cached[i]-direct[i]);if(delta)changed++;maxDelta=Math.max(maxDelta,delta);square+=delta*delta;}
        results.push({width,height,case:index,cachedSHA256:await hash(cached),directSHA256:await hash(direct),changedChannels:changed,maxChannelDelta:maxDelta,meanSquareError:square/cached.length});
      }
    }finally{window.Path2D=Constructor;}
    return results;
  })()`);
  for(const row of evidence.cases)assert.equal(row.cachedSHA256,row.directSHA256,JSON.stringify(row));
  if(process.env.MEASURE_SCHEMATIC_CPU==='1')evidence.pathSubmission=await browser.evaluate(`(()=>{
    const Native=window.Path2D,canvas=document.createElement('canvas');canvas.width=720;canvas.height=480;canvas.getContext('2d',{willReadFrequently:true});
    const state={...structuredClone(initialSim),rfOn:true,running:false,time:2.125};PlasmaProcess.advance(state,1.25);
    const presentation={layers:{field:true,coil:true}},draw=()=>drawChamber(canvas,presentation,state,false);
    const batch=(cached,n)=>{window.Path2D=cached?Native:undefined;const start=performance.now();for(let i=0;i<n;i++)draw();return (performance.now()-start)/n;};
    const pairs=[],median=values=>{values.sort((a,b)=>a-b);return (values[4]+values[5])/2;};
    try{batch(true,40);batch(false,40);for(let i=0;i<10;i++){const a=batch(i%2===0,60),b=batch(i%2!==0,60);pairs.push(i%2===0?{cachedMs:a,directMs:b}:{cachedMs:b,directMs:a});}}
    finally{window.Path2D=Native;}
    return {scope:'Paired CPU Canvas command submission to an offscreen willReadFrequently context. No flush, presentation or GPU throughput measurement.',
      pairs,cachedMedianMs:median(pairs.map(row=>row.cachedMs)),directMedianMs:median(pairs.map(row=>row.directMs)),draws:1280};
  })()`);
  assert.deepEqual(browser.errors,[]);evidence.pass=true;
  console.log('PASS 18 real Canvas cases: exact pixels at 3 resolutions with laboratory and teaching layer masks');
}catch(error){evidence.pass=false;evidence.error=error.stack;throw error;}
finally{
  evidence.errors=browser.errors;
  try{writeDiagnosticJSON('plasma-schematic-browser.json',evidence);}
  finally{await browser.close();}
}
