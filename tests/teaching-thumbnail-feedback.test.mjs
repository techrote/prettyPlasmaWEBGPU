// Actual frame-loop callbacks with a deferred readback boundary. This checks
// feedback ownership and visibility, not WebGPU rendering or native pixels.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const app=fs.readFileSync(new URL('../src/application.js',import.meta.url),'utf8');
const teaching=fs.readFileSync(new URL('../src/teaching/ui.js',import.meta.url),'utf8');
const loop=app.slice(app.indexOf('function renderLoop('),app.indexOf('// Non-predictive equilibrium-relaxation model;'));
const report=teaching.slice(teaching.indexOf('function teachingReportRejection('),teaching.indexOf('function teachingSaveAllDrafts('));

function fixture({busy=false,expired=false}={}){
  const status={textContent:'Existing feedback'},notifications=[];let reject,draws=0;
  const promise=new Promise((resolve,no)=>{reject=no;});
  const chamber={lastFrameTime:0,draw(){draws++;return promise;}};
  const request={id:'lesson',deadline:expired?0:10000};
  const ctx=vm.createContext({
    previousFrame:0,sim:{fps:0,time:0,frame:0},clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),
    performance:{now:()=>1},PlasmaProfile:{event(){},cpu(){},busy:()=>busy,cancel(){}},
    teachingAdvanceCamera(){},processClock:{advance(){}},processTick(){},visible3D:()=>chamber,gpu:{chamber},
    teachingPendingThumb:request,teachingGPUThumbInFlight:false,pngCapturePending:false,
    teachingPositionAnnotations(){},lastReadout:1,requestAnimationFrame(){},
    teachingPresenting:false,teachEl:()=>status,showNotification:(message,type)=>notifications.push({message,type}),
    teachingFinishThumbnail(){throw Error('Unexpected resolved readback');},gpuReadbackCanvas:frame=>frame,
  });
  vm.runInContext(report+'\n'+loop,ctx);
  return {ctx,status,notifications,request,reject,get draws(){return draws;},frame:()=>vm.runInContext('renderLoop(1)',ctx)};
}
async function drain(){for(let i=0;i<8;i++)await Promise.resolve();}

test('a deferred thumbnail readback rejection remains visible after entering lecture',async()=>{
  const f=fixture();f.frame();assert.equal(f.draws,1);assert.equal(f.ctx.teachingGPUThumbInFlight,true);
  f.ctx.teachingPresenting=true;f.reject(Error('Controlled readback failure'));await drain();
  assert.equal(f.ctx.teachingPendingThumb,null);assert.equal(f.ctx.teachingGPUThumbInFlight,false);
  assert.equal(f.status.textContent,'Thumbnail not captured: Controlled readback failure');
  assert.deepEqual(f.notifications,[{message:f.status.textContent,type:'error'}]);
});

test('a stale thumbnail rejection cannot overwrite feedback or cancel a newer pending request',async()=>{
  const f=fixture();f.frame();const newer={id:'newer lesson',deadline:10000};
  f.ctx.teachingPendingThumb=newer;f.ctx.teachingPresenting=true;f.status.textContent='New request feedback';
  f.reject(Error('Stale readback failure'));await drain();
  assert.equal(f.ctx.teachingPendingThumb,newer);assert.equal(f.ctx.teachingGPUThumbInFlight,false);
  assert.equal(f.status.textContent,'New request feedback');assert.deepEqual(f.notifications,[]);
});

test('backpressure expiry reports the thumbnail failure during lecture without submitting more work',()=>{
  const f=fixture({busy:true,expired:true});f.ctx.teachingPresenting=true;f.frame();
  assert.equal(f.draws,0);assert.equal(f.ctx.teachingPendingThumb,null);
  assert.equal(f.status.textContent,'Thumbnail capture timed out; retry.');
  assert.deepEqual(f.notifications,[{message:f.status.textContent,type:'error'}]);
});
