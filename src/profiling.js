// PLASMA-PROFILING-001 — offline host diagnostics; no runtime imports.
const PlasmaProfile = (() => {
  const now = () => performance.now();
  const devices = new WeakMap(), resources = new WeakMap(), encoders = new WeakMap(), passes = new WeakMap();
  const keys = ['callbacks','simulationSteps','submitted','completed','failed','frameSubmitted','frameCompleted','frameFailed','skipped','backpressure','draws','vertices','dispatches','workgroups','particleUpdates','particlesDrawn','waferDispatches','waferClears','volumeGenerations','volumeLighting','cloudGenerations','historyResets','timestampAttempts','timestampSamples','timestampDropped','timestampErrors','invalidTimestampSamples'];
  const blank = () => Object.fromEntries(keys.map(k => [k,0]));
  const quantile = (a,q) => a.length ? [...a].sort((x,y)=>x-y)[Math.max(0,Math.ceil(a.length*q)-1)] : null;
  const stats = a => ({count:a.length,mean:a.length?a.reduce((s,v)=>s+v,0)/a.length:null,p50:quantile(a,.5),p95:quantile(a,.95),p99:quantile(a,.99)});
  const bounded = (a,v) => { if(Number.isFinite(v)&&v>=0&&a.length<8192) a.push(v); };
  class Window {
    constructor(t=now(),pending=0,allocation=null,detailed=detail) {
      this.detailed=detailed;
      this.start=t;this.pendingStart=pending;this.peakPending=pending;this.counts=blank();
      this.peakTrackedBytes=allocation?.totalBytes??0;this.peakRetirementBytes=allocation?.retiredAwaitingDestroyBytes??0;
      this.cpu={interval:[],update:[],encode:[],draw:[]};this.gpu=Object.create(null);this.gpuTotal=[];this.passCounts=Object.create(null);
    }
    add(k,n=1) { if(Object.hasOwn(this.counts,k))this.counts[k]+=n; }
    timing(values) {
      let total=0;
      for(const [k,v] of Object.entries(values)){bounded(this.gpu[k]??=[],v);total+=v;}
      bounded(this.gpuTotal,total);this.add('timestampSamples');
    }
    snapshot(t,pending) {
      const seconds=Math.max(0,(t-this.start)/1000),counts={...this.counts};
      if(!this.detailed)for(const k of ['draws','vertices','dispatches','workgroups'])counts[k]=null;
      return {seconds,pendingStart:this.pendingStart,pendingEnd:pending,peakPending:this.peakPending,detail:this.detailed,counts,peakTrackedBytes:this.peakTrackedBytes,peakRetirementBytes:this.peakRetirementBytes,
        ratesPerSecond:Object.fromEntries(['callbacks','simulationSteps','submitted','completed','frameSubmitted','frameCompleted','skipped'].map(k=>[k,seconds?this.counts[k]/seconds:null])),
        cpuMs:Object.fromEntries(Object.entries(this.cpu).map(([k,a])=>[k,stats(a)])),
        gpuPassMs:Object.fromEntries(Object.entries(this.gpu).map(([k,a])=>[k,stats(a)])),gpuSummedPassMs:stats(this.gpuTotal),encodedPasses:this.detailed?{...this.passCounts}:null};
    }
  }
  let current=null, epoch=0, detail=true, timestampEnabled=false, modeVersion=0, live=new Window(), last=null, sample=null;
  const windows = fn => {fn(live);if(sample)fn(sample);};
  const event = (k,n=1) => windows(w=>w.add(k,n));
  const cpu = (k,v) => windows(w=>bounded(w.cpu[k],v));
  const pending = () => current?.pending||0;
  const notePending = n => windows(w=>w.peakPending=Math.max(w.peakPending,n));
  const countPasses = obj => windows(w=>{for(const [k,n] of Object.entries(obj))w.passCounts[k]=(w.passCounts[k]||0)+n;});
  const flush = (t=now()) => {
    if(t-live.start>=1000){last=live.snapshot(t,pending());live=new Window(t,pending(),current?.ledger.snapshot());}
    return last;
  };
  const beginSample = () => {if(sample)throw new Error('sample already active');sample=new Window(now(),pending(),current?.ledger.snapshot());};
  const endSample = () => {if(!sample)throw new Error('no sample');const value=sample.snapshot(now(),pending());sample=null;return value;};
  const cancelSample = () => {sample=null;};
  function noteResource(ledger){if(current?.ledger!==ledger)return;windows(w=>{w.peakTrackedBytes=Math.max(w.peakTrackedBytes,ledger.bytes.buffer+ledger.bytes.texture);w.peakRetirementBytes=Math.max(w.peakRetirementBytes,ledger.retired);});}
  const formats = {'r8unorm':1,'rgba8unorm':4,'rgba16float':8,'r32float':4,'depth24plus':4};
  // Descriptor payload only. depth24plus uses nominal four bytes.
  function textureBytes(d) {
    const size=d.size,w=size.width??size[0],h=size.height??size[1]??1,z=size.depthOrArrayLayers??size[2]??1;
    const bpp=formats[d.format];if(!bpp)return null;
    let sum=0;
    for(let i=0;i<(d.mipLevelCount??1);i++)sum+=Math.max(1,Math.floor(w/2**i))*Math.max(1,Math.floor(h/2**i))*(d.dimension==='3d'?Math.max(1,Math.floor(z/2**i)):z)*bpp*(d.sampleCount??1);
    return sum;
  }
  function category(label='',type) {
    if(/profiler/i.test(label))return 'profiler';
    if(/ocean|FFT|spectrum|parameters/i.test(label))return 'spectral FFT';
    if(/particle|transport/i.test(label))return 'particles';
    if(/wafer|ion hits/i.test(label))return 'wafer';
    if(/history|previous depth|prior scene|feedback/i.test(label))return 'history/feedback';
    if(/XenoVolume|volume (radiance|density|opacity|cache)/i.test(label))return 'volume';
    if(/cloud/i.test(label))return 'cloud';
    if(/SceneAux|pyramid/i.test(label))return 'SceneAux/depth pyramid';
    if(/MSAA|occlusion|chamber HDR|visible materials/i.test(label))return 'scene targets';
    if(/bloom|compositor|presentation resolve|mask/i.test(label))return 'compositor';
    return type==='buffer'?'other buffers':'other textures';
  }
  class Ledger {
    constructor(){this.bytes={buffer:0,texture:0};this.groups=Object.create(null);this.peak=0;this.retired=0;this.peakRetired=0;this.unknown=0;this.created=0;this.destroyed=0;this.closed=false;}
    add(resource,type,desc){
      if(this.closed)return;
      const bytes=type==='buffer'?desc.size:textureBytes(desc),group=category(desc.label,type);
      const row={ledger:this,type,bytes:bytes??0,unknown:bytes===null,group,retired:false};
      resources.set(resource,row);this.created++;this.unknown+=+row.unknown;
      this.bytes[type]+=row.bytes;this.groups[group]=(this.groups[group]||0)+row.bytes;
      this.peak=Math.max(this.peak,this.bytes.buffer+this.bytes.texture);noteResource(this);
    }
    retire(row){if(!this.closed&&!row.retired){row.retired=true;this.retired+=row.bytes;this.peakRetired=Math.max(this.peakRetired,this.retired);noteResource(this);}}
    // A readback can settle after device detach. Its original ledger must still
    // record destruction; it never writes into the replacement session.
    release(row){this.destroyed++;this.bytes[row.type]-=row.bytes;this.groups[row.group]-=row.bytes;this.unknown-=+row.unknown;if(row.retired)this.retired-=row.bytes;}
    snapshot(){return {bufferBytes:this.bytes.buffer,textureBytes:this.bytes.texture,totalBytes:this.bytes.buffer+this.bytes.texture,byCategory:{...this.groups},peakTrackedBytes:this.peak,retiredAwaitingDestroyBytes:this.retired,peakRetiredBytes:this.peakRetired,created:this.created,explicitlyDestroyed:this.destroyed,trackedLiveCount:this.created-this.destroyed,unaccountedFormatCount:this.unknown,driverVRAMBytes:null};}
  }
  function allocate(d,type,desc,owner) {
    const r=type==='buffer'?d.createBuffer(desc):d.createTexture(desc);devices.get(d)?.ledger.add(r,type,desc);owner?.own?.(r);return r;
  }
  function retire(r){const row=resources.get(r);if(row)row.ledger.retire(row);}
  function destroy(r){if(!r)return;r.destroy();const row=resources.get(r);if(row){row.ledger.release(row);resources.delete(r);}}
  // At most three readback slots, 128 pass pairs each, every eighth frame.
  const SLOT_COUNT=3, PAIRS=128, PERIOD=8;
  class Ring {
    constructor(p){this.p=p;this.slots=[];this.sequence=0;this.closed=false;}
    free(slot){
      slot.query.destroy();destroy(slot.resolve);destroy(slot.read);
      this.slots=this.slots.filter(x=>x!==slot);
    }
    setEnabled(on){if(!on)for(const slot of [...this.slots])if(!slot.busy)this.free(slot);}
    begin(kind){
      if(this.closed||!detail||!timestampEnabled||!this.p.supported||kind!=='frame')return null;
      if(this.sequence++%PERIOD)return null;event('timestampAttempts');
      let slot=this.slots.find(s=>!s.busy);
      if(!slot&&this.slots.length<SLOT_COUNT){
        let query,resolve,read;
        try{
          const d=this.p.device,size=PAIRS*16;
          query=d.createQuerySet({type:'timestamp',count:PAIRS*2,label:'plasma profiler queries'});
          resolve=allocate(d,'buffer',{label:'plasma profiler resolve',size,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});
          read=allocate(d,'buffer',{label:'plasma profiler readback',size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
          slot={query,resolve,read,busy:false};this.slots.push(slot);
        }catch(e){query?.destroy();destroy(resolve);destroy(read);event('timestampErrors');return null;}
      }
      if(!slot){event('timestampDropped');return null;}
      slot.busy=true;slot.labels=[];slot.overflow=false;slot.version=modeVersion;slot.sampleAtSubmit=sample;return slot;
    }
    writes(slot,label){
      if(!slot)return undefined;
      if(slot.labels.length>=PAIRS){slot.overflow=true;return undefined;}
      const i=slot.labels.length*2;slot.labels.push(label);
      return {querySet:slot.query,beginningOfPassWriteIndex:i,endOfPassWriteIndex:i+1};
    }
    release(slot){if(!slot)return;slot.busy=false;slot.labels=[];slot.sampleAtSubmit=null;if(!timestampEnabled||!detail)this.free(slot);}
    resolve(slot,encoder){
      if(!slot)return false;
      if(slot.overflow||!slot.labels.length){event('timestampDropped');this.release(slot);return false;}
      encoder.resolveQuerySet(slot.query,0,slot.labels.length*2,slot.resolve,0);
      encoder.copyBufferToBuffer(slot.resolve,0,slot.read,0,slot.labels.length*16);return true;
    }
    read(slot){
      const length=slot.labels.length*16,labels=[...slot.labels],version=slot.version,sampleAtSubmit=slot.sampleAtSubmit;
      Promise.resolve().then(()=>{if(!this.closed)return slot.read.mapAsync(GPUMapMode.READ,0,length);}).then(()=>{
        if(this.closed)return;
        const words=new BigUint64Array(slot.read.getMappedRange(0,length)),values=Object.create(null);
        for(let i=0;i<labels.length;i++){
          const a=words[2*i],b=words[2*i+1];
          if(b<a){event('invalidTimestampSamples');return;}
          const ms=Number(b-a)/1e6;
          values[labels[i]]=(values[labels[i]]||0)+ms;
        }
        if(detail&&timestampEnabled&&version===modeVersion){live.timing(values);if(sample&&sample===sampleAtSubmit)sample.timing(values);}else event('timestampDropped');
      }).catch(()=>{if(!this.closed)event('timestampErrors');}).finally(()=>{
        if(this.closed)return;
        if(slot.read.mapState==='mapped')slot.read.unmap();
        this.release(slot);
      });
    }
    dispose(){this.closed=true;for(const slot of [...this.slots])this.free(slot);}
  }
  class Session {
    constructor(device,adapterInfo){
      this.device=device;this.adapterInfo=adapterInfo;this.supported=device.features.has('timestamp-query');this.ledger=new Ledger();
      this.pending=0;this.pendingFrames=0;this.fenced=false;this.closed=false;this.active=null;this.ring=new Ring(this);
    }
    submitted(kind){
      this.pending++;if(kind==='frame')this.pendingFrames++;
      event('submitted');if(kind==='frame')event('frameSubmitted');notePending(this.pending);this.fence();
    }
    fence(){
      if(this.fenced||this.closed||!this.pending)return;
      this.fenced=true;const n=this.pending,f=this.pendingFrames;
      // One outstanding completion promise per device; later submissions form a batch.
      const done=ok=>{
        if(this.closed)return;
        this.pending-=n;this.pendingFrames-=f;this.fenced=false;
        event(ok?'completed':'failed',n);event(ok?'frameCompleted':'frameFailed',f);this.fence();
      };
      try{this.device.queue.onSubmittedWorkDone().then(()=>done(true),()=>done(false));}catch(e){done(false);}
    }
    cancel(){
      if(this.active){if(this.active.slot)event('timestampDropped');this.ring.release(this.active.slot);this.active=null;}
    }
    close(){
      this.closed=true;event('failed',this.pending);event('frameFailed',this.pendingFrames);this.pending=this.pendingFrames=0;
      this.active=null;this.ring.dispose();this.ledger.closed=true;
    }
  }
  function attach(device,info){const p=new Session(device,info);devices.set(device,p);current=p;epoch++;last=null;live=new Window(now());return p;}
  function detach(device){const p=devices.get(device);if(!p||p.closed)return;p.close();devices.delete(device);if(current===p){current=null;epoch++;last=null;live=new Window(now());}}
  function encoder(d,desc,kind='frame'){
    const raw=d.createCommandEncoder(desc),p=devices.get(d);
    if(p){
      if(p.active)throw new Error('nested profiler encoder');
      const state={p,kind,slot:p.ring.begin(kind),start:now(),counts:blank(),labels:Object.create(null),detail};
      encoders.set(raw,state);p.active=state;
    }
    return raw;
  }
  function writes(d,label){const p=devices.get(d);return p?.ring.writes(p.active?.slot,label);}
  function beginPass(e,kind,desc={}){
    const state=encoders.get(e),label=desc.label||kind;
    if(state?.detail){
      state.labels[label]=(state.labels[label]||0)+1;
      if(!desc.timestampWrites){const tw=state.p.ring.writes(state.slot,label);if(tw)desc={...desc,timestampWrites:tw};}
    }
    const pass=kind==='compute'?e.beginComputePass(desc):e.beginRenderPass(desc);
    if(state?.detail)passes.set(pass,state);return pass;
  }
  function draw(pass,...args){pass.draw(...args);const s=passes.get(pass);if(s){s.counts.draws++;s.counts.vertices+=args[0]*(args[1]??1);}}
  function dispatch(pass,...args){pass.dispatchWorkgroups(...args);const s=passes.get(pass);if(s){s.counts.dispatches++;s.counts.workgroups+=args[0]*(args[1]??1)*(args[2]??1);}}
  function count(e,k,n=1){const s=encoders.get(e);if(s&&Object.hasOwn(s.counts,k))s.counts[k]+=n;}
  function submit(d,e){
    const s=encoders.get(e);let read=false;
    try{
      if(s?.slot){read=s.p.ring.resolve(s.slot,e);if(!read)s.slot=null;}
      d.queue.submit([e.finish()]);
    }catch(err){if(s)s.p.cancel();throw err;}
    if(!s)return;
    s.p.active=null;
    for(const [k,n] of Object.entries(s.counts))if(n)event(k,n);
    countPasses(s.labels);cpu('encode',now()-s.start);s.p.submitted(s.kind);
    if(read)s.p.ring.read(s.slot);
  }
  function setMode(d,t){const changed=detail!==!!d||timestampEnabled!==!!t;if(changed)modeVersion++;detail=!!d;timestampEnabled=!!t;current?.ring.setEnabled(detail&&timestampEnabled);if(changed){last=null;live=new Window(now(),pending(),current?.ledger.snapshot());}}
  function mode(){return {detail,timestampEnabled,version:modeVersion,available:!!current?.supported,ringSlots:current?.ring.slots.length??0,readbacksPending:current?.ring.slots.filter(s=>s.busy).length??0,maxRingSlots:SLOT_COUNT,pairsPerSlot:PAIRS,sampleEveryFrames:PERIOD};}
  return {Window,Ledger,Ring,Session,textureBytes,attach,detach,allocate,retire,destroy,encoder,writes,beginPass,draw,dispatch,count,submit,event,cpu,flush,beginSample,endSample,cancelSample,setMode,mode,
    busy:()=>pending()>0,pending,epoch:()=>epoch,session:()=>current,cancel:()=>current?.cancel(),resources:()=>current?.ledger.snapshot()??null};
})();
