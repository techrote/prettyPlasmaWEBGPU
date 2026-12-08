// plasma-reference-core:start
// Vacuum, prescribed-current MQS reference; geometry in scene units.
// No plasma/chamber loading, terminal voltage, electrostatic field or process feedback.
function createPlasmaReference(winding,frame){
  const C=Object.freeze({mu:4*Math.PI*1e-7,e:1.602176634e-19,me:9.1093837e-31,eps:8.8541878128e-12,mi:39.948*1.6605390666e-27,frequency:1e6,current:1,nu:1e6,light:299792458});
  const tau=2*Math.PI, norm=v=>Math.hypot(...v), dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), sub=(a,b)=>a.map((v,i)=>v-b[i]), add=(a,b)=>a.map((v,i)=>v+b[i]), mul=(a,k)=>a.map(v=>v*k);
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const finitePoint=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
  const finiteVector=v=>v!=null&&v.length===3&&typeof v.every==='function'&&v.every(Number.isFinite);
  // Exact zero predicate for the rare unresolved-coefficient path. Testing an
  // already-underflowed cross product would misclassify tiny transverse fields.
  const axisAlignedZeroCross=(d,r)=>[0,1,2].some(i=>d[i]!==0&&[0,1,2].every(j=>j===i||d[j]===0&&r[j]===0));
  function segment(a,b){
    if(!finitePoint(a)||!finitePoint(b))throw Error('Invalid segment endpoints');
    const d=sub(b,a), len2=dot(d,d);
    if(!(len2>0)||!Number.isFinite(len2))throw Error('Invalid segment length');
    // Keep ordinary arithmetic identical; finite equal-sign endpoints can
    // overflow their sum although their midpoint is representable.
    const m=a.map((x,i)=>{const value=(x+b[i])*.5;return Number.isFinite(value)?value:x*.5+b[i]*.5;});
    return {a:a.slice(),b:b.slice(),m,d,len2};
  }
  function polyline(points,maxLength){
    const out=[];
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],d=sub(b,a),n=Math.max(1,Math.ceil(norm(d)/maxLength));
      for(let j=0;j<n;j++)out.push(segment(add(a,mul(d,j/n)),add(a,mul(d,(j+1)/n))));
    }
    return out;
  }
  function coil(perTurn=96,closed=true){
    if(!Number.isInteger(perTurn)||perTurn<24||perTurn>384)throw Error('Invalid winding refinement');
    const n=winding.turns*perTurn, points=Array.from({length:n+1},(_,i)=>frame(i/n).center);
    const wire=points.slice(1).map((p,i)=>segment(points[i],p));
    if(!closed)return wire;
    // Explicit fictitious external return: radial outward from upper terminal,
    // axial down at radius 175 scene units, inward to the lower terminal.
    // It closes the prescribed current; does NOT depict actual RF leads.
    const a=points[0],b=points[n],out=p=>[p[0]*175/winding.radius,p[1],p[2]*175/winding.radius];
    return wire.concat(polyline([b,out(b),out(a),a],tau*winding.radius/perTurn));
  }
  // Midpoint filament sums, with an exclusion distance to each finite chord.
  // g.B scales as inverse scene length; g.A is a scale-free line integral.
  // fields() applies metres per scene unit before reporting B in tesla.
  function geometry(p,segments,exclude){
    if(!finitePoint(p)||!Number.isFinite(exclude)||exclude<=0)throw Error('Invalid field point/exclusion');
    let bx=0,by=0,bz=0,ax=0,ay=0,az=0,zeroWeight=0;
    const near=exclude*exclude;
    if(!Number.isFinite(near)||near===0)throw new RangeError('Filament exclusion numerical range exhausted');
    for(const {m,d,len2} of segments){
      const rx=p[0]-m[0],ry=p[1]-m[1],rz=p[2]-m[2],dx=d[0],dy=d[1],dz=d[2];
      const q=Math.max(-.5,Math.min(.5,(rx*dx+ry*dy+rz*dz)/len2));
      if((rx-q*dx)**2+(ry-q*dy)**2+(rz-q*dz)**2<=near)return null;
      const r2=rx*rx+ry*ry+rz*rz, w=1/Math.sqrt(r2),v=w/r2;
      // Record coefficient underflow; perform range rejection after the sum.
      // A zero 1/r^3 can otherwise erase a representable field contribution.
      zeroWeight|=v===0;
      bx+=(dy*rz-dz*ry)*v;by+=(dz*rx-dx*rz)*v;bz+=(dx*ry-dy*rx)*v;
      ax+=dx*w;ay+=dy*w;az+=dz*w;
    }
    const out={B:[bx,by,bz],A:[ax,ay,az]};
    if(zeroWeight||!out.B.every(Number.isFinite)||!out.A.every(Number.isFinite)){
      // Rare range check: an axis-aligned chord viewed on its axis has zero B
      // even when its inverse-cube coefficient is unrepresentable. Repeat the
      // same sums only if each failed coefficient multiplies a provably zero,
      // axis-aligned cross product. Ambiguous transverse values still fail.
      let B=[0,0,0],A=[0,0,0];
      for(const s of segments){
        const r=sub(p,s.m),r2=dot(r,r),w=1/Math.sqrt(r2),c=cross(s.d,r);let v=w/r2;
        if(!(w>0)||!Number.isFinite(w))throw new RangeError('Midpoint filament numerical range exhausted');
        if(!(v>0)||!Number.isFinite(v)){
          if(!axisAlignedZeroCross(s.d,r))throw new RangeError('Midpoint filament numerical range exhausted');
          v=0;
        }
        B=add(B,mul(c,v));A=add(A,mul(s.d,w));
      }
      if(!B.every(Number.isFinite)||!A.every(Number.isFinite))throw new RangeError('Midpoint filament numerical range exhausted');
      return {B,A};
    }
    return out;
  }
  // Exact line integrals along each straight chord of the SAME polygonal path.
  // Optional numerical witness: the faster midpoint map remains authoritative
  // for existing displays. This does not remove the curved-winding error.
  // For endpoint distances r1,r2 and chord length L, integrate dl/r using
  // log1p(2L/(r1+r2-L))/L; the corresponding Biot-Savart coefficient is
  // 2(r1+r2)/(r1*r2*((r1+r2)^2-L^2)). Finite-chord exclusion is unchanged.
  function geometryExact(p,segments,exclude){
    if(!finitePoint(p)||!Number.isFinite(exclude)||exclude<=0)throw Error('Invalid field point/exclusion');
    let bx=0,by=0,bz=0,ax=0,ay=0,az=0;
    const near=exclude*exclude;
    if(!Number.isFinite(near)||near===0)throw new RangeError('Filament exclusion numerical range exhausted');
    for(const {m,d,len2} of segments){
      const rx=p[0]-m[0],ry=p[1]-m[1],rz=p[2]-m[2],dx=d[0],dy=d[1],dz=d[2];
      const q=Math.max(-.5,Math.min(.5,(rx*dx+ry*dy+rz*dz)/len2));
      if((rx-q*dx)**2+(ry-q*dy)**2+(rz-q*dz)**2<=near)return null;
      const L=Math.sqrt(len2),projection=(rx*dx+ry*dy+rz*dz)/len2,z=projection*L;
      const rho2=(rx-projection*dx)**2+(ry-projection*dy)**2+(rz-projection*dz)**2;
      const z1=z+L/2,z2=z-L/2,r1=Math.hypot(Math.sqrt(rho2),z1),r2=Math.hypot(Math.sqrt(rho2),z2),sum=r1+r2;
      // Rationalize r1+r2-L near the wire; direct subtraction loses useful
      // digits when a long chord is viewed at a small transverse distance.
      const delta=rho2/(r1+Math.abs(z1))+rho2/(r2+Math.abs(z2))+Math.max(0,Math.abs(z1)+Math.abs(z2)-L);
      if(!Number.isFinite(sum)||!(delta>0))throw Error('Exact filament numerical range exhausted');
      const w=Math.log1p(2*L/delta)/L;let v=2*sum/(r1*r2*delta*(sum+L));
      if(!(v>0)||!Number.isFinite(v)){
        if(!(w>0)||!Number.isFinite(w)||!axisAlignedZeroCross([dx,dy,dz],[rx,ry,rz]))throw new RangeError('Exact filament numerical range exhausted');
        v=0;
      }
      bx+=(dy*rz-dz*ry)*v;by+=(dz*rx-dx*rz)*v;bz+=(dx*ry-dy*rx)*v;
      ax+=dx*w;ay+=dy*w;az+=dz*w;
    }
    const out={B:[bx,by,bz],A:[ax,ay,az]};
    if(!out.B.every(Number.isFinite)||!out.A.every(Number.isFinite))throw Error('Exact filament numerical range exhausted');
    return out;
  }
  // Three fixed, bounded winding refinements; retained only after the first
  // explicit probe study. No per-frame exact-filament work or parameter fitting.
  const convergenceCoils=new Map();
  function probeConvergence(point,{exclude=winding.tube+1.5}={}){
    if(!finitePoint(point)||!Number.isFinite(exclude)||exclude<=0)throw Error('Invalid convergence probe');
    const rows=[];
    for(const perTurn of [96,192,384]){
      if(!convergenceCoils.has(perTurn))convergenceCoils.set(perTurn,coil(perTurn));
      const s=convergenceCoils.get(perTurn);
      if(perTurn===96)rows.push({method:'midpoint',perTurn,segments:s.length,g:geometry(point,s,exclude)});
      rows.push({method:'exact-chord',perTurn,segments:s.length,g:geometryExact(point,s,exclude)});
    }
    const gap=(a,b)=>{
      if(!a||!b)return null;
      const out={};
      for(const k of ['B','A']){
        const absolute=norm(sub(a[k],b[k])),reference=norm(b[k]);
        out[k]={absolute,relative:reference>0?absolute/reference:null};
      }
      return out;
    };
    return {point:point.slice(),exclude,rows,chordGap:gap(rows[0].g,rows[1].g),refinementGaps:[gap(rows[1].g,rows[2].g),gap(rows[2].g,rows[3].g)]};
  }
  function drive(phase,polarity=1,mode='rf'){
    if(!Number.isFinite(phase)||![-1,1].includes(polarity)||!['rf','dc','off'].includes(mode))throw Error('Invalid reference drive');
    const I=polarity*C.current,omega=tau*C.frequency;
    return mode==='off'?{I:0,dI:0}:mode==='dc'?{I,dI:0}:{I:I*Math.cos(phase),dI:-I*omega*Math.sin(phase)};
  }
  function fields(g,scale,phase,polarity=1,mode='rf'){
    if(!g)return null;
    if(!Number.isFinite(scale)||scale<=0)throw Error('Invalid length mapping');
    if(!finiteVector(g.B)||!finiteVector(g.A))throw Error('Invalid filament geometry');
    const d=drive(phase,polarity,mode),factor=C.mu/(4*Math.PI);
    let magneticGain=factor*d.I/scale,peakMagneticGain=factor*C.current/scale;
    if((!Number.isFinite(magneticGain)||!Number.isFinite(peakMagneticGain))&&g.B.every(x=>x===0)){
      // A known zero vector stays zero even if an unused length coefficient
      // overflows. Use its sign to preserve the signed-zero limiting result;
      // nonzero or unresolved geometry still follows the explicit range guard.
      if(!Number.isFinite(magneticGain))magneticGain=Math.sign(magneticGain);
      if(!Number.isFinite(peakMagneticGain))peakMagneticGain=Math.sign(peakMagneticGain);
    }
    const out={B:mul(g.B,magneticGain),E:mul(g.A,-factor*d.dI),peakB:mul(g.B,peakMagneticGain),peakE:mul(g.A,mode==='rf'?factor*C.current*tau*C.frequency:0)};
    for(const [values,source,active] of [[out.B,g.B,d.I!==0],[out.E,g.A,d.dI!==0],[out.peakB,g.B,true],[out.peakE,g.A,mode==='rf']]){
      if(!values.every((value,i)=>Number.isFinite(value)&&(!active||source[i]===0||value!==0)))throw new RangeError('Dimensional field numerical range exhausted');
    }
    return out;
  }
  // Unmagnetized, constant-collision-frequency Drude reference, per electron.
  // Cycle-average only, not an instantaneous force or reactor power estimate.
  function heating(peakE,nu=C.nu){
    if(!Number.isFinite(nu)||nu<0||!peakE.every(Number.isFinite))throw Error('Invalid heating reference');
    if(nu===0||peakE.every(x=>x===0))return 0;
    const omega=tau*C.frequency;
    const amplitude=dot(peakE,peakE),collisions=nu*nu+omega*omega,numerator=C.e*C.e*nu*amplitude;
    const out=numerator/(2*C.me*collisions);
    if(!(amplitude>0)||!Number.isFinite(amplitude)||!Number.isFinite(collisions)||!(numerator>0)||!Number.isFinite(numerator)||!(out>0)||!Number.isFinite(out))throw new RangeError('Heating numerical range exhausted');
    return out;
  }
  // Section components normalized to the spatial geometry peak, before applying drive.
  // Reusable across phase, polarity, dimensional scale, opacity and camera changes.
  function sectionProjection(v,basis,peak){
    if(!(Number.isFinite(peak)&&peak>0))throw Error('Invalid projection scale');
    return {u:dot(v,basis.u)/peak,v:dot(v,basis.v)/peak,n:dot(v,basis.viewN)/peak,magnitude:norm(v)/peak};
  }
  // Fixed horizontal disk with oriented normal +y and matching positively oriented
  // contour [r cos(theta), y, -r sin(theta)]. Independent B surface and A line
  // quadratures; a conductor-excluded sample invalidates the complete reference.
  function faradayIntegrals(segments,{radius=40,y=5,nt=64,nr=16,exclude=winding.tube+1.5}={}){
    if(!Number.isFinite(radius)||radius<=0||!Number.isFinite(y)||!Number.isInteger(nt)||nt<8||nt>512||!Number.isInteger(nr)||nr<4||nr>128)throw Error('Invalid Faraday disk');
    const dtheta=tau/nt,dr=radius/nr;
    let surface=0,contour=0;
    for(let j=0;j<nt;j++){
      const t=(j+.5)*dtheta,c=Math.cos(t),s=Math.sin(t);
      const a=geometry([radius*c,y,-radius*s],segments,exclude);
      if(!a)return null;
      contour+=(-a.A[0]*s-a.A[2]*c)*radius*dtheta;
      for(let i=0;i<nr;i++){
        const r=(i+.5)*dr,b=geometry([r*c,y,-r*s],segments,exclude);
        if(!b)return null;
        surface+=b.B[1]*r*dr*dtheta;
      }
    }
    return {surface,contour,radius,y,nt,nr,relativeGap:Math.abs(surface-contour)/Math.max(Math.abs(surface),Math.abs(contour),1e-30)};
  }
  // A circular integration surface on an oriented plane. All positions and
  // lengths here are scene units. u x v = n; default matches the legacy disk.
  function diskFrame({radius=40,y=5,tilt=0,azimuth=0}={}){
    if(![radius,y,tilt,azimuth].every(Number.isFinite)||radius<=0||radius>120||Math.abs(y)>120||tilt<0||tilt>180||azimuth<0||azimuth>360)throw Error('Invalid oriented Faraday disk');
    const a=azimuth*Math.PI/180,t=tilt*Math.PI/180,u=[Math.cos(a),0,Math.sin(a)],n=[-Math.sin(a)*Math.sin(t),Math.cos(t),Math.cos(a)*Math.sin(t)],v=cross(n,u);
    return {radius,y,tilt,azimuth,center:[0,y,0],u,v,n};
  }
  // Distance from a finite chord to the entire filled, closed disk.
  // Squared distance to a convex set is convex along a chord. Ternary
  // bracketing locates its minimum, with a conservative lower bound from
  // the 1-Lipschitz property of distance and the remaining chord interval.
  function diskClearance(segments,disk){
    if(!segments.length)throw Error('Empty prescribed current path');
    let clearance=Infinity,lower=Infinity;
    for(const s of segments){
      const p=sub(s.a,disk.center),x=dot(p,disk.u),y=dot(p,disk.v),z=dot(p,disk.n);
      const dx=dot(s.d,disk.u),dy=dot(s.d,disk.v),dz=dot(s.d,disk.n);
      const distance=t=>Math.hypot(z+dz*t,Math.max(0,Math.hypot(x+dx*t,y+dy*t)-disk.radius));
      let l=0,r=1;
      for(let k=0;k<48;k++){
        const a=l+(r-l)/3,b=r-(r-l)/3;
        if(distance(a)<=distance(b))r=b;else l=a;
      }
      const mid=distance((l+r)/2),best=Math.min(mid,distance(0),distance(1));
      // Allow a small floating-point margin as well as the bracket error.
      const bound=Math.max(0,Math.min(best,mid-Math.sqrt(s.len2)*(r-l)/2)-1e-8);
      clearance=Math.min(clearance,best);lower=Math.min(lower,bound);
    }
    return {clearance,clearanceLower:lower};
  }
  function orientedFaradayIntegrals(segments,{radius=40,y=5,tilt=0,azimuth=0,nt=64,nr=16,exclude=winding.tube+1.5}={}){
    if(!Number.isInteger(nt)||nt<8||nt>512||!Number.isInteger(nr)||nr<4||nr>128||!Number.isFinite(exclude)||exclude<=0)throw Error('Invalid oriented quadrature');
    const disk=diskFrame({radius,y,tilt,azimuth}),distance=diskClearance(segments,disk);
    const base={...disk,...distance,nt,nr,exclude};
    const invalid=reason=>({...base,valid:false,reason,surface:null,contour:null,relativeGap:null});
    if(distance.clearanceLower<=exclude)return invalid('disk-clearance');
    const dtheta=tau/nt,dr=radius/nr;
    let surface=0,contour=0;
    for(let j=0;j<nt;j++){
      const t=(j+.5)*dtheta,c=Math.cos(t),s=Math.sin(t),radial=add(mul(disk.u,c),mul(disk.v,s)),tangent=add(mul(disk.u,-s),mul(disk.v,c));
      const a=geometry(add(disk.center,mul(radial,radius)),segments,exclude);
      if(!a)return invalid('contour-sample');
      contour+=dot(a.A,tangent)*radius*dtheta;
      for(let i=0;i<nr;i++){
        const r=(i+.5)*dr,b=geometry(add(disk.center,mul(radial,r)),segments,exclude);
        if(!b)return invalid('surface-sample');
        surface+=dot(b.B,disk.n)*r*dr*dtheta;
      }
    }
    return {...base,valid:true,reason:null,surface,contour,relativeGap:Math.abs(surface-contour)/Math.max(Math.abs(surface),Math.abs(contour),1e-30)};
  }
  // Exact piecewise quadratic minimum of distance squared from a chord to
  // an axis-aligned closed box, including a zero-thickness face rectangle.
  // Split the chord at each crossing of a coordinate interval endpoint.
  function chordBoxDistance(s,lo,hi){
    const cuts=[0,1];
    for(let k=0;k<3;k++)if(s.d[k]!==0)for(const x of [lo[k],hi[k]]){
      const t=(x-s.a[k])/s.d[k];if(t>0&&t<1)cuts.push(t);
    }
    cuts.sort((a,b)=>a-b);
    const distance=t=>Math.hypot(...s.a.map((x,k)=>{const q=x+t*s.d[k];return Math.max(lo[k]-q,0,q-hi[k]);}));
    let best=Math.min(distance(0),distance(1));
    for(let i=1;i<cuts.length;i++){
      const l=cuts[i-1],r=cuts[i];if(r<=l)continue;
      const m=(l+r)*.5;let a=0,b=0;
      for(let k=0;k<3;k++){
        const q=s.a[k]+m*s.d[k],edge=q<lo[k]?lo[k]:q>hi[k]?hi[k]:null;
        if(edge!==null){a+=s.d[k]*s.d[k];b+=s.d[k]*(s.a[k]-edge);}
      }
      best=Math.min(best,distance(l),distance(r),distance(a>0?Math.max(l,Math.min(r,-b/a)):m));
    }
    return best;
  }
  function magneticBoxFrame({center=[0,0,0],half=[40,35,40]}={}){
    if(!Array.isArray(center)||!Array.isArray(half)||center.length!==3||half.length!==3||!center.every(x=>Number.isFinite(x)&&Math.abs(x)<=120)||!half.every(x=>Number.isFinite(x)&&x>=5&&x<=120))throw Error('Invalid magnetic box');
    const faces=[],axis=k=>[+(k===0),+(k===1),+(k===2)],names=['x','y','z'];
    for(let k=0;k<3;k++)for(const sign of [-1,1]){
      const j=(k+1)%3,l=(k+2)%3,n=mul(axis(k),sign),u=axis(j),v=mul(axis(l),sign),c=add(center,mul(n,half[k]));
      const hu=half[j],hv=half[l],point=(a,b)=>add(c,add(mul(u,a),mul(v,b))),corners=[point(-hu,-hv),point(hu,-hv),point(hu,hv),point(-hu,hv)];
      const lo=sub(center,half),hi=add(center,half);lo[k]=hi[k]=c[k];
      faces.push({id:(sign<0?'−':'+')+names[k],center:c,n,u,v,hu,hv,corners,lo,hi,area:4*hu*hv});
    }
    return {center:center.slice(),half:half.slice(),faces};
  }
  function magneticBoxIntegrals(segments,{center=[0,0,0],half=[40,35,40],cells=16,exclude=winding.tube+1.5}={}){
    if(!segments.length||!Number.isInteger(cells)||cells<4||cells>64||!Number.isFinite(exclude)||exclude<=0)throw Error('Invalid magnetic box quadrature');
    const box=magneticBoxFrame({center,half});
    let clearance=Infinity;
    for(const face of box.faces){
      face.clearance=Math.min(...segments.map(s=>chordBoxDistance(s,face.lo,face.hi)));
      clearance=Math.min(clearance,face.clearance);
    }
    // Conservative floating-point allowance in the bounded scene domain.
    const margin=1e-8*(1+Math.max(...center.map(Math.abs),...half)),clearanceLower=Math.max(0,clearance-margin);
    const base={...box,cells,exclude,clearance,clearanceLower};
    const invalid=reason=>({...base,valid:false,reason,net:null,netContour:null,unsigned:null,closure:null,faceGap:null,edges:0});
    // Boundary only: enclosed current is permitted, intersecting faces are not.
    if(clearanceLower<=exclude)return invalid('boundary-clearance');
    const edges=new Map(),edge=(a,b)=>{
      const ka=a.join(','),kb=b.join(','),forward=ka<kb,key=forward?ka+'/'+kb:kb+'/'+ka;
      if(!edges.has(key)){
        const start=forward?a:b,delta=sub(forward?b:a,start);let integral=0;
        for(let i=0;i<cells;i++){
          const g=geometry(add(start,mul(delta,(i+.5)/cells)),segments,exclude);if(!g)return null;
          integral+=dot(g.A,delta)/cells;
        }
        edges.set(key,integral);
      }
      return (forward?1:-1)*edges.get(key);
    };
    let net=0,netContour=0,unsigned=0,gap=0,absoluteSamples=0;
    for(const f of box.faces){
      const du=2*f.hu/cells,dv=2*f.hv/cells;let flux=0,contour=0,abs=0;
      for(let j=0;j<cells;j++)for(let i=0;i<cells;i++){
        const point=add(f.center,add(mul(f.u,-f.hu+(i+.5)*du),mul(f.v,-f.hv+(j+.5)*dv))),g=geometry(point,segments,exclude);
        if(!g)return invalid('face-sample');
        const value=dot(g.B,f.n)*du*dv;flux+=value;abs+=Math.abs(value);
      }
      for(let i=0;i<4;i++){const q=edge(f.corners[i],f.corners[(i+1)%4]);if(q===null)return invalid('edge-sample');contour+=q;}
      Object.assign(f,{flux,contour,absoluteSamples:abs});
      net+=flux;netContour+=contour;unsigned+=Math.abs(flux);absoluteSamples+=abs;gap+=Math.abs(flux-contour);
    }
    return {...base,valid:true,reason:null,net,netContour,unsigned,absoluteSamples,closure:Math.abs(net)/Math.max(absoluteSamples,1e-30),faceGap:gap/Math.max(absoluteSamples,1e-30),edges:edges.size};
  }
  function magneticBoxAt(box,scale,phase,polarity=1,mode='rf'){
    if(!box?.valid)return null;
    if(!Number.isFinite(scale)||scale<=0)throw Error('Invalid length mapping');
    const d=drive(phase,polarity,mode),f=C.mu/(4*Math.PI)*scale*d.I;
    // Canonical physical zero, not a signed IEEE -0 from a negative face.
    const physical=x=>f===0?0:f*x;
    const out={faces:box.faces.map(x=>({id:x.id,flux:physical(x.flux),contour:physical(x.contour),area:x.area*scale*scale,meanNormalB:physical(x.flux)/(x.area*scale*scale)})),
      net:physical(box.net),netContour:physical(box.netContour),unsigned:Math.abs(f)*box.unsigned,absoluteSamples:Math.abs(f)*box.absoluteSamples,closure:box.closure,faceGap:box.faceGap,I:d.I};
    if(!out.faces.every(x=>x.area>0&&[x.flux,x.contour,x.area,x.meanNormalB].every(Number.isFinite))||![out.net,out.netContour,out.unsigned,out.absoluteSamples,out.closure,out.faceGap].every(Number.isFinite))throw new RangeError('Magnetic box dimensional range exhausted');
    return out;
  }
  function inductionAt(disk,scale,phase,polarity=1,mode='rf'){
    if(!disk||disk.valid===false)return null;
    if(!Number.isFinite(scale)||scale<=0)throw Error('Invalid length mapping');
    const d=drive(phase,polarity,mode),f=C.mu/(4*Math.PI)*scale;
    const out={flux:f*d.I*disk.surface,minusFluxRate:-f*d.dI*disk.surface,emf:-f*d.dI*disk.contour,relativeGap:disk.relativeGap,I:d.I,dI:d.dI};
    if(![out.flux,out.minusFluxRate,out.emf].every(Number.isFinite)||(out.flux===0&&d.I!==0&&disk.surface!==0)||(out.minusFluxRate===0&&d.dI!==0&&disk.surface!==0)||(out.emf===0&&d.dI!==0&&disk.contour!==0))throw new RangeError('Induction dimensional range exhausted');
    return out;
  }
  function loop(radius,y,n){
    if(!Number.isFinite(radius)||radius<=0||!Number.isFinite(y)||!Number.isInteger(n)||n<3||n>16384)throw Error('Invalid reference loop');
    const p=i=>[radius*Math.cos(tau*i/n),y,-radius*Math.sin(tau*i/n)];
    return Array.from({length:n},(_,i)=>segment(p(i),p((i+1)%n)));
  }
  function loopAxis(radius,y,I=1){
    if(![radius,y,I].every(Number.isFinite)||radius<=0)throw Error('Invalid axial loop reference');
    if(I===0)return 0;
    const out=C.mu*I*radius*radius/(2*Math.pow(radius*radius+y*y,1.5));
    if(!Number.isFinite(out)||out===0)throw new RangeError('Axial loop numerical range exhausted');
    return out;
  }
  // Actual 3-D integral curve of normalized B, independent of RF amplitude.
  // RK4 with bounded arc length, stopping on excluded geometry or domain exit.
  function trace(seed,segments,{step=1,maxSteps=350,extent=165,exclude=winding.tube+1.5,sign=1}={}){
    if(!finitePoint(seed)||!Number.isFinite(step)||step<=0||!Number.isInteger(maxSteps)||maxSteps<0||maxSteps>4096||!Number.isFinite(extent)||extent<=0||!Number.isFinite(exclude)||exclude<=0||![-1,1].includes(sign))throw Error('Invalid field trace');
    const tangent=p=>{if(p.some(v=>Math.abs(v)>extent))return null;const g=geometry(p,segments,exclude),m=g?norm(g.B):0;return m>1e-12?mul(g.B,sign/m):null;};
    let p=seed.slice();const path=[];
    for(let i=0;i<maxSteps;i++){
      const a=tangent(p);if(!a)break;path.push(p);
      const b=tangent(add(p,mul(a,step/2)));if(!b)break;
      const c=tangent(add(p,mul(b,step/2)));if(!c)break;
      const d=tangent(add(p,mul(c,step)));if(!d)break;
      const next=add(p,mul(add(add(a,mul(b,2)),add(mul(c,2),d)),step/6));
      if(!tangent(next))break;p=next;
    }
    return path;
  }
  // Normalized quasineutral global population: g=neutral, p=ion=electron.
  // dg/dt=(1-g)/tauG-k*g*p; dp/dt=k*g*p-loss*p.
  // Exact subflows + symmetric splitting. No arbitrary density-to-glow mapping.
  function populationParams({k,loss,tauG}){
    if(![k,loss,tauG].every(Number.isFinite)||k<0||loss<=0||tauG<=0)throw Error('Invalid population reference');
    return {k,loss,tauG};
  }
  function populationStep(state,dt,{k,loss,tauG}){
    if(![state.g,state.p,dt,k,loss,tauG].every(Number.isFinite)||state.g<0||state.p<0||dt<0||k<0||loss<=0||tauG<=0)throw Error('Invalid population reference');
    let {g,p}=state;
    if(dt===0)return {g,p};
    const twiceTau=2*tauG,feedExponent=-(Number.isFinite(twiceTau)?dt/twiceTau:dt/tauG/2),feed=Math.exp(feedExponent),survive=Math.exp(-loss*dt/2);
    let replenished=1-feed;
    // The half-step source can be representable even when exp(-h) rounds to
    // one. Use expm1 throughout its cancellation neighborhood; retain the
    // existing arithmetic for ordinary lesson steps and their exact outputs.
    if(replenished<Math.sqrt(Number.EPSILON))replenished=-Math.expm1(feedExponent);
    g=g*feed+replenished;p*=survive;
    const total=g+p;
    if(!Number.isFinite(total))throw new RangeError('Population total numerical range exhausted');
    if(p>0&&g>0&&k>0){
      const rem=g*Math.exp(-k*total*dt), den=p+rem;
      // Exact conservative ionization flow, avoid subtractive neutral loss.
      g=total*(rem/den);p=total*(p/den);
    }
    g=g*feed+replenished;p*=survive;
    if(!Number.isFinite(g)||!Number.isFinite(p))throw new RangeError('Population numerical range exhausted');
    return {g,p};
  }
  function equilibrium({k,loss,tauG}){
    populationParams({k,loss,tauG});
    if(k<=loss)return {g:1,p:0};
    const g=loss/k;let p=(1-g)/(tauG*loss);
    if(!(p>0)||!Number.isFinite(p))p=(1-g)/tauG/loss;
    if(!(g>0&&g<1&&p>0)||!Number.isFinite(p))throw new RangeError('Population equilibrium numerical range exhausted');
    return {g,p};
  }
  function populationCurve(params,{duration=20,dt=.025,seed=.04}={}){
    populationParams(params);
    if(![duration,dt,seed].every(Number.isFinite)||!(duration>=0&&duration<=100&&dt>0&&dt<=1&&duration/dt<=20000&&seed>=0&&seed<=1))throw Error('Invalid population time range');
    let s={g:1,p:seed},t=0;const out=[{t,...s}];
    while(t<duration-1e-12){const h=Math.min(dt,duration-t);s=populationStep(s,h,params);t+=h;out.push({t,...s});}
    return out;
  }
  // Energy-aware global reference; NIST Ar I threshold, IDEALIZED step cross section.
  const IONIZATION_EV=15.7596119,PROBE_TIME_S=1e-4,ENERGY_HEATING_MAX=80;
  function thresholdRate(Te,kappa=6){
    if(!Number.isFinite(Te)||Te<0||!Number.isFinite(kappa)||kappa<0||kappa>8)throw Error('Invalid Maxwellian rate');
    if(Te===0||kappa===0)return 0;
    const x=IONIZATION_EV/Te;
    return x>700?0:kappa*Math.sqrt(Te/IONIZATION_EV)*(1+x)*Math.exp(-x);
  }
  function probeEnergyInput(g,scale,collision,mode){
    if(!g)return {status:'excluded',heating:null,rawEVPerS:null};
    if(!Number.isFinite(scale)||scale<=0)throw Error('Invalid length mapping');
    if(!finiteVector(g.B)||!finiteVector(g.A))throw Error('Invalid filament geometry');
    drive(0,1,mode);
    let rawEVPerS;
    try{
      // This one-way input uses A and the RF derivative amplitude only.
      // An unrelated dimensional B range cannot change scale-invariant heat.
      const peakE=mul(g.A,mode==='rf'?C.mu/(4*Math.PI)*C.current*tau*C.frequency:0);
      rawEVPerS=heating(peakE,collision)/C.e;
    }catch(error){
      if(!(error instanceof RangeError))throw error;
      return {status:'outside',heating:null,rawEVPerS:null};
    }
    if(!Number.isFinite(rawEVPerS))return {status:'outside',heating:null,rawEVPerS:null};
    const H=rawEVPerS*PROBE_TIME_S,ok=Number.isFinite(H)&&H<=ENERGY_HEATING_MAX;
    return {status:ok?'ok':'outside',heating:ok?H:null,rawEVPerS};
  }
  function energyParams({H=30,kappa=6,loss=.6,cooling=1.5}={}){
    if(![H,kappa,loss,cooling].every(Number.isFinite)||H<0||H>ENERGY_HEATING_MAX||kappa<0||kappa>8||loss<.25||loss>2||cooling<.5||cooling>4)throw Error('Energy reference outside domain');
    return {H,kappa,loss,cooling};
  }
  // g,p normalized to arbitrary n_ref; U=p*(3Te/2) eV per reference density.
  // dg=(1-g)/2-S; dp=S-loss*p; dU=Hp-Ei*S-(loss+cooling)U.
  // Ledger fluxes share the exact same time quadrature as the state.
  function energyRates(a,q){
    const [g,p,U]=a,Te=p>0?2*U/(3*p):0,k=thresholdRate(Te,q.kappa);
    const S=k*g*p,feed=(1-g)/2,wall=q.loss*p,absorb=q.H*p,cold=q.cooling*U,wallEnergy=q.loss*U;
    return {d:[feed-S,S-wall,absorb-IONIZATION_EV*S-cold-wallEnergy,feed,wall,absorb,S,cold,wallEnergy],
      Te:p>0?Te:null,k,S,wall,absorb,cold,wallEnergy,limit:Math.max(.5+k*p,q.loss,q.loss+q.cooling+(U>0?IONIZATION_EV*S/U:0))};
  }
  function energyEquilibrium(params){
    const q=energyParams(params),w=(q.H-IONIZATION_EV*q.loss)/(q.cooling+q.loss);
    if(w<=0)return null;
    const Te=2*w/3,k=thresholdRate(Te,q.kappa);
    if(k<=q.loss)return null;
    const g=q.loss/k,p=(1-g)/(2*q.loss);
    return {g,p,Te,U:p*w,k};
  }
  function energyCurve(params,{duration=20,dt=.01,seed=.04,Te0=3}={}){
    const q=energyParams(params);
    if(![duration,dt,seed,Te0].every(Number.isFinite)||duration<0||duration>100||dt<.0005||dt>.05||duration/dt>200000||seed<0||seed>.2||Te0<.5||Te0>10)throw Error('Invalid energy integration domain');
    const U0=1.5*seed*Te0;
    let a=[1,seed,U0,0,0,0,0,0,0],t=0,steps=0,retries=0,minState=Math.min(1,seed,U0),maxParticleResidual=0,maxEnergyResidual=0;
    const out=[];
    const push=()=>{
      const r=energyRates(a,q),[g,p,U,feed,wall,absorb,ion,cold,wallEnergy]=a;
      const particleResidual=g+p+wall-(1+seed+feed),energyResidual=U+IONIZATION_EV*ion+cold+wallEnergy-(U0+absorb);
      maxParticleResidual=Math.max(maxParticleResidual,Math.abs(particleResidual));maxEnergyResidual=Math.max(maxEnergyResidual,Math.abs(energyResidual));
      out.push({t,g,p,U,Te:r.Te,k:r.k,S:r.S,wallRate:r.wall,absorbRate:r.absorb,ionRateEV:IONIZATION_EV*r.S,coldRate:r.cold,wallEnergyRate:r.wallEnergy,feed,wall,absorb,ion,cold,wallEnergy,particleResidual,energyResidual});
    };
    push();
    // Positivity-limited SSPRK2: retry rather than clip. Exact 0.1 τ sample times.
    while(t<duration-1e-10){
      const target=Math.min(duration,out.length*.1);
      while(t<target-1e-12){
        const r=energyRates(a,q);let h=Math.min(dt,target-t,.8/r.limit),next=null;
        for(let retry=0;retry<32;retry++){
          const b=a.map((x,i)=>x+h*r.d[i]);
          if(b.slice(0,3).every(x=>Number.isFinite(x)&&x>=0)){
            const s=energyRates(b,q);
            if(h*s.limit<=.8){
              const c=a.map((x,i)=>(x+b[i]+h*s.d[i])*.5);
              if(c.every(Number.isFinite)&&c.slice(0,3).every(x=>x>=0)){next=c;break;}
            }
          }
          h*=.5;retries++;
        }
        if(!next||++steps>400000||h<1e-14)throw Error('Energy integration bound exhausted');
        a=next;t+=h;minState=Math.min(minState,a[0],a[1],a[2]);
      }
      t=target;push();
    }
    return {rows:out,steps,retries,minState,maxParticleResidual,maxEnergyResidual,equilibrium:energyEquilibrium(q),params:q};
  }
  // Independent, source-free, constant-D ambipolar slab.
  // x/L in [0,1], theta=D*t/L^2; density normalized to an arbitrary n_ref.
  // Cell-average initial condition from two analytic sine modes.
  // FV flux uses a half-cell to the zero-density absorbing faces.
  // Explicit Euler r<=1/4 is positive even in the boundary cells (1-3r).
  function slabDiffusion({cells=48,theta=.1,cfl=.24}={}){
    if(!Number.isInteger(cells)||cells<8||cells>128||!Number.isFinite(theta)||theta<0||theta>.5||!Number.isFinite(cfl)||cfl<=0||cfl>.25)throw Error('Invalid slab reference');
    const dx=1/cells,steps=theta===0?0:Math.ceil(theta/(cfl*dx*dx));
    if(!Number.isFinite(steps)||steps>100000)throw Error('Slab integration bound exhausted');
    const average=(i,k)=>(Math.cos(k*Math.PI*i*dx)-Math.cos(k*Math.PI*(i+1)*dx))/(k*Math.PI*dx);
    const modes=Array.from({length:cells},(_,i)=>[.75*average(i,1),.25*average(i,3)]);
    let u=Float64Array.from(modes,m=>m[0]+m[1]),v=new Float64Array(cells);
    const initial=Array.from(u),mass=a=>a.reduce((s,x)=>s+x,0)*dx,m0=mass(u);
    const dt=steps?theta/steps:0,r=dt/(dx*dx);
    let lostLeft=0,lostRight=0,minDensity=Math.min(...u),maxDensity=Math.max(...u);
    for(let step=0;step<steps;step++){
      lostLeft+=dt*2*u[0]/dx;lostRight+=dt*2*u[cells-1]/dx;
      v[0]=(1-3*r)*u[0]+r*u[1];v[cells-1]=(1-3*r)*u[cells-1]+r*u[cells-2];
      for(let i=1;i<cells-1;i++)v[i]=(1-2*r)*u[i]+r*(u[i-1]+u[i+1]);
      for(const value of v){minDensity=Math.min(minDensity,value);maxDensity=Math.max(maxDensity,value);}
      [u,v]=[v,u];
    }
    const e1=Math.exp(-Math.PI*Math.PI*theta),e3=Math.exp(-9*Math.PI*Math.PI*theta);
    const exact=modes.map(m=>m[0]*e1+m[1]*e3),final=Array.from(u),remaining=mass(final);
    const errorL1=dx*final.reduce((s,x,i)=>s+Math.abs(x-exact[i]),0);
    const analyticalMass=mass(exact);
    return {cells,theta,steps,dt,cfl:r,initial,final,exact,initialMass:m0,remaining,analyticalMass,lostLeft,lostRight,balanceResidual:remaining+lostLeft+lostRight-m0,errorL1,minDensity,maxDensity,
      wallFluxLeft:2*final[0]/dx,wallFluxRight:2*final[cells-1]/dx};
  }
  // Intersections of the actual discretized model current path with a section.
  // Not a solid-cylinder cut or an assertion about the physical return circuit.
  function sectionConductor(segments,basis,offset,windingCount){
    if(!Number.isFinite(offset)||!Number.isInteger(windingCount)||windingCount<0||windingCount>segments.length)throw Error('Invalid section conductor');
    const project=p=>[dot(p,basis.u),dot(p,basis.v)],out=[],eps=1e-8;
    for(let i=0;i<segments.length;i++){
      const s=segments[i],da=dot(s.a,basis.n)-offset,db=dot(s.b,basis.n)-offset,kind=i<windingCount?'winding':'return';
      if(Math.abs(da)<=eps&&Math.abs(db)<=eps){out.push({kind,line:[project(s.a),project(s.b)]});continue;}
      if(Math.abs(da)<=eps||Math.abs(db)<=eps||da*db<0){
        const f=Math.abs(da)<=eps?0:Math.abs(db)<=eps?1:da/(da-db);
        const p=project(add(s.a,mul(s.d,f)));
        if(!out.some(q=>q.kind===kind&&q.point&&Math.hypot(q.point[0]-p[0],q.point[1]-p[1])<1e-6))out.push({kind,point:p});
      }
    }
    return out;
  }
  // Ideal absorbing 1-D slab fundamental decay; not an inferred chamber loss.
  function slabLoss(D,L){
    if(!(Number.isFinite(D)&&D>0&&Number.isFinite(L)&&L>0))throw Error('Invalid slab');
    let out=D*(Math.PI/L)**2;
    if(!(out>0)||!Number.isFinite(out)){const root=Math.PI*Math.sqrt(D)/L;out=root*root;}
    if(!(out>0)||!Number.isFinite(out))throw new RangeError('Slab loss numerical range exhausted');
    return out;
  }
  // Separate steady, collisionless, planar ion sheath with Boltzmann electrons.
  // psi=(Vedge-V)/Te, xi=x/lambda_D, M=entry ion speed / Bohm speed.
  // Integrate first integral of Poisson with an explicitly nonzero edge field.
  function sheath({Te=2,ns=1e15,M=1,edgeField=.05,drop=null,steps=256}={}){
    if(![Te,ns,M,edgeField].every(Number.isFinite)||Te<=0||ns<=0||M<1||M>3||edgeField<=0||!Number.isInteger(steps)||steps<32||steps>4096)throw Error('Invalid sheath reference');
    const floating=Math.log(Math.sqrt(C.mi/(2*Math.PI*C.me))/M),wall=drop===null?floating:drop;
    if(!Number.isFinite(wall)||wall<=0||wall>12)throw Error('Invalid normalized sheath drop');
    const lambda=Math.sqrt(C.eps*Te/(C.e*ns)),cs=Math.sqrt(C.e*Te/C.mi);
    if(!Number.isFinite(lambda)||lambda<=0||!Number.isFinite(cs)||cs<=0||!Number.isFinite(edgeField*edgeField)||edgeField*edgeField===0)throw Error('Sheath dimensional range exhausted');
    const ionFlux=ns*M*cs,electronFlux=ns*Math.sqrt(C.e*Te/(2*Math.PI*C.me))*Math.exp(-wall);
    if(!Number.isFinite(ionFlux)||ionFlux<=0||!Number.isFinite(electronFlux)||electronFlux<=0)throw Error('Sheath dimensional range exhausted (wall flux)');
    const w=q=>{
      const ion=2*q/(Math.sqrt(1+2*q/(M*M))+1),electron=Math.expm1(-q),square=edgeField*edgeField+2*(ion+electron);
      // Near M=1, the O(q) terms cancel through O(q^2). With an extremely
      // small edge field, a positive physical first integral can be unresolved
      // in binary64. Reject that scale; never repair it by clipping the root.
      const resolution=8*Number.EPSILON*(edgeField*edgeField+2*(Math.abs(ion)+Math.abs(electron)));
      if(!Number.isFinite(square)||square<=resolution)throw Error('Sheath first-integral scale is numerically unresolved');
      return Math.sqrt(square);
    };
    const data=[];let xi=0;const h=wall/steps;
    if(!(h>0))throw Error('Sheath integration range exhausted (potential interval)');
    for(let i=0;i<=steps;i++){
      const psi=i*h;
      if(i>0){
        xi+=h*(1/w(psi-h)+4/w(psi-h/2)+1/w(psi))/6;
        if(!Number.isFinite(xi)||xi<=0)throw Error('Sheath integration range exhausted (normalized width)');
      }
      const speed=Math.sqrt(M*M+2*psi);
      data.push({xi,psi,ni:M/speed,ne:Math.exp(-psi),speed,field:w(psi),ionEV:Te*speed*speed/2});
    }
    const thickness=xi*lambda;
    if(!Number.isFinite(thickness)||thickness<=0)throw Error('Sheath dimensional range exhausted (profile width)');
    return {data,lambda,cs,floating,wall,ionFlux,electronFlux,thickness};
  }
  return Object.freeze({C,norm,dot,sub,add,mul,cross,segment,coil,geometry,geometryExact,probeConvergence,drive,fields,heating,sectionProjection,faradayIntegrals,diskFrame,diskClearance,orientedFaradayIntegrals,chordBoxDistance,magneticBoxFrame,magneticBoxIntegrals,magneticBoxAt,inductionAt,loop,loopAxis,trace,populationStep,populationCurve,equilibrium,IONIZATION_EV,PROBE_TIME_S,ENERGY_HEATING_MAX,thresholdRate,probeEnergyInput,energyCurve,energyEquilibrium,slabDiffusion,sectionConductor,slabLoss,sheath,exclude:winding.tube+1.5});
}
// plasma-reference-core:end
