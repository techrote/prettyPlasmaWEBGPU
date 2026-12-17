// Compare the app's ordinary GPU PERFORMANCE JSON exports, not its FPS label.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const own=(object,key)=>Object.hasOwn(object??{},key);
const stable=value=>JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const med=values=>{
  if(!values.length||!values.every(Number.isFinite))return null;
  const ordered=[...values].sort((a,b)=>a-b),mid=Math.floor(ordered.length/2);
  return ordered.length%2?ordered[mid]:(ordered[mid-1]+ordered[mid])/2;
};
const dim=arr=>Array.isArray(arr)&&arr.length===2&&arr.every(x=>Number.isInteger(x)&&x>0);
const features=['callbacks','frameSubmitted','frameCompleted','skipped','failed','backpressure'];
const measurements=(entry)=>({
  rates: Object.fromEntries(features.map(k=>[k,med(entry.repeats.map(({sample})=>sample.counts[k]/sample.seconds))])),
  callbackIntervalMs: Object.fromEntries(['p50','p95','p99'].map(k=>[k,med(entry.repeats.map(({sample})=>sample.cpuMs?.interval?.[k]))])),
  encodeP95Ms:med(entry.repeats.map(({sample})=>sample.cpuMs?.encode?.p95)),
  gpuPassMeanMs:med(entry.repeats.map(({sample})=>sample.gpuSummedPassMs?.mean))
});
const signatureKeys=['backend','screen','viewport','output','render','requestedOutput','requestedRender','devicePixelRatio','preset','configuration','effectiveSettings','effectsReady'];
function signature(environment){
  return Object.fromEntries(signatureKeys.map(k=>[k,environment[k]]));
}
const caseName=value=>String(value??'').trim().match(/^(B0|D0)(?:$|\s|[-:])/i)?.[1]?.toUpperCase();
const WINDOW_TOLERANCE_S=0.035;

// These fields describe all queued work, not frame-only work. Samples can
// legitimately finish submissions that were already pending at the start.
const count = n => Number.isSafeInteger(n) && n >= 0;
const positive = n => count(n) && n > 0;
function validQueue(s){
  const c=s.counts, boundaries=['pendingStart','pendingEnd','peakPending'];
  if(!c||!boundaries.every(k=>count(s[k]))||
    !['submitted','completed','failed','frameFailed'].every(k=>count(c[k])))return false;
  return c.frameSubmitted<=c.submitted&&c.frameCompleted<=c.completed&&
    c.frameSubmitted<=c.callbacks&&c.skipped<=c.callbacks&&c.backpressure<=c.skipped&&
    c.frameFailed===0&&s.peakPending>=Math.max(s.pendingStart,s.pendingEnd)&&
    s.pendingStart+c.submitted-c.completed-c.failed===s.pendingEnd;
}
function callbackIntervals(s){
  const m=s.cpuMs?.interval;
  return positive(m?.count)&&m.count<=s.counts.callbacks&&
    [m.p50,m.p95,m.p99].every(x=>Number.isFinite(x)&&x>=0)&&m.p50<=m.p95&&m.p95<=m.p99;
}
const opticalWitness='Depth FX'; // Always enabled by the stock Chamber spectrum.
const modeSignature=m=>[m?.detail,m?.timestampEnabled,m?.version,m?.available];
const adapterSignature=a=>[a?.vendor,a?.device,a?.architecture,a?.description,a?.isFallbackAdapter];

function validate(entry,kind,identity){
  const e=entry?.environment,config=e?.configuration, mode=e?.mode;
  const issues=[];
  if(!entry||entry.status!=='complete'||entry.warmupSeconds!==5||entry.targetSampleSeconds!==10||!Array.isArray(entry.repeats)||entry.repeats.length!==3)
    return ['Missing completed 5 s + 3×10 s benchmark'];
  if(!e||typeof e!=='object')return ['Missing benchmark environment'];
  if(!/^[0-9a-f]{64}$/.test(identity??'')||entry.identity?.inlineScriptsSHA256!==identity)issues.push('Missing or mismatched inline-script identity');
  if(e.backend!=='WebGPU 3D'||e.adapter?.isFallbackAdapter!==false||!e.adapter?.vendor)issues.push('Run did not establish native WebGPU 3D');
  if(e.visibility!=='visible'||!dim(e.output)||!dim(e.render)||!dim(e.viewport)||!dim(e.screen)||!Number.isFinite(e.devicePixelRatio))
    issues.push('Missing visible matched geometry');
  if(mode?.detail!==true||mode.timestampEnabled!==false||!count(mode.version))issues.push('Use detailed counters on and timestamps off for the baseline');
  if(config?.quality!=='med'||config?.particleCount!==50000||config?.dimension!=='3d')issues.push('Expected medium quality, 50k requested particles, 3D');
  if(config?.rfOn!==true||!own(config,'fxEnabled')||config.fxEnabled!==(kind==='D0'))issues.push('Wrong RF or compositor state for '+kind);
  if(e.preset!=='Chamber spectrum')issues.push('Expected the stock Chamber spectrum preset');
  if(kind==='D0'&&(e.effectsReady!==true||!e.effectiveSettings||e.effectiveSettings.depthEnabled!==true))
    issues.push('D0 did not establish a ready Depth FX graph');
  if(e.effectWarning)issues.push('Renderer reported an effect warning: '+e.effectWarning);
  for(const repeat of entry.repeats){
    const {sample,effectiveEnd:end}=repeat??{};
    if(!sample||!Number.isFinite(sample.seconds)||sample.seconds<10-WINDOW_TOLERANCE_S||sample.seconds>15
      ||features.some(k=>!count(sample.counts?.[k]))
      ||sample.counts.frameSubmitted===0||sample.counts.frameCompleted===0||sample.counts.failed!==0)
      issues.push('Incomplete sample, missing GPU work, or failed GPU work');
    else {
      if(sample.detail!==true||!validQueue(sample))issues.push('Invalid detail or queue accounting');
      if(!callbackIntervals(sample))issues.push('Missing or inconsistent callback intervals');
      const passes=sample.encodedPasses;
      const depth=passes?.[opticalWitness];
      if(!passes||!positive(passes['display 3D chamber'])||
        (kind==='D0'?!positive(depth):depth!==undefined&&depth!==0))
        issues.push('Missing or unexpected Depth FX submissions for '+kind);
    }
    const endDepth=end?.graphMetrics?.passes?.[opticalWitness];
    if(kind==='D0'?end?.graphMetrics?.active!==true||!positive(endDepth):endDepth!==undefined&&endDepth!==0)
      issues.push('End graph did not match '+kind);
    if(!end||end.effectWarning||stable(adapterSignature(e.adapter))!==stable(adapterSignature(end.adapter))||
      stable(modeSignature(mode))!==stable(modeSignature(end.mode)))
      issues.push('Adapter or profiling mode changed within a repeat, or effects warned');
    if(!end||stable(signature(e))!==stable(signature(end))||end.visibility!=='visible'||end.deviceEpoch!==e.deviceEpoch)
      issues.push('Workload, renderer epoch, or visibility changed within a repeat');
  }
  return [...new Set(issues)];
}

export function compareProfiles(firefox,chromium){
  const identity=firefox?.identity?.inlineScriptsSHA256;
  const errors=[];
  if(firefox?.schema!=='plasma-profile/1'||chromium?.schema!=='plasma-profile/1')errors.push('Expected two plasma-profile/1 exports');
  if(chromium?.identity?.inlineScriptsSHA256!==identity)errors.push('Exports used different script bytes');
  const rows=[];
  for(const kind of ['B0','D0']){
    const cases=profile=>Array.isArray(profile?.benchmarks)?profile.benchmarks.filter(b=>caseName(b?.case)===kind):[];
    const s=cases(firefox), t=cases(chromium);
    const a=s.at(-1), b=t.at(-1);
    const problems=[];
    problems.push(...validate(a,kind,identity).map(x=>'Firefox: '+x),...validate(b,kind,identity).map(x=>'Chromium: '+x));
    if(a&&b){
      const x=a.environment,y=b.environment;
      if(!/Firefox\//.test(x?.browser??'')||!/Chrom(?:e|ium)\//.test(y?.browser??''))problems.push('Inputs must be Firefox then Chromium');
      if(x?.adapter?.vendor!==y?.adapter?.vendor)problems.push('Adapter vendors differ');
      if(x?.adapter?.device&&y?.adapter?.device&&x.adapter.device!==y.adapter.device)problems.push('Adapter device identifiers differ');
      for(const k of signatureKeys)if(stable(x?.[k])!==stable(y?.[k]))problems.push('Effective match failed: '+k);
    }
    const selectors={firefox:a?.case??null,chromium:b?.case??null};
    if(problems.length||errors.length){rows.push({kind,selectors,matched:false,problems});continue;}
    const fa=measurements(a),cb=measurements(b);
    const caveats=[];
    if(fa.rates.callbacks>=cb.rates.callbacks*0.85&&fa.rates.frameSubmitted<cb.rates.frameSubmitted*0.8&&fa.rates.skipped>cb.rates.skipped+5)
      caveats.push('Compatible with queue-gate amplification. Check submit-to-observed-fence versus the next rAF; not proof of cause.');
    if(fa.rates.callbacks<cb.rates.callbacks*0.85)
      caveats.push('Firefox callbacks are also slower. Check main-thread/compositor scheduling, not just GPU pass costs.');
    rows.push({kind,selectors,matched:true,firefox:fa,chromium:cb,adapters:[a.environment.adapter,b.environment.adapter],caveats});
  }
  return {schema:'prettyplasma.firefox-comparison/1',accepted:errors.length===0&&rows.every(r=>r.matched),inlineScriptsSHA256:identity??null,errors,rows,
    limits:'Matching JSON does not verify the same machine, driver, workload history, or actual scanout. Report these separately. Queue completion is not displayed FPS.'};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    const [a,b,...rest]=process.argv.slice(2);
    if(!a||!b||rest.length)throw Error('Usage: node tools/compare-browser-profiles.mjs FIREFOX.json CHROMIUM.json');
    const result=compareProfiles(JSON.parse(readFileSync(a,'utf8')),JSON.parse(readFileSync(b,'utf8')));
    console.log(JSON.stringify(result,null,2));
    if(!result.accepted)process.exitCode=2;
  }catch(error){console.error(error.message);process.exitCode=1;}
}
