// Optional six-hour fast-forward numerical audit, excluded from default tests.
// The application model, clock and observer are loaded unchanged from exact files.
// No browser is launched; this is not continuous wall-time stability evidence.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';
import {buildStandalone} from './build-standalone.mjs';
import {assertDiagnosticOutput} from './diagnostic-paths.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const source=Object.fromEntries(['models/process-kernel.js','models/process-history.js','src/process-clock.js','src/application.js'].map(name=>[name,read(name)]));
const html=read('plasma-chamber-webgpu.html');
const built=buildStandalone(root);
const report=assertDiagnosticOutput(process.argv[2]||'plasma-process-long-check.json',[
  path.join(root,'plasma-chamber-webgpu.html'),...Object.keys(source).map(name=>path.join(root,name)),
  ...built.manifest.sources.map(row=>path.join(root,row.path)),
  new URL(import.meta.url),new URL('./build-standalone.mjs',import.meta.url),
  new URL('./diagnostic-output.mjs',import.meta.url),new URL('./diagnostic-paths.mjs',import.meta.url)
]);
assert.ok(html===built.html,'Rebuild the standalone before running the numerical audit');
const Kernel=new Function(source['models/process-kernel.js']+';return PlasmaProcess;')();
const History=new Function(source['models/process-history.js']+';return PlasmaHistory;')();
const Clock=new Function(source['src/process-clock.js']+';return PlasmaClock;')();
const app=source['src/application.js'];
const initial=new Function('viewPoses',app.slice(app.indexOf('const sim = {'),app.indexOf('const initialSim=structuredClone(sim);'))+';return sim;')({chamber:[.62,.35,326,0]});
const hash=data=>createHash('sha256').update(data).digest('hex');
const started=performance.now();
const evidence={schema:'prettyplasma.process-long-check/1',status:'running',startedAt:new Date().toISOString(),
  scope:'Six-hour fast-forward actual kernel/clock/history arithmetic, with independent interval counts and analytic endpoints; not a wall-clock stability or performance test',node:process.version,
  htmlSHA256:hash(html),htmlBytes:Buffer.byteLength(html),toolSHA256:hash(fs.readFileSync(fileURLToPath(import.meta.url))),
  sources:Object.fromEntries(Object.entries(source).map(([name,value])=>[name,hash(value)])),constant:[],events:[],endpoints:[]};
const near=(value,expected,tol,label)=>assert.ok(Math.abs(value-expected)<=tol,`${label}: ${value} vs ${expected}; error ${value-expected}`);
const duration=6*3600,step=1/120;
function make(active=false){
  return {...structuredClone(initial),rfOn:active,running:true,processTime:0,etchDepth:0,targetDepth:50,maskRemain:1.5,maskThickness:1.5,
    icpPower:1200,biasPower:100,pressure:20,electrodeTemp:20,heBack:10,recipeMode:'custom',
    flows:{sf6:0,o2:0,ar:170,he:0,cl2:0,chf3:0}};
}
function parseCSV(text){
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;
    }else if(!quoted&&c===','){row.push(cell);cell='';}
    else if(!quoted&&c==='\r'&&text[i+1]==='\n'){row.push(cell);rows.push(row);row=[];cell='';i++;}
    else cell+=c;
  }
  assert.equal(quoted,false);assert.equal(cell,'');assert.equal(row.length,0);return rows;
}
function checkExport(history){
  const rows=history.rows(),csv=history.csv(),parsed=parseCSV(csv),head=parsed.shift();
  assert.equal(rows.length,parsed.length);assert.equal(head.length,History.columns.length);
  let previous=-Infinity;
  for(let i=0;i<rows.length;i++){
    assert.equal(parsed[i].length,head.length);
    for(let j=0;j<History.columns.length;j++){
      const {key}=History.columns[j],value=rows[i][key],text=parsed[i][j];
      if(typeof value==='number'){assert.ok(Number.isFinite(Number(text)));assert.equal(Number(text),value);}
      else if(typeof value==='boolean')assert.equal(text,value?'1':'0');
      else assert.equal(text,value);
    }
    assert.ok(rows[i].elapsedSeconds>=previous);previous=rows[i].elapsedSeconds;
  }
  const info=history.info();assert.equal(info.invalidSamples,0);assert.equal(info.lastError,null);assert.ok(info.count<=info.capacity);
  return {count:rows.length,bytes:Buffer.byteLength(csv),sha256:hash(csv),first:rows[0]?.elapsedSeconds,last:rows.at(-1)?.elapsedSeconds,info};
}
function* frames(hz,totalMS){
  if(hz==='irregular'){
    const gaps=[7,17,31,111,13,209,5,83,41,3];let time=0,index=0;
    while(time<totalMS){time=Math.min(totalMS,time+gaps[index++%gaps.length]);yield time;}
  }else for(let i=1;i<=hz*totalMS/1000;i++)yield i*1000/hz;
}
try{
for(const [mode,hz] of [['off',5],['off',60],['off',240],['off','irregular'],['argon',5],['argon',240]]){
  const sim=make(mode==='argon'),history=History.create(),clock=Clock.create();
  let ticks=0,maxProcessError=0,minProcessError=0,maxHistoryError=0,firstStrictFailure=null;
  history.start(sim);
  const update=dt=>{
    assert.equal(dt,step);Kernel.advance(sim,dt);history.advance(dt,sim);ticks++;
    const delta=sim.processTime-ticks/120;
    maxProcessError=Math.max(maxProcessError,delta);minProcessError=Math.min(minProcessError,delta);
    if(firstStrictFailure===null&&delta>1e-8)firstStrictFailure={ticks,seconds:ticks/120,error:delta};
    if(ticks%120===0)maxHistoryError=Math.max(maxHistoryError,Math.abs(history.info().elapsedSeconds-ticks/120));
  };
  clock.advance(0,update);for(const t of frames(hz,duration*1000))clock.advance(t,update);clock.settle(duration*1000,update);
  const q=clock.snapshot();assert.equal(ticks,duration*120);assert.equal(q.simulatedSeconds,duration);assert.equal(q.boundarySteps,0);assert.equal(q.discardedSeconds,0);assert.equal(q.pendingSeconds,0);
  assert.equal(history.info().elapsedSeconds,duration);assert.equal(history.info().dropped,1+duration*2-2048);
  near(sim.processTime,duration,1e-6,mode+' '+hz+' final time');assert.equal(sim.etchDepth,0);assert.equal(sim.maskRemain,1.5);assert.equal(sim.running,true);
  const expectedNe=mode==='argon'?1.4e11*.8:0;
  near(sim.ne,expectedNe,expectedNe*3e-14,mode+' density equilibrium');assert.equal(sim.etchRate,0);
  const exported=checkExport(history);assert.equal(exported.first,duration-(2048-1)*.5);assert.equal(exported.last,duration);
  evidence.constant.push({mode,hz,ticks,clock:q,processTime:sim.processTime,expectedProcessTime:duration,maxProcessError,minProcessError,maxHistoryError,firstStrictFailure,
    densityRelativeError:expectedNe?(sim.ne-expectedNe)/expectedNe:0,csv:exported});
  console.log('PASS six-hour '+mode+' / '+hz+' callbacks; max process-time error '+Math.max(maxProcessError,-minProcessError)+' s');
}

// Known event times are integer milliseconds. The independent expectation sums
// only these piecewise intervals; it does not call or duplicate the fixed clock.
for(const hz of [5,60,240,'irregular']){
  const sim=make(false),history=History.create(),clock=Clock.create();
  let oracleLast=0,oracleAdmittedMS=0,oracleProcessMS=0,visible=true,running=true,steps=0,maxCheckpointError=0,maxHistoryClockError=0;
  const checkpoints=[];
  const update=dt=>{const was=sim.running;Kernel.advance(sim,dt);history.advance(dt,sim);if(was&&!sim.running)history.mark('endpoint',sim);steps++;};
  const account=time=>{const interval=time-oracleLast;if(visible){oracleAdmittedMS+=interval;if(running)oracleProcessMS+=interval;}oracleLast=time;};
  const events=[
    {time:3600007,name:'reset',change(){Object.assign(sim,{processTime:0,etchDepth:0,maskRemain:sim.maskThickness,running:false});oracleProcessMS=0;running=false;history.mark('reset',sim);clock.reset(this.time);}},
    {time:3600171,name:'start',change(){sim.running=running=true;history.mark('start',sim);}},
    {time:7200123,name:'stop',change(){sim.running=running=false;history.mark('stop',sim);}},
    {time:7800456,name:'start',change(){sim.running=running=true;history.mark('start',sim);}},
    {time:10800789,name:'RF on / argon only',change(){sim.rfOn=true;history.mark('rf-on',sim);}},
    {time:11800017,name:'hidden',change(){clock.setPaused(true,this.time);visible=false;history.mark('hidden',sim);}},
    {time:12000051,name:'visible',change(){clock.setPaused(false,this.time);visible=true;history.mark('visible',sim);}},
    {time:12600019,name:'import',change(){Object.assign(sim,make(true),{ne:1e10,processTime:37.25,running:false});oracleProcessMS=37250;running=false;history.mark('project-import',sim);clock.reset(this.time);}},
    {time:12600171,name:'start',change(){sim.running=running=true;history.mark('start',sim);}},
    {time:13000003,name:'pause recording',change(){history.stop(sim);}},
    {time:13300007,name:'resume recording',change(){history.start(sim);}},
    {time:14500009,name:'clear history',change(){history.clear(sim);}},
    {time:15000091,name:'input boundary before callback gap',change(){sim.biasPower=101;history.mark('input-change',sim);}},
    {time:15007113,name:'callback gap ends',gapEnd:true,change(){oracleAdmittedMS-=7022-250;if(running)oracleProcessMS-=7022-250;}},
    {time:18000017,name:'stop',change(){sim.running=running=false;history.mark('stop',sim);}},
    {time:18200033,name:'start',change(){sim.running=running=true;history.mark('start',sim);}},
    {time:duration*1000,name:'recording stop',change(){history.stop(sim);}}
  ];
  history.start(sim);clock.advance(0,update);
  const iterator=frames(hz,duration*1000);let next=iterator.next(),index=0;
  while(!next.done||index<events.length){
    const event=events[index];
    if(event&&(next.done||event.time<=next.value)){
      account(event.time);clock.settle(event.time,update);event.change();index++;
      const q=clock.snapshot(),expected=oracleProcessMS/1000;
      const error=sim.processTime-expected,historyError=history.info().elapsedSeconds-q.simulatedSeconds;
      maxCheckpointError=Math.max(maxCheckpointError,Math.abs(error));maxHistoryClockError=Math.max(maxHistoryClockError,Math.abs(historyError));
      near(q.simulatedSeconds,oracleAdmittedMS/1000,1e-8,'admitted count at '+event.name);
      near(sim.processTime,expected,1e-6,'process interval at '+event.name);
      checkpoints.push({name:event.name,timeMS:event.time,admitted:q.simulatedSeconds,expectedAdmitted:oracleAdmittedMS/1000,processTime:sim.processTime,expectedProcessTime:expected,error});
    }else{
      if(!(next.value>15000091&&next.value<15007113))clock.advance(next.value,update);
      next=iterator.next();
    }
  }
  const q=clock.snapshot(),exported=checkExport(history),base=(14500009-(12000051-11800017))/1000;
  const expectedTotal=duration-(12000051-11800017)/1000-(7022-250)/1000;
  near(q.simulatedSeconds,expectedTotal,1e-8,'final independent admitted duration');
  near(q.simulatedSeconds+q.discardedSeconds+q.suspendedSeconds+q.pendingSeconds,duration,1e-8,'full clock ledger');
  near(q.suspendedSeconds,200.034,1e-8,'hidden duration');near(q.discardedSeconds,6.772,1e-8,'callback gap discard');
  assert.equal(q.overloads,1);assert.equal(q.resets,2);assert.equal(q.invalidTimestamps,0);assert.equal(q.paused,false);
  const totalRows=1+Math.floor((expectedTotal-base)/.5)+4;
  assert.equal(exported.info.count,2048);assert.equal(exported.info.dropped,totalRows-2048);
  let minDelay=Infinity,maxDelay=-Infinity;
  for(const row of history.rows())if(row.event==='sample'){
    const interval=Math.floor((row.elapsedSeconds-base+1e-9)/.5),delay=row.elapsedSeconds-(base+interval*.5);
    minDelay=Math.min(minDelay,delay);maxDelay=Math.max(maxDelay,delay);
    assert.ok(delay>=-1e-9&&delay<=step+1e-9,'sample is an actual first admitted step after its sampling threshold');
  }
  assert.ok(minDelay>.001,'an off-grid control boundary must retain actual observation timestamps rather than fabricated half-second times');
  assert.equal(sim.etchDepth,0);assert.equal(sim.maskRemain,1.5);assert.equal(sim.running,true);assert.equal(sim.etchRate,0);
  near(sim.ne,1.4e11*.8,1.4e11*.8*3e-14,'final argon density');
  evidence.events.push({hz,steps,clock:q,maxCheckpointError,maxHistoryClockError,expectedAdmitted:expectedTotal,expectedProcessTime:oracleProcessMS/1000,
    checkpoints,sampleDelay:{min:minDelay,max:maxDelay},totalRowsSinceClear:totalRows,csv:exported});
  console.log('PASS six-hour event replay / '+hz+'; max process checkpoint error '+maxCheckpointError+' s');
}

// Warm the documented supported recipe without etching, then locate each
// endpoint independently from constant steady rate after six admitted hours.
{
  const sim=make(true);Object.assign(sim,{running:false,selectivity:80});Object.assign(sim.flows,{sf6:100,o2:10,ar:60});
  const clock=Clock.create(),history=History.create(),endpoints=[];
  const update=dt=>{const was=sim.running;Kernel.advance(sim,dt);history.advance(dt,sim);if(was&&!sim.running){history.mark('endpoint',sim);endpoints.push({...sim,flows:{...sim.flows}});}};
  clock.advance(0,update);for(const t of frames(60,duration*1000))clock.advance(t,update);
  const rate=(56*100-10*10)/170*1.1,equilibrium=1.4e11*(.65+.25*100/170+.15*60/170+.1*10/170);
  near(sim.ne,equilibrium,equilibrium*3e-14,'six-hour density warmup');near(sim.etchRate,rate,rate*3e-14,'independent steady etch rate');
  for(const [kind,begin,depth,mask,target] of [['target',duration*1000+3,0,1.5,1e-7],['mask',duration*1000+103,.5,1e-9,50]]){
    clock.settle(begin,update);Object.assign(sim,{running:true,processTime:0,etchDepth:depth,maskRemain:mask,targetDepth:target});
    history.start(sim);history.mark('start',sim);const admittedStart=history.info().elapsedSeconds;
    const amount=kind==='target'?target-depth:mask*80,expected=amount*60000/rate;
    clock.settle(begin+16,update);assert.equal(sim.running,false);assert.equal(endpoints.length,kind==='target'?1:2);
    near(sim.processTime,expected,1e-12,kind+' analytic endpoint');near(sim.etchDepth,depth+amount,1e-14,kind+' depth');near(sim.maskRemain,mask-amount/80,1e-14,kind+' mask');
    const marker=history.rows().filter(row=>row.event==='endpoint').at(-1);
    near(marker.elapsedSeconds-admittedStart,step,1e-10,'endpoint observation records the completed kernel interval');
    assert.ok(marker.processTime<marker.elapsedSeconds-admittedStart);
    evidence.endpoints.push({kind,rate,amount,expectedProcessTime:expected,processTime:sim.processTime,error:sim.processTime-expected,admittedAtStart:admittedStart,endpointObservation:marker.elapsedSeconds,clock:clock.snapshot()});
  }
  console.log('PASS target and mask endpoint integrals after six-hour warmup');
}
evidence.maximumProcessAbsError=Math.max(...evidence.constant.map(r=>Math.max(r.maxProcessError,-r.minProcessError)),...evidence.events.map(r=>r.maxCheckpointError));
evidence.maximumHistoryClockAbsError=Math.max(...evidence.constant.map(r=>r.maxHistoryError),...evidence.events.map(r=>r.maxHistoryClockError));
evidence.proposedDiagnosticTolerance='For non-imported initially zero process time, max(1e-8, 2*Number.EPSILON*max(1,clock.steps)*max(1,clock.simulatedSeconds,processTime)); addition-rounding allowance, not model accuracy. Imports require an explicit initial-time offset.';
evidence.exampleSixHourTolerance=2*Number.EPSILON*(duration*120)*duration;
evidence.status='pass';
console.log('PASS long numerical audit; report '+report+'; max process error '+evidence.maximumProcessAbsError+' s, history/clock '+evidence.maximumHistoryClockAbsError+' s');
}catch(error){
  evidence.status='failed';evidence.failure=error.stack;process.exitCode=1;console.error(error.stack);
}finally{
  evidence.finishedAt=new Date().toISOString();evidence.executionSeconds=(performance.now()-started)/1000;
  writeDiagnosticJSON(report,evidence);
}
