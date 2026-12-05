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
test('gallery v4 round-trip, migration, copy and strict bounds',()=>{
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

// Physical continuation: compare independently integrated surface and contour,
// exact length mapping and signed drive, plus cached projections versus fields().
test('Faraday disk independently integrates B and A and converges',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const P=PlasmaReference,s=P.coil(96),a=P.faradayIntegrals(s),b=P.faradayIntegrals(s,{nt:128,nr:32}),c=P.faradayIntegrals(s,{nt:256,nr:64});return {a,b,c};})())"));
  assert.ok(r.a.relativeGap<.002);assert.ok(r.b.relativeGap<r.a.relativeGap);assert.ok(r.c.relativeGap<r.b.relativeGap);
  assert.ok(Math.abs(r.a.surface/r.c.surface-1)<.002);
});
test('Faraday disk signed phase, polarity, DC/off and dimensional length mapping',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const P=PlasmaReference,d=P.faradayIntegrals(P.coil(96)),at=(p,s=.001,sign=1,mode='rf')=>P.inductionAt(d,s,p,sign,mode);return {a:at(0),b:at(Math.PI/2),c:at(3*Math.PI/2),rev:at(Math.PI/2,.001,-1),wide:at(Math.PI/2,.002),dc:at(Math.PI/2,.001,1,'dc'),off:at(0,.001,1,'off')};})())"));
  const rel=(a,b)=>Math.abs(a-b)/Math.max(1e-30,Math.abs(b));
  assert.ok(Math.abs(r.b.flux)<Math.abs(r.a.flux)*1e-14);assert.equal(r.a.emf,0);assert.equal(r.a.minusFluxRate,0);
  assert.ok(rel(r.b.emf,-r.c.emf)<1e-12&&rel(r.b.emf,-r.rev.emf)<1e-12);
  assert.ok(rel(r.b.emf,r.b.minusFluxRate)<.002&&rel(r.wide.emf,r.b.emf*2)<1e-12);
  assert.equal(r.dc.flux,r.a.flux);assert.equal(r.dc.emf,0);assert.equal(r.off.flux,0);assert.equal(r.off.emf,0);
});
test('invalid disk input and conductor-excluded quadrature reject',()=>{
  assert.throws(()=>run("PlasmaReference.faradayIntegrals(PlasmaReference.coil(),{nt:0})"));
  assert.throws(()=>run("PlasmaReference.faradayIntegrals(PlasmaReference.coil(),{radius:NaN})"));
  assert.equal(run("PlasmaReference.faradayIntegrals(PlasmaReference.coil(),{radius:105,y:42,exclude:10})"),null);
});
test('cached projected field components reproduce dimensioned field fractions over phase, sign, scale and mode',()=>{
  const error=run("(()=>{const P=PlasmaReference,s=P.coil(96),b={u:[1,0,0],v:[0,0,1],viewN:[0,-1,0]},max={B:.2,A:20};let err=0;for(const point of [[0,42,0],[30,20,20],[70,40,0],[-65,-20,25]]){const g=P.geometry(point,s,P.exclude);for(const scale of [.0005,.001,.002])for(const phase of [0,.3,Math.PI/2,Math.PI,3*Math.PI/2])for(const sign of [-1,1])for(const mode of ['rf','dc','off']){const d=P.drive(phase,sign,mode),f=P.fields(g,scale,phase,sign,mode);for(const k of ['B','E']){const ref=k==='B'?max.B:max.A,proj=P.sectionProjection(k==='B'?g.B:g.A,b,ref),peak=k==='B'?1e-7*P.C.current/scale*ref:1e-7*P.C.current*2*Math.PI*P.C.frequency*ref,gain=k==='B'?d.I/P.C.current:-d.dI/(2*Math.PI*P.C.frequency*P.C.current);for(const [v,w] of [[proj.u*gain,P.dot(f[k],b.u)/peak],[proj.v*gain,P.dot(f[k],b.v)/peak],[proj.n*gain,P.dot(f[k],b.viewN)/peak],[proj.magnitude*Math.abs(gain),P.norm(f[k])/peak]])err=Math.max(err,Math.abs(v-w));}}}return err})()");
  assert.ok(error<1e-12,error);
});

test('v3 galleries preserve all old values and strictly migrate only the new fields',()=>{
  const g=JSON.parse(run('JSON.stringify(seedTeachingGallery())')),keys=JSON.parse(run('JSON.stringify(PHYSICAL_V4_FIELDS)')),old=structuredClone(g);
  old.schema='prettyplasma.gallery/3';
  for(const s of old.steps)for(const k of keys)delete s.physical[k];
  old.steps[0].physical.phase=143;
  const migrate=data=>JSON.parse(run('JSON.stringify(validateTeachingGallery('+JSON.stringify(data)+'))'));
  const next=migrate(old);assert.equal(next.schema,'prettyplasma.gallery/4');assert.equal(next.steps[0].physical.phase,143);
  for(let i=0;i<old.steps.length;i++)for(const k of Object.keys(old.steps[i].physical))assert.equal(next.steps[i].physical[k],old.steps[i].physical[k]);
  assert.equal(next.steps.find(s=>s.id==='diffusion').physical.slab,true);
  const bad=structuredClone(old);bad.steps[0].physical.slab=true;assert.throws(()=>migrate(bad));
  const v4bad=structuredClone(next);v4bad.steps[0].physical.sheathTe=0;assert.throws(()=>migrate(v4bad));
  for(const [k,v] of [['slab',1],['popSeed',.201],['slabTheta',.6],['slabD',0],['sheathM',.9],['sheathEdge',0],['sheathPhysicalX','yes']]){
    const b=structuredClone(next);b.steps[0].physical[k]=v;assert.throws(()=>migrate(b));
  }
});
test('ambipolar FV slab conserves inventory including absorbed wall flux, converges, and remains nonnegative',()=>{
  const a=JSON.parse(run("JSON.stringify([24,48,96].map(cells=>PlasmaReference.slabDiffusion({cells,theta:.08})))"));
  for(const r of a){assert.ok(r.minDensity>=0);assert.ok(r.maxDensity<=1);assert.ok(Math.abs(r.balanceResidual)<1e-12);assert.ok(r.remaining<r.initialMass);assert.ok(Math.abs(r.lostLeft-r.lostRight)<1e-12);assert.ok(r.errorL1<.002);}
  assert.ok(a[1].errorL1<a[0].errorL1/3);assert.ok(a[2].errorL1<a[1].errorL1/3);
});
test('slab zero time, long time, bounded inputs and time-step refinement',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const P=PlasmaReference;return {zero:P.slabDiffusion({theta:0}),a:P.slabDiffusion({theta:.1,cfl:.24}),b:P.slabDiffusion({theta:.1,cfl:.12}),late:P.slabDiffusion({theta:.4})}})())"));
  assert.deepEqual(r.zero.final,r.zero.initial);assert.equal(r.zero.steps,0);assert.equal(r.zero.lostLeft+r.zero.lostRight,0);
  assert.ok(r.late.remaining<r.a.remaining&&r.late.remaining<.02);
  assert.ok(Math.abs(r.a.remaining-r.b.remaining)<.0002);
  for(const bad of [{cells:0},{cells:129},{theta:-1},{theta:1},{cfl:.3}])assert.throws(()=>run("PlasmaReference.slabDiffusion("+JSON.stringify(bad)+")"));
});
test('sheath adjustable parameters preserve normalized physics and dimensional scaling',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const P=PlasmaReference;return {a:P.sheath(),b:P.sheath({Te:8}),c:P.sheath({ns:4e15}),m:P.sheath({M:2}),edge:P.sheath({edgeField:.1}),biased:P.sheath({drop:8})}})())"));
  const near=(a,b)=>assert.ok(Math.abs(a/b-1)<1e-11);
  near(r.b.lambda/r.a.lambda,2);near(r.c.lambda/r.a.lambda,.5);near(r.b.thickness/r.a.thickness,2);near(r.c.thickness/r.a.thickness,.5);
  near(r.b.data.at(-1).ionEV/r.a.data.at(-1).ionEV,4);near(r.b.ionFlux/r.a.ionFlux,2);near(r.c.ionFlux/r.a.ionFlux,4);
  near(r.a.ionFlux,r.a.electronFlux);near(r.m.ionFlux,r.m.electronFlux);assert.ok(r.m.floating<r.a.floating);assert.ok(r.edge.thickness<r.a.thickness);assert.ok(r.biased.ionFlux>r.biased.electronFlux);
  for(const s of Object.values(r))assert.ok(s.data.every(q=>q.ni>=q.ne-1e-12&&q.ni>0&&q.ne>0&&Number.isFinite(q.field)));
});
test('section geometry intersections distinguish winding, return, coplanar and absent segments',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const P=PlasmaReference,b={u:[1,0,0],v:[0,1,0],n:[0,0,1]};return P.sectionConductor([P.segment([1,2,-1],[1,2,1]),P.segment([0,0,0],[2,0,0]),P.segment([4,3,-1],[4,3,1]),P.segment([0,0,1],[1,1,1])],b,0,2)})())"));
  assert.equal(r.length,3);assert.deepEqual(r[0],{kind:'winding',point:[1,2]});assert.deepEqual(r[1],{kind:'winding',line:[[0,0],[2,0]]});assert.deepEqual(r[2],{kind:'return',point:[4,3]});
});
