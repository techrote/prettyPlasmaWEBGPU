// plasma-world-reference:start
// Bounded line-list geometry in actual chamber world coordinates. The field
// model remains the prescribed-current reference, not the legacy guide shader.
const WORLD_FIELD_MAX_VERTICES=8192,WORLD_CONTEXT_MAX_VERTICES=1024,WORLD_RENDER_MAX_VERTICES=WORLD_FIELD_MAX_VERTICES+WORLD_CONTEXT_MAX_VERTICES;
const WORLD_FARADAY_DISK=Object.freeze({radius:40,y:5});
const FARADAY_SWEEP_VALUES=Object.freeze({radius:Object.freeze([10,20,30,40,50,60,70,80,90,100,110]),height:Object.freeze([-60,-45,-30,-15,0,15,30,45,60]),tilt:Object.freeze([0,30,60,90,120,150,180])});
function faradayOptions(p){
  return {radius:p.faradayRadius,y:p.faradayY,tilt:p.faradayTilt,azimuth:p.faradayAzimuth,nt:p.faradayResolution==='refined'?128:64,nr:p.faradayResolution==='refined'?32:16};
}
function faradayStudyKey(p){return JSON.stringify(faradayOptions(p));}
function faradaySweepKey(p){
  const q=faradayOptions(p),axis=p.faradaySweep;
  delete q.nt;delete q.nr;delete q[axis==='height'?'y':axis];
  return JSON.stringify([axis,q]);
}
function buildFaradaySweep(p,segments){
  const axis=p.faradaySweep,values=FARADAY_SWEEP_VALUES[axis];if(!values)throw Error('Invalid Faraday sweep');
  const key=axis==='radius'?'radius':axis==='height'?'y':'tilt',options={...faradayOptions(p),nt:64,nr:16};
  return {axis,rows:values.map(t=>({t,disk:PlasmaReference.orientedFaradayIntegrals(segments,{...options,[key]:t})}))};
}
function faradaySweepCSV(p,data){
  const R=PlasmaReference,header='parameter,coordinate_scene_or_deg,radius_mm,height_mm,tilt_deg,azimuth_deg,drive,phase_deg,polarity,valid,exclusion,clearance_mm,flux_Wb,minus_flux_rate_V,emf_V,relative_gap,nt,nr';
  return [header,...data.rows.map(({t,disk:d})=>{const q=R.inductionAt(d,p.scale*.001,p.phase*Math.PI/180,p.polarity,p.mode);
    return [data.axis,t,d.radius*p.scale,d.y*p.scale,d.tilt,d.azimuth,p.mode,p.phase,p.polarity,+d.valid,d.reason??'',d.clearanceLower*p.scale,q?.flux??'',q?.minusFluxRate??'',q?.emf??'',q?.relativeGap??'',d.nt,d.nr].join(',');
  })].join('\r\n')+'\r\n';
}

function gaussBoxOptions(p,cells=Number(p.gaussResolution)){
  return {center:[p.gaussX,p.gaussY,p.gaussZ],half:[p.gaussH,p.gaussV,p.gaussH],cells};
}
function gaussBoxKey(p){const q=gaussBoxOptions(p);delete q.cells;return JSON.stringify(q);}
function gaussCSV(p,box){
  const q=PlasmaReference.magneticBoxAt(box,p.scale*.001,p.phase*Math.PI/180,p.polarity,p.mode);
  const header='face,valid,reason,center_x_mm,center_y_mm,center_z_mm,half_x_mm,half_y_mm,half_z_mm,cells,clearance_mm,drive,phase_deg,polarity,flux_Wb,A_circulation_Wb,mean_normal_B_T,geometry_closure_residual,geometry_face_residual';
  return [header,...box.faces.map((f,i)=>[f.id,+box.valid,box.reason??'',...box.center.map(v=>v*p.scale),...box.half.map(v=>v*p.scale),box.cells,f.clearance*p.scale,p.mode,p.phase,p.polarity,q?.faces[i].flux??'',q?.faces[i].contour??'',q?.faces[i].meanNormalB??'',q?.closure??'',q?.faceGap??''].join(','))].join('\r\n')+'\r\n';
}
function worldFieldKey(p,gridKey){
  const profile=p.profileGuide&&p.profileKind!=='none'?surveyProfileKey(p):null;
  return JSON.stringify([gridKey,p.B,p.E,p.trace,p.phase,p.polarity,p.mode,p.vectors,p.opacity,p.alphaB,p.alphaE,p.alphatrace,p.worldSection,p.worldProbe,p.worldFaraday,p.worldProbe?p.probeU:null,p.worldProbe?p.probeV:null,profile,p.worldFaraday?faradayStudyKey(p):null,p.gauss&&p.gaussWorld?[gaussBoxKey(p),p.gaussResolution]:null]);
}
function buildReferenceWorldVertices(p,grid,paths=[]){
  const R=PlasmaReference,rows=[],counts={B:0,E:0,trace:0},gain=R.drive(p.phase*Math.PI/180,p.polarity,p.mode);
  const Bgain=gain.I/R.C.current,Egain=-gain.dI/(2*Math.PI*R.C.frequency*R.C.current);
  const colors={B:[.15,1.3,2.5,p.opacity*p.alphaB],E:[2.8,1.15,.12,p.opacity*p.alphaE],trace:[.75,1.8,2.7,p.opacity*p.alphatrace]};
  const line=(a,b,kind)=>{
    const c=colors[kind];
    if(c[3]<=0||rows.length/7+2>WORLD_FIELD_MAX_VERTICES||![...a,...b,...c].every(Number.isFinite))return;
    rows.push(...a,...c,...b,...c);counts[kind]+=2;
  };
  const head=(tip,direction,len,kind)=>{
    const m=R.norm(direction);if(m<1e-12)return;
    const u=R.mul(direction,1/m);
    let v=R.cross(u,grid.b.n);if(R.norm(v)<.01)v=R.cross(u,Math.abs(u[0])<.8?[1,0,0]:[0,1,0]);
    v=R.mul(v,1/R.norm(v));
    const heel=R.sub(tip,R.mul(u,len));
    line(tip,R.add(heel,R.mul(v,len*.48)),kind);line(tip,R.sub(heel,R.mul(v,len*.48)),kind);
  };
  if(!p.enabled||!p.worldFields)return {vertices:new Float32Array(),counts};
  for(const s of grid.samples){
    if(!s.g||s.u%30!==0||s.v%30!==0)continue;
    for(const [kind,raw,g,peak] of [['B',s.g.B,Bgain,grid.max.B],['E',s.g.A,Egain,grid.max.A]]){
      if(!p[kind]||Math.abs(g)<1e-8)continue;
      const mag=R.norm(raw),fraction=Math.min(1,Math.abs(g)*mag/Math.max(peak,1e-30));
      if(fraction<.001||mag<1e-15)continue;
      const u=R.mul(raw,Math.sign(g)/mag),len=18*p.vectors*Math.sqrt(fraction);
      const a=R.sub(s.point,R.mul(u,len*.5)),b=R.add(s.point,R.mul(u,len*.5));
      line(a,b,kind);head(b,u,Math.min(4,len*.32),kind);
    }
  }
  if(p.trace&&Math.abs(Bgain)>1e-8){
    for(const path of paths){
      for(let i=1;i<path.length;i++)line(path[i-1],path[i],'trace');
      for(let i=16;i+2<path.length;i+=44)head(path[i],R.mul(R.sub(path[i+2],path[i-2]),Math.sign(Bgain)),3.4,'trace');
    }
  }
  return {vertices:new Float32Array(rows),counts};
}

// Context overlays do not consume the field-line budget or enter physical
// integration. The frame describes the actual sampled section, not a wall.
function buildReferenceWorldContext(p,grid,disk=null,profile=null,box=null){
  const R=PlasmaReference,rows=[],counts={section:0,probe:0,disk:0,normal:0,circulation:0,transect:0,gaussBox:0,gaussFlux:0};
  let marker='hidden',emfSign=0,diskStatus='hidden',boxStatus='hidden';
  if(!p.enabled||!p.worldFields)return {vertices:new Float32Array(),counts,marker,emfSign,diskStatus,boxStatus};
  const tint={section:[.35,.65,.85,.53],probe:[.2,2.3,.65,1],disk:[1.4,.7,2.3,.85],normal:[.65,1.35,1.7,.95],circulation:[2.8,1.15,.12,1]};
  const line=(a,b,k,c=tint[k])=>{
    if(rows.length/7+2>WORLD_CONTEXT_MAX_VERTICES||![...a,...b,...c].every(Number.isFinite))return;
    const color=[c[0],c[1],c[2],c[3]*p.opacity];
    rows.push(...a,...color,...b,...color);counts[k]+=2;
  };
  const at=(u,v)=>R.add(R.add(R.mul(grid.b.u,u),R.mul(grid.b.v,v)),R.mul(grid.b.n,p.offset));
  const arrow=(a,b,k,wing)=>{
    line(a,b,k);
    const delta=R.sub(b,a),m=R.norm(delta);if(m<1e-8)return;
    const u=R.mul(delta,1/m),n=R.norm(wing);if(n<1e-8)return;
    const w=R.mul(wing,1/n),len=Math.min(5,m*.4),heel=R.sub(b,R.mul(u,len));
    line(b,R.add(heel,R.mul(w,len*.45)),k);line(b,R.sub(heel,R.mul(w,len*.45)),k);
  };
  if(p.worldSection){
    const frame=[at(-135,-90),at(135,-90),at(135,90),at(-135,90)];
    for(let i=0;i<4;i++)line(frame[i],frame[(i+1)%4],'section');
    line(at(-135,0),at(135,0),'section');line(at(0,-90),at(0,90),'section');
    for(let u=-120;u<=120;u+=30){line(at(u,-90),at(u,-85),'section');line(at(u,90),at(u,85),'section');}
    for(let v=-60;v<=60;v+=30){line(at(-135,v),at(-130,v),'section');line(at(135,v),at(130,v),'section');}
  }
  if(p.worldProbe){
    const s=grid.samples.find(s=>s.u===p.probeU&&s.v===p.probeV);
    if(s){
      marker=s.g?'valid':'excluded';const color=s.g?tint.probe:[2.9,.15,.15,1],q=s.point;
      for(const axis of [grid.b.u,grid.b.v,grid.b.n])line(R.sub(q,R.mul(axis,4.5)),R.add(q,R.mul(axis,4.5)),'probe',color);
      const corners=[at(p.probeU-5,p.probeV-5),at(p.probeU+5,p.probeV-5),at(p.probeU+5,p.probeV+5),at(p.probeU-5,p.probeV+5)];
      for(let i=0;i<4;i++)line(corners[i],corners[(i+1)%4],'probe',color);
    }
  }
  if(p.profileGuide&&p.profileKind!=='none'&&profile){
    const axis=p.profileAxis==='u'?grid.b.u:p.profileAxis==='v'?grid.b.v:grid.b.n;
    const wing=p.profileAxis==='u'?grid.b.v:grid.b.u;
    const tintValid=[.5,1.8,1.2,.9],tintExcluded=[2.8,.18,.12,1];
    for(let i=0;i<profile.rows.length;i++){
      const s=profile.rows[i],valid=s.B!==null,c=valid?tintValid:tintExcluded,q=s.point;
      // Individual cross ticks at exact sampled points, no line through a
      // missing sample. Dashed-in-effect track is illustrative geometry.
      line(R.sub(q,R.mul(wing,2.2)),R.add(q,R.mul(wing,2.2)),'transect',c);
      if(!valid)line(R.sub(q,R.mul(axis,2.2)),R.add(q,R.mul(axis,2.2)),'transect',c);
      if(valid&&i>0&&profile.rows[i-1].B!==null){
        const a=profile.rows[i-1].point,d=R.sub(q,a);
        line(R.add(a,R.mul(d,.12)),R.add(a,R.mul(d,.88)),'transect',tintValid);
      }
    }
  }
  if(p.worldFaraday&&disk){
    // Backward-compatible legacy quadrature objects have the default +y frame.
    const frame=disk.center?disk:R.diskFrame({radius:disk.radius,y:disk.y}),r=frame.radius,o=frame.center;
    diskStatus=disk.valid===false?'excluded':'valid';
    if(diskStatus==='excluded')tint.disk=[2.8,.18,.12,.95];
    const radial=t=>R.add(R.mul(frame.u,Math.cos(t)),R.mul(frame.v,Math.sin(t)));
    const ring=t=>R.add(o,R.mul(radial(t),r)),tangent=t=>R.add(R.mul(frame.u,-Math.sin(t)),R.mul(frame.v,Math.cos(t)));
    for(let i=0;i<64;i++)line(ring(2*Math.PI*i/64),ring(2*Math.PI*(i+1)/64),'disk');
    line(ring(0),ring(Math.PI),'disk');line(ring(Math.PI/2),ring(3*Math.PI/2),'disk');
    arrow(o,R.add(o,R.mul(frame.n,24)),'normal',frame.u);
    const ref=ring(0);arrow(R.sub(ref,R.mul(tangent(0),6)),R.add(ref,R.mul(tangent(0),6)),'disk',frame.u);
    const q=R.inductionAt(disk,p.scale*.001,p.phase*Math.PI/180,p.polarity,p.mode);
    emfSign=q&&Math.abs(q.emf)>1e-12?Math.sign(q.emf):0;
    if(emfSign)for(const t of [Math.PI/2,Math.PI,3*Math.PI/2]){
      const pos=ring(t),dir=R.mul(tangent(t),emfSign);
      arrow(R.sub(pos,R.mul(dir,7)),R.add(pos,R.mul(dir,7)),'circulation',radial(t));
    }
  }
  if(p.gauss&&p.gaussWorld&&box){
    boxStatus=box.valid?'valid':'excluded';
    tint.gaussBox=box.valid?[.7,1.4,1.0,.85]:[2.8,.16,.10,1];
    const seen=new Set();
    for(const f of box.faces)for(let i=0;i<4;i++){
      const a=f.corners[i],b=f.corners[(i+1)%4],key=[a.join(','),b.join(',')].sort().join('/');
      if(!seen.has(key)){seen.add(key);line(a,b,'gaussBox');}
    }
    const q=R.magneticBoxAt(box,p.scale*.001,p.phase*Math.PI/180,p.polarity,p.mode);
    if(q&&Math.abs(q.I/R.C.current)>1e-8){
      // These arrows show relative face flux, not a physical amplitude. Reject
      // the floating-point cosine remainder at a nominal current zero before
      // normalizing, then use geometry so length mapping cannot change the
      // overlay without changing its deliberately scale-independent cache key.
      const peak=Math.max(1e-30,...box.faces.map(f=>Math.abs(f.flux)));
      for(let i=0;i<6;i++){
        const f=box.faces[i],value=f.flux*Math.sign(q.I),r=Math.abs(value)/peak;
        if(r<1e-4)continue;
        tint.gaussFlux=value>0?[.2,2.6,.65,1]:[2.3,.24,1.3,1];
        const len=6+18*Math.sqrt(r),n=R.mul(f.n,Math.sign(value));
        arrow(R.sub(f.center,R.mul(n,2)),R.add(f.center,R.mul(n,len)),'gaussFlux',f.u);
      }
    }
  }
  return {vertices:new Float32Array(rows),counts,marker,emfSign,diskStatus,boxStatus};
}
function referenceSectionCamera(p,orbit){
  return teachingPose(p.plane==='horizontal'?[0,1.34,orbit[2],p.offset]:[-p.angle*Math.PI/180,0,orbit[2],0]);
}
// plasma-world-reference:end
