import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const scene=html.split('<!-- chamber-scene:begin -->')[1].split('<!-- chamber-scene:end -->')[0].match(/<script>([\s\S]*?)<\/script>/)[1];
const context=vm.createContext({structuredClone});
vm.runInContext(scene,context);
const run=source=>vm.runInContext(source,context,{timeout:2000});
const P=run('PlasmaReference');
const relativeVector=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))/Math.max(1e-30,Math.hypot(...b));

test('reference geometry rejects incomplete and nonfinite points before computing fields',()=>{
  for(const point of ['[]','[0,0]','[0,0,0,0]','[0,NaN,0]','[0,Infinity,0]','[0,"0",0]']){
    assert.throws(()=>run(`PlasmaReference.geometry(${point},PlasmaReference.coil(),PlasmaReference.exclude)`),/Invalid field point/);
    assert.throws(()=>run(`PlasmaReference.segment(${point},[1,1,1])`),/Invalid segment/);
  }
  assert.throws(()=>run('PlasmaReference.segment([0,0,0],[1e308,0,0])'),/Invalid segment length/);
});

test('reference work budgets reject tiny CFL and unbounded trace/loop requests immediately',()=>{
  for(const cfl of ['Number.MIN_VALUE','1e-12']){
    assert.throws(()=>run(`PlasmaReference.slabDiffusion({cells:8,theta:.1,cfl:${cfl}})`),/Slab integration bound exhausted/);
  }
  const zero=run('PlasmaReference.slabDiffusion({cells:128,theta:0,cfl:Number.MIN_VALUE})');
  assert.equal(zero.steps,0);assert.deepEqual(zero.final,zero.initial);
  for(const options of ['{maxSteps:Infinity}','{maxSteps:4097}','{step:0}','{step:NaN}','{sign:0}','{extent:Infinity}']){
    assert.throws(()=>run(`PlasmaReference.trace([0,0,0],PlasmaReference.coil(),${options})`),/Invalid field trace/);
  }
  for(const args of ['50,0,Infinity','50,0,16385','50,0,2','50,0,3.5','-1,0,96']){
    assert.throws(()=>run(`PlasmaReference.loop(${args})`),/Invalid reference loop/);
  }
});

test('zero-duration population references still validate coefficients and numeric seeds',()=>{
  for(const params of ['{k:NaN,loss:1,tauG:2}','{k:1,loss:0,tauG:2}','{k:1,loss:1,tauG:Infinity}']){
    assert.throws(()=>run(`PlasmaReference.populationCurve(${params},{duration:0})`),/Invalid population reference/);
    assert.throws(()=>run(`PlasmaReference.equilibrium(${params})`),/Invalid population reference/);
  }
  for(const options of ['{duration:0,seed:".04"}','{duration:0,dt:Infinity}','{duration:"0"}']){
    assert.throws(()=>run(`PlasmaReference.populationCurve({k:2,loss:1,tauG:2},${options})`),/Invalid population time range/);
  }
});

test('energy minimum reports the observed positive state instead of an artificial zero',()=>{
  const r=run('PlasmaReference.energyCurve({}, {duration:.1})');
  assert.ok(r.minState>0);
  assert.equal(r.minState,Math.min(...r.rows.flatMap(x=>[x.g,x.p,x.U])));
  assert.equal(run('PlasmaReference.energyCurve({}, {duration:0,seed:.04,Te0:3}).minState'),.04);
  assert.equal(run('PlasmaReference.energyCurve({}, {seed:0}).minState'),0);
});

test('sheath rejects nonrepresentable dimensional scales instead of publishing infinite thickness',()=>{
  for(const options of ['{ns:1e-320,Te:1e300}','{ns:Number.MAX_VALUE,Te:Number.MIN_VALUE}','{edgeField:Number.MIN_VALUE}','{edgeField:Number.MAX_VALUE}']){
    assert.throws(()=>run(`PlasmaReference.sheath(${options})`),/Sheath dimensional range exhausted/);
  }
});

test('sonic sheath cancellation reports an unresolved numerical scale, not an invalid physical state',()=>{
  // Independent small-psi expansion at M=1:
  // E^2 = edge^2 + (2/3)psi^3 - (7/6)psi^4 + O(psi^5).
  // The next term is positive. Both bounds are positive at the reproduced
  // sample, despite the original binary64 subtraction returning a negative
  // radicand and contaminating the remaining profile with NaN.
  const psi=1e-6/256*2,edge=1e-12,upper=edge*edge+2*psi**3/3,lower=upper-7*psi**4/6;
  const independentDecimal=1.317891434455911368907739122530789e-24;
  assert.ok(lower>0&&independentDecimal>=lower&&independentDecimal<=upper);
  assert.throws(()=>run('PlasmaReference.sheath({M:1,edgeField:1e-12,drop:1e-6})'),/first-integral scale is numerically unresolved/);
});

test('sheath guards finite intermediate scales whose wall flux or physical width is unrepresentable',()=>{
  assert.throws(()=>run('PlasmaReference.sheath({ns:1e308,Te:1})'),/dimensional range exhausted \(wall flux\)/);
  assert.throws(()=>run('PlasmaReference.sheath({ns:1e-200,Te:1e-300})'),/dimensional range exhausted \(wall flux\)/);
  assert.throws(()=>run('PlasmaReference.sheath({ns:1e-300,edgeField:1e-160,drop:1})'),/dimensional range exhausted \(profile width\)/);
});

test('sheath rejects an unrepresentable potential interval or normalized width',()=>{
  assert.throws(()=>run('PlasmaReference.sheath({drop:Number.MIN_VALUE})'),/integration range exhausted \(potential interval\)/);
  assert.throws(()=>run('PlasmaReference.sheath({drop:1e-300,edgeField:1e150})'),/integration range exhausted \(normalized width\)/);
});

test('exact chord reference matches independent finite-wire formulas and preserves axial zero field',()=>{
  for(const length of [2,10,160])for(const distance of [.1,1,20,500]){
    const segment=P.segment([-length/2,0,0],[length/2,0,0]);
    const q=P.geometryExact([0,distance,0],[segment],.01);
    const exactB=length/(distance*Math.sqrt(distance**2+(length/2)**2));
    const exactA=2*Math.asinh(length/(2*distance));
    assert.ok(Math.abs(q.B[2]/exactB-1)<2e-9,`B length=${length}, distance=${distance}`);
    assert.ok(Math.abs(q.A[0]/exactA-1)<2e-10,`A length=${length}, distance=${distance}`);
    assert.equal(q.B[0],0);assert.equal(q.B[1],0);assert.equal(q.A[1],0);assert.equal(q.A[2],0);
    for(const x of [-2*length,2*length]){
      const axis=P.geometryExact([x,0,0],[segment],.01);
      assert.equal(Math.hypot(...axis.B),0);
      assert.ok(Math.abs(axis.A[0]/Math.log((Math.abs(x)+length/2)/(Math.abs(x)-length/2))-1)<1e-14);
    }
  }
  for(const distance of [1e-2,1e-4,1e-6]){
    const q=P.geometryExact([0,distance,0],[P.segment([-500,0,0],[500,0,0])],distance/2);
    const expected=1000/(distance*Math.sqrt(distance**2+500**2));
    assert.ok(Math.abs(q.B[2]/expected-1)<2e-14,'rationalized near-wire denominator');
  }
});

// Composite Simpson integration of the defining vector integrands, using
// endpoints and odd/even interior weights. It does not reuse either kernel.
function quadrature(point,start,end,n=4096){
  const d=end.map((x,i)=>x-start[i]),B=[0,0,0],A=[0,0,0];
  for(let i=0;i<=n;i++){
    const r=point.map((x,k)=>x-start[k]-i/n*d[k]),distance=Math.hypot(...r),weight=(i===0||i===n?1:i%2?4:2)/(3*n);
    const cross=[d[1]*r[2]-d[2]*r[1],d[2]*r[0]-d[0]*r[2],d[0]*r[1]-d[1]*r[0]];
    for(let k=0;k<3;k++){B[k]+=weight*cross[k]/distance**3;A[k]+=weight*d[k]/distance;}
  }
  return {B,A};
}

test('exact chords agree with independent vector quadrature over orientations, lengths and translations',()=>{
  const cases=[
    {a:[-80,0,0],b:[80,0,0],p:[12,4,0]},
    {a:[5,-20,4],b:[-15,35,25],p:[20,12,-7]},
    {a:[0,0,0],b:[.01,.02,-.03],p:[4,2,-3]},
    {a:[-4,12,15],b:[15,-23,3],p:[0,0,0]},
    {a:[-80,0,0],b:[80,0,0],p:[81,.1,0]}
  ];
  for(const {a,b,p} of cases){
    const expected=quadrature(p,a,b),actual=P.geometryExact(p,[P.segment(a,b)],.01);
    for(const key of ['B','A'])assert.ok(relativeVector(actual[key],expected[key])<2e-6,`${key}: ${JSON.stringify({a,b,p})}`);
    const reversed=P.geometryExact(p,[P.segment(b,a)],.01);
    for(const key of ['B','A'])assert.ok(relativeVector(actual[key],reversed[key].map(x=>-x))<1e-13);
  }
});

test('exact chord fields are subdivision invariant, including conductor exclusion',()=>{
  const a=[-80,3,-5],b=[80,13,20],points=[[12,4,0],[-150,5,10],[0,70,0],[4000,40,0]];
  for(const point of points){
    const reference=P.geometryExact(point,[P.segment(a,b)],.01);
    for(const n of [2,3,16,128]){
      const segments=Array.from({length:n},(_,i)=>P.segment(a.map((v,k)=>v+(b[k]-v)*i/n),a.map((v,k)=>v+(b[k]-v)*(i+1)/n)));
      const q=P.geometryExact(point,segments,.01);
      for(const key of ['B','A'])assert.ok(relativeVector(q[key],reference[key])<2e-12,`${key}, n=${n}`);
    }
  }
  for(const n of [1,2,32]){
    const segments=Array.from({length:n},(_,i)=>P.segment([-80+160*i/n,0,0],[-80+160*(i+1)/n,0,0]));
    assert.equal(P.geometryExact([0,1,0],segments,1),null);
    assert.equal(P.geometryExact([80,0,0],segments,1),null);
    assert.ok(P.geometryExact([0,1.001,0],segments,1));
  }
});

test('curl of exact chord vector potential agrees independently with its magnetic field',()=>{
  const segments=[P.segment([-80,0,0],[80,0,0]),P.segment([80,0,0],[0,70,20]),P.segment([0,70,20],[-80,0,0])];
  for(const point of [[12,4,-5],[20,15,30],[-70,30,0]]){
    const h=1e-3,d=[];
    for(let axis=0;axis<3;axis++){
      const plus=point.slice(),minus=point.slice();plus[axis]+=h;minus[axis]-=h;
      const a=P.geometryExact(plus,segments,1).A,b=P.geometryExact(minus,segments,1).A;
      d.push(a.map((v,i)=>(v-b[i])/(2*h)));
    }
    const curl=[d[1][2]-d[2][1],d[2][0]-d[0][2],d[0][1]-d[1][0]],field=P.geometryExact(point,segments,1).B;
    assert.ok(relativeVector(curl,field)<1e-7);
  }
});

test('probe convergence retains midpoint default and separates chord integration from curved-path refinement',()=>{
  for(const point of [[0,42,0],[30,20,20],[70,40,0],[-65,-20,25]]){
    const study=P.probeConvergence(point);
    assert.equal(study.rows.length,4);assert.deepEqual(Array.from(study.rows,x=>x.perTurn),[96,96,192,384]);
    assert.equal(study.rows[0].method,'midpoint');assert.ok(study.rows.slice(1).every(x=>x.method==='exact-chord'));
    const baseline=P.geometry(point,P.coil(96),P.exclude);
    for(const key of ['B','A']){
      assert.equal(relativeVector(study.rows[0].g[key],baseline[key]),0);
      assert.ok(study.chordGap[key].relative>0);
      assert.ok(study.refinementGaps[1][key].absolute<study.refinementGaps[0][key].absolute*.4);
    }
  }
  const conductor=run('icpFrame(.5).center'),excluded=P.probeConvergence(conductor);
  assert.ok(excluded.rows.every(x=>x.g===null));assert.equal(excluded.chordGap,null);
  assert.ok(excluded.refinementGaps.every(x=>x===null));
});

test('probe-study UI only computes explicitly, reuses phase and scale changes, and blocks stale exports',()=>{
  const ui=html.slice(html.indexOf('// plasma-reference-ui:start'),html.indexOf('// plasma-reference-ui:end'));
  const mock=`const elements=new Map();let now=0;const performance={now:()=>++now};
    const teachEl=id=>{if(!elements.has(id))elements.set(id,{textContent:'',innerHTML:'',disabled:false,classList:{hidden:false,toggle(key,on){this.hidden=on}}});return elements.get(id);};`;
  const witness=`
    const p=physicalReferenceDefault('faraday');teachingPresentation={physical:p};const before=JSON.stringify(p);
    referenceConvergenceRender(p);const initial=referenceConvergenceBuilds;
    referenceConvergenceCompute();const first=referenceConvergenceBuilds,study=referenceConvergence.study;
    const unchanged=before===JSON.stringify(p),csv=referenceConvergenceCSV(study,p.scale*.001),originalRows=teachEl('physicalRefConvergenceRows').innerHTML;
    for(const phase of [0,90,180,270]){p.phase=phase;referenceConvergenceRender(p);}
    p.mode='off';p.polarity=-1;p.scale=2;referenceConvergenceRender(p);
    const cached=referenceConvergenceBuilds===first&&referenceConvergence.study===study,scaled=referenceConvergenceCSV(study,.002),changedRows=teachEl('physicalRefConvergenceRows').innerHTML;
    p.probeU+=15;referenceConvergenceRender(p);const stale=teachEl('physicalRefConvergenceExport').disabled&&teachEl('physicalRefConvergenceRows').innerHTML==='';
    p.probeU-=15;referenceConvergenceRender(p);const restored=!teachEl('physicalRefConvergenceExport').disabled&&referenceConvergenceBuilds===first;
    p.enabled=false;referenceConvergenceCompute();
    return {initial,first,unchanged,cached,stale,restored,final:referenceConvergenceBuilds,csv,scaled,rowsChange:originalRows!==changedRows};`;
  const r=new Function(scene+'\n'+mock+'\n'+ui+'\n'+witness)();
  assert.equal(r.initial,0);assert.equal(r.first,1);assert.equal(r.final,1);
  assert.ok(r.unchanged&&r.cached&&r.stale&&r.restored&&r.rowsChange);
  const csv=r.csv.trim().split('\r\n'),scaled=r.scaled.trim().split('\r\n');
  assert.equal(csv.length,5);assert.match(csv[0],/current_peak_A,frequency_Hz,valid/);
  for(let i=1;i<5;i++){
    const a=csv[i].split(','),b=scaled[i].split(',');assert.equal(a.length,18);assert.equal(a[9],'1');
    for(let k=10;k<13;k++)assert.equal(Number(b[k]),Number(a[k])/2);
    for(let k=13;k<16;k++)assert.equal(Number(b[k]),Number(a[k]));
  }
});
