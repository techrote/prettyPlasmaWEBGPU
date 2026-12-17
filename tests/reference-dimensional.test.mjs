import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const core=fs.readFileSync(new URL('../models/plasma-reference.js',import.meta.url),'utf8');
const P=vm.runInNewContext(core+'\ncreatePlasmaReference({tube:1},()=>{})');

// These witnesses integrate the governing differential equations directly.
// They do not reuse the production harmonic-power expression or sheath first
// integral. Thus a common factor/sign error in both coarse and fine versions
// of those expressions cannot satisfy the witnesses merely by convergence.
function rk4(state,time,h,rate){
  const a=rate(state,time),b=rate(state.map((v,i)=>v+h*a[i]/2),time+h/2);
  const c=rate(state.map((v,i)=>v+h*b[i]/2),time+h/2),d=rate(state.map((v,i)=>v+h*c[i]),time+h);
  return state.map((v,i)=>v+h*(a[i]+2*b[i]+2*c[i]+d[i])/6);
}

function sheathPoissonWidth(M,edgeField,drop,h=.005){
  // psi'' = (n_i-n_e)/n_s. Positive xi runs from the edge toward the wall;
  // ion continuity and kinetic energy determine n_i, Boltzmann electrons n_e.
  const rate=([psi,field])=>[field,M/Math.sqrt(M*M+2*psi)-Math.exp(-psi)];
  let state=[0,edgeField],xi=0;
  for(let i=0;i<20000;i++){
    const next=rk4(state,xi,h,rate);
    if(next[0]>=drop){
      let lo=0,hi=h;
      for(let j=0;j<36;j++){
        const mid=(lo+hi)/2;
        if(rk4(state,xi,mid,rate)[0]<drop)lo=mid;else hi=mid;
      }
      const fraction=(lo+hi)/2;
      return {xi:xi+fraction,field:rk4(state,xi,fraction,rate)[1]};
    }
    state=next;xi+=h;
  }
  throw Error('Independent Poisson witness exceeded its bounded domain');
}

test('sheath first integral agrees with a separate Poisson initial-value integration across displayed regimes',()=>{
  let count=0,worstWidth=0,worstField=0;
  for(const M of [1,1.5,2])for(const edgeField of [.025,.05,.2])for(const drop of [.25,4,8]){
    const reference=P.sheath({M,edgeField,drop}),end=reference.data.at(-1);
    const witness=sheathPoissonWidth(M,edgeField,drop);
    worstWidth=Math.max(worstWidth,Math.abs(end.xi/witness.xi-1));
    worstField=Math.max(worstField,Math.abs(end.field/witness.field-1));
    count++;
  }
  assert.equal(count,27);
  // This bounds the existing 256-interval Simpson approximation at these
  // cases, not all possible API inputs or the accuracy of the physical model.
  assert.ok(worstWidth<1.4e-4,{worstWidth});
  assert.ok(worstField<1e-8,{worstField});
  const coarse=sheathPoissonWidth(2,.025,8,.01),fine=sheathPoissonWidth(2,.025,8,.005);
  assert.ok(Math.abs(coarse.xi/fine.xi-1)<1e-9,'independent ODE witness is resolved');
});

function dragCycle(nu,frequency,steps=4096){
  const omega=2*Math.PI*frequency,alpha=nu/omega,h=2*Math.PI/steps;
  // u=-m*omega*v/(e*E_peak); theta=omega*t. Track electron electric
  // work and dissipative drag independently over one complete cycle.
  const rate=([u],theta)=>[Math.cos(theta)-alpha*u,u*Math.cos(theta),alpha*u*u];
  const cycle=u0=>{
    let state=[u0,0,0];
    for(let i=0;i<steps;i++)state=rk4(state,i*h,h,rate);
    return state;
  };
  // Obtain periodic initial velocity from the numerically integrated affine
  // period map and homogeneous decay, without the harmonic response formula.
  const zero=cycle(0),u0=nu>0?zero[0]/(-Math.expm1(-2*Math.PI*alpha)):0;
  const end=cycle(u0);
  return {work:end[1]/(2*Math.PI),drag:end[2]/(2*Math.PI),periodError:end[0]-u0};
}

test('per-electron Drude absorption equals independent electric work and friction over a periodic trajectory',()=>{
  const omega=2*Math.PI*P.C.frequency,peak=[2,-3,4],amplitude2=29;
  const physicalFactor=P.C.e**2*amplitude2/(P.C.me*omega);
  for(const nu of [0,1e3,1e5,1e6,omega,1e7]){
    const witness=dragCycle(nu,P.C.frequency),power=P.heating(peak,nu);
    const scale=Math.max(physicalFactor*1e-8,Math.abs(power));
    assert.ok(Math.abs(power-physicalFactor*witness.work)/scale<1e-7,`electric work at nu=${nu}`);
    assert.ok(Math.abs(power-physicalFactor*witness.drag)/scale<1e-7,`drag loss at nu=${nu}`);
    assert.ok(Math.abs(witness.periodError)<1e-10,`periodic velocity at nu=${nu}`);
  }
});

test('sheath SI scales and wall-current sign follow ion energy and one-sided thermal flux',()=>{
  // Te is an energy expressed in eV, ns is in m^-3; neither is a process
  // density in cm^-3 or a temperature supplied in kelvin.
  for(const Te of [.5,2,8])for(const ns of [1e13,1e15,1e17])for(const M of [1,2]){
    const floating=P.sheath({Te,ns,M}),biased=P.sheath({Te,ns,M,drop:8});
    const electronEnergyJ=Te*P.C.e,ionEntryVelocity=Math.sqrt(electronEnergyJ/P.C.mi)*M;
    const debyeSquared=P.C.eps*electronEnergyJ/(ns*P.C.e**2);
    assert.ok(Math.abs(floating.lambda**2/debyeSquared-1)<1e-14);
    assert.ok(Math.abs(floating.ionFlux/(ns*ionEntryVelocity)-1)<1e-14);
    assert.ok(Math.abs(floating.electronFlux/floating.ionFlux-1)<1e-14);
    const end=biased.data.at(-1),edge=biased.data[0];
    assert.ok(Math.abs((end.ionEV-edge.ionEV)/(Te*8)-1)<1e-14,'positive ion gains e times potential drop');
    assert.ok(P.C.e*(biased.ionFlux-biased.electronFlux)>0,'conventional current toward a sufficiently negative wall is positive');
    assert.ok(end.field>0,'electric field points from edge to negative wall');
  }
});
