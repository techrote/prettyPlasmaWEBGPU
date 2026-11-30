// Deterministic fake GPU. All query values are synthetic test fixtures,
// NEVER physical timings, software adapter performance, or browser evidence.
function profileFixtureSuite(core,html,panel,test,assert){
  function harness(supported=true,holdMaps=false){
    let t=0,queryCreates=0,resolves=0,submits=0;
    const fences=[],maps=[],queries=[];
    const p=new Function('performance','GPUBufferUsage','GPUMapMode',core+'\nreturn PlasmaProfile;')(
      {now:()=>t},{QUERY_RESOLVE:1,COPY_SRC:2,COPY_DST:4,MAP_READ:8},{READ:1});
    const device={
      features:new Set(supported?['timestamp-query']:[]),
      createQuerySet(desc){queryCreates++;const q={desc,written:new Map(),destroyed:false,destroy(){this.destroyed=true;}};queries.push(q);return q;},
      createBuffer(desc){return {desc,data:new ArrayBuffer(desc.size),mapState:'unmapped',destroyed:false,
        destroy(){this.destroyed=true;this.mapState='unmapped';},
        mapAsync(){this.mapState='pending';if(!holdMaps){this.mapState='mapped';return Promise.resolve();}
          return new Promise((resolve,reject)=>maps.push({resolve:()=>{if(!this.destroyed)this.mapState='mapped';resolve();},reject:()=>{this.mapState='unmapped';reject(Error('map failed'));}}));},
        getMappedRange(offset,size){assert.equal(this.mapState,'mapped');return this.data.slice(offset,offset+size);},
        unmap(){this.mapState='unmapped';}};},
      createTexture(desc){return {desc,destroyed:false,destroy(){this.destroyed=true;}};},
      createCommandEncoder(){
        let index=0;const pass=desc=>{
          const tw=desc.timestampWrites;
          if(tw){assert.ok(supported);assert.ok(tw.endOfPassWriteIndex<tw.querySet.desc.count);
            const start=BigInt(index++*2000000);tw.querySet.written.set(tw.beginningOfPassWriteIndex,start);tw.querySet.written.set(tw.endOfPassWriteIndex,start+1000000n);}
          return {draw(){},dispatchWorkgroups(){},end(){}};
        };
        return {beginComputePass:pass,beginRenderPass:pass,
          resolveQuerySet(q,first,count,buf,offset){resolves++;assert.equal(offset%256,0);assert.ok(count<=q.desc.count);const words=new BigUint64Array(buf.data);for(let i=0;i<count;i++){assert.ok(q.written.has(first+i));words[i]=q.written.get(first+i);}},
          copyBufferToBuffer(src,so,dst,doff,len){new Uint8Array(dst.data,doff,len).set(new Uint8Array(src.data,so,len));},finish(){return {};}};
      },
      queue:{submit(){submits++;},onSubmittedWorkDone(){return new Promise((resolve,reject)=>fences.push({resolve,reject}));}}
    };
    p.attach(device,{test:true});const drain=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
    const complete=async(ok=true)=>{const f=fences.shift();assert.ok(f,'no pending fence');if(ok)f.resolve();else f.reject(Error('queue lost'));await drain();};
    const frame=(labels=['Particle transport','Positive Bloom','Positive Bloom'],kind='frame')=>{
      const e=p.encoder(device,undefined,kind);
      for(const label of labels){const pass=p.beginPass(e,'compute',{label});p.dispatch(pass,2,3,4);pass.end();}
      p.count(e,'particleUpdates',64);p.submit(device,e);
    };
    const state=()=>({queryCreates,resolves,submits,queries,fences,maps});
    return {p,device,state,drain,complete,frame,tick:(ms)=>t+=ms};
  }
  test('embedded source parity and all scripts parse; native pass hooks are not bypassed',()=>{
    assert.ok(html.includes('<!-- plasma-profiler:start -->\n<script>\n'+core+'</script>\n<!-- plasma-profiler:end -->'));
    assert.ok(html.includes('// plasma-profile-panel:start\n'+panel+'// plasma-profile-panel:end'));
    const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)];
    assert.ok(scripts.length>=5);for(const m of scripts)new Function(m[1]);
    const application=html.slice(html.indexOf('<!-- plasma-profiler:end -->'));
    assert.ok(!/\.(beginComputePass|beginRenderPass|createBuffer|createTexture|createCommandEncoder|dispatchWorkgroups)\(/.test(application));
    assert.ok(!/\.queue\.submit\(/.test(application));
    assert.ok(!/<script[^>]+src=/i.test(html));assert.ok(application.includes("PlasmaProfile.event('simulationSteps')"));
    assert.ok(application.includes("PlasmaProfile.event('backpressure')"));
    assert.ok(application.includes("profileTimingChart"));
  });
  test('nearest-rank frame intervals and empty metrics remain unavailable',()=>{
    const {p}=harness();const w=new p.Window(0,0);w.cpu.interval.push(10,20,30,40,100);
    const s=w.snapshot(1000,0);assert.equal(s.cpuMs.interval.p50,30);assert.equal(s.cpuMs.interval.p95,100);assert.equal(s.cpuMs.interval.p99,100);
    assert.equal(s.gpuSummedPassMs.mean,null);assert.equal(s.cpuMs.encode.mean,null);
  });
  test('descriptor bytes: 3D mips, array layers, MSAA and unknown format',()=>{
    const {p}=harness();
    assert.equal(p.textureBytes({size:[8,8,8],dimension:'3d',format:'rgba16float',mipLevelCount:4}),4680);
    assert.equal(p.textureBytes({size:[8,8,3],format:'rgba8unorm',mipLevelCount:2}),960);
    assert.equal(p.textureBytes({size:[4,8],format:'depth24plus',sampleCount:4}),512);
    assert.equal(p.textureBytes({size:[4,8],format:'unknown'}),null);
  });
  test('retirement, resize transition peaks and repeated toggle cycles return to baseline',()=>{
    const {p,device}=harness(),d={label:'chamber HDR',size:[8,8],format:'rgba16float'};
    let prev=p.allocate(device,'texture',d);
    p.beginSample();
    for(let i=0;i<100;i++){
      p.retire(prev);p.retire(prev);const next=p.allocate(device,'texture',d);
      assert.equal(p.resources().totalBytes,1024);assert.equal(p.resources().retiredAwaitingDestroyBytes,512);
      p.destroy(prev);prev=next;
      assert.equal(p.resources().totalBytes,512);
    }
    const s=p.endSample();assert.equal(s.peakTrackedBytes,1024);assert.equal(s.peakRetirementBytes,512);
    assert.equal(p.resources().trackedLiveCount,1);p.destroy(prev);assert.equal(p.resources().totalBytes,0);
    assert.equal(p.resources().driverVRAMBytes,null);
  });
  test('unsupported timestamp feature does not create query resources or invent GPU time',async()=>{
    const h=harness(false);h.p.setMode(true,true);h.p.beginSample();h.frame();await h.complete();h.tick(1000);
    const s=h.p.endSample();assert.equal(h.state().queryCreates,0);assert.equal(s.counts.timestampSamples,0);
    assert.equal(s.gpuSummedPassMs.mean,null);assert.equal(s.counts.frameSubmitted,1);assert.equal(s.counts.frameCompleted,1);assert.equal(s.counts.dispatches,3);
  });
  test('asynchronous timestamp aggregation sums repeated pass labels',async()=>{
    const h=harness();h.p.setMode(true,true);h.p.beginSample();h.frame();assert.equal(h.p.pending(),1);
    await h.complete();await h.drain();h.tick(1000);const s=h.p.endSample();
    assert.equal(s.counts.timestampSamples,1);assert.equal(s.gpuPassMs['Particle transport'].mean,1);
    assert.equal(s.gpuPassMs['Positive Bloom'].mean,2);assert.equal(s.gpuSummedPassMs.mean,3);
    assert.equal(s.encodedPasses['Positive Bloom'],2);assert.equal(s.counts.workgroups,72);
    assert.equal(s.pendingStart+s.counts.submitted-s.counts.completed-s.counts.failed,s.pendingEnd);
  });
  test('readback saturation is bounded to three slots, drops instead of awaiting',async()=>{
    const h=harness(true,true);h.p.setMode(true,true);h.p.beginSample();
    for(let i=0;i<25;i++){h.frame();await h.complete();}
    assert.equal(h.state().queryCreates,3);assert.equal(h.state().maps.length,3);assert.equal(h.p.mode().readbacksPending,3);
    assert.equal(h.p.resources().bufferBytes,3*2*128*16);
    for(const m of h.state().maps)m.resolve();await h.drain();h.tick(1000);const s=h.p.endSample();
    assert.equal(s.counts.timestampAttempts,4);assert.equal(s.counts.timestampDropped,1);assert.equal(s.counts.timestampSamples,3);
    assert.equal(h.p.mode().readbacksPending,0);h.p.setMode(true,false);assert.equal(h.p.resources().bufferBytes,0);assert.equal(h.p.mode().ringSlots,0);
  });
  test('overflow drops entire incomplete sample without resolving unwritten queries',async()=>{
    const h=harness();h.p.setMode(true,true);h.p.beginSample();h.frame(Array.from({length:129},()=> 'repeat'));
    await h.complete();h.tick(1000);const s=h.p.endSample();
    assert.equal(h.state().resolves,0);assert.equal(s.counts.timestampDropped,1);assert.equal(s.counts.timestampSamples,0);assert.equal(s.counts.dispatches,129);
  });
  test('detailed disabled mode keeps basic accounting and uses no timestamp resources',async()=>{
    const h=harness();h.p.setMode(false,true);h.p.beginSample();h.frame();await h.complete();h.tick(1000);
    const s=h.p.endSample();assert.equal(s.counts.dispatches,null);assert.equal(s.counts.draws,null);assert.equal(s.encodedPasses,null);assert.equal(s.detail,false);assert.equal(s.counts.particleUpdates,64);
    assert.equal(s.counts.frameCompleted,1);assert.equal(s.gpuSummedPassMs.mean,null);assert.equal(h.state().queryCreates,0);
  });
  test('fence coalescing counts submissions and completions independently',async()=>{
    const h=harness();h.p.beginSample();h.frame([], 'startup');h.frame([]);h.frame([], 'control');
    assert.equal(h.state().fences.length,1);assert.equal(h.p.pending(),3);await h.complete();
    assert.equal(h.state().fences.length,1);assert.equal(h.p.pending(),2);await h.complete();
    h.tick(1000);const s=h.p.endSample();assert.equal(s.counts.submitted,3);assert.equal(s.counts.completed,3);
    assert.equal(s.counts.frameSubmitted,1);assert.equal(s.counts.frameCompleted,1);assert.equal(s.peakPending,3);
  });
  test('queue rejection is not completion; map rejection does not leak slot',async()=>{
    const h=harness(true,true);h.p.setMode(true,true);h.p.beginSample();h.frame();await h.complete(false);
    assert.equal(h.state().maps.length,1);h.state().maps[0].reject();await h.drain();h.tick(1000);
    const s=h.p.endSample();assert.equal(s.counts.failed,1);assert.equal(s.counts.frameFailed,1);assert.equal(s.counts.completed,0);
    assert.equal(s.counts.timestampErrors,1);assert.equal(h.p.mode().readbacksPending,0);
  });
  test('abandoned encoder, mode switch and old-device completion cannot contaminate new sample',async()=>{
    const h=harness(true,true);h.p.setMode(true,true);
    const e=h.p.encoder(h.device,undefined,'frame');h.p.beginPass(e,'render',{label:'abandoned'}).end();h.p.cancel();
    assert.equal(h.p.mode().readbacksPending,0);
    // Re-arm cadence via independent fixture for pending-map case.
    const q=harness(true,true);q.p.setMode(true,true);q.frame();await q.drain();q.p.setMode(true,false);q.p.setMode(true,true);
    q.p.beginSample();q.state().maps[0].resolve();await q.drain();await q.complete();q.tick(1000);const s=q.p.endSample();
    assert.equal(s.counts.timestampSamples,0);assert.equal(s.counts.timestampDropped,1);
    const j=harness(true,true);j.p.setMode(true,true);j.frame();await j.drain();const epoch=j.p.epoch();
    j.p.detach(j.device);assert.equal(j.p.resources(),null);assert.equal(j.p.epoch(),epoch+1);
    j.p.attach(j.device,{test:'restart'});j.p.beginSample();j.state().maps[0].resolve();await j.complete();j.tick(1000);
    const fresh=j.p.endSample();assert.equal(fresh.counts.completed,0);assert.equal(fresh.counts.timestampSamples,0);assert.equal(j.p.pending(),0);
  });
  test('warm-up timestamp readback does not enter measured benchmark repeat',async()=>{
    const h=harness(true,true);h.p.setMode(true,true);h.frame();await h.drain();h.p.beginSample();
    h.state().maps[0].resolve();await h.drain();await h.complete();h.tick(1000);
    const s=h.p.endSample();assert.equal(s.counts.timestampSamples,0);assert.equal(s.gpuSummedPassMs.mean,null);
    assert.equal(s.pendingStart,1);assert.equal(s.pendingEnd,0);assert.equal(s.counts.completed,1);
  });
}
