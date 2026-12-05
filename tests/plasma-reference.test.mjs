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
