// Actual embedded host against a strict descriptor/command mock; no shader execution.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const defaultHTML=fs.readFileSync(new URL('../../plasma-chamber-webgpu.html',import.meta.url),'utf8');
export async function host({initialize=true,effects=true,recordBindings=false,sourceHTML=defaultHTML}={}){
  const scripts=[...sourceHTML.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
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
  const commands=[],live=new Set(),metrics={views:0,bindGroups:0,bufferWrites:0,textureWrites:0};let serial=0;
  const fault={allocate:null};
  function resource(desc,type){
    if(fault.allocate?.(desc,type))throw Error("Injected allocation failure: "+desc.label);
    const s=desc.size,r={type,desc,width:s?.width??s?.[0],height:s?.height??s?.[1]??1,
      size:type==='buffer'?s:undefined,destroyed:false,
      createView(d={}){assert.ok(!this.destroyed);metrics.views++;return{texture:this,desc:d}},
      destroy(){assert.ok(!this.destroyed,'double destroy '+desc.label);this.destroyed=true;live.delete(this)}};
    if(type==='buffer'){r.data=new ArrayBuffer(desc.size);r.mapState='unmapped';
      r.mapAsync=async()=>{r.mapState='mapped'};r.getMappedRange=(offset=0,size=r.data.byteLength-offset)=>r.data.slice(offset,offset+size);r.unmap=()=>{r.mapState='unmapped'};}
    live.add(r);return r;
  }
  const pipe=desc=>({desc,getBindGroupLayout(){return {}}});
  const queue={writeBuffer(){metrics.bufferWrites++},writeTexture(){metrics.textureWrites++},submit(cmd){commands.push(cmd[0])},onSubmittedWorkDone(){return Promise.resolve()}};
  const device={features:new Set(['timestamp-query']),limits:{maxTextureDimension2D:8192,maxTextureDimension3D:2048},queue,
    createTexture:desc=>resource(desc,'texture'),createBuffer:desc=>resource(desc,'buffer'),createSampler:()=>({}),
    createBindGroupLayout:()=>({}),createPipelineLayout:()=>({}),createBindGroup:desc=>{metrics.bindGroups++;return{desc}},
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
        return{setPipeline(p){if(recordBindings)(q.pipelines??=[]).push(p.desc.label??p.desc.compute?.entryPoint??p.desc.fragment?.entryPoint)},
          setBindGroup(index,g){
            const bindings=g.desc.entries.map(({binding,resource:r})=>{
              const obj=r.texture??r.buffer;if(obj)assert.ok(!obj.destroyed,'bound destroyed resource '+obj.desc.label);
              return {binding,kind:obj?.type??'sampler',label:obj?.desc.label??null,size:obj?.desc.size??null,view:r.texture?r.desc:null};
            });
            if(recordBindings)(q.bindings??=[]).push({index,bindings});
          },setVertexBuffer(index,b){assert.ok(!b.destroyed)},draw(){q.draws++},dispatchWorkgroups(){q.dispatches++},end(){}};
      }
      return {beginComputePass:desc=>begin('compute',desc),beginRenderPass:desc=>begin('render',desc),
        clearBuffer(){enc.events.push('clear')},copyTextureToTexture(){enc.events.push('copy')},copyTextureToBuffer(){enc.events.push('capture')},
        resolveQuerySet(q,first,count,b,offset){
          assert.equal(offset%256,0);for(let i=first;i<first+count;i++)assert.ok(seen.has(i),'resolved unwritten query');
          new BigUint64Array(b.data,offset,count).set(q.words.slice(first,first+count));
        },copyBufferToBuffer(a,ao,b,bo,len){new Uint8Array(b.data,bo,len).set(new Uint8Array(a.data,ao,len))},finish(){return enc}};
    }};
  const context={configured:false,unconfigureCount:0,configure(){this.configured=true},unconfigure(){this.configured=false;this.unconfigureCount++},getCurrentTexture(){assert.ok(this.configured);return{width:canvas.width,height:canvas.height,createView(){return{}}}}};
  const canvas={width:1,height:1,getContext:()=>context};
  const drain=async()=>{for(let i=0;i<20;i++)await Promise.resolve()};
  p.attach(device,{});const c=new Renderer(device,canvas,'bgra8unorm');
  if(initialize){await c.init({aborted:false});if(effects)await c.initEffects({aborted:false});c.refreshStack();}
  sim.rfOn=true;sim.ne=1e10;p.setMode(true,true);
  async function draw(){sim.time+=1/60;c.draw(1/60);await drain();}
  function compareLedger(){
    const r=p.resources();assert.equal(r.trackedLiveCount,live.size);
    const bytes=[...live].reduce((n,r)=>n+(r.type==='buffer'?r.desc.size:p.textureBytes(r.desc)),0);
    assert.equal(r.totalBytes,bytes);assert.equal(r.unaccountedFormatCount,0);
  }
  const factorySource=source.slice(source.indexOf("const particleShader ="),source.indexOf("function visible3D()"));
  vm.runInContext(factorySource,ctx);
  const makeParticleRenderer=vm.runInContext("makeParticleRenderer",ctx);
  return {p,c,sim,device,XenoField,commands,draw,drain,compareLedger,metrics,live,fault,context,canvas,ctx,source,makeParticleRenderer};
}
