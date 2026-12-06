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
test('gallery v11 round-trip, migration, copy and strict bounds',()=>{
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
  const g=JSON.parse(run('JSON.stringify(seedTeachingGallery())')),keys=JSON.parse(run('JSON.stringify([...PHYSICAL_V4_FIELDS,...PHYSICAL_V5_FIELDS,...PHYSICAL_V6_FIELDS,...PHYSICAL_V7_FIELDS,...PHYSICAL_V8_FIELDS,...PHYSICAL_V9_FIELDS,...PHYSICAL_V10_FIELDS,...PHYSICAL_V11_FIELDS])')),old=structuredClone(g);
  old.schema='prettyplasma.gallery/3';
  for(const s of old.steps)for(const k of keys)delete s.physical[k];
  old.steps[0].physical.phase=143;
  const migrate=data=>JSON.parse(run('JSON.stringify(validateTeachingGallery('+JSON.stringify(data)+'))'));
  const next=migrate(old);assert.equal(next.schema,'prettyplasma.gallery/11');assert.equal(next.steps[0].physical.phase,143);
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

test('v4 gallery migration preserves each prior physical value and rejects extra fields',()=>{
  const g=JSON.parse(run('JSON.stringify(seedTeachingGallery())')),keys=JSON.parse(run('JSON.stringify([...PHYSICAL_V5_FIELDS,...PHYSICAL_V6_FIELDS,...PHYSICAL_V7_FIELDS,...PHYSICAL_V8_FIELDS,...PHYSICAL_V9_FIELDS,...PHYSICAL_V10_FIELDS,...PHYSICAL_V11_FIELDS])')),old=structuredClone(g);old.schema='prettyplasma.gallery/4';
  for(const s of old.steps)for(const k of keys)delete s.physical[k];
  old.steps[0].physical.phase=153;
  const migrate=data=>JSON.parse(run('JSON.stringify(validateTeachingGallery('+JSON.stringify(data)+'))'));
  const next=migrate(old);assert.equal(next.schema,'prettyplasma.gallery/11');
  for(let i=0;i<old.steps.length;i++)for(const k of Object.keys(old.steps[i].physical))assert.equal(next.steps[i].physical[k],old.steps[i].physical[k]);
  assert.ok(next.steps.find(s=>s.id==='electron').physical.energy);
  const bad=structuredClone(old);bad.steps[0].physical.energy=true;assert.throws(()=>migrate(bad));
  for(const [k,v] of [['energy',1],['energyUseProbe','yes'],['energyH',81],['energyK',9],['energyLoss',0],['energyCooling',0],['energySeed',.25],['energyTe0',0],['energyTime',21]]){const b=structuredClone(next);b.steps[0].physical[k]=v;assert.throws(()=>migrate(b));}
});
test('Maxwellian step-cross-section rate matches independent quadrature and is monotonic',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const P=PlasmaReference;return [.5,1,2,5,10,40].map(T=>{const x=P.IONIZATION_EV/T,h=.005;let sum=0;for(let i=0;i<12000;i++){const z=x+(i+.5)*h;sum+=z*Math.exp(-z)*h;}return {T,analytic:P.thresholdRate(T,6),quadrature:6*Math.sqrt(T/P.IONIZATION_EV)*sum}})})())"));
  for(let i=0;i<r.length;i++){assert.ok(Math.abs(r[i].analytic/r[i].quadrature-1)<2e-6,'quadrature');if(i)assert.ok(r[i].analytic>r[i-1].analytic,'monotonic');}
  assert.equal(run('PlasmaReference.thresholdRate(0,6)'),0);assert.equal(run('PlasmaReference.thresholdRate(5,0)'),0);
});
test('coupled energy and particle ledger balances, positive branch and time refinement',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const P=PlasmaReference,q={H:30,kappa:6,loss:.6,cooling:1.5},curves=[.04,.02,.01,.005].map(dt=>P.energyCurve(q,{dt,duration:10})),long=P.energyCurve(q,{duration:80});return {curves:curves.map(c=>({end:c.rows.at(-1),particle:c.maxParticleResidual,energy:c.maxEnergyResidual,min:c.minState,finite:c.rows.every(r=>r.g>=0&&r.p>=0&&r.U>=0&&r.Te>=0&&Number.isFinite(r.Te))})),steady:long.rows.at(-1),eq:long.equilibrium}})())"));
  for(const c of r.curves){assert.ok(c.finite&&c.min>=0&&c.particle<1e-10&&c.energy<1e-9,'ledger');}
  const d=(a,b)=>Math.hypot(a.end.g-b.end.g,a.end.p-b.end.p,a.end.U-b.end.U);
  assert.ok(d(r.curves[1],r.curves[2])<d(r.curves[0],r.curves[1])/3,'second-order 1');
  assert.ok(d(r.curves[2],r.curves[3])<d(r.curves[1],r.curves[2])/3,'second-order 2');
  for(const k of ['g','p','Te','U'])assert.ok(Math.abs(r.steady[k]-r.eq[k])<1e-4,k);
});
test('energy model zero seed, no heating extinction, and exact no-ionization thermal limit',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const P=PlasmaReference;return {zero:P.energyCurve({H:80},{seed:0}),off:P.energyCurve({H:0},{duration:40}),linear:P.energyCurve({H:12,kappa:0,loss:.6,cooling:1.5},{duration:4,dt:.0025})}})())"));
  assert.ok(r.zero.rows.every(s=>s.g===1&&s.p===0&&s.U===0&&s.Te===null&&s.absorb===0),'zero seed');
  assert.ok(r.off.rows.at(-1).p<1e-8&&r.off.rows.at(-1).U<1e-12&&r.off.equilibrium===null,'extinction');
  const s=r.linear.rows.at(-1),w=12/1.5+(4.5-12/1.5)*Math.exp(-1.5*4);
  assert.ok(Math.abs(s.p/.04/Math.exp(-.6*4)-1)<1e-5,'analytic pair decay');
  assert.ok(Math.abs(s.Te/(2*w/3)-1)<1e-5,'analytic temperature');assert.equal(s.ion,0);
});
test('one-way probe power is scale invariant, off/DC zero, excluded and overrange explicit',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const P=PlasmaReference,g=P.geometry([30,25,30],P.coil(96),P.exclude);return {rf:P.probeEnergyInput(g,.001,1e6,'rf'),scaled:P.probeEnergyInput(g,.002,1e6,'rf'),dc:P.probeEnergyInput(g,.001,1e6,'dc'),off:P.probeEnergyInput(g,.001,1e6,'off'),zero:P.probeEnergyInput(g,.001,0,'rf'),excluded:P.probeEnergyInput(null,.001,1e6,'rf'),high:P.probeEnergyInput({B:[0,0,0],A:[1e6,0,0]},.001,1e6,'rf')}})())"));
  assert.equal(r.rf.status,'ok');assert.ok(r.rf.heating>0,'RF heating');assert.equal(r.rf.heating,r.scaled.heating);
  for(const x of [r.dc,r.off,r.zero])assert.equal(x.heating,0);
  assert.equal(r.excluded.status,'excluded');assert.equal(r.excluded.heating,null);assert.equal(r.high.status,'outside');assert.equal(r.high.heating,null);
});
test('energy reference bounded parameter and duration rejection',()=>{
  for(const expr of ["{H:81}","{H:-1}","{kappa:9}","{loss:0}","{cooling:0}"])assert.throws(()=>run("PlasmaReference.energyCurve("+expr+")"));
  for(const expr of ["{dt:0}","{duration:101}","{seed:.21}","{Te0:0}"])assert.throws(()=>run("PlasmaReference.energyCurve({},"+expr+")"));
});
test('96 energy-model edge and mixed parameter combinations close both ledgers',()=>{
  const r=run("(()=>{const P=PlasmaReference;let count=0,maxP=0,maxU=0;for(const H of [0,10,30,80])for(const kappa of [0,4,8])for(const loss of [.25,2])for(const cooling of [.5,4])for(const seed of [0,.2]){const c=P.energyCurve({H,kappa,loss,cooling},{seed,Te0:10});if(!c.rows.every(s=>s.g>=0&&s.p>=0&&s.U>=0&&Number.isFinite(s.U)&&(s.Te===null||Number.isFinite(s.Te))))throw Error('nonfinite/negative');count++;maxP=Math.max(maxP,c.maxParticleResidual);maxU=Math.max(maxU,c.maxEnergyResidual);}return {count,maxP,maxU}})()");
  assert.equal(r.count,96);assert.ok(r.maxP<1e-10&&r.maxU<1e-9,'sweep ledger');
});

test('v5 gallery migration preserves every previous setting; world flag is strictly boolean',()=>{
  const g=JSON.parse(run('JSON.stringify(seedTeachingGallery())')),old=structuredClone(g);old.schema='prettyplasma.gallery/5';for(const s of old.steps)for(const k of ['worldFields',...JSON.parse(run('JSON.stringify([...PHYSICAL_V7_FIELDS,...PHYSICAL_V8_FIELDS,...PHYSICAL_V9_FIELDS,...PHYSICAL_V10_FIELDS,...PHYSICAL_V11_FIELDS])'))])delete s.physical[k];
  const v=data=>JSON.parse(run('JSON.stringify(validateTeachingGallery('+JSON.stringify(data)+'))'));
  assert.deepEqual(v(old),g);assert.equal(g.steps.find(s=>s.id==='faraday').physical.worldFields,true);
  const bad=structuredClone(g);bad.steps[0].physical.worldFields=1;assert.throws(()=>v(bad));
  const extra=structuredClone(old);extra.steps[0].physical.worldFields=false;assert.throws(()=>v(extra));
});
test('world glyphs follow signed full 3D B/E vectors; zero phase and off suppress the correct layers',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const p=physicalReferenceDefault('rf-cycle'),grid={b:{n:[0,0,1]},max:{B:1,A:1},samples:[{u:0,v:0,point:[0,0,0],g:{B:[1,0,0],A:[0,1,0]}},{u:30,v:0,point:[30,0,0],g:null}]};const get=(phase,polarity=1,mode='rf')=>{const q=buildReferenceWorldVertices({...p,phase,polarity,mode},grid);return {counts:q.counts,verts:Array.from(q.vertices)}};return {a:get(0),b:get(90),c:get(180),rev:get(90,-1),off:get(0,1,'off'),dc:get(90,1,'dc')}})())"));
  assert.equal(r.a.counts.B,6);assert.equal(r.a.counts.E,0);assert.equal(r.b.counts.B,0);assert.equal(r.b.counts.E,6);
  assert.ok(r.a.verts[7]>r.a.verts[0]);assert.ok(r.c.verts[7]<r.c.verts[0]);assert.ok(r.b.verts[8]>r.b.verts[1]);assert.ok(r.rev.verts[8]<r.rev.verts[1]);
  assert.deepEqual(r.off.counts,{B:0,E:0,trace:0});assert.equal(r.dc.counts.B,6);assert.equal(r.dc.counts.E,0);
});
test('actual integrated world paths share original field geometry, respect opacity and bounded vertices',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const P=PlasmaReference,p=physicalReferenceDefault('static-field'),segments=P.coil(96),grid={b:{n:[0,0,1]},max:{B:1,A:1},samples:[]},path=P.trace([30,38,0],segments,{maxSteps:100});const a=buildReferenceWorldVertices(p,grid,[path]),b=buildReferenceWorldVertices({...p,polarity:-1},grid,[path]),none=buildReferenceWorldVertices({...p,alphatrace:0},grid,[path]),bound=buildReferenceWorldVertices(p,grid,Array(100).fill(path));return {a:a.counts.trace,b:b.counts.trace,initial:Array.from(a.vertices.slice(0,3)),expected:path[0],different:a.vertices.some((x,i)=>x!==b.vertices[i]),finite:a.vertices.every(Number.isFinite),none:none.vertices.length,bound:bound.vertices.length/7,limit:WORLD_FIELD_MAX_VERTICES}})())"));
  assert.ok(r.a>20&&r.a===r.b&&r.finite&&r.different);assert.ok(r.initial.every((x,i)=>Math.abs(x-r.expected[i])<1e-5));assert.equal(r.none,0);assert.ok(r.bound<=r.limit&&r.bound%2===0);
});

test('v6 migration strictly preserves every prior field; context and stroke controls are bounded',()=>{
  const g=JSON.parse(run('JSON.stringify(seedTeachingGallery())')),old=structuredClone(g),keys=JSON.parse(run('JSON.stringify([...PHYSICAL_V7_FIELDS,...PHYSICAL_V8_FIELDS,...PHYSICAL_V9_FIELDS,...PHYSICAL_V10_FIELDS,...PHYSICAL_V11_FIELDS])'));
  old.schema='prettyplasma.gallery/6';for(const s of old.steps)for(const k of keys)delete s.physical[k];
  const v=data=>JSON.parse(run('JSON.stringify(validateTeachingGallery('+JSON.stringify(data)+'))'));
  assert.deepEqual(v(old),g);assert.ok(g.steps.find(s=>s.id==='faraday').physical.worldFaraday);
  for(const [key,value] of [['worldProbe',1],['worldSection','yes'],['worldFaraday',0],['worldWidth',0],['worldWidth',4.1],['worldWidth',2.3]]){
    const b=structuredClone(g);b.steps[0].physical[key]=value;assert.throws(()=>v(b));
  }
});
test('world context uses selected basis, offset and exact probe coordinates; conductor exclusion is explicit',()=>{
  const result=JSON.parse(run("JSON.stringify((()=>{const p={...physicalReferenceDefault('faraday'),offset:25,probeU:30,probeV:-15,worldFaraday:false},grid={b:{u:[1,0,0],v:[0,0,1],n:[0,1,0]},samples:[{u:30,v:-15,point:[30,25,-15],g:{B:[1,0,0],A:[0,1,0]}}]};const a=buildReferenceWorldContext(p,grid);grid.samples[0].g=null;const b=buildReferenceWorldContext(p,grid);return {a:{counts:a.counts,marker:a.marker,vertices:Array.from(a.vertices)},b:{marker:b.marker,vertices:Array.from(b.vertices)},limit:WORLD_CONTEXT_MAX_VERTICES};})())"));
  assert.ok(result.a.counts.section>0&&result.a.counts.probe===14);assert.equal(result.a.marker,'valid');assert.equal(result.b.marker,'excluded');
  assert.ok(result.a.vertices.length/7<=result.limit);
  for(let i=0;i<result.a.counts.section*7;i+=7)assert.equal(result.a.vertices[i+1],25);
  const i=result.a.counts.section*7;assert.deepEqual(result.a.vertices.slice(i,i+3),[25.5,25,-15]);assert.deepEqual(result.a.vertices.slice(i+7,i+10),[34.5,25,-15]);
  assert.ok(result.a.vertices[i+4]>result.a.vertices[i+3]&&result.b.vertices[i+3]>result.b.vertices[i+4]);
});
test('Faraday world circle is the quadrature disk with positive normal and sign-reversing integrated EMF arrows',()=>{
  const q=JSON.parse(run("JSON.stringify((()=>{const P=PlasmaReference,d=P.faradayIntegrals(P.coil(96),WORLD_FARADAY_DISK),p={...physicalReferenceDefault('faraday'),worldSection:false,worldProbe:false},grid={samples:[],b:{n:[0,1,0]}},get=(phase,mode='rf')=>{const a=buildReferenceWorldContext({...p,phase,mode},grid,d);return {counts:a.counts,sign:a.emfSign,verts:Array.from(a.vertices)}};return {d,a:get(90),b:get(270),zero:get(0),dc:get(90,'dc'),off:get(90,'off')};})())"));
  assert.equal(q.d.radius,40);assert.equal(q.d.y,5);
  assert.equal(q.a.sign,Math.sign(run("PlasmaReference.inductionAt(PlasmaReference.faradayIntegrals(PlasmaReference.coil(96),WORLD_FARADAY_DISK),.001,Math.PI/2).emf")));
  assert.equal(q.b.sign,-q.a.sign);assert.ok(q.a.counts.circulation>0);
  for(const r of [q.zero,q.dc,q.off]){assert.equal(r.sign,0);assert.equal(r.counts.circulation,0);assert.ok(r.counts.disk>0&&r.counts.normal>0);}
  for(let i=0;i<128*7;i+=7){const v=q.a.verts.slice(i,i+3);assert.equal(v[1],5);assert.ok(Math.abs(Math.hypot(v[0],v[2])-40)<1e-5);}
  assert.notDeepEqual(q.a.verts,q.b.verts);
});
test('section camera alignment and geometry cache keys are independent of stroke width',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const p=physicalReferenceDefault('faraday'),a=worldFieldKey(p,'a');return {a,width:worldFieldKey({...p,worldWidth:4},'a'),probe:worldFieldKey({...p,probeU:p.probeU+15},'a'),section:worldFieldKey({...p,worldSection:!p.worldSection},'a'),horizontal:referenceSectionCamera({...p,plane:'horizontal',offset:25},[.6,.3,320,0]),vertical:referenceSectionCamera({...p,plane:'vertical',angle:90},[.6,.3,320,0])};})())"));
  assert.equal(r.a,r.width);assert.notEqual(r.a,r.probe);assert.notEqual(r.a,r.section);
  assert.deepEqual(r.horizontal,[0,1.34,320,25]);assert.ok(Math.abs(r.vertical[0]-1.5*Math.PI)<1e-12);assert.deepEqual(r.vertical.slice(1),[0,320,0]);
});

test('schema 7 imports preserve all old physical fields and reject unsupported scalar settings',()=>{
  const g=JSON.parse(run('JSON.stringify(seedTeachingGallery())')),keys=JSON.parse(run('JSON.stringify([...PHYSICAL_V8_FIELDS,...PHYSICAL_V9_FIELDS,...PHYSICAL_V10_FIELDS,...PHYSICAL_V11_FIELDS])')),old=structuredClone(g);old.schema='prettyplasma.gallery/7';
  for(const s of old.steps)for(const k of keys)delete s.physical[k];
  const v=data=>JSON.parse(run('JSON.stringify(validateTeachingGallery('+JSON.stringify(data)+'))'));
  assert.deepEqual(v(old),g);
  for(const [key,value] of [['scalarKind','density'],['scalarScale','auto'],['scalarLog',1],['scalarOpacity',0],['scalarBExp',-9],['scalarEExp',3.1],['scalarHeatExp',10]]){
    const b=structuredClone(g);b.steps[0].physical[key]=value;assert.throws(()=>v(b));
  }
});
test('sample scalar values match actual dimensional B, E and Drude heating over phase, polarity, collision and scale',()=>{
  const r=run("(()=>{const P=PlasmaReference,segments=P.coil(96),b={u:[1,0,0],v:[0,1,0],viewN:[0,0,1]},points=[[0,0,0],[30,25,30],[-60,30,15]],samples=points.map(point=>({point,g:P.geometry(point,segments,P.exclude)})),max={B:Math.max(...samples.map(s=>P.norm(s.g.B))),A:Math.max(...samples.map(s=>P.norm(s.g.A)))};for(const s of samples)s.projected={B:P.sectionProjection(s.g.B,b,max.B),E:P.sectionProjection(s.g.A,b,max.A)};let n=0,error=0;for(const phase of [0,45,90,180,270])for(const polarity of [-1,1])for(const mode of ['rf','dc','off'])for(const scale of [.5,1,2])for(const collision of [0,1,10])for(const scalarKind of ['B','E','heat']){const p={...physicalReferenceDefault(''),scalarKind,phase,polarity,mode,scale,collision},spec=scalarReferenceSpec(p,{samples,max});for(const s of samples){const f=P.fields(s.g,scale*.001,phase*Math.PI/180,polarity,mode),expected=scalarKind==='B'?P.norm(f.B):scalarKind==='E'?P.norm(f.E):P.heating(f.peakE,collision*1e6)/P.C.e,got=scalarSampleValue(s,spec);error=Math.max(error,Math.abs(got-expected)/Math.max(spec.peak,1e-30));n++;}}return {n,error};})()");
  assert.equal(r.n,2430);assert.ok(r.error<1e-12,r.error);
});
test('fixed colour scale is invariant across phase and section; zero, log, clipping and physical legend inverse are finite',()=>{
  const r=run("(()=>{const p={...physicalReferenceDefault(''),scalarKind:'B',scalarScale:'fixed',scalarBExp:-4},a=scalarReferenceSpec(p,{max:{B:1,A:1}}),b=scalarReferenceSpec({...p,phase:90,scale:2},{max:{B:.5,A:2}});let err=0,last=-1;for(let i=0;i<=100;i++){const t=i/100,x=scalarContrast(t,true);if(x<last)throw Error('nonmonotonic');last=x;err=Math.max(err,Math.abs(scalarInverseContrast(x,true)-t));}return {a,b,err,zero:scalarContrast(0,true),clip:scalarContrast(5,true),palette:scalarPalette(1)};})()");
  assert.ok(Math.abs(r.a.full/1e-4-1)<1e-14);assert.equal(r.b.full,r.a.full);assert.equal(r.b.gain,0);assert.equal(r.zero,0);assert.equal(r.clip,1);assert.ok(r.err<1e-12);assert.ok(r.palette.every(Number.isFinite));
});
test('scalar tile geometry omits excluded samples, stops at plane bounds and preserves both magnitudes',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const grid={b:{u:[1,0,0],v:[0,0,1]},samples:[{u:135,v:90,point:[135,25,90],g:{},projected:{B:{magnitude:.25},E:{magnitude:.75}}},{u:0,v:0,point:[0,25,0],g:null}]},a=buildScalarSection(grid),p={...physicalReferenceDefault(''),probeU:0,probeV:0,scalarKind:'B'},q=scalarReferenceSummary(p,grid,{index:0,gain:8,full:1});return {tiles:a.tiles,excluded:a.excluded,rows:Array.from(a.vertices),q};})())"));
  assert.equal(r.tiles,1);assert.equal(r.excluded,1);assert.equal(r.rows.length,30);
  for(let i=0;i<r.rows.length;i+=5){assert.ok(r.rows[i]<=135&&r.rows[i+2]<=90);assert.equal(r.rows[i+1],25);assert.equal(r.rows[i+3],.25);assert.equal(r.rows[i+4],.75);}
  assert.equal(r.q.valid,1);assert.equal(r.q.saturated,1);assert.equal(r.q.probe,null);assert.equal(r.q.min,2);
});

test('fit scale rounds upward in bounded quarter decades and explicitly handles zero/out-of-domain peak',()=>{
  const r=JSON.parse(run("JSON.stringify((()=>{const p=physicalReferenceDefault('');return [fitScalarScale(p,{kind:'E',peak:10.4787805}),fitScalarScale(p,{kind:'B',peak:1e-4}),fitScalarScale(p,{kind:'heat',peak:0}),fitScalarScale(p,{kind:'E',peak:1e4})]})())"));
  assert.equal(r[0].key,'scalarEExp');assert.equal(r[0].exp,1.25);assert.ok(r[0].full>10.4787805&&!r[0].limited);
  assert.equal(r[1].exp,-4);assert.equal(r[2],null);assert.equal(r[3].exp,3);assert.equal(r[3].limited,true);
});

test('v8 gallery migration preserves prior settings and strictly validates survey options',()=>{
 const g=JSON.parse(run('JSON.stringify(seedTeachingGallery())')),old=structuredClone(g),keys=JSON.parse(run('JSON.stringify([...PHYSICAL_V9_FIELDS,...PHYSICAL_V10_FIELDS,...PHYSICAL_V11_FIELDS])'));
 old.schema='prettyplasma.gallery/8';for(const s of old.steps)for(const k of keys)delete s.physical[k];
 const validate=g=>JSON.parse(run('JSON.stringify(validateTeachingGallery('+JSON.stringify(g)+'))'));
 assert.deepEqual(validate(old),g);
 for(const [k,v] of [['profileKind','density'],['profileAxis','radial'],['profileGuide',1],['profileAtlas','yes']]){const b=structuredClone(g);b.steps[0].physical[k]=v;assert.throws(()=>validate(b));}
});
test('exact transects agree with original fields, exclude invalid points and use bounded coordinates',()=>{
 const q=run("(()=>{const R=PlasmaReference,s=R.coil(96),b={u:[1,0,0],v:[0,1,0],n:[0,0,1]},p={...physicalReferenceDefault('flux-evolution'),probeU:0,probeV:0,offset:0,phase:45};let checked=0,error=0;const lengths=[];for(const profileAxis of ['u','v','normal']){const data=buildSurveyProfile({...p,profileAxis},b,s);lengths.push(data.rows.length);for(const profileKind of ['B','E','heat']){const t={...p,profileAxis,profileKind},spec=surveyProfileSpec(t,data);for(const row of data.rows){const g=R.geometry(row.point,s,R.exclude),f=R.fields(g,p.scale*.001,p.phase*Math.PI/180,p.polarity,p.mode),value=surveyValue(row,spec);if(!f){if(value!==null)throw Error('excluded');continue;}const expected=profileKind==='B'?R.norm(f.B):profileKind==='E'?R.norm(f.E):R.heating(f.peakE,p.collision*1e6)/R.C.e;error=Math.max(error,Math.abs(value-expected)/Math.max(1e-30,Math.abs(expected)));checked++;}}}return {checked,error,lengths};})()");
 assert.deepEqual(Array.from(q.lengths),[19,13,25]);assert.ok(q.checked>150);assert.ok(q.error<1e-12,q.error);
});
test('parallel atlas has 2223 samples, agrees with independent field evaluations and uses shared physical scale',()=>{
 const q=run("(()=>{const R=PlasmaReference,b={u:[1,0,0],v:[0,0,1],n:[0,1,0]},segments=R.coil(96),a=buildSurveyAtlas(b,segments),p={...physicalReferenceDefault(''),profileKind:'B',mode:'dc'},spec=surveySpec(p,a.max);let valid=0,excluded=0,error=0;for(const section of a.sections){const stat=surveyStats(section.rows,spec);valid+=stat.valid;excluded+=stat.excluded;if(stat.above!==0||stat.min>stat.mean||stat.mean>stat.max)throw Error('invalid summary');for(const s of section.rows.filter((_,i)=>i%41===0)){const f=R.fields(R.geometry(s.point,segments,R.exclude),.001,0,1,'dc');if(f)error=Math.max(error,Math.abs(surveyValue(s,spec)-R.norm(f.B))/Math.max(spec.full,1e-30));else if(surveyValue(s,spec)!==null)throw Error('excluded');}}return {valid,excluded,error,sections:a.sections.length,full:spec.full,fixed:surveySpec({...p,scalarScale:'fixed',scalarBExp:-4},a.max).full};})()");
 assert.equal(q.sections,9);assert.equal(q.valid+q.excluded,2223);assert.ok(q.excluded>0&&q.valid>2100);assert.ok(q.error<1e-12);assert.ok(q.full>0&&Math.abs(q.fixed/1e-4-1)<1e-14);
});
test('survey cache keys ignore drive and cursor-only changes; sample selection and CSV retain exclusions',()=>{
 const r=JSON.parse(run("JSON.stringify((()=>{const p={...physicalReferenceDefault('flux-evolution'),profileAxis:'normal'},key=surveyProfileKey(p),b={u:[1,0,0],v:[0,1,0],n:[0,0,1]},s=PlasmaReference.coil(96),data=buildSurveyProfile(p,b,s),a=surveyProfileKey({...p,phase:90,offset:30,scale:2}),other=surveyProfileKey({...p,probeV:45}),atlas=buildSurveyAtlas(b,s),csv=surveyCSV(p,data,atlas);surveySelect(p,16);return {same:key===a,other:key!==other,offset:p.offset,rows:csv.trim().split('\\r\\n').length,header:csv.split('\\r\\n')[0],excluded:csv.split('\\r\\n').filter(l=>l.includes(',0,,')).length};})())"));
 assert.ok(r.same&&r.other);assert.equal(r.offset,15);assert.equal(r.rows,1+25+2223);assert.match(r.header,/valid,value,reference_full_scale/);assert.ok(r.excluded>0);
});
test('3D transect marks real samples, does not connect across excluded samples and stays bounded',()=>{
 const r=JSON.parse(run("JSON.stringify((()=>{const p={...physicalReferenceDefault('flux-evolution'),worldSection:false,worldProbe:false,worldFaraday:false,profileAxis:'normal'},grid={b:{u:[1,0,0],v:[0,1,0],n:[0,0,1]},samples:[]},profile={rows:[{point:[30,30,-5],B:1,A:1},{point:[30,30,0],B:null,A:null},{point:[30,30,5],B:1,A:1}]},a=buildReferenceWorldContext(p,grid,null,profile),off=buildReferenceWorldContext({...p,profileGuide:false},grid,null,profile);return {count:a.counts.transect,off:off.counts.transect,vertices:Array.from(a.vertices),finite:a.vertices.every(Number.isFinite)};})())"));
 assert.equal(r.count,8);assert.equal(r.off,0);assert.ok(r.finite&&r.vertices.length===8*7);
});

test('schema 9 strict migration retains all prior physical values and validates disk experiment bounds',()=>{
 const g=JSON.parse(run('JSON.stringify(seedTeachingGallery())')),old=structuredClone(g),keys=JSON.parse(run('JSON.stringify([...PHYSICAL_V10_FIELDS,...PHYSICAL_V11_FIELDS])'));
 old.schema='prettyplasma.gallery/9';for(const s of old.steps)for(const k of keys)delete s.physical[k];
 const validate=g=>JSON.parse(run('JSON.stringify(validateTeachingGallery('+JSON.stringify(g)+'))'));
 assert.deepEqual(validate(old),g);
 for(const [k,v] of [['faradayRadius',0],['faradayY',65],['faradayTilt',181],['faradayAzimuth',360],['faradayResolution','unlimited'],['faradaySweep','volume']]){const b=structuredClone(g);b.steps[0].physical[k]=v;assert.throws(()=>validate(b));}
});
test('oriented disk frame is right-handed and unit length across the full angular domain',()=>{
 const r=run("(()=>{const P=PlasmaReference;let error=0,count=0;for(let tilt=0;tilt<=180;tilt+=15)for(let azimuth=0;azimuth<360;azimuth+=15){const d=P.diskFrame({tilt,azimuth});error=Math.max(error,Math.abs(P.norm(d.u)-1),Math.abs(P.norm(d.v)-1),Math.abs(P.norm(d.n)-1),P.norm(P.sub(P.cross(d.u,d.v),d.n)),Math.abs(P.dot(d.u,d.n)),Math.abs(P.dot(d.v,d.n)));count++;}return {count,error};})()");
 assert.equal(r.count,312);assert.ok(r.error<1e-14);
});
test('whole-disk exclusion detects intersecting chords and exact analytic distances, even between quadrature points',()=>{
 const r=run("(()=>{const P=PlasmaReference,d=P.diskFrame({radius:40,y:0}),a=P.segment([3,-5,7],[3,5,7]),b=P.segment([50,-5,0],[50,5,0]),c=P.segment([-20,5,0],[20,5,0]),x=P.diskClearance([a],d),y=P.diskClearance([b],d),z=P.diskClearance([c],d),q=P.orientedFaradayIntegrals([a],{radius:40,y:0,exclude:.01,nt:8,nr:4});return {x,y,z,q};})()");
 assert.ok(r.x.clearance<1e-7&&r.x.clearanceLower===0);
 assert.ok(Math.abs(r.y.clearance-10)<1e-8&&r.y.clearanceLower<=10);
 assert.ok(Math.abs(r.z.clearance-5)<1e-8&&r.z.clearanceLower<=5);
 assert.equal(r.q.valid,false);assert.equal(r.q.reason,'disk-clearance');assert.equal(r.q.surface,null);
 assert.equal(run("PlasmaReference.inductionAt({valid:false},.001,1)"),null);
});
test('oriented disk reproduces legacy default, reverses normal and improves quadrature under refinement',()=>{
 const r=run("(()=>{const P=PlasmaReference,s=P.coil(96),old=P.faradayIntegrals(s),a=P.orientedFaradayIntegrals(s),rev=P.orientedFaradayIntegrals(s,{tilt:180}),oblique=P.orientedFaradayIntegrals(s,{tilt:45,azimuth:30}),fine=P.orientedFaradayIntegrals(s,{tilt:45,azimuth:30,nt:128,nr:32});return {old,a,rev,oblique,fine};})()");
 for(const k of ['surface','contour']){assert.ok(Math.abs(r.a[k]/r.old[k]-1)<1e-12);assert.ok(Math.abs(r.rev[k]/r.a[k]+1)<1e-12);}
 assert.ok(r.a.valid&&r.rev.valid&&r.oblique.valid&&r.fine.valid);assert.ok(r.fine.relativeGap<r.oblique.relativeGap);assert.ok(r.fine.relativeGap<.001);
});
test('oriented disk geometry matches exact plane and radius; excluded disk retains outline without circulation',()=>{
 const r=JSON.parse(run("JSON.stringify((()=>{const P=PlasmaReference,p={...physicalReferenceDefault('faraday'),worldSection:false,worldProbe:false},s=P.coil(96),disk=P.orientedFaradayIntegrals(s,{tilt:60,azimuth:45,radius:30,y:15}),grid={b:{n:[0,1,0]},samples:[]},a=buildReferenceWorldContext(p,grid,disk),b=buildReferenceWorldContext(p,grid,{...disk,valid:false}),pts=Array.from(a.vertices.slice(0,128*7));let error=0;for(let i=0;i<pts.length;i+=7){const v=P.sub(pts.slice(i,i+3),disk.center);error=Math.max(error,Math.abs(P.dot(v,disk.n)),Math.abs(P.norm(v)-disk.radius));}return {valid:disk.valid,a:a.counts,b:b.counts,status:b.diskStatus,sign:b.emfSign,error};})())"));
 assert.ok(r.valid&&r.a.circulation>0);assert.ok(r.error<1e-5);
 assert.ok(r.b.disk>0&&r.b.circulation===0);assert.equal(r.sign,0);assert.equal(r.status,'excluded');
});
test('Faraday radius sweep keeps excluded samples, shares geometry across phase and selected sweep cursor, exports exact rows',()=>{
 const r=JSON.parse(run("JSON.stringify((()=>{const P=PlasmaReference,p={...physicalReferenceDefault('faraday'),faradaySweep:'radius',faradayY:40},data=buildFaradaySweep(p,P.coil(96)),key=faradaySweepKey(p),csv=faradaySweepCSV(p,data);return {count:data.rows.length,valid:data.rows.filter(x=>x.disk.valid).length,excluded:data.rows.filter(x=>!x.disk.valid).length,first:data.rows[0].t,last:data.rows.at(-1).t,same:key===faradaySweepKey({...p,faradayRadius:80,phase:270,scale:2,faradayResolution:'refined'}),changed:key!==faradaySweepKey({...p,faradayY:45}),lines:csv.trim().split('\\r\\n').length,header:csv.split('\\r\\n')[0]};})())"));
 assert.equal(r.count,11);assert.ok(r.valid>0&&r.excluded>0);assert.equal(r.first,10);assert.equal(r.last,110);assert.ok(r.same&&r.changed);assert.equal(r.lines,12);assert.match(r.header,/flux_Wb,minus_flux_rate_V,emf_V/);
});

test('gallery 10 preserves every old physical value and validates bounded closed-box settings',()=>{
 const g=JSON.parse(run('JSON.stringify(seedTeachingGallery())')),old=structuredClone(g),keys=JSON.parse(run('JSON.stringify(PHYSICAL_V11_FIELDS)'));
 old.schema='prettyplasma.gallery/10';for(const s of old.steps)for(const k of keys)delete s.physical[k];
 const v=g=>JSON.parse(run('JSON.stringify(validateTeachingGallery('+JSON.stringify(g)+'))'));
 assert.deepEqual(v(old),g);
 for(const [k,x] of [['gauss',1],['gaussWorld','yes'],['gaussX',65],['gaussH',0],['gaussV',91],['gaussResolution',64],['gaussResolution','128'],['gaussConvergence',0]]){const b=structuredClone(g);b.steps[0].physical[k]=x;assert.throws(()=>v(b));}
});
test('exact chord-to-rectangle distances cover interior intersections, endpoints and corner minima',()=>{
 const r=run("(()=>{const P=PlasmaReference,lo=[-10,-10,0],hi=[10,10,0],s=(a,b)=>P.chordBoxDistance(P.segment(a,b),lo,hi);return [s([3,4,-2],[3,4,2]),s([12,13,-5],[12,13,5]),s([-2,-2,5],[4,4,5]),s([20,0,4],[20,0,8]),s([15,0,0],[0,15,0])];})()");
 for(const [i,v] of [0,Math.sqrt(13),5,Math.sqrt(116),0].entries())assert.ok(Math.abs(r[i]-v)<1e-12,i);
});
test('six faces are outward-oriented with a closed shared edge topology; box excludes boundary not enclosed current',()=>{
 const r=run("(()=>{const P=PlasmaReference,a=P.magneticBoxFrame({center:[15,10,0],half:[40,35,40]}),s=P.segment([0,-3,0],[0,3,0]),b=P.magneticBoxIntegrals([s],{center:[0,0,0],half:[10,10,10],cells:8,exclude:1}),c=P.magneticBoxIntegrals([P.segment([0,0,0],[0,15,0])],{center:[0,0,0],half:[10,10,10],cells:8,exclude:1});return {normals:a.faces.map(f=>P.dot(P.cross(f.u,f.v),f.n)),area:a.faces.reduce((n,f)=>n+f.area,0),enclosed:b.valid,edges:b.edges,crossing:c.valid,reason:c.reason,net:c.net};})()");
 assert.ok(r.normals.every(x=>x===1));assert.equal(r.area,35200);assert.ok(r.enclosed);assert.equal(r.edges,12);assert.equal(r.crossing,false);assert.equal(r.reason,'boundary-clearance');assert.equal(r.net,null);
});
test('closed-box quadrature converges independently toward zero flux and per-face Stokes consistency',()=>{
 const r=run("(()=>{const P=PlasmaReference,s=P.coil(96),q=[16,32,64].map(cells=>P.magneticBoxIntegrals(s,{center:[15,10,0],half:[40,35,40],cells}));return q.map(b=>({valid:b.valid,edges:b.edges,closure:b.closure,faceGap:b.faceGap,netContour:b.netContour,absoluteSamples:b.absoluteSamples,net:b.net}));})()");
 for(const a of r){assert.ok(a.valid&&a.edges===12&&a.absoluteSamples>0);assert.ok(Math.abs(a.netContour)<1e-10*a.absoluteSamples);}
 for(let i=1;i<r.length;i++){assert.ok(r[i].closure<r[i-1].closure/3);assert.ok(r[i].faceGap<r[i-1].faceGap/3);}
 assert.ok(r[2].closure<1e-4&&r[2].faceGap<1e-4);
});
test('box physical flux, normal means, phase reversal and zero drive use original scale law',()=>{
 const r=run("(()=>{const P=PlasmaReference,d=P.magneticBoxIntegrals(P.coil(96),{center:[15,10,0],half:[40,35,40]}),a=P.magneticBoxAt(d,.001,0,1,'dc'),b=P.magneticBoxAt(d,.002,0,1,'dc'),rev=P.magneticBoxAt(d,.001,Math.PI),off=P.magneticBoxAt(d,.001,0,1,'off');return {a,b,rev,off};})()");
 for(let i=0;i<6;i++){const a=r.a.faces[i],b=r.b.faces[i],c=r.rev.faces[i];assert.ok(Math.abs(b.flux-2*a.flux)<1e-15);assert.ok(Math.abs(c.flux+a.flux)<1e-15);assert.ok(Math.abs(b.meanNormalB-.5*a.meanNormalB)<1e-15);assert.equal(r.off.faces[i].flux,0);}
 assert.equal(r.a.closure,r.off.closure);assert.equal(r.a.faceGap,r.off.faceGap);
 for(const face of r.off.faces){assert.equal(face.contour,0);assert.equal(face.meanNormalB,0);}
 assert.equal(r.off.net,0);assert.equal(r.off.netContour,0);
});
test('native box outline and flux arrows obey drive and exclusion; cache key ignores cursor and phase',()=>{
 const r=JSON.parse(run("JSON.stringify((()=>{const p={...physicalReferenceDefault('faraday'),gauss:true,gaussWorld:true,worldSection:false,worldProbe:false,worldFaraday:false,profileGuide:false,mode:'dc'},P=PlasmaReference,d=P.magneticBoxIntegrals(P.coil(96),gaussBoxOptions(p)),grid={b:{n:[0,1,0]},samples:[]},a=buildReferenceWorldContext(p,grid,null,null,d),off=buildReferenceWorldContext({...p,mode:'off'},grid,null,null,d),bad=buildReferenceWorldContext(p,grid,null,null,{...d,valid:false}),csv=gaussCSV(p,d);return {a:a.counts,b:off.counts,c:bad.counts,status:bad.boxStatus,finite:a.vertices.every(Number.isFinite),key:gaussBoxKey(p)===gaussBoxKey({...p,gaussResolution:'64',phase:90,offset:30,scale:2}),rows:csv.trim().split('\\r\\n').length};})())"));
 assert.equal(r.a.gaussBox,24);assert.ok(r.a.gaussFlux>0&&r.a.gaussFlux<=36&&r.finite);assert.equal(r.b.gaussFlux,0);assert.equal(r.c.gaussBox,24);assert.equal(r.c.gaussFlux,0);assert.equal(r.status,'excluded');assert.ok(r.key);assert.equal(r.rows,7);
});
