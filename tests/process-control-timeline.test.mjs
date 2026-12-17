// Independent event-time replay witness. The comparison changes only render
// callback schedules; every input mutation has the same explicit timestamp.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=process.env.PLASMA_TEST_ROOT||fileURLToPath(new URL('../',import.meta.url));
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const Clock=new Function(read('src/process-clock.js')+';return PlasmaClock;')();
const Process=new Function(read('models/process-kernel.js')+';return PlasmaProcess;')();
const html=read('plasma-chamber-webgpu.html');
const initial=new Function('viewPoses',html.slice(html.indexOf('const sim = {'),html.indexOf('const initialSim=structuredClone(sim);'))+';return sim;')({chamber:[.62,.35,326,0]});
const model=()=>({...structuredClone(initial),rfOn:true,running:false,targetDepth:50});
const near=(a,b,label='',tol=1e-11)=>assert.ok(Math.abs(a-b)<=tol*Math.max(1,Math.abs(a),Math.abs(b)),`${label}: ${a} differs from ${b}`);
const scientific=sim=>Object.fromEntries(['ne','ni','Te','dcBias','ionEnergy','etchRate','etchDepth','maskRemain','processTime','running','rfOn','species'].map(k=>[k,structuredClone(sim[k])]));
function sameState(a,b,label){
  for(const key of Object.keys(a)){
    if(typeof a[key]==='number')near(a[key],b[key],label+'.'+key);
    else if(key==='species')for(const k of Object.keys(a.species))near(a.species[k],b.species[k],label+'.species.'+k);
    else assert.deepEqual(a[key],b[key],label+'.'+key);
  }
}
function schedules(duration){
  const values=[5,10,30,60,144,240].map(hz=>({name:hz+'Hz',frames:Array.from({length:Math.ceil(hz*duration/1000)},(_,i)=>Math.min(duration,1000*(i+1)/hz))}));
  let seed=786719,time=0;const frames=[];
  while(time<duration){seed=(Math.imul(seed,1664525)+1013904223)>>>0;time=Math.min(duration,time+.2+179.8*seed/4294967296);frames.push(time);}
  values.push({name:'seeded irregular callbacks',frames});return values;
}
function replay(schedule,events,duration){
  const sim=model(),clock=Clock.create(),dtHistory=[],checkpoints=[];
  assert.equal(typeof clock.settle,'function','clock must settle the old controls at an event boundary');
  const update=dt=>{dtHistory.push(dt);Process.advance(sim,dt);};
  clock.advance(0,update);
  const timeline=[...schedule.frames.map(time=>({time,frame:true})),...events].sort((a,b)=>a.time-b.time||Number(a.frame)-Number(b.frame));
  for(const item of timeline){
    if(item.frame)clock.advance(item.time,update);
    else{
      clock.settle(item.time,update);
      const before=scientific(sim);item.apply(sim);if(item.resetClock)clock.reset(item.time);
      checkpoints.push({time:item.time,before,after:scientific(sim)});
    }
  }
  clock.settle(duration,update);
  return {state:scientific(sim),clock:clock.snapshot(),checkpoints,dtHistory};
}

test('Start/Stop act at exact event times regardless of render cadence',()=>{
  const duration=2000,start=105,stop=755;
  const events=[{time:start,apply:s=>s.running=true},{time:stop,apply:s=>s.running=false}];
  const results=schedules(duration).map(schedule=>({name:schedule.name,...replay(schedule,events,duration)}));
  // Independent integral of the documented exponential density response from
  // RF ignition at t=0, with etching admitted only on the requested interval.
  const steady=model();Process.advance(steady,100);
  const exposure=(stop-start)/1000-.25*(Math.exp(-start/250)-Math.exp(-stop/250));
  const expectedDepth=steady.etchRate*exposure/60000;
  for(const r of results){
    near(r.state.processTime,(stop-start)/1000,r.name+' admitted process time');
    near(r.state.etchDepth,expectedDepth,r.name+' analytic wear',1e-13);
    near(r.clock.simulatedSeconds,duration/1000,r.name+' total simulated time');
    near(r.dtHistory.reduce((a,b)=>a+b,0),r.clock.simulatedSeconds,r.name+' executed time');
    assert.equal(r.clock.discardedSeconds,0,r.name);assert.equal(r.clock.pendingSeconds,0,r.name);
    sameState(r.state,results[0].state,r.name);
  }
});

test('identical RF, recipe, gas, reset and import events preserve the entire process trajectory',()=>{
  const events=[
    {time:105,apply:s=>s.running=true},
    {time:287,apply:s=>s.rfOn=false},
    {time:493,apply:s=>{Object.assign(s.flows,{sf6:50,o2:25,ar:30,he:0,cl2:0,chf3:0});Object.assign(s,{pressure:30,icpPower:800,biasPower:150,recipeMode:'si_shallow'});}},
    {time:610,apply:s=>s.rfOn=true},
    {time:718,apply:s=>s.running=false},
    {time:945,apply:s=>s.running=true},
    {time:1101,apply:s=>{for(const k of Object.keys(s.flows))s.flows[k]=0;}},
    {time:1279,apply:s=>Object.assign(s.flows,{sf6:130,o2:15,ar:80,he:0,cl2:0,chf3:0})},
    {time:1711,resetClock:true,apply:s=>Object.assign(s,{running:false,etchDepth:0,maskRemain:s.maskThickness,processTime:0})},
    {time:1817,apply:s=>s.running=true},
    {time:2049,resetClock:true,apply:s=>Object.assign(s,model(),{rfOn:true,running:false,ne:5e10,etchDepth:.25,maskRemain:1.25,processTime:12})},
    {time:2087,apply:s=>s.running=true},
    {time:2719,apply:s=>s.running=false}
  ];
  const results=schedules(3000).map(schedule=>({name:schedule.name,...replay(schedule,events,3000)}));
  for(const r of results){
    sameState(r.state,results[0].state,r.name+' final');assert.equal(r.checkpoints.length,events.length);
    for(let i=0;i<events.length;i++)for(const side of ['before','after'])sameState(r.checkpoints[i][side],results[0].checkpoints[i][side],r.name+' at '+events[i].time+' '+side);
    near(r.clock.simulatedSeconds,3,r.name+' wall-time conservation');assert.equal(r.clock.discardedSeconds,0);
    near(r.dtHistory.reduce((a,b)=>a+b,0),r.clock.simulatedSeconds,r.name+' real step sum');
    assert.ok(r.dtHistory.every(dt=>dt>0&&dt<=1/120+1e-12),'no oversized event step');
    assert.ok(r.dtHistory.some(dt=>dt<1/120-1e-6),'actual fractional boundaries are exercised');
    assert.equal(r.clock.resets,2);
  }
});

test('settled boundary time remains conserved through suspension, overload and invalid timestamps',()=>{
  const c=Clock.create(),steps=[];const update=dt=>steps.push(dt);
  assert.equal(typeof c.settle,'function');c.advance(0,update);c.advance(10,update);c.setPaused(true,11);
  const before=steps.length;c.settle(1000,update);assert.equal(steps.length,before,'hidden event does not simulate');
  c.setPaused(false,2000);c.settle(2010,update);
  let q=c.snapshot();near(q.simulatedSeconds+q.pendingSeconds+q.discardedSeconds+q.suspendedSeconds,2.010,'time ledger');
  near(q.simulatedSeconds,steps.reduce((a,b)=>a+b,0),'fractional duration reported');
  const stable=steps.length;
  for(const invalid of [NaN,Infinity,-1,2009])c.settle(invalid,update);
  assert.equal(steps.length,stable);assert.equal(c.snapshot().invalidTimestamps,4);
  c.advance(2014,update);const beforeOverload=steps.length;c.settle(12014,update);q=c.snapshot();
  assert.ok(steps.length-beforeOverload<=31,'full-step budget plus one bounded event remainder');
  assert.equal(q.overloads,1);near(q.discardedSeconds,9.75+.002666666666666666,'all dropped time reported');
  near(q.simulatedSeconds+q.pendingSeconds+q.discardedSeconds+q.suspendedSeconds,12.014,'overload time ledger');
  near(q.simulatedSeconds,steps.reduce((a,b)=>a+b,0),'overload actual duration sum');
});
