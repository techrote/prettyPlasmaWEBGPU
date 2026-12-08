// Dependency/invalidation witnesses against the actual standalone reference UI.
// CPU geometry and Canvas mock evidence, separate from GPU qualification.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const scene=html.split('<!-- chamber-scene:begin -->')[1].split('<!-- chamber-scene:end -->')[0].match(/<script>([\s\S]*?)<\/script>/)[1];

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
