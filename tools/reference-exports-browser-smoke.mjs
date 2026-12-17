// Actual offline Canvas controls and filesystem downloads. No GPU, hardware
// performance or calibrated-plasma claim is made by this witness.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {findChromium,launchBrowser} from './browser-session.mjs';
import {parseReferenceCSV} from './reference-export-fixture.mjs';
import {assertDiagnosticOutput} from './diagnostic-paths.mjs';

const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const protectedFiles=[file,new URL(import.meta.url),...['browser-session.mjs','reference-export-fixture.mjs','diagnostic-paths.mjs'].map(name=>new URL('./'+name,import.meta.url))];
const report=assertDiagnosticOutput(process.argv[2]||'plasma-reference-exports.json',protectedFiles);
const screenshot=assertDiagnosticOutput(report+'.png',protectedFiles),artifacts=assertDiagnosticOutput(report+'.files',protectedFiles);
const labels=['population-current','population-zero-seed','slab-current','slab-scale-change','sheath-current','sheath-floating',
  'energy-manual','energy-zero-seed','energy-probe','energy-probe-phase-scale','energy-probe-off','energy-probe-restored'];
const csvFiles=new Map(labels.map(label=>[label,assertDiagnosticOutput(path.join(artifacts,label+'.csv'),protectedFiles)]));
if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No browser executable');
  console.log('SKIP reference export browser witness: no Chromium');process.exit(0);
}
fs.mkdirSync(path.dirname(report),{recursive:true});fs.mkdirSync(artifacts,{recursive:true});
const downloads=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-reference-downloads-'));
const browser=await launchBrowser({file,mode:'canvas',width:1440,height:1000});
const {evaluate:run,call,until}=browser,observations=[];
const hash=text=>createHash('sha256').update(text).digest('hex');
const near=(a,b)=>assert.ok(Math.abs(Number(a)-Number(b))<=1e-11*Math.max(1,Math.abs(Number(b))),String(a)+' versus '+String(b));
const names={population:'Population',slab:'Slab',sheath:'Sheath',energy:'Energy'};
try{
  await until(()=>run("document.readyState==='complete'&&document.getElementById('status')?.textContent.includes('Canvas mode')"));
  await call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  await run(`(()=>{
    const mode=document.getElementById('presentationMode');mode.value='teaching';mode.dispatchEvent(new Event('change'));
    teachingApply(teachingGallery.steps.findIndex(step=>step.id==='population-balance'));
    window.setReferenceWitnessInputs=values=>{
      for(const [key,value] of Object.entries(values)){
        const input=document.querySelector('[data-phys="'+key+'"]');if(!input)throw Error('Missing actual input '+key);
        if(input.type==='checkbox')input.checked=value;else input.value=String(value);
        input.dispatchEvent(new Event(typeof input.oninput==='function'?'input':'change',{bubbles:true}));
      }
    };
    setReferenceWitnessInputs({neutral:true,electron:true,ion:true,production:true,slab:true,potential:true,sheath:true,impact:true,energy:true});
    return true;
  })()`);
  const set=values=>run('setReferenceWitnessInputs('+JSON.stringify(values)+');true');
  async function download(kind,label){
    const saved=csvFiles.get(label);assert.ok(saved,'CSV destination must be enumerated before browser launch');
    const filename='plasma-reference-'+kind+'.csv',target=path.join(downloads,filename);
    fs.rmSync(target,{force:true});
    // Deliberate native key activations, separated in time, exercise real
    // downloads without a synthetic subsecond burst of automatic anchors.
    await new Promise(resolve=>setTimeout(resolve,200));
    await run(`(()=>{
      document.getElementById('referenceJumpSelect').value=${JSON.stringify(kind)};document.getElementById('referenceJumpOpen').click();
      const button=document.getElementById('physicalRef${names[kind]}Export');button.scrollIntoView({block:'center',behavior:'instant'});button.focus();
      if(button.disabled||!button.offsetWidth||!button.offsetHeight)throw Error('Export button not available');
      const handler=button.onclick;window.referenceDownloadWitness=null;
      button.onclick=function(event){
        try{
          const simBefore=JSON.stringify(sim),lessonBefore=JSON.stringify(teachingPresentation),refs=[referencePop,referenceSlab,referenceSheath,referenceEnergy,referenceGrid],builds=[referenceBuilds,referenceEnergyBuilds];
          handler.call(this,event);
          if(JSON.stringify(sim)!==simBefore||JSON.stringify(teachingPresentation)!==lessonBefore)throw Error('Export changed process or lesson state');
          if(refs.some((value,i)=>value!==[referencePop,referenceSlab,referenceSheath,referenceEnergy,referenceGrid][i])||JSON.stringify(builds)!==JSON.stringify([referenceBuilds,referenceEnergyBuilds]))throw Error('Export rebuilt model data');
          const r=button.getBoundingClientRect(),panel=button.closest('.physical-view')||document.getElementById('physicalRefEnergyView'),bounds=panel.getBoundingClientRect(),status=document.getElementById('physicalRef${names[kind]}ExportStatus');
          window.referenceDownloadWitness={p:structuredClone(teachingPresentation.physical),status:status.textContent,
            layout:{width:r.width,panelWidth:panel.clientWidth,panelOverflowPixels:Math.max(0,panel.scrollWidth-panel.clientWidth),overflow:r.left<bounds.left-1||r.right>bounds.right+1||status.scrollWidth>status.clientWidth+1},
            data:${kind==='population'?'referencePop.rows':kind==='slab'?'referenceSlab.data':kind==='sheath'?'referenceSheath.data':'referenceEnergy.data.rows'}};
        }catch(error){window.referenceDownloadWitness={error:error.message};}
        finally{button.onclick=handler;}
      };
      return document.activeElement===button;
    })()`);
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13,text:'\r'});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});
    const observed=await until(()=>run('window.referenceDownloadWitness'));assert.equal(observed.error,undefined,observed.error);
    try{await until(()=>fs.existsSync(target)&&fs.statSync(target).size>0&&!fs.existsSync(target+'.crdownload'));}
    catch(error){throw Error(label+': '+error.message+'; actual download files: '+fs.readdirSync(downloads).join(', '));}
    const csv=fs.readFileSync(target,'utf8'),parsed=parseReferenceCSV(csv);
    assert.match(observed.status,new RegExp('^'+parsed.rows.length+' reference samples prepared · CSV download requested\\.$'));
    assert.equal(observed.layout.overflow,false,'export controls fit the teaching panel');
    assert.ok(observed.layout.width<=observed.layout.panelWidth+1);
    fs.writeFileSync(saved,csv);
    observations.push({label,kind,rows:parsed.rows.length,columns:parsed.headers.length,bytes:Buffer.byteLength(csv),sha256:hash(csv),file:saved,layout:observed.layout,stateUnchanged:true,cacheReused:true});
    return {...parsed,...observed};
  }

  await set({rate:2.7,loss:.65,popSeed:.13,popTime:3.4});
  const pop=await download('population','population-current');assert.equal(pop.rows.length,801);
  for(let i=0;i<pop.rows.length;i++){
    const row=pop.rows[i],expected=pop.data[i];assert.equal(row.ionization_k_normalized,'2.7');assert.equal(row.paired_loss_per_tau,'0.65');assert.equal(row.selected_time_tau,'3.4');
    near(row.time_tau,expected.t);near(row.neutral_n_over_nref,expected.g);near(row.electron_n_over_nref,expected.p);near(row.ion_n_over_nref,expected.p);
  }
  await set({B:true});await run("window.referenceExportStartPhase=teachingPresentation.physical.phase;document.getElementById('physicalRefPlay').click();true");
  await until(()=>run('Math.abs(teachingPresentation.physical.phase-window.referenceExportStartPhase)>10'));
  const playback=await run("({phase:teachingPresentation.physical.phase,playing:referenceTimer!==null,status:document.getElementById('physicalRefPopulationExportStatus').textContent})");
  assert.equal(playback.playing,true);assert.equal(playback.status,'801 reference samples prepared · CSV download requested.','phase playback retains a readable download-request confirmation');
  await run("document.getElementById('physicalRefPlay').click();true");await set({B:false,rate:1.2,popSeed:0});
  assert.equal(await run("document.getElementById('physicalRefPopulationExportStatus').textContent"),'','changed exported data clears its confirmation');
  const zeroPop=await download('population','population-zero-seed');
  assert.ok(zeroPop.rows.every(row=>row.ionization_k_normalized==='1.2'&&row.electron_n_over_nref==='0'&&row.pair_source_over_nref_per_tau==='0'));

  await set({slabTheta:.23,slabWidth:150,slabD:2.7});const slab=await download('slab','slab-current');assert.equal(slab.rows.length,48);
  for(let i=0;i<slab.rows.length;i++){
    const row=slab.rows[i];near(row.numerical_n_over_nref,slab.data.final[i]);near(row.analytical_n_over_nref,slab.data.exact[i]);near(row.cell_center_m,(i+.5)*.15/48);near(row.illustrative_time_s,.23*.15**2/2.7);
  }
  await set({slabWidth:20,slabD:.1});const scaledSlab=await download('slab','slab-scale-change');
  assert.deepEqual(scaledSlab.data.final,slab.data.final);near(scaledSlab.rows[0].illustrative_time_s,.23*.02**2/.1);near(scaledSlab.rows.at(-1).cell_center_m,47.5*.02/48);

  await set({sheathTe:4.5,sheathLogN:14.75,sheathM:1.7,sheathEdge:.125,wallDrop:5.75});const sheath=await download('sheath','sheath-current');assert.equal(sheath.rows.length,257);
  for(let i=0;i<sheath.rows.length;i++){
    const row=sheath.rows[i],expected=sheath.data.data[i];assert.equal(row.wall_mode,'prescribed');near(row.edge_density_per_m3,10**14.75);
    near(row.distance_m,expected.xi*sheath.data.lambda);near(row.potential_relative_to_edge_V,-4.5*expected.psi);near(row.ion_density_per_m3,expected.ni*10**14.75);near(row.ion_kinetic_energy_eV,expected.ionEV);
  }
  await set({wallDrop:0,sheathPhysicalX:true});const floating=await download('sheath','sheath-floating');assert.equal(floating.rows[0].wall_mode,'floating');
  near(floating.rows[0].ion_flux_per_m2_per_s,floating.rows[0].electron_flux_per_m2_per_s);

  await set({energyH:42,energyK:5.5,energyLoss:.65,energyCooling:2.25,energySeed:.07,energyTe0:4.5,energyTime:5.2});
  const energy=await download('energy','energy-manual');assert.equal(energy.rows.length,201);
  for(let i=0;i<energy.rows.length;i++){
    const row=energy.rows[i],expected=energy.data[i];assert.equal(row.input_source,'manual');assert.equal(row.illustrative_time_s,'');assert.equal(row.illustrative_seconds_per_tau,'');
    assert.equal(row.heating_eV_per_electron_per_tau,'42');assert.equal(row.selected_time_tau,'5.2');near(row.electron_temperature_eV,expected.Te);near(row.electron_energy_eV_per_reference_particle,expected.U);
  }
  await set({energySeed:0});const empty=await download('energy','energy-zero-seed');assert.ok(empty.rows.every(row=>row.electron_temperature_eV===''&&row.pair_n_over_nref==='0'));
  await set({energySeed:.07,energyUseProbe:true,plane:'vertical',angle:0,offset:0,probeU:30,probeV:30,collision:1.5,scale:.8,mode:'rf'});
  const probe=await download('energy','energy-probe');assert.equal(probe.rows[0].illustrative_seconds_per_tau,'0.0001');near(probe.rows.at(-1).illustrative_time_s,.002);
  const expectedProbe=await run('(()=>{const p=teachingPresentation.physical,s=referenceGrid.samples.find(s=>s.u===p.probeU&&s.v===p.probeV);return {point:s.point,input:R.probeEnergyInput(s.g,p.scale*.001,p.collision*1e6,p.mode)};})()');
  near(probe.rows[0].heating_eV_per_electron_per_tau,expectedProbe.input.heating);near(probe.rows[0].probe_absorption_eV_per_electron_per_s,expectedProbe.input.rawEVPerS);
  assert.deepEqual(['x','y','z'].map(axis=>+probe.rows[0]['probe_'+axis+'_scene']),expectedProbe.point);
  await set({phase:270,polarity:-1,scale:2});const phaseProbe=await download('energy','energy-probe-phase-scale');
  assert.equal(phaseProbe.rows[0].length_m_per_scene_unit,'0.002');assert.deepEqual(phaseProbe.data,probe.data);
  await set({mode:'off'});const off=await download('energy','energy-probe-off');assert.equal(off.rows[0].heating_eV_per_electron_per_tau,'0');assert.equal(off.rows[0].drive_mode,'off');
  await set({mode:'rf'});

  const excluded=await run('(()=>{const s=referenceGrid.samples.find(s=>!s.g);return s?{u:s.u,v:s.v}:null;})()');assert.ok(excluded);
  await set({probeU:excluded.u,probeV:excluded.v});
  const stale=await run(`(()=>{
    let calls=0;const create=URL.createObjectURL;URL.createObjectURL=function(...args){calls++;return create.apply(this,args);};
    try{
      const retained=!!referenceEnergy,button=document.getElementById('physicalRefEnergyExport');button.click();
      // Call the actual handler as well as the disabled button, proving the
      // second guard does not depend on native disabled-control behavior.
      button.onclick();
      return {retained,disabled:button.disabled,calls,status:document.getElementById('physicalRefEnergyExportStatus').textContent,input:document.getElementById('physicalRefEnergyInput').textContent};
    }finally{URL.createObjectURL=create;}
  })()`);
  assert.equal(stale.retained,true);assert.equal(stale.disabled,true);assert.equal(stale.calls,0);assert.match(stale.input,/Probe excluded/);
  await set({probeU:30,probeV:30});const restored=await download('energy','energy-probe-restored');assert.deepEqual(restored.data,phaseProbe.data);

  // Inspect actual export controls at a narrower viewport as well.
  await call('Emulation.setDeviceMetricsOverride',{width:720,height:900,deviceScaleFactor:1,mobile:false});
  const narrow=await run(`(()=>{
    document.getElementById('referenceJumpSelect').value='energy';document.getElementById('referenceJumpOpen').click();
    const button=document.getElementById('physicalRefEnergyExport');button.scrollIntoView({block:'center',behavior:'instant'});
    const panel=document.getElementById('physicalRefEnergyView'),r=button.getBoundingClientRect(),bounds=panel.getBoundingClientRect();return {buttonWidth:r.width,panelWidth:panel.clientWidth,panelOverflowPixels:Math.max(0,panel.scrollWidth-panel.clientWidth),overflow:r.left<bounds.left-1||r.right>bounds.right+1};
  })()`);
  assert.equal(narrow.overflow,false);assert.ok(narrow.buttonWidth<=narrow.panelWidth+1);
  const shot=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(screenshot,Buffer.from(shot.data,'base64'));
  assert.deepEqual(browser.errors,[]);
  fs.writeFileSync(report,JSON.stringify({sourceSha256:hash(fs.readFileSync(file)),browser:browser.version,mode:'forced Canvas fallback',observations,playback,excludedGuard:stale,narrow,errors:browser.errors},null,2)+'\n');
  console.log('PASS '+observations.length+' actual reference CSV downloads, current units/parameters, empty temperature, probe exclusion, cache reuse and unchanged process; report '+report);
}finally{await browser.close();fs.rmSync(downloads,{recursive:true,force:true});}
