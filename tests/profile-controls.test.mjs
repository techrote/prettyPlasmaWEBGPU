import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Actual profiler collector and UI handlers, with a deterministic wall clock.
// The model/renderer/environment probes are outside this cancellation fixture.
function fixture(){
  let now=0;const timers=[],nodes=new Map(),events=new Map();
  const document={hidden:false,activeElement:null,addEventListener(name,handler){events.set(name,handler);},getElementById(id){
    if(!nodes.has(id))nodes.set(id,{id,disabled:id==='cancelBenchmark',checked:false,value:id==='profileCase'?'controlled-case':'',textContent:'',listeners:new Map(),
      addEventListener(name,handler){this.listeners.set(name,handler);},focus(){document.activeElement=this;}});
    return nodes.get(id);
  }};
  const context=vm.createContext({document,window:{addEventListener(){}},performance:{now:()=>now},
    setTimeout(fn,delay){timers.push({at:now+delay,fn});},console,structuredClone});
  const source=fs.readFileSync(new URL('../src/profiling.js',import.meta.url),'utf8')+'\n'+fs.readFileSync(new URL('../src/profile-panel.js',import.meta.url),'utf8');
  vm.runInContext(source+`
    profileIdentity=async()=>({identityMethod:'fixture clock; not a browser benchmark'});
    profileEnvironment=()=>({backend:'fixture',resources:null});
    profileStableKey=()=>String(profileRunRevision);
    globalThis.fixture={state:()=>({running:profileRunning,results:profileResults}),collector:PlasmaProfile,
      invalidate:()=>{profileRunRevision++;},identity:fn=>{profileIdentity=fn;}};
  `,context);
  const drain=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
  const click=id=>{const node=document.getElementById(id);if(!node.disabled)return node.listeners.get('click')?.({currentTarget:node});};
  const advance=async ms=>{
    const end=now+ms;await drain();
    for(;;){timers.sort((a,b)=>a.at-b.at);if(!timers.length||timers[0].at>end)break;const timer=timers.shift();now=timer.at;timer.fn();await drain();}
    now=end;await drain();
  };
  return {...context.fixture,document,nodes,click,advance,drain,event:(name,id,key)=>events.get(name)?.({type:name,target:document.getElementById(id),key}),now:()=>now};
}

test('cancel before asynchronous identity completes creates one cancelled entry and no sample',async()=>{
  const h=fixture();let resolveIdentity;h.identity(()=>new Promise(resolve=>{resolveIdentity=resolve;}));
  h.click('cancelBenchmark');assert.equal(h.state().results.length,0);
  const run=h.click('benchmark');assert.equal(h.state().running,true);
  assert.equal(h.nodes.get('benchmark').disabled,true);assert.equal(h.nodes.get('cancelBenchmark').disabled,false);
  h.click('benchmark');h.click('cancelBenchmark');resolveIdentity({identityMethod:'delayed fixture identity'});await run;
  const state=h.state();assert.equal(state.running,false);assert.equal(state.results.length,1);
  assert.equal(state.results[0].status,'cancelled');assert.equal(state.results[0].repeats.length,0);
  assert.match(h.nodes.get('metrics').textContent,/0 complete repeats retained/);
  assert.equal(h.nodes.get('benchmark').disabled,false);assert.equal(h.nodes.get('cancelBenchmark').disabled,true);
  h.collector.beginSample();h.collector.cancelSample();
});

test('cancelling a partial repeat preserves only completed windows and permits a fresh complete run',async()=>{
  const h=fixture(),run=h.click('benchmark');await h.advance(15200);
  assert.equal(h.state().running,true);h.nodes.get('cancelBenchmark').focus();h.click('cancelBenchmark');await h.advance(100);await run;
  const first=h.state().results[0];assert.equal(first.status,'cancelled');assert.equal(first.repeats.length,1);
  assert.equal(first.repeats[0].sample.seconds,10);assert.equal(h.document.activeElement.id,'benchmark');
  assert.match(h.nodes.get('metrics').textContent,/1 complete repeat retained/);
  const restart=h.click('benchmark');await h.advance(35000);await restart;
  const second=h.state().results[1];assert.equal(second.status,'complete');assert.equal(second.repeats.length,3);
  for(const repeat of second.repeats)assert.equal(repeat.sample.seconds,10);
  assert.equal(h.state().running,false);assert.equal(h.nodes.get('cancelBenchmark').disabled,true);
  h.collector.beginSample();h.collector.cancelSample();
});

test('configuration and visibility invalidation remain distinct from explicit cancellation',async()=>{
  for(const invalidate of [h=>h.invalidate(),h=>{h.document.hidden=true;}]){
    const h=fixture(),run=h.click('benchmark');await h.advance(100);invalidate(h);await h.advance(100);await run;
    const entry=h.state().results[0];assert.equal(entry.status,'aborted');assert.equal(entry.repeats.length,0);
    assert.match(entry.error,/configuration, renderer, viewport or visibility changed/);
    assert.equal(h.nodes.get('cancelBenchmark').disabled,true);assert.equal(h.nodes.get('benchmark').disabled,false);
  }
});

test('Tab navigation and held Cancel interactions preserve the run until explicit cancellation',async()=>{
  const h=fixture(),run=h.click('benchmark');await h.advance(100);
  assert.equal(h.document.activeElement.id,'cancelBenchmark');
  for(const [type,id,key] of [['keydown','cancelBenchmark','Tab'],['keydown','exportProfile','Tab'],['keydown','cancelBenchmark',' '],['pointerdown','cancelBenchmark',null]]){
    h.event(type,id,key);await h.advance(200);assert.equal(h.state().running,true,type+' '+id+' '+key);
  }
  h.click('cancelBenchmark');await h.advance(100);await run;
  assert.equal(h.state().results[0].status,'cancelled');
  const next=h.click('benchmark');await h.advance(100);
  h.event('keydown','profileDetail',' ');await h.advance(100);await next;
  assert.equal(h.state().results[1].status,'aborted','configuration keyboard activity remains guarded');
});
