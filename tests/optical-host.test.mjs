// This context intentionally has no ChamberRenderer3D, PlasmaProcess or sim.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {strictGPU} from './helpers/gpu-device.mjs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
async function fixture({initialize=true}={}){
  const ctx=vm.createContext({console,performance,structuredClone,atob,
    GPUBufferUsage:{UNIFORM:1,COPY_DST:2,STORAGE:4,VERTEX:8,QUERY_RESOLVE:16,COPY_SRC:32,MAP_READ:64},
    GPUTextureUsage:{TEXTURE_BINDING:1,RENDER_ATTACHMENT:2,COPY_SRC:4,COPY_DST:8,STORAGE_BINDING:16},
    GPUShaderStage:{COMPUTE:1,VERTEX:2,FRAGMENT:4},GPUMapMode:{READ:1}});
  for(const source of ['src/profiling.js','src/vendor/xenofield.js','src/render/capture.js','tests/fixtures/optical-host.js'])vm.runInContext(read(source),ctx,{filename:source});
  assert.equal(vm.runInContext('typeof sim+"/"+typeof PlasmaProcess+"/"+typeof ChamberRenderer3D',ctx),'undefined/undefined/undefined');
  const p=vm.runInContext('PlasmaProfile',ctx),Host=vm.runInContext('OpticalFixtureHost',ctx),gpu=strictGPU({recordBindings:true});
  const canvas={width:1,height:1,getContext:()=>context},context={configured:false,unconfigureCount:0,
    configure(){this.configured=true;},unconfigure(){this.configured=false;this.unconfigureCount++;},
    getCurrentTexture(){assert.ok(this.configured);return{width:canvas.width,height:canvas.height,createView:()=>({})};}};
  p.attach(gpu.device,{fixture:true});p.setMode(true,false);
  const host=new Host(gpu.device,canvas);if(initialize)await host.init();
  const drain=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
  const draw=async overrides=>{host.draw(overrides);await drain();};
  const dispose=()=>{host.dispose();p.setMode(false,false);p.detach(gpu.device);assert.equal(gpu.live.size,0);};
  return {ctx,p,host,...gpu,canvas,context,draw,drain,dispose};
}

test('independent optical host renders formats, semantic masks, volume inputs and timing without chamber state',async()=>{
  const h=await fixture();h.p.setMode(true,true);h.p.beginSample();
  for(let i=0;i<16;i++)await h.draw({volumeEnabled:true,procCloudEnabled:true,feedbackEnabled:true});
  const metrics=h.host.graph.metrics(),window=h.p.endSample();
  for(const name of ['SceneAux','Depth Pyramid','Mask Router','Volume Density','Volume Raymarch','Cloud Raymarch','Feedback','Temporal','Positive Bloom'])assert.ok(window.encodedPasses[name]>0,name);
  assert.ok(window.counts.timestampSamples>=2);assert.equal(window.counts.timestampErrors,0);
  assert.deepEqual({...metrics.errors},{});assert.ok(metrics.bindings.entries<=128);
  const textures=[...h.live].filter(r=>r.type==='texture');
  for(const format of ['rgba16float','rgba8unorm','r32float','depth24plus'])assert.ok(textures.some(t=>t.desc.format===format),format);
  assert.equal(h.host.graph.layout===undefined,false);assert.equal(h.host.graph.buffer.desc.size,1280);
  assert.ok(h.host.sceneGroupRebuilds>=2,'routed material mask is rebound after allocation');
  assert.equal(h.host.graph.group().desc.entries.length,18);
  h.dispose();assert.equal(h.context.unconfigureCount,1);
});

test('independent host resizes, resets temporal histories and releases all ownership on restart',async()=>{
  const h=await fixture();await h.draw();const g=h.host.graph,initial=h.p.resources().totalBytes;
  for(const [width,height] of [[64,48],[160,100],[128,96]]){h.host.resize(width,height);await h.draw();assert.equal(h.host.canvas.width,width);assert.equal(h.host.canvas.height,height);assert.equal(h.p.resources().retiredAwaitingDestroyBytes,0);}
  assert.ok(g.temporal.resetCount>=3);assert.equal(h.p.resources().totalBytes,initial);
  g.temporal.reset(null,'second-host camera cut');assert.equal(g.temporal.tracks.get('scene').valid,false);
  await h.draw();h.host.dispose();h.host.dispose();assert.equal(h.live.size,0);assert.equal(g.bindingCache.size,0);
  assert.throws(()=>h.host.draw(),/unavailable/);
  const Host=vm.runInContext('OpticalFixtureHost',h.ctx),again=new Host(h.device,h.canvas,'bgra8unorm');await again.init();again.draw();await h.drain();again.dispose();
  assert.equal(h.live.size,0);assert.equal(h.context.unconfigureCount,2);h.p.detach(h.device);
});

test('unsupported optical pipeline is reported while the independent base scene stays usable',async()=>{
  const h=await fixture({initialize:false}),compile=h.device.createRenderPipelineAsync;
  h.device.createRenderPipelineAsync=desc=>desc.label==='Kinetic distortion'?Promise.reject(Error('fixture unsupported distortion')):compile(desc);
  await h.host.init();await h.draw({distortionEnabled:true});
  assert.match(h.host.graph.errors.distortion,/unsupported distortion/);assert.ok(h.host.warnings.some(s=>s.includes('base scene retained')));
  assert.ok(h.commands.at(-1).passes.some(p=>p.label==='fixture presentation'));assert.ok(!h.commands.at(-1).passes.some(p=>p.label==='Distortion'));
  h.dispose();
});

test('each chamber semantic mask alone activates and executes its routing pass',async()=>{
  const h=await fixture();
  const neutral={depthEnabled:false,volumeEnabled:false,procCloudEnabled:false,distortionEnabled:false,
    feedbackEnabled:false,positiveEnabled:false,darkEnabled:false,colourEnabled:false,temporalEnabled:false,
    temporalSamples:'off',kineticDebug:'final',maskEnabled:true,maskSourceB:'constant'};
  for(const maskSourceA of ['chamber-wall','silicon-wafer','plasma-bulk','ion-traces','gas-streams','rf-flux']){
    await h.draw({...neutral,maskSourceA});
    assert.equal(h.host.graph.active,true,maskSourceA+' is real optical work');
    assert.equal(h.commands.at(-1).passes.filter(p=>p.label==='Mask Router').length,1,maskSourceA);
  }
  h.dispose();
});

test('partial independent host initialization and pending compilation cancel without orphaned resources',async()=>{
  const h=await fixture({initialize:false});h.fault.allocate=desc=>desc.label==='neutral kinetic white';
  await assert.rejects(h.host.init(),/Injected allocation/);assert.equal(h.live.size,0);assert.equal(h.context.unconfigureCount,1);h.p.detach(h.device);
  const q=await fixture({initialize:false}),compile=q.device.createRenderPipelineAsync;let release;
  q.device.createRenderPipelineAsync=desc=>desc.label==='Kinetic mask'?new Promise(resolve=>{release=()=>resolve(compile(desc));}):compile(desc);
  const pending=q.host.init();for(let i=0;i<100&&!release;i++)await Promise.resolve();assert.ok(release,'expected compilation boundary');q.host.dispose();const created=q.p.resources().created;release();
  assert.equal(await pending,false);assert.equal(q.live.size,0);assert.equal(q.p.resources().created,created);q.p.detach(q.device);
});
