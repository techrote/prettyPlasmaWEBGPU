import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
const History=new Function(read('models/process-history.js')+';return PlasmaHistory;')();
const Kernel=new Function(read('models/process-kernel.js')+';return PlasmaProcess;')();
const Clock=new Function(read('src/process-clock.js')+';return PlasmaClock;')();
const app=read('src/application.js');
const initial=new Function('viewPoses',app.slice(app.indexOf('const sim = {'),app.indexOf('const initialSim=structuredClone(sim);'))+';return sim;')({chamber:[.62,.35,326,0]});
const state=()=>({...structuredClone(initial),rfOn:true,running:true,targetDepth:50});

test('history is an inert observer until explicitly enabled and keeps admitted time',()=>{
  const history=History.create(),sim=state(),before=structuredClone(sim);
  for(let i=0;i<12000;i++)history.advance(1/120,sim);
  assert.equal(history.info().elapsedSeconds,100);assert.equal(history.info().count,0);
  assert.equal(history.mark('start',sim),false);assert.deepEqual(sim,before);
  history.start(sim);assert.equal(history.rows()[0].elapsedSeconds,100);
  assert.equal(history.rows()[0].event,'recording-start');assert.deepEqual(sim,before);
});

test('recording captures actual interval endpoints and explicit boundaries without interpolating',()=>{
  const history=History.create(),sim=state();history.start(sim);
  for(let i=0;i<59;i++)history.advance(1/120,sim);
  assert.equal(history.info().count,1);history.advance(1/120,sim);
  assert.equal(history.rows().at(-1).elapsedSeconds,.5);
  sim.etchDepth=.2;history.advance(1,sim);
  assert.equal(history.info().count,3);assert.equal(history.rows().at(-1).elapsedSeconds,1.5);
  history.mark('reset',sim);assert.equal(history.rows().at(-1).event,'reset');
  assert.equal(history.rows().at(-1).etchDepth,.2);
});

test('a bounded ring retains chronological rows and reports every replaced observation',()=>{
  const history=History.create({capacity:4,intervalSeconds:.5}),sim=state();history.start(sim);
  for(let i=1;i<=12;i++){sim.etchDepth=i;history.advance(.5,sim);}
  assert.equal(history.info().count,4);assert.equal(history.info().dropped,9);
  assert.deepEqual(history.rows().map(row=>row.etchDepth),[9,10,11,12]);
  assert.deepEqual(history.rows().map(row=>row.elapsedSeconds),[4.5,5,5.5,6]);
  history.clear(sim);assert.equal(history.info().recording,true);assert.equal(history.info().count,1);
  assert.equal(history.info().dropped,0);assert.equal(history.rows()[0].event,'clear');
  assert.equal(sim.etchDepth,12);
});

test('pause and resume preserve data and reveal the admitted recording gap',()=>{
  const history=History.create(),sim=state();history.start(sim);history.advance(.5,sim);history.stop(sim);
  const count=history.info().count;history.advance(1,sim);assert.equal(history.info().count,count);
  history.start(sim);assert.equal(history.rows().at(-1).elapsedSeconds,1.5);
  history.advance(.5,sim);assert.equal(history.rows().at(-1).elapsedSeconds,2);
  assert.deepEqual(history.rows().map(row=>row.event),['recording-start','sample','recording-stop','recording-start','sample']);
  history.stop(sim);history.clear(sim);assert.equal(history.info().count,0);assert.equal(history.info().recording,false);
});

test('exports are detached and CSV preserves dimensional proxy labels and finite values',()=>{
  const history=History.create(),sim=state();sim.ne=1.2345e11;sim.dcBias=-123.75;history.start(sim);
  const exported=history.snapshot();exported.rows[0].ne=17;exported.columns[0].heading='changed';
  sim.ne=3;sim.flows.sf6=20;
  assert.equal(history.rows()[0].ne,1.2345e11);assert.equal(history.rows()[0].flow_sf6,100);
  assert.equal(history.snapshot().columns[0].heading,'admitted_simulation_s');
  const lines=history.csv().trim().split('\r\n'),headings=lines[0].split(','),cells=lines[1].split(',');
  assert.equal(lines.length,2);assert.equal(headings.length,History.columns.length);
  assert.equal(cells[headings.indexOf('dc_bias_proxy_V')],'-123.75');
  assert.equal(cells[headings.indexOf('electron_density_proxy_cm-3')],'123450000000');
  assert.equal(cells[headings.indexOf('recipe')],'"custom"');
  assert.equal(cells[headings.indexOf('rf_enabled')],'1');
  assert.match(history.snapshot().model,/not a calibrated measurement/);
});

test('invalid observations are rejected visibly without evicting prior valid data',()=>{
  const history=History.create({capacity:2}),sim=state();history.start(sim);
  for(const dt of [-1,NaN,Infinity,1.01])history.advance(dt,sim);
  assert.equal(history.info().elapsedSeconds,0);assert.equal(history.info().invalidSamples,4);
  const before=history.rows();sim.ne=Infinity;history.mark('input-change',sim);
  assert.deepEqual(history.rows(),before);assert.match(history.info().lastError,/Invalid history quantity/);
  sim.ne=1;sim.recipeMode='=HYPERLINK("x")';history.mark('input-change',sim);
  assert.deepEqual(history.rows(),before);assert.match(history.info().lastError,/recipe/);
  sim.recipeMode='custom';history.mark('not-a-known-event',sim);assert.deepEqual(history.rows(),before);
  assert.equal(history.info().dropped,0);history.clear(sim);assert.equal(history.info().lastError,null);
  for(const options of [{capacity:1},{capacity:8193},{capacity:2.5},{intervalSeconds:0},{intervalSeconds:Infinity}])assert.throws(()=>History.create(options));
});

test('recording cannot change process truth and is identical across 5/60/240 Hz callbacks',()=>{
  const outcomes=[];
  for(const hz of [5,60,240]){
    const observed=state(),plain=state(),record=History.create(),clock=Clock.create();
    record.start(observed);clock.advance(0,()=>{});
    for(let frame=1;frame<=hz*10;frame++)clock.advance(frame*1000/hz,dt=>{Kernel.advance(observed,dt);record.advance(dt,observed);Kernel.advance(plain,dt);});
    record.stop(observed);assert.deepEqual(observed,plain);assert.equal(record.info().elapsedSeconds,clock.snapshot().simulatedSeconds);
    outcomes.push(record.rows());
  }
  assert.deepEqual(outcomes[0],outcomes[1]);assert.deepEqual(outcomes[0],outcomes[2]);
  assert.equal(outcomes[0].length,22);
});

test('clock suspension and overload never invent observations for excluded wall time',()=>{
  const history=History.create(),clock=Clock.create(),sim=state(),step=dt=>{Kernel.advance(sim,dt);history.advance(dt,sim);};
  history.start(sim);clock.advance(0,step);clock.advance(200,step);clock.settle(217,step);clock.setPaused(true,217);
  const before=history.rows();clock.advance(60217,step);clock.setPaused(false,60217);assert.deepEqual(history.rows(),before);
  clock.advance(70217,step);assert.ok(Math.abs(history.info().elapsedSeconds-.467)<1e-12);
  assert.equal(history.info().count,1);assert.ok(clock.snapshot().discardedSeconds>9.7);
});
