// plasma-field-survey:start
// Bounded, exact numerical sample surveys. No interpolation across exclusions.
// Separate geometry keys deliberately omit drive, physical scale and contrast.
const SURVEY_OFFSETS=Object.freeze([-60,-45,-30,-15,0,15,30,45,60]);
function surveyOrientationKey(p){return [p.plane,p.plane==='horizontal'?0:p.angle].join('/');}
function surveyProfileKey(p){
  return JSON.stringify([surveyOrientationKey(p),p.profileAxis,p.profileAxis==='normal'?null:p.offset,p.profileAxis==='u'?null:p.probeU,p.profileAxis==='v'?null:p.probeV]);
}
function surveySample(point,t,segments,u=null,v=null){
  const R=PlasmaReference,g=R.geometry(point,segments,R.exclude);
  return {t,u,v,point,B:g?R.norm(g.B):null,A:g?R.norm(g.A):null};
}
function buildSurveyProfile(p,b,segments){
  const R=PlasmaReference,axis=p.profileAxis;
  if(!['u','v','normal'].includes(axis))throw Error('Invalid profile axis');
  const [min,max,step]=axis==='u'?[-135,135,15]:axis==='v'?[-90,90,15]:[-60,60,5],rows=[];
  for(let t=min;t<=max;t+=step){
    const u=axis==='u'?t:p.probeU,v=axis==='v'?t:p.probeV,offset=axis==='normal'?t:p.offset;
    const point=R.add(R.add(R.mul(b.u,u),R.mul(b.v,v)),R.mul(b.n,offset));
    rows.push(surveySample(point,t,segments,u,v));
  }
  return {rows,min,max,step,axis};
}
function buildSurveyAtlas(b,segments){
  const R=PlasmaReference,max={B:1e-30,A:1e-30},sections=[];
  for(const offset of SURVEY_OFFSETS){
    const rows=[];
    for(let v=-90;v<=90;v+=15)for(let u=-135;u<=135;u+=15){
      const point=R.add(R.add(R.mul(b.u,u),R.mul(b.v,v)),R.mul(b.n,offset)),s=surveySample(point,offset,segments,u,v);
      rows.push(s);if(s.B!==null){max.B=Math.max(max.B,s.B);max.A=Math.max(max.A,s.A);}
    }
    sections.push({offset,rows});
  }
  return {sections,max};
}
function surveySpec(p,max){
  const R=PlasmaReference,spec=scalarReferenceSpec({...p,scalarKind:p.profileKind},{max});
  if(!spec)return null;
  const rawPeak=spec.index===0?max.B:spec.index===1?max.A:max.A*max.A;
  return {...spec,factor:rawPeak>0?spec.gain/rawPeak:0};
}
function surveyValue(s,spec){
  if(s.B===null||s.A===null)return null;
  return spec.factor*(spec.index===0?s.B:spec.index===1?s.A:s.A*s.A);
}
function surveyStats(rows,spec){
  let valid=0,excluded=0,above=0,min=Infinity,max=0,sum=0;
  for(const s of rows){const q=surveyValue(s,spec);if(q===null){excluded++;continue;}valid++;min=Math.min(min,q);max=Math.max(max,q);sum+=q;if(spec.full>0&&q>spec.full*(1+1e-10))above++;}
  return {valid,excluded,above,min:valid?min:null,max:valid?max:null,mean:valid?sum/valid:null};
}
function surveyProfileSpec(p,data){
  const max={B:1e-30,A:1e-30};for(const s of data.rows)if(s.B!==null){max.B=Math.max(max.B,s.B);max.A=Math.max(max.A,s.A);}
  return surveySpec(p,max);
}
function surveyCursor(p){return p.profileAxis==='u'?p.probeU:p.profileAxis==='v'?p.probeV:p.offset;}
function surveySelect(p,t){
  if(!Number.isFinite(t))return false;
  const key=p.profileAxis==='u'?'probeU':p.profileAxis==='v'?'probeV':'offset',[lo,hi,step]=PHYSICAL_NUMBERS[key];
  p[key]=Math.max(lo,Math.min(hi,lo+Math.round((t-lo)/step)*step));return true;
}
function surveyCSV(p,profile,atlas=null){
  const spec=surveyProfileSpec(p,profile),a=atlas?surveySpec(p,atlas.max):null;
  const header=['study','quantity','unit','plane','angle_deg','drive','phase_deg','polarity','scale_mm_per_scene_unit','collision_per_s','profile_axis','section_offset_scene','coordinate_scene','u_scene','v_scene','x_mm','y_mm','z_mm','valid','value','reference_full_scale'];
  const lines=[header.join(',')],emit=(kind,s,sp,offset)=>lines.push([kind,p.profileKind,sp.unit.replaceAll(' ','_'),p.plane,p.plane==='horizontal'?0:p.angle,p.mode,p.phase,p.polarity,p.scale,p.collision*1e6,p.profileAxis,offset,s.t,s.u,s.v,...s.point.map(v=>v*p.scale),+(s.B!==null),surveyValue(s,sp)??'',sp.full].join(','));
  for(const s of profile.rows)emit('transect',s,spec,p.profileAxis==='normal'?s.t:p.offset);
  if(atlas)for(const section of atlas.sections)for(const s of section.rows)emit('atlas',s,a,section.offset);
  return lines.join('\r\n')+'\r\n';
}
// plasma-field-survey:end
