import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8').replace(/\r\n?/g,'\n');
const html=read('plasma-chamber-webgpu.html'),core=read('models/plasma-reference.js');
const scene=html.split('<!-- chamber-scene:begin -->')[1].split('<!-- chamber-scene:end -->')[0].match(/<script>([\s\S]*?)<\/script>/)[1];
const ctx=vm.createContext({structuredClone});
vm.runInContext(scene+'\n'+read('tools/plasma-reference-checks.js'),ctx);
const run=s=>vm.runInContext(s,ctx);
test('offline HTML embeds the exact model source',()=>assert.ok(html.includes(core)));
const rows=JSON.parse(run('JSON.stringify(plasmaReferenceChecks(PlasmaReference,ICP_WINDING,icpFrame))'));
for(const row of rows)test(row.name,()=>assert.ok(row.pass,JSON.stringify(row)));
test('gallery v3 round-trip, migration, copy and strict bounds',()=>{
  const g=JSON.parse(run('JSON.stringify(seedTeachingGallery())'));
  assert.equal(g.steps.length,22);
  const v=data=>JSON.parse(run('JSON.stringify(validateTeachingGallery('+JSON.stringify(data)+'))'));
  assert.deepEqual(v(g),g);
  for(const schema of ['prettyplasma.gallery/1','prettyplasma.gallery/2']){
    const old=structuredClone(g);old.schema=schema;
    for(const step of old.steps){delete step.physical;if(schema.endsWith('/1')){delete step.annotations;delete step.fieldStudy;}}
    assert.deepEqual(v(old),g);
  }
  for(const edit of [p=>p.phase=361,p=>p.phase='90',p=>p.offset=Infinity,p=>p.enabled=1,p=>p.polarity=0,p=>p.rate=-1,p=>p.scale=0,p=>p.alphaB=2,p=>p.plane='diagonal',p=>p.extra=1,p=>delete p.units]){
    const bad=structuredClone(g);edit(bad.steps[0].physical);assert.throws(()=>v(bad));
  }
  assert.ok(run('(()=>{const g=seedTeachingGallery(),c=teachingCopyStep(g.steps[0]);c.physical.B=true;return !g.steps[0].physical.B;})()'));
  assert.equal(g.steps.find(s=>s.id==='static-field').physical.mode,'dc');
  assert.equal(g.steps.find(s=>s.id==='faraday').physical.phase,90);
});
