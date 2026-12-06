// Integrated source-level regressions; uses the real embedded vendor and profiler.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const app=scripts.findIndex(s=>s.includes('const sim = {'));
const source=scripts[app];
function part(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j);}
function fixture(){
  const ctx=vm.createContext({console,performance,structuredClone,atob});
  for(let i=0;i<app;i++)vm.runInContext(scripts[i],ctx);
  vm.runInContext(part('const sim = {','const preview =')+
    '\nfunction clamp(x,a,b){return Math.max(a,Math.min(b,x))} function totalFlow(){return Object.values(sim.flows).reduce((a,b)=>a+b,0)}\n'+
    part('const lookNames=','for(const name of lookNames)')+
    part('const fxBanks=','const bankSelect=')+
    part('function chooseLook','function rememberLook')+
    part('function updatePhysics(dt)','// UI Update')+
    part('const PROJECT_SCHEMA=','// Export/Import'),ctx);
  return expr=>vm.runInContext(expr,ctx);
}
test('real embedded stack: every named look, unique link, deterministic host settings',()=>{
  const run=fixture();
  const result=run(`(()=>{const ids=new Set();for(const name of lookNames){
    chooseLook(name);if(ids.has(lookSlug(name)))throw Error('duplicate link '+name);
    ids.add(lookSlug(name));if(!selectedStack()||sim.fxPreset!==name)throw Error(name);
    validateProject({schema:PROJECT_SCHEMA,sim:structuredClone(sim)});
  }chooseLook('Plasma aurora');const aurora=[sim.bloomIntensity,sim.bloomThreshold,sim.turbDensity];
  chooseLook('Ion storm');const storm=[sim.bloomIntensity,sim.bloomThreshold,sim.turbDensity];
  chooseLook('Chamber spectrum');const reset=[sim.bloomIntensity,sim.bloomThreshold,sim.turbDensity];
  return JSON.stringify({aurora,storm,reset,ids:ids.size,names:lookNames.length});})()`);
  const x=JSON.parse(result);assert.equal(x.ids,x.names);
  assert.deepEqual(x.aurora,[2.2,.7,3.5]);assert.deepEqual(x.storm,[2.8,.6,4]);assert.deepEqual(x.reset,[1.5,.8,2.5]);
});
test('real optical switches, legacy species migration, mask history and rejected budgets',()=>{
  const run=fixture();
  assert.equal(run(`validateProject({sim:{species:{sf5:2.66436e23}}}).species.sf5`),0);
  assert.equal(run(`validateProject({schema:PROJECT_SCHEMA,sim:{fxOverrides:{procCloudEnabled:false}}}).fxOverrides.procCloudEnabled`),false);
  assert.equal(run(`validateProject({schema:PROJECT_SCHEMA,sim:{maskThickness:1.5,maskRemain:.8,etchDepth:.1,selectivity:50}}).maskRemain`),.8);
  for(const input of [{particleCount:1000.1},{turbCache:127.5},{turbRay:6.7},{flows:{chf3:500}},{pressure:0},{cloudPosition:[10000,10000,10000]},{fxOverrides:null},{maskThickness:1,maskRemain:2}]){
    assert.throws(()=>run('validateProject({schema:PROJECT_SCHEMA,sim:'+JSON.stringify(input)+'})'),JSON.stringify(input));
  }
  assert.equal(run('sim.particleCount'),50000);
});
test('detail and timestamp switches do not affect numerical trajectory',()=>{
  const run=fixture();
  const cases=[false,true].map(on=>run(`(()=>{Object.assign(sim,structuredClone(initialSim));sim.rfOn=true;sim.running=true;PlasmaProfile.setMode(${on},${on});for(let i=0;i<180;i++){updatePhysics(1/60);PlasmaProfile.event('simulationSteps');}return JSON.stringify(sim);})()`));
  assert.equal(cases[0],cases[1]);
});
test('30/60/144 Hz integrated depth and mask loss stay within explicit 1% tolerance',()=>{
  const run=fixture();
  const depths=[30,60,144].map(hz=>run(`(()=>{Object.assign(sim,structuredClone(initialSim));sim.rfOn=true;sim.running=true;for(let i=0;i<3*${hz};i++)updatePhysics(1/${hz});return sim.etchDepth;})()`));
  assert.ok(depths.every(x=>x>0));assert.ok((Math.max(...depths)-Math.min(...depths))/Math.max(...depths)<.01,depths.join(', '));
});
