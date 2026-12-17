// Native Node/CDP software-WebGPU qualification. Actual canvas readback and
// browser presentation are separate checks; physical hardware acceptance is separate.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';
import {sampleProcessMemory} from './process-memory.mjs';
import {assertDiagnosticOutput} from './diagnostic-paths.mjs';
const file=path.resolve(process.argv[2]??fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url)));
const protectedFiles=[file,new URL(import.meta.url),...['process-memory.mjs','diagnostic-output.mjs','diagnostic-paths.mjs'].map(name=>new URL(name,import.meta.url))];
const output=assertDiagnosticOutput(process.argv[3]??'plasma-software-diagnostics.json',protectedFiles);
const imageSuffixes=['.probe.png','.canvas.png','.scene.png','.survey-track.png','.teaching-thumbnail.png','.lifecycle-restart.png','.lifecycle-recovered.png',
  ...['on','off','reverse','electric','instrument','wide','reversedDisk'].map(name=>'.teaching-'+name+'.png'),
  ...['B','E','fixed','heat'].map(name=>'.scalar-'+name+'.png'),
  ...['tilt','reverse','excluded'].map(name=>'.faraday-'+name+'.png'),
  ...['on','reverse','zero','invalid'].map(name=>'.gauss-'+name+'.png'),
  ...['uncached','control','cached'].map(name=>'.binding-'+name+'.png')];
const imagePaths=new Map(imageSuffixes.map(suffix=>[suffix,assertDiagnosticOutput(output+suffix,protectedFiles)]));
function saveImage(suffix,bytes){
  assert.ok(imagePaths.has(suffix),'Unregistered diagnostic screenshot: '+suffix);
  const target=assertDiagnosticOutput(imagePaths.get(suffix),protectedFiles);
  fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes);
}
const html=fs.readFileSync(file,'utf8').replace(/\r\n?/g,'\n');
const expected=createHash('sha256').update(JSON.stringify([...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]))).digest('hex');
const software=true;
const chrome=[process.env.CHROME_BIN,process.env.CHROMIUM_BIN,'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean)
  .find(bin=>spawnSync(bin,['--version'],{encoding:'utf8',timeout:5000}).status===0);
if(!chrome){if(process.env.REQUIRE_BROWSER==='1')throw Error('No browser executable');console.log('SKIP browser smoke: no Chromium');process.exit(0);}
// Decode the 8-bit RGB/RGBA PNG returned by Chromium CDP, including scanline filters.
// Refuse unsupported formats rather than infer presentation from queue completion.
function pngPixels(base64){
  const buf=Buffer.from(base64,'base64');
  if(buf.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('Invalid screenshot PNG');
  let w,h,bpp,parts=[];
  for(let p=8;p+12<=buf.length;){
    const n=buf.readUInt32BE(p),type=buf.toString('ascii',p+4,p+8),s=buf.subarray(p+8,p+8+n);
    if(type==='IHDR'){w=s.readUInt32BE(0);h=s.readUInt32BE(4);bpp=s[9]===2?3:s[9]===6?4:0;if(s[8]!==8||!bpp||s[12]!==0||!w||!h||w*h>16000000)throw Error('Unsupported screenshot PNG');}
    if(type==='IDAT')parts.push(s);
    p+=12+n;if(type==='IEND')break;
  }
  const bytes=inflateSync(Buffer.concat(parts)),stride=w*bpp,pixels=Buffer.alloc(h*stride);
  if(bytes.length!==h*(stride+1))throw Error('PNG scanline size');
  const paeth=(a,b,c)=>{const p=a+b-c,x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c);return x<=y&&x<=z?a:y<=z?b:c;};
  for(let y=0;y<h;y++){const filter=bytes[y*(stride+1)];if(filter>4)throw Error('PNG filter');for(let x=0;x<stride;x++){
    const i=y*stride+x,a=x>=bpp?pixels[i-bpp]:0,b=y?pixels[i-stride]:0,c=y&&x>=bpp?pixels[i-stride-bpp]:0;
    pixels[i]=bytes[y*(stride+1)+1+x]+(filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):filter===4?paeth(a,b,c):0);
  }}
  return {w,h,channels:bpp,bytes:pixels,pixel:(x,y)=>Array.from(pixels.subarray((y*w+x)*bpp,(y*w+x)*bpp+3)),stats:()=>{
    let min=255,max=0,nonblack=0,colors=new Set();
    for(let i=0;i<pixels.length;i+=bpp){const r=pixels[i],g=pixels[i+1],b=pixels[i+2],v=Math.max(r,g,b);min=Math.min(min,v);max=Math.max(max,v);if(v>8)nonblack++;if(colors.size<4096)colors.add((r<<16)|(g<<8)|b);}
    return {w,h,min,max,nonblack,colors:colors.size};
  }};
}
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
// An owned process group lets failure cleanup also reach a hung GPU child.
const child=spawn(chrome,[...flags,'about:blank'],{stdio:['ignore','ignore','pipe'],detached:process.platform!=='win32'});
let stderr='';child.stderr.on('data',chunk=>{stderr=(stderr+chunk.toString()).slice(-30000);});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms=15000){const end=Date.now()+ms;while(Date.now()<end){const v=await fn();if(v)return v;await sleep(100);}throw Error('Timed out waiting for browser witness');}
let ws,id=0,sendCommand;const requests=new Map(),errors=[];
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
  function call(method,params={},timeoutMs){
    return new Promise((resolve,reject)=>{const n=++id;const timer=setTimeout(()=>{requests.delete(n);reject(Error('CDP timeout '+method));},timeoutMs??(method==='Page.captureScreenshot'||method==='Runtime.evaluate'?60000:15000));requests.set(n,{resolve,reject,timer});ws.send(JSON.stringify({id:n,method,params}));});
  }
  sendCommand=call;
  async function evaluate(expression,timeoutMs){
    const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},timeoutMs);
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text);
    return result.result.value;
  }
  await call('Runtime.enable');await call('Page.enable');
  if(!software)await call('Page.addScriptToEvaluateOnNewDocument',{source:"Object.defineProperty(navigator,'gpu',{value:undefined,configurable:true});"});
  // Independent API probe on a localhost-equivalent secure file origin.
  const probeFile=path.join(dir,'probe.html');fs.writeFileSync(probeFile,'<!doctype html><title>WebGPU API probe</title><style>body{margin:0;background:#000}canvas{display:block}</style>');
  const nav=await call('Page.navigate',{url:pathToFileURL(probeFile).href});if(nav.errorText)throw Error('Probe navigation: '+nav.errorText);await until(()=>evaluate("document.readyState==='complete'"));
  const probe=await evaluate(`(async()=>{const out={secure:isSecureContext,api:!!navigator.gpu,stages:[]};
    try{const a=await navigator.gpu?.requestAdapter();if(!a){out.stages.push({stage:'adapter',status:'unavailable'});return out;}
    out.adapter={info:a.info?{vendor:a.info.vendor,architecture:a.info.architecture,device:a.info.device,description:a.info.description,isFallbackAdapter:a.info.isFallbackAdapter}:null,features:[...a.features],limits:{maxTextureDimension2D:a.limits.maxTextureDimension2D,maxTextureDimension3D:a.limits.maxTextureDimension3D,maxBufferSize:a.limits.maxBufferSize}};
    const d=await a.requestDevice();out.stages.push({stage:'device',status:'acquired'});let loss;d.lost.then(x=>loss={reason:x.reason,message:x.message});
    d.pushErrorScope('validation');const m=d.createShaderModule({code:'@compute @workgroup_size(1) fn main() {}'});out.compilation=(await m.getCompilationInfo()).messages.map(x=>({type:x.type,message:x.message,line:x.lineNum}));
    const p=await d.createComputePipelineAsync({layout:'auto',compute:{module:m,entryPoint:'main'}});const e=d.createCommandEncoder();const pass=e.beginComputePass();pass.setPipeline(p);pass.dispatchWorkgroups(1);pass.end();d.queue.submit([e.finish()]);await d.queue.onSubmittedWorkDone();const validation=await d.popErrorScope();out.stages.push({stage:'compute',status:validation?'validation-error':'completed',message:validation?.message??null,loss:loss??null});
    // Offscreen render + exact pixel readback before exercising canvas interop.
    async function redReadback(texture,format){
      const buffer=d.createBuffer({size:256,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
      try{const e=d.createCommandEncoder(),p=e.beginRenderPass({colorAttachments:[{view:texture.createView(),clearValue:{r:1,g:0,b:0,a:1},loadOp:'clear',storeOp:'store'}]});p.end();
        e.copyTextureToBuffer({texture},{buffer,bytesPerRow:256},[1,1]);d.queue.submit([e.finish()]);
        await buffer.mapAsync(GPUMapMode.READ);const bytes=Array.from(new Uint8Array(buffer.getMappedRange()).slice(0,4));buffer.unmap();
        const expected=format==='bgra8unorm'?[0,0,255,255]:[255,0,0,255];
        return {bytes,expected,pass:bytes.every((v,i)=>v===expected[i])};
      }finally{buffer.destroy();}
    }
    const tex=d.createTexture({size:[4,4],format:'rgba8unorm',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
    out.offscreen=await redReadback(tex,'rgba8unorm');tex.destroy();
    const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;document.body.append(canvas);
    const context=canvas.getContext('webgpu');const format=navigator.gpu.getPreferredCanvasFormat();out.stages.push({stage:'canvas',status:context?'acquired':'unavailable',format});
    if(context){d.pushErrorScope('validation');context.configure({device:d,format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC,alphaMode:'opaque'});
      out.canvasPixels=await redReadback(context.getCurrentTexture(),format);
      const err=await d.popErrorScope();out.stages.push({stage:'canvas-clear-submit',status:err?'validation-error':'completed',message:err?.message??null,loss:loss??null});
      // Draw one more red frame after readback, retain device/context for screenshot.
      await new Promise(resolve=>requestAnimationFrame(()=>{const e=d.createCommandEncoder(),p=e.beginRenderPass({colorAttachments:[{view:context.getCurrentTexture().createView(),clearValue:{r:1,g:0,b:0,a:1},loadOp:'clear',storeOp:'store'}]});p.end();d.queue.submit([e.finish()]);resolve();}));
      await d.queue.onSubmittedWorkDone();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));window.__probeKeepalive={d,a,context,canvas};
    }}catch(e){out.stages.push({stage:'probe',status:'error',message:e.message});}return out;})()`);
  if(probe.canvasPixels?.pass){
    try{const shot=await call('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width:64,height:64,scale:1},captureBeyondViewport:false});
      const image=pngPixels(shot.data),pixels=[[8,8],[32,32],[56,56]].map(([x,y])=>image.pixel(x,y));
      probe.compositor={pixels,pass:pixels.every(p=>p[0]>245&&p[1]<10&&p[2]<10)};
      saveImage('.probe.png',Buffer.from(shot.data,'base64'));
    }catch(e){probe.compositor={pass:false,error:e.message};}
  }
  console.log('INDEPENDENT_API_PROBE '+JSON.stringify(probe));
  // Observe the native promise without replacing it. In particular a startup
  // watchdog can abort the app before requestAdapter settles; its eventual
  // available/null/error result must remain distinguishable in the witness.
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
    window.__adapterAcquisition=[];let sequence=0;
    if(!navigator.gpu)return;
    const original=navigator.gpu.requestAdapter.bind(navigator.gpu);
    navigator.gpu.requestAdapter=function(...args){
      const signal=typeof gpuSession==='undefined'?null:gpuSession?.signal;
      const row={sequence:++sequence,startedMs:performance.now(),status:'pending'};
      window.__adapterAcquisition.push(row);if(window.__adapterAcquisition.length>64)window.__adapterAcquisition.shift();
      const finish=(status,adapter,error)=>{row.status=status;row.completedMs=performance.now();row.durationMs=row.completedMs-row.startedMs;row.available=!!adapter;row.originalSessionAborted=signal?.aborted??null;if(error)row.error=String(error.message??error).slice(0,2048);};
      let promise;try{promise=original(...args);}catch(error){finish('threw',null,error);throw error;}
      promise.then(adapter=>finish('fulfilled',adapter),error=>finish('rejected',null,error));
      return promise;
    };
  })()`});
  await call('Page.navigate',{url:pathToFileURL(file).href});
  await until(()=>evaluate("document.readyState==='complete' && document.getElementById('status')"));

  let state;
  try{
    state=await until(()=>evaluate(`(()=>{const status=document.getElementById('status').textContent;
      if(status.includes('Canvas mode')||status.includes('3D · Base HDR')||status.includes('3D unavailable')||(status.includes('3D · XenoField')&&(typeof gpuDiagnostics==='undefined'||gpuDiagnostics.some(x=>x.stage==='effects-first-submit'&&x.status==='pass'))))
        return {status,diagnostics:typeof gpuDiagnostics==='undefined'?null:gpuDiagnostics,environment:typeof profileEnvironment==='undefined'?null:profileEnvironment(),ready:typeof visible3D==='function'&&!!visible3D()?.kinetic};return null;})()`),40000);
  }catch(e){state=await evaluate("({status:document.getElementById('status').textContent,diagnostics:typeof gpuDiagnostics==='undefined'?null:gpuDiagnostics,ready:false})");state.timeout=e.message;}
  // Freeze only the diagnostic page's animation scheduling AFTER actual startup
  // and completed real frames. Drain the submitted queue before capture so CPU
  // SwiftShader is not continuously competing with its own compositor.
  // The production renderer and defaults are unchanged.
  let applicationPixels=null,applicationCanvas=null,routeWitness=null;
  if(state.ready&&typeof state.status==='string'&&state.status.includes('WebGPU active')){
    try{
      routeWitness=await evaluate("(async()=>{const c=typeof visible3D==='function'?visible3D():null;if(!c)return null;const before=c.frames,raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=()=>0;await new Promise(r=>raf(()=>raf(r)));await c.device.queue.onSubmittedWorkDone();const canvas=document.getElementById('scene3d'),r=canvas.getBoundingClientRect();return {framesBefore:before,framesAfter:c.frames,visible:!canvas.classList.contains('hidden'),rect:{x:Math.floor(r.left+r.width*.15),y:Math.floor(r.top+r.height*.15),width:Math.floor(r.width*.7),height:Math.floor(r.height*.7),scale:1},status:document.getElementById('status').textContent,epoch:typeof PlasmaProfile==='undefined'?null:PlasmaProfile.epoch()};})()");
      if(routeWitness?.visible&&routeWitness.framesAfter>0){
        // Direct copy from the actual current GPU texture in the same submitted
        // render encoder; no expired canvas image or DOM toolbar pixels.
        try{
          const snapshot=await evaluate("(async()=>{if(typeof gpuReadbackCanvas!=='function')return null;const c=visible3D(),frame=await c.draw(0,'capture',true);return gpuReadbackCanvas(frame).toDataURL('image/png').split(',')[1];})()");
          if(snapshot){const stats=pngPixels(snapshot).stats();applicationCanvas={...stats,method:'current GPU texture copyTextureToBuffer',nonblank:stats.colors>32&&stats.nonblack>Math.max(100,stats.w*stats.h*.005)};saveImage('.canvas.png',Buffer.from(snapshot,'base64'));}
        }catch(e){applicationCanvas={error:e.message};}
        // Capture only the central scene region, excluding toolbar and legend.
        try{
          const shot=await call('Page.captureScreenshot',{format:'png',clip:routeWitness.rect,captureBeyondViewport:false});
          const stats=pngPixels(shot.data).stats();applicationPixels={...stats,frames:routeWitness.framesAfter,nonblank:stats.max-stats.min>8&&stats.colors>32&&stats.nonblack>Math.max(100,stats.w*stats.h*.005)};
          saveImage('.scene.png',Buffer.from(shot.data,'base64'));
        }catch(e){applicationPixels={error:e.message};}
      }
    }catch(e){routeWitness={error:e.message};}
  }
  // Real 3D teaching route: actual renderer, signed world-field layers and live
  // thumbnail capture. The diagnostic has already drained and paused rAF;
  // explicit renderLoop calls exercise the real app frame path without a swarm.
  let teachingGPU=null;
  if(process.env.REQUIRE_TEACHING_GPU==='1'&&applicationCanvas?.nonblank){
    try{
      const check=await evaluate(`(async()=>{
        const before={orbit:sim.orbit.slice(),dimension:sim.dimension,rfOn:sim.rfOn,icpPower:sim.icpPower},idx=teachingGallery.steps.findIndex(s=>s.id==='static-field');
        teachingSetMode('teaching');teachingApply(idx,false);
        const p=teachingPresentation.physical,c=visible3D();
        if(!c)throw Error('Teaching 3D renderer unavailable');
        // Real saved lesson state with decorative guides disabled.
        p.worldFields=true;p.worldSection=false;p.worldProbe=false;p.worldFaraday=false;p.scalarKind='none';p.mode='dc';p.B=true;p.E=false;p.trace=true;
        teachingPresentation.layers=teachingMask(['coil','glass','base','chuck','top','wafer']);
        teachingCommit(teachingGallery.steps.map((s,i)=>i===idx?teachingWorkingStep(s.id):s),idx);
        const base=visible3D(),active=teachingPresentation.physical;
        const frame=async()=>{const f=await base.draw(0,'capture',true);return {image:gpuReadbackCanvas(f).toDataURL('image/png').split(',')[1],stats:{...base.worldReferenceStats}};};
        const on=await frame(),again=await frame();
        active.worldFields=false;const off=await frame();
        active.worldFields=true;active.polarity=-1;const reverse=await frame();
        active.polarity=1;active.mode='rf';active.phase=90;active.E=true;const electric=await frame();
        active.mode='off';const zero=await frame();
        active.mode='rf';active.phase=90;active.B=false;active.E=false;active.trace=false;
        active.worldSection=true;active.worldProbe=true;active.worldFaraday=true;
        const instrument=await frame();
        active.worldWidth=4;const wide=await frame();
        active.phase=270;const reversedDisk=await frame();
        active.mode='dc';const dcDisk=await frame();
        active.worldSection=false;active.worldProbe=false;active.worldFaraday=false;const noInstrument=await frame();
        teachingApply(idx,false);
        return {before,on,again:again.stats,off,reverse,electric,zero:zero.stats,instrument,wide,reversedDisk,dcDisk:dcDisk.stats,noInstrument:noInstrument.stats,active:teachingPresentation.physical.worldFields,idx,lessonId:teachingGallery.steps[idx].id};
      })()`);
      const good=(img)=>{const s=pngPixels(img).stats();return s.colors>32&&s.nonblack>100;};
      const {on,off,reverse,electric,zero,instrument,wide,reversedDisk,dcDisk,noInstrument}=check;
      assert.ok(on.stats.B>0&&on.stats.trace>0&&on.stats.E===0,'B world layer');
      assert.equal(check.again.uploads,on.stats.uploads,'stationary field cache');
      assert.ok(off.stats.B===0&&off.stats.E===0&&off.stats.trace===0,'world layer off');
      assert.ok(reverse.stats.B===on.stats.B&&reverse.stats.trace===on.stats.trace,'reversal');
      assert.ok(electric.stats.B===0&&electric.stats.trace===0&&electric.stats.E>0,'RF quadrature E');
      assert.ok(zero.B===0&&zero.E===0&&zero.trace===0,'zero drive');
      assert.ok(instrument.stats.section>0&&instrument.stats.probe>0&&instrument.stats.disk>0&&instrument.stats.normal>0&&instrument.stats.circulation>0,'actual spatial context');
      assert.equal(wide.stats.uploads,instrument.stats.uploads,'stroke width does not upload geometry');
      assert.equal(reversedDisk.stats.emfSign,-instrument.stats.emfSign,'signed circulation');
      assert.ok(dcDisk.disk>0&&dcDisk.circulation===0&&dcDisk.emfSign===0,'static disk with no induced circulation');
      assert.ok(noInstrument.section===0&&noInstrument.probe===0&&noInstrument.disk===0&&noInstrument.normal===0&&noInstrument.circulation===0,'context switches off');
      assert.notEqual(instrument.image,wide.image,'actual stroke-width raster changed');
      for(const [name,row] of Object.entries({on,off,reverse,electric,instrument,wide,reversedDisk})){
        assert.ok(good(row.image),name+' nonblank');
        saveImage('.teaching-'+name+'.png',Buffer.from(row.image,'base64'));
      }
      assert.notEqual(on.image,off.image,'actual raster changed by computed geometry');assert.notEqual(on.image,reverse.image,'actual raster changed by signed current');
      // Separately exercise scalar tiles on a real rendered section, while
      // retaining all the previous vector/geometry acceptance witnesses.
      const scalar=await evaluate(`(async()=>{
        const p=teachingPresentation.physical,c=visible3D();
        p.worldFields=true;p.B=false;p.E=false;p.trace=false;p.worldSection=false;p.worldProbe=false;p.worldFaraday=false;
        p.plane='vertical';p.offset=0;p.angle=0;p.scalarKind='B';p.mode='dc';p.phase=0;
        const frame=async()=>{const f=await c.draw(0,'capture',true);return {image:gpuReadbackCanvas(f).toDataURL('image/png').split(',')[1],stats:{...c.scalarSectionStats}};};
        const b=await frame();
        p.scalarKind='E';p.mode='rf';p.phase=90;const e=await frame();
        p.scalarScale='fixed';p.scalarEExp=0;p.scalarLog=true;const fixed=await frame();
        p.scalarKind='heat';p.collision=5;const heat=await frame();
        p.mode='off';const zero=await frame();
        teachingApply(teachingIndex,false);
        return {b,e,fixed,heat,zero:zero.stats};
      })()`);
      assert.ok(scalar.b.stats.active&&scalar.b.stats.tiles>0&&scalar.b.stats.tiles+scalar.b.stats.excluded===247);
      assert.ok(scalar.e.stats.active&&scalar.fixed.stats.active&&scalar.heat.stats.active);
      for(const x of [scalar.e,scalar.fixed,scalar.heat])assert.equal(x.stats.uploads,scalar.b.stats.uploads,'scalar style does not upload geometry');
      assert.equal(scalar.zero.active,false);assert.notEqual(scalar.b.image,scalar.e.image);assert.notEqual(scalar.e.image,scalar.fixed.image);
      for(const [name,row] of Object.entries({B:scalar.b,E:scalar.e,fixed:scalar.fixed,heat:scalar.heat})){
        assert.ok(good(row.image),name+' scalar raster');
        saveImage('.scalar-'+name+'.png',Buffer.from(row.image,'base64'));
      }
      const survey=await evaluate(`(async()=>{
        const p=teachingPresentation.physical,c=visible3D();
        p.B=false;p.E=false;p.trace=false;p.worldSection=false;p.worldProbe=false;p.worldFaraday=false;p.scalarKind='none';
        p.profileKind='B';p.profileAxis='normal';p.profileGuide=true;
        const f=await c.draw(0,'capture',true),on={image:gpuReadbackCanvas(f).toDataURL('image/png').split(',')[1],stats:{...c.worldReferenceStats}};
        p.profileGuide=false;const b=await c.draw(0,'capture',true),off={image:gpuReadbackCanvas(b).toDataURL('image/png').split(',')[1],stats:{...c.worldReferenceStats}};
        teachingApply(teachingIndex,false);return {on,off};
      })()`);
      assert.ok(survey.on.stats.transect>0&&survey.off.stats.transect===0&&good(survey.on.image));assert.notEqual(survey.on.image,survey.off.image);
      saveImage('.survey-track.png',Buffer.from(survey.on.image,'base64'));
      const oriented=await evaluate(`(async()=>{
        const p=teachingPresentation.physical,c=visible3D();
        p.B=false;p.E=false;p.trace=false;p.worldSection=false;p.worldProbe=false;p.profileGuide=false;p.scalarKind='none';
        p.worldFields=true;p.worldFaraday=true;p.mode='rf';p.phase=90;p.faradayRadius=30;p.faradayY=15;p.faradayTilt=60;p.faradayAzimuth=45;
        const frame=async()=>{const f=await c.draw(0,'capture',true);return {image:gpuReadbackCanvas(f).toDataURL('image/png').split(',')[1],stats:{...c.worldReferenceStats},disk:{valid:referenceDisk.valid,radius:referenceDisk.radius,y:referenceDisk.y,tilt:referenceDisk.tilt,azimuth:referenceDisk.azimuth}};};
        const tilt=await frame();p.phase=270;const reverse=await frame();
        p.faradayRadius=110;p.faradayY=40;p.faradayTilt=0;const excluded=await frame();
        teachingApply(teachingIndex,false);return {tilt,reverse,excluded};
      })()`);
      assert.ok(oriented.tilt.disk.valid&&oriented.tilt.stats.diskStatus==='valid'&&oriented.tilt.stats.circulation>0);
      assert.equal(oriented.reverse.stats.emfSign,-oriented.tilt.stats.emfSign);
      assert.equal(oriented.excluded.disk.valid,false);assert.equal(oriented.excluded.stats.diskStatus,'excluded');assert.equal(oriented.excluded.stats.circulation,0);assert.ok(oriented.excluded.stats.disk>0);
      for(const [name,row] of Object.entries(oriented)){assert.ok(good(row.image));saveImage('.faraday-'+name+'.png',Buffer.from(row.image,'base64'));}
      assert.notEqual(oriented.tilt.image,oriented.reverse.image);
      const gauss=await evaluate(`(async()=>{
        const p=teachingPresentation.physical,c=visible3D();
        Object.assign(p,{B:false,E:false,trace:false,worldSection:false,worldProbe:false,worldFaraday:false,profileGuide:false,scalarKind:'none',worldFields:true,gauss:true,gaussWorld:true,mode:'dc'});
        const frame=async()=>{const f=await c.draw(0,'capture',true);return {image:gpuReadbackCanvas(f).toDataURL('image/png').split(',')[1],stats:{...c.worldReferenceStats},valid:referenceGaussBox(p).valid};};
        const on=await frame();p.polarity=-1;const reverse=await frame();p.mode='off';const zero=await frame();
        p.mode='dc';p.gaussH=110;const invalid=await frame();
        teachingApply(teachingIndex,false);return {on,reverse,zero,invalid};
      })()`);
      assert.ok(gauss.on.valid&&gauss.on.stats.gaussBox===24&&gauss.on.stats.gaussFlux>0&&gauss.on.stats.boxStatus==='valid');
      assert.equal(gauss.reverse.stats.gaussFlux,gauss.on.stats.gaussFlux);assert.notEqual(gauss.reverse.image,gauss.on.image);
      assert.equal(gauss.zero.stats.gaussFlux,0);assert.equal(gauss.zero.stats.gaussBox,24);
      assert.equal(gauss.invalid.valid,false);assert.equal(gauss.invalid.stats.boxStatus,'excluded');assert.equal(gauss.invalid.stats.gaussFlux,0);assert.equal(gauss.invalid.stats.gaussBox,24);
      for(const [name,row] of Object.entries(gauss)){assert.ok(good(row.image));saveImage('.gauss-'+name+'.png',Buffer.from(row.image,'base64'));}
      // Same saved lesson; issue the real live-thumbnail action and one frame.
      await until(()=>evaluate("!PlasmaProfile.busy()"),30000);
      await evaluate("document.getElementById('teachingLiveThumb').click();renderLoop(performance.now());true");
      const thumb=await until(()=>evaluate("teachingLiveThumbs.get(teachingGallery.steps[teachingIndex].id)??null"),30000);
      assert.equal(thumb.kind,'3D capture');assert.ok(good(thumb.src.split(',')[1]));
      saveImage('.teaching-thumbnail.png',Buffer.from(thumb.src.split(',')[1],'base64'));
      const restore=await evaluate("(()=>{setDimension('2d');const two=profileEnvironment().backend;setDimension('3d');const three=profileEnvironment().backend;teachingSetMode('laboratory');return {two,three,orbit:sim.orbit.slice(),dimension:sim.dimension,rfOn:sim.rfOn,icpPower:sim.icpPower};})()");
      assert.equal(restore.two,'WebGPU 2D overlay');assert.equal(restore.three,'WebGPU 3D');
      for(const key of ['orbit','dimension','rfOn','icpPower'])assert.deepEqual(restore[key],check.before[key]);
      teachingGPU={pass:true,lesson:check.lessonId,on:on.stats,off:off.stats,reverse:reverse.stats,electric:electric.stats,zero,cache:check.again,gauss:Object.fromEntries(Object.entries(gauss).map(([k,v])=>[k,{stats:v.stats,valid:v.valid}])),orientedFaraday:Object.fromEntries(Object.entries(oriented).map(([k,v])=>[k,{stats:v.stats,disk:v.disk}])),survey:{on:survey.on.stats,off:survey.off.stats},scalar:{B:scalar.b.stats,E:scalar.e.stats,fixed:scalar.fixed.stats,heat:scalar.heat.stats,zero:scalar.zero},spatial:{instrument:instrument.stats,wide:wide.stats,reverse:reversedDisk.stats,dc:dcDisk,off:noInstrument},thumbnail:{kind:thumb.kind,stats:pngPixels(thumb.src.split(',')[1]).stats()},restore};
      console.log('PASS real 3D teaching geometry, magnetic closed-box flux/exclusion, oriented Faraday, scalar tiles, sample transect, screen-width control, signed drive, live thumbnail and laboratory restoration');
    }catch(e){teachingGPU={pass:false,error:e.message};console.log('FAIL real 3D teaching '+e.stack);}
  }
  let bindingReuse=null,bindingTestInterrupted=false;
  if(process.env.REQUIRE_BINDINGS==='1'&&applicationCanvas?.nonblank){
    try{
      const samples=await evaluate(`(async()=>{
        const visible=visible3D(),d=visible.device;
        if(typeof visible.kinetic.invalidateBindings!=='function')throw Error('Bounded binding reuse unavailable');
        const saved={time:sim.time,quality:sim.quality,turbAnimate:sim.turbAnimate,rfOn:sim.rfOn,ne:sim.ne,ionEnergy:sim.ionEnergy,fxEnabled:sim.fxEnabled,particleCount:sim.particleCount,turbCache:sim.turbCache,turbRay:sim.turbRay,turbLight:sim.turbLight,fxOverrides:sim.fxOverrides};
        const configuration={time:0,quality:'low',turbAnimate:false,rfOn:true,ne:1e10,ionEnergy:100,fxEnabled:true,particleCount:1000,turbCache:16,turbRay:4,turbLight:1,fxOverrides:{...sim.fxOverrides,volumeResolution:'16',volumeRenderScale:'4',volumeSteps:'4',volumeLightSteps:1,procCloudRenderScale:4}};
        Object.assign(sim,configuration);
        async function sample(reuse,measure=true){
          // Fresh owners reset *all* prior-frame inputs, including chamber-layer
          // masks and particle storage; resetting only temporal histories does not.
          const baseline=PlasmaProfile.resources(),c=new ChamberRenderer3D(d,document.createElement('canvas'),visible.format);
          try{
            await c.init({aborted:false});await c.initEffects({aborted:false});
            const g=c.kinetic,group=g.group;
            if(!reuse)g.group=function(overrides){this.invalidateBindings();return group.call(this,overrides);};
            await c.draw(0,'capture',true);const frame=await c.draw(0,'capture',true);
            const image=gpuReadbackCanvas(frame).toDataURL('image/png').split(',')[1];
            if(measure)for(let i=0;i<2;i++){c.draw(0,'control');await d.queue.onSubmittedWorkDone();}
            const before={...g.bindingStats},cpu=[];
            if(measure)for(let i=0;i<6;i++){const start=performance.now();c.draw(0,'control');cpu.push(performance.now()-start);await d.queue.onSubmittedWorkDone();}
            const operations=Object.fromEntries(Object.entries(g.bindingStats).map(([key,value])=>[key,value-before[key]]));
            return {image,cpuEncodeMs:cpu,operations,entries:g.bindingCache.size,maxEntries:128,errors:{...g.errors}};
          }finally{
            c.dispose();const remaining=PlasmaProfile.resources();
            if(remaining.totalBytes!==baseline.totalBytes||remaining.trackedLiveCount!==baseline.trackedLiveCount)throw Error('Binding diagnostic owner retained GPU resources');
          }
        }
        try{return {configuration,uncached:await sample(false),control:await sample(false,false),cached:await sample(true)};}
        finally{Object.assign(sim,saved);}
      })()`,180000);
      for(const name of ['uncached','control','cached']){
        const sample=samples[name],decoded=pngPixels(sample.image);
        sample.pixels=decoded.stats();sample.pixelSHA256=createHash('sha256').update(decoded.bytes).digest('hex');
        saveImage('.binding-'+name+'.png',Buffer.from(sample.image,'base64'));
        delete sample.image;
      }
      bindingReuse={pass:false,pixelIdentical:samples.cached.pixelSHA256===samples.uncached.pixelSHA256,controlIdentical:samples.control.pixelSHA256===samples.uncached.pixelSHA256,
        method:'same software device; fresh renderer owner per case; active illustrative RF; low quality; frozen visual time; 2 seed frames; 2 warm-up and 6 sequential host encode samples; independent uncached repeat checks determinism; explicit cache invalidation is the uncached control; queue wait excluded from encode time; not hardware throughput',...samples};
      assert.equal(samples.control.pixelSHA256,samples.uncached.pixelSHA256,'independent uncached control has identical pixels');
      assert.equal(samples.cached.pixelSHA256,samples.uncached.pixelSHA256,'actual active-discharge GPU readback pixels are identical with/without binding reuse');
      assert.ok(samples.cached.operations.hits>0);assert.ok(samples.cached.entries<=samples.cached.maxEntries);
      for(const sample of [samples.cached,samples.uncached,samples.control]){assert.ok(sample.pixels.colors>32&&sample.pixels.nonblack>100);assert.deepEqual(sample.errors,{});}
      bindingReuse.pass=true;
      console.log('PASS real WebGPU binding reuse: identical active-discharge pixels and bounded reusable descriptors');
    }catch(e){bindingReuse={...bindingReuse,pass:false,error:e.message};bindingTestInterrupted=e.message.startsWith('CDP timeout');console.log('FAIL real WebGPU binding reuse '+e.stack);}
  }
  // Optional destructive lifecycle check on this isolated diagnostic page.
  // The browser API/device is real; SwiftShader remains software evidence.
  let lifecycle=null;
  if(process.env.REQUIRE_LIFECYCLE==='1'&&applicationCanvas?.nonblank&&!bindingTestInterrupted){
    const lifecycleStart=performance.now();
    lifecycle={pass:false,stage:'begin',events:[],closedReferencePolicy:'Only device-free allocation ledgers retained'};
    const stage=name=>{
      lifecycle.stage=name;lifecycle.events.push({stage:name,elapsedMs:performance.now()-lifecycleStart});
      console.log('LIFECYCLE_STAGE '+name);
    };
    const lifecycleState=()=>evaluate(`(()=>{
      const c=gpu?.chamber,pending=gpu?.pendingChamber;
      return {status:statusEl.textContent,epoch:PlasmaProfile.epoch(),sessionAborted:gpuSession?.signal.aborted??null,
        dimension:sim.dimension,effectiveDimension:teachingDimension(),teaching:!!teachingPresentation,
        owner:{present:!!gpu,started3D:gpu?.started3D??null,renderer:!!gpu?.renderer,chamberError:gpu?.chamberError??null,
          pendingChamber:pending?{disposed:pending.disposed,ready:pending.ready,frames:pending.frames}:null,
          chamber:c?{disposed:c.disposed,ready:c.ready,frames:c.frames,effectWarning:c.effectWarning??null,
            effectsReady:c.kinetic?.ready??null,effectErrors:c.kinetic?{...c.kinetic.errors}:null}:null},
        diagnostics:gpuDiagnostics.map(row=>({...row})),adapterAcquisition:window.__adapterAcquisition?.map(row=>({...row}))??null,
        resources:PlasmaProfile.resources(),mode:PlasmaProfile.mode(),pending:PlasmaProfile.pending(),
        beforeLedger:window.__lifecycleBefore?.ledger?.snapshot()??null,
        lossLedger:window.__lifecycleLive?.ledger?.snapshot()??null,capture:window.__lifecycleCapture??null,
        process:{time:sim.processTime,etch:sim.etchDepth,mask:sim.maskRemain,rf:sim.rfOn}};
    })()`,10000);
    const waitLifecycleReady=async name=>{
      stage(name);
      let last;
      try{return await until(async()=>{
        last=await evaluate(`({ready:!!gpu?.chamber?.kinetic&&gpuDiagnostics.some(row=>row.stage==='effects-first-submit'&&row.status==='pass'),
          status:statusEl.textContent,aborted:gpuSession?.signal.aborted??null,last:gpuDiagnostics.at(-1)??null,
          failed3D:gpuDiagnostics.some(row=>row.stage==='3d-initialisation'&&row.status==='error')})`);
        if(last.ready)return last;
        if(last.aborted||last.failed3D)throw Error('terminal startup state: '+last.status+'; last stage '+JSON.stringify(last.last));
        return false;
      },60000);}catch(error){lifecycle.lastReadiness=last;throw Error(name+': '+error.message);}
    };
    try{
      stage('dispose-effects-and-3d');
      const demotion=await evaluate(`(async()=>{
        const owner=gpu,c=owner.chamber,d=owner.renderer.device;
        if(typeof c?.dispose!=='function')throw Error('Explicit renderer teardown unavailable');
        await d.queue.onSubmittedWorkDone();PlasmaProfile.setMode(false,false);
        const original={quality:sim.quality,fxEnabled:sim.fxEnabled,dimension:sim.dimension},process={time:sim.processTime,etch:sim.etchDepth,mask:sim.maskRemain,rf:sim.rfOn};
        // The witness needs accounting, not an obsolete GPUDevice wrapper.
        window.__lifecycleBefore={ledger:PlasmaProfile.session().ledger,original,process};
        const before=PlasmaProfile.resources();
        c.disposeEffects();c.refreshStack();c.draw(0,'control');await d.queue.onSubmittedWorkDone();
        const base=PlasmaProfile.resources();
        c.dispose();owner.chamber=null;owner.chamberError='Diagnostic 3D teardown';showRenderer();
        owner.renderer.draw(owner.context,0,'control');await d.queue.onSubmittedWorkDone();
        const twoD=PlasmaProfile.resources(),expectedBytes=owner.renderer.bytes;
        return {before,base,twoD,expectedBytes,retained3D:c.ownedResources.size,baseContextReleased:c.context===null,process,afterProcess:{time:sim.processTime,etch:sim.etchDepth,mask:sim.maskRemain,rf:sim.rfOn}};
      })()`);
      lifecycle.demotion=demotion;
      assert.ok(demotion.base.totalBytes<demotion.before.totalBytes,'effect teardown actually releases GPU allocations');
      assert.equal(demotion.twoD.totalBytes,demotion.expectedBytes,'only the live 2D buffers remain');
      assert.equal(demotion.twoD.trackedLiveCount,2);assert.equal(demotion.retained3D,0);assert.equal(demotion.baseContextReleased,true);
      assert.deepEqual(demotion.afterProcess,demotion.process,'teardown does not step the process model');
      // Restart twice, including overlap before the older adapter request resolves.
      stage('overlapping-restart-request');
      await evaluate('(async()=>{const a=startGPU(),b=startGPU();await Promise.all([a,b]);return true;})()');
      await waitLifecycleReady('overlapping-restart-ready');
      stage('overlapping-restart-capture');
      const restarted=await evaluate(`(async()=>{
        const old=window.__lifecycleBefore.ledger.snapshot();
        const frame=await visible3D().draw(0,'capture',true);
        window.__lifecycleLive={ledger:PlasmaProfile.session().ledger};
        return {old,epoch:PlasmaProfile.epoch(),status:statusEl.textContent,image:gpuReadbackCanvas(frame).toDataURL('image/png').split(',')[1],process:{time:sim.processTime,etch:sim.etchDepth,mask:sim.maskRemain,rf:sim.rfOn}};
      })()`);
      assert.equal(restarted.old.totalBytes,0);assert.equal(restarted.old.trackedLiveCount,0);
      assert.deepEqual(restarted.process,demotion.process);
      const restartPixels=pngPixels(restarted.image).stats();assert.ok(restartPixels.colors>32&&restartPixels.nonblack>100);
      lifecycle.restarted={old:restarted.old,epoch:restarted.epoch,status:restarted.status,pixels:restartPixels};
      saveImage('.lifecycle-restart.png',Buffer.from(restarted.image,'base64'));
      stage('destroy-device-with-pending-capture');
      await evaluate(`(()=>{const pending=visible3D().draw(0,'capture',true);window.__lifecycleCapture=null;pending.then(()=>window.__lifecycleCapture={status:'completed'},e=>window.__lifecycleCapture={status:'cancelled',message:e.message});gpu.renderer.device.destroy();return true;})()`);
      stage('await-device-loss-fallback');
      const lost=await until(()=>evaluate("!gpu&&window.__lifecycleCapture&&statusEl.textContent.includes('Canvas mode')?{status:statusEl.textContent,profile:PlasmaProfile.resources(),old:window.__lifecycleLive.ledger.snapshot(),capture:window.__lifecycleCapture}:null"),15000);
      lifecycle.lost=lost;
      assert.equal(lost.profile,null);assert.equal(lost.old.totalBytes,0);assert.equal(lost.old.trackedLiveCount,0);
      stage('post-loss-restart-request');
      await evaluate('startGPU().then(()=>true)');
      lifecycle.afterRestartRequest=await lifecycleState();
      await waitLifecycleReady('post-loss-restart-ready');
      stage('post-loss-recovery-capture');
      const recovered=await evaluate(`(async()=>{const frame=await visible3D().draw(0,'capture',true);return {status:statusEl.textContent,epoch:PlasmaProfile.epoch(),image:gpuReadbackCanvas(frame).toDataURL('image/png').split(',')[1],process:{time:sim.processTime,etch:sim.etchDepth,mask:sim.maskRemain,rf:sim.rfOn}};})()`);
      const recoveryPixels=pngPixels(recovered.image).stats();assert.ok(recoveryPixels.colors>32&&recoveryPixels.nonblack>100);
      assert.deepEqual(recovered.process,demotion.process);
      saveImage('.lifecycle-recovered.png',Buffer.from(recovered.image,'base64'));
      lifecycle.recovered={epoch:recovered.epoch,status:recovered.status,pixels:recoveryPixels};
      lifecycle.pass=true;stage('complete');
      console.log('PASS real WebGPU effect teardown, 3D-to-2D demotion, overlapping restart, device loss and recovered nonblank rendering');
    }catch(e){
      lifecycle.pass=false;lifecycle.error=e.message;lifecycle.failedStage=lifecycle.stage;
      try{lifecycle.failureState=await lifecycleState();}catch(snapshotError){lifecycle.snapshotError=snapshotError.message;}
      lifecycle.hostMemory=sampleProcessMemory(child.pid,[os.tmpdir(),path.dirname(output)]);
      console.log('FAIL real WebGPU lifecycle '+e.stack+'\nLIFECYCLE_FAILURE '+JSON.stringify(lifecycle));
    }
  }
  const adapterAcquisition=await evaluate('window.__adapterAcquisition??null').catch(error=>({unavailable:error.message}));
  const out={schema:'plasma-software-diagnostics/2',file:path.basename(file),sourceSHA256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),harnessSHA256:createHash('sha256').update(fs.readFileSync(fileURLToPath(import.meta.url))).digest('hex'),browser:spawnSync(chrome,['--version'],{encoding:'utf8'}).stdout.trim(),softwareBackend,flags,probe,state,routeWitness,applicationCanvas,applicationPixels,teachingGPU,bindingReuse,lifecycle,adapterAcquisition,exceptions:errors,stderr};
  writeDiagnosticJSON(output,out);
  const presented=!!(probe.offscreen?.pass&&probe.canvasPixels?.pass&&probe.compositor?.pass&&state.ready&&routeWitness?.visible&&routeWitness.framesAfter>0&&applicationCanvas?.nonblank&&applicationPixels?.nonblank&&errors.length===0&&(process.env.REQUIRE_TEACHING_GPU!=='1'||teachingGPU?.pass)&&(process.env.REQUIRE_LIFECYCLE!=='1'||lifecycle?.pass)&&(process.env.REQUIRE_BINDINGS!=='1'||bindingReuse?.pass));
  console.log((presented?'SOFTWARE 3D PRESENTATION WITNESSED (not physical acceptance)':'UNQUALIFIED software 3D')+' '+JSON.stringify(out));
  if(process.env.REQUIRE_PRESENTATION==='1'&&!presented)process.exitCode=1;
}finally{
  if(ws?.readyState===WebSocket.OPEN&&sendCommand)try{await sendCommand('Browser.close',{},1000);}catch{}
  for(const request of requests.values()){clearTimeout(request.timer);request.reject(Error('Diagnostic browser closed'));}
  requests.clear();ws?.close();
  const stop=signal=>{try{if(process.platform!=='win32')process.kill(-child.pid,signal);else child.kill(signal);}catch{}};
  stop('SIGTERM');
  if(child.exitCode===null&&child.signalCode===null)await Promise.race([new Promise(resolve=>child.once('exit',resolve)),sleep(1000)]);
  stop('SIGKILL');await sleep(50);
  try{fs.rmSync(dir,{recursive:true,force:true});}catch{}
}
