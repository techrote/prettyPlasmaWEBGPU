// No dependencies: run with node --test tests/correctness.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const html=fs.readFileSync(path.join(root,'plasma-chamber-webgpu.html'),'utf8');
function between(start,end) {
  const a=html.indexOf(start),b=html.indexOf(end,a+start.length);
  assert.ok(a>=0&&b>a,'missing source markers: '+start);
  return html.slice(a,b);
}
const initial=new Function('viewPoses',between('const sim = {','const initialSim=structuredClone(sim);')+
  ';return sim;')({chamber:[.62,.35,326,0]});
const physicsSource=between('function updatePhysics(dt) {','// UI Update');
const processKernel=new Function(fs.readFileSync(path.join(root,'models/process-kernel.js'),'utf8')+';return PlasmaProcess;')();
function createModel(changes={}){
  const sim=structuredClone(initial);
  Object.assign(sim,{rfOn:true,...changes});
  const totalFlow=()=>Object.values(sim.flows).reduce((a,b)=>a+b,0);
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const tick=new Function('sim','totalFlow','clamp','PlasmaProcess',
    physicsSource+';return updatePhysics;')(sim,totalFlow,clamp,processKernel);
  return {sim,tick};
}
function advance(m,hz,seconds){
  for(let i=0;i<Math.round(seconds*hz);i++)m.tick(1/hz);
  return m.sim;
}
const modelKeys=['ne','ni','Te','ionEnergy','sheathWidth','etchRate','uniformity','plasmaPot'];
test('every embedded inline JavaScript block parses',()=>{
  const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length>=4);
  for(const [i,s] of scripts.entries())assert.doesNotThrow(()=>new vm.Script(s[1],{filename:'inline-'+i+'.js'}));
});
test('default RF discharge converges without alternating saturation',()=>{
  const m=createModel(),history=[];
  for(let i=0;i<600;i++){m.tick(1/60);history.push(m.sim.ne);}
  assert.ok(history[0]>0 && history.at(-1)<5e12);
  for(let i=1;i<history.length;i++)assert.ok(history[i]>=history[i-1],'density must be monotonic');
  assert.ok((history.at(-1)-history.at(-61))/history.at(-1)<1e-8);
});
test('equilibrium is frame-rate independent at 30, 60, 144 Hz',()=>{
  const states=[30,60,144].map(hz=>advance(createModel(),hz,3));
  for(const key of ['ne','ni','Te','etchRate','uniformity']){
    const values=states.map(s=>s[key]);
    assert.ok((Math.max(...values)-Math.min(...values))<=Math.max(1,Math.abs(values[0]))*1e-10,key);
  }
});
test('off, zero ICP power and zero gas flow clear all derived quantities',()=>{
  for(const mode of ['rfOff','zeroPower','zeroFlow']){
    const m=createModel();advance(m,60,1);
    if(mode==='rfOff')m.sim.rfOn=false;
    if(mode==='zeroPower')m.sim.icpPower=0;
    if(mode==='zeroFlow')for(const k of Object.keys(m.sim.flows))m.sim.flows[k]=0;
    m.tick(1/60);
    for(const k of modelKeys)assert.equal(m.sim[k],0,mode+' '+k);
    for(const v of Object.values(m.sim.species))assert.equal(v,0);
  }
});
test('extinction followed by re-ignition has no stale state',()=>{
  const m=createModel();advance(m,60,.5);m.sim.rfOn=false;m.tick(1/60);
  assert.equal(m.sim.ne,0);assert.equal(m.sim.species.f,0);
  m.sim.rfOn=true;m.tick(1/60);assert.ok(m.sim.ne>0);
});
test('nonnegative finite species and plasma state through start/stop and extreme steps',()=>{
  const m=createModel();
  for(const dt of [0,1/144,1/30,.1,1,10]) {
    m.tick(dt);
    for(const k of modelKeys)assert.ok(Number.isFinite(m.sim[k])&&m.sim[k]>=0,k);
    for(const [k,v] of Object.entries(m.sim.species))
      assert.ok(Number.isFinite(v)&&v>=0,k);
  }
});
test('pure O2, chlorine and fluorocarbon mixtures cannot claim silicon etch',()=>{
  for(const [name,edit] of [
    ['oxygen',s=>{s.flows.sf6=0;s.flows.ar=0;s.flows.o2=200;}],
    ['chlorine',s=>{s.flows.cl2=20;}],
    ['fluorocarbon',s=>{s.flows.chf3=20;}],
    ['clean',s=>{s.recipeMode='clean';}]
  ]) {
    const m=createModel();edit(m.sim);advance(m,60,2);
    assert.equal(m.sim.etchRate,0,name);
  }
});
test('target and mask limits stop the process without overshoot',()=>{
  const target=createModel({running:true,targetDepth:.00005});
  advance(target,60,4);
  assert.equal(target.sim.running,false);
  assert.ok(Math.abs(target.sim.etchDepth-target.sim.targetDepth)<1e-10);
  const mask=createModel({running:true,maskRemain:1e-7});
  advance(mask,60,4);
  assert.equal(mask.sim.running,false);
  assert.equal(mask.sim.maskRemain,0);
  assert.ok(mask.sim.etchDepth<=1e-7*mask.sim.selectivity+1e-12);
});
test('no etch is accumulated with zero power during an active process',()=>{
  const m=createModel({running:true,icpPower:0});
  advance(m,60,4);
  assert.equal(m.sim.etchDepth,0);assert.equal(m.sim.etchRate,0);
});
test('visible chamber looks and inherited demonstrations resolve',()=>{
  // Run the actual embedded vendor and named-look resolver, rather than match
  // the spelling of a parameterized function's source.
  const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  const app=scripts.findIndex(s=>s.includes('const sim = {'));
  assert.ok(app>=4);
  const ctx=vm.createContext({console,performance,structuredClone,atob});
  for(let i=0;i<app;i++)vm.runInContext(scripts[i],ctx);
  vm.runInContext(between('const sim = {','const preview ='),ctx);
  const run=expr=>vm.runInContext(expr,ctx);
  for(const name of ['Chamber spectrum','Classic glow','Plasma aurora','Ion storm',
    'Deep trench etch','Neon nebula','VOXEL SPRAY']){
    assert.equal(run('Object.hasOwn(chamberLooks,'+JSON.stringify(name)+')||Object.hasOwn(lookPresets,'+JSON.stringify(name)+')||Object.hasOwn(XenoField.KINETIC_DEMOS,'+JSON.stringify(name)+')'),true,name);
    assert.ok(run('selectedStack('+JSON.stringify(name)+',{}).volumeEnabled'),name);
  }
  assert.equal(run("selectedStack('Plasma aurora',{}).volumeColor"),'00FFB3');
  assert.equal(run("selectedStack('Ion storm',{}).volumeColor"),'FF6B35');
  assert.equal(run("selectedStack('Classic glow',{}).maskSourceA"),'surface-energy');
  assert.equal(run("selectedStack('VOXEL SPRAY',{}).volumeSize"),188);
  assert.equal(run("selectedStack('VOXEL SPRAY',{}).volumeSource"),run("XenoField.KINETIC_DEMOS['VOXEL SPRAY'].settings.volumeSource ?? XenoField.DEFAULTS.volumeSource"));
  run("sim.fxPreset='Ion storm';sim.fxOverrides={volumeEnabled:false}");
  const before=run('JSON.stringify(sim)');
  assert.equal(run('selectedStack().volumeEnabled'),false);
  assert.equal(run("selectedStack('Chamber spectrum',{}).volumeEnabled"),true);
  assert.equal(run('JSON.stringify(sim)'),before,'teaching look must not mutate laboratory state');
});
const validSource=between('const PROJECT_SCHEMA=','// Export/Import');
const validateProject=new Function('initialSim','lookNames','viewPoses','XenoField',
  'fxBanks','structuredClone',validSource+';return validateProject;')(
  initial,['Chamber spectrum','Classic glow','Plasma aurora','Ion storm','VOXEL SPRAY'],
  {chamber:[.62,.35,326,0],wafer:[.5,.27,165,-48]},
  {PARAMETERS:{volumeDensity:{hardMin:0,hardMax:2}},DEFAULTS:{volumeDensity:.5},
    CHOICES:{},KINETIC_PARAMETERS:{volumeDensity:{}},KINETIC_INTEGER_KEYS:[]},
  {volume:['volumeDensity']},structuredClone);
test('modern schema round-trips and legacy valid settings are preserved',()=>{
  const candidate={schema:'prettyplasma.project/1',sim:structuredClone(initial)};
  const restored=validateProject(JSON.parse(JSON.stringify(candidate)));
  assert.equal(restored.icpPower,initial.icpPower);
  assert.equal(restored.maskThickness,1.5);
  assert.equal(restored.fxPreset,'Chamber spectrum');
  assert.equal(restored.running,false);
  const old=validateProject({sim:{icpPower:800,fxPreset:'Plasma aurora'}});
  assert.equal(old.icpPower,800);assert.equal(old.fxPreset,'Plasma aurora');
});
test('invalid imports reject without mutating live state',()=>{
  const cases=[
    {schema:'unknown',sim:{}},{sim:{fxPreset:'bad look'}},
    {sim:{dimension:'4d'}},{sim:{rfOn:'on'}},
    {sim:{particleCount:1000000000}},{sim:{flows:{sf6:-3}}},
    {sim:{fxOverrides:{volumeDensity:100}}},{sim:{cloudScale:[1,1,0]}},
    {sim:{turbCache:4096}},{sim:{turbRay:999}},{sim:{trailLength:65536}},
    {sim:{waferSize:999}},{sim:JSON.parse('{"__proto__":{"polluted":1}}')}
  ];
  const before=JSON.stringify(initial);
  for(const candidate of cases)assert.throws(()=>validateProject(candidate));
  assert.equal(JSON.stringify(initial),before);
});
test('controls with no effect are explicitly marked reserved',()=>{
  for(const id of ['rfMode','processMode','pulseDuty','throttle','pumpSpeed',
    'targetRate','matchNet','tooltipsEnabled','showStats','headerBG'])
    assert.match(html,new RegExp("'"+id+"'"));
  assert.match(html,/el\.disabled=true/);
});
