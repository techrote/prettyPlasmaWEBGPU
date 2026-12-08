// Developer-only comparison against an explicit Git baseline. No reference
// matrices are stored: compare complete values, then record counts and hashes.
// The normal numerical tests and standalone application do not require Git.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {assertDiagnosticOutput} from './diagnostic-paths.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),baseline=process.argv[2];
if(!baseline)throw Error('Usage: node tools/reference-api-qualification.mjs BASELINE_GIT_REF [REPORT.json]');
const file=path.join(root,'plasma-chamber-webgpu.html');
const report=assertDiagnosticOutput(process.argv[3]||'plasma-reference-api-qualification.json',[
  file,new URL(import.meta.url),new URL('./diagnostic-paths.mjs',import.meta.url)
]);
const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8'});
const oldHTML=git(['show',baseline+':plasma-chamber-webgpu.html']),newHTML=fs.readFileSync(file,'utf8');
const make=html=>{
  const scene=html.split('<!-- chamber-scene:begin -->')[1].split('<!-- chamber-scene:end -->')[0].match(/<script>([\s\S]*?)<\/script>/)[1];
  const ui=html.slice(html.indexOf('// plasma-reference-ui:start'),html.indexOf('// plasma-reference-ui:end'));
  return new Function(scene+'\n'+ui+'\nreturn {sample:referenceSamples,defaults:physicalReferenceDefault(""),P:R};')();
};
const before=make(oldHTML),after=make(newHTML),digest=createHash('sha256');let cases=0;
const check=(a,b)=>{assert.deepStrictEqual(b,a);digest.update(JSON.stringify(a));cases++;};
const oldWire=before.P.coil(96),newWire=after.P.coil(96);check(oldWire,newWire);
for(let i=0;i<36;i++){
  const p={...before.defaults,plane:i%4===0?'horizontal':'vertical',angle:(i%12)*15,offset:(i%25-12)*5};
  const a=before.sample(p),b=after.sample(p);check(a,b);
  const point=a.samples.find(s=>s.u===30&&s.v===30);if(!point.g)continue;
  for(const mode of ['rf','dc','off'])for(const phase of [0,45,90,180,270])for(const scale of [.0005,.001,.002])for(const polarity of [-1,1]){
    const x=before.P.fields(point.g,scale,phase*Math.PI/180,polarity,mode),y=after.P.fields(point.g,scale,phase*Math.PI/180,polarity,mode);check(x,y);
    for(const nu of [0,1e6,1e7]){
      check(before.P.heating(x.peakE,nu),after.P.heating(y.peakE,nu));
      check(before.P.probeEnergyInput(point.g,scale,nu,mode),after.P.probeEnergyInput(point.g,scale,nu,mode));
    }
  }
}
const oldBox=before.P.magneticBoxIntegrals(oldWire,{center:[15,10,0]}),newBox=after.P.magneticBoxIntegrals(newWire,{center:[15,10,0]});check(oldBox,newBox);
const oldDisk=before.P.orientedFaradayIntegrals(oldWire),newDisk=after.P.orientedFaradayIntegrals(newWire);check(oldDisk,newDisk);
for(const scale of [.0005,.001,.002])for(const mode of ['rf','dc','off'])for(const phase of [0,45,90,180,270])for(const polarity of [-1,1]){
  check(before.P.magneticBoxAt(oldBox,scale,phase*Math.PI/180,polarity,mode),after.P.magneticBoxAt(newBox,scale,phase*Math.PI/180,polarity,mode));
  check(before.P.inductionAt(oldDisk,scale,phase*Math.PI/180,polarity,mode),after.P.inductionAt(newDisk,scale,phase*Math.PI/180,polarity,mode));
}
for(const k of [0,.25,1,2,4])for(const loss of [.25,1,2])for(const seed of [0,.04,.2]){
  const q={k,loss,tauG:2};check(before.P.populationCurve(q,{seed}),after.P.populationCurve(q,{seed}));check(before.P.equilibrium(q),after.P.equilibrium(q));
}
for(const D of [.1,.5,1,5])for(const L of [.02,.05,.1,.2])check(before.P.slabLoss(D,L),after.P.slabLoss(D,L));
const params=i=>({...before.defaults,plane:'vertical',angle:(i%12)*15,offset:(i%25-12)*5});
for(let i=0;i<80;i++){before.sample(params(i));after.sample(params(i));}
const times={before:[],after:[]};
for(let i=80;i<260;i++)for(const name of i%2?['before','after']:['after','before']){
  const api=name==='before'?before:after,start=performance.now();api.sample(params(i));times[name].push(performance.now()-start);
}
const stat=a=>{a=a.slice().sort((a,b)=>a-b);return {p50:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],min:a[0],max:a.at(-1)};};
const result={scope:'Exact result parity and CPU timing of the actual 247-point referenceSamples cache-miss path; no Canvas, GPU or physical-hardware performance claim',
  node:process.version,platform:process.platform,arch:process.arch,baseline:git(['rev-parse',baseline]).trimEnd(),
  beforeHTMLSHA256:createHash('sha256').update(oldHTML).digest('hex'),afterHTMLSHA256:createHash('sha256').update(newHTML).digest('hex'),
  exactCases:cases,exactSHA256:digest.digest('hex'),geometryBuildSamples:180,samplesPerBuild:247,
  before:stat(times.before),after:stat(times.after),times};
result.medianRatio=result.after.p50/result.before.p50;
fs.mkdirSync(path.dirname(report),{recursive:true});fs.writeFileSync(report,JSON.stringify(result,null,2)+'\n');
console.log('PASS '+cases+' exact UI/model comparisons; cache build medians '+result.before.p50.toFixed(3)+' / '+result.after.p50.toFixed(3)+' ms, ratio '+result.medianRatio.toFixed(3));
