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
  // The 2D route is exercised by the actual renderer command test below.
});

// Actual process model and teaching render settings: no duplicated physics.
const app=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('const sim = {'));
function sourcePart(a,b){const i=app.indexOf(a),j=app.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return app.slice(i,j);}
vm.runInContext(sourcePart('const sim = {','const preview =')+
  '\nfunction clamp(x,a,b){return Math.max(a,Math.min(b,x))} function totalFlow(){return Object.values(sim.flows).reduce((a,b)=>a+b,0)}\n'+
  sourcePart('function updatePhysics(dt)','// UI Update'),ctx);
test('actual 180-tick process trajectory is identical during repeated gallery navigation and layer isolation',()=>{
  const result=run(`(()=>{function trajectory(teaching){
    Object.assign(sim,structuredClone(initialSim));sim.rfOn=true;sim.running=true;
    const g=seedTeachingGallery();
    for(let i=0;i<180;i++){
      if(teaching&&i%15===0){teachingPresentation=teachingCopyStep(g.steps[(i/15)%g.steps.length]);teachingPresentation.layers=teachingMask(i%30===0?[]:TEACHING_KEYS);teachingPresentation.orbit[0]+=.1;teachingPresentation.dimension='2d';}
      updatePhysics(1/60);
    }
    teachingPresentation=null;return JSON.stringify(sim);
  }const lab=trajectory(false),teaching=trajectory(true);return JSON.stringify({lab,teaching});})()`);
  const {lab,teaching}=JSON.parse(result);assert.equal(lab,teaching);assert.ok(JSON.parse(lab).etchDepth>0);
});
test('actual compositor settings separate bulk plasma and optical display; teaching camera and view are independent',()=>{
  const result=JSON.parse(run(`(()=>{Object.assign(sim,structuredClone(initialSim));sim.rfOn=true;sim.ne=1e10;
    const c={base:{...fullStack},kinetic:{},pipelines:{1:{}}};
    const before=JSON.stringify(sim);
    teachingPresentation=teachingCopyStep(seedTeachingGallery().steps[0]);teachingPresentation.layers=teachingMask(['volume']);
    teachingPresentation.dimension='2d';teachingPresentation.orbit[0]=2;
    const a=ChamberRenderer3D.prototype.settings.call(c),dim=teachingDimension(),cam=teachingOrbit()[0];
    teachingPresentation.layers=teachingMask(['optics']);
    const b=ChamberRenderer3D.prototype.settings.call(c);
    teachingPresentation=null;
    return JSON.stringify([a.volumeEnabled,a.procCloudEnabled,a.depthEnabled,b.volumeEnabled,b.depthEnabled,dim,cam,teachingDimension(),before===JSON.stringify(sim)]);
  })()`));
  assert.deepEqual(result,[true,false,false,false,true,'2d',2,'3d',true]);
});

test('actual 2D renderer suppresses only the overlay draw during teaching and restores it afterwards',async()=>{
  const model=JSON.parse(run('JSON.stringify(initialSim)'));
  model.rfOn=true;model.ne=1e10;model.showParticles=true;
  const frames=[];let frame;
  const profile={
    allocate(_device,_kind,desc){return {size:desc.size};},destroy(){},
    encoder(){frame={draws:0,dispatches:0,particleUpdates:0};return frame;},
    beginPass(){return {setPipeline(){},setBindGroup(){},end(){}};},
    dispatch(_pass,n){frame.dispatches+=n;},draw(_pass,_verts,n){frame.draws+=n;},
    count(_enc,key,n){if(key==='particleUpdates')frame.particleUpdates+=n;},
    submit(){frames.push(frame);}
  };
  const device={createShaderModule(){return {};},async createComputePipelineAsync(){return {getBindGroupLayout(){return {};}};},
    async createRenderPipelineAsync(){return {getBindGroupLayout(){return {};}};},createBindGroup(){return {};},queue:{writeBuffer(){}}};
  const context={getCurrentTexture(){return {createView(){return {};}};}};
  const api=new Function('sim','PlasmaProfile','GPUBufferUsage','clamp','totalFlow',
    'let teachingPresentation=null;\n'+sourcePart('const particleShader =','function visible3D()')+
    '\nreturn {makeParticleRenderer,setTeaching(v){teachingPresentation=v;}};')(
    model,profile,{UNIFORM:1,COPY_DST:2,STORAGE:4},(x,a,b)=>Math.max(a,Math.min(b,x)),()=>Object.values(model.flows).reduce((a,b)=>a+b,0));
  const renderer=await api.makeParticleRenderer(device,'bgra8unorm');
  renderer.draw(context,1/60);api.setTeaching({});renderer.draw(context,1/60);
  api.setTeaching(null);renderer.draw(context,1/60);model.showParticles=false;renderer.draw(context,1/60);
  assert.deepEqual(frames.map(f=>f.draws),[model.particleCount,0,model.particleCount,0]);
  assert.ok(frames.every(f=>f.dispatches===Math.ceil(model.particleCount/64)&&f.particleUpdates===model.particleCount));
});
