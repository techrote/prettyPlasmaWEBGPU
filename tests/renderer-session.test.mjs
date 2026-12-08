// Actual startup/prepare3D functions with independently owned mock devices.
// Exercises late asynchronous completions and failure routing, not shader execution.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {host} from './helpers/gpu-host.mjs';
async function untilMicro(check){for(let i=0;i<500;i++){if(check())return;await Promise.resolve();}throw Error('Deferred session stage did not arrive');}
async function fixture(count=1){
  const hosts=[];for(let i=0;i<count;i++)hosts.push(await host({initialize:false}));
  const h=hosts[0],contexts={scene:{...h.context,configured:false,unconfigureCount:0}},control={adapter:0,request:null};
  const adapters=hosts.map((entry,index)=>{
    const d=entry.device;entry.p.detach(d);d.destroyed=false;d.destroyCount=0;d.listeners={};
    d.lost=new Promise(resolve=>d.resolveLoss=resolve);
    d.destroy=()=>{if(d.destroyed)return;d.destroyed=true;d.destroyCount++;d.resolveLoss({reason:'destroyed',message:'Test device destroyed'});};
    d.addEventListener=(name,callback)=>d.listeners[name]=callback;
    return {features:d.features,limits:d.limits,info:{vendor:'descriptor-mock',isFallbackAdapter:true},requestDevice:()=>control.request?control.request(index):Promise.resolve(d)};
  });
  Object.assign(h.ctx,{AbortController,setTimeout,clearTimeout,isSecureContext:true,
    navigator:{userAgent:'descriptor-mock',gpu:{getPreferredCanvasFormat:()=> 'bgra8unorm',requestAdapter:async()=>adapters[control.adapter++]}},
    canvas:h.canvas,canvas3D:{width:1,height:1,getContext:()=>contexts.scene},statusEl:{textContent:''}});
  const begin=h.source.indexOf('async function prepare3D('),end=h.source.indexOf('function renderLoop(',begin);
  vm.runInContext("let gpu=null,gpuSession=null,gpuDiagnostics=[],teachingPendingThumb=null;function showRenderer(){};function teachingDimension(){return '2d';}\n"+h.source.slice(begin,end),h.ctx);
  const run=code=>vm.runInContext(code,h.ctx);
  return {h,hosts,control,contexts,run,close:()=>run('gpuSession?.abort()')};
}

test('late requestDevice completion cannot replace or unconfigure the newer live session',async()=>{
  const f=await fixture(2),[first,second]=f.hosts;let release;
  f.control.request=i=>i===0?new Promise(r=>release=r):Promise.resolve(second.device);
  const older=f.run('startGPU()');await untilMicro(()=>release);
  await f.run('startGPU()');assert.equal(f.run('gpu.renderer.device'),second.device);assert.equal(second.live.size,2);
  release(first.device);await older;await f.h.drain();
  assert.equal(first.device.destroyCount,1);assert.equal(first.live.size,0);assert.equal(f.run('gpu.renderer.device'),second.device);
  assert.equal(f.h.context.configured,true);assert.equal(f.h.context.unconfigureCount,0);
  f.close();await f.h.drain();assert.equal(second.live.size,0);
});

test('restart while 2D pipelines compile cancels late allocations and keeps the replacement session',async()=>{
  const f=await fixture(2),[first,second]=f.hosts;let release,entered=false;
  const barrier=new Promise(r=>release=r),make=first.device.createRenderPipelineAsync;
  first.device.createRenderPipelineAsync=async desc=>{entered=true;await barrier;return make(desc);};
  const older=f.run('startGPU()');await untilMicro(()=>entered);
  await f.run('startGPU()');const created=f.h.p.resources().created;
  release();await older;await f.h.drain();
  assert.equal(f.run('gpu.renderer.device'),second.device);assert.equal(first.device.destroyCount,1);assert.equal(first.live.size,0);
  assert.equal(f.h.p.resources().created,created,'no late allocations contaminate current ledger');
  f.close();await f.h.drain();assert.equal(second.live.size,0);
});

test('real session device-loss routing releases tracked 2D resources and returns honest Canvas status',async()=>{
  const f=await fixture();await f.run('startGPU()');assert.equal(f.h.live.size,2);
  const session=f.h.p.session();f.h.device.resolveLoss({reason:'unknown',message:'Injected adapter loss'});await f.h.drain();
  assert.equal(f.run('gpu'),null);assert.equal(f.h.live.size,0);assert.equal(session.ledger.snapshot().totalBytes,0);
  assert.match(f.h.ctx.statusEl.textContent,/Canvas mode.*Injected adapter loss/);assert.equal(f.h.device.destroyCount,1);
  assert.equal(f.h.context.configured,false);
});

test('base-3D failure disposes its partial owner while the existing WebGPU 2D renderer remains usable',async()=>{
  const f=await fixture();await f.run('startGPU()');const base=new Set(f.h.live);
  f.h.fault.allocate=d=>d.label==='reactor solid geometry';
  await f.run('prepare3D(gpu,gpuSession.signal)');
  assert.equal(f.run('gpu.chamber'),undefined);assert.equal(f.run('gpu.pendingChamber'),null);
  assert.match(f.run('gpu.chamberError'),/Injected allocation failure/);assert.deepEqual(f.h.live,base);
  assert.equal(f.contexts.scene.configured,false);assert.equal(f.h.context.configured,true);
  f.h.fault.allocate=null;f.run("gpu.renderer.draw(gpu.context,0,'frame')");await f.h.drain();
  f.close();assert.equal(f.h.live.size,0);
});

test('effects initialization failure preserves base HDR, releases every partial effect allocation, and closes cleanly',async()=>{
  const f=await fixture();await f.run('startGPU()');f.h.fault.allocate=d=>d.label==='neutral kinetic white';
  await f.run('prepare3D(gpu,gpuSession.signal)');const c=f.run('gpu.chamber');
  assert.ok(c&&!c.disposed);assert.equal(c.kinetic,null);assert.equal(c.ocean,null);assert.equal(f.run('gpu.pendingChamber'),null);
  assert.match(c.effectWarning,/Base 3D active; effects unavailable/);
  assert.ok([...f.h.live].every(r=>!/(kinetic|ocean|FFT|spectrum|parameters)/i.test(r.desc.label??'')));
  f.h.fault.allocate=null;c.draw(0,'startup');await f.h.drain();f.close();assert.equal(f.h.live.size,0);
});
