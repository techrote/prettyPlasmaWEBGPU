// Executes the real embedded host with strict ownership/fault injection.
// Resource counts are descriptor-mock evidence, not driver VRAM measurements.
import test from 'node:test';
import assert from 'node:assert/strict';
import {host} from './helpers/gpu-host.mjs';
const signal={aborted:false};
async function quiet(h){h.p.setMode(false,false);await h.drain();}
function assertEmpty(h){h.compareLedger();assert.equal(h.live.size,0);assert.equal(h.c.ownedResources.size,0);}
async function untilMicro(check){for(let i=0;i<200;i++){if(check())return;await Promise.resolve();}throw Error('Expected deferred compilation stage');}

test('complete 3D optical/FFT host disposal releases every resource and is idempotent',async()=>{
  const h=await host();h.sim.fxOverrides.volumeSource='spectral';h.c.refreshStack();await h.draw();await quiet(h);
  assert.ok(h.live.size>70);h.compareLedger();h.c.dispose();assertEmpty(h);
  assert.equal(h.context.unconfigureCount,1);h.c.dispose();assertEmpty(h);assert.equal(h.context.unconfigureCount,1);
  assert.throws(()=>h.c.draw(0),/disposed/);
});

test('base 3D initialization failure releases already-created camera, wafer and context resources',async()=>{
  const h=await host({initialize:false});h.fault.allocate=d=>d.label==='reactor solid geometry';
  await assert.rejects(h.c.init(signal),/Injected allocation failure/);assert.ok(h.live.size>0);
  h.c.dispose();assertEmpty(h);assert.equal(h.context.configured,false);
});

test('partial effects initialization returns to the exact live base-scene allocation set',async()=>{
  for(const label of ['kinetic controls','neutral kinetic white']){
    const h=await host({effects:false}),base=new Set(h.live);await quiet(h);
    h.fault.allocate=d=>d.label===label;
    await assert.rejects(h.c.initEffects(signal),/Injected allocation failure/);
    assert.deepEqual(h.live,base,label);h.compareLedger();assert.equal(h.c.ocean,null);assert.equal(h.c.kinetic,null);
    h.fault.allocate=null;await h.draw();assert.ok(h.commands.length>0,'base HDR still renders');
    h.c.dispose();assertEmpty(h);
  }
});

test('partial cache and temporal allocations are reclaimed even before their owner arrays commit',async()=>{
  for(const label of ['Procedural cloud density generation 1','scene history B']){
    const h=await host();await quiet(h);let injected=false;
    h.fault.allocate=d=>d.label?.includes(label)&&(injected=true);
    assert.throws(()=>h.c.draw(1/60),/Injected allocation failure/);assert.ok(injected,label);
    h.p.cancel();h.c.dispose();assertEmpty(h);
  }
});

test('failed resize releases old retired targets and new partial targets exactly once',async()=>{
  const h=await host();await h.draw();await quiet(h);h.ctx.viewport.clientWidth=1280;
  h.fault.allocate=d=>d.label==='visible materials and emissions';
  assert.throws(()=>h.c.draw(1/60),/Injected allocation failure/);
  assert.ok(h.c.pendingDestroy.length>0);h.p.cancel();h.c.dispose();assertEmpty(h);
});

test('teardown during deferred optical compilation never allocates again or publishes a late graph',async()=>{
  const h=await host({effects:false});await quiet(h);
  let release,entered=false;const barrier=new Promise(r=>release=r),make=h.device.createRenderPipelineAsync;
  h.device.createRenderPipelineAsync=async d=>{if(d.label==='Kinetic mask'){entered=true;await barrier;}return make(d);};
  const pending=h.c.initEffects(signal);await untilMicro(()=>entered);
  h.c.dispose();assertEmpty(h);const count=h.p.resources().created;
  release();await pending;await h.drain();assertEmpty(h);assert.equal(h.p.resources().created,count);
  assert.equal(h.c.kinetic,null);assert.equal(h.c.pendingKinetic,null);
});

test('repeated quality/effect target transitions retain only current resources before teardown',async()=>{
  const h=await host();await quiet(h);let total;
  for(let round=0;round<6;round++){
    for(const quality of ['low','high']){h.sim.quality=quality;await h.draw();h.compareLedger();assert.equal(h.c.pendingDestroy.length,0);}
    h.sim.fxEnabled=false;h.c.refreshStack();await h.draw();h.compareLedger();
    h.sim.fxEnabled=true;h.c.refreshStack();await h.draw();h.compareLedger();
    if(total!==undefined)assert.equal(h.p.resources().totalBytes,total,'steady cycle ends at same descriptor budget');
    total=h.p.resources().totalBytes;
    assert.equal(h.c.ownedResources.size,h.live.size-h.c.ocean.buffers.length,'ownership tracks live allocations only');
  }
  h.c.dispose();assertEmpty(h);
});

test('2D renderer disposal and cancelled pipeline initialization release all owned buffers',async()=>{
  const h=await host({initialize:false});await quiet(h);h.context.configure();
  const r=await h.makeParticleRenderer(h.device,'bgra8unorm',signal);r.draw(h.context,1/60);await h.drain();
  assert.ok(h.live.size===2);r.dispose();assertEmpty(h);r.dispose();assertEmpty(h);assert.throws(()=>r.draw(h.context,0),/disposed/);
  const cancel={aborted:false};let release;const barrier=new Promise(resolve=>release=resolve),make=h.device.createRenderPipelineAsync;
  h.device.createRenderPipelineAsync=async d=>{await barrier;return make(d);};
  const pending=h.makeParticleRenderer(h.device,'bgra8unorm',cancel);cancel.aborted=true;release();
  assert.equal(await pending,null);assertEmpty(h);
});

test('failed 2D particle growth preserves the previous allocation and frees its partial replacement',async()=>{
  const h=await host({initialize:false});await quiet(h);h.context.configure();
  const r=await h.makeParticleRenderer(h.device,'bgra8unorm',signal);r.draw(h.context,1/60);await h.drain();
  const before=new Set(h.live),oldBytes=r.bytes,bind=h.device.createBindGroup;
  h.sim.particleCount=100000;let calls=0;
  h.device.createBindGroup=desc=>{if(++calls===2)throw Error('Injected binding failure');return bind(desc);};
  assert.throws(()=>r.draw(h.context,1/60),/Injected binding failure/);assert.deepEqual(h.live,before);assert.equal(r.bytes,oldBytes);
  h.device.createBindGroup=bind;h.sim.particleCount=50000;r.draw(h.context,1/60);await h.drain();r.dispose();assertEmpty(h);
});
