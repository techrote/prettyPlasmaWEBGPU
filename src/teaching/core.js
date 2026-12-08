// plasma-teaching-core:start
// The gallery owns presentation data only; never serialize it as process state.
const TEACHING_SCHEMA='prettyplasma.gallery/11';
const TEACHING_V10_SCHEMA='prettyplasma.gallery/10';
const TEACHING_V9_SCHEMA='prettyplasma.gallery/9';
const TEACHING_V8_SCHEMA='prettyplasma.gallery/8';
const TEACHING_V7_SCHEMA='prettyplasma.gallery/7';
const TEACHING_V6_SCHEMA='prettyplasma.gallery/6';
const TEACHING_V5_SCHEMA='prettyplasma.gallery/5';
const TEACHING_V4_SCHEMA='prettyplasma.gallery/4';
const TEACHING_V3_SCHEMA='prettyplasma.gallery/3';
const TEACHING_V2_SCHEMA='prettyplasma.gallery/2';
const TEACHING_LEGACY_SCHEMA='prettyplasma.gallery/1';
const TEACHING_LIMIT=64;
// All bounded lesson text can expand to six ASCII bytes per UTF-16 code unit
// in JSON. These shared budgets also accommodate a complete working draft for
// each of the 64 saved lessons, without serializing thumbnail image caches.
const TEACHING_FILE_LIMITS=Object.freeze(Object.fromEntries([
  ['gallery',2,'Gallery'],['session',4,'Teaching session']
].map(([kind,mib,label])=>[kind,Object.freeze({bytes:mib*1048576,message:label+' exceeds '+mib+' MiB'})])));
function teachingCheckFileSize(kind,size){
  if(size>TEACHING_FILE_LIMITS[kind].bytes)throw Error(TEACHING_FILE_LIMITS[kind].message);
}
function teachingFileText(kind,text){
  if(typeof text!=='string')throw Error('Invalid '+kind+' file text');
  teachingCheckFileSize(kind,text.length);
  teachingCheckFileSize(kind,new TextEncoder().encode(text).length);
  return text;
}
const TEACHING_LAYERS=Object.freeze([
  ['base','Lower flange'],['chuck','Wafer chuck'],['top','Upper flange / fasteners'],
  ['showerhead','Showerhead'],['supports','Support bars'],['glass','Quartz envelope'],
  ['coil','ICP winding'],['field','Magnetic guide loops'],['gas','Gas flow'],
  ['neutral','Neutral tracers'],['ions','Ion tracers'],['electrons','Electron tracers'],['products','Etch-product tracers'],
  ['volume','Plasma volume'],['sheath','Sheath boundary'],['potential','Potential contours (3D)'],
  ['wafer','Wafer'],['etch','Etch relief (3D)'],['clouds','Artistic clouds (3D)'],['optics','Optical effects (3D)']
].map(x=>Object.freeze(x)));
const TEACHING_KEYS=Object.freeze(TEACHING_LAYERS.map(x=>x[0]));
const TEACHING_LOOKS=Object.freeze(['inherit','Chamber spectrum','Classic glow']);
let teachingPresentation=null;
let teachingCameraTransition=null;
const TEACHING_ANCHORS=Object.freeze({
  base:[78,-63,0,566,360],chuck:[42,-53,0,480,351],top:[88,60,0,600,95],showerhead:[38,54,0,470,120],supports:[97,0,0,630,230],glass:[95,-4,0,640,250],
  coil:[105,42,0,652,135],field:[119,40,0,687,145],gas:[42,32,0,460,155],neutral:[-35,9,0,235,222],ions:[42,-34,0,465,299],electrons:[-48,25,0,220,176],products:[-44,-39,0,230,310],volume:[0,8,0,360,225],sheath:[52,-45,0,510,330],potential:[-52,-43,0,210,328],wafer:[0,-49.4,0,360,347],etch:[35,-49.4,0,457,345]
});
function teachingDefaultAnnotations(step){
  const defaults={anatomy:['top','coil','wafer'],quartz:['glass','supports'],winding:['coil'],magnetic:['coil','field'],gas:['showerhead','gas'],electron:['electrons'],plasma:['volume'],sheath:['sheath','wafer'],ions:['ions'],etch:['wafer','etch'],complete:['coil','volume','wafer']};
  const preferred=Object.hasOwn(defaults,step.id)?defaults[step.id]:[];
  return preferred.filter(k=>step.layers[k]).map(layer=>({layer,text:TEACHING_LAYERS.find(x=>x[0]===layer)[1]}));
}
function teachingCameraPose(from,to,t){
  const q=Math.min(1,Math.max(0,t)),w=q*q*(3-2*q),tau=2*Math.PI;
  const delta=((to[0]-from[0]+Math.PI)%tau+tau)%tau-Math.PI;
  return q===1?to.slice():from.map((v,i)=>v+(i===0?delta:to[i]-v)*w);
}
function teachingCancelCamera(){teachingCameraTransition=null;}
function teachingAdvanceCamera(timestamp){
  if(!teachingCameraTransition||!teachingPresentation)return;
  const a=teachingCameraTransition,t=(timestamp-a.start)/a.duration;
  teachingPresentation.orbit=teachingCameraPose(a.from,a.to,t);
  if(t>=1)teachingCameraTransition=null;
}
function teachingProjectPoint(matrix,point){
  const [x,y,z]=point,at=i=>matrix[i]*x+matrix[i+4]*y+matrix[i+8]*z+matrix[i+12];
  const w=at(3);if(!(w>0))return null;
  const a=at(0)/w,b=at(1)/w,d=at(2)/w;
  return [a,b,d].every(Number.isFinite)&&Math.abs(a)<=1&&Math.abs(b)<=1&&d>=0&&d<=1?[(a+1)/2,(1-b)/2]:null;
}
function teachingMoveStep(steps,fromId,toId){
  const from=steps.findIndex(x=>x.id===fromId),to=steps.findIndex(x=>x.id===toId);
  if(from<0||to<0||from===to)return null;
  const next=steps.slice();next.splice(to,0,next.splice(from,1)[0]);return next;
}
function teachingMask(keys){return Object.fromEntries(TEACHING_KEYS.map(k=>[k,keys.includes(k)]));}
function teachingVisible(key,legacy=true){return teachingPresentation?teachingPresentation.layers[key]===true:legacy;}
function teachingOrbit(){return teachingPresentation?.orbit??sim.orbit;}
function teachingDimension(){return teachingPresentation?.dimension??sim.dimension;}
function teachingRecord(v,keys,label){
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))throw Error('Invalid '+label+' fields');
}
function teachingText(v,max,required=false){
  if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw Error('Invalid gallery text');
  return v;
}
const PHYSICAL_FLAGS=Object.freeze([['B','Magnetic B'],['E','Induced E'],['heat','Electron heating'],['trace','Integrated B paths'],['neutral','Neutral density'],['electron','Electron density'],['ion','Ion density'],['production','Ionization source'],['potential','Sheath potential'],['sheath','Sheath charge separation'],['impact','Ion energy at surface']]);
const PHYSICAL_KEYS=Object.freeze(PHYSICAL_FLAGS.map(x=>x[0]));
const PHYSICAL_NUMBERS=Object.freeze({
  phase:[0,360,1],angle:[0,165,15],offset:[-60,60,5],scale:[.5,2,.1],vectors:[.5,2,.1],opacity:[.1,1,.1],
  probeU:[-135,135,15],probeV:[-90,90,15],collision:[0,10,.5],rate:[0,4,.1],loss:[.25,2,.05],popTime:[0,20,.1],wallDrop:[0,8,.25],
  popSeed:[0,.2,.01],slabTheta:[0,.4,.01],slabWidth:[20,200,10],slabD:[.1,5,.1],sheathTe:[.5,8,.5],sheathLogN:[13,17,.25],sheathM:[1,2,.1],sheathEdge:[.025,.2,.025],
  energyH:[0,80,1],energyK:[0,8,.25],energyLoss:[.25,2,.05],energyCooling:[.5,4,.25],energySeed:[0,.2,.01],energyTe0:[.5,10,.5],energyTime:[0,20,.1],
  worldWidth:[1,4,.5],scalarOpacity:[.05,.9,.05],scalarBExp:[-8,-2,.25],scalarEExp:[-2,3,.25],scalarHeatExp:[0,9,.25],
  faradayRadius:[10,110,5],faradayY:[-60,60,5],faradayTilt:[0,180,15],faradayAzimuth:[0,345,15],
  gaussX:[-60,60,5],gaussY:[-60,60,5],gaussZ:[-60,60,5],gaussH:[10,110,5],gaussV:[10,90,5],
  ...Object.fromEntries(PHYSICAL_KEYS.map(k=>['alpha'+k,[0,1,.1]]))
});
const PHYSICAL_V4_FIELDS=Object.freeze(['sectionGeometry','slab','popSeed','slabTheta','slabWidth','slabD','sheathTe','sheathLogN','sheathM','sheathEdge','sheathPhysicalX']);
const PHYSICAL_V5_FIELDS=Object.freeze(['energy','energyUseProbe','energyH','energyK','energyLoss','energyCooling','energySeed','energyTe0','energyTime']);
const PHYSICAL_V6_FIELDS=Object.freeze(['worldFields']);
const PHYSICAL_V7_FIELDS=Object.freeze(['worldSection','worldProbe','worldFaraday','worldWidth']);
const PHYSICAL_V8_FIELDS=Object.freeze(['scalarKind','scalarScale','scalarLog','scalarOpacity','scalarBExp','scalarEExp','scalarHeatExp']);
const PHYSICAL_V9_FIELDS=Object.freeze(['profileKind','profileAxis','profileGuide','profileAtlas']);
const PHYSICAL_V10_FIELDS=Object.freeze(['faradayRadius','faradayY','faradayTilt','faradayAzimuth','faradayResolution','faradaySweep']);
const PHYSICAL_V11_FIELDS=Object.freeze(['gauss','gaussWorld','gaussX','gaussY','gaussZ','gaussH','gaussV','gaussResolution','gaussConvergence']);
function physicalReferenceDefault(id){
  const p={enabled:false,...Object.fromEntries(PHYSICAL_KEYS.map(k=>[k,false])),...Object.fromEntries(PHYSICAL_KEYS.map(k=>['alpha'+k,1])),phase:0,angle:0,offset:0,scale:1,vectors:1,opacity:.8,probeU:30,probeV:30,collision:1,rate:2,loss:1,popTime:10,wallDrop:0,polarity:1,mode:'rf',plane:'vertical',units:'SI',sectionGeometry:true,slab:false,popSeed:.04,slabTheta:.08,slabWidth:100,slabD:1,sheathTe:2,sheathLogN:15,sheathM:1,sheathEdge:.05,sheathPhysicalX:false,energy:false,energyUseProbe:false,energyH:30,energyK:6,energyLoss:.6,energyCooling:1.5,energySeed:.04,energyTe0:3,energyTime:10,worldFields:false,worldSection:false,worldProbe:false,worldFaraday:false,worldWidth:2.5,scalarKind:'none',scalarScale:'peak',scalarLog:false,scalarOpacity:.55,scalarBExp:-4,scalarEExp:1,scalarHeatExp:5,profileKind:'none',profileAxis:'normal',profileGuide:false,profileAtlas:false,faradayRadius:40,faradayY:5,faradayTilt:0,faradayAzimuth:0,faradayResolution:'standard',faradaySweep:'none',gauss:false,gaussWorld:false,gaussX:15,gaussY:10,gaussZ:0,gaussH:40,gaussV:35,gaussResolution:'16',gaussConvergence:false};
  const preset={
    magnetic:['B'], 'static-field':['B','trace'],'rf-cycle':['B','E'],'flux-evolution':['B','trace'],faraday:['B','E'],'electric-field':['E'],
    heating:['E','heat'],electron:['heat','production'],'population-balance':['neutral','electron','ion','production'],plasma:['neutral','electron','ion'],
    equilibrium:['neutral','electron','ion','production'],diffusion:['neutral','electron','ion'], 'plasma-potential':['potential','sheath'],
    sheath:['potential','sheath'],ions:['sheath','impact'],etch:['impact'],limitations:['B','E','neutral','ion','potential']
  };
  if(Object.hasOwn(preset,id)){
    p.enabled=true;for(const k of preset[id])p[k]=true;
    if(id==='static-field')p.mode='dc';
    if(['faraday','electric-field','heating','electron'].includes(id)){p.phase=90;p.plane='horizontal';p.offset=25;}
    if(id==='diffusion'){p.loss=1.8;p.slab=true;}
    if(id==='equilibrium')p.popTime=20;
    if(id==='electron')p.energy=true;
    if(['static-field','flux-evolution','faraday','electric-field','rf-cycle'].includes(id)){p.worldFields=true;p.worldSection=true;p.worldProbe=true;}
    if(id==='faraday')p.worldFaraday=true;
    if(id==='rf-cycle')p.scalarKind='B';
    if(id==='electric-field')p.scalarKind='E';
    if(id==='heating')p.scalarKind='heat';
    if(id==='flux-evolution'){p.profileKind='B';p.profileGuide=true;}
  }
  return p;
}
function validatePhysicalReference(value,version=11,id=''){
  const def=physicalReferenceDefault(id);
  if(version>=3&&version<=10){const omitted=[...(version===3?PHYSICAL_V4_FIELDS:[]),...(version<=4?PHYSICAL_V5_FIELDS:[]),...(version<=5?PHYSICAL_V6_FIELDS:[]),...(version<=6?PHYSICAL_V7_FIELDS:[]),...(version<=7?PHYSICAL_V8_FIELDS:[]),...(version<=8?PHYSICAL_V9_FIELDS:[]),...(version<=9?PHYSICAL_V10_FIELDS:[]),...PHYSICAL_V11_FIELDS];teachingRecord(value,Object.keys(def).filter(k=>!omitted.includes(k)),'legacy physical reference');value={...def,...value};}
  teachingRecord(value,Object.keys(def),'physical reference');
  for(const key of ['enabled','sectionGeometry','slab','sheathPhysicalX','energy','energyUseProbe','worldFields','worldSection','worldProbe','worldFaraday','scalarLog','profileGuide','profileAtlas','gauss','gaussWorld','gaussConvergence',...PHYSICAL_KEYS])if(typeof value[key]!=='boolean')throw Error('Invalid reference layer');
  const canonical={};
  for(const [key,[lo,hi,step]] of Object.entries(PHYSICAL_NUMBERS)){
    const v=value[key];if(!Number.isFinite(v)||v<lo-1e-9||v>hi+1e-9||Math.abs((v-lo)/step-Math.round((v-lo)/step))>1e-7)throw Error('Invalid reference '+key);
    // Tolerated JSON arithmetic noise must not become a negative model input
    // or a probe coordinate that misses every exact discrete grid sample.
    canonical[key]=Number(Math.max(lo,Math.min(hi,lo+Math.round((v-lo)/step)*step)).toFixed(12));
  }
  if(![-1,1].includes(value.polarity)||!['rf','dc','off'].includes(value.mode)||!['vertical','horizontal'].includes(value.plane)||!['SI','relative'].includes(value.units))throw Error('Invalid reference mode');
  if(!['none','B','E','heat'].includes(value.scalarKind)||!['peak','fixed'].includes(value.scalarScale))throw Error('Invalid scalar reference');
  if(!['none','B','E','heat'].includes(value.profileKind)||!['u','v','normal'].includes(value.profileAxis))throw Error('Invalid field profile');
  if(!['standard','refined'].includes(value.faradayResolution)||!['none','radius','height','tilt'].includes(value.faradaySweep))throw Error('Invalid Faraday experiment');
  if(!['16','32','64'].includes(value.gaussResolution))throw Error('Invalid magnetic box resolution');
  return Object.fromEntries(Object.keys(def).map(k=>[k,Object.hasOwn(canonical,k)?canonical[k]:value[k]]));
}

function validateTeachingGallery(data){
  teachingRecord(data,['schema','title','steps'],'gallery');
  const legacy=data.schema===TEACHING_LEGACY_SCHEMA;
  const v2=data.schema===TEACHING_V2_SCHEMA;
  const v3=data.schema===TEACHING_V3_SCHEMA;
  const v4=data.schema===TEACHING_V4_SCHEMA;
  const v5=data.schema===TEACHING_V5_SCHEMA;
  const v6=data.schema===TEACHING_V6_SCHEMA;
  const v7=data.schema===TEACHING_V7_SCHEMA;
  const v8=data.schema===TEACHING_V8_SCHEMA;
  const v9=data.schema===TEACHING_V9_SCHEMA;
  const v10=data.schema===TEACHING_V10_SCHEMA;
  if(!legacy&&!v2&&!v3&&!v4&&!v5&&!v6&&!v7&&!v8&&!v9&&!v10&&data.schema!==TEACHING_SCHEMA)throw Error('Unsupported gallery schema');
  if(!Array.isArray(data.steps)||data.steps.length<1||data.steps.length>TEACHING_LIMIT)throw Error('Gallery must have 1–64 steps');
  const ids=new Set();
  const steps=data.steps.map(step=>{
    const keys=['id','title','description','notes','layers','orbit','dimension','look'];
    teachingRecord(step,legacy?keys:v2?[...keys,'annotations','fieldStudy']:[...keys,'annotations','fieldStudy','physical'],'step');
    if(typeof step.id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(step.id)||ids.has(step.id))throw Error('Invalid or duplicate step ID');
    ids.add(step.id);
    teachingRecord(step.layers,TEACHING_KEYS,'layer');
    if(TEACHING_KEYS.some(k=>typeof step.layers[k]!=='boolean'))throw Error('Layer flags must be boolean');
    const o=step.orbit;
    if(!Array.isArray(o)||o.length!==4||!o.every(Number.isFinite)||Math.abs(o[0])>Math.PI*2+.01||Math.abs(o[1])>1.35||o[2]<64||o[2]>750||Math.abs(o[3])>180)throw Error('Invalid camera pose');
    if(!['2d','3d'].includes(step.dimension))throw Error('Unsupported gallery view');
    if(!TEACHING_LOOKS.includes(step.look))throw Error('Unsupported gallery look');
    const raw=legacy?teachingDefaultAnnotations(step):step.annotations,seen=new Set();
    if(!Array.isArray(raw)||raw.length>6)throw Error('At most six component annotations');
    const annotations=raw.map(a=>{teachingRecord(a,['layer','text'],'annotation');if(typeof a.layer!=='string'||!Object.hasOwn(TEACHING_ANCHORS,a.layer)||seen.has(a.layer))throw Error('Invalid or duplicate annotation component');seen.add(a.layer);return {layer:a.layer,text:teachingText(a.text,100,true)};});
    const fieldStudy=legacy?step.id==='magnetic':step.fieldStudy;
    if(typeof fieldStudy!=='boolean')throw Error('Invalid field study switch');
    return {id:step.id,title:teachingText(step.title,96,true),description:teachingText(step.description,1200),notes:teachingText(step.notes,1200),layers:teachingMask(TEACHING_KEYS.filter(k=>step.layers[k])),orbit:o.slice(),dimension:step.dimension,look:step.look,annotations,fieldStudy,physical:legacy||v2?physicalReferenceDefault(step.id):validatePhysicalReference(step.physical,v3?3:v4?4:v5?5:v6?6:v7?7:v8?8:v9?9:v10?10:11,step.id)};
  });
  return {schema:TEACHING_SCHEMA,title:teachingText(data.title,96,true),steps};
}
function teachingGalleryText(data){
  return teachingFileText('gallery',JSON.stringify(validateTeachingGallery(data),null,2));
}
function teachingParseGallery(text){
  return validateTeachingGallery(JSON.parse(teachingFileText('gallery',text)));
}
function teachingPose(orbit){
  const o=orbit.slice();o[0]=((o[0]%(2*Math.PI))+2*Math.PI)%(2*Math.PI);return o;
}
function teachingCopyStep(step){return {layers:{...step.layers},orbit:step.orbit.slice(),dimension:step.dimension,look:step.look,annotations:step.annotations.map(a=>({...a})),fieldStudy:step.fieldStudy,physical:{...step.physical}};}

/* @include src/teaching/ux.js */
function teachingNextId(gallery){
  const ids=new Set(gallery.steps.map(s=>s.id));let i=1;
  while(ids.has('step-'+i))i++;
  return 'step-'+i;
}
function seedTeachingGallery(){
  const anatomy=['base','chuck','top','showerhead','supports','glass','wafer','coil'];
  const defs=[
    ['anatomy','Chamber anatomy','The chamber holds a low-pressure gas. The wafer sits on the chuck below the source.',anatomy,'chamber'],
    ['quartz','Quartz and support structure','The dielectric envelope separates the external winding from the gas. Supports and flanges hold the chamber.', ['base','top','supports','glass'],'chamber'],
    ['winding','Continuous ICP winding','Follow the single copper helix between its two terminals. RF current generates an alternating magnetic field.', ['coil','glass'],'fields'],
    ['magnetic','Magnetic circulation','Small loops encircle the local conductor and larger loops surround the winding bundle. These are geometric teaching guides, not calculated magnetic field lines or induced electric-field lines.', ['coil','field'],'fields'],
    ['gas','Gas injection','Gas enters through the showerhead and moves towards the exhaust. The visible paths are illustrative, not CFD streamlines.', ['showerhead','glass','gas','neutral'],'chamber'],
    ['electron','Electrons and ionisation','Explore the energy-aware global reference: electron absorption, Maxwellian threshold-rate closure, pair production and energy losses. Use manual normalized heating or the one-way RF probe. Chamber tracers remain illustrative.', ['coil','field','neutral','electrons'],'plasma'],
    ['plasma','Bulk plasma','The glowing volume represents the discharge qualitatively. It is not a measured electron-density map.', ['glass','volume','electrons','ions','neutral'],'plasma'],
    ['sheath','Sheath and wafer bias','Near the wafer a sheath separates the plasma bulk from the surface. Bias can influence ion energy; the contours are qualitative.', ['wafer','chuck','sheath','potential','ions'],'sheath'],
    ['ions','Ion transport','Ions can accelerate through the sheath towards the wafer. Orange traces represent illustrative ions, not resolved individual trajectories.', ['wafer','ions','sheath'],'particles'],
    ['etch','Wafer interaction and etching','Ion bombardment and reactive species can modify the surface. Etch relief is exaggerated; the current model is not a predictive fabrication recipe.', ['wafer','etch','ions','products','sheath'],'wafer'],
    ['complete','Complete reactor','Combine the hardware, gas, plasma, sheath and surface. Optical effects are separate from physical quantities.',TEACHING_KEYS,'chamber']
  ];
  // Preserve the original first four lessons and all eleven stable IDs.
  defs.splice(4,0,
    ['static-field','Static magnetic field','A prescribed steady current creates a magnetic field. The cyan paths are 3-D integrations of B, projected into the section; the original guide loops are separately selectable.',['coil','glass'],'fields'],
    ['rf-cycle','RF current and phase','Scrub the slowed reference phase. Current and B follow cos(phase); the inductive E component follows sin(phase). The model drive is separate from the laboratory RF switch.',['coil','glass'],'fields'],
    ['flux-evolution','Changing magnetic flux','Magnetic field changes direction across the RF cycle. Compare integrated field paths at nonzero current with vector glyphs and their magnitude. A short coil is not a long ideal solenoid.',['coil'],'fields'],
    ['faraday','Faraday induction','Changing magnetic flux induces electric circulation. At a current extremum the inductive E is zero; near a zero crossing it peaks. Inspect both sections, the phase graph and the Faraday integral witness.',['coil','glass'],'fields'],
    ['electric-field','Induced electric field','The horizontal cut reveals an azimuthal component. E is not B and is not a particle trajectory. The field omits electrostatic boundary effects and plasma loading.',['coil','glass'],'fields'],
    ['heating','Electron energy absorption','A collisional harmonic Drude reference estimates cycle-average absorbed energy per electron. It assumes an unmagnetized electron response and fixed collision frequency; this is not ionization or plasma density.',['coil','electrons'],'plasma']);
  const after=(id,row)=>defs.splice(defs.findIndex(d=>d[0]===id)+1,0,row);
  after('electron',['population-balance','Neutral and charged-particle balance','A normalized global model counts neutrals, electrons and ions. Ionization converts one neutral to one pair; paired wall loss preserves quasineutrality. The effective ionization coefficient is not inferred from the heating reference.',['neutral','electrons','ions'],'particles']);
  after('plasma',['equilibrium','Formation and equilibrium','Compare the integrated densities with their analytical equilibrium. A seed grows only if ionization exceeds losses at the reservoir density; no seed is created by this model.',['neutral','electrons','ions','volume'],'plasma']);
  after('equilibrium',['diffusion','Ambipolar transport and loss','Increase paired loss to explore extinction. Independently solve the source-free absorbing slab with finite-volume diffusion, compare its spatial profile against two analytical sine modes, and inspect wall losses. Neither model is a local chamber solution.',['glass','neutral','ions','electrons'],'particles']);
  after('diffusion',['plasma-potential','Plasma potential relative to a wall','A floating surface balances incoming ion and electron flux. The sheath reference takes its edge potential as zero. Vary the reference electron temperature, edge density and entry Mach number; inspect the change in physical width and floating drop.',['wafer','chuck','potential'],'sheath']);
  after('etch',['limitations','What is calculated and what is illustrative','The vacuum current reference, constant-rate balance, absorbing slab and planar sheath are independent. The energy-aware global model optionally receives prescribed heating from the vacuum probe, without feedback. Chamber loading, chemistry, RF bias, local transport and wafer reaction yield are unsolved. Optical layers and tracers are illustrations.',['coil','wafer','glass'],'chamber']);
  return validateTeachingGallery({schema:TEACHING_LEGACY_SCHEMA,title:'Plasma fundamentals',steps:defs.map(([id,title,description,keys,pose])=>({id,title,description,notes:'',layers:teachingMask(keys),orbit:teachingPose(viewPoses[pose]),dimension:'3d',look:'inherit'}))});
}
// plasma-teaching-core:end
