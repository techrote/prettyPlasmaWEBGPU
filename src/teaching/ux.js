// plasma-teaching-ux-core:start
// Session-only drafting does not alter gallery format or laboratory state.
function teachingDraftKey(step){
  if(!step)return '';
  return JSON.stringify([step.id,step.title,step.description,step.notes,TEACHING_KEYS.map(k=>step.layers[k]),teachingPose(step.orbit).map(x=>Math.round(x*1e9)/1e9),step.dimension,step.look,step.annotations.map(a=>[a.layer,a.text]),step.fieldStudy,Object.keys(physicalReferenceDefault('')).map(k=>step.physical[k])]);
}
function teachingSearchMatches(step,query){
  const hay=[step.id,step.title,step.description,step.notes].join(' ').toLocaleLowerCase();
  return String(query).trim().toLocaleLowerCase().split(/\s+/).filter(Boolean).every(s=>hay.includes(s));
}
function teachingMergeDrafts(gallery,drafts){
  return validateTeachingGallery({...gallery,steps:gallery.steps.map((s,index)=>{
    const d=drafts.get(s.id);
    if(d&&typeof d.title==='string'&&!d.title.trim())throw Error('Lesson '+(index+1)+' needs a title before saving');
    return d?{...d,id:s.id,title:d.title.trim()}:s;
  })});
}
// A session backup is distinct from a publishable gallery: incomplete draft
// titles are preserved, while every rendering parameter still passes validation.
const TEACHING_SESSION_SCHEMA='prettyplasma.teaching-session/1',TEACHING_SESSION_MAX_BYTES=TEACHING_FILE_LIMITS.session.bytes;
function validateTeachingSession(data){
  teachingRecord(data,['schema','gallery','drafts','selected'],'teaching session');
  if(data.schema!==TEACHING_SESSION_SCHEMA)throw Error('Unsupported teaching session schema');
  const gallery=validateTeachingGallery(data.gallery),ids=new Set(gallery.steps.map(s=>s.id));
  if(typeof data.selected!=='string'||!ids.has(data.selected))throw Error('Session selection is missing from its gallery');
  if(!Array.isArray(data.drafts)||data.drafts.length>gallery.steps.length)throw Error('Invalid session drafts');
  const seen=new Set(),drafts=data.drafts.map(draft=>{
    if(!draft||typeof draft!=='object'||Array.isArray(draft)||!ids.has(draft.id)||seen.has(draft.id))throw Error('Invalid or duplicate session draft');
    seen.add(draft.id);const title=teachingText(draft.title,96);
    const step=validateTeachingGallery({schema:data.gallery.schema,title:'Session draft',steps:[{...draft,title:title.trim()?title:'Untitled draft'}]}).steps[0];
    step.title=title;return step;
  });
  return {schema:TEACHING_SESSION_SCHEMA,gallery,drafts,selected:data.selected};
}
function teachingSessionText(data){
  return teachingFileText('session',JSON.stringify(validateTeachingSession(data)));
}
function teachingParseSession(text){
  return validateTeachingSession(JSON.parse(teachingFileText('session',text)));
}
const TEACHING_INSTRUMENTS=Object.freeze({
  field:{target:'physicalRefFieldControls',groups:['physicalRefFieldControls','physicalRefMaps','physicalRefTelemetry','physicalRefFieldNotes']},
  scalar:{target:'physicalRefScalarView',groups:['physicalRefFieldControls','physicalRefScalarView','physicalRefTelemetry']},
  survey:{target:'physicalRefSurveyView',groups:['physicalRefFieldControls','physicalRefSurveyView','physicalRefTelemetry']},
  faraday:{target:'physicalRefFaraday',groups:['physicalRefFieldControls','physicalRefFaraday','physicalRefTelemetry']},
  gauss:{target:'physicalRefGaussView',groups:['physicalRefFieldControls','physicalRefGaussView','physicalRefTelemetry']},
  energy:{target:'physicalRefEnergyView',groups:['physicalRefEnergyView']},
  population:{target:'physicalRefPopulationView',groups:['physicalRefTransport','physicalRefPopulationView']},
  slab:{target:'physicalRefSlabView',groups:['physicalRefTransport','physicalRefSlabView']},
  sheath:{target:'physicalRefSheathView',groups:['physicalRefSheathView']},
  layers:{target:'referenceLayerSettings',groups:['referenceLayerSettings']},
  equations:{target:'referenceEquations',groups:['referenceEquations']}
});
function teachingInstrumentActive(p,key){
  switch(key){
    case 'field':return !!(p.B||p.E||p.heat||p.trace);
    case 'scalar':return p.scalarKind!=='none';
    case 'survey':return p.profileKind!=='none';
    case 'faraday':return !!(p.B||p.E||p.trace||['B','E'].includes(p.scalarKind)||['B','E'].includes(p.profileKind)||p.worldFields&&p.worldFaraday);
    case 'gauss':return p.gauss;
    case 'energy':return p.energy;
    case 'population':return !!(p.neutral||p.electron||p.ion||p.production);
    case 'slab':return p.slab;
    case 'sheath':return !!(p.potential||p.sheath||p.impact);
    default:return key==='layers'||key==='equations';
  }
}
function teachingEnableInstrument(p,key){
  if(!Object.hasOwn(TEACHING_INSTRUMENTS,key))return false;
  p.enabled=true;
  if(teachingInstrumentActive(p,key))return true;
  switch(key){
    case 'field':case 'faraday':p.B=true;break;
    case 'scalar':p.scalarKind='B';break;
    case 'survey':p.profileKind='B';break;
    case 'gauss':p.gauss=true;break;
    case 'energy':p.energy=true;break;
    case 'population':p.neutral=true;p.electron=true;break;
    case 'slab':p.slab=true;break;
    case 'sheath':p.potential=true;p.sheath=true;break;
  }
  return true;
}
// plasma-teaching-ux-core:end
