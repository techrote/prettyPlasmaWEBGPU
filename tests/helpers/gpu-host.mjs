// Actual embedded host against a strict descriptor/command mock; no shader execution.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {strictGPU} from './gpu-device.mjs';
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
  const {device,commands,live,metrics,fault}=strictGPU({recordBindings});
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
