// Independent event-only integration versus the real bounded clock.
// Seeds, control times and inputs are identical; callback partitioning differs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const P=new Function(read('models/process-kernel.js')+';return PlasmaProcess')();
const C=new Function(read('src/process-clock.js')+';return PlasmaClock')();
const html=read('plasma-chamber-webgpu.html'),initial=new Function('viewPoses',html.slice(html.indexOf('const sim = {'),html.indexOf('const initialSim=structuredClone(sim);'))+';return sim')({chamber:[.62,.35,326,0]});
const fields=['ne','ni','Te','dcBias','ionEnergy','etchRate','etchDepth','maskRemain','processTime','running','rfOn','species','sheathWidth','plasmaPot','floatPot','uniformity'];
function compare(a,b,where){for(const k of Object.keys(a)){if(typeof a[k]==='number'){assert.ok(Number.isFinite(a[k])&&Number.isFinite(b[k]),where+'.'+k+' must remain finite');const delta=Math.abs(a[k]-b[k])/Math.max(1,Math.abs(a[k]),Math.abs(b[k]));if(delta>3e-11)throw Error(where+'.'+k+': '+a[k]+' vs '+b[k]+' delta '+delta);}else if(a[k]&&typeof a[k]==='object')compare(a[k],b[k],where+'.'+k);else if(a[k]!==b[k])throw Error(where+'.'+k+': '+a[k]+' vs '+b[k]);}}
const scientific=s=>Object.fromEntries(fields.map(k=>[k,structuredClone(s[k])]));
function random(seed){let x=seed;return()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
test('64 seeded control histories match event-only integration through visibility, resets and endpoint changes',()=>{
const totals={histories:0,transitions:0,callbacks:0};
for(let seed=1;seed<=64;seed++){
 const rnd=random(seed*1753),start={...structuredClone(initial),rfOn:true,running:true,targetDepth:.1},events=[];let time=0;
 for(let i=0;i<48;i++){
  time+=7+rnd()*137;const op=i%12,changes={};
  if(op===0){changes.icpPower=50+rnd()*3000;changes.pressure=.1+rnd()*199.9;}
  if(op===1)changes.running=rnd()>.3;
  if(op===2){changes.rfOn=rnd()>.35;changes.biasPower=rnd()*1000;}
  if(op===3)changes.flows=Object.fromEntries(['sf6','o2','ar','he','cl2','chf3'].map(k=>[k,k==='cl2'||k==='chf3'?(rnd()>.9?rnd()*100:0):rnd()*300]));
  if(op===4){changes.targetDepth=rnd()*.02;changes.selectivity=1+rnd()*99;}
  if(op===5){changes.electrodeTemp=10+rnd()*200;changes.heBack=rnd()*30;}
  if(op===6){changes.recipeMode=['custom','si_deep','si_shallow','pr_strip'][Math.floor(rnd()*4)];}
  if(op===7)events.push({time,type:'pause'});
  if(op===8)events.push({time,type:'resume'});
  if(op===9){changes.ne=rnd()*5e12;changes.running=false;changes.processTime=rnd()*10;changes.etchDepth=rnd()*.005;changes.maskRemain=.1+rnd();}
  if(op===10){changes.maskRemain=rnd()*.0001;changes.running=true;changes.rfOn=true;changes.recipeMode='custom';changes.flows={sf6:100,o2:0,ar:80,he:0,cl2:0,chf3:0};}
  if(op===11){changes.running=false;changes.processTime=0;changes.etchDepth=0;changes.maskRemain=1.5;}
  if(op!==7&&op!==8)events.push({time,type:op===9||op===11?'reset':'control',changes});
 }
 const end=time+100,oracle=structuredClone(start),checkpoints=[];let last=0,paused=false;
 for(const event of [...events,{time:end,type:'end'}]){
  if(!paused&&event.time>last)P.advance(oracle,(event.time-last)/1000);
  last=event.time;if(event.type==='pause')paused=true;if(event.type==='resume')paused=false;
  const before=scientific(oracle);Object.assign(oracle,structuredClone(event.changes??{}));checkpoints.push({before,after:scientific(oracle)});
 }
 for(const hz of [5,30,144,240]){
  const s=structuredClone(start),c=C.create(),update=dt=>P.advance(s,dt);c.advance(0,update);
  const frames=Array.from({length:Math.floor(end*hz/1000)},(_,i)=>({time:(i+1)*1000/hz,type:'frame'}));
  const timeline=[...frames,...events,{time:end,type:'end'}].sort((a,b)=>a.time-b.time||(a.type==='frame')-(b.type==='frame'));let ix=0;
  for(const event of timeline){
   if(event.type==='frame'){c.advance(event.time,update);totals.callbacks++;continue;}
   if(event.type==='resume')c.setPaused(false,event.time);
   else {c.settle(event.time,update);if(event.type==='pause')c.setPaused(true,event.time);}
   const location=`seed${seed} ${hz}Hz at ${event.time} ${event.type}`;
   compare(scientific(s),checkpoints[ix].before,location+' before');
   Object.assign(s,structuredClone(event.changes??{}));if(event.type==='reset')c.reset(event.time);
   compare(scientific(s),checkpoints[ix++].after,location+' after');totals.transitions++;
  }
  const q=c.snapshot(),ledger=q.simulatedSeconds+q.pendingSeconds+q.discardedSeconds+q.suspendedSeconds;
  if(Math.abs(ledger-end/1000)>1e-10)throw Error('ledger '+seed+' '+hz+' '+ledger+' vs '+end/1000);
  if(q.overloads||q.discardedSeconds>1e-12)throw Error('unexpected overload/discard');totals.histories++;
 }
}
assert.equal(totals.histories,256);assert.equal(totals.transitions,12544);assert.ok(totals.callbacks>100000);
});
