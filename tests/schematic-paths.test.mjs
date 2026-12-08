import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
const scene=read('src/scene.js'),app=read('src/application.js');
const geometry=scene.slice(scene.indexOf('const ICP_WINDING'),scene.indexOf('/* @include models/plasma-reference.js */'));
const cache=app.slice(app.indexOf('let schematicICPPaths='),app.indexOf('function drawChamber('));
const legacy=app.slice(app.indexOf('  const projectICP='),app.indexOf('  const discharge=',app.indexOf('  const projectICP=')));
function fixture(){
  let count=0;
  class Path {constructor(){this.points=[];count++;}moveTo(x,y){this.points.push(['move',x,y]);}lineTo(x,y){this.points.push(['line',x,y]);}}
  const get=new Function('Path2D',geometry+cache+';return {paths:getSchematicICPPaths,shape:ICP_WINDING,frame:icpFrame,flux:icpFluxPoint};')(Path);
  return {...get,count:()=>count};
}
test('bounded schematic paths preserve every legacy projected command in draw order',()=>{
  const f=fixture(),cached=f.paths(),actual=[...cached.field,cached.coil].map(path=>path.points),expected=[];let active;
  const ctx={beginPath(){active=[];},moveTo(x,y){active.push(['move',x,y]);},lineTo(x,y){active.push(['line',x,y]);},stroke(){expected.push(active);}};
  new Function('ctx','ICP_WINDING','icpFrame','icpFluxPoint',legacy+';for(let k=0;k<ICP_WINDING.localCount+ICP_WINDING.bundleCount;k++)strokeICP(t=>icpFluxPoint(k,t),64);strokeICP(t=>icpFrame(t).center,ICP_WINDING.turns*96);')(ctx,f.shape,f.frame,f.flux);
  assert.deepEqual(actual,expected);assert.equal(f.count(),25);
  assert.equal(actual.reduce((n,path)=>n+path.length,0),1945);
  for(let i=0;i<1000;i++)assert.equal(f.paths(),cached);
  assert.equal(f.count(),25);assert.equal(Object.isFrozen(cached.field),true);
});
test('missing Path2D preserves the direct Canvas path fallback',()=>{
  const get=new Function('Path2D',geometry+cache+';return getSchematicICPPaths;')(undefined);
  assert.equal(get(),null);
  assert.match(app,/else for\(let k=0;k<ICP_WINDING\.localCount\+ICP_WINDING\.bundleCount;k\+\+\)strokeICP/);
  assert.match(app,/else strokeICP\(t=>icpFrame\(t\)\.center/);
});
