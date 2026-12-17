// Schema-bounded worst cases, including six-byte JSON escapes per code unit.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const scene=html.split('<!-- chamber-scene:begin -->')[1].split('<!-- chamber-scene:end -->')[0].match(/<script>([\s\S]*?)<\/script>/)[1];
const api=new Function(scene+`;return {seed:seedTeachingGallery,limits:TEACHING_FILE_LIMITS,schema:TEACHING_SESSION_SCHEMA,
  galleryText:teachingGalleryText,galleryParse:teachingParseGallery,sessionText:teachingSessionText,sessionParse:teachingParseSession,check:teachingCheckFileSize};`)();
const bytes=text=>Buffer.byteLength(text,'utf8');
const fill=(symbol,count)=>symbol.repeat(Math.ceil(count/symbol.length)).slice(0,count);
function maximal(symbol,draftSymbol){
  const gallery=api.seed(),base=gallery.steps[0];gallery.title=fill(symbol,96);
  function populate(step,s){
    step.title=fill(s,96);step.description=fill(s,1200);step.notes=fill(s,1200);
    step.annotations=['base','chuck','top','showerhead','coil','wafer'].map(layer=>({layer,text:fill(s,100)}));
    // Long finite decimal representations in the unchanged camera domain.
    step.orbit=[6.283185307179585,1.3499999999999999,749.9999999999999,179.99999999999997];
    return step;
  }
  gallery.steps=Array.from({length:64},(_,i)=>populate({...structuredClone(base),id:'a'.repeat(62)+String(i).padStart(2,'0')},symbol));
  const drafts=gallery.steps.map(step=>populate(structuredClone(step),draftSymbol));
  return {schema:api.schema,gallery,drafts,selected:gallery.steps.at(-1).id};
}
for(const [name,symbol,draftSymbol] of [
  ['three-byte CJK','漢','語'],['astral Unicode','🧪','🔬'],['JSON control escapes','\u0001','\u0002'],['unpaired surrogate escapes','\ud800','\ud801']
])test('maximum saved gallery and all working drafts round-trip with '+name,t=>{
  const state=maximal(symbol,draftSymbol),gallery=api.galleryText(state.gallery),session=api.sessionText(state);
  assert.ok(bytes(gallery)<=api.limits.gallery.bytes);assert.ok(bytes(session)<=api.limits.session.bytes);
  assert.deepEqual(api.galleryParse(gallery),state.gallery);assert.deepEqual(api.sessionParse(session),state);
  assert.equal(state.gallery.steps.length,64);assert.equal(state.drafts.length,64);
  assert.equal(state.gallery.steps[0].description.length,1200);assert.equal(state.gallery.steps[0].annotations.length,6);
  t.diagnostic('UTF-8 bytes: saved gallery '+bytes(gallery)+'; complete session '+bytes(session));
});
test('file readers and both text codecs enforce the same UTF-8 boundary and message',()=>{
  const state=maximal('漢','語');
  for(const [kind,text,parse,expected] of [['gallery',api.galleryText(state.gallery),api.galleryParse,state.gallery],['session',api.sessionText(state),api.sessionParse,state]]){
    const {bytes:limit,message}=api.limits[kind];
    assert.doesNotThrow(()=>api.check(kind,limit));
    assert.throws(()=>api.check(kind,limit+1),error=>error.message===message);
    const padded=text+' '.repeat(limit-bytes(text));assert.equal(bytes(padded),limit);assert.deepEqual(parse(padded),expected);
    assert.throws(()=>parse(padded+' '),error=>error.message===message);
    assert.throws(()=>parse('漢'.repeat(Math.floor(limit/3)+1)),error=>error.message===message,'UTF-8 bytes exceed the limit before string length does');
  }
});
test('larger file budgets preserve all existing lesson and field limits',()=>{
  const state=maximal('漢','語');
  state.gallery.steps.push({...structuredClone(state.gallery.steps[0]),id:'one-too-many'});
  assert.throws(()=>api.galleryText(state.gallery),/1–64/);state.gallery.steps.pop();
  state.gallery.steps[0].notes+='x';assert.throws(()=>api.galleryText(state.gallery),/Invalid gallery text/);state.gallery.steps[0].notes=fill('漢',1200);
  state.drafts[0].annotations.push({layer:'supports',text:'one too many'});assert.throws(()=>api.sessionText(state),/At most six/);
});
