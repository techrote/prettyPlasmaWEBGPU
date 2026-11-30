// Native Node/CDP smoke (same no-dependency convention as correctness).
// Default forces Canvas fallback. PROFILE_WEBGPU=1 is a separate SOFTWARE-adapter attempt.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const file=path.resolve(process.argv[2]??fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url)));
const html=fs.readFileSync(file,'utf8').replace(/\r\n?/g,'\n');
const expected=createHash('sha256').update(JSON.stringify([...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]))).digest('hex');
const software=true;
const chrome=[process.env.CHROME_BIN,process.env.CHROMIUM_BIN,'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean)
  .find(bin=>spawnSync(bin,['--version'],{encoding:'utf8',timeout:5000}).status===0);
if(!chrome){if(process.env.REQUIRE_BROWSER==='1')throw Error('No browser executable');console.log('SKIP browser smoke: no Chromium');process.exit(0);}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-profile-'));
const flags=['--headless=new','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+dir,
  '--window-size=1280,720','--no-first-run','--no-default-browser-check','--disable-background-networking'];
if(software)flags.push('--enable-unsafe-webgpu','--use-angle=swiftshader','--enable-features=Vulkan','--disable-vulkan-surface');
else flags.push('--disable-gpu');
const child=spawn(chrome,[...flags,'about:blank'],{stdio:['ignore','ignore','pipe']});
let stderr='';child.stderr.on('data',chunk=>{stderr=(stderr+chunk.toString()).slice(-30000);});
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
  // Independent API probe on a localhost-equivalent secure file origin.
  const probeFile=path.join(dir,'probe.html');fs.writeFileSync(probeFile,'<!doctype html><title>WebGPU API probe</title>');
  await call('Page.navigate',{url:pathToFileURL(probeFile).href});await until(()=>evaluate("document.readyState==='complete'"));
  const probe=await evaluate(`(async()=>{const out={secure:isSecureContext,api:!!navigator.gpu,stages:[]};
    try{const a=await navigator.gpu?.requestAdapter();if(!a){out.stages.push({stage:'adapter',status:'unavailable'});return out;}
    out.adapter={info:a.info?{vendor:a.info.vendor,architecture:a.info.architecture,device:a.info.device,description:a.info.description,isFallbackAdapter:a.info.isFallbackAdapter}:null,features:[...a.features],limits:{maxTextureDimension2D:a.limits.maxTextureDimension2D,maxTextureDimension3D:a.limits.maxTextureDimension3D,maxBufferSize:a.limits.maxBufferSize}};
    const d=await a.requestDevice();out.stages.push({stage:'device',status:'acquired'});let loss;d.lost.then(x=>loss={reason:x.reason,message:x.message});
    d.pushErrorScope('validation');const m=d.createShaderModule({code:'@compute @workgroup_size(1) fn main() {}'});out.compilation=(await m.getCompilationInfo()).messages.map(x=>({type:x.type,message:x.message,line:x.lineNum}));
    const p=await d.createComputePipelineAsync({layout:'auto',compute:{module:m,entryPoint:'main'}});const e=d.createCommandEncoder();const pass=e.beginComputePass();pass.setPipeline(p);pass.dispatchWorkgroups(1);pass.end();d.queue.submit([e.finish()]);await d.queue.onSubmittedWorkDone();const validation=await d.popErrorScope();out.stages.push({stage:'compute',status:validation?'validation-error':'completed',message:validation?.message??null,loss:loss??null});
    const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;document.body.append(canvas);
    const context=canvas.getContext('webgpu');const format=navigator.gpu.getPreferredCanvasFormat();out.stages.push({stage:'canvas',status:context?'acquired':'unavailable',format});
    if(context){d.pushErrorScope('validation');context.configure({device:d,format,alphaMode:'premultiplied'});const ce=d.createCommandEncoder();const rp=ce.beginRenderPass({colorAttachments:[{view:context.getCurrentTexture().createView(),clearValue:{r:.1,g:.2,b:.3,a:1},loadOp:'clear',storeOp:'store'}]});rp.end();d.queue.submit([ce.finish()]);await d.queue.onSubmittedWorkDone();const err=await d.popErrorScope();out.stages.push({stage:'canvas-clear-submit',status:err?'validation-error':'completed',message:err?.message??null,loss:loss??null});context.unconfigure();}
    d.destroy();}catch(e){out.stages.push({stage:'probe',status:'error',message:e.message});}return out;})()`);
  console.log('INDEPENDENT_API_PROBE '+JSON.stringify(probe));
  await call('Page.navigate',{url:pathToFileURL(file).href});
  await until(()=>evaluate("document.readyState==='complete' && document.getElementById('status')"));

  let state;
  try{
    state=await until(()=>evaluate(`(()=>{const status=document.getElementById('status').textContent;
      if(status.includes('Canvas mode')||status.includes('3D · XenoField')||status.includes('3D · Base HDR')||status.includes('3D unavailable'))
        return {status,diagnostics:typeof gpuDiagnostics==='undefined'?null:gpuDiagnostics,environment:typeof profileEnvironment==='undefined'?null:profileEnvironment(),ready:typeof visible3D==='function'&&!!visible3D()?.kinetic};return null;})()`),40000);
  }catch(e){state=await evaluate("({status:document.getElementById('status').textContent,diagnostics:typeof gpuDiagnostics==='undefined'?null:gpuDiagnostics,ready:false})");state.timeout=e.message;}
  const out={schema:'plasma-software-diagnostics/1',file:path.basename(file),browser:spawnSync(chrome,['--version'],{encoding:'utf8'}).stdout.trim(),probe,state,exceptions:errors,stderr};
  fs.writeFileSync(process.argv[3]??'plasma-software-diagnostics.json',JSON.stringify(out,null,2)+'\n');
  console.log((state.ready?'SOFTWARE 3D READY (not physical acceptance)':'UNQUALIFIED software 3D')+' '+JSON.stringify(out));
}finally{
  ws?.close();child.kill('SIGTERM');await sleep(300);try{fs.rmSync(dir,{recursive:true,force:true});}catch{}
}
