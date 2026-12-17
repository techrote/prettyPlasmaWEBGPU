import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const scene=html.split('<!-- chamber-scene:begin -->')[1].split('<!-- chamber-scene:end -->')[0].match(/<script>([\s\S]*?)<\/script>/)[1];
const ui=html.slice(html.indexOf('// plasma-reference-ui:start'),html.indexOf('// plasma-reference-ui:end'));
const mock=`const elements=new Map();let time=0;
  const performance={now:()=>++time},window={matchMedia:()=>({matches:false})},document={hidden:false};
  const teachEl=id=>{
    if(!elements.has(id))elements.set(id,{width:480,height:252,checked:false,disabled:false,textContent:'',innerHTML:'',setAttribute(){},
      classList:{toggle(){}},getContext(){return new Proxy({globalAlpha:1,save(){},restore(){}},{get(target,key){if(key in target)return target[key];return (...args)=>{if(args.some(value=>typeof value==='number'&&!Number.isFinite(value)))throw Error('Nonfinite Canvas '+id+'.'+String(key));};},set(target,key,value){if(typeof value==='number'&&!Number.isFinite(value))throw Error('Nonfinite Canvas property');target[key]=value;return true;}});}});
    return elements.get(id);
  };`;
const evaluate=body=>new Function(scene+'\n'+mock+'\n'+ui+'\n'+body)();

test('tolerated import arithmetic noise becomes valid grid values before any reference model runs',()=>{
  const result=evaluate(`
    const cases=[['rate','population-balance'],['collision','faraday'],['slabTheta','diffusion'],['energySeed','electron']];
    const output=[];
    for(const [key,id] of cases){
      const p=physicalReferenceDefault(id);p[key]=-1e-10;const original=JSON.stringify(p),q=validatePhysicalReference(p);
      teachingPresentation={physical:q};physicalReferenceRender();
      output.push({key,value:q[key],unchanged:original===JSON.stringify(p)});
    }
    return output;
  `);
  assert.equal(result.length,4);
  for(const row of result){assert.equal(row.value,0,row.key);assert.ok(row.unchanged,row.key+' source not mutated');}
});

test('probe coordinates from tolerant imports address actual field samples instead of false exclusions',()=>{
  const r=evaluate(`
    const p=physicalReferenceDefault('faraday');p.probeU+=1e-10;p.probeV-=1e-10;p.offset+=1e-10;
    const q=validatePhysicalReference(p);teachingPresentation={physical:q};physicalReferenceRender();
    const sample=referenceSamples(q).samples.find(s=>s.u===q.probeU&&s.v===q.probeV);
    return {probeU:q.probeU,probeV:q.probeV,offset:q.offset,valid:!!sample?.g,text:teachEl('physicalRefProbe').textContent,point:sample?.point};
  `);
  assert.equal(r.probeU,30);assert.equal(r.probeV,30);assert.equal(r.offset,25);assert.ok(r.valid);
  assert.deepEqual(r.point,[30,25,30]);assert.doesNotMatch(r.text,/Excluded conductor-near point/);
});

test('every declared reference number canonicalizes both bounds while genuine out-of-grid values reject atomically',()=>{
  const r=evaluate(`
    const base=physicalReferenceDefault('faraday');let count=0,rejected=0;
    for(const [key,[lo,hi,step]] of Object.entries(PHYSICAL_NUMBERS)){
      for(const edge of [lo,hi])for(const sign of [-1,1]){
        const p={...base,[key]:edge+sign*1e-10},before=JSON.stringify(p),q=validatePhysicalReference(p);
        if(q[key]!==edge||JSON.stringify(p)!==before)throw Error('Bad canonical boundary '+key);
        count++;
      }
      for(const value of [lo-1e-6,hi+1e-6,lo+step*.3]){
        const p={...base,[key]:value},before=JSON.stringify(p);let failed=false;
        try{validatePhysicalReference(p);}catch{failed=true;}
        if(!failed||before!==JSON.stringify(p))throw Error('Nonatomic acceptance '+key);rejected++;
      }
    }
    return {count,rejected,fields:Object.keys(PHYSICAL_NUMBERS).length};
  `);
  assert.equal(r.count,r.fields*4);assert.equal(r.rejected,r.fields*3);
});

test('gallery round-trip canonicalizes floating noise without mutating the imported object or changing schema',()=>{
  const r=evaluate(`
    const gallery=seedTeachingGallery(),expected=JSON.stringify(gallery);
    for(const step of gallery.steps)for(const key of Object.keys(PHYSICAL_NUMBERS))step.physical[key]+=1e-10;
    const input=JSON.stringify(gallery),next=validateTeachingGallery(gallery);
    return {unchanged:input===JSON.stringify(gallery),restored:expected===JSON.stringify(next),schema:next.schema};
  `);
  assert.ok(r.unchanged&&r.restored);assert.equal(r.schema,'prettyplasma.gallery/11');
});
