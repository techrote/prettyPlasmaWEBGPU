// Actual registered hash handler with the real clock, kernel and observer.
// The host supplies deterministic event times and optical plumbing only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const app=read('src/application.js');
const Clock=new Function(read('src/process-clock.js')+';return PlasmaClock;')();
const Kernel=new Function(read('models/process-kernel.js')+';return PlasmaProcess;')();
const History=new Function(read('models/process-history.js')+';return PlasmaHistory;')();
const initial=new Function('viewPoses',app.slice(app.indexOf('const sim = {'),app.indexOf('const initialSim=structuredClone(sim);'))+';return sim;')({chamber:[.62,.35,326,0]});
const part=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)));
const near=(a,b,label)=>assert.ok(Math.abs(a-b)<=1e-12*Math.max(1,Math.abs(b)),`${label}: ${a} vs ${b}`);
function fixture(recording=true){
  const make=new Function('Clock','Kernel','History','initial','EventTarget','Event','URLSearchParams',`
    const sim=structuredClone(initial),initialSim=structuredClone(initial),steps=[],optical=[];
    let now=0;const performance={now:()=>now},processClock=Clock.create(),processHistory=History.create();
    const PlasmaProfile={event(){},cpu(){}},PlasmaProcess={advance(state,dt){steps.push({dt,rfOn:state.rfOn});Kernel.advance(state,dt);}};
    const lookNames=['Chamber spectrum','Study iris'],chamberLooks={'Chamber spectrum':{lut:'viridis',lutSat:.8}},lookPresets={'Study iris':{lut:'inferno',lutSat:1.2}},XenoField={KINETIC_DEMOS:{}};
    const selectedStack=()=>sim.fxPreset==='Study iris'?{lut:'magma',lutSat:1.1,lutHue:.2}:{};
    const location={hash:''},window=new EventTarget();
    const syncVisualUI=()=>optical.push('sync'),refreshEffects=()=>optical.push('refresh'),setDimension=(value,laboratoryOnly)=>optical.push({value,laboratoryOnly});
    ${part('function updatePhysics(dt)', '// UI Update')}
    ${part('function processTick(dt)', 'const PROCESS_INPUT_IDS=')}
    ${part('function chooseLook(name)', 'function rememberLook()')}
    ${part('function readLinkedLook()', 'fxSelect.onchange=')}
    ${part("window.addEventListener('hashchange'", "document.getElementById('resetFX')")}
    processClock.advance(0,processTick);
    return {sim,clock:processClock,history:processHistory,steps,optical,
      link(time,hash){now=time;location.hash=hash;window.dispatchEvent(new Event('hashchange'));},
      settle(time){now=time;return processClock.settle(time,processTick);}};
  `);
  const h=make(Clock,Kernel,History,initial,EventTarget,Event,URLSearchParams);
  if(recording)h.history.start(h.sim);return h;
}

test('hash-linked false→true→false RF changes mark the settled control boundary without another kernel step',()=>{
  const h=fixture();h.link(105,'#look=chamber-spectrum&rf=on');h.link(217,'#look=study-iris&rf=off&view=2d');
  const rows=h.history.rows();assert.deepEqual(rows.map(row=>row.event),['recording-start','rf-on','rf-off']);
  assert.deepEqual(rows.map(row=>row.rfOn),[false,true,false]);near(rows[1].elapsedSeconds,.105,'on time');near(rows[2].elapsedSeconds,.217,'off time');
  assert.equal(rows[1].ne,0,'pre-ignition time must use the old off state');
  const s=initial,flow=Object.values(s.flows).reduce((a,b)=>a+b,0),mix=.65+.25*s.flows.sf6/flow+.15*s.flows.ar/flow+.1*s.flows.o2/flow;
  const eq=1.4e11*(s.icpPower/1200)*mix*Math.sqrt(s.pressure/20)*Math.sqrt(flow/170);
  near(rows[2].ne,eq*(-Math.expm1(-.112/.25)),'off marker retains the latest completed kernel output');
  const oracle=structuredClone(initial),clock=Clock.create(),steps=[];
  const update=dt=>{steps.push(dt);Kernel.advance(oracle,dt);};clock.advance(0,update);clock.settle(105,update);oracle.rfOn=true;clock.settle(217,update);oracle.rfOn=false;
  assert.deepEqual(h.clock.snapshot(),clock.snapshot());assert.deepEqual(h.steps.map(row=>row.dt),steps);
  assert.equal(h.steps.length,27);assert.equal(h.clock.snapshot().fixedSteps,25);assert.equal(h.clock.snapshot().boundarySteps,2);
  for(const key of ['ne','ni','Te','dcBias','ionEnergy','etchDepth','maskRemain','processTime','rfOn'])assert.equal(h.sim[key],oracle[key],key);
  assert.equal(h.sim.fxPreset,'Study iris');assert.equal(h.sim.lut,'magma');assert.equal(h.sim.lutSat,1.1);assert.equal(h.sim.lutHue,.2);assert.equal(h.sim.dimension,'2d');
  assert.deepEqual(h.optical.slice(-3),['sync','refresh',{value:'2d',laboratoryOnly:true}]);
});

test('unchanged RF and optical-only links create no RF marker or invented simulation time',()=>{
  const h=fixture();h.link(50,'#look=study-iris&rf=off&view=2d');assert.equal(h.history.rows().length,1);
  h.link(105,'#look=chamber-spectrum&rf=on');h.link(157,'#look=study-iris&rf=on&view=2d');
  assert.deepEqual(h.history.rows().map(row=>row.event),['recording-start','rf-on']);near(h.clock.snapshot().simulatedSeconds,.157,'optical event settles its real old-input interval');
  const before={clock:h.clock.snapshot(),rows:h.history.rows(),steps:h.steps.length};
  h.link(157,'#look=chamber-spectrum&rf=on');assert.deepEqual(h.clock.snapshot(),before.clock);assert.deepEqual(h.history.rows(),before.rows);assert.equal(h.steps.length,before.steps);
  h.link(157,'#look=study-iris');assert.equal(h.sim.rfOn,false,'an omitted RF parameter retains the existing off-link behavior');
  assert.equal(h.history.rows().at(-1).event,'rf-off');assert.equal(h.steps.length,before.steps);
  const looks=h.optical.length,rows=h.history.rows();h.link(400,'#look=unknown&rf=on');assert.deepEqual(h.clock.snapshot(),before.clock);assert.deepEqual(h.history.rows(),rows);assert.equal(h.optical.length,looks);assert.equal(h.sim.rfOn,false);
});

test('hash RF markers respect hidden time and the existing bounded callback budget',()=>{
  const h=fixture();h.settle(20);h.clock.setPaused(true,20);const steps=h.steps.length;
  h.link(1000,'#look=chamber-spectrum&rf=on');assert.equal(h.steps.length,steps);near(h.history.rows().at(-1).elapsedSeconds,.02,'hidden marker time');assert.equal(h.history.rows().at(-1).ne,0);
  h.clock.setPaused(false,2000);h.link(12000,'#look=study-iris&rf=off');
  const q=h.clock.snapshot();near(q.simulatedSeconds,.27,'admitted duration');near(q.suspendedSeconds,1.98,'hidden duration');near(q.discardedSeconds,9.75,'discarded backlog');assert.equal(q.overloads,1);
  assert.equal(h.steps.length-steps,30,'the marker must not add an integration call');assert.ok(h.steps.every(row=>row.dt>0&&row.dt<=1/120));
  assert.deepEqual(h.history.rows().map(row=>row.event),['recording-start','rf-on','rf-off']);near(h.history.rows().at(-1).elapsedSeconds,.27,'off marker after overload');
});

test('unrecorded startup and hash changes do not silently enable history',()=>{
  const h=fixture(false);h.link(0,'#look=chamber-spectrum&rf=on');h.link(105,'#look=study-iris&rf=off');
  assert.equal(h.history.info().recording,false);assert.equal(h.history.info().count,0);assert.equal(h.history.info().invalidSamples,0);near(h.history.info().elapsedSeconds,.105,'unrecorded admitted clock');
  assert.equal(h.sim.rfOn,false);assert.equal(h.sim.fxPreset,'Study iris');
});
