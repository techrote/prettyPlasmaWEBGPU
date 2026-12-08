import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const scene=html.split('<!-- chamber-scene:begin -->')[1].split('<!-- chamber-scene:end -->')[0].match(/<script>([\s\S]*?)<\/script>/)[1];
const context=vm.createContext({structuredClone});
vm.runInContext(scene,context);
const run=source=>vm.runInContext(source,context,{timeout:2000});

test('reference geometry rejects incomplete and nonfinite points before computing fields',()=>{
  for(const point of ['[]','[0,0]','[0,0,0,0]','[0,NaN,0]','[0,Infinity,0]','[0,"0",0]']){
    assert.throws(()=>run(`PlasmaReference.geometry(${point},PlasmaReference.coil(),PlasmaReference.exclude)`),/Invalid field point/);
    assert.throws(()=>run(`PlasmaReference.segment(${point},[1,1,1])`),/Invalid segment/);
  }
  assert.throws(()=>run('PlasmaReference.segment([0,0,0],[1e308,0,0])'),/Invalid segment length/);
});

test('reference work budgets reject tiny CFL and unbounded trace/loop requests immediately',()=>{
  for(const cfl of ['Number.MIN_VALUE','1e-12']){
    assert.throws(()=>run(`PlasmaReference.slabDiffusion({cells:8,theta:.1,cfl:${cfl}})`),/Slab integration bound exhausted/);
  }
  const zero=run('PlasmaReference.slabDiffusion({cells:128,theta:0,cfl:Number.MIN_VALUE})');
  assert.equal(zero.steps,0);assert.deepEqual(zero.final,zero.initial);
  for(const options of ['{maxSteps:Infinity}','{maxSteps:4097}','{step:0}','{step:NaN}','{sign:0}','{extent:Infinity}']){
    assert.throws(()=>run(`PlasmaReference.trace([0,0,0],PlasmaReference.coil(),${options})`),/Invalid field trace/);
  }
  for(const args of ['50,0,Infinity','50,0,16385','50,0,2','50,0,3.5','-1,0,96']){
    assert.throws(()=>run(`PlasmaReference.loop(${args})`),/Invalid reference loop/);
  }
});

test('zero-duration population references still validate coefficients and numeric seeds',()=>{
  for(const params of ['{k:NaN,loss:1,tauG:2}','{k:1,loss:0,tauG:2}','{k:1,loss:1,tauG:Infinity}']){
    assert.throws(()=>run(`PlasmaReference.populationCurve(${params},{duration:0})`),/Invalid population reference/);
    assert.throws(()=>run(`PlasmaReference.equilibrium(${params})`),/Invalid population reference/);
  }
  for(const options of ['{duration:0,seed:".04"}','{duration:0,dt:Infinity}','{duration:"0"}']){
    assert.throws(()=>run(`PlasmaReference.populationCurve({k:2,loss:1,tauG:2},${options})`),/Invalid population time range/);
  }
});

test('energy minimum reports the observed positive state instead of an artificial zero',()=>{
  const r=run('PlasmaReference.energyCurve({}, {duration:.1})');
  assert.ok(r.minState>0);
  assert.equal(r.minState,Math.min(...r.rows.flatMap(x=>[x.g,x.p,x.U])));
  assert.equal(run('PlasmaReference.energyCurve({}, {duration:0,seed:.04,Te0:3}).minState'),.04);
  assert.equal(run('PlasmaReference.energyCurve({}, {seed:0}).minState'),0);
});

test('sheath rejects nonrepresentable dimensional scales instead of publishing infinite thickness',()=>{
  for(const options of ['{ns:1e-320,Te:1e300}','{ns:Number.MAX_VALUE,Te:Number.MIN_VALUE}','{edgeField:Number.MIN_VALUE}','{edgeField:Number.MAX_VALUE}']){
    assert.throws(()=>run(`PlasmaReference.sheath(${options})`),/Sheath dimensional range exhausted/);
  }
});
