// Actual application host graph executed against a descriptor/command mock.
// No WGSL execution or real-device validation. All timing values are synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
async function host(){
  const ctx=vm.createContext({console,performance,structuredClone,atob,devicePixelRatio:1,
    viewport:{clientWidth:960,clientHeight:600},
    GPUBufferUsage:{UNIFORM:1,COPY_DST:2,STORAGE:4,VERTEX:8,QUERY_RESOLVE:16,COPY_SRC:32,MAP_READ:64},
    GPUTextureUsage:{TEXTURE_BINDING:1,RENDER_ATTACHMENT:2,COPY_SRC:4,COPY_DST:8,STORAGE_BINDING:16},
    GPUShaderStage:{COMPUTE:1,VERTEX:2,FRAGMENT:4},GPUMapMode:{READ:1}});
  const app=scripts.findIndex(s=>s.includes('const sim = {'));
  assert.ok(app>=4);
  for(let i=0;i<app;i++)vm.runInContext(scripts[i],ctx);
  const source=scripts[app],a=source.indexOf('const sim = {'),b=source.indexOf('const initialSim=');
  vm.runInContext(source.slice(a,b)+'\nfunction clamp(x,min,max){return Math.max(min,Math.min(max,x))} function totalFlow(){return Object.values(sim.flows).reduce((a,b)=>a+b,0)}',ctx);
  const p=vm.runInContext('PlasmaProfile',ctx),sim=vm.runInContext('sim',ctx),
    Renderer=vm.runInContext('ChamberRenderer3D',ctx),XenoField=vm.runInContext('XenoField',ctx);
  const commands=[],live=new Set();let serial=0;
  function resource(desc,type){
    const s=desc.size,r={type,desc,width:s?.width??s?.[0],height:s?.height??s?.[1]??1,
      size:type==='buffer'?s:undefined,destroyed:false,
      createView(d={}){assert.ok(!this.destroyed);return{texture:this,desc:d}},
      destroy(){assert.ok(!this.destroyed,'double destroy '+desc.label);this.destroyed=true;live.delete(this)}};
    if(type==='buffer'){r.data=new ArrayBuffer(desc.size);r.mapState='unmapped';
      r.mapAsync=async()=>{r.mapState='mapped'};r.getMappedRange=(offset,size)=>r.data.slice(offset,offset+size);r.unmap=()=>{r.mapState='unmapped'};}
    live.add(r);return r;
  }
  const pipe=desc=>({desc,getBindGroupLayout(){return {}}});
  const queue={writeBuffer(){},writeTexture(){},submit(cmd){commands.push(cmd[0])},onSubmittedWorkDone(){return Promise.resolve()}};
  const device={features:new Set(['timestamp-query']),limits:{maxTextureDimension2D:8192,maxTextureDimension3D:2048},queue,
    createTexture:desc=>resource(desc,'texture'),createBuffer:desc=>resource(desc,'buffer'),createSampler:()=>({}),
    createBindGroupLayout:()=>({}),createPipelineLayout:()=>({}),createBindGroup:desc=>({desc}),
    createShaderModule:()=>({getCompilationInfo:async()=>({messages:[]})}),
    createRenderPipelineAsync:async desc=>pipe(desc),createComputePipelineAsync:async desc=>pipe(desc),
    pushErrorScope(){},popErrorScope:async()=>null,
    createQuerySet(desc){return{desc,words:new BigUint64Array(desc.count),destroy(){}}},
    createCommandEncoder(){
      const enc={passes:[],events:[]},seen=new Set();
      function begin(type,desc={}){
        const q={type,label:desc.label,dispatches:0,draws:0};enc.passes.push(q);enc.events.push(q.label);
        const tw=desc.timestampWrites;
        if(tw){for(const idx of [tw.beginningOfPassWriteIndex,tw.endOfPassWriteIndex]){
          assert.ok(!seen.has(idx),'duplicate timestamp index in encoder');assert.ok(idx<tw.querySet.desc.count);
          seen.add(idx);tw.querySet.words[idx]=BigInt(++serial*1000000);
        }}
        return{setPipeline(){},setBindGroup(){},setVertexBuffer(){},draw(){q.draws++},dispatchWorkgroups(){q.dispatches++},end(){}};
      }
      return {beginComputePass:desc=>begin('compute',desc),beginRenderPass:desc=>begin('render',desc),
        clearBuffer(){enc.events.push('clear')},copyTextureToTexture(){enc.events.push('copy')},
        resolveQuerySet(q,first,count,b,offset){
          assert.equal(offset%256,0);for(let i=first;i<first+count;i++)assert.ok(seen.has(i),'resolved unwritten query');
          new BigUint64Array(b.data,offset,count).set(q.words.slice(first,first+count));
        },copyBufferToBuffer(a,ao,b,bo,len){new Uint8Array(b.data,bo,len).set(new Uint8Array(a.data,ao,len))},finish(){return enc}};
    }};
  const canvas={width:1,height:1,getContext:()=>({configure(){},getCurrentTexture(){return{createView(){return{}}}}})};
  const drain=async()=>{for(let i=0;i<20;i++)await Promise.resolve()};
  p.attach(device,{});const c=new Renderer(device,canvas,'bgra8unorm');
  await c.init({aborted:false});await c.initEffects({aborted:false});c.refreshStack();sim.rfOn=true;sim.ne=1e10;p.setMode(true,true);
  async function draw(){sim.time+=1/60;c.draw(1/60);await drain();}
  function compareLedger(){
    const r=p.resources();assert.equal(r.trackedLiveCount,live.size);
    const bytes=[...live].reduce((n,r)=>n+(r.type==='buffer'?r.desc.size:p.textureBytes(r.desc)),0);
    assert.equal(r.totalBytes,bytes);assert.equal(r.unaccountedFormatCount,0);
  }
  return {p,c,sim,device,XenoField,commands,draw,drain,compareLedger};
}
test('actual reactor host graph: active default passes, repeated query labels, FFT and ledger',async()=>{
  const h=await host();h.p.beginSample();for(let i=0;i<20;i++)await h.draw();let s=h.p.endSample();
  assert.equal(s.counts.frameSubmitted,20);assert.equal(s.counts.frameCompleted,20);
  assert.equal(s.counts.particleUpdates,20*50000);assert.equal(s.counts.waferDispatches,20);
  assert.equal(s.counts.draws,h.commands.flatMap(c=>c.passes).reduce((n,p)=>n+p.draws,0));
  assert.equal(s.counts.dispatches,h.commands.flatMap(c=>c.passes).reduce((n,p)=>n+p.dispatches,0));
  for(const label of ['Particle transport','Wafer impact accumulation','reactor HDR scene','SceneAux','Depth Pyramid','Volume Density','Volume Light','Volume Raymarch','Cloud Density','Cloud Raymarch','Temporal','Distortion','Feedback','Positive Bloom','Dark Bloom','Colour LUT','AA Resolve','display 3D chamber']){
    assert.ok(s.encodedPasses[label]>0,label);assert.ok(s.gpuPassMs[label]?.count>0,label+' missing synthetic timestamp');
  }
  h.compareLedger();
  h.sim.fxOverrides.volumeSource='spectral';h.c.refreshStack();h.p.beginSample();for(let i=0;i<9;i++)await h.draw();
  s=h.p.endSample();assert.ok(s.encodedPasses['Spectral FFT']>0);assert.ok(s.gpuPassMs['Spectral FFT']?.count>0);h.compareLedger();
});
test('actual planner metadata refreshes without needless target reallocation',async()=>{
  const h=await host();await h.draw();const old=h.c.plan,oldHDR=h.c.hdr;
  h.sim.fxEnabled=false;h.c.refreshStack();await h.draw();
  const expected=h.XenoField.planRenderSize(h.c.settings(),960,600,1,h.device.limits);
  assert.equal(h.c.plan.signature,old.signature);assert.notEqual(expected.estimatedBytes,old.estimatedBytes);
  assert.equal(h.c.plan.estimatedBytes,expected.estimatedBytes);assert.equal(h.c.hdr,oldHDR);
  assert.ok(h.c.plan.requestedRenderWidth>0);h.compareLedger();
});
test('64 actual wafer clear requests coalesce into one pre-transport clear, no extra queue submits',async()=>{
  const h=await host();await h.draw();const n=h.commands.length;h.p.beginSample();
  for(let i=0;i<64;i++)h.c.clearImpacts();
  assert.equal(h.p.pending(),0);assert.equal(h.commands.length,n);
  await h.draw();await h.draw();const s=h.p.endSample();
  assert.equal(h.commands.length,n+2);assert.deepEqual(h.commands[n].events.slice(0,2),['clear','clear']);
  assert.ok(h.commands[n].events.indexOf('Particle transport')>1);
  assert.ok(!h.commands[n+1].events.includes('clear'));assert.equal(s.counts.waferClears,1);
});
test('actual host exports null detailed fields while real commands still run',async()=>{
  const h=await host();h.p.setMode(false,false);h.p.beginSample();await h.draw();const s=h.p.endSample();
  assert.ok(h.commands.at(-1).passes.some(p=>p.draws>0));assert.ok(h.commands.at(-1).passes.some(p=>p.dispatches>0));
  assert.equal(s.counts.draws,null);assert.equal(s.counts.dispatches,null);assert.equal(s.counts.vertices,null);
  assert.equal(s.counts.workgroups,null);assert.equal(s.encodedPasses,null);assert.equal(s.counts.particleUpdates,50000);
});
