// PLASMA-PROFILING-001 — application bridge, embedded in final script.
const profileHistory=[], profileResults=[];
let profileLast=null,profileChartStamp=null,profileRunning=false,profileEpoch=-1,profileRunRevision=0,profileCancelRequested=false;
// Changes that revert before the polling interval still invalidate the run.
const profileInvalidate=event=>{
  if(!profileRunning)return;
  // Focus navigation does not change the measured configuration. A Cancel
  // press may remain held across several polls before its native click fires.
  if(event?.type==='keydown'&&event.key==='Tab')return;
  if(event?.target?.id==='cancelBenchmark'&&['keydown','pointerdown'].includes(event.type))return;
  profileRunRevision++;
};
for(const name of ['input','change','pointerdown','keydown'])document.addEventListener(name,profileInvalidate,true);
window.addEventListener('resize',profileInvalidate);document.addEventListener('visibilitychange',profileInvalidate);
const profileMode=()=>PlasmaProfile.setMode(document.getElementById('profileDetail').checked,document.getElementById('profileTimestamps').checked);
for(const id of ['profileDetail','profileTimestamps'])document.getElementById(id).addEventListener('change',()=>{
  profileMode();profileHistory.length=0;profileLast=null;profileChartStamp=undefined;
});
const profileFmt=(v,n=2)=>Number.isFinite(v)?v.toFixed(n):'N/A';
function profileConfig(){
  const dynamic=new Set(['time','dt','frame','ne','ni','Te','ionEnergy','dcBias','sheathWidth','plasmaPot','floatPot','species','etchDepth','etchRate','uniformity','maskRemain','processTime','gpuTimings','fps','currentStep','stepStartTime']);
  const config=Object.fromEntries(Object.entries(sim).filter(([k])=>!dynamic.has(k)));
  if(typeof teachingPresentation!=='undefined'&&teachingPresentation)config.teachingPresentation=structuredClone(teachingPresentation);
  return config;
}
function profileEnvironment(){
  const c=visible3D(),p=PlasmaProfile.session();
  return {processClock:processClock.snapshot(),browser:navigator.userAgent,platform:navigator.platform,devicePixelRatio,visibility:document.visibilityState,
    backend:c?'WebGPU 3D':gpu?'WebGPU 2D overlay':'Canvas fallback',status:statusEl.textContent,gpuDiagnostics:structuredClone(gpuDiagnostics),deviceEpoch:PlasmaProfile.epoch(),adapter:p?.adapterInfo??null,
    screen:[screen.width,screen.height],viewport:[viewport.clientWidth,viewport.clientHeight],output:c?[c.outputWidth,c.outputHeight]:gpu?[canvas.width,canvas.height]:[fallbackCanvas.width,fallbackCanvas.height],
    requestedOutput:c?[Math.round(viewport.clientWidth*Math.min(1.5,devicePixelRatio)),Math.round(viewport.clientHeight*Math.min(1.5,devicePixelRatio))]:null,
    render:c?[c.width,c.height]:null,requestedRender:c?.plan?[c.plan.requestedRenderWidth,c.plan.requestedRenderHeight]:null,planner:c?.plan??null,effectiveSettings:c?.kinetic?.settings??c?.base??null,
    effectsReady:!!c?.kinetic,graphMetrics:c?.kinetic?.metrics()??null,workloadEstimate:profileWorkload(c),effectWarning:c?.effectWarning??null,preset:sim.fxPreset,configuration:structuredClone(profileConfig()),mode:PlasmaProfile.mode()};
}
function profileWorkload(c){
  const g=c?.kinetic,s=g?.settings;if(!s)return null;
  const volume=g.volumeActive?g.volume:null,cloud=g.cloudActive?g.cloud:null;
  const pixels=v=>v?Math.max(0,v.width||0)*Math.max(0,v.height||0):0;
  return {method:'theoretical settings products, not measured shader invocations; excludes early exits, branches, mip generation and dispatch padding',
    volumeVoxelsPerGeneration:volume?volume.n**3:0,volumeLightingSampleProduct:volume?volume.n**3*s.volumeLightSteps:0,
    volumeRaySampleProduct:pixels(volume)*Number(s.volumeSteps),cloudVoxelsPerGeneration:cloud?cloud.n**3:0,
    cloudRaySampleProduct:pixels(cloud)*s.procCloudRaySteps,cloudNestedLightSampleProduct:pixels(cloud)*s.procCloudRaySteps*s.procCloudLightSteps};
}
function profileStableKey(){
  const c=visible3D(),m=PlasmaProfile.mode();
  return JSON.stringify([profileRunRevision,m.version,PlasmaProfile.epoch(),!!gpu,!!c,viewport.clientWidth,viewport.clientHeight,c?.outputWidth,c?.outputHeight,c?.width,c?.height,!!c?.kinetic,c?.effectWarning,sim.fxPreset,profileConfig(),m.detail,m.timestampEnabled]);
}
function updateProfileUI(){
  const w=PlasmaProfile.flush(),m=PlasmaProfile.mode(),r=PlasmaProfile.resources(),c=visible3D();
  if(profileEpoch!==PlasmaProfile.epoch()){profileEpoch=PlasmaProfile.epoch();profileHistory.length=0;profileLast=null;profileChartStamp=undefined;}
  if(w&&w!==profileLast){profileLast=w;profileHistory.push(w);if(profileHistory.length>60)profileHistory.shift();}
  const rates=w?.ratesPerSecond??{},t=w?.gpuPassMs??{},timings=m.detail&&m.timestampEnabled&&m.available;
  setVal('gpuCompute',timings?t['Particle transport']?.mean:'');setVal('gpuRender',timings?t['reactor HDR scene']?.mean:'');
  setVal('gpuBloom',timings?t['Positive Bloom']?.mean:'');setVal('gpuTotal',timings?w?.gpuSummedPassMs.mean:'');
  setVal('gpuFps',rates.callbacks);setVal('memBuffers',r?r.bufferBytes/1048576:'');setVal('memTextures',r?r.textureBytes/1048576:'');setVal('memTotal',r?r.totalBytes/1048576:'');
  for(const [id,k] of [['drawCalls','draws'],['triangles','vertices'],['computeInvoc','workgroups']])setVal(id,m.detail&&gpu&&w?.seconds?w.counts[k]/w.seconds:'');
  document.getElementById('profileStatus').textContent=(gpu?(c?'WebGPU 3D':'WebGPU 2D'):'Canvas fallback')+' · '+(!m.available?'GPU timestamps unavailable':!timings?'GPU timestamps disabled':w?.gpuSummedPassMs.count?'Sampled GPU pass durations':'Waiting for timestamp samples')+' · Display FPS unavailable';
  const k=w?.counts??{},p=c?.plan,interval=w?.cpuMs.interval;
  const lines=[
    'Callback / process steps / frame submit / queue complete per s: '+[rates.callbacks,rates.simulationSteps,rates.frameSubmitted,rates.frameCompleted].map(v=>profileFmt(v,1)).join(' / '),
    'All submits / queue complete / failures: '+[k.submitted,k.completed,k.failed].map(v=>v??'N/A').join(' / '),
    'Skipped / backpressure / pending / peak: '+[k.skipped,k.backpressure,PlasmaProfile.pending(),w?.peakPending].map(v=>v??'N/A').join(' / '),
    'Frame interval p50/p95/p99 ms: '+[interval?.p50,interval?.p95,interval?.p99].map(v=>profileFmt(v)).join(' / '),
    'CPU process batch / encode+submit / draw mean ms: '+[w?.cpuMs.update.mean,w?.cpuMs.encode.mean,w?.cpuMs.draw.mean].map(v=>profileFmt(v)).join(' / '),
    'Particle updates / instances drawn / wafer dispatches / clears: '+[k.particleUpdates,k.particlesDrawn,k.waferDispatches,k.waferClears].map(v=>v??'N/A').join(' / '),
    'Dispatches / workgroups: '+(m.detail?(k.dispatches??'N/A')+' / '+(k.workgroups??'N/A'):'disabled'),
    'Volume density / lighting / cloud generations / reset calls: '+[k.volumeGenerations,k.volumeLighting,k.cloudGenerations,k.historyResets].map(v=>v??'N/A').join(' / '),
    'Timestamp attempts / readbacks / dropped / errors / invalid: '+[k.timestampAttempts,k.timestampSamples,k.timestampDropped,k.timestampErrors,k.invalidTimestampSamples].map(v=>v??'N/A').join(' / '),
    'Requested output '+(p?Math.round(viewport.clientWidth*Math.min(1.5,devicePixelRatio))+'×'+Math.round(viewport.clientHeight*Math.min(1.5,devicePixelRatio)):'N/A')+' · output '+(p?p.outputWidth+'×'+p.outputHeight:'N/A')+' · requested render '+(p?p.requestedRenderWidth+'×'+p.requestedRenderHeight:'N/A')+' · render '+(p?p.width+'×'+p.height:'N/A'),
    'Planner / tracked peak / pending retirement peak MiB: '+[p?.estimatedBytes,r?.peakTrackedBytes,r?.peakRetiredBytes].map(v=>profileFmt(v==null?null:v/1048576)).join(' / '),
    'Tracked payload only, not driver VRAM. Query slots '+m.ringSlots+'/'+m.maxRingSlots+' ('+m.readbacksPending+' busy).'
  ];
  if(m.detail&&w?.encodedPasses)lines.push('Encoded passes (window): '+Object.entries(w.encodedPasses).map(([name,n])=>name+' '+n).join(' · '));
  if(timings&&w)for(const [name,s] of Object.entries(t))lines.push(name+': '+profileFmt(s.mean)+' ms mean, p95 '+profileFmt(s.p95)+' (n='+s.count+')');
  document.getElementById('profileReadout').textContent=lines.join('\n');
  if(w===profileChartStamp)return;profileChartStamp=w;
  const chart=document.getElementById('profilerChart'),ctx=chart.getContext('2d',{willReadFrequently:true}),W=chart.width,H=chart.height;
  const series=[['callbacks','#8edaf7'],['simulationSteps','#dbb671'],['frameSubmitted','#95d985'],['frameCompleted','#cb9bf4'],['skipped','#f58f8f']];
  const peak=Math.max(10,...profileHistory.flatMap(x=>series.map(([key])=>x.ratesPerSecond[key]||0)));
  ctx.clearRect(0,0,W,H);ctx.font='10px monospace';ctx.fillStyle='#9bb1b9';ctx.fillText('events/s · scale 0–'+peak.toFixed(0),5,12);
  for(const [key,color] of series){
    ctx.strokeStyle=color;ctx.beginPath();profileHistory.forEach((v,i)=>{const x=5+i*(W-10)/59,y=H-8-(H-28)*(v.ratesPerSecond[key]||0)/peak;if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.stroke();
  }
  document.getElementById('profilerLegend').textContent='Cyan: callbacks · amber: physics · green: frame submit · purple: queue complete · red: skips';
  drawProfileTimingChart();
}
function drawProfileTimingChart(){
  const chart=document.getElementById('profileTimingChart'),ctx=chart.getContext('2d',{willReadFrequently:true}),W=chart.width,H=chart.height;
  const series=[['#dbb671',w=>w.cpuMs.update.mean],['#8edaf7',w=>w.cpuMs.encode.mean],['#cb9bf4',w=>w.gpuSummedPassMs.mean]];
  const peak=Math.max(1,...profileHistory.flatMap(w=>series.map(([,get])=>get(w)||0)));
  ctx.clearRect(0,0,W,H);ctx.font='10px monospace';ctx.fillStyle='#9bb1b9';ctx.fillText('ms (mean) · scale 0–'+peak.toFixed(1),5,12);
  for(const [color,get] of series){
    ctx.strokeStyle=color;ctx.beginPath();let connected=false;
    profileHistory.forEach((w,i)=>{const v=get(w);if(!Number.isFinite(v)){connected=false;return;}const x=5+i*(W-10)/59,y=H-8-(H-28)*v/peak;if(connected)ctx.lineTo(x,y);else ctx.moveTo(x,y);connected=true;});
    ctx.stroke();
  }
}
async function profileIdentity(){
  const scripts=JSON.stringify([...document.scripts].map(s=>s.textContent));
  let inlineScriptsSHA256=null;
  try{const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(scripts));inlineScriptsSHA256=[...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('');}catch{}
  return {mission:'PLASMA-PROFILING-001',baselineBlob:'cd7823190e63912e6972465e9ad01e6f52a2a711',inlineScriptsSHA256,identityMethod:'SHA-256 of JSON array of inline script text as parsed; match tools/profile-identity.mjs; not an HTML byte hash',location:location.protocol};
}
async function profileWait(ms,key){
  const check=()=>{
    if(profileCancelRequested){const error=new Error('cancelled by user');error.name='AbortError';throw error;}
    if(document.hidden||profileStableKey()!==key)throw new Error('configuration, renderer, viewport or visibility changed; retry after warm-up');
  };
  check();
  const deadline=performance.now()+ms;
  while(performance.now()<deadline){
    await new Promise(resolve=>setTimeout(resolve,100));
    check();
  }
}
document.getElementById('cancelBenchmark').addEventListener('click',()=>{
  if(!profileRunning)return;
  profileCancelRequested=true;
  document.getElementById('metrics').textContent='Cancelling benchmark; completed repeats will be retained.';
});
document.getElementById('benchmark').addEventListener('click',async e=>{
  if(profileRunning)return;
  profileRunning=true;profileCancelRequested=false;
  const button=e.currentTarget,cancel=document.getElementById('cancelBenchmark'),progress=document.getElementById('metrics'),caseName=document.getElementById('profileCase').value.trim()||'unnamed';
  button.disabled=true;cancel.disabled=false;cancel.focus();
  const entry={case:caseName,startedAt:new Date().toISOString(),warmupSeconds:5,targetSampleSeconds:10,repeats:[],status:'running'};
  try{
    entry.identity=await profileIdentity();entry.environment=profileEnvironment();
    const key=profileStableKey();
    progress.textContent='Benchmark: 5s warm-up; leave configuration and viewport unchanged.';
    await profileWait(5000,key);
    for(let i=0;i<3;i++){
      const before=PlasmaProfile.resources();PlasmaProfile.beginSample();
      progress.textContent='Benchmark: measuring repeat '+(i+1)+'/3 (10s)';
      await profileWait(10000,key);
      entry.repeats.push({sample:PlasmaProfile.endSample(),allocationStart:before,allocationEnd:PlasmaProfile.resources(),effectiveEnd:profileEnvironment()});
    }
    entry.status='complete';progress.textContent='Benchmark complete. Queue completion is not display FPS. Export JSON.';
  }catch(err){
    PlasmaProfile.cancelSample();entry.status=err.name==='AbortError'?'cancelled':'aborted';entry.error=err.message;
    progress.textContent=entry.status==='cancelled'?'Benchmark cancelled. '+entry.repeats.length+' complete repeat'+(entry.repeats.length===1?'':'s')+' retained.':'Benchmark aborted: '+err.message;
  }
  finally{
    profileResults.push(entry);if(profileResults.length>32)profileResults.shift();profileRunning=false;button.disabled=false;
    const returnFocus=document.activeElement===cancel;cancel.disabled=true;if(returnFocus)button.focus();
  }
});
document.getElementById('exportProfile').addEventListener('click',async()=>{
  const identity=await profileIdentity(),data={schema:'plasma-profile/1',identity,exportedAt:new Date().toISOString(),
    method:{rates:'wall-clock event windows; submission and completion boundaries independent, includes startup/control/capture in all-submission counts',gpu:'optional sampled pass timestamp differences in ns converted to ms; repeated labels summed within sample; no copy or inter-pass gaps; live samples counted on readback; benchmark GPU samples require both submission and readback within that repeat; pending boundary samples excluded; not displayed FPS',memory:'application buffer/texture descriptor payload, explicit destruction; nominal depth24plus 4 B; no driver overhead, query backing or swapchain',cpu:'performance.now() elapsed wall-clock CPU-side calls; encode includes submit; bounded sample arrays 8192 per window',presentation:null,detailDisabled:'draw/dispatch/workgroup/vertex/pass counters null (unavailable) when detailed mode off; other basic event/ledger accounting remains active'},
    environment:profileEnvironment(),resources:PlasmaProfile.resources(),recentWindows:profileHistory,benchmarks:profileResults};
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');
  a.href=url;a.download='plasma-profile-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
