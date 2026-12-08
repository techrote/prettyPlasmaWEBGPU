// Actual offline Chromium controls and Canvas pixels. No GPU timing claim.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {findChromium,launchBrowser} from './browser-session.mjs';
import {assertDiagnosticOutput} from './diagnostic-paths.mjs';
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const report=assertDiagnosticOutput(process.argv[2]||'plasma-reference-cache-browser.json',[
  file,new URL(import.meta.url),new URL('./browser-session.mjs',import.meta.url),new URL('./diagnostic-paths.mjs',import.meta.url)
]);
if(!findChromium()){
  if(process.env.REQUIRE_BROWSER==='1')throw Error('No browser executable');
  console.log('SKIP reference cache browser witness: no Chromium');process.exit(0);
}
const browser=await launchBrowser({file,width:1440,height:1000});
const run=browser.evaluate;
const evidence={scope:'Actual offline Canvas controls, retained-versus-fresh pixels, CPU model-cache dependencies and renderer geometry-cache fixture; no shader execution or physical GPU qualification',
  browser:browser.version.product,htmlSHA256:createHash('sha256').update(fs.readFileSync(file)).digest('hex')};
try{
  await browser.until(()=>run("document.readyState==='complete'&&typeof referenceCachedPlot==='function'&&document.getElementById('status').textContent.includes('Canvas mode')"));
  await run(`(()=>{
    const mode=document.getElementById('presentationMode');mode.value='teaching';mode.dispatchEvent(new Event('change',{bubbles:true}));
    const lesson=document.getElementById('teachingSelect');lesson.value=String(teachingGallery.steps.findIndex(s=>s.id==='limitations'));lesson.dispatchEvent(new Event('change',{bubbles:true}));
    Object.assign(teachingPresentation.physical,{B:true,E:true,heat:true,trace:true,neutral:true,electron:true,ion:true,production:true,potential:true,sheath:true,impact:true,slab:true,energy:true,profileKind:'B',profileAtlas:true,gauss:true,gaussConvergence:true,faradaySweep:'radius'});
    document.getElementById('physicalRefFaraday').open=true;physicalReferenceRender();
    const ids=['physicalRefPopulation','physicalRefSlab','physicalRefPotential','physicalRefDensity','physicalRefImpact','physicalRefGaussErrors'];
    const original=refPlot,counts={};refPlot=function(id,...args){counts[id]=(counts[id]||0)+1;return original(id,...args);};
    const edit=(key,value)=>{const e=referenceInputs.get(key);if(!e)throw Error('Missing actual control '+key);if(e.type==='checkbox')e.checked=value;else e.value=String(value);e.dispatchEvent(new Event(e.oninput?'input':'change',{bubbles:true}));};
    const pixels=()=>Object.fromEntries(ids.map(id=>[id,document.getElementById(id).toDataURL()]));
    const clearCounts=()=>{for(const key of Object.keys(counts))delete counts[key];};
    const fresh=()=>{referencePlotDrawKeys.clear();referenceGaussDrawKey=null;physicalReferenceRender();return pixels();};
    const compareFresh=label=>{const retained=pixels(),current=fresh();for(const id of ids)if(retained[id]!==current[id])throw Error('Stale Canvas '+id+' after '+label);};
    const refs=()=>({grid:referenceGrid,trace:referenceTrace,population:referencePop,slab:referenceSlab,sheath:referenceSheath,energy:referenceEnergy,survey:referenceSurvey,atlas:referenceAtlas,disk:referenceDisk,sweep:referenceDiskSweep,gauss:referenceGauss});
    const builds=()=>({grid:referenceBuilds,energy:referenceEnergyBuilds,survey:referenceSurveyBuilds,atlas:referenceAtlasBuilds,disk:referenceFaradayBuilds,sweep:referenceDiskSweepBuilds,gauss:referenceGaussBuilds});
    const process=()=>JSON.stringify({rfOn:sim.rfOn,running:sim.running,icpPower:sim.icpPower,biasPower:sim.biasPower,flows:sim.flows,etchDepth:sim.etchDepth,maskRemain:sim.maskRemain,processTime:sim.processTime});
    window.__referenceCacheAudit={ids,counts,edit,pixels,clearCounts,fresh,compareFresh,refs,builds,process,baseline:structuredClone(teachingPresentation.physical),session:teachingSessionSnapshot(),processBefore:process()};
  })()`);
  evidence.phase=await run(`(()=>{
    const a=__referenceCacheAudit;for(let i=0;i<12;i++)a.edit('phase',i*15);
    const before=a.refs(),builds=a.builds(),pixels=a.pixels(),times=[];a.clearCounts();
    for(let i=0;i<48;i++){const start=performance.now();a.edit('phase',(i*15)%360);times.push(performance.now()-start);}
    const after=a.refs(),same=Object.keys(before).every(key=>before[key]===after[key]);
    const retained=a.ids.every(id=>a.pixels()[id]===pixels[id]),counts=structuredClone(a.counts);
    a.compareFresh('RF phase');times.sort((x,y)=>x-y);
    return {sameNumericalObjects:same,samePixels:retained,buildsBefore:builds,buildsAfter:a.builds(),counts,events:times.length,cpuEventMs:{p50:times[23],p95:times[45],max:times.at(-1)}};
  })()`);
  assert.ok(evidence.phase.sameNumericalObjects&&evidence.phase.samePixels);
  assert.deepEqual(evidence.phase.buildsAfter,evidence.phase.buildsBefore);
  for(const id of ['physicalRefPopulation','physicalRefSlab','physicalRefPotential','physicalRefDensity','physicalRefImpact','physicalRefGaussErrors'])assert.equal(evidence.phase.counts[id]||0,0,id+' redraw on phase');

  evidence.presentation=await run(`(()=>{
    const a=__referenceCacheAudit,before=a.refs(),pixels=a.pixels(),orbit=teachingPresentation.orbit.slice();a.clearCounts();
    for(const key of ['ArrowRight','ArrowUp','+'])document.getElementById('scene3d').dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
    const cameraMoved=JSON.stringify(orbit)!==JSON.stringify(teachingPresentation.orbit);
    for(const [key,value]of [['scale',2],['units','relative'],['opacity',.2]])a.edit(key,value);
    physicalReferenceRender();const after=a.refs();
    const same=Object.keys(before).every(key=>before[key]===after[key]),retained=a.ids.every(id=>a.pixels()[id]===pixels[id]);
    return {cameraMoved,sameNumericalObjects:same,samePixels:retained,staticDraws:a.ids.reduce((n,id)=>n+(a.counts[id]||0),0)};
  })()`);
  assert.ok(evidence.presentation.cameraMoved&&evidence.presentation.sameNumericalObjects&&evidence.presentation.samePixels);
  assert.equal(evidence.presentation.staticDraws,0);

  const beforeResize=await run("__referenceCacheAudit.pixels()");
  await browser.call('Emulation.setDeviceMetricsOverride',{width:740,height:900,deviceScaleFactor:1,mobile:false});
  const afterResize=await run("physicalReferenceRender();__referenceCacheAudit.pixels()");
  assert.deepEqual(afterResize,beforeResize,'CSS viewport resize preserves intrinsic Canvas pixels');
  await browser.call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  evidence.cssResize=true;

  evidence.dependencies=await run(`(()=>{
    const a=__referenceCacheAudit,cases=[['rate',3],['loss',.7],['popSeed',0],['popTime',3.2],['neutral',false],['electron',false],['ion',false],['production',false],['alphaneutral',.2],['alphaelectron',0],['alphaion',.4],['alphaproduction',.3],['slabTheta',.2],['slabWidth',150],['slabD',2.5],['wallDrop',4],['sheathTe',5],['sheathLogN',16],['sheathM',1.6],['sheathEdge',.1],['sheathPhysicalX',true],['potential',false],['sheath',false],['impact',false],['alphapotential',.2],['alphasheath',0],['alphaimpact',.3]];
    for(const [key,value]of cases){a.edit(key,value);a.compareFresh(key);a.edit(key,a.baseline[key]);a.compareFresh('restored '+key);}
    return {changedControls:cases.map(row=>row[0]),freshPixelComparisons:cases.length*2};
  })()`);
  assert.equal(evidence.dependencies.freshPixelComparisons,54);

  evidence.intrinsicResize=await run(`(()=>{
    const a=__referenceCacheAudit,before=a.refs(),rows=[];
    for(const id of a.ids){const c=document.getElementById(id),w=c.width,h=c.height;a.clearCounts();c.width+=40;c.height+=20;physicalReferenceRender();
      const count=a.counts[id]||0,other=a.ids.filter(x=>x!==id).reduce((n,x)=>n+(a.counts[x]||0),0);a.compareFresh('intrinsic resize '+id);
      rows.push({id,count,other});c.width=w;c.height=h;physicalReferenceRender();}
    const after=a.refs();return {rows,sameNumericalObjects:Object.keys(before).every(key=>before[key]===after[key])};
  })()`);
  assert.ok(evidence.intrinsicResize.sameNumericalObjects);
  for(const row of evidence.intrinsicResize.rows){assert.equal(row.count,1,row.id);assert.equal(row.other,0,row.id+' affects other static charts');}

  evidence.restore=await run(`(()=>{
    const a=__referenceCacheAudit;teachingRestoreSession(a.session);const pixels=a.pixels();
    a.edit('rate',3.5);a.edit('sheathTe',7);a.edit('slabTheta',.3);teachingRestoreSession(a.session);
    const restored=a.ids.every(id=>a.pixels()[id]===pixels[id]);a.compareFresh('session restore');
    document.getElementById('physicalRefEnabled').checked=false;document.getElementById('physicalRefEnabled').dispatchEvent(new Event('change',{bubbles:true}));
    document.getElementById('physicalRefEnabled').checked=true;document.getElementById('physicalRefEnabled').dispatchEvent(new Event('change',{bubbles:true}));
    const enabled=a.ids.every(id=>a.pixels()[id]===pixels[id]);
    const mode=document.getElementById('presentationMode');mode.value='laboratory';mode.dispatchEvent(new Event('change',{bubbles:true}));mode.value='teaching';mode.dispatchEvent(new Event('change',{bubbles:true}));
    const reopened=a.ids.every(id=>a.pixels()[id]===pixels[id]);a.compareFresh('reopened teaching mode');
    return {restored,enabled,reopened};
  })()`);
  assert.ok(Object.values(evidence.restore).every(Boolean));

  evidence.probeEnergy=await run(`(()=>{
    const a=__referenceCacheAudit;for(const [key,value]of [['plane','vertical'],['angle',0],['offset',0],['probeU',30],['probeV',30],['energyUseProbe',true]])a.edit(key,value);
    const p=teachingPresentation.physical,initial=referenceEnergy,builds=referenceEnergyBuilds;
    a.edit('phase',90);a.edit('scale',2);const reused=initial===referenceEnergy&&referenceEnergyBuilds===builds;
    const validate=()=>{const grid=referenceSamples(p),s=grid.samples.find(s=>s.u===p.probeU&&s.v===p.probeV),q=R.probeEnergyInput(s?.g,p.scale*.001,p.collision*1e6,p.mode);if(q.status!=='ok')throw Error('Expected valid probe');const expected=R.energyCurve({H:q.heating,kappa:p.energyK,loss:p.energyLoss,cooling:p.energyCooling},{seed:p.energySeed,Te0:p.energyTe0});if(JSON.stringify(expected)!==JSON.stringify(referenceEnergy.data))throw Error('Stale probe-driven trajectory');};
    a.edit('collision',2);validate();const collisionChanged=referenceEnergy!==initial;
    const grid=referenceSamples(p),excluded=grid.samples.find(s=>!s.g);if(!excluded)throw Error('Missing conductor-near fixture');
    const click=(u,v)=>{const c=document.getElementById('physicalRefB'),r=c.getBoundingClientRect();c.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+(160+u*1.03)*r.width/c.width,clientY:r.top+(106-v*1.03)*r.height/c.height}));};
    click(excluded.u,excluded.v);const rejected=document.getElementById('physicalRefEnergyPlots').classList.contains('hidden')&&document.getElementById('physicalRefEnergyReadout').textContent.includes('No energy trajectory');
    click(30,30);validate();const restored=!document.getElementById('physicalRefEnergyPlots').classList.contains('hidden');
    return {reused,collisionChanged,rejected,restored};
  })()`);
  assert.ok(Object.values(evidence.probeEnergy).every(Boolean));

  evidence.gaussCache=await run(`(()=>{
    const a=__referenceCacheAudit;for(const [key,value]of [['worldFields',true],['gauss',true],['gaussWorld',true],['gaussH',15],['gaussV',15],['phase',90],['scale',.5]])a.edit(key,value);
    const p=teachingPresentation.physical,owner={worldReferenceStats:{uploads:0},worldReferenceBuffer:{},worldReferenceKey:null,device:{queue:{writeBuffer(){}}}};
    const tick=()=>{ChamberRenderer3D.prototype.prepareWorldReference.call(owner);return {...owner.worldReferenceStats,key:owner.worldReferenceKey};};
    const first=tick();a.edit('scale',1);const after=tick(),grid=referenceSamples(p),fresh=buildReferenceWorldContext(p,grid,null,null,referenceGaussBox(p));a.edit('phase',0);const powered=tick();a.edit('phase',270);const quarter=tick();
    return {quarterCounts:[first.gaussFlux,after.gaussFlux,fresh.counts.gaussFlux,quarter.gaussFlux],sameKey:first.key===after.key,reusedUpload:first.uploads===after.uploads,powered:powered.gaussFlux};
  })()`);
  assert.ok(evidence.gaussCache.quarterCounts.every(value=>value===0));
  assert.ok(evidence.gaussCache.sameKey&&evidence.gaussCache.reusedUpload);assert.equal(evidence.gaussCache.powered,36);
  evidence.retainedChartKeys=await run('referencePlotDrawKeys.size');assert.equal(evidence.retainedChartKeys,6);
  evidence.processUnchanged=await run("__referenceCacheAudit.process()===__referenceCacheAudit.processBefore");
  assert.ok(evidence.processUnchanged);assert.deepEqual(browser.errors,[]);
  evidence.pass=true;
  console.log('PASS reference cache dependencies, 54 actual-control pixel comparisons, resize/visibility/session restoration, probe exclusion and Gauss current-zero cache');
}catch(error){evidence.pass=false;evidence.error=error.stack;throw error;}
finally{
  evidence.errors=browser.errors;fs.mkdirSync(path.dirname(report),{recursive:true});fs.writeFileSync(report,JSON.stringify(evidence,null,2)+'\n');await browser.close();
}
