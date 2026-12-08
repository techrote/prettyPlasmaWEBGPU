import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseReferenceCSV} from '../tools/reference-export-fixture.mjs';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const scene=html.split('<!-- chamber-scene:begin -->')[1].split('<!-- chamber-scene:end -->')[0].match(/<script>([\s\S]*?)<\/script>/)[1];
const ui=html.slice(html.indexOf('// plasma-reference-ui:start'),html.indexOf('// plasma-reference-ui:end'));
function harness(){
  const elements=new Map();
  const element=id=>{
    if(!elements.has(id))elements.set(id,{id,width:480,height:252,open:false,checked:false,disabled:false,textContent:'',innerHTML:'',setAttribute(){},
      classList:{toggle(){}},getContext:()=>new Proxy({},{get:()=>()=>{},set:()=>true})});
    return elements.get(id);
  };
  return new Function('element','performance',scene+'\n'+ui+`
    const teachEl=element,window={matchMedia:()=>({matches:false})},document={hidden:false};
    teachingPresentation={physical:{...physicalReferenceDefault(''),enabled:true,neutral:true,electron:true,ion:true,production:true,slab:true,potential:true,sheath:true,impact:true,energy:true}};
    physicalReferenceRender();
    return {
      P:R,element,
      state:()=>structuredClone(teachingPresentation.physical),
      patch(values,render=true){Object.assign(teachingPresentation.physical,values);if(render)physicalReferenceRender();},
      render:physicalReferenceRender,
      export:kind=>referenceTrajectoryExport(kind),
      caches:()=>({population:referencePop,slab:referenceSlab,sheath:referenceSheath,energy:referenceEnergy,grid:referenceGrid}),
      builds:()=>({energy:referenceEnergyBuilds,grid:referenceBuilds}),
      packet:referenceTrajectoryPacket,
      excluded:()=>referenceGrid.samples.find(s=>!s.g),
      probe:()=>referenceGrid.samples.find(s=>s.u===teachingPresentation.physical.probeU&&s.v===teachingPresentation.physical.probeV),
      overrange(){const s=referenceGrid.samples.find(s=>s.u===teachingPresentation.physical.probeU&&s.v===teachingPresentation.physical.probeV);s.g={B:[0,0,0],A:[1e6,0,0]};}
    };
  `)(element,performance);
}
const close=(a,b,message='quantity agrees')=>assert.ok(Math.abs(a-b)<=1e-11*Math.max(1,Math.abs(b)),message+': '+a+' vs '+b);
const read=(h,kind)=>{const packet=h.export(kind);assert.ok(packet,kind+' available');return {...packet,...parseReferenceCSV(packet.csv)};};

test('four reference exports are rectangular finite tables of the full cached trajectories',()=>{
  const h=harness(),before=h.caches(),state=h.state(),builds=h.builds();
  for(const [kind,count,model] of [['population',801,'normalized-particle-balance/1'],['slab',48,'absorbing-ambipolar-slab/1'],['sheath',257,'collisionless-planar-sheath/1'],['energy',201,'normalized-electron-energy-balance/1']]){
    const data=read(h,kind);assert.equal(data.rows.length,count);assert.equal(data.filename,'plasma-reference-'+kind+'.csv');
    assert.ok(data.rows.every(row=>row.reference_model===model&&(row.limitations.includes('reactor')||kind==='slab'&&row.limitations.includes('independent'))));
    assert.ok(Buffer.byteLength(data.csv)<1024*1024,'bounded explicit download');
  }
  assert.deepEqual(h.state(),state,'export preserves presentation inputs');assert.deepEqual(h.builds(),builds,'no hidden model build');
  for(const key of ['population','slab','sheath','energy'])assert.equal(h.caches()[key],before[key],key+' cache retained');
});

test('population export identifies current coefficients, normalized time and paired source/loss',()=>{
  const h=harness();h.patch({rate:2.7,loss:.65,popSeed:.13,popTime:3.4});
  const data=read(h,'population'),expected=h.P.populationCurve({k:2.7,loss:.65,tauG:2},{seed:.13});
  for(let i=0;i<data.rows.length;i++){
    const row=data.rows[i],ref=expected[i];
    close(+row.time_tau,ref.t);close(+row.neutral_n_over_nref,ref.g);close(+row.electron_n_over_nref,ref.p);close(+row.ion_n_over_nref,ref.p);
    close(+row.pair_source_over_nref_per_tau,2.7*ref.g*ref.p);close(+row.pair_loss_over_nref_per_tau,.65*ref.p);close(+row.neutral_feed_over_nref_per_tau,(1-ref.g)/2);
    assert.equal(row.selected_time_tau,'3.4');assert.equal(row.ionization_k_normalized,'2.7');assert.equal(row.initial_pairs_over_nref,'0.13');
  }
  h.patch({rate:3.1},false);assert.equal(h.export('population'),null,'unrendered coefficient cannot label an older curve');
  h.render();assert.equal(read(h,'population').rows[0].ionization_k_normalized,'3.1');
  h.patch({popSeed:0});assert.ok(read(h,'population').rows.every(row=>+row.electron_n_over_nref===0&&+row.pair_source_over_nref_per_tau===0));
});

test('slab export converts the current width and diffusivity while retaining numerical cell averages',()=>{
  const h=harness();h.patch({slabTheta:.23,slabWidth:150,slabD:2.7});
  const before=h.caches().slab,first=read(h,'slab');
  close(+first.rows[0].illustrative_time_s,.23*.15**2/2.7);close(+first.rows.at(-1).cell_center_m,47.5*.15/48);
  h.patch({slabWidth:20,slabD:.1});const second=read(h,'slab');assert.equal(h.caches().slab,before);
  for(let i=0;i<second.rows.length;i++){
    const row=second.rows[i];close(+row.illustrative_time_s,.23*.02**2/.1);close(+row.cell_center_m,(i+.5)*.02/48);
    assert.equal(row.numerical_n_over_nref,first.rows[i].numerical_n_over_nref);close(+row.analytical_n_over_nref,before.data.exact[i]);
    close(+row.remaining_inventory_over_nref_L + +row.left_absorbed_over_nref_L + +row.right_absorbed_over_nref_L,+row.initial_inventory_over_nref_L);
  }
  h.patch({slabTheta:.3},false);assert.equal(h.export('slab'),null);h.render();assert.equal(read(h,'slab').rows[0].theta,'0.3');
});

test('sheath CSV preserves physical axes, density units, ion energy and edge-to-wall sign',()=>{
  const h=harness();h.patch({sheathTe:4.5,sheathLogN:14.75,sheathM:1.7,sheathEdge:.125,wallDrop:5.75});
  const data=read(h,'sheath'),ns=10**14.75,s=h.caches().sheath.data;
  for(let i=0;i<data.rows.length;i++){
    const row=data.rows[i],ref=s.data[i];
    close(+row.distance_m,ref.xi*s.lambda);close(+row.ion_density_per_m3,ref.ni*ns);close(+row.electron_density_per_m3,ref.ne*ns);
    close(+row.potential_relative_to_edge_V,-4.5*ref.psi);close(+row.charge_density_C_per_m3,h.P.C.e*ns*(ref.ni-ref.ne));
    close(+row.electric_field_edge_to_wall_V_per_m,4.5*ref.field/s.lambda);close(+row.ion_speed_m_per_s,ref.speed*s.cs);
    assert.equal(row.coordinate_direction,'edge_to_wall');assert.equal(row.wall_mode,'prescribed');assert.equal(row.entry_Mach,'1.7');
  }
  close(+data.rows.at(-1).ion_kinetic_energy_eV - +data.rows[0].ion_kinetic_energy_eV,4.5*5.75);
  h.patch({wallDrop:0});const floating=read(h,'sheath').rows[0];assert.equal(floating.wall_mode,'floating');
  close(+floating.electron_flux_per_m2_per_s,+floating.ion_flux_per_m2_per_s);
  h.patch({sheathLogN:15.25},false);assert.equal(h.export('sheath'),null);
});

test('manual energy CSV leaves undefined temperature and unscaled seconds empty and preserves both ledgers',()=>{
  const h=harness();h.patch({energyH:42,energyK:5.5,energyLoss:.65,energyCooling:2.25,energySeed:.07,energyTe0:4.5,energyTime:5.2});
  const data=read(h,'energy'),curve=h.caches().energy.data;
  for(let i=0;i<data.rows.length;i++){
    const row=data.rows[i],ref=curve.rows[i];
    assert.equal(row.input_source,'manual');assert.equal(row.illustrative_seconds_per_tau,'');assert.equal(row.illustrative_time_s,'');assert.equal(row.probe_x_scene,'');
    assert.equal(row.selected_time_tau,'5.2');close(+row.electron_energy_eV_per_reference_particle,ref.U);close(+row.electron_temperature_eV,ref.Te);
    close(+row.energy_balance_residual_eV_per_reference_particle,ref.energyResidual);close(+row.particle_balance_residual,ref.particleResidual);
    close(+row.absorbed_eV_per_reference_particle,ref.absorb);close(+row.wall_energy_eV_per_reference_particle,ref.wallEnergy);
  }
  h.patch({energyH:43},false);assert.equal(h.export('energy'),null);h.render();assert.equal(read(h,'energy').rows[0].heating_eV_per_electron_per_tau,'43');
  h.patch({energySeed:0});assert.ok(read(h,'energy').rows.every(row=>row.electron_temperature_eV===''&&+row.pair_n_over_nref===0));
});

test('one-way probe export follows current inputs and refuses excluded or overrange probes even with an older valid curve',()=>{
  const h=harness();h.patch({energyUseProbe:true,plane:'vertical',angle:0,offset:0,probeU:30,probeV:30,collision:1.5,scale:.8});
  const cached=h.caches().energy,probe=h.probe(),data=read(h,'energy'),input=h.P.probeEnergyInput(probe.g,.0008,1.5e6,'rf');
  close(+data.rows[0].heating_eV_per_electron_per_tau,input.heating);close(+data.rows[0].probe_absorption_eV_per_electron_per_s,input.rawEVPerS);
  assert.equal(data.rows[0].illustrative_seconds_per_tau,'0.0001');close(+data.rows.at(-1).illustrative_time_s,.002);
  assert.deepEqual(['x','y','z'].map(axis=>+data.rows[0]['probe_'+axis+'_scene']),probe.point);
  h.patch({phase:270,polarity:-1,scale:2});assert.equal(h.caches().energy,cached);
  assert.equal(read(h,'energy').rows[0].length_m_per_scene_unit,'0.002');
  h.patch({collision:2},false);assert.equal(h.export('energy'),null,'old heating cannot be relabeled');h.render();
  const valid=h.caches().energy,excluded=h.excluded();assert.ok(excluded);
  h.patch({probeU:excluded.u,probeV:excluded.v});assert.equal(h.caches().energy,valid,'old useful curve may remain cached');
  assert.equal(h.export('energy'),null,'excluded probe cannot export the old curve');assert.equal(h.element('physicalRefEnergyExport').disabled,true);
  h.patch({probeU:30,probeV:30});assert.ok(h.export('energy'));h.overrange();h.render();
  assert.equal(h.export('energy'),null,'outside-domain heating cannot export the old curve');assert.equal(h.element('physicalRefEnergyExport').disabled,true);
});

test('disabled instruments and corrupt cached numeric values cannot produce misleading downloads',()=>{
  const h=harness();h.patch({neutral:false,electron:false,ion:false,production:false,slab:false,potential:false,sheath:false,impact:false,energy:false});
  for(const kind of ['population','slab','sheath','energy'])assert.equal(h.export(kind),null);
  h.patch({enabled:false});for(const kind of ['population','slab','sheath','energy'])assert.equal(h.export(kind),null);
  h.patch({enabled:true,neutral:true});h.caches().population.rows[0].g=NaN;assert.throws(()=>h.export('population'),/Nonfinite/);
  assert.equal(h.export('unknown'),null);
});

test('CSV string escaping and nullable cells survive an independent parser',()=>{
  const h=harness(),data=h.packet('population',{reference_model:'quote " and, comma',limitations:'line\nbreak'},['temperature','finite'],[[null,1.5]]);
  assert.deepEqual(parseReferenceCSV(data.csv).rows,[{reference_model:'quote " and, comma',limitations:'line\nbreak',temperature:'',finite:'1.5'}]);
  assert.throws(()=>h.packet('population',{},['one'],[[1,2]]),/Incomplete/);
  assert.throws(()=>h.packet('population',{},['one'],[[undefined]]),/Missing/);
});

test('export confirmations survive phase playback and clear on relevant dataset changes',()=>{
  const h=harness(),names=['Population','Slab','Sheath','Energy'];
  for(const name of names)h.element('physicalRef'+name+'ExportStatus').textContent='Samples exported.';
  for(const change of [{phase:90},{phase:180},{polarity:-1},{opacity:.2},{units:'relative'}])h.patch(change);
  for(const name of names)assert.equal(h.element('physicalRef'+name+'ExportStatus').textContent,'Samples exported.');
  for(const [name,change] of [['Population',{rate:3}],['Slab',{slabWidth:200}],['Sheath',{wallDrop:4}],['Energy',{energyH:35}]]){
    h.patch(change);assert.equal(h.element('physicalRef'+name+'ExportStatus').textContent,'',name+' changed data clears status');
  }
  h.patch({energyUseProbe:true,plane:'vertical',angle:0,offset:0,probeU:30,probeV:30});h.element('physicalRefEnergyExportStatus').textContent='Samples exported.';
  h.patch({phase:270,polarity:1});assert.equal(h.element('physicalRefEnergyExportStatus').textContent,'Samples exported.');
  h.patch({collision:2});assert.equal(h.element('physicalRefEnergyExportStatus').textContent,'');
});
