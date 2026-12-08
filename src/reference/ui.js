// plasma-reference-ui:start
// Presentation-only CPU Canvas instrumentation; never writes sim, GPU state or process config.
const PHYSICAL_RANGE_LABELS={gaussX:'Box centre x (scene units)',gaussY:'Box centre y (scene units)',gaussZ:'Box centre z (scene units)',gaussH:'Horizontal half width (scene units)',gaussV:'Vertical half height (scene units)',faradayRadius:'Disk radius (scene units)',faradayY:'Disk centre y (scene units)',faradayTilt:'Normal tilt from +y (deg)',faradayAzimuth:'Normal azimuth (deg)',scalarOpacity:'3D sample opacity',scalarBExp:'log₁₀ full scale (T)',scalarEExp:'log₁₀ full scale (V/m)',scalarHeatExp:'log₁₀ full scale (eV/s per electron)',worldWidth:'3D line width (render px)',energyH:'Manual heating (eV/τ per electron)',energyK:'Idealized rate scale κ',energyLoss:'Paired loss ℓ (per τ)',energyCooling:'Thermal cooling γ (per τ)',energySeed:'Initial charged seed',energyTe0:'Initial electron temperature (eV)',energyTime:'Energy-model time τ',popSeed:'Initial charged seed',slabTheta:'Diffusion time θ',slabWidth:'Illustrative slab width (mm)',slabD:'Illustrative Dₐ (m²/s)',sheathTe:'Electron temperature (eV)',sheathLogN:'log₁₀ edge density (m⁻³)',sheathM:'Entry Mach number',sheathEdge:'Edge field (normalized)',phase:'RF phase (deg)',angle:'Vertical azimuth (deg)',offset:'Plane offset (scene units)',scale:'Length mapping (mm/unit)',vectors:'Vector scale',opacity:'Map opacity',probeU:'Probe u',probeV:'Probe v',collision:'Collision ν (million/s)',rate:'Ionization k (normalized)',loss:'Paired loss ℓ (normalized)',popTime:'Normalized time',wallDrop:'Wall drop / Te (0=floating)'};
const referenceInputs=new Map(),referenceValues=new Map();
let referenceSelection=null;
let referenceGrid=null,referenceTrace=null,referencePop=null,referenceSheath=null,referenceSlab=null,referenceEnergy=null,referenceEnergyDrawKey=null,referenceEnergyBuilds=0,referenceTimer=null;
let referenceBuilds=0,referenceGeometryMs=0,referenceTraceMs=0;
const R=PlasmaReference,refColor={B:'#7cdbff',E:'#ffc46a',heat:'#f08fdb',neutral:'#a9ddb2',electron:'#8bd9ff',ion:'#ffb76c',production:'#f08fdb',potential:'#f4dca5',impact:'#ffb76c'};
let referenceSegments=null,referenceDisk=null,referenceDiskKey=null,referenceFaradayBuilds=0,referencePhaseCurves=null,referenceScalarDrawKey=null;
let referenceDiskSweep=null,referenceDiskSweepBuilds=0,referenceDiskSweepDrawKey=null;
let referenceGauss=null,referenceGaussBuilds=0,referenceGaussDrawKey=null;
let referenceSurvey=null,referenceAtlas=null,referenceSurveyBuilds=0,referenceAtlasBuilds=0,referenceSurveyDrawKey=null,referenceAtlasDrawKey=null;
let referenceConvergence=null,referenceConvergenceDrawKey=null,referenceConvergenceBuilds=0;
// Six bounded independent charts retain their bitmap until a plotted input or
// intrinsic Canvas size changes. CSS resizing and visibility preserve pixels.
const referencePlotDrawKeys=new Map();
function referenceCachedPlot(id,dependencies,paint){
  const canvas=teachEl(id),key=JSON.stringify([dependencies,canvas.width,canvas.height]);
  if(referencePlotDrawKeys.get(id)===key)return;
  paint();referencePlotDrawKeys.set(id,key);
}
const REFERENCE_EXPORT_NAMES=Object.freeze({population:'Population',slab:'Slab',sheath:'Sheath',energy:'Energy'});
const referenceExportStatusKeys=new Map();
function referenceTrajectoryStatusKey(kind,p){
  if(!p?.enabled)return null;
  if(kind==='population')return p.neutral||p.electron||p.ion||p.production?JSON.stringify([p.rate,p.loss,p.popSeed,p.popTime]):null;
  if(kind==='slab')return p.slab?JSON.stringify([p.slabTheta,p.slabWidth,p.slabD]):null;
  if(kind==='sheath')return p.potential||p.sheath||p.impact?JSON.stringify([p.wallDrop,p.sheathTe,p.sheathLogN,p.sheathM,p.sheathEdge]):null;
  if(kind==='energy')return p.energy?JSON.stringify([p.energyK,p.energyLoss,p.energyCooling,p.energySeed,p.energyTe0,p.energyTime,p.energyUseProbe,
    p.energyUseProbe?[...referenceConvergencePoint(p),p.scale,p.collision,p.mode]:p.energyH]):null;
  return null;
}
function referenceTrajectoryPacket(kind,metadata,headings,rows){
  const cell=value=>{
    if(value===null)return '';
    if(typeof value==='number'){if(!Number.isFinite(value))throw Error('Nonfinite reference export value');return String(value);}
    if(typeof value==='boolean')return value?'1':'0';
    if(typeof value!=='string')throw Error('Missing reference export value');
    return '"'+value.replaceAll('"','""')+'"';
  };
  const prefix=Object.values(metadata).map(cell),columns=[...Object.keys(metadata),...headings];
  const lines=[columns.join(',')];
  for(const row of rows){
    if(row.length!==headings.length)throw Error('Incomplete reference export row');
    lines.push([...prefix,...row.map(cell)].join(','));
  }
  return {filename:'plasma-reference-'+kind+'.csv',rows:rows.length,csv:lines.join('\r\n')+'\r\n'};
}
// Explicit downloads only: reuse the displayed model cache, never integrate a
// hidden trajectory. Current keys and probe validity protect retained old data.
function referenceTrajectoryExport(kind,p=teachingPresentation?.physical){
  if(!p?.enabled)return null;
  const packet=(metadata,headings,rows)=>referenceTrajectoryPacket(kind,metadata,headings,rows);
  if(kind==='population'){
    if(!(p.neutral||p.electron||p.ion||p.production)||referencePop?.key!==[p.rate,p.loss,p.popSeed].join('/'))return null;
    return packet({reference_model:'normalized-particle-balance/1',limitations:'arbitrary density and time; teaching coefficients; no reactor coupling',
      ionization_k_normalized:p.rate,paired_loss_per_tau:p.loss,reservoir_relaxation_tau:2,initial_pairs_over_nref:p.popSeed,selected_time_tau:p.popTime},
    ['time_tau','neutral_n_over_nref','electron_n_over_nref','ion_n_over_nref','pair_source_over_nref_per_tau','pair_loss_over_nref_per_tau','neutral_feed_over_nref_per_tau'],
    referencePop.rows.map(r=>[r.t,r.g,r.p,r.p,p.rate*r.g*r.p,p.loss*r.p,(1-r.g)/2]));
  }
  if(kind==='slab'){
    if(!p.slab||referenceSlab?.key!==p.slabTheta)return null;
    const s=referenceSlab.data,L=p.slabWidth*.001,time=p.slabTheta*L*L/p.slabD;
    return packet({reference_model:'absorbing-ambipolar-slab/1',limitations:'arbitrary density; prescribed constant diffusivity; independent source-free slab',
      theta:p.slabTheta,illustrative_time_s:time,width_m:L,diffusivity_m2_per_s:p.slabD,cells:s.cells,integration_steps:s.steps,
      initial_inventory_over_nref_L:s.initialMass,remaining_inventory_over_nref_L:s.remaining,left_absorbed_over_nref_L:s.lostLeft,right_absorbed_over_nref_L:s.lostRight,
      inventory_balance_residual:s.balanceResidual,density_error_L1:s.errorL1},
    ['cell_index','cell_left_X','cell_right_X','cell_center_X','cell_center_m','initial_n_over_nref','numerical_n_over_nref','analytical_n_over_nref'],
    s.final.map((value,i)=>[i,i/s.cells,(i+1)/s.cells,(i+.5)/s.cells,(i+.5)*L/s.cells,s.initial[i],value,s.exact[i]]));
  }
  if(kind==='sheath'){
    if(!(p.potential||p.sheath||p.impact)||referenceSheath?.key!==[p.wallDrop,p.sheathTe,p.sheathLogN,p.sheathM,p.sheathEdge].join('/'))return null;
    const s=referenceSheath.data,ns=10**p.sheathLogN;
    return packet({reference_model:'collisionless-planar-sheath/1',limitations:'cold Ar+; Boltzmann electrons; no RF collisions emission or reactor coupling',coordinate_direction:'edge_to_wall',
      electron_temperature_eV:p.sheathTe,edge_density_per_m3:ns,entry_Mach:p.sheathM,edge_field_normalized:p.sheathEdge,
      wall_mode:p.wallDrop===0?'floating':'prescribed',wall_drop_over_Te:s.wall,floating_drop_over_Te:s.floating,Debye_length_m:s.lambda,width_m:s.thickness,
      ion_flux_per_m2_per_s:s.ionFlux,electron_flux_per_m2_per_s:s.electronFlux,wall_conventional_current_A_per_m2:R.C.e*(s.ionFlux-s.electronFlux)},
    ['distance_Debye_lengths','distance_m','psi','potential_relative_to_edge_V','ion_n_over_ns','electron_n_over_ns','ion_density_per_m3','electron_density_per_m3',
      'charge_density_C_per_m3','ion_speed_m_per_s','electric_field_edge_to_wall_V_per_m','ion_kinetic_energy_eV'],
    s.data.map(r=>[r.xi,r.xi*s.lambda,r.psi,-p.sheathTe*r.psi,r.ni,r.ne,r.ni*ns,r.ne*ns,R.C.e*ns*(r.ni-r.ne),r.speed*s.cs,p.sheathTe*r.field/s.lambda,r.ionEV]));
  }
  if(kind==='energy'){
    if(!p.energy)return null;
    let H=p.energyH,probe=null,point=null;
    if(p.energyUseProbe){
      const key=[p.plane,p.plane==='horizontal'?0:p.angle,p.offset].join('/');
      if(referenceGrid?.key!==key)return null;
      const sample=referenceGrid.samples.find(s=>s.u===p.probeU&&s.v===p.probeV);
      probe=R.probeEnergyInput(sample?.g,p.scale*.001,p.collision*1e6,p.mode);
      if(probe.status!=='ok')return null;
      H=probe.heating;point=sample.point;
    }
    if(referenceEnergy?.key!==JSON.stringify([H,p.energyK,p.energyLoss,p.energyCooling,p.energySeed,p.energyTe0]))return null;
    const s=referenceEnergy.data;
    return packet({reference_model:'normalized-electron-energy-balance/1',limitations:'arbitrary reference density; idealized threshold rate; uncalibrated losses and cooling; no reactor coupling',
      input_source:probe?'one-way-RF-probe':'manual',heating_eV_per_electron_per_tau:H,rate_prefactor_normalized:p.energyK,paired_loss_per_tau:p.energyLoss,cooling_per_tau:p.energyCooling,
      initial_pairs_over_nref:p.energySeed,initial_electron_temperature_eV:p.energyTe0,ionization_threshold_eV:R.IONIZATION_EV,selected_time_tau:p.energyTime,
      illustrative_seconds_per_tau:probe?R.PROBE_TIME_S:null,probe_absorption_eV_per_electron_per_s:probe?probe.rawEVPerS:null,
      probe_x_scene:point?.[0]??null,probe_y_scene:point?.[1]??null,probe_z_scene:point?.[2]??null,length_m_per_scene_unit:probe?p.scale*.001:null,
      reference_current_peak_A:probe?R.C.current:null,reference_frequency_Hz:probe?R.C.frequency:null,drive_mode:probe?p.mode:null,collision_per_s:probe?p.collision*1e6:null},
    ['time_tau','illustrative_time_s','neutral_n_over_nref','pair_n_over_nref','electron_energy_eV_per_reference_particle','electron_temperature_eV','ionization_k_normalized',
      'pair_source_over_nref_per_tau','pair_loss_over_nref_per_tau','absorbed_eV_per_reference_particle_per_tau','threshold_eV_per_reference_particle_per_tau',
      'cooling_eV_per_reference_particle_per_tau','wall_energy_eV_per_reference_particle_per_tau','neutral_feed_integral_over_nref','wall_pairs_integral_over_nref',
      'absorbed_eV_per_reference_particle','ionized_pairs_integral_over_nref','cooling_eV_per_reference_particle','wall_energy_eV_per_reference_particle',
      'particle_balance_residual','energy_balance_residual_eV_per_reference_particle'],
    s.rows.map(r=>[r.t,probe?r.t*R.PROBE_TIME_S:null,r.g,r.p,r.U,r.Te,r.k,r.S,r.wallRate,r.absorbRate,r.ionRateEV,r.coldRate,r.wallEnergyRate,
      r.feed,r.wall,r.absorb,r.ion,r.cold,r.wallEnergy,r.particleResidual,r.energyResidual]));
  }
  return null;
}
function referenceTrajectoryDownload(kind){
  const name=REFERENCE_EXPORT_NAMES[kind];if(!name)return;
  const status=teachEl('physicalRef'+name+'ExportStatus');
  try{
    const result=referenceTrajectoryExport(kind);
    if(!result){teachEl('physicalRef'+name+'Export').disabled=true;status.textContent='Current reference data unavailable; select valid inputs.';return;}
    const url=URL.createObjectURL(new Blob([result.csv],{type:'text/csv;charset=utf-8'}));
    try{const link=document.createElement('a');link.href=url;link.download=result.filename;link.click();}
    finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
    status.textContent=result.rows+' reference samples prepared · CSV download requested.';
  }catch(error){status.textContent='Reference export unavailable: '+error.message;}
}
function referenceBasis(p){
  if(p.plane==='horizontal')return {u:[1,0,0],v:[0,0,1],n:[0,1,0],viewN:[0,-1,0]};
  const a=p.angle*Math.PI/180,n=[-Math.sin(a),0,Math.cos(a)];return {u:[Math.cos(a),0,Math.sin(a)],v:[0,1,0],n,viewN:n};
}
function referencePoint(b,u,v,offset){return R.add(R.add(R.mul(b.u,u),R.mul(b.v,v)),R.mul(b.n,offset));}
function referenceConvergencePoint(p){return referencePoint(referenceBasis(p),p.probeU,p.probeV,p.offset);}
function referenceConvergenceCSV(study,scale){
  if(!Number.isFinite(scale)||scale<=0)throw Error('Invalid probe study scale');
  const rows=['method,winding_chords_per_turn,total_chords,x_scene,y_scene,z_scene,length_m_per_unit,current_peak_A,frequency_Hz,valid,Bx_peak_T,By_peak_T,Bz_peak_T,Ex_peak_V_per_m,Ey_peak_V_per_m,Ez_peak_V_per_m,B_peak_T,E_peak_V_per_m'];
  for(const row of study.rows){
    const f=R.fields(row.g,scale,0,1,'rf');
    rows.push([row.method,row.perTurn,row.segments,...study.point,scale,R.C.current,R.C.frequency,f?1:0,...(f?[...f.peakB,...f.peakE,R.norm(f.peakB),R.norm(f.peakE)]:Array(8).fill(''))].join(','));
  }
  return rows.join('\r\n')+'\r\n';
}
function referenceConvergenceRender(p){
  const key=referenceConvergencePoint(p).join('/'),current=referenceConvergence?.key===key;
  const drawKey=[key,p.scale,referenceConvergenceBuilds,current].join('|');
  if(referenceConvergenceDrawKey===drawKey)return;referenceConvergenceDrawKey=drawKey;
  teachEl('physicalRefConvergenceExport').disabled=!current;refShow('physicalRefConvergenceTable',current);
  teachEl('physicalRefConvergenceRun').textContent=current?'Recompute probe study':'Compute probe study';
  if(!current){
    teachEl('physicalRefConvergenceStatus').textContent=referenceConvergence?'Probe changed; compute a study for this point.':'No study computed.';
    teachEl('physicalRefConvergenceRows').innerHTML='';teachEl('physicalRefConvergenceReadout').textContent='';return;
  }
  const {study,ms}=referenceConvergence,scale=p.scale*.001,fmt=x=>x.toExponential(4),factorB=1e-7*R.C.current/scale,factorE=1e-7*R.C.current*2*Math.PI*R.C.frequency;
  teachEl('physicalRefConvergenceStatus').textContent='World point ('+study.point.map(x=>x.toFixed(3)).join(', ')+') scene units · '+p.scale+' mm/unit · last computation '+ms.toFixed(2)+' ms. Cached across phase changes.';
  teachEl('physicalRefConvergenceRows').innerHTML=study.rows.map(row=>{
    const name=(row.method==='midpoint'?'Displayed midpoint':'Exact chord')+' · '+row.perTurn+'/turn';
    return '<tr><th scope="row">'+name+'</th><td>'+row.segments+'</td><td>'+(row.g?fmt(R.norm(row.g.B)*factorB):'Excluded')+'</td><td>'+(row.g?fmt(R.norm(row.g.A)*factorE):'Excluded')+'</td></tr>';
  }).join('');
  const lines=['Vector difference magnitudes; relative gap uses the finer result:'];
  for(const [label,gap] of [['Midpoint → exact, same 384 winding chords',study.chordGap],['Exact 384 → 768 winding chords',study.refinementGaps[0]],['Exact 768 → 1536 winding chords',study.refinementGaps[1]]]){
    if(!gap){lines.push(label+': conductor-excluded comparison');continue;}
    const relative=x=>x===null?'undefined at zero reference':(x*100).toExponential(3)+'%';
    lines.push(label+':','ΔB = '+fmt(gap.B.absolute*factorB)+' T · '+relative(gap.B.relative),'ΔE_ind = '+fmt(gap.A.absolute*factorE)+' V/m · '+relative(gap.A.relative));
  }
  teachEl('physicalRefConvergenceReadout').textContent=lines.join('\n');
}
function referenceConvergenceCompute(){
  const p=teachingPresentation?.physical;if(!p?.enabled)return;
  const point=referenceConvergencePoint(p),start=performance.now();
  try{
    const study=R.probeConvergence(point);referenceConvergence={key:point.join('/'),study,ms:performance.now()-start};referenceConvergenceBuilds++;
    referenceConvergenceRender(p);
  }catch(error){
    referenceConvergence=null;referenceConvergenceDrawKey=null;referenceConvergenceRender(p);
    teachEl('physicalRefConvergenceStatus').textContent='Probe study unavailable: '+error.message;
  }
}
function referenceSamples(p){
  const key=[p.plane,p.plane==='horizontal'?0:p.angle,p.offset].join('/');
  if(referenceGrid?.key===key)return referenceGrid;
  const start=performance.now();referenceSegments??=R.coil(96);
  const b=referenceBasis(p),samples=[];
  for(let v=-90;v<=90;v+=15)for(let u=-135;u<=135;u+=15){
    const point=referencePoint(b,u,v,p.offset);samples.push({u,v,point,g:R.geometry(point,referenceSegments,R.exclude)});
  }
  const max={B:Math.max(1e-30,...samples.map(s=>s.g?R.norm(s.g.B):0)),A:Math.max(1e-30,...samples.map(s=>s.g?R.norm(s.g.A):0))};
  for(const s of samples)if(s.g)s.projected={B:R.sectionProjection(s.g.B,b,max.B),E:R.sectionProjection(s.g.A,b,max.A)};
  referenceGrid={key,b,samples,max,conductor:R.sectionConductor(referenceSegments,b,p.offset,ICP_WINDING.turns*96)};referenceBuilds++;referenceGeometryMs=performance.now()-start;return referenceGrid;
}
function referencePaths(grid,p){
  if(referenceTrace?.key===grid.key)return referenceTrace.paths;
  const start=performance.now(),paths=[],worldPaths=[];
  for(const [u,v] of [[-65,30],[-25,35],[25,35],[65,30]]){
    const seed=referencePoint(grid.b,u,v,p.offset);
    const back=R.trace(seed,referenceSegments,{sign:-1,maxSteps:220}),front=R.trace(seed,referenceSegments,{sign:1,maxSteps:220});
    const world=[...back.slice(1).reverse(),...front];worldPaths.push(world);paths.push(world.map(v=>[R.dot(v,grid.b.u),R.dot(v,grid.b.v)]));
  }
  referenceTrace={key:grid.key,paths,worldPaths};referenceTraceMs=performance.now()-start;return paths;
}
function refCanvas(id){
  const c=teachEl(id),ctx=c.getContext('2d',{willReadFrequently:true});ctx.globalAlpha=1;ctx.setLineDash([]);ctx.fillStyle='#08131b';ctx.fillRect(0,0,c.width,c.height);ctx.font='10px system-ui';return {c,ctx};
}
function refShow(id,on){teachEl(id).classList.toggle('hidden',!on);}
function refArrow(ctx,x,y,dx,dy,normal,color,len){
  const m=Math.hypot(dx,dy);ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=1.2;
  if(m>1e-10&&len>.4){
    const a=dx/m,b=-dy/m,xx=x+a*len/2,yy=y+b*len/2;
    ctx.beginPath();ctx.moveTo(x-a*len/2,y-b*len/2);ctx.lineTo(xx,yy);
    ctx.lineTo(xx-a*3-b*2,yy-b*3+a*2);ctx.moveTo(xx,yy);ctx.lineTo(xx-a*3+b*2,yy-b*3-a*2);ctx.stroke();
  }
  if(Math.abs(normal)>m&&Math.abs(normal)>1e-10){
    ctx.beginPath();ctx.arc(x,y,2.5,0,2*Math.PI);ctx.stroke();
    if(normal>0){ctx.beginPath();ctx.arc(x,y,.8,0,2*Math.PI);ctx.fill();}
    else{ctx.beginPath();ctx.moveTo(x-1.5,y-1.5);ctx.lineTo(x+1.5,y+1.5);ctx.moveTo(x+1.5,y-1.5);ctx.lineTo(x-1.5,y+1.5);ctx.stroke();}
  }
}
function referenceMap(id,p,grid,kind){
  const {ctx}=refCanvas(id),px=u=>160+u*1.03,py=v=>106-v*1.03;
  const drive=R.drive(p.phase*Math.PI/180,p.polarity,p.mode);
  const factor=R.C.mu/(4*Math.PI),Bpeak=factor*R.C.current/(p.scale*.001)*grid.max.B,Epeak=factor*R.C.current*2*Math.PI*R.C.frequency*grid.max.A;
  const heatPeak=R.heating([Epeak,0,0],p.collision*1e6);
  const peak=kind==='B'?Bpeak:kind==='E'?Epeak:heatPeak,alpha=p.opacity*p['alpha'+kind];
  const gain=kind==='B'?drive.I/R.C.current:-drive.dI/(2*Math.PI*R.C.frequency*R.C.current);
  const heatGain=p.mode==='rf'?heatPeak/Math.max(heatPeak,1e-30):0;
  ctx.save();ctx.beginPath();ctx.rect(12,8,296,195);ctx.clip();
  if(kind!=='B'||p.B)for(const s of grid.samples){
    const x=px(s.u),y=py(s.v);
    if(!s.g){ctx.fillStyle='#572d27';ctx.fillRect(x-5,y-5,10,10);continue;}
    const proj=s.projected[kind==='B'?'B':'E'];
    const fraction=Math.min(1,kind==='heat'?heatGain*proj.magnitude*proj.magnitude:Math.abs(gain)*proj.magnitude);
    ctx.globalAlpha=Math.sqrt(fraction)*alpha*.65;ctx.fillStyle=refColor[kind];ctx.fillRect(x-7.5,y-7.5,15,15);ctx.globalAlpha=1;
    if(kind!=='heat'&&fraction>1e-8){
      const u=proj.u*gain,v=proj.v*gain,n=proj.n*gain;
      ctx.globalAlpha=alpha;refArrow(ctx,x,y,u,v,n,refColor[kind],Math.min(13,Math.hypot(u,v)*26*p.vectors));ctx.globalAlpha=1;
    }
  }
  if(kind==='B'&&p.trace&&Math.abs(drive.I)>1e-9){
    ctx.strokeStyle='#c1f7ff';ctx.lineWidth=1;ctx.globalAlpha=p.opacity*p.alphatrace;
    for(const path of referencePaths(grid,p)){
      ctx.beginPath();path.forEach((v,i)=>{const x=px(v[0]),y=py(v[1]);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});ctx.stroke();
      for(let i=12;i+2<path.length;i+=36){
        const a=path[i-2],b=path[i+2],v=path[i],dx=(b[0]-a[0])*Math.sign(drive.I),dy=-(b[1]-a[1])*Math.sign(drive.I),m=Math.hypot(dx,dy);
        if(m<.05)continue;
        const x=px(v[0]),y=py(v[1]),u=dx/m,w=dy/m;
        ctx.beginPath();ctx.moveTo(x-4*u-2*w,y-4*w+2*u);ctx.lineTo(x,y);ctx.lineTo(x-4*u+2*w,y-4*w-2*u);ctx.stroke();
      }
    }
    ctx.globalAlpha=1;
  }
  ctx.strokeStyle='#4b7180';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(px(0),8);ctx.lineTo(px(0),202);ctx.moveTo(12,py(0));ctx.lineTo(308,py(0));ctx.stroke();
  if(p.sectionGeometry){
    ctx.lineWidth=1.3;ctx.globalAlpha=.95;
    for(const q of grid.conductor){
      ctx.strokeStyle=q.kind==='winding'?'#ffae72':'#cc9bff';ctx.setLineDash(q.kind==='return'?[3,2]:[]);
      ctx.beginPath();
      if(q.line){ctx.moveTo(px(q.line[0][0]),py(q.line[0][1]));ctx.lineTo(px(q.line[1][0]),py(q.line[1][1]));}
      else ctx.arc(px(q.point[0]),py(q.point[1]),3,0,2*Math.PI);
      ctx.stroke();
    }
    ctx.setLineDash([]);ctx.globalAlpha=1;
  }
  ctx.strokeStyle='#ffffff';ctx.strokeRect(px(p.probeU)-5,py(p.probeV)-5,10,10);ctx.restore();
  ctx.fillStyle='#c6dce2';ctx.fillText(p.plane==='vertical'?'u radial / v vertical':'u x / v z',12,215);ctx.textAlign='right';ctx.fillText('±135 × ±90 scene units',308,215);ctx.textAlign='left';
  return peak;
}
function refPlot(id,series,{xmin=0,xmax=1,ymin=0,ymax=1,yticks=null,cursor=null,axis='',ylabel=''}={}){
  const {c,ctx}=refCanvas(id),left=42,right=c.width-8,top=10,bottom=c.height-28,px=x=>left+(x-xmin)/(xmax-xmin)*(right-left),py=y=>bottom-(y-ymin)/(ymax-ymin)*(bottom-top);
  ctx.strokeStyle='#34505d';ctx.fillStyle='#bdd1d8';
  for(const y of yticks??Array.from({length:5},(_,i)=>ymin+(ymax-ymin)*i/4)){ctx.beginPath();ctx.moveTo(left,py(y));ctx.lineTo(right,py(y));ctx.stroke();ctx.fillText(y.toPrecision(2),2,py(y)+3);}
  ctx.fillText(String(xmin),left,bottom+12);ctx.textAlign='right';ctx.fillText(String(Number(xmax.toPrecision(3))),right,bottom+12);ctx.textAlign='center';ctx.fillText(axis,(left+right)/2,c.height-3);ctx.textAlign='left';
  if(ylabel)ctx.fillText(ylabel,left,8);
  ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
  for(const s of series){ctx.globalAlpha=s.alpha??1;ctx.strokeStyle=s.color;ctx.lineWidth=1.8;ctx.setLineDash(s.dash||[]);ctx.beginPath();let pen=false;s.points.forEach(([x,y])=>{if(y===null||!Number.isFinite(y)){pen=false;return;}if(!pen){ctx.moveTo(px(x),py(y));pen=true;}else ctx.lineTo(px(x),py(y));});ctx.stroke();if(s.markers){ctx.fillStyle=s.color;for(const [x,y] of s.points)if(y!==null&&Number.isFinite(y)){ctx.beginPath();ctx.arc(px(x),py(y),2.2,0,2*Math.PI);ctx.fill();}}}
  ctx.globalAlpha=1;ctx.setLineDash([]);if(cursor!==null){ctx.strokeStyle='#eee';ctx.beginPath();ctx.moveTo(px(cursor),top);ctx.lineTo(px(cursor),bottom);ctx.stroke();}
  ctx.restore();
}
function referenceStop(){
  if(referenceTimer!==null){clearInterval(referenceTimer);referenceTimer=null;}
  const button=teachEl('physicalRefPlay');button.textContent='Play slowed RF phase';button.setAttribute('aria-pressed','false');
}
function referenceSyncInputs(p){
  teachEl('physicalRefEnabled').checked=p.enabled;
  for(const [k,e] of referenceInputs){if(e.type==='checkbox'){if(e.checked!==p[k])e.checked=p[k];}else{const v=String(p[k]);if(e.value!==v)e.value=v;}}
  for(const [k,e] of referenceValues){const v=k==='wallDrop'&&p[k]===0?'Float':String(Number(p[k].toFixed(3)));if(e.textContent!==v)e.textContent=v;}
  teachEl('physicalRefPlay').disabled=p.mode!=='rf'||!(p.B||p.E||p.trace||p.scalarKind==='B'||p.scalarKind==='E'||p.profileKind==='B'||p.profileKind==='E'||p.gauss)||window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function referenceSelectionKey(p){
  // Selection geometry is independent of automatic RF phase playback.
  return JSON.stringify([p.plane,p.angle,p.offset,p.probeU,p.probeV,p.profileAxis,p.profileKind,p.faradayRadius,p.faradayY,p.faradayTilt,p.faradayAzimuth,p.faradayResolution,p.faradaySweep]);
}
function referenceAnnounceSelection(id,p){
  let message;
  if(id==='physicalRefAtlas')message='Selected atlas section offset '+p.offset+' scene units.';
  else if(id==='physicalRefProfile'){
    const sample=referenceSurvey?.data.rows.find(row=>row.t===surveyCursor(p));
    message='Selected '+(p.profileAxis==='normal'?'normal offset':p.profileAxis+' coordinate')+' '+surveyCursor(p)+' scene units. '+
      (sample?sample.B===null?'Conductor-excluded sample.':'Valid reference sample.':'Between plotted samples.');
  }else if(id==='physicalRefFluxSweep'||id==='physicalRefEmfSweep'){
    const [name,key,unit]=p.faradaySweep==='radius'?['radius','faradayRadius','scene units']:p.faradaySweep==='height'?['centre y','faradayY','scene units']:['normal tilt','faradayTilt','degrees'];
    message='Selected disk '+name+' '+p[key]+' '+unit+'. '+(referenceDisk?referenceDisk.valid?'Valid integration disk.':'Integration disk excluded.':'Integration disk unavailable.');
  }else{
    const sample=referenceGrid?.samples.find(row=>row.u===p.probeU&&row.v===p.probeV);
    message='Selected probe u '+p.probeU+', v '+p.probeV+' scene units. '+(sample?sample.g?'Valid reference sample.':'Conductor-excluded sample.':'Reference sample unavailable.');
  }
  const status=teachEl('physicalRefSelectionStatus');if(status.textContent!==message)status.textContent=message;
  referenceSelection={owner:p,key:referenceSelectionKey(p)};
}
function referenceFaradayDisk(p){
  const key=faradayStudyKey(p);
  if(referenceDiskKey!==key){referenceSegments??=R.coil(96);referenceDisk=R.orientedFaradayIntegrals(referenceSegments,faradayOptions(p));referenceDiskKey=key;referenceFaradayBuilds++;}
  return referenceDisk;
}
function referenceFaradaySweep(p){
  const key=faradaySweepKey(p);
  if(referenceDiskSweep?.key!==key){referenceSegments??=R.coil(96);referenceDiskSweep={key,data:buildFaradaySweep(p,referenceSegments)};referenceDiskSweepBuilds++;}
  return referenceDiskSweep.data;
}
function referenceFaradayRender(p){
  const panel=teachEl('physicalRefFaraday');
  if(!p?.enabled||!(p.B||p.E||p.trace||p.scalarKind==='B'||p.scalarKind==='E'||p.profileKind==='B'||p.profileKind==='E'||p.worldFields&&p.worldFaraday)||!panel.open)return;
  const disk=referenceFaradayDisk(p),q=R.inductionAt(disk,p.scale*.001,p.phase*Math.PI/180,p.polarity,p.mode),fmt=n=>n.toExponential(4);
  const lines=[
    'Radius '+(disk.radius*p.scale).toFixed(1)+' mm · centre y '+(disk.y*p.scale).toFixed(1)+' mm',
    'Tilt '+disk.tilt+'° · azimuth '+disk.azimuth+'° · normal ('+disk.n.map(x=>x.toFixed(3)).join(', ')+')',
    'Conservative disk clearance '+(disk.clearanceLower*p.scale).toFixed(3)+' mm · exclusion '+(disk.exclude*p.scale).toFixed(3)+' mm',
    disk.nt+' × '+disk.nr+' surface / '+disk.nt+' contour'
  ];
  if(q)lines.push('I = '+fmt(q.I)+' A  ·  dI/dt = '+fmt(q.dI)+' A/s','Φ_B = '+fmt(q.flux)+' Wb','−dΦ_B/dt = '+fmt(q.minusFluxRate)+' V','∮ E_ind·dl = '+fmt(q.emf)+' V',
    'Independent integral gap = '+(100*q.relativeGap).toFixed(5)+'% of larger amplitude (phase-independent)',
    'Mean normal B = '+fmt(q.flux/(Math.PI*(disk.radius*p.scale*.001)**2))+' T',
    ...(q.relativeGap>.01?['Large relative residual: refine quadrature; near-cancellation can magnify it.']:[]));
  else lines.push('Excluded disk: '+disk.reason+' · no flux or induced circulation reported.');
  teachEl('physicalRefFaradayReadout').textContent=lines.join('\n');
  const sweep=p.faradaySweep!=='none';refShow('physicalRefFaradaySweepView',sweep);if(!sweep)return;
  const data=referenceFaradaySweep(p),axis=data.axis,unit=axis==='tilt'?'deg':'mm',xscale=axis==='tilt'?1:p.scale,cursor=(axis==='radius'?p.faradayRadius:axis==='height'?p.faradayY:p.faradayTilt)*xscale;
  const sizes=['physicalRefFluxSweep','physicalRefEmfSweep'].map(id=>{const c=teachEl(id);return [c.width,c.height];});
  const key=JSON.stringify([referenceDiskSweep.key,p.scale,p.phase,p.polarity,p.mode,cursor,sizes]);
  if(key===referenceDiskSweepDrawKey)return;referenceDiskSweepDrawKey=key;
  const rows=data.rows.map(r=>({x:r.t*xscale,disk:r.disk,q:R.inductionAt(r.disk,p.scale*.001,p.phase*Math.PI/180,p.polarity,p.mode)}));
  // Scale to the prescribed drive amplitude, not the instantaneous signal.
  // Otherwise cos(pi/2) or sin(pi) roundoff expands to a full-height curve.
  // These conversions reuse geometry; the plotted/exported values are unchanged.
  const amplitudes=rows.filter(r=>r.q).map(r=>({flux:R.inductionAt(r.disk,p.scale*.001,0,1,'dc'),emf:R.inductionAt(r.disk,p.scale*.001,Math.PI/2,1,'rf')}));
  const points=k=>rows.map(r=>[r.x,r.q?.[k]??null]),bounds=(kind,keys)=>{const a=amplitudes.flatMap(r=>keys.map(k=>Math.abs(r[kind][k]))),m=Math.max(1e-30,...a)*1.08;return {ymin:-m,ymax:m};};
  const valid=rows.filter(r=>r.q),gap=valid.length?Math.max(...valid.map(r=>r.q.relativeGap)):null;
  const axisState=(unit,zero,label)=>({yticks:!valid.length?[]:zero?[0]:null,ylabel:unit+' · '+(!valid.length?'unavailable':zero?label:'fixed reference peak scale')});
  const opts={xmin:rows[0].x,xmax:rows.at(-1).x,cursor,axis:axis+' ('+unit+')'};
  refPlot('physicalRefFluxSweep',[{color:'#8bd9ff',points:points('flux'),markers:true}],{...opts,...bounds('flux',['flux']),...axisState('Wb',p.mode==='off','drive off: zero')});
  refPlot('physicalRefEmfSweep',[{color:'#85e4cd',points:points('minusFluxRate'),markers:true},{color:'#ffc46a',dash:[4,3],points:points('emf'),markers:true}],{...opts,...bounds('emf',['minusFluxRate','emf']),...axisState('V',p.mode!=='rf',p.mode==='dc'?'DC: zero induction':'drive off: zero')});
  teachEl('physicalRefFaradaySweepReadout').textContent=[valid.length+'/'+rows.length+' valid disks · '+(rows.length-valid.length)+' excluded','Maximum relative integral gap '+(gap===null?'unavailable':(gap*100).toPrecision(4)+'%'),'Disk geometry builds '+referenceFaradayBuilds+' · sweep builds '+referenceDiskSweepBuilds+' · shared standard quadrature'].join('\n');
}
function referenceSignedLabel(value){
  return Math.abs(value)<1e-8?'zero now':(value>0?'+':'')+(100*value).toFixed(1)+'% peak';
}
function referenceEnergyRender(p){
  refShow('physicalRefEnergyView',p.energy);refShow('physicalRefFieldToEnergy',p.energy);
  if(!p.energy)return;
  let H=p.energyH,info='Manual heating: '+H.toFixed(1)+' eV/τ per electron; normalized time.';
  const manual=referenceInputs.get('energyH');if(manual)manual.disabled=p.energyUseProbe;
  if(p.energyUseProbe){
    const grid=referenceSamples(p),s=grid.samples.find(s=>s.u===p.probeU&&s.v===p.probeV);
    const q=R.probeEnergyInput(s?.g,p.scale*.001,p.collision*1e6,p.mode);
    if(q.status!=='ok'){
      teachEl('physicalRefEnergyExportStatus').textContent='';
      refShow('physicalRefEnergyPlots',false);teachEl('physicalRefEnergyInput').textContent=q.status==='excluded'?'Probe excluded near conductor; select another point or manual mode.':'Probe-derived heating exceeds the bounded 80 eV/τ domain; no integration performed. Select another probe or manual mode.';
      teachEl('physicalRefEnergyReadout').textContent='No energy trajectory for excluded/out-of-domain input.';return;
    }
    H=q.heating;info='Prescribed RF probe ('+p.probeU+', '+p.probeV+') · '+q.rawEVPerS.toExponential(3)+' eV/s per electron × 100 μs = '+H.toPrecision(4)+' eV/τ. No phase dependence or feedback. Enable field maps to move probe.';
  }
  refShow('physicalRefEnergyPlots',true);if(teachEl('physicalRefEnergyInput').textContent!==info)teachEl('physicalRefEnergyInput').textContent=info;
  const key=JSON.stringify([H,p.energyK,p.energyLoss,p.energyCooling,p.energySeed,p.energyTe0]);
  if(referenceEnergy?.key!==key){
    referenceEnergy={key,data:R.energyCurve({H,kappa:p.energyK,loss:p.energyLoss,cooling:p.energyCooling},{seed:p.energySeed,Te0:p.energyTe0})};referenceEnergyBuilds++;
  }
  const data=referenceEnergy.data,rows=data.rows,s=rows[Math.min(rows.length-1,Math.round(p.energyTime/.1))],eq=data.equilibrium;
  teachEl('physicalRefEnergyExport').disabled=false;
  const drawKey=key+'/'+p.energyTime;
  if(referenceEnergyDrawKey!==drawKey){
    referenceEnergyDrawKey=drawKey;
    const trace=(k,color,dash=[])=>({color,dash,points:rows.filter(r=>r[k]!==null).map(r=>[r.t,r[k]])});
    const max=(...keys)=>Math.max(1,...rows.flatMap(r=>keys.map(k=>r[k]??0)))*1.05;
    const opts={xmax:20,cursor:p.energyTime,axis:'normalized time τ'};
    refPlot('physicalRefEnergyPopulation',[trace('g',refColor.neutral),trace('p',refColor.electron)],{...opts,ymax:max('g','p')});
    refPlot('physicalRefEnergyTemperature',[trace('Te',refColor.electron)],{...opts,ymax:max('Te')});
    refPlot('physicalRefEnergyRates',[trace('absorbRate','#7cdbff'),trace('ionRateEV','#ffc46a'),trace('coldRate','#c69aff'),trace('wallEnergyRate','#adb8c0',[3,3])],{...opts,ymax:max('absorbRate','ionRateEV','coldRate','wallEnergyRate')});
    refPlot('physicalRefEnergyPairs',[trace('S','#ffc46a'),trace('wallRate','#adb8c0',[3,3])],{...opts,ymax:max('S','wallRate')});
  }
  const f=n=>n.toPrecision(4),lines=[
    'τ='+p.energyTime.toFixed(1)+' · g='+f(s.g)+' · e=i='+f(s.p)+' · Te='+(s.Te===null?'undefined (no electrons)':f(s.Te)+' eV'),
    'k(Te)='+f(s.k)+' · source='+f(s.S)+' · loss='+f(s.wallRate),
    'Energy rates: absorbed '+f(s.absorbRate)+' · threshold '+f(s.ionRateEV)+' · cooling '+f(s.coldRate)+' · wall '+f(s.wallEnergyRate),
    'Cumulative energy: U '+f(s.U)+' · in '+f(s.absorb)+' · threshold '+f(R.IONIZATION_EV*s.ion)+' · cooling '+f(s.cold)+' · wall '+f(s.wallEnergy),
    'Pair inventory residual '+s.particleResidual.toExponential(2)+' · energy residual '+s.energyResidual.toExponential(2),
    eq?'Positive steady branch: Te='+f(eq.Te)+' eV, g='+f(eq.g)+', e=i='+f(eq.p)+(p.energySeed===0?' (zero seed cannot reach it)':''):'No positive steady branch for these coefficients',
    'Integrator: '+data.steps+' SSPRK2 steps, '+data.retries+' retries · maximum ledger errors '+data.maxParticleResidual.toExponential(2)+' / '+data.maxEnergyResidual.toExponential(2)
  ].join('\n');
  if(teachEl('physicalRefEnergyReadout').textContent!==lines)teachEl('physicalRefEnergyReadout').textContent=lines;
}
function referenceScalarRender(p,grid){
  const spec=scalarReferenceSpec(p,grid);
  refShow('physicalRefScalarView',!!spec);refShow('physicalRefScalarControls',!!spec);
  refShow('physicalRefScalarB',!!spec&&p.scalarScale==='fixed'&&p.scalarKind==='B');
  refShow('physicalRefScalarE',!!spec&&p.scalarScale==='fixed'&&p.scalarKind==='E');
  refShow('physicalRefScalarHeat',!!spec&&p.scalarScale==='fixed'&&p.scalarKind==='heat');
  if(!spec)return;
  const key=JSON.stringify([grid.key,spec,p.probeU,p.probeV]);
  if(key===referenceScalarDrawKey)return;
  referenceScalarDrawKey=key;
  const {ctx}=refCanvas('physicalRefScalar'),px=u=>160+u*1.03,py=v=>106-v*1.03,fmt=v=>v===null?'excluded':v.toExponential(3);
  const color=t=>'rgb('+scalarPalette(t).map(v=>Math.round(v*255)).join(',')+')';
  const summary=scalarReferenceSummary(p,grid,spec);
  for(const s of grid.samples){
    const [u0,u1,v0,v1]=scalarTileBounds(s),q=scalarSampleValue(s,spec);
    ctx.fillStyle=q===null?'#572d27':color(scalarContrast(spec.full>0?q/spec.full:0,spec.log));
    ctx.fillRect(px(u0),py(v1),px(u1)-px(u0),py(v0)-py(v1));
  }
  ctx.strokeStyle='#aac4d1';ctx.lineWidth=1;ctx.strokeRect(px(-135),py(90),270*1.03,180*1.03);
  ctx.strokeStyle='#ffffff';ctx.lineWidth=2;ctx.strokeRect(px(p.probeU)-4,py(p.probeV)-4,8,8);
  // Legend is inverse-mapped, so logarithmic ticks are actual quantities.
  for(let i=0;i<280;i++){ctx.fillStyle=color(i/279);ctx.fillRect(20+i,210,1,10);}
  ctx.fillStyle='#d3e7f0';ctx.textAlign='left';ctx.fillText('0',20,232);
  ctx.textAlign='center';ctx.fillText(fmt(spec.full*scalarInverseContrast(.5,spec.log)),160,232);
  ctx.textAlign='right';ctx.fillText(fmt(spec.full),300,232);
  ctx.textAlign='center';ctx.fillText(spec.unit,160,246);ctx.textAlign='left';
  teachEl('physicalRefScalarTitle').textContent=spec.name+' · '+(p.scalarScale==='fixed'?'fixed full scale':'section reference peak')+(spec.log?' · log contrast':' · linear');
  teachEl('physicalRefScalarReadout').textContent=[
    'Full scale '+fmt(spec.full)+' '+spec.unit,
    'Sample min/max '+fmt(summary.min)+' / '+fmt(summary.max),
    'Probe '+fmt(summary.probe)+' '+spec.unit,
    'Valid '+summary.valid+' · excluded '+summary.excluded+' · above scale '+summary.saturated,
    spec.gain===0?'Zero physical input; 3D surface suppressed.':'White marker selects a centre sample.',
    p.scalarScale==='fixed'?'Full scale stays fixed when phase/section changes.':'Full scale is the selected section reference peak, not the instantaneous maximum.'
  ].join('\n');
}
function referenceSurveyProfile(p){
  const key=surveyProfileKey(p);
  if(referenceSurvey?.key!==key){
    referenceSegments??=R.coil(96);referenceSurvey={key,data:buildSurveyProfile(p,referenceBasis(p),referenceSegments)};referenceSurveyBuilds++;
  }
  return referenceSurvey.data;
}
function referenceSurveyAtlas(p){
  const key=surveyOrientationKey(p);
  if(referenceAtlas?.key!==key){
    referenceSegments??=R.coil(96);referenceAtlas={key,data:buildSurveyAtlas(referenceBasis(p),referenceSegments)};referenceAtlasBuilds++;
  }
  return referenceAtlas.data;
}
function atlasPanel(i){return {x:8+(i%3)*188,y:8+Math.floor(i/3)*130,w:171,h:104};}
function atlasOffsetAt(x,y){
  for(let i=0;i<SURVEY_OFFSETS.length;i++){const r=atlasPanel(i);if(x>=r.x&&x<=r.x+r.w&&y>=r.y+16&&y<=r.y+16+r.h)return SURVEY_OFFSETS[i];}
  return null;
}
function referenceSurveyRender(p){
  const on=p.profileKind!=='none';
  refShow('physicalRefSurveyView',on);refShow('physicalRefAtlasView',on&&p.profileAtlas);
  if(!on)return;
  const data=referenceSurveyProfile(p),spec=surveyProfileSpec(p,data),cursor=surveyCursor(p),fmt=v=>v===null?'excluded':v.toExponential(3),stats=surveyStats(data.rows,spec);
  const key=JSON.stringify([referenceSurvey.key,spec,cursor,p.scale]);
  if(key!==referenceSurveyDrawKey){
    referenceSurveyDrawKey=key;
    const axis=p.profileAxis==='normal'?'normal offset':p.profileAxis+' coordinate';
    const pts=data.rows.map(s=>[s.t*p.scale,surveyValue(s,spec)]);
    const top=Math.max(1e-30,stats.max??0)*1.08;
    refPlot('physicalRefProfile',[{color:'#85e4cd',points:pts,markers:true}],{xmin:data.min*p.scale,xmax:data.max*p.scale,ymax:top,cursor:cursor*p.scale,axis:axis+' (mm)'});
    teachEl('physicalRefSurveyTitle').textContent=spec.name+' · '+axis+' transect';
    const s=data.rows.find(r=>r.t===cursor);
    teachEl('physicalRefProfileReadout').textContent=[
      'Selected coordinate '+(cursor*p.scale).toFixed(1)+' mm · '+spec.unit,
      'Selected sample '+(s?fmt(surveyValue(s,spec)):'between plotted samples'),
      'Valid '+stats.valid+' · excluded '+stats.excluded+' · sample step '+(data.step*p.scale).toFixed(1)+' mm',
      'Sample min/max '+fmt(stats.min)+' / '+fmt(stats.max),
      'Geometry builds '+referenceSurveyBuilds+' · excluded points never plotted as zero'
    ].join('\n');
  }
  if(!p.profileAtlas)return;
  const atlas=referenceSurveyAtlas(p),as=surveySpec(p,atlas.max),akey=JSON.stringify([referenceAtlas.key,as,p.offset,p.scale]);
  if(akey===referenceAtlasDrawKey)return;
  referenceAtlasDrawKey=akey;
  const {ctx}=refCanvas('physicalRefAtlas'),color=t=>'rgb('+scalarPalette(t).map(v=>Math.round(v*255)).join(',')+')',statistics=[];
  atlas.sections.forEach((section,i)=>{
    const r=atlasPanel(i),sx=r.w/19,sy=r.h/13,y=r.y+16;
    const st=surveyStats(section.rows,as);statistics.push(st);
    ctx.fillStyle=section.offset===p.offset?'#b1fff0':'#c5d8e4';ctx.fillText('n = '+(section.offset*p.scale).toFixed(1)+' mm',r.x,r.y+11);
    for(const s of section.rows){
      const v=surveyValue(s,as);
      ctx.fillStyle=v===null?'#572d27':color(scalarContrast(as.full>0?v/as.full:0,as.log));
      ctx.fillRect(r.x+(s.u+135)/15*sx,y+(90-s.v)/15*sy,sx-.5,sy-.5);
    }
    ctx.strokeStyle=section.offset===p.offset?'#91ffcf':'#496675';ctx.lineWidth=section.offset===p.offset?2:1;ctx.strokeRect(r.x,y,r.w,r.h);
  });
  for(let i=0;i<530;i++){ctx.fillStyle=color(i/529);ctx.fillRect(16+i,402,1,8);}
  ctx.fillStyle='#d3e7f0';ctx.textAlign='left';ctx.fillText('0',16,421);ctx.textAlign='center';ctx.fillText(fmt(as.full*scalarInverseContrast(.5,as.log))+' '+as.unit,281,421);ctx.textAlign='right';ctx.fillText(fmt(as.full),546,421);ctx.textAlign='left';
  const points=k=>atlas.sections.map((s,i)=>[s.offset*p.scale,statistics[i][k]]);
  refPlot('physicalRefAtlasStats',[{color:'#81e8ca',points:points('mean'),markers:true},{color:'#ffc46a',dash:[4,3],points:points('max'),markers:true}],{xmin:-60*p.scale,xmax:60*p.scale,ymax:Math.max(1e-30,...statistics.map(s=>s.max??0))*1.08,cursor:p.offset*p.scale,axis:'normal offset (mm)'});
  const total=k=>statistics.reduce((sum,s)=>sum+s[k],0);
  teachEl('physicalRefAtlasReadout').textContent=[
    (p.scalarScale==='fixed'?'Fixed':'Shared reference peak')+' full scale '+fmt(as.full)+' '+as.unit+(as.log?' · log contrast':' · linear'),
    'Nine sections · '+total('valid')+' valid / '+total('excluded')+' excluded · '+total('above')+' above scale',
    'Green mean · amber maximum of valid samples · atlas builds '+referenceAtlasBuilds,
    'Current offset '+(p.offset*p.scale).toFixed(1)+' mm'+(SURVEY_OFFSETS.includes(p.offset)?' (outlined)':' (between atlas sections)')
  ].join('\n');
}
function referenceGaussBox(p,cells=Number(p.gaussResolution)){
  const key=gaussBoxKey(p);
  if(referenceGauss?.key!==key)referenceGauss={key,rows:new Map()};
  if(!referenceGauss.rows.has(cells)){
    referenceSegments??=R.coil(96);
    referenceGauss.rows.set(cells,R.magneticBoxIntegrals(referenceSegments,gaussBoxOptions(p,cells)));referenceGaussBuilds++;
  }
  return referenceGauss.rows.get(cells);
}
function referenceGaussRender(p){
  refShow('physicalRefGaussView',p.gauss);refShow('physicalRefGaussConvergence',p.gauss&&p.gaussConvergence);
  if(!p.gauss)return;
  const box=referenceGaussBox(p),q=R.magneticBoxAt(box,p.scale*.001,p.phase*Math.PI/180,p.polarity,p.mode),fmt=x=>x===null?'excluded':x.toExponential(4);
  const canvas=teachEl('physicalRefGaussFaces'),key=JSON.stringify([gaussBoxKey(p),p.gaussResolution,p.phase,p.mode,p.polarity,p.scale,canvas.width,canvas.height]);
  if(key!==referenceGaussDrawKey){
    const {c,ctx}=refCanvas('physicalRefGaussFaces'),left=62,right=c.width-10,mid=(left+right)*.5,span=(right-left)*.48;
    const amplitude=R.magneticBoxAt(box,p.scale*.001,0,1,'dc');
    const peak=Math.max(1e-30,...(amplitude?amplitude.faces.flatMap(f=>[Math.abs(f.flux),Math.abs(f.contour)]):[0]));
    ctx.strokeStyle='#45636f';ctx.beginPath();ctx.moveTo(mid,8);ctx.lineTo(mid,c.height-24);ctx.stroke();ctx.font='11px system-ui';ctx.fillStyle='#c5dae3';
    box.faces.forEach((f,i)=>{
      const y=10+i*26;ctx.fillStyle='#c5dae3';ctx.fillText(f.id,8,y+13);
      if(q){
        for(const [k,color,dy] of [['flux','#7cdbff',0],['contour','#ffc46a',9]]){
          const a=q.faces[i][k]/peak*span;ctx.fillStyle=color;ctx.fillRect(mid+Math.min(0,a),y+dy,Math.abs(a),7);
        }
      }else{ctx.fillStyle='#d98a7e';ctx.fillText('excluded boundary',left,y+13);}
    });
    ctx.fillStyle='#c5dae3';ctx.textAlign='left';ctx.fillText(q?(p.mode==='off'?'Drive off':'-'+fmt(peak)):'Unavailable',left,c.height-8);ctx.textAlign='center';ctx.fillText(q?'0':'',mid,c.height-8);ctx.textAlign='right';ctx.fillText(q?(p.mode==='off'?'Wb':fmt(peak)+' Wb'):'',right,c.height-8);ctx.textAlign='left';
    const lines=['Box '+box.half.map(x=>(2*x*p.scale).toFixed(1)).join(' × ')+' mm',
      'Boundary clearance ≥ '+(box.clearanceLower*p.scale).toFixed(3)+' mm · required > '+(box.exclude*p.scale).toFixed(3)+' mm',
      box.cells+'² per face · '+6*box.cells*box.cells+' B samples'];
    if(q)lines.push(p.mode==='off'?'Face axis: drive off; all signed fluxes are zero':'Face axis: fixed reference peak at '+R.C.current+' A',
      'Net outward flux '+fmt(q.net)+' Wb','Sum of unsigned point contributions '+fmt(q.absoluteSamples)+' Wb',
      'Relative closure residual '+fmt(q.closure),'Face B / ∮A consistency residual '+fmt(q.faceGap),'Shared-edge circulation sum '+fmt(q.netContour)+' Wb · '+box.edges+' edges',
      'Face B flux / independent A circulation (Wb):',...q.faces.map(f=>f.id+'  '+fmt(f.flux)+' / '+fmt(f.contour)));
    else lines.push('Excluded closed boundary: '+box.reason+' · no flux reported.');
    teachEl('physicalRefGaussReadout').textContent=lines.join('\n');
    referenceGaussDrawKey=key;
  }
  if(p.gaussConvergence){
    const rows=[16,32,64].map(n=>referenceGaussBox(p,n)),valid=rows.filter(r=>r.valid);
    referenceCachedPlot('physicalRefGaussErrors',gaussBoxKey(p),()=>{
      const points=k=>rows.map(r=>[r.cells,r.valid?Math.log10(Math.max(1e-18,r[k])):null]);
      refPlot('physicalRefGaussErrors',[{color:'#7cdbff',points:points('closure'),markers:true},{color:'#ffc46a',dash:[4,3],points:points('faceGap'),markers:true}],{xmin:16,xmax:64,ymin:-18,ymax:1,axis:'samples per face edge',ylabel:'log₁₀ residual'});
    });
    teachEl('physicalRefGaussConvergenceReadout').textContent=['Cyan: net closure · amber: face consistency (geometry, independent of drive)',...rows.map(r=>r.cells+'²: '+(r.valid?fmt(r.closure)+' / '+fmt(r.faceGap):'excluded')),'Geometry builds '+referenceGaussBuilds+' · '+valid.length+'/3 valid resolutions'].join('\n');
  }
}
function physicalReferenceRender(){
  const p=teachingPresentation?.physical;
  if(referenceSelection&&(!p?.enabled||referenceSelection.owner!==p||referenceSelection.key!==referenceSelectionKey(p))){
    teachEl('physicalRefSelectionStatus').textContent='';referenceSelection=null;
  }
  for(const [kind,name] of Object.entries(REFERENCE_EXPORT_NAMES)){
    teachEl('physicalRef'+name+'Export').disabled=true;
    const key=referenceTrajectoryStatusKey(kind,p);
    if(referenceExportStatusKeys.get(kind)!==key){
      const status=teachEl('physicalRef'+name+'ExportStatus');if(status.textContent)status.textContent='';
      referenceExportStatusKeys.set(kind,key);
    }
  }
  if(!p||!p.enabled){referenceStop();refShow('physicalRefContent',false);teachEl('physicalRefEnabled').checked=false;if(typeof teachingUXSync==='function'){teachingUXSync();teachingLectureLayoutSync();}return;}
  const start=performance.now();referenceSyncInputs(p);refShow('physicalRefContent',true);teachEl('physicalRefPanel').open=true;
  const fields=p.B||p.E||p.heat||p.trace,phase=p.B||p.E||p.trace||p.scalarKind==='B'||p.scalarKind==='E'||p.profileKind==='B'||p.profileKind==='E',scalar=p.scalarKind!=='none',survey=p.profileKind!=='none';
  refShow('physicalRefBView',p.B||p.trace);refShow('physicalRefEView',p.E);refShow('physicalRefHeatView',p.heat);refShow('physicalRefPhaseView',phase||p.gauss);
  const worldStatus=teachEl('physicalRefWorldStatus'),worldMessage=p.worldFields?'3D geometry requested · requires WebGPU 3D; selected section, probe and oriented Faraday disk are independent.':'3D field layer: off';
  if(worldStatus.textContent!==worldMessage)worldStatus.textContent=worldMessage;
  const spatial=p.worldFields&&(p.worldSection||p.worldProbe||p.worldFaraday);
  refShow('physicalRefScalarView',scalar);refShow('physicalRefScalarControls',scalar||survey&&p.profileAtlas);
  if(!scalar&&survey&&p.profileAtlas){for(const [id,k] of [['physicalRefScalarB','B'],['physicalRefScalarE','E'],['physicalRefScalarHeat','heat']])refShow(id,p.scalarScale==='fixed'&&p.profileKind===k);}
  refShow('physicalRefFieldControls',fields||p.worldFields||scalar||survey||p.gauss);refShow('physicalRefProbe',fields||spatial||scalar||survey);refShow('physicalRefMaps',fields);refShow('physicalRefFieldNotes',fields||spatial);refShow('physicalRefFaraday',phase||p.worldFields&&p.worldFaraday);
  refShow('physicalRefConvergence',fields||spatial||scalar||survey);
  if(fields||spatial||scalar||survey||p.gauss){
    const grid=referenceSamples(p),peaks={},drive=R.drive(p.phase*Math.PI/180,p.polarity,p.mode);
    teachEl('physicalRefBLabel').textContent='Magnetic B · '+referenceSignedLabel(drive.I/R.C.current);
    teachEl('physicalRefELabel').textContent='Inductive E · '+referenceSignedLabel(-drive.dI/(2*Math.PI*R.C.frequency*R.C.current));
    teachEl('physicalRefHeatLabel').textContent='Cycle-average heating · '+(p.mode==='rf'&&p.collision>0?'RF absorption reference':'zero absorption');
    if(p.B||p.trace)peaks.B=referenceMap('physicalRefB',p,grid,'B');
    if(p.E)peaks.E=referenceMap('physicalRefE',p,grid,'E');
    if(p.heat)peaks.heat=referenceMap('physicalRefHeat',p,grid,'heat');
    if(scalar)referenceScalarRender(p,grid);
    const s=grid.samples.find(s=>s.u===p.probeU&&s.v===p.probeV);
    const f=R.fields(s?.g,p.scale*.001,p.phase*Math.PI/180,p.polarity,p.mode);
    const relative=p.units==='relative',fmt=n=>n.toExponential(3),tuple=v=>'('+v.map(fmt).join(', ')+')';
    const bmax=1e-7*R.C.current*grid.max.B/(p.scale*.001),emax=1e-7*R.C.current*2*Math.PI*R.C.frequency*grid.max.A;
    const heat=R.heating([emax,0,0],p.collision*1e6),lines=['Probe ('+p.probeU+', '+p.probeV+') · '+p.plane+' · offset '+p.offset];
    if(s)lines.push('World xyz '+tuple(R.mul(s.point,p.scale))+' mm');
    if(!f)lines.push('Excluded conductor-near point');
    else{
      if(p.B||p.trace)lines.push('B xyz '+tuple(relative?R.mul(f.B,1/bmax):f.B)+(relative?' / peak':' T')+'\n|B| '+fmt(R.norm(f.B)/(relative?bmax:1))+(relative?' / peak':' T'));
      if(p.E)lines.push('E_ind xyz '+tuple(relative?R.mul(f.E,1/emax):f.E)+(relative?' / peak':' V/m')+'\n|E_ind| '+fmt(R.norm(f.E)/(relative?emax:1))+(relative?' / peak':' V/m'));
      if(p.heat){const q=R.heating(f.peakE,p.collision*1e6);lines.push('Mean heating '+fmt(relative?(heat?q/heat:0):q/R.C.e)+(relative?' / peak':' eV/s per electron'));}
    }
    if(!relative)lines.push('Reference map scale: '+Object.entries(peaks).map(([k,v])=>k+' '+fmt(k==='heat'?v/R.C.e:v)+(k==='B'?' T':k==='E'?' V/m':' eV/s')).join(' · '));
    lines.push('ω·scene extent/c ≈ '+fmt(2*Math.PI*R.C.frequency*.35*p.scale/R.C.light)+' (vacuum MQS scale indicator)');
    teachEl('physicalRefProbe').textContent=lines.join('\n');
    referenceConvergenceRender(p);
    if(phase||p.gauss){
      const key=[p.mode,p.polarity].join('/');
      if(referencePhaseCurves?.key!==key){const points=k=>Array.from({length:73},(_,i)=>{const d=R.drive(i*5*Math.PI/180,p.polarity,p.mode);return [i*5,k==='B'?d.I/R.C.current:-d.dI/(2*Math.PI*R.C.frequency*R.C.current)];});referencePhaseCurves={key,B:points('B'),E:points('E')};}
      refPlot('physicalRefPhasePlot',[{color:refColor.B,points:referencePhaseCurves.B,alpha:p.alphaB},{color:refColor.E,points:referencePhaseCurves.E,alpha:p.alphaE}],{xmax:360,ymin:-1,ymax:1,cursor:p.phase,axis:'RF phase (degrees)'});
    }
  }
  if(phase||p.worldFields&&p.worldFaraday)referenceFaradayRender(p);
  referenceSurveyRender(p);
  referenceGaussRender(p);
  referenceEnergyRender(p);
  const pop=p.neutral||p.electron||p.ion||p.production;
  refShow('physicalRefPopulationView',pop);
  if(pop){
    const params={k:p.rate,loss:p.loss,tauG:2},key=[p.rate,p.loss,p.popSeed].join('/');
    if(referencePop?.key!==key)referencePop={key,rows:R.populationCurve(params,{seed:p.popSeed}),eq:R.equilibrium(params)};
    teachEl('physicalRefPopulationExport').disabled=false;
    const rows=referencePop.rows,kinds=['neutral','electron','ion','production'];
    referenceCachedPlot('physicalRefPopulation',[key,p.popTime,...kinds.map(k=>[p[k],p['alpha'+k]])],()=>{
      const series=[];
      for(const k of kinds)if(p[k])series.push({color:refColor[k],alpha:p['alpha'+k],dash:k==='ion'?[4,3]:[],points:rows.map(r=>[r.t,k==='neutral'?r.g:k==='production'?p.rate*r.g*r.p:r.p])});
      refPlot('physicalRefPopulation',series,{xmax:20,ymax:Math.max(1,...series.flatMap(s=>s.points.map(q=>q[1])))*1.05,cursor:p.popTime,axis:'normalized time'});
    });
    const s=rows[Math.min(rows.length-1,Math.round(p.popTime/.025))],eq=referencePop.eq;
    teachEl('physicalRefPopulationReadout').textContent='Green neutral · blue e− · dashed amber ion · magenta ionization rate\nAt τ='+p.popTime.toFixed(1)+': g='+s.g.toFixed(4)+'  e=i='+s.p.toFixed(4)+'\nSource='+ (p.rate*s.g*s.p).toFixed(4)+' · pair loss='+(p.loss*s.p).toFixed(4)+'\nNonnegative equilibrium branch g='+eq.g.toFixed(4)+' · e=i='+eq.p.toFixed(4)+(p.popSeed===0?' · zero seed remains extinct':'')+'\nIdeal slab λ=Dₐπ²/L²; current normalized λ='+p.loss.toFixed(2);
  }
  refShow('physicalRefSlabView',p.slab);
  if(p.slab){
    if(referenceSlab?.key!==p.slabTheta)referenceSlab={key:p.slabTheta,data:R.slabDiffusion({theta:p.slabTheta})};
    teachEl('physicalRefSlabExport').disabled=false;
    const s=referenceSlab.data,L=p.slabWidth*.001,rate=R.slabLoss(p.slabD,L),time=p.slabTheta*L*L/p.slabD;
    referenceCachedPlot('physicalRefSlab',[p.slabTheta,p.slabWidth],()=>{
      const pts=a=>[[0,0],...a.map((y,i)=>[(i+.5)*p.slabWidth/s.cells,y]),[p.slabWidth,0]];
      refPlot('physicalRefSlab',[
        {color:'#89969d',points:pts(s.initial),dash:[2,3]},
        {color:'#7cdbff',points:pts(s.final)},
        {color:'#ffc46a',points:pts(s.exact),dash:[4,3]}
      ],{xmax:p.slabWidth,ymax:1.15,axis:'distance across slab (mm)'});
    });
    teachEl('physicalRefSlabReadout').textContent=[
      'θ = '+p.slabTheta.toFixed(2)+' · t = '+(time*1000).toPrecision(4)+' ms',
      'Fundamental decay rate = '+rate.toPrecision(4)+' s⁻¹ · τ₁ = '+(1000/rate).toPrecision(4)+' ms',
      'Remaining pairs = '+(100*s.remaining/s.initialMass).toFixed(3)+'% of initial inventory',
      'Left/right absorbed = '+(100*s.lostLeft/s.initialMass).toFixed(3)+'% / '+(100*s.lostRight/s.initialMass).toFixed(3)+'%',
      'Inventory residual = '+s.balanceResidual.toExponential(2)+' · numerical/analytic L1 = '+s.errorL1.toExponential(3),
      '48 finite-volume cells · '+s.steps+' stable steps'
    ].join('\n');
  }
  const sheath=p.potential||p.sheath||p.impact;
  refShow('physicalRefSheathView',sheath);refShow('physicalRefPotentialView',p.potential);refShow('physicalRefDensityView',p.sheath);refShow('physicalRefImpactView',p.impact);
  if(sheath){
    const key=[p.wallDrop,p.sheathTe,p.sheathLogN,p.sheathM,p.sheathEdge].join('/');
    if(referenceSheath?.key!==key)referenceSheath={key,data:R.sheath({Te:p.sheathTe,ns:10**p.sheathLogN,M:p.sheathM,edgeField:p.sheathEdge,drop:p.wallDrop||null})};
    teachEl('physicalRefSheathExport').disabled=false;
    const s=referenceSheath.data,rows=s.data,end=rows.at(-1),xscale=p.sheathPhysicalX?s.lambda*1000:1,xmax=end.xi*xscale,axis=p.sheathPhysicalX?'distance from sheath edge (mm)':'distance from sheath edge (Debye lengths)',points=k=>rows.map(r=>[r.xi*xscale,k==='potential'?-p.sheathTe*r.psi:k==='charge'?r.ni-r.ne:r[k]]);
    if(p.potential)referenceCachedPlot('physicalRefPotential',[key,p.sheathPhysicalX,p.alphapotential],()=>refPlot('physicalRefPotential',[{color:refColor.potential,alpha:p.alphapotential,points:points('potential')}],{xmax,ymin:-p.sheathTe*s.wall,ymax:0,axis}));
    if(p.sheath)referenceCachedPlot('physicalRefDensity',[key,p.sheathPhysicalX,p.alphasheath],()=>refPlot('physicalRefDensity',[{color:refColor.ion,alpha:p.alphasheath,points:points('ni')},{color:refColor.electron,alpha:p.alphasheath,points:points('ne')},{color:'#f08fdb',alpha:p.alphasheath,points:points('charge'),dash:[3,3]}],{xmax,ymax:1,axis}));
    if(p.impact)referenceCachedPlot('physicalRefImpact',[key,p.sheathPhysicalX,p.alphaimpact],()=>refPlot('physicalRefImpact',[{color:refColor.impact,alpha:p.alphaimpact,points:points('ionEV')}],{xmax,ymax:end.ionEV*1.05,axis}));
    teachEl('physicalRefSheathReadout').textContent='Wall relative to edge: −'+(p.sheathTe*s.wall).toFixed(3)+' V\nFloating drop: '+(p.sheathTe*s.floating).toFixed(3)+' V (edge→wall)\nλ_D='+(s.lambda*1000).toFixed(3)+' mm · reference width='+(s.thickness*1000).toFixed(3)+' mm\nIon energy at wall='+end.ionEV.toFixed(3)+' eV\nIon flux='+s.ionFlux.toExponential(3)+' m⁻²s⁻¹\nElectron flux='+s.electronFlux.toExponential(3)+' m⁻²s⁻¹\nWall E normal = '+(p.sheathTe*end.field/s.lambda).toExponential(3)+' V/m\nNet conventional wall current density = '+(R.C.e*(s.ionFlux-s.electronFlux)).toExponential(3)+' A/m²\nAmber ions · blue electrons · dashed magenta net charge; prescribed drop need not float.';
  }
  teachEl('physicalRefCost').textContent='Reference CPU draw/update '+(performance.now()-start).toFixed(2)+' ms · grid last build '+referenceGeometryMs.toFixed(2)+' ms (#'+referenceBuilds+') · path last build '+referenceTraceMs.toFixed(2)+' ms. Canvas only; no extra WebGPU submission.';
  if(typeof teachingReferenceUX==='function'){teachingReferenceUX();teachingUXSync();teachingLectureLayoutSync();}
}
function initPhysicalReferenceUI(){
  for(const [kind,name] of Object.entries(REFERENCE_EXPORT_NAMES))teachEl('physicalRef'+name+'Export').onclick=()=>referenceTrajectoryDownload(kind);
  teachEl('physicalRefConvergenceRun').onclick=referenceConvergenceCompute;
  teachEl('physicalRefConvergenceExport').onclick=()=>{
    const p=teachingPresentation?.physical;if(!p||referenceConvergence?.key!==referenceConvergencePoint(p).join('/'))return;
    const csv=referenceConvergenceCSV(referenceConvergence.study,p.scale*.001),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    try{const a=document.createElement('a');a.href=url;a.download='plasma-probe-convergence.csv';a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
  };
  for(const [key,label] of PHYSICAL_FLAGS){
    const wrap=document.createElement('div'),l=document.createElement('label'),input=document.createElement('input'),alpha=document.createElement('input');wrap.className='physical-layer-control';input.type='checkbox';input.dataset.phys=key;l.append(input,label);alpha.type='range';alpha.min=0;alpha.max=1;alpha.step=.1;alpha.dataset.phys='alpha'+key;alpha.setAttribute('aria-label',label+' opacity');wrap.append(l,alpha);teachEl('physicalRefFlags').append(wrap);
  }
  for(const [key,[min,max,step]] of Object.entries(PHYSICAL_NUMBERS)){
    if(key.startsWith('alpha'))continue;
    const l=document.createElement('label'),out=document.createElement('span'),input=document.createElement('input');l.className='physical-range';input.type='range';input.min=min;input.max=max;input.step=step;input.dataset.phys=key;input.setAttribute('aria-label',PHYSICAL_RANGE_LABELS[key]);l.append(PHYSICAL_RANGE_LABELS[key],out,input);referenceValues.set(key,out);
    teachEl(['rate','loss','popTime','popSeed'].includes(key)?'physicalRefPopulationRanges':key==='energyTime'?'physicalRefEnergyTimeRange':key.startsWith('energy')?'physicalRefEnergyRanges':key==='worldWidth'?'physicalRefWorldRanges':key.startsWith('faraday')?'physicalRefFaradayRanges':key.startsWith('gauss')?'physicalRefGaussRanges':key==='scalarOpacity'?'physicalRefScalarOpacity':key==='scalarBExp'?'physicalRefScalarB':key==='scalarEExp'?'physicalRefScalarE':key==='scalarHeatExp'?'physicalRefScalarHeat':key.startsWith('slab')?'physicalRefSlabRanges':key==='wallDrop'||key.startsWith('sheath')?'physicalRefSheathRanges':key==='phase'?'physicalRefPhaseRange':'physicalRefFieldRanges').append(l);
  }
  for(const e of teachEl('physicalRefContent').querySelectorAll('[data-phys]')){
    const k=e.dataset.phys;referenceInputs.set(k,e);
    const change=()=>{
      const p=teachingPresentation?.physical;if(!p)return;
      const value=e.type==='checkbox'?e.checked:Object.hasOwn(PHYSICAL_NUMBERS,k)||k==='polarity'?Number(e.value):e.value;
      p[k]=value;
      if(k.startsWith('scalar')||k.startsWith('profile')||['plane','angle','offset','scale','collision'].includes(k)){teachEl('physicalRefScalarFitStatus').textContent='';teachEl('physicalRefAtlasFitStatus').textContent='';}
      if(k==='mode'||k==='phase')referenceStop();
      physicalReferenceRender();
    };
    if(e.type==='range'&&(['phase','popTime','vectors','opacity','slabTheta','energyTime','worldWidth','scalarOpacity','scalarBExp','scalarEExp','scalarHeatExp'].includes(k)||k.startsWith('alpha')))e.oninput=change;
    else e.onchange=change;
  }
  teachEl('physicalRefScalarFit').onclick=()=>{
    const p=teachingPresentation?.physical;if(!p||p.scalarKind==='none'&&p.profileKind==='none')return;
    const fit=fitScalarScale(p,p.scalarKind!=='none'?scalarReferenceSpec(p,referenceSamples(p)):surveySpec(p,referenceSurveyAtlas(p).max));
    if(!fit){teachEl('physicalRefScalarFitStatus').textContent='No nonzero reference peak to fit.';return;}
    p[fit.key]=fit.exp;p.scalarScale='fixed';
    physicalReferenceRender();
    teachEl('physicalRefScalarFitStatus').textContent=fit.limited?'Fixed scale fitted to maximum allowed value; some samples may saturate.':'Fixed full scale rounded up to the next quarter decade: '+fit.full.toExponential(3);
  };
  teachEl('physicalRefAtlasFit').onclick=()=>{
    const p=teachingPresentation?.physical;if(!p||p.profileKind==='none'||!p.profileAtlas)return;
    const fit=fitScalarScale(p,surveySpec(p,referenceSurveyAtlas(p).max));
    if(!fit){teachEl('physicalRefAtlasFitStatus').textContent='No nonzero reference peak.';return;}
    p[fit.key]=fit.exp;p.scalarScale='fixed';physicalReferenceRender();
    teachEl('physicalRefAtlasFitStatus').textContent=fit.limited?'Bounded scale reached; some samples may saturate.':'Fixed atlas full scale '+fit.full.toExponential(3);
  };
  teachEl('physicalRefProfile').onclick=e=>{
    const p=teachingPresentation?.physical;if(!p||p.profileKind==='none')return;
    const c=teachEl('physicalRefProfile'),r=c.getBoundingClientRect(),x=(e.clientX-r.left)*c.width/r.width,y=(e.clientY-r.top)*c.height/r.height;
    if(x<42||x>c.width-8||y<10||y>c.height-28)return;
    const q=referenceSurveyProfile(p);surveySelect(p,q.min+(q.max-q.min)*(x-42)/(c.width-50));physicalReferenceRender();
  };
  teachEl('physicalRefAtlas').onclick=e=>{
    const p=teachingPresentation?.physical;if(!p||p.profileKind==='none'||!p.profileAtlas)return;
    const c=teachEl('physicalRefAtlas'),r=c.getBoundingClientRect(),offset=atlasOffsetAt((e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height);
    if(offset===null)return;p.offset=offset;physicalReferenceRender();
  };
  teachEl('physicalRefSurveyExport').onclick=()=>{
    const p=teachingPresentation?.physical;if(!p||p.profileKind==='none')return;
    const csv=surveyCSV(p,referenceSurveyProfile(p),p.profileAtlas?referenceSurveyAtlas(p):null),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    try{const a=document.createElement('a');a.href=url;a.download='plasma-field-survey.csv';a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
  };
  teachEl('physicalRefAlignSection').onclick=()=>{const step=teachingPresentation;if(!step)return;teachingCancelCamera();step.orbit=referenceSectionCamera(step.physical,step.orbit);setDimension('3d');physicalReferenceRender();};
  teachEl('physicalRefEnergyToField').onclick=()=>{const p=teachingPresentation?.physical;if(!p?.energy)return;if(!(p.B||p.E||p.heat||p.trace))p.heat=true;teachingOpenInstrument('field');};
  teachEl('physicalRefFieldToEnergy').onclick=()=>teachingOpenInstrument('energy');
  teachEl('physicalRefGaussShow').onclick=()=>{
    const p=teachingPresentation?.physical;if(!p)return;p.gauss=true;p.gaussWorld=true;p.worldFields=true;setDimension('3d');physicalReferenceRender();
  };
  teachEl('physicalRefGaussReset').onclick=()=>{
    const p=teachingPresentation?.physical;if(!p)return;Object.assign(p,{gaussX:15,gaussY:10,gaussZ:0,gaussH:40,gaussV:35,gaussResolution:'16'});physicalReferenceRender();
  };
  teachEl('physicalRefGaussExport').onclick=()=>{
    const p=teachingPresentation?.physical;if(!p?.gauss)return;
    const csv=gaussCSV(p,referenceGaussBox(p)),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    try{const a=document.createElement('a');a.href=url;a.download='plasma-magnetic-closure.csv';a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
  };
  teachEl('physicalRefFaradayReset').onclick=()=>{
    const p=teachingPresentation?.physical;if(!p)return;
    Object.assign(p,{faradayRadius:40,faradayY:5,faradayTilt:0,faradayAzimuth:0,faradayResolution:'standard'});physicalReferenceRender();
  };
  teachEl('physicalRefFaradayShow').onclick=()=>{
    const p=teachingPresentation?.physical;if(!p)return;p.worldFields=true;p.worldFaraday=true;setDimension('3d');physicalReferenceRender();
  };
  for(const id of ['physicalRefFluxSweep','physicalRefEmfSweep'])teachEl(id).onclick=e=>{
    const p=teachingPresentation?.physical;if(!p||p.faradaySweep==='none')return;
    const c=teachEl(id),r=c.getBoundingClientRect(),x=(e.clientX-r.left)*c.width/r.width,y=(e.clientY-r.top)*c.height/r.height;
    if(x<42||x>c.width-8||y<10||y>c.height-28)return;
    const values=FARADAY_SWEEP_VALUES[p.faradaySweep],q=values[0]+(values.at(-1)-values[0])*(x-42)/(c.width-50);
    const key=p.faradaySweep==='radius'?'faradayRadius':p.faradaySweep==='height'?'faradayY':'faradayTilt';
    p[key]=values.reduce((a,b)=>Math.abs(b-q)<Math.abs(a-q)?b:a);physicalReferenceRender();
  };
  teachEl('physicalRefFaradayExport').onclick=()=>{
    const p=teachingPresentation?.physical;if(!p||p.faradaySweep==='none')return;
    const csv=faradaySweepCSV(p,referenceFaradaySweep(p)),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    try{const a=document.createElement('a');a.href=url;a.download='plasma-faraday-experiment.csv';a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
  };
  teachEl('physicalRefFaraday').ontoggle=()=>{if(teachEl('physicalRefFaraday').open)referenceFaradayRender(teachingPresentation?.physical);};
  teachEl('physicalRefEnabled').onchange=e=>{if(teachingPresentation){teachingPresentation.physical.enabled=e.target.checked;physicalReferenceRender();}};
  teachEl('physicalRefPlay').onclick=()=>{
    if(referenceTimer!==null){referenceStop();return;}
    const p=teachingPresentation?.physical;if(!p||!p.enabled||p.mode!=='rf'||!(p.B||p.E||p.trace||p.scalarKind==='B'||p.scalarKind==='E'||p.profileKind==='B'||p.profileKind==='E'||p.gauss)||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const t=performance.now(),phase=p.phase;teachEl('physicalRefPlay').textContent='Pause slowed RF phase';teachEl('physicalRefPlay').setAttribute('aria-pressed','true');
    referenceTimer=setInterval(()=>{
      if(document.hidden||teachingPresentation?.physical!==p||!p.enabled||p.mode!=='rf'||!(p.B||p.E||p.trace||p.scalarKind==='B'||p.scalarKind==='E'||p.profileKind==='B'||p.profileKind==='E'||p.gauss)||window.matchMedia('(prefers-reduced-motion: reduce)').matches){referenceStop();return;}
      p.phase=Math.round((phase+(performance.now()-t)*.09)%360);physicalReferenceRender();
    },80);
  };
  for(const id of ['physicalRefB','physicalRefE','physicalRefHeat','physicalRefScalar']){
    const canvas=teachEl(id);canvas.onclick=e=>{
      const p=teachingPresentation?.physical;if(!p)return;const r=canvas.getBoundingClientRect();
      const v=(e.clientY-r.top)*canvas.height/r.height;if(id==='physicalRefScalar'&&v>202)return;
      p.probeU=Math.max(-135,Math.min(135,15*Math.round(((e.clientX-r.left)*320/r.width-160)/1.03/15)));
      p.probeV=Math.max(-90,Math.min(90,15*Math.round((106-v)/1.03/15)));physicalReferenceRender();
    };
  }
  // The pointer-based plots have equivalent keyboard sampling controls.
  const keyDelta=e=>({ArrowLeft:-1,ArrowRight:1,ArrowDown:-1,ArrowUp:1}[e.key]??0);
  for(const id of ['physicalRefB','physicalRefE','physicalRefHeat','physicalRefScalar','physicalRefProfile','physicalRefAtlas','physicalRefFluxSweep','physicalRefEmfSweep']){
    const c=teachEl(id);c.tabIndex=0;
    c.setAttribute('aria-label',c.getAttribute('aria-label')+'; use arrow keys to select samples');
    c.addEventListener('keydown',e=>{
      const p=teachingPresentation?.physical,delta=keyDelta(e);if(!p||!delta||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
      e.preventDefault();e.stopPropagation();
      if(id==='physicalRefProfile'){
        const q=referenceSurveyProfile(p);surveySelect(p,surveyCursor(p)+delta*q.step);
      }else if(id==='physicalRefAtlas'){
        const i=SURVEY_OFFSETS.reduce((best,x,j)=>Math.abs(x-p.offset)<Math.abs(SURVEY_OFFSETS[best]-p.offset)?j:best,0);p.offset=SURVEY_OFFSETS[Math.max(0,Math.min(SURVEY_OFFSETS.length-1,i+delta))];
      }else if(id==='physicalRefFluxSweep'||id==='physicalRefEmfSweep'){
        const values=FARADAY_SWEEP_VALUES[p.faradaySweep];if(!values)return;
        const k=p.faradaySweep==='radius'?'faradayRadius':p.faradaySweep==='height'?'faradayY':'faradayTilt',i=values.reduce((best,x,j)=>Math.abs(x-p[k])<Math.abs(values[best]-p[k])?j:best,0);
        p[k]=values[Math.max(0,Math.min(values.length-1,i+delta))];
      }else if(e.key==='ArrowLeft'||e.key==='ArrowRight')p.probeU=Math.max(-135,Math.min(135,p.probeU+delta*15));
      else p.probeV=Math.max(-90,Math.min(90,p.probeV+delta*15));
      physicalReferenceRender();
      referenceAnnounceSelection(id,p);
      teachingQueueRecovery();
    });
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)referenceStop();});
}
// plasma-reference-ui:end
