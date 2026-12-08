// plasma-scalar-section:start
// A piecewise constant sample footprint, not a continuous local-field solution.
// Both display routes share the same geometry factors and physical scale.
const SCALAR_TILE_LIMIT=247,SCALAR_VERTEX_LIMIT=SCALAR_TILE_LIMIT*6;
const SCALAR_PALETTE=Object.freeze([[.07,.10,.22],[.22,.25,.60],[.08,.62,.69],[.75,.79,.28],[1,.93,.64]].map(Object.freeze));
function scalarPalette(t){
  t=Math.min(1,Math.max(0,t));const i=Math.min(3,Math.floor(t*4)),w=t*4-i;
  return SCALAR_PALETTE[i].map((v,k)=>v+(SCALAR_PALETTE[i+1][k]-v)*w);
}
function scalarContrast(r,log){
  r=Math.max(0,Math.min(1,r));return log?Math.log1p(999*r)/Math.log(1000):r;
}
function scalarInverseContrast(t,log){
  return log?Math.expm1(Math.log(1000)*t)/999:t;
}
function scalarReferenceSpec(p,grid){
  const R=PlasmaReference,d=R.drive(p.phase*Math.PI/180,p.polarity,p.mode),factor=R.C.mu/(4*Math.PI),omega=2*Math.PI*R.C.frequency;
  const Bpeak=factor*R.C.current/(p.scale*.001)*grid.max.B,Epeak=factor*R.C.current*omega*grid.max.A;
  const heatPeak=R.heating([Epeak,0,0],p.collision*1e6)/R.C.e;
  const kind=p.scalarKind;
  if(kind==='none')return null;
  const q={B:{index:0,unit:'T',name:'Magnetic |B|',peak:Bpeak,amplitude:Math.abs(d.I/R.C.current),exponent:p.scalarBExp},
    E:{index:1,unit:'V/m',name:'Inductive |E|',peak:Epeak,amplitude:Math.abs(d.dI/(omega*R.C.current)),exponent:p.scalarEExp},
    heat:{index:2,unit:'eV/s per electron',name:'Cycle-average electron absorption',peak:heatPeak,amplitude:p.mode==='rf'?1:0,exponent:p.scalarHeatExp}}[kind];
  const gain=q.amplitude<1e-12?0:q.peak*q.amplitude,full=p.scalarScale==='fixed'?10**q.exponent:q.peak;
  return {...q,kind,gain,full,ratio:full>0?gain/full:0,log:p.scalarLog,alpha:p.scalarOpacity};
}
function fitScalarScale(p,spec){
  if(!spec||!(spec.peak>0)||!Number.isFinite(spec.peak))return null;
  const key=spec.kind==='B'?'scalarBExp':spec.kind==='E'?'scalarEExp':'scalarHeatExp';
  const [lo,hi,step]=PHYSICAL_NUMBERS[key],exp=Math.max(lo,Math.min(hi,Math.ceil((Math.log10(spec.peak)-lo)/step-1e-10)*step+lo));
  const full=10**exp;
  return {key,exp,full,limited:full<spec.peak*(1-1e-10)};
}
function scalarSampleValue(s,spec){
  if(!s?.g)return null;
  const f=spec.index===0?s.projected.B.magnitude:s.projected.E.magnitude;
  return spec.gain*(spec.index===2?f*f:f);
}
function scalarTileBounds(s){
  // Small gaps clarify sample footprints; outer half tiles stop at section edge.
  return [Math.max(-135,s.u-7.1),Math.min(135,s.u+7.1),Math.max(-90,s.v-7.1),Math.min(90,s.v+7.1)];
}
function buildScalarSection(grid){
  const R=PlasmaReference,rows=[];let tiles=0,excluded=0;
  for(const s of grid.samples){
    if(!s.g){excluded++;continue;}
    if(tiles>=SCALAR_TILE_LIMIT)throw Error('Scalar sample bound exceeded');
    const [u0,u1,v0,v1]=scalarTileBounds(s),at=(u,v)=>R.add(s.point,R.add(R.mul(grid.b.u,u-s.u),R.mul(grid.b.v,v-s.v)));
    const corners=[at(u0,v0),at(u1,v0),at(u0,v1),at(u1,v1)];
    const values=[s.projected.B.magnitude,s.projected.E.magnitude];
    for(const i of [0,1,2,2,1,3])rows.push(...corners[i],...values);
    tiles++;
  }
  if(!rows.every(Number.isFinite))throw Error('Nonfinite scalar section');
  return {vertices:new Float32Array(rows),tiles,excluded};
}
function scalarReferenceSummary(p,grid,spec){
  let lo=Infinity,hi=0,valid=0,saturated=0,excluded=0;
  for(const s of grid.samples){const value=scalarSampleValue(s,spec);if(value===null){excluded++;continue;}valid++;lo=Math.min(lo,value);hi=Math.max(hi,value);if(spec.full>0&&value>spec.full*(1+1e-10))saturated++;}
  const s=grid.samples.find(s=>s.u===p.probeU&&s.v===p.probeV);
  return {valid,excluded,min:valid?lo:null,max:valid?hi:null,saturated,probe:scalarSampleValue(s,spec)};
}
function scalarWorldSignature(p){
  return p.scalarKind==='none'?null:[p.scalarKind,p.scalarScale,p.scalarLog,p.scalarOpacity,p.scalarBExp,p.scalarEExp,p.scalarHeatExp,p.scale,p.collision];
}
// plasma-scalar-section:end
