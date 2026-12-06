import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const scene=html.split('<!-- chamber-scene:begin -->')[1].split('<!-- chamber-scene:end -->')[0].match(/<script>([\s\S]*?)<\/script>/)[1];
const ctx=vm.createContext({structuredClone});
vm.runInContext(scene,ctx);
const run=s=>JSON.parse(vm.runInContext('JSON.stringify('+s+')',ctx));
test('draft key includes all working fields but is independent of object key order and equivalent camera wrapping',()=>{
 const q=run("(()=>{const g=seedTeachingGallery(),s=g.steps[0],a=structuredClone(s),key=teachingDraftKey(s);a.orbit[0]+=2*Math.PI;const pose=teachingDraftKey(a)===key;a.physical=Object.fromEntries(Object.entries(a.physical).reverse());const order=teachingDraftKey(a)===key;a.physical.gaussH+=5;const different=teachingDraftKey(a)!==key;a.physical.gaussH-=5;a.notes+=' note';return {pose,order,different,notes:teachingDraftKey(a)!==key};})()");
 assert.ok(Object.values(q).every(Boolean));
});
test('search matches words across title, ID, notes and description without changing lesson ordering',()=>{
 const q=run("(()=>{const s={id:'field-demo',title:'Induced Electric Field',description:'Magnetic flux',notes:'Teacher notes'};return [teachingSearchMatches(s,' ELECTRIC flux '),teachingSearchMatches(s,'field-demo teacher'),teachingSearchMatches(s,''),teachingSearchMatches(s,'ionization')];})()");
 assert.deepEqual(q,[true,true,true,false]);
});
test('save-all validates the complete candidate without mutating the original or partial saved state',()=>{
 const q=run("(()=>{const g=seedTeachingGallery(),before=JSON.stringify(g),a=structuredClone(g.steps[0]),b=structuredClone(g.steps[1]);a.title=' New title ';b.title='';const map=new Map([[a.id,a],[b.id,b]]);let rejected=false;try{teachingMergeDrafts(g,map);}catch{rejected=true;}const untouched=JSON.stringify(g)===before;b.title='Second title';const next=teachingMergeDrafts(g,map);return {rejected,untouched,trim:next.steps[0].title==='New title',second:next.steps[1].title==='Second title',unchanged:JSON.stringify(g)===before&&next.schema===g.schema};})()");
 assert.ok(Object.values(q).every(Boolean));
});
test('instrument opening preserves unrelated flags and numerical settings for every instrument',()=>{
 const q=run("(()=>{const rows=[];for(const k of Object.keys(TEACHING_INSTRUMENTS)){const p=physicalReferenceDefault(''),before=structuredClone(p);p.worldProbe=true;const before2=structuredClone(p);const ok=teachingEnableInstrument(p,k),active=teachingInstrumentActive(p,k),changed=Object.keys(p).filter(x=>p[x]!==before2[x]);rows.push({k,ok,active,changed,probe:p.worldProbe,phase:p.phase===before.phase,scale:p.scale===before.scale});}return rows;})()");
 assert.equal(q.length,11);for(const r of q)assert.ok(r.ok&&r.active&&r.probe&&r.phase&&r.scale&&r.changed.length<=3,r.k);
});
