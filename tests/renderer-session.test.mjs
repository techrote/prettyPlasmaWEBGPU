// Actual startup/prepare3D functions with independently owned mock devices.
// Exercises late asynchronous completions and failure routing, not shader execution.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {host} from './helpers/gpu-host.mjs';
async function untilMicro(check){for(let i=0;i<500;i++){if(check())return;await Promise.resolve();}throw Error('Deferred session stage did not arrive');}
function manualClock(){
  let now=0,next=0;const pending=new Map();
  return {get now(){return now;},get pending(){return pending.size;},
    performance:{now:()=>now,mark(){}},
    setTimeout(fn,ms){const id=++next;pending.set(id,{at:now+ms,fn});return id;},clearTimeout(id){pending.delete(id);},
    async advance(ms){const target=now+ms;for(let n=0;n<100;n++)await Promise.resolve();while(true){const due=[...pending].sort((a,b)=>a[1].at-b[1].at).find(([,row])=>row.at<=target);if(!due)break;
      now=due[1].at;pending.delete(due[0]);due[1].fn();for(let n=0;n<100;n++)await Promise.resolve();
    }now=target;for(let n=0;n<100;n++)await Promise.resolve();}
  };
}
async function fixture(count=1,{clock=null}={}){
  const hosts=[];for(let i=0;i<count;i++)hosts.push(await host({initialize:false}));
  const h=hosts[0],contexts={scene:{...h.context,configured:false,unconfigureCount:0}},control={adapter:0,request:null,requestAdapter:null};
  const adapters=hosts.map((entry,index)=>{
    const d=entry.device;entry.p.detach(d);d.destroyed=false;d.destroyCount=0;d.listeners={};
    d.lost=new Promise(resolve=>d.resolveLoss=resolve);
    d.destroy=()=>{if(d.destroyed)return;d.destroyed=true;d.destroyCount++;d.resolveLoss({reason:'destroyed',message:'Test device destroyed'});};
    d.addEventListener=(name,callback)=>d.listeners[name]=callback;
    return {features:d.features,limits:d.limits,info:{vendor:'descriptor-mock',isFallbackAdapter:true},requestDevice:()=>control.request?control.request(index):Promise.resolve(d)};
  });
  Object.assign(h.ctx,{AbortController,setTimeout,clearTimeout,isSecureContext:true,
    navigator:{userAgent:'descriptor-mock',gpu:{getPreferredCanvasFormat:()=> 'bgra8unorm',requestAdapter:()=>{const i=control.adapter++;return control.requestAdapter?control.requestAdapter(i,adapters[i]):Promise.resolve(adapters[i]);}}},
    canvas:h.canvas,canvas3D:{width:1,height:1,getContext:()=>contexts.scene},statusEl:{textContent:''}});
  if(clock)Object.assign(h.ctx,{performance:clock.performance,setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout});
  const begin=h.source.indexOf('async function prepare3D('),end=h.source.indexOf('function renderLoop(',begin);
  vm.runInContext("let gpu=null,gpuSession=null,gpuDiagnostics=[],teachingPendingThumb=null;function showRenderer(){};function teachingDimension(){return '2d';}\n"+h.source.slice(begin,end),h.ctx);
  const run=code=>vm.runInContext(code,h.ctx);
  return {h,hosts,adapters,control,contexts,run,close:()=>run('gpuSession?.abort()')};
}

test('a six-second adapter acquisition keeps Canvas available and can complete within the total startup budget',async t=>{
  const clock=manualClock(),f=await fixture(1,{clock});t.after(f.close);
  f.control.requestAdapter=(_,adapter)=>new Promise(resolve=>clock.setTimeout(()=>resolve(adapter),6000));
  let settled=false;const startup=f.run('startGPU()').then(()=>settled=true);
  await clock.advance(5000);
  assert.equal(settled,false);assert.equal(f.run('gpuSession.signal.aborted'),false);
  assert.equal(f.run('gpu'),null);assert.match(f.h.ctx.statusEl.textContent,/Canvas ready.*still starting/i);
  await clock.advance(1000);await startup;
  assert.equal(f.run('gpu.renderer.device'),f.h.device);assert.equal(f.h.live.size,2);assert.equal(clock.pending,0);
  assert.ok(f.run("gpuDiagnostics.some(row=>row.stage==='2d-first-submit'&&row.status==='pass')"));
  f.close();assert.equal(f.h.live.size,0);
});

test('a never-settling adapter reaches the total deadline and releases the caller without a GPU allocation',async t=>{
  const clock=manualClock(),f=await fixture(1,{clock});t.after(f.close);
  f.control.requestAdapter=()=>new Promise(()=>{});
  let settled=false;f.run('startGPU()').then(()=>settled=true);
  await clock.advance(14999);assert.equal(settled,false);
  await clock.advance(1);assert.equal(settled,true,'startGPU must stop waiting even when the native promise never settles');
  assert.match(f.h.ctx.statusEl.textContent,/Canvas mode.*startup timed out/);assert.equal(f.run('gpu'),null);
  assert.equal(f.h.live.size,0);assert.equal(clock.pending,0);
  const deadline=f.run("gpuDiagnostics.find(row=>row.stage==='startup-deadline')");
  assert.equal(JSON.parse(deadline.message).stage,'browser-adapter');assert.equal(JSON.parse(deadline.message).elapsedMs,15000);
});

test('a timed-out adapter can fulfill after a replacement without requesting an obsolete device or changing current diagnostics',async t=>{
  const clock=manualClock(),f=await fixture(2,{clock});t.after(f.close);let release,obsoleteDeviceRequests=0;
  f.control.requestAdapter=(i,adapter)=>i===0?new Promise(resolve=>release=()=>resolve(adapter)):Promise.resolve(adapter);
  f.control.request=i=>{if(i===0)obsoleteDeviceRequests++;return Promise.resolve(f.hosts[i].device);};
  let settled=false;f.run('startGPU()').then(()=>settled=true);await clock.advance(15000);assert.equal(settled,true);
  await f.run('startGPU()');const current=f.run('gpu'),diagnostics=JSON.stringify(f.run('gpuDiagnostics'));
  release();await f.h.drain();
  assert.equal(obsoleteDeviceRequests,0);assert.equal(f.run('gpu'),current);assert.equal(JSON.stringify(f.run('gpuDiagnostics')),diagnostics);
  assert.equal(f.hosts[0].live.size,0);assert.equal(f.h.context.unconfigureCount,0);
});

test('a timed-out device request destroys its late device once and cannot detach the replacement ledger',async t=>{
  const clock=manualClock(),f=await fixture(2,{clock});t.after(f.close);let release;
  f.control.request=i=>i===0?new Promise(resolve=>release=resolve):Promise.resolve(f.hosts[1].device);
  let settled=false;f.run('startGPU()').then(()=>settled=true);await untilMicro(()=>release);
  await clock.advance(15000);assert.equal(settled,true);await f.run('startGPU()');
  const ledger=f.h.p.session().ledger,created=ledger.snapshot().created;
  release(f.hosts[0].device);await f.h.drain();
  assert.equal(f.hosts[0].device.destroyCount,1);assert.equal(f.hosts[0].live.size,0);
  assert.equal(f.run('gpu.renderer.device'),f.hosts[1].device);assert.equal(f.h.p.session().ledger,ledger);
  assert.equal(ledger.snapshot().created,created);assert.equal(f.h.context.unconfigureCount,0);
});

test('late native rejection after timeout is handled and cannot overwrite a replacement session',async t=>{
  const clock=manualClock(),f=await fixture(2,{clock});t.after(f.close);let reject;
  f.control.requestAdapter=(i,adapter)=>i===0?new Promise((_,r)=>reject=r):Promise.resolve(adapter);
  let settled=false;f.run('startGPU()').then(()=>settled=true);await clock.advance(15000);assert.equal(settled,true);
  await f.run('startGPU()');const status=f.h.ctx.statusEl.textContent;
  reject(Error('Late rejected adapter'));await f.h.drain();
  assert.equal(f.h.ctx.statusEl.textContent,status);assert.equal(f.run('gpu.renderer.device'),f.hosts[1].device);
});

test('pipeline or first-queue stalls share the total deadline and release owned allocations',async t=>{
  for(const stage of ['pipelines','queue']){
    const clock=manualClock(),f=await fixture(1,{clock});t.after(f.close);
    if(stage==='pipelines')f.h.device.createRenderPipelineAsync=()=>new Promise(()=>{});
    else f.h.device.queue.onSubmittedWorkDone=()=>new Promise(()=>{});
    let settled=false;f.run('startGPU()').then(()=>settled=true);
    await clock.advance(15000);assert.equal(settled,true,stage);assert.equal(f.run('gpu'),null);
    assert.equal(f.h.live.size,0);assert.equal(f.h.device.destroyCount,1);assert.equal(clock.pending,0);
    assert.match(f.h.ctx.statusEl.textContent,/Canvas mode.*startup timed out/);
  }
});

test('timestamp-feature retry uses the original total deadline rather than opening another startup budget',async t=>{
  const clock=manualClock(),f=await fixture(2,{clock});t.after(f.close);
  f.control.requestAdapter=(i,adapter)=>i===0?Promise.resolve(adapter):new Promise(()=>{});
  f.control.request=()=>new Promise((_,reject)=>clock.setTimeout(()=>reject(Error('Timestamp feature rejected')),8000));
  let settled=false;f.run('startGPU()').then(()=>settled=true);
  await clock.advance(8000);assert.equal(settled,false);assert.equal(f.control.adapter,2);
  await clock.advance(7000);assert.equal(settled,true);assert.equal(clock.pending,0);
  const deadline=f.run("gpuDiagnostics.find(row=>row.stage==='startup-deadline')");
  assert.equal(JSON.parse(deadline.message).stage,'browser-adapter-retry');assert.equal(JSON.parse(deadline.message).elapsedMs,15000);
  assert.equal(f.hosts[0].live.size,0);assert.equal(f.hosts[1].live.size,0);
});

test('unavailable or rejected adapters still return immediate truthful Canvas fallback without waiting for the notice',async t=>{
  for(const rejection of [false,true]){
    const clock=manualClock(),f=await fixture(1,{clock});t.after(f.close);
    f.control.requestAdapter=()=>rejection?Promise.reject(Error('Adapter request rejected')):Promise.resolve(null);
    await f.run('startGPU()');
    assert.match(f.h.ctx.statusEl.textContent,rejection?/Canvas mode.*Adapter request rejected/:/Canvas mode.*WebGPU unavailable/);
    assert.equal(clock.now,0);assert.equal(clock.pending,0);assert.equal(f.h.live.size,0);assert.equal(f.run('gpu'),null);
  }
});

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
