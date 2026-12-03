// Source-level teaching contract and render-route regressions.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const scene=html.split('<!-- chamber-scene:begin -->')[1].split('<!-- chamber-scene:end -->')[0].match(/<script>([\s\S]*?)<\/script>/)[1];
const ctx=vm.createContext({structuredClone});
vm.runInContext(scene,ctx);
const run=expr=>vm.runInContext(expr,ctx);
const gallery=()=>JSON.parse(run('JSON.stringify(seedTeachingGallery())'));
const validate=data=>JSON.parse(run('JSON.stringify(validateTeachingGallery('+JSON.stringify(data)+'))'));
test('11 complete independent lesson snapshots and deterministic round trip',()=>{
  const g=gallery();assert.equal(g.steps.length,11);assert.equal(new Set(g.steps.map(s=>s.id)).size,11);
  assert.deepEqual(validate(g),g);assert.equal(Object.keys(g.steps[0].layers).length,20);
  assert.equal(g.steps.find(s=>s.id==='magnetic').layers.field,true);
  assert.equal(g.steps.find(s=>s.id==='magnetic').layers.volume,false);
});
test('schema rejects incomplete masks, unknown keys, duplicate IDs, executable/process data, bad poses and oversized galleries',()=>{
  const mutations=[g=>delete g.steps[0].layers.coil,g=>g.steps[0].layers.coil=1,g=>g.steps[0].layers.fake=true,g=>g.steps[1].id=g.steps[0].id,g=>g.steps[0].icpPower=3000,g=>g.steps[0].orbit[2]=0,g=>g.steps[0].orbit[1]=2,g=>g.steps[0].look='untrusted',g=>g.steps[0].dimension='4d',g=>g.steps[0].title=' ',g=>g.steps[0].description='a'.repeat(1201),g=>g.steps=[],g=>g.steps=Array(65).fill(g.steps[0]),g=>g.schema='prettyplasma.gallery/9'];
  for(const mutate of mutations){const g=gallery();mutate(g);assert.throws(()=>validate(g));}
});
test('presentation mask and camera are copies and cannot mutate saved step or lab orbit',()=>{
  const result=JSON.parse(run(`(()=>{const g=seedTeachingGallery(),simCopy=[1,.2,300,0];
    teachingPresentation=teachingCopyStep(g.steps[0]);
    teachingPresentation.layers.coil=false;teachingPresentation.orbit[0]=2;
    const saved=g.steps[0];const out=[saved.layers.coil,saved.orbit[0],teachingVisible('coil',true),teachingVisible('gas',true)];
    teachingPresentation=null;out.push(teachingVisible('coil',true),teachingVisible('coil',false));return JSON.stringify(out);})()`));
  assert.equal(result[0],true);assert.notEqual(result[1],2);assert.deepEqual(result.slice(2),[false,false,true,false]);
});
test('hardware teaching ranges partition original body once and preserve coil clearance suite',()=>{
  const mesh=run('chamberGeometry()'),body=mesh.ranges.find(p=>p.name==='body');
  const parts=mesh.teachingParts;assert.deepEqual(Array.from(parts,p=>p.name),['base','chuck','top','showerhead','supports']);
  let offset=body.start;for(const p of parts){assert.equal(p.start,offset);assert.ok(p.count>0);offset+=p.count;}
  assert.equal(offset,body.start+body.count);
});
test('actual shared opaque draw routine isolates matching HDR and SceneAux ranges',()=>{
  const commands=run(`(()=>{const mesh=chamberGeometry(), c={auxPipeline:'aux',sampleCount:1,pipelines:{1:{opaque:'hdr'}},sceneGroup:0,meshBuffer:0,opaqueRanges:mesh.ranges.filter(p=>p.name!=='glass'),teachingRanges:[...mesh.teachingParts,...mesh.ranges.filter(p=>p.name==='coil'||p.name==='wafer')]};
    teachingPresentation=teachingCopyStep(seedTeachingGallery().steps[0]);teachingPresentation.layers=teachingMask(['coil','supports']);
    return c;})()`);
  const expected=Array.from(commands.teachingRanges.filter(p=>['coil','supports'].includes(p.name)),p=>[p.count,1,p.start]);
  const calls=[];
  ctx.PlasmaProfile={draw:(pass,...a)=>pass.draw(...a)};ctx.renderer=commands;ctx.mockPass={setPipeline(){},setBindGroup(){},setVertexBuffer(){},draw(...a){calls.push(a)}};
  run('ChamberRenderer3D.prototype.drawOpaque.call(renderer,mockPass,false)');
  assert.deepEqual(calls,expected);calls.length=0;
  run('ChamberRenderer3D.prototype.drawOpaque.call(renderer,mockPass,true)');
  assert.deepEqual(calls,expected);run('teachingPresentation=null');
});
test('renderer species masks are display only and teaching guides can be shown without discharge',()=>{
  const shader=run('transportShader'),guide=run('fluxShader');
  assert.match(shader,/u\.tracerVisibility\[min\(kind,3u\)\]/);
  assert.doesNotMatch(shader.slice(shader.indexOf('fn advance'),shader.indexOf('struct LightSprite')),/tracerVisibility|teachingVisible/);
  assert.match(guide,/max\(u\.plasma\.x,u\.teaching\.x\*\.65\)/);
  assert.match(html,/if\(!teachingPresentation&&sim\.showParticles\)/);
});
