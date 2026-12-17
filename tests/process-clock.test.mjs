import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {assembleEmbedded} from '../tools/sync-embedded.mjs';

const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=read('plasma-chamber-webgpu.html');
const Clock=new Function(read('src/process-clock.js')+';return PlasmaClock;')();
const Process=new Function(read('models/process-kernel.js')+';return PlasmaProcess;')();
const initial=new Function('viewPoses',html.slice(html.indexOf('const sim = {'),html.indexOf('const initialSim=structuredClone(sim);'))+';return sim;')({chamber:[.62,.35,326,0]});
const model=()=>({...structuredClone(initial),rfOn:true,running:true,targetDepth:50});
const near=(a,b,t=1e-11)=>assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(a),Math.abs(b)),`${a} differs from ${b}`);

test('all canonical modules reproduce the exact offline application',()=>{
  assert.equal(assembleEmbedded(html),html);
  assert.equal(assembleEmbedded(assembleEmbedded(html)),html);
});

test('5/30/60/144/240 Hz and seeded jitter produce exactly the same 1200 process steps',()=>{
  const duration=10000,outputs=[];
  const schedules=[5,30,60,144,240].map(hz=>Array.from({length:hz*10},(_,i)=>(i+1)*1000/hz));
  let seed=179,now=0,jitter=[];
  while(now<duration){seed=(Math.imul(seed,1664525)+1013904223)>>>0;now=Math.min(duration,now+.4+59.6*seed/4294967296);jitter.push(now);}
  schedules.push(jitter);
  for(const frames of schedules){
    const clock=Clock.create(),sim=model();clock.advance(0,()=>assert.fail('phantom first step'));
    for(const timestamp of frames)clock.advance(timestamp,dt=>Process.advance(sim,dt));
    assert.equal(clock.snapshot().steps,1200);assert.equal(clock.snapshot().discardedSeconds,0);
    assert.equal(clock.snapshot().pendingSeconds,0);outputs.push(sim);
  }
  for(const output of outputs.slice(1))assert.deepEqual(output,outputs[0]);
});

test('view, quality, particle count and optical changes cannot affect process history',()=>{
  const clean=model(),edited=model(),a=Clock.create(),b=Clock.create();
  a.advance(0,()=>{});b.advance(0,()=>{});
  for(let i=1;i<=900;i++){
    edited.dimension=i%2?'2d':'3d';edited.quality=['low','med','high','ultra'][i%4];
    edited.particleCount=i%2?1000:500000;edited.fxEnabled=!!(i%2);edited.time=i*41;
    a.advance(i*1000/60,dt=>Process.advance(clean,dt));
    b.advance(i*1000/60,dt=>Process.advance(edited,dt));
  }
  for(const key of ['ne','ni','Te','species','etchDepth','maskRemain','processTime','etchRate','running'])assert.deepEqual(edited[key],clean[key],key);
});

test('hidden time is excluded; resume neither catches up nor creates a phantom tick',()=>{
  const clock=Clock.create(),sim=model(),step=dt=>Process.advance(sim,dt);
  clock.advance(0,step);for(let i=1;i<=60;i++)clock.advance(i*1000/60,step);
  clock.setPaused(true,1000);const before=structuredClone(sim);
  clock.advance(301000,step);clock.setPaused(false,601000);
  assert.deepEqual(sim,before);near(clock.snapshot().suspendedSeconds,600);
  clock.advance(601000,step);assert.deepEqual(sim,before);
  clock.advance(601000+1000/60,step);assert.equal(clock.snapshot().steps,122);
  near(sim.processTime,1+1/60);
});

test('overload executes at most 30 ticks and records all unadmitted elapsed time',()=>{
  const clock=Clock.create();let calls=0;
  clock.advance(0,()=>calls++);clock.advance(30000,()=>calls++);
  assert.equal(calls,30);near(clock.snapshot().simulatedSeconds,.25);
  near(clock.snapshot().discardedSeconds,29.75);assert.equal(clock.snapshot().overloads,1);
  clock.advance(30000+1000/120,()=>calls++);assert.equal(calls,31);
});

test('invalid and backwards timestamps cannot corrupt or advance the clock',()=>{
  const clock=Clock.create();let calls=0;clock.advance(100,()=>calls++);
  for(const time of [NaN,Infinity,-1,99])clock.advance(time,()=>calls++);
  assert.equal(calls,0);assert.equal(clock.snapshot().invalidTimestamps,4);
  clock.advance(100+1000/120,()=>calls++);assert.equal(calls,1);
  for(const options of [{stepSeconds:0},{stepSeconds:Infinity},{maxSteps:0},{maxSteps:121},{maxSteps:1.5}])assert.throws(()=>Clock.create(options));
});

test('reset drops the old fractional interval and keeps cumulative diagnostics',()=>{
  const clock=Clock.create();let calls=0;clock.advance(0,()=>calls++);clock.advance(4,()=>calls++);
  clock.reset(5);clock.advance(9,()=>calls++);assert.equal(calls,0);
  clock.advance(5+1000/120,()=>calls++);assert.equal(calls,1);
  near(clock.snapshot().discardedSeconds,.005);assert.equal(clock.snapshot().resets,1);
});

test('exact exponential exposure removes display-step bias from depth and mask loss',()=>{
  const values=[1,5,30,60,144,1000].map(hz=>{
    const sim=model();for(let i=0;i<hz*3;i++)Process.advance(sim,1/hz);return sim;
  });
  // Independent closed-form integral of the documented .25 second relaxation.
  const probe=model();Process.advance(probe,100);
  const expected=probe.etchRate*(3-.25*(1-Math.exp(-3/.25)))/60000;
  for(const sim of values){near(sim.etchDepth,expected,1e-13);near(sim.maskRemain,1.5-expected/50,1e-12);near(sim.processTime,3);}
});

test('target and mask exhaustion stop at the same substep time across step sizes',()=>{
  for(const maskBoundary of [false,true]){
    const results=[1,30,144].map(hz=>{
      const sim=model();sim.targetDepth=maskBoundary?50:.00002;if(maskBoundary)sim.maskRemain=.00002/sim.selectivity;
      for(let i=0;i<hz*3&&sim.running;i++)Process.advance(sim,1/hz);
      assert.equal(sim.running,false);near(sim.etchDepth,.00002,1e-13);return sim.processTime;
    });
    for(const elapsed of results)near(elapsed,results[0],1e-10);
  }
});
