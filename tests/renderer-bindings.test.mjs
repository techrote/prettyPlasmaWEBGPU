// Command/descriptor equivalence of the real compositor with and without reuse.
// These operation counts do not measure browser encoding time or GPU throughput.
import test from 'node:test';
import assert from 'node:assert/strict';
import {host} from './helpers/gpu-host.mjs';
async function measured(cached){
  const h=await host({recordBindings:true});h.p.setMode(false,false);
  if(!cached){const original=h.c.kinetic.group;h.c.kinetic.group=function(overrides){this.invalidateBindings();return original.call(this,overrides);};}
  for(let i=0;i<8;i++)await h.draw();
  const begin={...h.metrics},start=h.commands.length;
  for(let i=0;i<16;i++)await h.draw();
  const operations=Object.fromEntries(Object.entries(h.metrics).map(([key,value])=>[key,value-begin[key]]));
  const result={operations,commands:JSON.stringify(h.commands.slice(start)),resources:h.p.resources(),stats:{...h.c.kinetic.metrics().bindings}};
  h.c.dispose();assert.equal(h.live.size,0);return result;
}
test('bounded compositor reuse preserves every pass/binding/dispatch while reducing descriptor creation',async()=>{
  const baseline=await measured(false),cached=await measured(true);
  assert.equal(cached.commands,baseline.commands,'exact command and binding descriptions remain identical');
  assert.equal(JSON.stringify(cached.resources),JSON.stringify(baseline.resources),'no texture/buffer allocation or workload change');
  assert.ok(cached.operations.views<baseline.operations.views*.25,JSON.stringify({baseline:baseline.operations,cached:cached.operations}));
  assert.ok(cached.operations.bindGroups<baseline.operations.bindGroups*.25);
  assert.equal(cached.operations.bufferWrites,baseline.operations.bufferWrites);
  assert.equal(cached.operations.textureWrites,baseline.operations.textureWrites);
  assert.ok(cached.stats.hits>300);assert.ok(cached.stats.entries<=cached.stats.maxEntries);
});
test('binding reuse is bounded and invalidated when owned textures retire',async()=>{
  const h=await host();h.p.setMode(false,false);await h.draw();const g=h.c.kinetic;
  const temporary=[];
  for(let i=0;i<160;i++){
    const tex=h.p.allocate(h.device,'texture',{label:'binding pressure '+i,size:[1,1],format:'rgba8unorm',usage:1},g);
    temporary.push(tex);g.group({extra:tex});assert.ok(g.bindingCache.size<=128);
  }
  assert.ok(g.bindingStats.evictions>0);h.c.retire(temporary);assert.equal(g.bindingCache.size,0);
  h.c.flushRetired();await h.draw();h.compareLedger();assert.ok(g.bindingCache.size>0);
  for(const quality of ['low','high','med']){h.sim.quality=quality;await h.draw();h.compareLedger();}
  h.c.dispose();assert.equal(g.bindingCache.size,0);assert.equal(h.live.size,0);
});
