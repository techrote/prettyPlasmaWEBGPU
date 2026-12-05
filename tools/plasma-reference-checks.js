// Deterministic analytic and limiting-case checks; execute against actual embedded model.
function plasmaReferenceChecks(P,winding,frame){
  const rows=[], rel=(a,b)=>Math.abs(a-b)/Math.max(1e-30,Math.abs(b));
  const vectorRel=(a,b)=>P.norm(P.sub(a,b))/Math.max(1e-30,P.norm(b));
  const check=(name,value,limit,pass=value<=limit)=>rows.push({name,value,limit,pass});
  const scale=.001,phase=Math.PI/2;
  for(const y of [0,20,80]){
    const b=P.fields(P.geometry([0,y,0],P.loop(50,0,768),.5),scale,0,1,'dc').B;
    check('Loop axis y='+y,rel(b[1],P.loopAxis(.05,y*scale)),.0001);
    check('Loop transverse y='+y,Math.hypot(b[0],b[2])/Math.abs(b[1]),1e-12);
  }
  const loops=[];const R=10,L=400,N=100;
  for(let i=0;i<N;i++)loops.push(...P.loop(R,-L/2+(i+.5)*L/N,96));
  const B=P.fields(P.geometry([0,0,0],loops,.1),scale,0,1,'dc').B[1],long=P.C.mu*N/(L*scale);
  check('Long solenoid asymptote',rel(B,long),.003);
  check('Finite solenoid center',rel(B,long/(Math.sqrt(1+(2*R/L)**2))),.001);
  const a=P.coil(96),b=P.coil(192),c=P.coil(384);
  const close=a.reduce((v,s)=>P.add(v,s.d),[0,0,0]);
  check('Closed current path',P.norm(close),1e-8);
  for(const p of [[0,42,0],[30,20,20],[70,40,0],[-65,-20,25]]){
    const u=P.geometry(p,a,P.exclude),v=P.geometry(p,b,P.exclude),w=P.geometry(p,c,P.exclude);
    for(const k of ['B','A']){
      const e1=vectorRel(u[k],v[k]),e2=vectorRel(v[k],w[k]);
      check('Winding '+k+' 384 to 768 at '+p,e1,.01);
      check('Winding '+k+' 768 to 1536 at '+p,e2,.003);
      check('Refinement decreases '+k+' error at '+p,e2/e1,.5);
    }
  }
  const g=P.geometry([30,20,20],a,P.exclude),f=P.fields(g,scale,.6),r=P.fields(g,scale,.6,-1),q=P.fields(g,scale,.6+Math.PI);
  for(const k of ['B','E']){check('Current reversal '+k,vectorRel(f[k],P.mul(r[k],-1)),1e-12);check('Half-phase reversal '+k,vectorRel(f[k],P.mul(q[k],-1)),1e-12);}
  check('DC electric field',P.norm(P.fields(g,scale,phase,1,'dc').E),0);
  check('Off B/E',P.norm(P.fields(g,scale,phase,1,'off').B)+P.norm(P.fields(g,scale,phase,1,'off').E),0);
  check('RF current extremum E',P.norm(P.fields(g,scale,0).E),0);
  check('RF zero crossing B fraction',P.norm(P.fields(g,scale,phase).B)/P.norm(P.fields(g,scale,0).B),1e-14);
  check('Copper center excluded',P.geometry(frame(.5).center,a,P.exclude)===null?0:1,0);
  check('Return center excluded',P.geometry([175*Math.cos(winding.startAngle),42,175*Math.sin(winding.startAngle)],a,P.exclude)===null?0:1,0);
  // Independent surface B integral versus oriented contour E integral (normal +y).
  const rad=40,y=5,omega=2*Math.PI*P.C.frequency;
  let circulation=0,flux=0;const nt=128,nr=32;
  for(let j=0;j<nt;j++){
    const t=2*Math.PI*(j+.5)/nt,dl=2*Math.PI*rad*scale/nt;
    const p=[rad*Math.cos(t),y,-rad*Math.sin(t)],e=P.fields(P.geometry(p,a,P.exclude),scale,phase).E;
    circulation+=P.dot(e,[-Math.sin(t),0,-Math.cos(t)])*dl;
    for(let i=0;i<nr;i++){
      const rr=rad*(i+.5)/nr,g=P.geometry([rr*Math.cos(t),y,-rr*Math.sin(t)],a,P.exclude);
      flux+=P.fields(g,scale,0).B[1]*rr*(rad/nr)*(2*Math.PI/nt)*scale*scale;
    }
  }
  check('Faraday surface/contour relative error',rel(circulation,omega*flux),.002);
  const tr=P.trace([30,38,0],a,{maxSteps:100});
  check('Finite integrated field path',tr.length>=20&&tr.every(p=>p.every(Number.isFinite)&&P.geometry(p,a,P.exclude))?0:1,0);
  check('Trace step bound',Math.max(...tr.slice(1).map((p,i)=>P.norm(P.sub(p,tr[i])))),1.000001);
  check('Drude zero collisions',P.heating([1,2,3],0),0);
  check('Drude amplitude square',rel(P.heating([2,4,6]),4*P.heating([1,2,3])),1e-12);
  const params={k:2,loss:1,tauG:2},eq=P.equilibrium(params);
  const end=(params,dt,duration,seed=.04)=>P.populationCurve(params,{dt,duration,seed}).at(-1);
  const s=end(params,.025,80),s2=end(params,.0125,80),s3=end(params,.00625,80);
  check('Population equilibrium g',rel(s.g,eq.g),.001);
  check('Population equilibrium p',rel(s.p,eq.p),.001);
  check('Population dt refinement g',rel(s2.g,s3.g),.0001);
  check('Population dt refinement p',rel(s2.p,s3.p),.0001);
  const extinct=end({k:.2,loss:1,tauG:2},.025,40);
  check('Population extinction',extinct.p,1e-10);
  check('Zero seed invariant',end(params,.025,10,0).p,0);
  const noIon=end({k:0,loss:1,tauG:2},.025,5);
  check('Exact no-ionization decay',rel(noIon.p,.04*Math.exp(-5)),1e-12);
  const curve=P.populationCurve({k:8,loss:.25,tauG:1},{dt:.1,duration:30});
  check('Nonnegative bounded population',curve.every(s=>s.g>=0&&s.p>=0&&s.g+s.p<=4.000001&&Number.isFinite(s.g+s.p))?0:1,0);
  const sheath=P.sheath(),fine=P.sheath({steps:1024}),endS=sheath.data.at(-1);
  check('Floating electron/ion flux equality',rel(sheath.electronFlux,sheath.ionFlux),1e-12);
  check('Sheath ion continuity',Math.max(...sheath.data.map(s=>Math.abs(s.ni*s.speed-1))),1e-12);
  check('Sheath ion energy gain',rel(endS.ionEV-sheath.data[0].ionEV,2*sheath.wall),1e-12);
  check('Sheath monotone profiles',sheath.data.slice(1).every((s,i)=>s.xi>sheath.data[i].xi&&s.psi>sheath.data[i].psi&&s.ni<sheath.data[i].ni&&s.ne<sheath.data[i].ne&&s.field>=sheath.data[i].field)?0:1,0);
  check('Sheath spatial quadrature refinement',rel(sheath.thickness,fine.thickness),.0005);
  const poisson=fine.data.slice(1,-1).map((s,i)=>{
    const l=fine.data[i],r=fine.data[i+2];return Math.abs((r.field-l.field)/(r.xi-l.xi)-(s.ni-s.ne));
  });
  check('Sheath Poisson residual',Math.max(...poisson),.0001);
  return rows;
}
