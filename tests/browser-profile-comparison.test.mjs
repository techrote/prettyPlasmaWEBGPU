import test from 'node:test';
import assert from 'node:assert/strict';
import {compareProfiles} from '../tools/compare-browser-profiles.mjs';
const ident={inlineScriptsSHA256:'b'.repeat(64)};
function caseRow(kind,browser,submit=60,skip=0){
  const config={rfOn:true,fxEnabled:kind==='D0',quality:'med',dimension:'3d',particleCount:50000};
  const environment={backend:'WebGPU 3D',visibility:'visible',screen:[1920,1080],viewport:[1260,773],
    output:[1260,773],render:[1071,657],requestedOutput:[1260,773],requestedRender:[1071,657],devicePixelRatio:1,
    preset:'Chamber spectrum',configuration:config,effectiveSettings:{depthEnabled:kind==='D0'},effectsReady:true,
    graphMetrics:{active:kind==='D0',passes:kind==='D0'?{'Depth FX':1}:{}},
    deviceEpoch:3,adapter:{vendor:'nvidia',device:'dev',isFallbackAdapter:false},mode:{detail:true,timestampEnabled:false,version:0,available:true},browser};
  const sample={seconds:10.02,detail:true,pendingStart:0,pendingEnd:0,peakPending:1,
    encodedPasses:{'display 3D chamber':submit*10,...(kind==='D0'?{'Depth FX':submit*10}:{})},
    counts:{submitted:submit*10,completed:submit*10,frameFailed:0,callbacks:600,frameSubmitted:submit*10,frameCompleted:submit*10,skipped:skip*10,failed:0,backpressure:skip*10},
    cpuMs:{interval:{count:600,p50:16.67,p95:16.8,p99:17},encode:{p95:5}},gpuSummedPassMs:{mean:null}};
  return {case:kind,status:'complete',warmupSeconds:5,targetSampleSeconds:10,identity:ident,environment,
    repeats:[0,1,2].map(()=>({effectiveEnd:structuredClone(environment),sample:structuredClone(sample)}))};
}
function inputs(){return [{schema:'plasma-profile/1',identity:ident,benchmarks:['B0','D0'].map(k=>caseRow(k,'Firefox/162.1',30,30))},
  {schema:'plasma-profile/1',identity:ident,benchmarks:['B0','D0'].map(k=>caseRow(k,'Chrome/159.0',60,0))}];}
test('reports callbacks, submits, and queue-completions separately, without guessing pass time',()=>{
  const result=compareProfiles(...inputs());assert.equal(result.accepted,true);
  assert.equal(result.rows[0].firefox.rates.callbacks,600/10.02);
  assert.equal(result.rows[0].firefox.rates.frameCompleted,300/10.02);
  assert.equal(result.rows[0].firefox.gpuPassMeanMs,null);
  assert.match(result.rows[0].caveats[0],/not proof/);
});
test('rejects software, mismatched viewport, graph, bytes, and an unmeasured repeat',()=>{
  const mutations=[
    f=>{f.benchmarks[0].environment.adapter.isFallbackAdapter=true;},
    f=>{f.benchmarks[0].environment.viewport[0]++;},
    f=>{f.benchmarks[0].environment.effectiveSettings.depthEnabled=true;},
    f=>{f.identity={inlineScriptsSHA256:'a'.repeat(64)};},
    f=>{f.benchmarks[0].repeats.pop();},
    f=>{f.benchmarks[0].repeats[1].sample.counts.frameCompleted=0;},
    f=>{f.benchmarks[0].repeats[1].effectiveEnd.deviceEpoch++;},
    f=>{f.benchmarks[0].environment.visibility='hidden';},
    f=>{f.benchmarks[0].environment.mode.timestampEnabled=true;},
    f=>{f.benchmarks[0].environment.configuration.rfOn=false;},
    f=>{f.benchmarks[0].environment.browser='Chromium/157';},
    f=>{f.benchmarks[0].environment=null;},
    f=>{f.benchmarks[0].repeats[0]=null;},
    f=>{f.benchmarks[0].environment.configuration.particleCount=1000;},
    f=>{f.benchmarks.push({case:'B0 new attempt',status:'aborted'});},
  ];
  for(const mutate of mutations){const [f,c]=inputs();mutate(f);assert.equal(compareProfiles(f,c).accepted,false,mutate.toString());}
});
test('malformed or missing exports are not treated as zero',()=>{
  assert.equal(compareProfiles(null,{}).accepted,false);
});

test('rejects standby D0, mislabeled passes, and mid-window renderer/mode changes',()=>{
  const cases=[
    b=>{b.environment.effectsReady=false;b.environment.effectiveSettings=null;},
    b=>{delete b.repeats[0].sample.encodedPasses['Depth FX'];},
    b=>{b.repeats[1].effectiveEnd.graphMetrics.active=false;},
    b=>{b.repeats[1].effectiveEnd.adapter.isFallbackAdapter=true;},
    b=>{b.repeats[2].effectiveEnd.mode.timestampEnabled=true;},
    b=>{b.repeats[2].effectiveEnd.mode.version++;},
    b=>{b.repeats[0].sample.detail=false;},
    b=>{delete b.repeats[0].sample.cpuMs.interval;},
    b=>{b.repeats[0].sample.cpuMs.interval.p99=1;},
    b=>{b.repeats[0].sample.counts.callbacks=2;},
    b=>{b.repeats[0].sample.counts.completed+=600;},
    b=>{b.repeats[0].sample.counts.frameCompleted+=600;}
  ];
  for(const mutate of cases){
    const profiles=inputs();
    for(const p of profiles)mutate(p.benchmarks[1]);
    assert.equal(compareProfiles(...profiles).accepted,false,mutate.toString());
  }
  const profiles=inputs();
  profiles[0].benchmarks[0].repeats[0].sample.encodedPasses['Depth FX']=1;
  assert.equal(compareProfiles(...profiles).accepted,false);
});
test('accepts a boundary completion and non-frame submissions when the total balances',()=>{
  const profiles=inputs(),s=profiles[0].benchmarks[1].repeats[0].sample;
  s.pendingStart=1;s.pendingEnd=0;s.counts.submitted+=2;s.counts.completed+=3;
  s.counts.frameCompleted++;
  const r=compareProfiles(...profiles);
  assert.equal(r.accepted,true);
  assert.equal(r.rows[1].firefox.callbackIntervalMs.p95,16.8);
});
