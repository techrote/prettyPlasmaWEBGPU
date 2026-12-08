// Actual application host graph executed against a descriptor/command mock.
// No WGSL execution or real-device validation. All timing values are synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import {host} from './helpers/gpu-host.mjs';
test('actual reactor host graph: active default passes, repeated query labels, FFT and ledger',async()=>{
  const h=await host();h.p.beginSample();for(let i=0;i<20;i++)await h.draw();let s=h.p.endSample();
  assert.equal(s.counts.frameSubmitted,20);assert.equal(s.counts.frameCompleted,20);
  assert.equal(s.counts.particleUpdates,20*50000);assert.equal(s.counts.waferDispatches,20);
  assert.equal(s.counts.draws,h.commands.flatMap(c=>c.passes).reduce((n,p)=>n+p.draws,0));
  assert.equal(s.counts.dispatches,h.commands.flatMap(c=>c.passes).reduce((n,p)=>n+p.dispatches,0));
  for(const label of ['Particle transport','Wafer impact accumulation','reactor HDR scene','SceneAux','Depth Pyramid','Volume Density','Volume Light','Volume Raymarch','Cloud Density','Cloud Raymarch','Temporal','Distortion','Feedback','Positive Bloom','Dark Bloom','Colour LUT','AA Resolve','display 3D chamber']){
    assert.ok(s.encodedPasses[label]>0,label);assert.ok(s.gpuPassMs[label]?.count>0,label+' missing synthetic timestamp');
  }
  h.compareLedger();
  h.sim.fxOverrides.volumeSource='spectral';h.c.refreshStack();h.p.beginSample();for(let i=0;i<9;i++)await h.draw();
  s=h.p.endSample();assert.ok(s.encodedPasses['Spectral FFT']>0);assert.ok(s.gpuPassMs['Spectral FFT']?.count>0);h.compareLedger();
});
test('actual planner metadata refreshes without needless target reallocation',async()=>{
  const h=await host();await h.draw();const old=h.c.plan,oldHDR=h.c.hdr;
  h.sim.fxEnabled=false;h.c.refreshStack();await h.draw();
  const expected=h.XenoField.planRenderSize(h.c.settings(),960,600,1,h.device.limits);
  assert.equal(h.c.plan.signature,old.signature);assert.notEqual(expected.estimatedBytes,old.estimatedBytes);
  assert.equal(h.c.plan.estimatedBytes,expected.estimatedBytes);assert.equal(h.c.hdr,oldHDR);
  assert.ok(h.c.plan.requestedRenderWidth>0);h.compareLedger();
});
test('64 actual wafer clear requests coalesce into one pre-transport clear, no extra queue submits',async()=>{
  const h=await host();await h.draw();const n=h.commands.length;h.p.beginSample();
  for(let i=0;i<64;i++)h.c.clearImpacts();
  assert.equal(h.p.pending(),0);assert.equal(h.commands.length,n);
  await h.draw();await h.draw();const s=h.p.endSample();
  assert.equal(h.commands.length,n+2);assert.deepEqual(h.commands[n].events.slice(0,2),['clear','clear']);
  assert.ok(h.commands[n].events.indexOf('Particle transport')>1);
  assert.ok(!h.commands[n+1].events.includes('clear'));assert.equal(s.counts.waferClears,1);
});
test('actual host exports null detailed fields while real commands still run',async()=>{
  const h=await host();h.p.setMode(false,false);h.p.beginSample();await h.draw();const s=h.p.endSample();
  assert.ok(h.commands.at(-1).passes.some(p=>p.draws>0));assert.ok(h.commands.at(-1).passes.some(p=>p.dispatches>0));
  assert.equal(s.counts.draws,null);assert.equal(s.counts.dispatches,null);assert.equal(s.counts.vertices,null);
  assert.equal(s.counts.workgroups,null);assert.equal(s.encodedPasses,null);assert.equal(s.counts.particleUpdates,50000);
});
