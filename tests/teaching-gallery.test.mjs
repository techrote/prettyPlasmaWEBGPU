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
test('22 complete independent lesson snapshots and deterministic round trip',()=>{
  const g=gallery();assert.equal(g.steps.length,22);assert.equal(new Set(g.steps.map(s=>s.id)).size,22);
  assert.deepEqual(validate(g),g);assert.equal(Object.keys(g.steps[0].layers).length,20);
  assert.equal(g.steps.find(s=>s.id==='magnetic').layers.field,true);
  assert.equal(g.steps.find(s=>s.id==='magnetic').layers.volume,false);
});
test('schema rejects incomplete masks, unknown keys, duplicate IDs, executable/process data, bad poses and oversized galleries',()=>{
  const mutations=[g=>delete g.steps[0].layers.coil,g=>g.steps[0].layers.coil=1,g=>g.steps[0].layers.fake=true,g=>g.steps[1].id=g.steps[0].id,g=>g.steps[0].icpPower=3000,g=>g.steps[0].orbit[2]=0,g=>g.steps[0].orbit[1]=2,g=>g.steps[0].look='untrusted',g=>g.steps[0].dimension='4d',g=>g.steps[0].title=' ',g=>g.steps[0].description='a'.repeat(1201),g=>g.steps=[],g=>g.steps=Array(65).fill(g.steps[0]),g=>g.schema='prettyplasma.gallery/999'];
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

// Version-2 lesson instrumentation: legacy migration, bounded annotations,
// deterministic camera motion, reorder identity and winding-only field reference.
test('v1 and v2 imports migrate to v11 with defaults; annotations round-trip and are detached',()=>{
  const current=gallery(),legacy=structuredClone(current);legacy.schema='prettyplasma.gallery/1';
  for(const step of legacy.steps){delete step.annotations;delete step.fieldStudy;delete step.physical;}
  assert.deepEqual(validate(legacy),current);
  const v2=structuredClone(current);v2.schema='prettyplasma.gallery/2';for(const step of v2.steps)delete step.physical;assert.deepEqual(validate(v2),current);
  const copy=JSON.parse(run('JSON.stringify(teachingCopyStep(seedTeachingGallery().steps[0]))'));
  assert.ok(copy.annotations.length>0);copy.annotations[0].text='changed';
  assert.notEqual(gallery().steps[0].annotations[0].text,'changed');
  for(const edit of [g=>g.steps[0].annotations.push({layer:'coil',text:'duplicate'}),g=>g.steps[0].annotations=[{layer:'unknown',text:'bad'}],g=>g.steps[0].annotations=[{layer:['coil'],text:'bad'}],g=>g.steps[0].annotations=[{layer:'coil',text:'x'.repeat(101)}],g=>g.steps[0].fieldStudy=1,g=>delete g.steps[0].annotations]){
    const g=gallery();edit(g);assert.throws(()=>validate(g));
  }
});
test('camera interpolates the shortest yaw path, preserves endpoints and projects finite clip coordinates',()=>{
  const r=JSON.parse(run("JSON.stringify([teachingCameraPose([6.2,.1,300,0],[.1,.3,180,20],0),teachingCameraPose([6.2,.1,300,0],[.1,.3,180,20],.5),teachingCameraPose([6.2,.1,300,0],[.1,.3,180,20],1),teachingProjectPoint([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],[0,0,.5]),teachingProjectPoint([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],[2,0,.5])])"));
  assert.deepEqual(r[0],[6.2,.1,300,0]);assert.ok(r[1][0]>6.2&&r[1][0]<6.4);assert.equal(r[1][2],240);assert.deepEqual(r[2],[.1,.3,180,20]);assert.deepEqual(r[3],[.5,.5]);assert.equal(r[4],null);
});
test('drag reorder preserves stable IDs and rejects foreign or same-step targets',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const g=seedTeachingGallery();return [teachingMoveStep(g.steps,'anatomy','magnetic').map(s=>s.id),g.steps.map(s=>s.id),teachingMoveStep(g.steps,'missing','magnetic'),teachingMoveStep(g.steps,'anatomy','anatomy')];})())"));
  assert.equal(r[0][3],'anatomy');assert.equal(r[1][0],'anatomy');assert.equal(new Set(r[0]).size,22);assert.equal(r[2],null);assert.equal(r[3],null);
});
test('actual winding segment field is finite, reverses with current and converges away from copper',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const a=teachingFieldSegments(96),b=teachingFieldSegments(192),p=[0,42,0],u=teachingWindingField(p,a),v=teachingWindingField(p,b),rev=teachingWindingField(p,a,-1);return {n:a.length,u,v,rev,near:teachingWindingField(icpFrame(.5).center,a),samples:teachingFieldSamples().length};})())"));
  assert.equal(r.n,384);assert.ok(r.u.every(Number.isFinite));assert.ok(Math.abs(r.u[1])>0);
  assert.ok(Math.hypot(...r.u.map((x,i)=>x+r.rev[i]))<1e-12);
  assert.ok(Math.hypot(...r.u.map((x,i)=>x-r.v[i]))/Math.hypot(...r.v)<.005);
  assert.equal(r.near,null);assert.ok(r.samples>200&&r.samples<=247);
});

test('all four winding sections are bounded, finite and directionally distinct',()=>{
  const r=JSON.parse(run("JSON.stringify([0,45,90,135].map(d=>{const a=teachingFieldSamples(d*Math.PI/180);return {count:a.length,finite:a.every(p=>p.b.every(Number.isFinite)&&Number.isFinite(p.magnitude)),probe:a.find(p=>p.x===30&&p.y===45)?.b};}))"));
  assert.ok(r.every(x=>x.count>200&&x.count<=247&&x.finite&&x.probe));
  assert.notDeepEqual(r[0].probe,r[1].probe);
  assert.throws(()=>run('teachingFieldSamples(.2)'));
});
