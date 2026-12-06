// Native Node/CDP smoke (same no-dependency convention as correctness).
// Default forces Canvas fallback. PROFILE_WEBGPU=1 is a separate SOFTWARE-adapter attempt.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const html=fs.readFileSync(file,'utf8').replace(/\r\n?/g,'\n');
const expected=createHash('sha256').update(JSON.stringify([...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]))).digest('hex');
const software=process.env.PROFILE_WEBGPU==='1';
const chrome=[process.env.CHROME_BIN,process.env.CHROMIUM_BIN,'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean)
  .find(bin=>spawnSync(bin,['--version'],{encoding:'utf8',timeout:5000}).status===0);
if(!chrome){if(process.env.REQUIRE_BROWSER==='1')throw Error('No browser executable');console.log('SKIP browser smoke: no Chromium');process.exit(0);}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-profile-'));
const flags=['--headless=new','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+dir,
  '--window-size=1280,720','--no-first-run','--no-default-browser-check','--disable-background-networking'];
const softwareBackend=process.env.PLASMA_WEBGPU_BACKEND??'swiftshader';
const softwareFlags={
  legacy:['--enable-unsafe-webgpu','--use-angle=swiftshader','--enable-features=Vulkan','--disable-vulkan-surface'],
  swiftshader:['--enable-unsafe-webgpu','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--use-vulkan=swiftshader','--enable-features=Vulkan'],
  'swiftshader-no-surface':['--enable-unsafe-webgpu','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--use-vulkan=swiftshader','--enable-features=Vulkan','--disable-vulkan-surface'],
  'angle-vulkan':['--enable-unsafe-webgpu','--use-angle=vulkan','--use-vulkan=swiftshader','--use-webgpu-adapter=swiftshader','--enable-features=Vulkan','--disable-vulkan-surface']
}[softwareBackend];
if(software&&!softwareFlags)throw Error('Unknown software adapter profile '+softwareBackend);
if(software)flags.push(...softwareFlags);
else flags.push('--disable-gpu');
const child=spawn(chrome,[...flags,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms=15000){const end=Date.now()+ms;while(Date.now()<end){const v=await fn();if(v)return v;await sleep(100);}throw Error('Timed out waiting for browser witness');}
let ws,id=0;const requests=new Map(),errors=[];
try{
  const active=await until(()=>{try{return fs.readFileSync(path.join(dir,'DevToolsActivePort'),'utf8');}catch{return null;}});
  const port=active.split('\n')[0],targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  ws.addEventListener('message',e=>{
    const msg=JSON.parse(e.data);
    if(msg.id){const waiter=requests.get(msg.id);if(waiter){requests.delete(msg.id);clearTimeout(waiter.timer);msg.error?waiter.reject(Error(JSON.stringify(msg.error))):waiter.resolve(msg.result);}}
    if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.exception?.description??msg.params.exceptionDetails.text);
  });
  function call(method,params={}){
    return new Promise((resolve,reject)=>{const n=++id;const timer=setTimeout(()=>{requests.delete(n);reject(Error('CDP timeout '+method));},15000);requests.set(n,{resolve,reject,timer});ws.send(JSON.stringify({id:n,method,params}));});
  }
  async function evaluate(expression){
    const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text);
    return result.result.value;
  }
  await call('Runtime.enable');await call('Page.enable');
  if(!software)await call('Page.addScriptToEvaluateOnNewDocument',{source:"Object.defineProperty(navigator,'gpu',{value:undefined,configurable:true});"});
  await call('Page.navigate',{url:pathToFileURL(file).href});
  await until(()=>evaluate("document.readyState==='complete' && typeof PlasmaProfile!=='undefined' && typeof profileEnvironment==='function'"));
  if(software){
    const status=await until(()=>evaluate("document.getElementById('status').textContent.includes('WebGPU active')||document.getElementById('status').textContent.includes('Canvas mode')?document.getElementById('status').textContent:''"),20000);
    if(status.includes('Canvas mode')){
      assert.equal(errors.length,0,errors.join('\n'));
      if(process.env.REQUIRE_PRESENTATION==='1')throw Error('Required software WebGPU unavailable: '+status);
      console.log('SKIP software WebGPU qualification: '+status);
    }else{
      await evaluate("setDimension('2d');profileHistory.length=0;document.getElementById('profileTimestamps').click();true");
      await until(()=>evaluate("profileEnvironment().backend==='WebGPU 2D overlay'"),20000);
      const w=await until(()=>evaluate("profileHistory.findLast(w=>w.counts.frameSubmitted>0&&w.counts.frameCompleted>0&&w.counts.waferDispatches===0&&w.counts.volumeGenerations===0&&w.counts.particleUpdates>0)??null"),30000);
      assert.ok(w.counts.dispatches>0);assert.ok(w.counts.particleUpdates>0);
      const mode=await evaluate("PlasmaProfile.mode()");
      if(mode.available){
        const t=await until(()=>evaluate("profileHistory.findLast(w=>w.counts.timestampSamples>0)??null"),20000);
        assert.ok(t.gpuSummedPassMs.count>0);assert.ok(t.gpuSummedPassMs.mean>=0);
      }else console.log('Software adapter timestamp feature unavailable');
      assert.equal(errors.length,0,errors.join('\n'));console.log('PASS software WebGPU 2D smoke; not physical GPU evidence: '+JSON.stringify({mode,counts:w.counts}));
    }
  }else{
    const w=await until(()=>evaluate("profileHistory.findLast(w=>w.counts.callbacks>0)??null"));
    assert.ok(w.counts.simulationSteps>0);assert.equal(w.counts.frameSubmitted,0);assert.equal(w.gpuSummedPassMs.mean,null);
    const panel=await evaluate("document.getElementById('profileStatus').textContent");assert.match(panel,/Canvas fallback.*GPU timestamps unavailable.*Display FPS unavailable/);
    await evaluate("document.getElementById('profileTimestamps').click();document.getElementById('benchmark').click();true");
    await until(()=>evaluate("profileRunning&&document.getElementById('metrics').textContent.includes('warm-up')"));
    await evaluate("document.getElementById('profileDetail').click();true");
    await until(()=>evaluate("profileResults.at(-1)?.status==='aborted'"));
    // Prove an interaction that changes and restores a setting within one poll still aborts.
    await evaluate("document.getElementById('benchmark').click();true");
    await until(()=>evaluate("profileRunning&&document.getElementById('metrics').textContent.includes('warm-up')"));
    await evaluate("document.getElementById('profileDetail').click();document.getElementById('profileDetail').click();true");
    await until(()=>evaluate("!profileRunning&&profileResults.length===2&&profileResults.at(-1)?.status==='aborted'"));
    // Full unmodified application benchmark, using the real 5s + 3x10s UI protocol.
    // Canvas-only matched pair; not a measurement of GPU or timestamp overhead.
    for(const detail of [false,true]){
      await evaluate("document.getElementById('profileTimestamps').checked=false;document.getElementById('profileDetail').checked="+detail+";document.getElementById('profileDetail').dispatchEvent(new Event('change'));document.getElementById('profileCase').value='ci-canvas-detail-"+detail+"';document.getElementById('benchmark').click();true");
      await until(()=>evaluate("!profileRunning && profileResults.at(-1)?.case==='ci-canvas-detail-"+detail+"'"),55000);
      const entry=await evaluate("profileResults.at(-1)");
      assert.equal(entry.status,'complete',entry.error);assert.equal(entry.repeats.length,3);
      for(const repeat of entry.repeats){
        const sample=repeat.sample;
        assert.ok(sample.seconds>=10);assert.ok(sample.counts.callbacks>0);assert.equal(sample.counts.frameSubmitted,0);
        assert.equal(sample.counts.frameCompleted,0);assert.equal(sample.gpuSummedPassMs.mean,null);
        if(!detail){assert.equal(sample.counts.draws,null);assert.equal(sample.counts.dispatches,null);assert.equal(sample.encodedPasses,null);}
      }
      console.log('CANVAS BENCHMARK '+JSON.stringify({case:entry.case,environment:entry.environment,repeats:entry.repeats.map(r=>r.sample)}));
    }
    const data=await evaluate("(async()=>{let blob;const oldURL=URL.createObjectURL,oldClick=HTMLAnchorElement.prototype.click;URL.createObjectURL=b=>{blob=b;return oldURL.call(URL,b)};HTMLAnchorElement.prototype.click=function(){};try{document.getElementById('exportProfile').click();for(let i=0;i<100&&!blob;i++)await new Promise(r=>setTimeout(r,50));if(!blob)throw Error('export missing');return JSON.parse(await blob.text());}finally{URL.createObjectURL=oldURL;HTMLAnchorElement.prototype.click=oldClick;}})()");
    assert.equal(data.schema,'plasma-profile/1');assert.equal(data.identity.inlineScriptsSHA256,expected);assert.equal(data.environment.backend,'Canvas fallback');
    assert.equal(data.environment.mode.available,false);assert.equal(data.resources,null);assert.equal(data.method.presentation,null);assert.equal(data.benchmarks[0].status,'aborted');assert.equal(data.benchmarks.at(-1).status,'complete');fs.writeFileSync('plasma-profile-ci-canvas.json',JSON.stringify(data,null,2)+'\n');
    assert.equal(errors.length,0,errors.join('\n'));console.log('PASS offline Canvas profiler, UI, configuration-change abort and JSON identity/export: '+panel);
  }
}finally{
  ws?.close();child.kill('SIGTERM');await sleep(300);try{fs.rmSync(dir,{recursive:true,force:true});}catch{}
}
