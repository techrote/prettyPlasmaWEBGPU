// Deferred actual-host capture mapping across renderer and profiler teardown.
// Descriptor mock evidence only; no shader or physical hardware claim.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {host} from './helpers/gpu-host.mjs';
function deferCapture(h){
  let resolve,reject,buffer;
  const create=h.device.createBuffer;
  h.device.createBuffer=desc=>{
    const b=create(desc);
    if(desc.label==='explicit GPU canvas capture'){
      buffer=b;b.mapAsync=()=>new Promise((yes,no)=>{resolve=yes;reject=no;});
      b.getMappedRange=()=>{assert.ok(!b.destroyed,'never read a discarded capture');return b.data;};
    }
    return b;
  };
  return {get buffer(){return buffer;},resolve:()=>resolve(),reject:()=>reject(Error('Injected device loss'))};
}
test('3D disposal cancels an actual in-flight capture before profiler detach',async()=>{
  const h=await host({effects:false});h.p.setMode(false,false);const deferred=deferCapture(h);
  const session=h.p.session(),pending=h.c.draw(0,'capture',true).then(()=> 'unexpected success',e=>e.message);
  assert.equal(h.c.readbacks.size,1);assert.ok(h.live.has(deferred.buffer));
  h.c.dispose();assert.equal(h.c.readbacks.size,0);assert.equal(h.live.size,0);assert.equal(session.ledger.snapshot().totalBytes,0);
  h.p.detach(h.device);deferred.reject();assert.match(await pending,/Injected device loss/);
  assert.equal(session.ledger.snapshot().trackedLiveCount,0);assert.equal(h.live.size,0);
});
test('late map fulfillment after cancellation never reads a destroyed buffer or destroys twice',async()=>{
  const h=await host({effects:false});h.p.setMode(false,false);const deferred=deferCapture(h);
  const pending=h.c.draw(0,'capture',true).then(()=> 'unexpected success',e=>e.message);
  h.c.dispose();deferred.resolve();assert.match(await pending,/GPU capture retired/);assert.equal(h.live.size,0);
  h.c.dispose();assert.equal(h.live.size,0);
});
test('2D disposal cancels its capture while preserving old-session accounting after detach',async()=>{
  const h=await host({initialize:false});h.p.setMode(false,false);h.context.configure();const deferred=deferCapture(h);
  const r=await h.makeParticleRenderer(h.device,'bgra8unorm',{aborted:false});
  const session=h.p.session(),pending=r.draw(h.context,0,'capture',true).then(()=> 'unexpected success',e=>e.message);
  assert.equal(r.readbacks.size,1);assert.equal(h.live.size,3);
  r.dispose();assert.equal(r.readbacks.size,0);assert.equal(h.live.size,0);h.p.detach(h.device);
  deferred.reject();assert.match(await pending,/Injected device loss/);assert.equal(session.ledger.snapshot().totalBytes,0);
});
test('successful actual capture removes its lifetime handle and temporary buffer',async()=>{
  const h=await host({effects:false});h.p.setMode(false,false);
  const frame=await h.c.draw(0,'capture',true);assert.ok(frame.width>0&&frame.height>0);
  assert.equal(h.c.readbacks.size,0);assert.ok([...h.live].every(r=>r.desc.label!=='explicit GPU canvas capture'));
  h.c.dispose();assert.equal(h.live.size,0);
});
test('legacy unowned late readback release updates only its original closed ledger',async()=>{
  const h=await host({initialize:false});h.p.setMode(false,false);const deferred=deferCapture(h);
  Object.assign(h.ctx,{captureDevice:h.device,captureEncoder:{copyTextureToBuffer(){}}});
  const r=vm.runInContext("encodeGPUCanvasReadback(captureDevice,captureEncoder,{width:1,height:1},'rgba8unorm')",h.ctx);
  const old=h.p.session(),pending=r.read().then(()=> 'unexpected success',e=>e.message);
  h.p.detach(h.device);assert.equal(old.ledger.snapshot().totalBytes,256);
  const next=await host({initialize:false});h.p.attach(next.device,{});const active=h.p.session();
  deferred.reject();assert.match(await pending,/Injected device loss/);
  assert.equal(h.live.size,0);assert.equal(old.ledger.snapshot().totalBytes,0);assert.equal(old.ledger.snapshot().trackedLiveCount,0);
  assert.equal(active.ledger.snapshot().created,0);assert.equal(active.ledger.snapshot().explicitlyDestroyed,0);
});
