// Reproduced public-API failures beyond the bounded UI controls. Positive
// independent expectations distinguish an unresolved number from physical zero.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../models/plasma-reference.js',import.meta.url),'utf8');
const P=new Function(source+'\nreturn createPlasmaReference({tube:1},()=>{});')();
const close=(a,b,tolerance=1e-13)=>assert.ok(Math.abs(a/b-1)<=tolerance,`${a} versus ${b}`);

test('finite translated segments retain a finite midpoint and the same local field and symmetry zeros',()=>{
  const original=[P.segment([0,0,0],[0,1,0])],translated=[P.segment([1e308,0,0],[1e308,1,0])];
  assert.deepEqual(translated[0].m,[1e308,.5,0]);
  for(const method of ['geometry','geometryExact'])for(const [y,z] of [[3,0],[3,2]]){
    assert.deepEqual(P[method]([1e308,y,z],translated,.1),P[method]([0,y,z],original,.1));
  }
  assert.deepEqual(P.geometryExact([1e308,3,0],translated,.1).B,[0,0,0]);
});

test('filament coefficient or exclusion range failures cannot masquerade as zero field or an excluded point',()=>{
  const wire=[P.segment([-1,0,0],[1,0,0])];
  // Finite-wire B = 2/(r*sqrt(r^2+1)) and A = 2*asinh(1/r).
  // Both are representable here, although the production coefficient's
  // denominator overflows before it is multiplied by the cross product.
  const r=1e100,expectedB=2e-200,expectedA=2e-100;
  assert.ok(Number.isFinite(expectedB)&&expectedB>0&&Number.isFinite(expectedA)&&expectedA>0);
  close(2/(r*Math.hypot(r,1)),expectedB);close(2*Math.asinh(1/r),expectedA);
  assert.throws(()=>P.geometryExact([0,r,0],wire,1),/Exact filament numerical range exhausted/);
  assert.throws(()=>P.geometry([0,1e200,0],wire,1),/Midpoint filament numerical range exhausted/);
  assert.throws(()=>P.geometry([0,1e110,0],wire,1),/Midpoint filament numerical range exhausted/);
  for(const method of ['geometry','geometryExact'])for(const exclude of [Number.MIN_VALUE,1e200]){
    assert.throws(()=>P[method]([0,10,0],wire,exclude),/exclusion numerical range exhausted/);
  }
  assert.equal(P.geometry([0,0,0],wire,1),null,'ordinary conductor exclusion is unchanged');
});

test('an exact axial magnetic zero survives an unused coefficient range failure when its vector potential is resolved',()=>{
  const wire=[P.segment([-1,0,0],[1,0,0])];
  for(const method of ['geometry','geometryExact']){
    const far=P[method]([1e110,0,0],wire,.1);
    assert.deepEqual(far.B,[0,0,0]);close(far.A[0],2e-110);assert.equal(far.A[1],0);assert.equal(far.A[2],0);
    const tiny=[P.segment([-1e-150,0,0],[1e-150,0,0])],near=P[method]([1e-149,0,0],tiny,1e-155);
    assert.deepEqual(near.B,[0,0,0]);close(near.A[0],method==='geometry'?.2:Math.log(11/9));
  }
});

test('an underflowed cross product is not treated as an exact axial magnetic zero',()=>{
  const L=1e-150,rho=Number.MIN_VALUE,wire=[P.segment([-L,0,0],[L,0,0])];
  // x=10L, rho/x is negligible. Scale before multiplication: the direct
  // cross product 2L*rho underflows, but both B estimates are representable.
  const midpoint=(rho/(L*L))*2/1000,finiteWire=(rho/(L*L))*20/(99*99);
  assert.ok(midpoint>0&&finiteWire>0&&Number.isFinite(midpoint)&&Number.isFinite(finiteWire));
  for(const method of ['geometry','geometryExact'])assert.throws(()=>P[method]([10*L,rho,0],wire,1e-155),/filament numerical range exhausted/);
});

test('Drude range exhaustion is explicit while collisionless and zero-field limits remain exactly zero',()=>{
  assert.equal(P.heating([1e200,0,0],0),0);
  assert.equal(P.heating([0,0,0],1e308),0);
  const highCollision=P.C.e**2/(2*P.C.me)/1e308;
  const omega=2*Math.PI*P.C.frequency,unitPower=P.C.e**2*1e6/(2*P.C.me*(1e12+omega**2));
  assert.ok(highCollision>0&&unitPower*1e-300>0,'independent small powers are representable');
  assert.throws(()=>P.heating([1,0,0],1e308),/Heating numerical range exhausted/);
  assert.throws(()=>P.heating([1e-150,0,0],1e6),/Heating numerical range exhausted/);
  assert.throws(()=>P.heating([1e150,0,0],Number.MIN_VALUE),/Heating numerical range exhausted/);
  assert.throws(()=>P.heating([1e200,0,0],1e6),/Heating numerical range exhausted/);
});

test('dimensional field mapping rejects nonfinite or unresolved components without changing exact drive zeros',()=>{
  const g={B:[1,0,0],A:[0,1,0]};
  assert.throws(()=>P.fields(g,Number.MIN_VALUE,0),/Dimensional field numerical range exhausted/);
  assert.throws(()=>P.fields({B:[1e-200,0,0],A:[0,1,0]},1e200,0),/Dimensional field numerical range exhausted/);
  assert.throws(()=>P.fields({B:[1,0],A:[0,1,0]},.001,0),/Invalid filament geometry/);
  for(const mode of ['off','dc']){
    const field=P.fields(g,.001,Math.PI/2,-1,mode);
    assert.equal(P.norm(field.E),0);assert.equal(P.norm(field.peakE),0);
    if(mode==='off')assert.equal(P.norm(field.B),0);
  }
  assert.equal(P.norm(P.fields(g,.001,0).E),0);
});

test('a known magnetic symmetry zero survives an overflowing unused length coefficient with its signed-zero limit',()=>{
  for(const B of [[0,0,0],[-0,0,-0]])for(const mode of ['rf','dc','off'])for(const polarity of [-1,1])for(const phase of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
    const g={B,A:[0,1,0]};
    assert.deepEqual(P.fields(g,Number.MIN_VALUE,phase,polarity,mode),P.fields(g,.001,phase,polarity,mode));
  }
  for(const method of ['geometry','geometryExact']){
    const wire=[P.segment([-1,0,0],[1,0,0])],g=P[method]([3,0,0],wire,.1);
    assert.deepEqual(P.fields(g,Number.MIN_VALUE,.3,-1),P.fields(g,.001,.3,-1),'the actual axial symmetry zero remains a usable field');
    const tiny=[P.segment([-1e-150,0,0],[1e-150,0,0])];
    assert.throws(()=>P.fields(P[method]([1e-149,Number.MIN_VALUE,0],tiny,1e-155),Number.MIN_VALUE,0),/filament numerical range exhausted/,'unresolved transverse geometry is not converted into zero');
  }
  assert.throws(()=>P.fields({B:[Number.MIN_VALUE,0,0],A:[0,1,0]},Number.MIN_VALUE,0),/Dimensional field numerical range exhausted/);
});

test('probe-derived energy retains explicit unavailable statuses instead of exporting nonfinite raw power',()=>{
  const g={B:[0,0,0],A:[1e200,0,0]};
  assert.deepEqual(P.probeEnergyInput(g,.001,1e6,'rf'),{status:'outside',heating:null,rawEVPerS:null});
  assert.deepEqual(P.probeEnergyInput(g,.001,0,'rf'),{status:'ok',heating:0,rawEVPerS:0});
  assert.deepEqual(P.probeEnergyInput(null,.001,1e6,'rf'),{status:'excluded',heating:null,rawEVPerS:null});
  assert.throws(()=>P.probeEnergyInput({B:[0,0,0],A:[1,0,0]},.001,-1,'rf'),/Invalid heating reference/);
  const ordinary={B:[1,0,0],A:[0,1,0]};
  for(const mode of ['rf','dc','off'])assert.deepEqual(P.probeEnergyInput(ordinary,Number.MIN_VALUE,1e6,mode),P.probeEnergyInput(ordinary,.001,1e6,mode),'unrelated B mapping cannot change one-way electric heating');
});

test('box and disk dimensional outputs reject overflow while preserving exact off and DC induction zeros',()=>{
  const wire=P.loop(20,0,48),box=P.magneticBoxIntegrals(wire,{cells:4});assert.ok(box.valid);
  for(const scale of [1e200,1e-200])assert.throws(()=>P.magneticBoxAt(box,scale,0),/Magnetic box dimensional range exhausted/);
  const zero=P.magneticBoxAt(box,.001,0,1,'off');assert.ok(zero.faces.every(f=>f.flux===0&&f.contour===0&&f.meanNormalB===0));
  const disk=P.orientedFaradayIntegrals(wire,{radius:10,y:5,nt:8,nr:4});assert.ok(disk.valid);
  assert.throws(()=>P.inductionAt(disk,1e308,Math.PI/2),/Induction dimensional range exhausted/);
  assert.throws(()=>P.inductionAt(disk,Number.MIN_VALUE,0),/Induction dimensional range exhausted/);
  const off=P.inductionAt(disk,1e308,Math.PI/2,1,'off'),dc=P.inductionAt(disk,.001,0,1,'dc');
  assert.ok([off.flux,off.minusFluxRate,off.emf,dc.minusFluxRate,dc.emf].every(v=>v===0));
});

test('axial loop helper validates geometry and reports unresolved nonzero fields separately from zero current',()=>{
  for(const args of [[0,0,1],[-1,0,1],[1,Infinity,1],[1,0,NaN]])assert.throws(()=>P.loopAxis(...args),/Invalid axial loop reference/);
  assert.equal(P.loopAxis(1e200,0,0),0);
  const expected=P.C.mu/2/1e200;assert.ok(Number.isFinite(expected)&&expected>0);
  assert.throws(()=>P.loopAxis(1e200,0),/Axial loop numerical range exhausted/);
  assert.throws(()=>P.loopAxis(1e-100,0,1e-300),/Axial loop numerical range exhausted/);
});

test('population zero-time and large relaxation ratios preserve their exact analytic limits',()=>{
  const state={g:1e308,p:1e308},q={k:2,loss:1,tauG:2};
  assert.deepEqual(P.populationStep(state,0,q),state);
  assert.throws(()=>P.populationStep(state,.1,q),/Population total numerical range exhausted/);
  const fed=P.populationStep({g:0,p:0},1e308,{k:0,loss:1,tauG:1e308});
  close(fed.g,-Math.expm1(-1));assert.equal(fed.p,0);
  const eq=P.equilibrium({k:2e110,loss:1e110,tauG:1e200});assert.equal(eq.g,.5);close(eq.p,5e-311,1e-12);
  assert.throws(()=>P.equilibrium({k:2,loss:Number.MIN_VALUE,tauG:2}),/equilibrium numerical range exhausted/);
});

test('slab decay rate rescales compactly when intermediate squaring underflows and rejects an unrepresentable result',()=>{
  close(P.slabLoss(1e300,1e200),Math.PI**2*1e-100);
  close(P.slabLoss(1e308,1e308),Math.PI**2*1e-308,1e-12);
  assert.throws(()=>P.slabLoss(1,Number.MIN_VALUE),/Slab loss numerical range exhausted/);
  assert.throws(()=>P.slabLoss(Number.MIN_VALUE,1e308),/Slab loss numerical range exhausted/);
});
