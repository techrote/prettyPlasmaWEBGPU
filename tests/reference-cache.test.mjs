// Dependency/invalidation witnesses against the actual standalone reference UI.
// CPU geometry and Canvas mock evidence, separate from GPU qualification.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const scene=html.split('<!-- chamber-scene:begin -->')[1].split('<!-- chamber-scene:end -->')[0].match(/<script>([\s\S]*?)<\/script>/)[1];
const ui=html.slice(html.indexOf('// plasma-reference-ui:start'),html.indexOf('// plasma-reference-ui:end'));
const staticCharts=['physicalRefPopulation','physicalRefSlab','physicalRefPotential','physicalRefDensity','physicalRefImpact'];
const chartViews={physicalRefPopulation:'physicalRefPopulationView',physicalRefSlab:'physicalRefSlabView',physicalRefPotential:'physicalRefPotentialView',physicalRefDensity:'physicalRefDensityView',physicalRefImpact:'physicalRefImpactView'};
function harness(settings={}){
  const plots=new Map(),counts=new Map(),elements=new Map();
  const element=id=>{
    if(!elements.has(id)){
      const context=new Proxy({globalAlpha:1,save(){},restore(){}},{
        get(target,key){if(key in target)return target[key];return (...args)=>assert.ok(args.every(v=>typeof v!=='number'||Number.isFinite(v)),'finite Canvas '+id+'.'+String(key));},
        set(target,key,value){assert.ok(typeof value!=='number'||Number.isFinite(value),'finite Canvas property');target[key]=value;return true;}
      });
      elements.set(id,{id,width:480,height:252,open:false,checked:false,disabled:false,textContent:'',innerHTML:'',setAttribute(){},classList:{hidden:false,toggle(_name,value){this.hidden=value;}},getContext:()=>context});
    }
    return elements.get(id);
  };
  const mock=`const teachEl=element,window={matchMedia:()=>({matches:false})},document={hidden:false};`;
  const api=new Function('element','record','performance',scene+'\n'+mock+'\n'+ui+`
    const originalPlot=refPlot;refPlot=(id,series,options)=>{const result=originalPlot(id,series,options);record(id,series,options);return result;};
    const defaults=Object.assign(physicalReferenceDefault(''),{enabled:true,neutral:true,electron:true,ion:true,production:true,slab:true,potential:true,sheath:true,impact:true});
    return {
      defaults,
      apply(p){teachingPresentation={physical:structuredClone(p)};physicalReferenceRender();},
      change(values){Object.assign(teachingPresentation.physical,values);physicalReferenceRender();},
      render:physicalReferenceRender,
      state:()=>structuredClone(teachingPresentation.physical),
      caches:()=>({grid:referenceGrid,trace:referenceTrace,population:referencePop,slab:referenceSlab,sheath:referenceSheath,energy:referenceEnergy,gauss:referenceGauss}),
      builds:()=>({grid:referenceBuilds,energy:referenceEnergyBuilds,gauss:referenceGaussBuilds})
    };
  `)(element,(id,series,options)=>{plots.set(id,structuredClone({series,options}));counts.set(id,(counts.get(id)||0)+1);},performance);
  api.apply({...api.defaults,...settings});
  return {...api,plots,counts,element,clearCounts:()=>counts.clear()};
}

test('unrelated drive, probe and view changes do not redraw independent trajectories',()=>{
  const h=harness(),before=h.caches(),saved=structuredClone([...h.plots]);h.clearCounts();
  for(const change of [{phase:90},{phase:180},{polarity:-1},{mode:'dc'},{mode:'off'},{mode:'rf'},{scale:2},{units:'relative'},{opacity:.2},{probeU:45},{plane:'horizontal'},{angle:45},{offset:10}])h.change(change);
  for(const id of staticCharts)assert.equal(h.counts.get(id)||0,0,id+' retained');
  assert.deepEqual([...h.plots],saved);
  for(const name of ['population','slab','sheath'])assert.equal(h.caches()[name],before[name],name+' integration reused');
});

test('every trajectory presentation dependency matches a fresh render after edits and restored snapshots',()=>{
  const h=harness(),original=h.state();
  const cases=[
    {rate:3},{loss:.7},{popSeed:0},{popTime:3.2},{neutral:false},{electron:false},{ion:false},{production:false},
    {alphaneutral:.2},{alphaelectron:0},{alphaion:.4},{alphaproduction:.3},
    {slabTheta:.2},{slabWidth:150},{slabD:2.5},
    {wallDrop:4},{sheathTe:5},{sheathLogN:16},{sheathM:1.6},{sheathEdge:.1},{sheathPhysicalX:true},
    {potential:false},{sheath:false},{impact:false},{alphapotential:.2},{alphasheath:0},{alphaimpact:.3}
  ];
  for(const change of cases){
    const state={...original,...change};h.apply(state);const fresh=harness(state);
    for(const id of staticCharts){
      const view=chartViews[id];assert.equal(h.element(view).classList.hidden,fresh.element(view).classList.hidden,view);
      if(!fresh.element(view).classList.hidden)assert.deepEqual(h.plots.get(id),fresh.plots.get(id),id+' after '+JSON.stringify(change));
    }
    for(const id of ['physicalRefPopulationReadout','physicalRefSlabReadout','physicalRefSheathReadout'])assert.equal(h.element(id).textContent,fresh.element(id).textContent,id+' current');
    h.apply(original);
    const restored=harness(original);
    for(const id of staticCharts)assert.deepEqual(h.plots.get(id),restored.plots.get(id),id+' restored');
  }
});

test('slab physical mapping updates axes and labels without reintegrating the dimensionless solution',()=>{
  const h=harness(),slab=h.caches().slab,oldPlot=h.plots.get('physicalRefSlab'),oldText=h.element('physicalRefSlabReadout').textContent;
  h.clearCounts();h.change({slabD:2});
  assert.equal(h.caches().slab,slab);assert.equal(h.counts.get('physicalRefSlab')||0,0);
  assert.deepEqual(h.plots.get('physicalRefSlab'),oldPlot);assert.notEqual(h.element('physicalRefSlabReadout').textContent,oldText);
  h.change({slabWidth:200});assert.equal(h.caches().slab,slab);assert.equal(h.counts.get('physicalRefSlab'),1);
  assert.equal(h.plots.get('physicalRefSlab').options.xmax,200);
  h.change({slabTheta:.3});assert.notEqual(h.caches().slab,slab);assert.equal(h.counts.get('physicalRefSlab'),2);
});

test('hidden and restored panels retain correct plots; intrinsic Canvas resize repaints once',()=>{
  const h=harness(),state=h.state(),before=h.caches();h.clearCounts();
  h.change({enabled:false});h.change({enabled:true});
  assert.equal(h.element('physicalRefContent').classList.hidden,false);
  for(const id of staticCharts)assert.equal(h.counts.get(id)||0,0,id+' survives visibility change');
  h.change({neutral:false,electron:false,ion:false,production:false,potential:false,sheath:false,impact:false,slab:false});
  h.apply({...state,popTime:4,sheathPhysicalX:true,slabWidth:150});
  const fresh=harness(h.state());for(const id of staticCharts)assert.deepEqual(h.plots.get(id),fresh.plots.get(id),id+' restored after hidden edits');
  for(const id of staticCharts){
    h.clearCounts();h.element(id).width+=80;h.element(id).height+=40;h.render();
    assert.equal(h.counts.get(id),1,id+' resized');
    for(const other of staticCharts.filter(x=>x!==id))assert.equal(h.counts.get(other)||0,0,other+' not resized');
    h.render();assert.equal(h.counts.get(id),1,id+' reuses the new bitmap');
  }
  for(const name of ['population','slab','sheath'])assert.equal(h.caches()[name],before[name],name+' independent of display size/visibility');
});

test('Gauss convergence is geometry-only while face flux and scale labels remain current',()=>{
  const h=harness({gauss:true,gaussConvergence:true}),plot=h.plots.get('physicalRefGaussErrors'),before=h.builds(),oldText=h.element('physicalRefGaussReadout').textContent;
  h.clearCounts();
  for(const change of [{phase:90},{phase:180},{scale:2},{polarity:-1},{mode:'dc'},{mode:'off'},{mode:'rf'},{gaussResolution:'64'}])h.change(change);
  assert.equal(h.counts.get('physicalRefGaussErrors')||0,0);assert.deepEqual(h.plots.get('physicalRefGaussErrors'),plot);
  assert.equal(h.builds().gauss,before.gauss);assert.notEqual(h.element('physicalRefGaussReadout').textContent,oldText);
  h.element('physicalRefGaussErrors').width+=100;h.render();assert.equal(h.counts.get('physicalRefGaussErrors'),1);
  h.change({gaussH:45});assert.equal(h.counts.get('physicalRefGaussErrors'),2);assert.equal(h.builds().gauss,before.gauss+3);
  const fresh=harness(h.state());assert.deepEqual(h.plots.get('physicalRefGaussErrors'),fresh.plots.get('physicalRefGaussErrors'));
});

test('Gauss world arrows vanish at RF current zeros before relative normalization',()=>{
  const result=new Function(scene+`
    const p=physicalReferenceDefault('');Object.assign(p,{enabled:true,worldFields:true,gauss:true,gaussWorld:true,gaussH:15,gaussV:15});
    const R=PlasmaReference,box=R.magneticBoxIntegrals(R.coil(96),gaussBoxOptions(p));
    const grid={b:{u:[1,0,0],v:[0,1,0],n:[0,0,1]},samples:[]},rows=[];
    for(const mode of ['rf','dc','off'])for(const phase of [0,90,180,270,360])for(const scale of [.5,1,2]){
      Object.assign(p,{mode,phase,scale});const data=buildReferenceWorldContext(p,grid,null,null,box);
      rows.push({mode,phase,scale,count:data.counts.gaussFlux,vertices:Array.from(data.vertices),key:worldFieldKey(p,'same')});
    }
    return rows;
  `)();
  for(const row of result){
    const zero=row.mode==='off'||row.mode==='rf'&&[90,270].includes(row.phase);
    assert.equal(row.count,zero?0:36,JSON.stringify({mode:row.mode,phase:row.phase,scale:row.scale}));
    assert.ok(row.vertices.every(Number.isFinite));
    const matching=result.find(other=>other.mode===row.mode&&other.phase===row.phase&&other.scale===.5);
    assert.equal(row.key,matching.key,'physical scale does not change the geometry key');
    assert.deepEqual(row.vertices,matching.vertices,'the geometry itself obeys the same scale independence');
  }
});

test('Gauss face arrows reverse current direction while retaining box geometry',()=>{
  const r=new Function(scene+`
    const p=physicalReferenceDefault('');Object.assign(p,{enabled:true,worldFields:true,gauss:true,gaussWorld:true});
    const R=PlasmaReference,box=R.magneticBoxIntegrals(R.coil(96),gaussBoxOptions(p)),grid={b:{u:[1,0,0],v:[0,1,0],n:[0,0,1]},samples:[]};
    const positive=buildReferenceWorldContext(p,grid,null,null,box);
    p.polarity=-1;const negative=buildReferenceWorldContext(p,grid,null,null,box);
    return {positive:Array.from(positive.vertices),negative:Array.from(negative.vertices),boxVertices:positive.counts.gaussBox,arrows:positive.counts.gaussFlux};
  `)();
  assert.equal(r.arrows,36);
  const boundary=r.boxVertices*7;
  assert.deepEqual(r.positive.slice(0,boundary),r.negative.slice(0,boundary),'the closed box is independent of drive');
  for(let index=boundary;index<r.positive.length;index+=42){
    const a=r.positive.slice(index,index+3),b=r.positive.slice(index+7,index+10);
    const c=r.negative.slice(index,index+3),d=r.negative.slice(index+7,index+10);
    const forward=b.map((x,k)=>x-a[k]),reverse=d.map((x,k)=>x-c[k]);
    for(let k=0;k<3;k++)assert.ok(Math.abs(forward[k]+reverse[k])<1e-5,'face-arrow displacement reverses');
    assert.notDeepEqual(r.positive.slice(index+3,index+6),r.negative.slice(index+3,index+6),'inward/outward colors reverse');
  }
});
