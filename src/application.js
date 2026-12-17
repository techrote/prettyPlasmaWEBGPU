
// ============================================
// PLASMA CHAMBER
// ============================================

const canvas = document.getElementById('scene');
const fallbackCanvas = document.getElementById('fallback');
const canvas3D = document.getElementById('scene3d');
const statusEl = document.getElementById('status');
const notificationEl = document.getElementById('notification');

// Simulation state
const sim = {
  running: false,
  time: 0,
  dt: 1/60,
  frame: 0,
  
  // RF
  rfOn: false,
  icpPower: 1200,
  biasPower: 300,
  biasFreq: 13.56,
  pulseDuty: 100,
  pulseFreq: 0,
  
  // Gas
  flows: { sf6: 100, o2: 20, ar: 50, he: 0, cl2: 0, chf3: 0 },
  pressure: 20,
  throttle: 50,
  pumpSpeed: 80,
  
  // Wafer
  waferSize: 150,
  maskType: 'pr',
  electrodeTemp: 20,
  heBack: 10,
  targetDepth: 2.0,
  selectivity: 50,
  targetRate: 200,
  recipeMode: 'custom',
  
  // Plasma physics (computed)
  ne: 0, ni: 0, Te: 0, ionEnergy: 0, dcBias: 0, sheathWidth: 0,
  plasmaPot: 0, floatPot: 0,
  species: { sf5: 0, sf3: 0, ar: 0, f: 0, o: 0, sif4: 0 },
  
  // Process
  etchDepth: 0,
  etchRate: 0,
  uniformity: 0,
  maskRemain: 1.5,
  maskThickness: 1.5,
  processTime: 0,
  
  // Visualization
  dimension: '3d',
  fxEnabled: true,
  fxPreset: 'Chamber spectrum',
  fxTarget: 'preset',
  fxOverrides: {},
  orbit: [...viewPoses.chamber],
  lutCustom: '#a468ff',
  viewMode: 'chamber',
  quality: 'med',
  bloomIntensity: 1.5,
  bloomThreshold: 0.8,
  exposure: 1.0,
  gamma: 2.2,
  particleCount: 50000,
  trailLength: 16,
  showFieldLines: true,
  showSheath: true,
  showDensity: true,
  showTemp: true,
  showPotential: false,
  showParticles: true,
  showIons: true,
  showWafer: true,
  showCoil: true,
  showGasFlow: true,
  showEtchProfile: true,
  lut: 'plasma',
  lutContrast: 1.0,
  lutSat: 1.0,
  lutHue: 0,
  
  // Turbulence
  turbEnabled: true,
  turbAnimate: true,
  turbDensity: 2.5,
  turbCoverage: 0.7,
  turbScale: 5.85,
  turbAltitude: 0.4,
  turbDetail: 0.3,
  turbRay: 16,
  turbLight: 2,
  turbShadow: 8,
  turbSun: 15,
  turbHeight: 5,
  turbCache: 24,
  turbUpdate: 1,
  turbSmooth: 0.95,
  turbNoiseType: 1,
  turbOctaves: 4,
  turbLacunarity: 2.0,
  turbGain: 0.5,
  turbAniso: 0.5,
  turbTempFreq: 0.5,
  turbEditMode: false,
  cloudTool:'move', cloudAxis:'xyz',
  cloudPosition:[0,0,0], cloudScale:[1,1,1], cloudRotation:[0,0,0],
  
  // Performance
  gpuTimings: { compute: 0, render: 0, bloom: 0, total: 0 },
  fps: 60,
  
  // Recipe
  recipeSteps: [],
  currentStep: -1,
  stepStartTime: 0,
};
const initialSim=structuredClone(sim);
const processClock=PlasmaClock.create();
const processHistory=PlasmaHistory.create();

// Request the readback-oriented 2D path for our diagrams. A minimal Canvas-path
// reproduction exposed native growth in the tested software-GPU backend;
// this standard hint avoids it there without changing the WebGPU renderer.
// Backend choice and physical-device performance remain browser dependent.
const preview = fallbackCanvas.getContext('2d',{willReadFrequently:true});
const viewport = document.getElementById('viewport');
let gpu = null;
let gpuSession;
// Retain the last bounded startup trace after detach; no adapter or device objects are exported.
let gpuDiagnostics=[];
let previousFrame = 0;
let lastReadout = 0;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Both layers use the same 720 × 480 chamber coordinates. Painting the vessel
// and the low-density preview never depends on an adapter, shader or GPU fence.
let schematicICPPaths=null;
function getSchematicICPPaths(){
  if(typeof Path2D!=='function')return null;
  if(schematicICPPaths)return schematicICPPaths;
  const line=(point,steps)=>{
    const path=new Path2D();
    for(let i=0;i<=steps;i++){
      const [x,y,z]=point(i/steps),u=360+x*2.78,v=95+(55-y)*2.35+z*.40;
      if(i===0)path.moveTo(u,v);else path.lineTo(u,v);
    }
    return path;
  };
  // This immutable winding is shared by every schematic size and lesson. Canvas
  // transforms/style remain per draw; only its fixed projected paths are reused.
  schematicICPPaths=Object.freeze({
    coil:line(t=>icpFrame(t).center,ICP_WINDING.turns*96),
    field:Object.freeze(Array.from({length:ICP_WINDING.localCount+ICP_WINDING.bundleCount},(_,k)=>line(t=>icpFluxPoint(k,t),64)))
  });
  return schematicICPPaths;
}
function drawChamber(target=fallbackCanvas,presentation=teachingPresentation,state=sim,readouts=true) {
  const ctx=target===fallbackCanvas?preview:target.getContext('2d',{willReadFrequently:true});
  const layer=(key,legacy=true)=>presentation?presentation.layers[key]===true:legacy;
  const flow=Object.values(state.flows).reduce((a,b)=>a+b,0);
  ctx.setTransform(target.width/720,0,0,target.height/480,0,0);
  ctx.clearRect(0, 0, 720, 480);
  function ellipse(x, y, rx, ry, fill, edge) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (edge) { ctx.strokeStyle = edge; ctx.stroke(); }
  }

  const metal = ctx.createLinearGradient(78, 0, 642, 0);
  for (const [at, color] of [[0,'#243b49'], [.09,'#a9bdcb'], [.19,'#405766'], [.47,'#162331'], [.77,'#576b7b'], [.93,'#a5b9c7'], [1,'#283d4b']]) {
    metal.addColorStop(at, color);
  }
  if(layer('glass')){
    ctx.fillStyle='#081522';ctx.fillRect(79,103,562,257);
    ctx.strokeStyle='#547382';ctx.strokeRect(79,103,562,257);
  }
  if(layer('base'))ellipse(360,361,282,44,metal,'#5f7b89');
  if(layer('chuck'))ellipse(360,352,presentation?218:278,36,'#14232f','#809aa8');
  if(presentation&&layer('supports')){
    ctx.save();ctx.strokeStyle='#a0b4c0';ctx.lineWidth=5;
    for(const x of [90,270,450,630]){ctx.beginPath();ctx.moveTo(x,107);ctx.lineTo(x,351);ctx.stroke();}
    ctx.restore();
  }
  if (layer('wafer',state.showWafer)) {
    const silicon = ctx.createLinearGradient(145, 324, 567, 374);
    silicon.addColorStop(0, '#778ca7');
    silicon.addColorStop(.35, (state.rfOn&&state.ne>0&&state.icpPower>0&&flow>0&&state.pressure>0) ? '#86f2e8' : '#bac7d1');
    silicon.addColorStop(.53, '#455473');
    silicon.addColorStop(.8, '#947caa');
    silicon.addColorStop(1, '#405266');
    ellipse(360, 347, 218, 28, silicon, '#b2cbd9');
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = '#45516b80';
    ctx.beginPath();
    for (let x = 66; x < 656; x += 19) {
      ctx.moveTo(x, 316); ctx.lineTo(x + 70, 378);
      ctx.moveTo(x, 316); ctx.lineTo(x - 70, 378);
    }
    ctx.stroke();
    ctx.restore();
  }
  if (layer('gas',state.showGasFlow) && flow>0) {
    ctx.save(); ctx.setLineDash([3,7]);
    ctx.lineDashOffset=-state.time*Math.sqrt(flow/170)*16;
    ctx.strokeStyle='#5ab6f052';
    for(let inlet=0;inlet<12;inlet++){
      const x=142+inlet*39;
      ctx.beginPath();ctx.moveTo(x,125);ctx.bezierCurveTo(x,198,360+.7*(x-360),276,360+1.13*(x-360),321);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (state.ne>0&&layer('volume')) {
    const glow = ctx.createRadialGradient(360, 238, 8, 360, 238, 250);
    glow.addColorStop(0, '#9483fa63');
    glow.addColorStop(.55, '#5444be42');
    glow.addColorStop(1, '#2daed700');
    ellipse(360, 228, 270, 117, glow);
  }
  if(state.ne>0&&layer('sheath',state.showSheath))ellipse(360,331-Math.min(15,state.sheathWidth*8),217,10,null,'#b493ef8c');
  if(presentation){
    // The untyped GPU 2D overlay cannot isolate species. Draw a bounded schematic instead.
    const active=state.rfOn&&state.ne>0&&state.icpPower>0&&flow>0&&state.pressure>0;
    const kinds=['neutral','ions','electrons','products'],colors=['#7693a2','#e9b679','#66f2f2','#74f3af'];
    for(let i=1;i<=(active?360:85);i++){
      const k=active?i%4:0;if(!layer(kinds[k]))continue;
      const x=100+(i*83.13%519)+7*Math.sin(state.time+i),y=130+(i*17.9+state.time*(7+i%30))%187;
      ctx.fillStyle=colors[k];ctx.fillRect(x,y,1.5,1.5);
    }
  }else if (!gpu && state.showParticles) {
    for (let i = 1; i <= ((state.rfOn&&state.ne>0&&state.icpPower>0&&flow>0&&state.pressure>0) ? 360 : 85); i++) {
      const x = 100 + (i * 83.13 % 519) + 7 * Math.sin(state.time + i);
      const y = 130 + (i * 17.9 + state.time * (7 + i % 30)) % 187;
      ctx.fillStyle = !(state.rfOn&&state.ne>0&&state.icpPower>0&&flow>0&&state.pressure>0) ? '#7693a2' : ['#e9b679', '#b0dfff', '#b59be2'][i % 3];
      ctx.fillRect(x, y, 1.5, 1.5);
    }
  }
  if(layer('top')){ctx.fillStyle=metal;ctx.fillRect(78,95,564,18);ellipse(360,95,282,41,metal,'#8ca9bc');}
  if(presentation&&layer('showerhead')){
    ellipse(360,119,212,14,'#334653','#8ca9bc');ctx.fillStyle='#5e8393';for(let i=0;i<12;i++)ctx.fillRect(148+i*38,119,5,6);
  }
  // Schematic projection of the same 3D winding, rather than independent rings.
  const projectICP=([x,y,z])=>[360+x*2.78,95+(55-y)*2.35+z*.40];
  function strokeICP(point,steps){
    ctx.beginPath();
    for(let i=0;i<=steps;i++){
      const p=projectICP(point(i/steps));
      if(i===0)ctx.moveTo(...p);else ctx.lineTo(...p);
    }
    ctx.stroke();
  }
  const discharge=state.rfOn&&state.ne>0&&state.icpPower>0&&flow>0&&state.pressure>0;
  if(layer('field',state.showFieldLines)&&(discharge||presentation)){
    ctx.save();ctx.strokeStyle='#bca0ff80';ctx.lineWidth=1;
    const paths=getSchematicICPPaths();
    if(paths)for(const path of paths.field)ctx.stroke(path);
    else for(let k=0;k<ICP_WINDING.localCount+ICP_WINDING.bundleCount;k++)strokeICP(t=>icpFluxPoint(k,t),64);
    ctx.restore();
  }
  if (layer('coil',state.showCoil)) {
    ctx.save();ctx.lineWidth=6;ctx.lineCap='round';ctx.lineJoin='round';
    ctx.strokeStyle=discharge?'#ffb57f':'#aa795c';
    const paths=getSchematicICPPaths();
    if(paths)ctx.stroke(paths.coil);else strokeICP(t=>icpFrame(t).center,ICP_WINDING.turns*96);
    ctx.restore();
  }
  ctx.font = '12px monospace';
  ctx.fillStyle = '#9bb2bf';
  if(readouts&&layer('coil'))ctx.fillText('ICP SOURCE',79,39);
  if(readouts&&layer('wafer',true))ctx.fillText(`${state.waferSize} mm Si${layer('etch')?'  /  '+state.etchDepth.toFixed(4)+' µm':''}`,79,435);
}

function resizeView() {
  document.documentElement.style.setProperty('--bar-height', document.getElementById('mainbar').offsetHeight + 'px');
  const scale = Math.max(.1, Math.min(viewport.clientWidth / 720, viewport.clientHeight / 480, 2));
  for (const layer of [canvas, fallbackCanvas]) {
    layer.width = Math.round(720 * scale);
    layer.height = Math.round(480 * scale);
  }
  drawChamber();
}

// Only two small pipelines are needed for the particle layer. Initialize each
// particle on the GPU on first use, and keep it there between frames.
const particleShader = `
  struct Params {
    clock: vec4f,    // seconds, timestep, power fraction, particle count
    process: vec4f,  // bias, turbulence, exposure, bloom
    palette: vec4f,  // RGB highlight and point size
  }
  @group(0) @binding(0) var<uniform> u: Params;
  @group(0) @binding(1) var<storage, read_write> motion: array<vec4f>;
  @group(0) @binding(2) var<storage, read> points: array<vec4f>;

  fn hash(seed: u32) -> f32 {
    var n = seed * 747796405u + 2891336453u;
    n = ((n >> ((n >> 28u) + 4u)) ^ n) * 277803737u;
    return f32((n >> 22u) ^ n) / 4294967296.0;
  }
  @compute @workgroup_size(64)
  fn stepParticles(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x;
    if (i >= u32(u.clock.w)) { return; }
    let seed = hash(i);
    var p = motion[i]; // x,y in chamber coordinates; z,w are velocities
    if (p.y < 127.0 || p.y > 322.0 || p.x < 96.0 || p.x > 624.0) {
      let epoch = u32(u.clock.x * 7.0);
      let x = 100.0 + 518.0 * hash(i * 3u + epoch);
      let y = select(128.0, 128.0 + 190.0 * seed, p.y == 0.0);
      p = vec4f(x, y, 0.0, 8.0 + 24.0 * seed);
    }
    let swirl = sin(p.y * 0.035 + u.clock.x + seed * 6.28);
    let vx = swirl * (5.0 + 24.0 * u.process.y) * u.clock.z;
    let vy = 8.0 + seed * 17.0 + select(0.0, u.process.x * 30.0, seed < 0.32);
    let velocity = mix(p.zw, vec2f(vx, vy), min(1.0, 3.0 * u.clock.y));
    motion[i] = vec4f(p.xy + u.clock.y * velocity, velocity);
  }
  struct Sprite {
    @builtin(position) position: vec4f,
    @location(0) local: vec2f,
    @location(1) rgb: vec3f,
  }
  @vertex fn vertex(@builtin(instance_index) i: u32, @builtin(vertex_index) v: u32) -> Sprite {
    let corner = vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0;
    let seed = hash(i);
    let radius = u.palette.w * (0.55 + seed * 0.8);
    let xy = (points[i].xy + corner * radius) / vec2f(720.0, 480.0);
    var out: Sprite;
    out.position = vec4f(xy * vec2f(2.0,-2.0) + vec2f(-1.0,1.0), 0.0, 1.0);
    out.local = corner;
    let color = select(u.palette.rgb, vec3f(1.0,0.58,0.19), seed < 0.32);
    out.rgb = mix(vec3f(0.48,0.64,0.75), color, min(1.0,u.clock.z * 3.0));
    return out;
  }
  @fragment fn fragment(p: Sprite) -> @location(0) vec4f {
    let r2 = dot(p.local, p.local);
    let light = exp(-4.2 * r2) + u.process.w * 0.09 * exp(-1.7 * r2);
    let a = clamp(light * u.process.z * 0.37, 0.0, 1.0);
    return vec4f(p.rgb * a, a);
  }`;

async function makeParticleRenderer(device, format, signal) {
  if(signal?.aborted)return null;
  const module = device.createShaderModule({ code: particleShader });
  const [compute, render] = await Promise.all([
    device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'stepParticles' } }),
    device.createRenderPipelineAsync({
      layout: 'auto', primitive: { topology: 'triangle-strip' },
      vertex: { module, entryPoint: 'vertex' },
      fragment: { module, entryPoint: 'fragment', targets: [{ format, blend: {
        color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
      } }] }
    })
  ]);
  if(signal?.aborted)return null;
  const uniform = PlasmaProfile.allocate(device,'buffer',{ label:'2D particle controls',size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const words = new Float32Array(12);
  const readbacks=new Set();
  let capacity = 0, particles, stepGroup, drawGroup,lastFrameTime=-1,disposed=false;
  const palettes = { thermal: [1,.25,.06], scientific: [.35,1,.65], falsecolor: [1,.24,.74] };
  return {
    device,readbacks,
    get bytes() { return capacity * 16 + uniform.size; },
    get lastFrameTime(){return lastFrameTime;},
    dispose(){
      if(disposed)return;disposed=true;
      for(const readback of [...readbacks])readback.discard();
      PlasmaProfile.destroy(particles);PlasmaProfile.destroy(uniform);
      particles=stepGroup=drawGroup=null;capacity=0;
    },
    draw(context, dt,kind='frame',capture=false) {
      if(disposed)throw new Error('2D renderer has been disposed');
      const requested = clamp(Math.floor(sim.particleCount) || 1000, 1000, 500000);
      const count = (sim.rfOn&&sim.ne>0&&sim.icpPower>0&&totalFlow()>0&&sim.pressure>0) ? requested : Math.min(800, requested);
      if (count > capacity) {
        const next=PlasmaProfile.allocate(device,'buffer',{label:'2D particle state',size:count*16,usage:GPUBufferUsage.STORAGE});
        function bind(pipeline, binding) {
          return device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
            { binding: 0, resource: { buffer: uniform } }, { binding, resource: { buffer: next } }
          ] });
        }
        let nextStep,nextDraw;
        try{nextStep=bind(compute,1);nextDraw=bind(render,2);}
        catch(error){PlasmaProfile.destroy(next);throw error;}
        PlasmaProfile.destroy(particles);
        particles=next;capacity=count;stepGroup=nextStep;drawGroup=nextDraw;
      }
      words.set([sim.time, dt, (sim.rfOn&&sim.ne>0&&sim.icpPower>0&&totalFlow()>0&&sim.pressure>0) ? sim.icpPower / 1500 : 0, count,
        (sim.rfOn&&sim.ne>0&&sim.icpPower>0&&totalFlow()>0&&sim.pressure>0) ? sim.biasPower / 500 : 0, sim.turbEnabled ? sim.turbDensity / 2.5 : 0,
        sim.exposure, sim.bloomIntensity]);
      words.set(palettes[sim.lut] || [.24,.77,1], 8);
      words[11] = Math.max(.65, Math.min(1.8, 190 / Math.sqrt(count)));
      device.queue.writeBuffer(uniform, 0, words);
      const encoder = PlasmaProfile.encoder(device,undefined,kind);
      const step = PlasmaProfile.beginPass(encoder,'compute',{label:'Particle transport'});
      step.setPipeline(compute); step.setBindGroup(0, stepGroup);
      PlasmaProfile.dispatch(step,Math.ceil(count / 64)); step.end();PlasmaProfile.count(encoder,'particleUpdates',count);
      const target=context.getCurrentTexture();
      const pass = PlasmaProfile.beginPass(encoder,'render',{ label:'2D particle overlay',colorAttachments: [{
        view: target.createView(), loadOp: 'clear', storeOp: 'store',
        clearValue: { r: 0, g: 0, b: 0, a: 0 }
      }] });
      if (!teachingPresentation&&sim.showParticles) {
        pass.setPipeline(render); pass.setBindGroup(0, drawGroup); PlasmaProfile.draw(pass,4,count);PlasmaProfile.count(encoder,'particlesDrawn',count);
      }
      pass.end();
      let readback,captureError;
      if(capture)try{readback=encodeGPUCanvasReadback(device,encoder,target,format,true,readbacks);}catch(e){captureError=e;}
      try{PlasmaProfile.submit(device,encoder);}catch(e){readback?.discard();throw e;}lastFrameTime=sim.time;
      if(capture)return captureError?Promise.reject(captureError):readback.read();
    }
  };
}

function visible3D() {
  return teachingDimension() === '3d' && gpu?.chamber;
}

function showRenderer() {
  const chamber = visible3D();
  canvas3D.classList.toggle('hidden', !chamber);
  document.getElementById('orbitHint').classList.toggle('hidden', !chamber);
  fallbackCanvas.classList.toggle('hidden', !!chamber);
  canvas.classList.toggle('hidden', !!chamber || !gpu);
  document.getElementById('view3d').setAttribute('aria-pressed', teachingDimension() === '3d');
  document.getElementById('view2d').setAttribute('aria-pressed', teachingDimension() === '2d');
  const fxInfo = document.getElementById('fxInfo');
  if (!gpu) { fxInfo.textContent = '2D preview · XenoField requires WebGPU'; return; }
  document.getElementById('orbitHint').textContent=!teachingPresentation&&sim.turbEditMode?'Drag to edit cloud':'Drag to orbit · Scroll to zoom';
  let detail = '2D cross-section';
  if (chamber) {
    detail = !teachingVisible('optics',sim.fxEnabled) ? '3D · FX bypassed' : chamber.kinetic ? '3D · XenoField 4.4b' :
      chamber.effectWarning ? '3D · Base HDR' : '3D · Preparing XenoField effects';
    if (chamber.effectWarning) detail += ' · '+chamber.effectWarning;
  } else if (teachingDimension() === '3d') {
    detail += gpu.chamberError ? ` · ${gpu.chamberError}` : ' · Preparing 3D';
  }
  statusEl.textContent = 'WebGPU active · '+detail;
  fxInfo.textContent = detail;
}

async function prepare3D(owner, signal) {
  if (owner.started3D || signal.aborted) return;
  owner.started3D = true;
  const device = owner.renderer.device;
  const chamber = new ChamberRenderer3D(device, canvas3D, navigator.gpu.getPreferredCanvasFormat());
  owner.pendingChamber=chamber;
  const report=owner.report??(()=>{});
  try {
    report('base-reactor','begin');
    device.pushErrorScope('validation');
    try {
      await chamber.init(signal,report);
      if (signal.aborted||chamber.disposed) return;
      chamber.draw(0,'startup');
      await device.queue.onSubmittedWorkDone();
    } finally {
      const validation=await device.popErrorScope();
      if (validation&&!signal.aborted) throw new Error(validation.message);
    }
    if (signal.aborted||chamber.disposed) return;
    owner.chamber = chamber;
    report('base-reactor','pass');
    showRenderer();
    performance.mark('chamber-3d-ready');
    // The camera, process and scene are live during the heavier optical pipeline compilation.
    await chamber.initEffects(signal,report);
    if (signal.aborted||chamber.disposed) return;
    chamber.refreshStack();
    device.pushErrorScope('validation');
    try { chamber.draw(0,'startup'); }
    finally {
      const error=await device.popErrorScope();
      if(error) throw new Error(error.message);
    }
    await device.queue.onSubmittedWorkDone();
    if(signal.aborted||chamber.disposed) return;
    report('effects-first-submit','pass');
    performance.mark('chamber-xenofield-ready');
  } catch (e) {
    if (signal.aborted||chamber.disposed) return;
    report('3d-initialisation','error',e.message);
    PlasmaProfile.cancel();
    if (owner.chamber) {
      chamber.disposeEffects();
      chamber.effectWarning='Base 3D active; effects unavailable: '+e.message;
    }
    else {chamber.dispose();owner.chamberError='3D unavailable: '+e.message;}
  } finally {
    if(signal.aborted){chamber.dispose();if(owner.chamber===chamber)owner.chamber=null;}
    if(owner.pendingChamber===chamber)owner.pendingChamber=null;
  }
  showRenderer();
}

// Canvas remains usable throughout acquisition. A slow-adapter notice at five
// seconds is distinct from the bounded total 2D startup deadline.
const GPU_STARTUP_NOTICE_MS=5000;
const GPU_STARTUP_BUDGET_MS=15000;
async function startGPU() {
  gpuSession?.abort();
  const session = new AbortController();
  gpuSession = session;
  let finishAbort;
  const aborted=new Promise(resolve=>{finishAbort=resolve;session.signal.addEventListener('abort',finishAbort,{once:true});});
  try{
    // Native adapter/device/pipeline promises cannot be cancelled. Release the
    // caller on timeout or replacement; the attempt retains its own guards and
    // destroys any device/renderer that arrives after that cancellation.
    await Promise.race([initializeGPU(session),aborted]);
  }finally{session.signal.removeEventListener('abort',finishAbort);}
}
async function initializeGPU(session) {
  gpuDiagnostics=[];
  const startedAt=performance.now();
  let startupStage='browser-adapter',startupFinished=false;
  const report=(stage,status,message=null)=>{
    if(session!==gpuSession||session.signal.aborted)return;
    if(!startupFinished&&status==='begin')startupStage=stage;
    gpuDiagnostics.push({stage,status,message:message==null?null:String(message).slice(0,2048),ms:performance.now()});
    if(gpuDiagnostics.length>128)gpuDiagnostics.shift();
  };
  let device, context, renderer, owner;
  function useCanvas(reason) {
    if (session.signal.aborted) return;
    report('fallback','error',reason);
    session.abort();
    statusEl.textContent = `Canvas mode · ${reason} · Simulation ready`;
  }
  const notice=setTimeout(()=>{
    if(session.signal.aborted||startupFinished)return;
    report('startup-wait','waiting',JSON.stringify({stage:startupStage,elapsedMs:performance.now()-startedAt,budgetMs:GPU_STARTUP_BUDGET_MS}));
    statusEl.textContent='Canvas ready · WebGPU is still starting; simulation remains available';
  },GPU_STARTUP_NOTICE_MS);
  const deadline=setTimeout(()=>{
    if(session.signal.aborted||startupFinished)return;
    report('startup-deadline','error',JSON.stringify({stage:startupStage,elapsedMs:performance.now()-startedAt,budgetMs:GPU_STARTUP_BUDGET_MS}));
    useCanvas('WebGPU startup timed out');
  },GPU_STARTUP_BUDGET_MS);
  session.signal.addEventListener('abort', () => {
    clearTimeout(notice);clearTimeout(deadline);
    owner?.pendingChamber?.dispose();
    owner?.chamber?.dispose();
    renderer?.dispose();
    if(session===gpuSession){teachingPendingThumb=null;gpu=null;showRenderer();}
    context?.unconfigure();
    if(device)PlasmaProfile.detach(device);
    device?.destroy();
  }, { once: true });
  statusEl.textContent = 'Canvas ready · Starting WebGPU in the background';
  try {
    report('browser-adapter','begin',navigator.userAgent+'; secure='+isSecureContext);
    let adapter = await navigator.gpu?.requestAdapter();
    if (session.signal.aborted) return;
    if (!adapter) { useCanvas('WebGPU unavailable'); return; }
    report('browser-adapter','pass',JSON.stringify({features:[...adapter.features],info:adapter.info?{vendor:adapter.info.vendor,architecture:adapter.info.architecture,device:adapter.info.device,description:adapter.info.description,isFallbackAdapter:adapter.info.isFallbackAdapter}:null,limits:{maxTextureDimension2D:adapter.limits.maxTextureDimension2D,maxTextureDimension3D:adapter.limits.maxTextureDimension3D,maxBufferSize:adapter.limits.maxBufferSize}}));
    const timestampRequested=adapter.features.has('timestamp-query');
    report('device-acquisition','begin','timestamp requested='+timestampRequested);
    try {device=await adapter.requestDevice({requiredFeatures:timestampRequested?['timestamp-query']:[]});}
    catch(error){
      report('device-acquisition','retry',error.message);if(!timestampRequested||session.signal.aborted)throw error;
      report('browser-adapter-retry','begin','retry without timestamp-query');
      adapter=await navigator.gpu.requestAdapter();if(!adapter||session.signal.aborted)throw error;
      report('browser-adapter-retry','pass');report('device-acquisition','begin','timestamp requested=false');
      device=await adapter.requestDevice();
    }

    if (session.signal.aborted) { device.destroy(); return; }
    report('device-acquisition','pass');report('profiling','begin');
    const info=adapter.info;
    PlasmaProfile.attach(device,{features:[...adapter.features],deviceFeatures:[...device.features],
      vendor:info?.vendor??null,architecture:info?.architecture??null,device:info?.device??null,description:info?.description??null,
      isFallbackAdapter:info?.isFallbackAdapter??null,timestampRequested,limits:{maxTextureDimension2D:device.limits.maxTextureDimension2D,maxTextureDimension3D:device.limits.maxTextureDimension3D,maxBufferSize:device.limits.maxBufferSize}});
    report('profiling','pass',JSON.stringify(PlasmaProfile.mode()));
    device.lost.then(info => useCanvas('GPU device lost ('+info.reason+'): '+(info.message||'no backend diagnostic')));
    device.addEventListener('uncapturederror', e => useCanvas(e.error.message));
    device.pushErrorScope('validation');
    const format = navigator.gpu.getPreferredCanvasFormat();
    report('2d-particle-pipelines','begin',format);
    renderer = await makeParticleRenderer(device, format, session.signal);
    report('2d-particle-pipelines','pass');
    if (session.signal.aborted) {renderer?.dispose();return;}
    report('2d-canvas-context','begin');
    context = canvas.getContext('webgpu');
    if(!context)throw new Error('2D WebGPU canvas context unavailable');
    context.configure({ device, format, usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC, alphaMode: 'premultiplied' });
    report('2d-canvas-context','pass',canvas.width+'x'+canvas.height+' '+format);
    report('2d-first-submit','begin');
    renderer.draw(context, 0,'startup');
    report('2d-first-submit','encoded');
    const [error] = await Promise.all([device.popErrorScope().then(e=>{report('2d-validation',e?'error':'pass',e?.message);return e;}), device.queue.onSubmittedWorkDone().then(()=>report('2d-queue-completion','pass'),e=>{report('2d-queue-completion','error',e.message);throw e;})]);
    if (session.signal.aborted) return;
    if (error) throw new Error(error.message);
    startupFinished=true;clearTimeout(notice);clearTimeout(deadline);
    report('2d-first-submit','pass');
    owner = { renderer, context, useCanvas, report };gpu=owner;
    showRenderer();
    performance.mark('chamber-gpu-ready');
    if (teachingDimension()==='3d') prepare3D(gpu, session.signal);
  } catch (error) {
    useCanvas(error.message || 'WebGPU initialization failed');
  }
}

function renderLoop(timestamp) {
  if(previousFrame)PlasmaProfile.cpu('interval',timestamp-previousFrame);
  PlasmaProfile.event('callbacks');
  const frameTime = previousFrame ? (timestamp - previousFrame) / 1000 : 1 / 60;
  previousFrame = timestamp;
  const dt = clamp(frameTime, 0, .1);
  sim.fps += .06 * (1 / Math.max(frameTime, .001) - sim.fps);
  sim.time += dt;
  sim.frame++;
  teachingAdvanceCamera(timestamp);
  const updateStart=performance.now();
  processClock.advance(performance.now(), processTick);
  PlasmaProfile.cpu('update',performance.now()-updateStart);
  const chamber = visible3D();
  try {
    // Bound steady-state submissions in both views; process stays independent.
    if(!chamber){drawChamber();teachingFinishThumbnail(fallbackCanvas,'2D capture');}
    if(gpu){
      if(PlasmaProfile.busy()){PlasmaProfile.event('skipped');PlasmaProfile.event('backpressure');}
      else {
        const drawStart=performance.now();
        if(chamber){
          const request=!teachingGPUThumbInFlight&&!pngCapturePending?teachingPendingThumb:null;
          const readback=chamber.draw(clamp(sim.time-chamber.lastFrameTime,0,.15),'frame',!!request);
          if(request){teachingGPUThumbInFlight=true;readback.then(frame=>teachingFinishThumbnail(gpuReadbackCanvas(frame),'3D capture',request)).catch(e=>{if(teachingPendingThumb===request){teachingPendingThumb=null;teachingReportRejection('Thumbnail not captured: '+e.message);}}).finally(()=>{teachingGPUThumbInFlight=false;});}
        }
        else gpu.renderer.draw(gpu.context,clamp(sim.time-gpu.renderer.lastFrameTime,0,.15));
        PlasmaProfile.cpu('draw',performance.now()-drawStart);
      }
    }
  } catch (error) {
    PlasmaProfile.cancel();
    if (chamber) {
      gpu.chamberError=error.message;gpu.chamber=null;chamber.dispose();showRenderer();
    } else gpu?.useCanvas(error.message);
  }
  if(teachingPendingThumb&&performance.now()>teachingPendingThumb.deadline){teachingPendingThumb=null;teachingReportRejection('Thumbnail capture timed out; retry.');}
  teachingPositionAnnotations(chamber);
  if (timestamp - lastReadout > 200) {
    updateUI();teachingRFReadout();
    lastReadout = timestamp;
  }
  requestAnimationFrame(renderLoop);
}

// Non-predictive equilibrium-relaxation model; see docs/CORRECTNESS-MODEL.md.
function updatePhysics(dt) {
  PlasmaProcess.advance(sim, dt);
}

// UI Update
function updateUI() {
  // Status indicators
  document.getElementById('rfStatus').textContent = sim.ne>0 ? 'PLASMA ACTIVE · ILLUSTRATIVE' : 'DISCHARGE IDLE';
  document.getElementById('gasStatus').textContent = `FLOW: ${totalFlow()} SCCM  P: ${sim.pressure.toFixed(1)} MTORR`;
  document.getElementById('waferStatus').textContent = `${sim.waferSize}MM ${sim.maskType.toUpperCase()} — DEPTH: ${sim.etchDepth.toFixed(3)}µM`;
  document.getElementById('processStatus').textContent = sim.running ? (sim.etchRate>0 ? `ETCHING (PROXY) — ${sim.processTime.toFixed(1)}S` : 'PROCESS RUNNING — NO SUPPORTED ETCH') : 'IDLE / TARGET OR MASK BOUNDARY';
  const processTiming=processClock.snapshot();
  document.getElementById('processClockStatus').textContent =
    (processTiming.paused?'PAUSED':'120 Hz process clock')+' · hidden time excluded'+
    (processTiming.discardedSeconds>=.001?' · '+processTiming.discardedSeconds.toFixed(3)+' s not simulated':'');
  
  // Live values
  setVal('ne', formatSci(sim.ne) + ' cm⁻³');
  setVal('ni', formatSci(sim.ni) + ' cm⁻³');
  setVal('Te', sim.Te.toFixed(2) + ' eV');
  setVal('ionEnergy', Math.round(sim.ionEnergy) + ' eV');
  setVal('plasmaPot', sim.plasmaPot.toFixed(1) + ' V');
  setVal('floatPot', sim.floatPot.toFixed(1) + ' V');
  setVal('dcBias', Math.round(sim.dcBias) + ' V');
  setVal('sheathWidth', sim.sheathWidth.toFixed(2) + ' mm');
  setVal('etchRate', sim.etchRate.toFixed(1) + ' nm/min');
  setVal('uniformity', sim.uniformity.toFixed(2) + '%');
  setVal('etchDepth', sim.etchDepth.toFixed(4) + ' µm');
  setVal('maskRemain', sim.maskRemain.toFixed(4) + ' µm');
  setVal('timeElapsed', sim.processTime.toFixed(1) + ' s');
  setVal('timeRemain', sim.etchRate>0 ? (Math.min(Math.max(0,sim.targetDepth-sim.etchDepth),sim.maskRemain*sim.selectivity)/sim.etchRate*60000).toFixed(1) : '');
  
  // Species
  setVal('denSF5', (sim.species.sf5 / 1e11).toFixed(2));
  setVal('denSF3', (sim.species.sf3 / 1e11).toFixed(2));
  setVal('denAr', (sim.species.ar / 1e11).toFixed(2));
  setVal('denF', (sim.species.f / 1e11).toFixed(2));
  setVal('denO', (sim.species.o / 1e11).toFixed(2));
  setVal('denSiF4', (sim.species.sif4 / 1e11).toFixed(2));
  
  // Kinetics
  // No calibrated kinetics or yields: keep reserved diagnostic slots blank.
  for(const id of ['izRate','attRate','recRate','etchYield','polyYield','sputYield',
    'oes704','oes777','oes440','interfero','laserRefl',
    'meanE','maxE','druyvesteyn']) setVal(id,'');
  
  // RF computed
  for(const id of ['coilCurrent','reflectedPwr','vswr']) setVal(id,'');
  
  // Pressure actual
  setVal('pressureAct', sim.pressure.toFixed(1));
  
  // Gas mix
  const tf = totalFlow();
  setVal('totalFlow', tf);
  if(tf===0) for(const id of ['mixSF6','mixO2','mixAr','mixHe','mixCl2','mixCHF3']) setVal(id,'0');
  if (tf > 0) {
    setVal('mixSF6', (sim.flows.sf6 / tf * 100).toFixed(1));
    setVal('mixO2', (sim.flows.o2 / tf * 100).toFixed(1));
    setVal('mixAr', (sim.flows.ar / tf * 100).toFixed(1));
    setVal('mixHe', (sim.flows.he / tf * 100).toFixed(1));
    setVal('mixCl2', (sim.flows.cl2 / tf * 100).toFixed(1));
    setVal('mixCHF3', (sim.flows.chf3 / tf * 100).toFixed(1));
  }
  
  // Thermal
  setVal('thermalCond', '');
  setVal('maskErode', (sim.etchRate / Math.max(1,sim.selectivity)).toFixed(1));
  
  updateProfileUI();
  updateProcessHistoryUI();

  // Turbulence readout
  document.getElementById('turbReadout').textContent =
    `POS ${sim.cloudPosition.map(v=>v.toFixed(1)).join(' / ')} · ${sim.turbCache}³`;
}

function totalFlow() {
  return sim.flows.sf6 + sim.flows.o2 + sim.flows.ar + sim.flows.he + sim.flows.cl2 + sim.flows.chf3;
}

function formatSci(v) {
  if (v >= 1e12) return (v/1e12).toFixed(2) + 'e12';
  if (v >= 1e11) return (v/1e11).toFixed(2) + 'e11';
  if (v >= 1e10) return (v/1e10).toFixed(2) + 'e10';
  if (v >= 1e9) return (v/1e9).toFixed(2) + 'e9';
  return v.toExponential(2);
}

function setVal(id, val) {
  const el = document.getElementById(id);
  if (!el) return;
  const number = parseFloat(val);
  const text = Number.isFinite(number) ? String(number) : '';
  if (el.value !== text) el.value = text;
}

let notificationTimer=null;
function showNotification(msg, type = 'info') {
  if(notificationTimer!==null)clearTimeout(notificationTimer);
  notificationEl.textContent = msg;
  notificationEl.classList.remove('hidden');
  notificationTimer=setTimeout(() => {notificationTimer=null;notificationEl.classList.add('hidden');}, 3000);
}

// ============================================
// UI CONTROL HANDLERS
// ============================================

// Window management
const windows = ['rfPanel', 'gasPanel', 'waferPanel', 'physicsPanel', 'processPanel', 'vizPanel', 'perfPanel', 'turbPanel'];
const laboratoryWindowDefaults=new Map(windows.map(id=>{
  const e=document.getElementById(id);return [id,{left:parseFloat(e.style.left)||12,top:parseFloat(e.style.top)||43,width:e.style.width,height:e.style.height}];
}));
function boundedWindowPosition(left,top,width,viewportWidth,viewportHeight,barHeight,height=28){
  const x0=4,y0=Math.max(4,barHeight+8),x1=Math.max(x0,viewportWidth-width-4),y1=Math.max(y0,viewportHeight-height-4);
  return [Math.max(x0,Math.min(x1,Number.isFinite(left)?left:x0)),Math.max(y0,Math.min(y1,Number.isFinite(top)?top:y0))];
}
function positionWindow(win,left=win.offsetLeft,top=win.offsetTop){
  const [x,y]=boundedWindowPosition(left,top,win.offsetWidth,innerWidth,innerHeight,document.getElementById('mainbar').offsetHeight,win.offsetHeight);
  win.style.left=x+'px';win.style.top=y+'px';
  revealWindowFocus(win);
}
function revealWindowFocus(win){
  revealScrollFocus(win.querySelector('.window-body'));
}
function revealScrollFocus(body,topInset=0){
  const focused=document.activeElement;
  if(!body?.contains(focused)||!focused.getClientRects().length||!body.clientWidth||!body.clientHeight)return;
  const view=body.getBoundingClientRect(),target=focused.getBoundingClientRect();
  // Native focus may scroll before the wrapped toolbar changes the body's
  // height. Reveal only inside this container; scrollIntoView can move the
  // hidden document and lose the toolbar. Leave oversized visible targets put.
  const delta=(start,end,min,max)=>{
    if(start<min&&end>max)return 0;
    if(start<min)return end-start>max-min?end-max:start-min;
    if(end>max)return end-start>max-min?start-min:end-max;
    return 0;
  };
  const left=view.left+body.clientLeft,top=view.top+body.clientTop;
  const dx=delta(target.left,target.right,left+2,left+body.clientWidth-2),dy=delta(target.top,target.bottom,top+topInset+2,top+body.clientHeight-2);
  if(dx)body.scrollLeft=Math.max(0,Math.min(body.scrollWidth-body.clientWidth,body.scrollLeft+(dx>0?Math.ceil(dx):Math.floor(dx))));
  if(dy)body.scrollTop=Math.max(0,Math.min(body.scrollHeight-body.clientHeight,body.scrollTop+(dy>0?Math.ceil(dy):Math.floor(dy))));
}
function raiseWindow(win){
  // Keep the focused panel above its peers without eventually outranking the
  // toolbar or notifications after a long keyboard-editing session.
  const others=windows.map(id=>document.getElementById(id)).filter(other=>other!==win);
  others.sort((a,b)=>Number(getComputedStyle(a).zIndex)-Number(getComputedStyle(b).zIndex));
  [...others,win].forEach((other,index)=>other.style.zIndex=String(10+index));
}
function minimizeWindow(win,minimized){
  const body=win.querySelector('.window-body'),button=win.querySelector('[data-minimize]'),name=win.getAttribute('aria-label')||win.id;
  win.dataset.minimized=String(minimized);body.style.display=minimized?'none':'';button.setAttribute('aria-expanded',String(!minimized));
  button.setAttribute('aria-label',(minimized?'Expand ':'Minimize ')+name);button.title=(minimized?'Expand ':'Minimize ')+name;
}
function setupWindowDrag(windowEl) {
  const titlebar=windowEl.querySelector('.titlebar'),body=windowEl.querySelector('.window-body'),button=titlebar.querySelector('[data-minimize]');
  let gesture=null;
  body.id=windowEl.id+'Body';button.setAttribute('aria-controls',body.id);minimizeWindow(windowEl,false);
  titlebar.tabIndex=0;titlebar.setAttribute('role','group');titlebar.setAttribute('aria-label',(windowEl.getAttribute('aria-label')||windowEl.id)+' panel position');
  titlebar.setAttribute('aria-keyshortcuts','ArrowUp ArrowDown ArrowLeft ArrowRight Home');
  titlebar.title='Drag to move. Arrow keys move this panel; Shift moves faster. Home restores its position.';
  windowEl.addEventListener('focusin',()=>{positionWindow(windowEl);raiseWindow(windowEl);});
  titlebar.addEventListener('pointerdown',e=>{
    if(e.button!==0||gesture||e.target.closest('button,input,select,a'))return;
    const rect=windowEl.getBoundingClientRect();gesture={id:e.pointerId,x:e.clientX-rect.left,y:e.clientY-rect.top};
    raiseWindow(windowEl);titlebar.setPointerCapture(e.pointerId);titlebar.focus({preventScroll:true});e.preventDefault();
  });
  const endGesture=e=>{if(gesture?.id!==e.pointerId)return;gesture=null;if(titlebar.hasPointerCapture(e.pointerId))titlebar.releasePointerCapture(e.pointerId);};
  titlebar.addEventListener('pointermove',e=>{if(gesture?.id===e.pointerId){if(!e.buttons)endGesture(e);else positionWindow(windowEl,e.clientX-gesture.x,e.clientY-gesture.y);}});
  titlebar.addEventListener('pointerup',endGesture);titlebar.addEventListener('pointercancel',endGesture);
  titlebar.addEventListener('lostpointercapture',e=>{if(gesture?.id===e.pointerId)gesture=null;});
  // Capture can be interrupted when the pointer leaves the browser surface.
  document.addEventListener('pointerup',endGesture);document.addEventListener('pointercancel',endGesture);window.addEventListener('blur',()=>gesture=null);
  titlebar.addEventListener('keydown',e=>{
    if(e.target!==titlebar||e.ctrlKey||e.metaKey||e.altKey)return;
    const amount=e.shiftKey?32:8;let left=windowEl.offsetLeft,top=windowEl.offsetTop;
    switch(e.key){
      case 'ArrowLeft':left-=amount;break;case 'ArrowRight':left+=amount;break;
      case 'ArrowUp':top-=amount;break;case 'ArrowDown':top+=amount;break;
      case 'Home':({left,top}=laboratoryWindowDefaults.get(windowEl.id));break;
      default:return;
    }
    e.preventDefault();raiseWindow(windowEl);positionWindow(windowEl,left,top);
  });
  button.addEventListener('click',()=>minimizeWindow(windowEl,body.style.display!=='none'));
}
windows.forEach(id=>setupWindowDrag(document.getElementById(id)));
// Disclosure growth and native resizing must keep the whole scroll container
// onscreen; focusing an offscreen child would otherwise scroll the root page
// and hide the toolbar even though the document uses overflow:hidden.
const laboratoryPanelSizeObserver=new ResizeObserver(entries=>{
  for(const win of new Set(entries.map(({target})=>target.closest('.window'))))if(win&&win.offsetParent!==null)positionWindow(win);
});
windows.forEach(id=>{
  const win=document.getElementById(id);laboratoryPanelSizeObserver.observe(win);laboratoryPanelSizeObserver.observe(win.querySelector('.window-body'));
});

// Dock state describes the requested laboratory panel visibility in every path.
const dock=document.getElementById('dock');
windows.forEach(id=>{
  const btn=document.createElement('button');btn.textContent=id.toUpperCase().replace('PANEL','');btn.dataset.window=id;btn.dataset.open='false';
  btn.setAttribute('aria-controls',id);btn.setAttribute('aria-pressed','false');btn.setAttribute('aria-label','Toggle '+document.getElementById(id).getAttribute('aria-label'));
  btn.addEventListener('click',()=>toggleWindow(id,true));dock.appendChild(btn);
});
function setWindowVisible(id,visible,focus=false){
  const win=document.getElementById(id),btn=dock.querySelector(`[data-window="${id}"]`);
  win.style.display=visible?'block':'none';btn.dataset.open=String(visible);btn.setAttribute('aria-pressed',String(visible));
  if(visible){positionWindow(win);raiseWindow(win);if(focus)win.querySelector('.titlebar').focus({preventScroll:true});}
  else if(focus)btn.focus({preventScroll:true});
}
function toggleWindow(id,focus=false){setWindowVisible(id,document.getElementById(id).style.display==='none',focus);}

document.getElementById('layoutReset').addEventListener('click',()=>{
  windows.forEach(id=>{
    const win=document.getElementById(id),initial=laboratoryWindowDefaults.get(id);
    win.style.width=initial.width;win.style.height=initial.height;minimizeWindow(win,false);setWindowVisible(id,true);positionWindow(win,initial.left,initial.top);
  });
  showNotification('LAYOUT RESET');
});
document.getElementById('hidePanels').addEventListener('click',()=>{
  const show=windows.some(id=>document.getElementById(id).style.display==='none');
  windows.forEach(id=>setWindowVisible(id,show));showNotification(show?'PANELS RESTORED':'PANELS HIDDEN');
});
window.addEventListener('resize',()=>{for(const id of windows){const win=document.getElementById(id);if(win.offsetParent!==null)positionWindow(win);}});

document.getElementById('fullscreen').addEventListener('click',async()=>{
  try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen();else await document.exitFullscreen();}
  catch(error){showNotification('FULLSCREEN UNAVAILABLE: '+error.message,'error');}
});

const settingsMenu=document.getElementById('uiSettingsMenu'),settingsSummary=settingsMenu.querySelector('summary');
function positionSettingsMenu(){
  if(!settingsMenu.open)return;
  const panel=settingsMenu.querySelector('div'),anchor=settingsSummary.getBoundingClientRect();
  panel.style.left=clamp(anchor.right-panel.offsetWidth,8,Math.max(8,innerWidth-panel.offsetWidth-8))+'px';
  panel.style.top=clamp(anchor.bottom+4,8,Math.max(8,innerHeight-panel.offsetHeight-8))+'px';
}
settingsMenu.addEventListener('toggle',positionSettingsMenu);
document.getElementById('mainbar').addEventListener('scroll',positionSettingsMenu);
window.addEventListener('resize',positionSettingsMenu);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&settingsMenu.open&&settingsMenu.contains(document.activeElement)){
    e.preventDefault();settingsMenu.open=false;settingsSummary.focus({preventScroll:true});
  }
});
document.addEventListener('pointerdown',e=>{if(settingsMenu.open&&!settingsMenu.contains(e.target))settingsMenu.open=false;});

// Parameter sync (range <-> number)
document.querySelectorAll('.param').forEach(param => {
  const range = param.querySelector('input[type=range]');
  const num = param.querySelector('input[type=number]');
  const btn = param.querySelector('button[data-target]');
  
  if (range && num) {
    range.addEventListener('input', () => {
      num.value = range.value;
      updateSimFromUI(num.id, num.valueAsNumber);
    });
    num.addEventListener('input', () => range.value = num.value);
  }
  
  if (btn) {
    btn.addEventListener('click', () => {
      const target = btn.dataset.target;
      const dir = btn.dataset.dir;
      const numEl = document.getElementById(target);
      const rangeEl = document.getElementById(target + 'R');
      if (numEl && rangeEl) {
        const step = parseFloat(rangeEl.step) || 1;
        const current=Number.isFinite(numEl.valueAsNumber)?numEl.valueAsNumber:numericSettingValue(target);
        const val = current + (dir === '-' ? -step : step);
        const min = parseFloat(rangeEl.min);
        const max = parseFloat(rangeEl.max);
        numEl.value = Math.max(min, Math.min(max, val));
        rangeEl.value = numEl.value;
        numEl.dispatchEvent(new Event('input'));
        numEl.dispatchEvent(new Event('change'));
      }
    });
  }
});

// Commit valid finite edits visibly; unfinished/invalid text restores the current setting.
const NUMERIC_UI_ALIASES={pressureSet:'pressure',maskThick:'maskThickness',bloomInt:'bloomIntensity',bloomThresh:'bloomThreshold'};
const NUMERIC_FLOW_KEYS={flowSF6:'sf6',flowO2:'o2',flowAr:'ar',flowHe:'he',flowCl2:'cl2',flowCHF3:'chf3'};
function numericSettingValue(id){
  if(Object.hasOwn(NUMERIC_FLOW_KEYS,id))return sim.flows[NUMERIC_FLOW_KEYS[id]];
  const value=sim[NUMERIC_UI_ALIASES[id]||id];return typeof value==='number'?value:null;
}
function commitNumberControl(input){
  if(input.disabled||input.readOnly)return;
  const previous=numericSettingValue(input.id);if(previous===null)return;
  const entered=input.valueAsNumber,valid=Number.isFinite(entered);
  let value=valid?clamp(entered,input.min===''?-Infinity:Number(input.min),input.max===''?Infinity:Number(input.max)):previous;
  if(['particleCount','trailLength'].includes(input.id))value=Math.round(value);
  input.value=String(value);const range=document.getElementById(input.id+'R');if(range)range.value=String(value);
  if(valid)updateSimFromUI(input.id,value);
}
document.querySelectorAll('input[type=number]:not([readonly])').forEach(input=>input.addEventListener('change',()=>commitNumberControl(input)));

// Pair labels name both the precise number editor and its range control.
for(const row of document.querySelectorAll('.param,.proc-cloud-param')){
  const label=row.querySelector('label'),number=row.querySelector('input[type=number]'),range=row.querySelector('input[type=range]');
  if(!label)continue;
  const primary=number||range;if(!primary?.id)continue;
  label.id=primary.id+'Label';label.htmlFor=primary.id;
  for(const control of [number,range])if(control)control.setAttribute('aria-labelledby',label.id);
  const button=row.querySelector('button[data-target]');if(button)button.setAttribute('aria-label','Decrease '+label.textContent.trim());
}

function updateSimFromUI(id, val) {
  if(PROCESS_INPUT_IDS.has(id))settleProcessInputs();
  if(['flowSF6','flowO2','flowAr','flowHe','flowCl2','flowCHF3'].includes(id)){
    sim.recipeMode='custom'; document.getElementById('gasRecipe').value='custom';
  }
  switch (id) {
    // RF
    case 'icpPower': sim.icpPower = val; break;
    case 'biasPower': sim.biasPower = val; break;
    case 'biasFreq': sim.biasFreq = val; break;
    case 'pulseDuty': sim.pulseDuty = val; break;
    case 'pulseFreq': sim.pulseFreq = val; break;
    case 'matchNet': /* match network */ break;
    case 'tuneCap': case 'loadCap': break;
    
    // Gas
    case 'flowSF6': sim.flows.sf6 = val; break;
    case 'flowO2': sim.flows.o2 = val; break;
    case 'flowAr': sim.flows.ar = val; break;
    case 'flowHe': sim.flows.he = val; break;
    case 'flowCl2': sim.flows.cl2 = val; break;
    case 'flowCHF3': sim.flows.chf3 = val; break;
    case 'pressureSet': sim.pressure = val; break;
    case 'throttle': sim.throttle = val; break;
    case 'pumpSpeed': sim.pumpSpeed = val; break;
    
    // Wafer
    case 'electrodeTemp': sim.electrodeTemp = val; break;
    case 'heBack': sim.heBack = val; break;
    case 'heFlow': break;
    case 'targetDepth': sim.targetDepth = val; break;
    case 'maskThick': {
      const worn=Math.max(0,sim.maskThickness-sim.maskRemain);
      sim.maskThickness=val;sim.maskRemain=Math.max(0,val-worn);break;
    }
    // Selectivity affects future wear, never reconstructs historical loss.
    case 'selectivity': sim.selectivity=val;break;
    case 'targetRate': sim.targetRate = val; break;
    case 'uniformityTarget': break;
    case 'edgeRing': case 'centerFast': case 'facetAngle': break;
    
    // Visual
    case 'bloomInt': sim.bloomIntensity = val; break;
    case 'bloomThresh': sim.bloomThreshold = val; break;
    case 'exposure': sim.exposure = val; break;
    case 'gamma': sim.gamma = val; break;
    case 'particleCount': 
      sim.particleCount = Math.min(500000, Math.max(1000, val));
      break;
    case 'trailLength': sim.trailLength = val; break;
    case 'lutContrast': sim.lutContrast = val; break;
    case 'lutSat': sim.lutSat = val; break;
    case 'lutHue': sim.lutHue = val; break;
    
    // Turbulence
    case 'turbDensity': sim.turbDensity = val; break;
    case 'turbCoverage': sim.turbCoverage = val; break;
    case 'turbScale': sim.turbScale = val; break;
    case 'turbAltitude': sim.turbAltitude = val; break;
    case 'turbDetail': sim.turbDetail = val; break;
    case 'turbRay': sim.turbRay = val; break;
    case 'turbLight': sim.turbLight = val; break;
    case 'turbShadow': sim.turbShadow = val; break;
    case 'turbSun': sim.turbSun = val; break;
    case 'turbHeight': sim.turbHeight = val; break;
    case 'turbCache': sim.turbCache = val; break;
    case 'turbUpdate': sim.turbUpdate = val; break;
    case 'turbSmooth': sim.turbSmooth = val; break;
    case 'turbNoiseType': sim.turbNoiseType = val; break;
    case 'turbOctaves': sim.turbOctaves = val; break;
    case 'turbLacunarity': sim.turbLacunarity = val; break;
    case 'turbGain': sim.turbGain = val; break;
    case 'turbAniso': sim.turbAniso = val; break;
    case 'turbTempFreq': sim.turbTempFreq = val; break;
  }
  if(PROCESS_INPUT_IDS.has(id))processHistory.mark('input-change',sim);
}

// Select handlers
document.getElementById('viewMode').addEventListener('change', (e) => {
  sim.viewMode = e.target.value;
  sim.orbit=[...viewPoses[sim.viewMode]];
  setDimension('3d');
});

document.getElementById('renderQuality').addEventListener('change', (e) => {
  sim.quality = e.target.value;
});

document.getElementById('lutSelect').addEventListener('change', (e) => {
  sim.lut = e.target.value;
});
document.getElementById('editLut').addEventListener('input', e => {
  sim.lutCustom=e.target.value;
  document.getElementById('lutSelect').value=sim.lut='custom';
});
document.getElementById('waferSize').addEventListener('change',e=>sim.waferSize=Number(e.target.value));
document.getElementById('maskType').addEventListener('change',e=>sim.maskType=e.target.value);

// Checkbox handlers
const checkboxMap = {
  'showFieldLines': 'showFieldLines',
  'showSheath': 'showSheath',
  'showDensity': 'showDensity',
  'showTemp': 'showTemp',
  'showPotential': 'showPotential',
  'showParticles': 'showParticles',
  'showIons': 'showIons',
  'showWafer': 'showWafer',
  'showCoil': 'showCoil',
  'showGasFlow': 'showGasFlow',
  'showEtchProfile': 'showEtchProfile',
  'turbEnabled': 'turbEnabled',
  'turbAnimate': 'turbAnimate',
  'turbEditMode': 'turbEditMode',
};

Object.entries(checkboxMap).forEach(([id, simProp]) => {
  const el = document.getElementById(id);
  if (el) {
    el.addEventListener('change', () => {
      sim[simProp] = el.checked;
      if(id==='turbEditMode') showRenderer();
    });
  }
});

// RF Toggle
document.getElementById('toggleRF').addEventListener('click', () => {
  settleProcessInputs();
  sim.rfOn = !sim.rfOn;
  processHistory.mark(sim.rfOn?'rf-on':'rf-off',sim);
  rememberLook();
  const btn = document.getElementById('toggleRF');
  btn.textContent = sim.rfOn ? '■ EXTINGUISH' : '▶ IGNITE';
  btn.className = sim.rfOn ? 'btn-danger' : 'btn-primary';
  showNotification(sim.rfOn ? 'PLASMA IGNITED' : 'PLASMA EXTINGUISHED');
});

function processTick(dt) {
  const wasRunning=sim.running;
  updatePhysics(dt);
  processHistory.advance(dt,sim);
  if(wasRunning&&!sim.running)processHistory.mark('endpoint',sim);
  PlasmaProfile.event('simulationSteps');
}

function settleProcessInputs() {
  const start=performance.now();
  processClock.settle(start,processTick);
  PlasmaProfile.cpu('update',performance.now()-start);
}

const PROCESS_INPUT_IDS=new Set(['icpPower','biasPower','flowSF6','flowO2','flowAr','flowHe','flowCl2','flowCHF3','pressureSet','electrodeTemp','heBack','targetDepth','maskThick','selectivity']);

function resetProcessTiming() {
  processClock.reset(performance.now());
}

function syncProcessVisibility() {
  const now=performance.now();
  if(document.hidden)processClock.settle(now,processTick);
  processClock.setPaused(document.hidden,now);
  processHistory.mark(document.hidden?'hidden':'visible',sim);
  previousFrame = 0;
}
document.addEventListener('visibilitychange', syncProcessVisibility);
window.addEventListener('pagehide', () => {const now=performance.now();processClock.settle(now,processTick);processClock.setPaused(true,now);processHistory.mark('hidden',sim);});
window.addEventListener('pageshow', syncProcessVisibility);

// Process Control
document.getElementById('startProcess').addEventListener('click', () => {
  settleProcessInputs();
  if (!sim.rfOn || sim.icpPower<=0 || totalFlow()<=0 || sim.pressure<=0) {
    showNotification('POWER, FLOW AND IGNITION REQUIRED','error');
    return;
  }
  if(sim.etchDepth>=sim.targetDepth || sim.maskRemain<=0){showNotification('TARGET OR MASK EXHAUSTED','error');return;}
  if(sim.flows.sf6<=0 || sim.flows.cl2>0 || sim.flows.chf3>0 ||
    !['custom','si_deep','si_shallow'].includes(sim.recipeMode)){
    showNotification('NO QUALIFIED SILICON ETCH PROFILE — VISUAL ONLY','error');return;
  }
  sim.running=true;
  processHistory.mark('start',sim);
  showNotification('PROCESS STARTED');
});

document.getElementById('stopProcess').addEventListener('click', () => {
  settleProcessInputs();
  sim.running = false;
  processHistory.mark('stop',sim);
  showNotification('PROCESS STOPPED');
});

document.getElementById('resetProcess').addEventListener('click', () => {
  settleProcessInputs();
  sim.running=false;
  sim.etchDepth=0;
  sim.maskRemain=sim.maskThickness;
  sim.processTime=0;
  processHistory.mark('reset',sim);
  resetProcessTiming();
  gpu?.chamber?.clearImpacts();
  updateUI();
  showNotification('WAFER RESET');
});

// Recipe handling
const recipes = {
  si_deep: { sf6: 130, o2: 15, ar: 80, pressure: 15, icpPower: 1500, biasPower: 400, targetDepth: 5, selectivity: 80 },
  si_shallow: { sf6: 50, o2: 25, ar: 30, pressure: 30, icpPower: 800, biasPower: 150, targetDepth: 0.5, selectivity: 30 },
  sio2: { sf6: 30, o2: 10, chf3: 40, ar: 50, pressure: 20, icpPower: 1000, biasPower: 200, targetDepth: 1, selectivity: 15 },
  sin: { sf6: 40, chf3: 30, ar: 50, pressure: 10, icpPower: 1200, biasPower: 300, targetDepth: 0.8, selectivity: 25 },
  pr_strip: { o2: 200, pressure: 100, icpPower: 1000, biasPower: 0, targetDepth: 0, selectivity: 1 },
  clean: { sf6: 200, o2: 50, pressure: 50, icpPower: 2000, biasPower: 500, targetDepth: 0, selectivity: 1 },
};

document.getElementById('applyRecipe').addEventListener('click', () => {
  const recipe = document.getElementById('gasRecipe').value;
  if (recipes[recipe]) {
    const r = recipes[recipe];
    settleProcessInputs();
    // Recipes are complete gas mixtures, not patches atop previous flows.
    for(const gas of Object.keys(sim.flows)) sim.flows[gas]=0;
    sim.recipeMode=recipe;
    Object.entries(r).forEach(([k, v]) => {
      if (sim.flows[k] !== undefined) sim.flows[k] = v;
      else if (k === 'pressure') sim.pressure = v;
      else if (k === 'icpPower') sim.icpPower = v;
      else if (k === 'biasPower') sim.biasPower = v;
      else if (k === 'targetDepth') sim.targetDepth = v;
      else if (k === 'selectivity') sim.selectivity = v;
    });
    processHistory.mark('recipe-change',sim);
    syncUIFromSim();
    showNotification(`RECIPE APPLIED: ${recipe.toUpperCase()}`);
  }
});

function syncUIFromSim() {
  // Update all UI inputs from sim state
  document.getElementById('icpPower').value = sim.icpPower;
  document.getElementById('icpPowerR').value = sim.icpPower;
  document.getElementById('biasPower').value = sim.biasPower;
  document.getElementById('biasPowerR').value = sim.biasPower;
  document.getElementById('biasFreq').value = sim.biasFreq;
  document.getElementById('biasFreqR').value = sim.biasFreq;
  document.getElementById('gasRecipe').value=sim.recipeMode;
  document.getElementById('flowSF6').value = sim.flows.sf6;
  document.getElementById('flowSF6R').value = sim.flows.sf6;
  document.getElementById('flowO2').value = sim.flows.o2;
  document.getElementById('flowO2R').value = sim.flows.o2;
  document.getElementById('flowAr').value = sim.flows.ar;
  document.getElementById('flowArR').value = sim.flows.ar;
  document.getElementById('flowHe').value = sim.flows.he;
  document.getElementById('flowHeR').value = sim.flows.he;
  document.getElementById('flowCl2').value = sim.flows.cl2;
  document.getElementById('flowCl2R').value = sim.flows.cl2;
  document.getElementById('flowCHF3').value = sim.flows.chf3;
  document.getElementById('flowCHF3R').value = sim.flows.chf3;
  document.getElementById('pressureSet').value = sim.pressure;
  document.getElementById('pressureSetR').value = sim.pressure;
  document.getElementById('throttle').value = sim.throttle;
  document.getElementById('throttleR').value = sim.throttle;
  document.getElementById('pumpSpeed').value = sim.pumpSpeed;
  document.getElementById('pumpSpeedR').value = sim.pumpSpeed;
  document.getElementById('electrodeTemp').value = sim.electrodeTemp;
  document.getElementById('electrodeTempR').value = sim.electrodeTemp;
  document.getElementById('heBack').value = sim.heBack;
  document.getElementById('heBackR').value = sim.heBack;
  document.getElementById('targetDepth').value = sim.targetDepth;
  document.getElementById('targetDepthR').value = sim.targetDepth;
  document.getElementById('selectivity').value = sim.selectivity;
  document.getElementById('selectivityR').value = sim.selectivity;
}

function setDimension(value,laboratoryOnly=false) {
  if(teachingPresentation&&!laboratoryOnly){
    teachingCancelCamera();teachingPresentation.dimension=value;teachingSyncRenderer();teachingHistoryReset();teachingQueueRecovery();return;
  }
  sim.dimension=value;
  rememberLook();
  gpu?.chamber?.kinetic?.temporal?.reset(null,'view switched');
  showRenderer();
  if(teachingDimension()==='3d'&&gpu) prepare3D(gpu,gpuSession.signal);
}
document.getElementById('view2d').onclick=()=>setDimension('2d');
document.getElementById('view3d').onclick=()=>setDimension('3d');
document.getElementById('openFX').onclick=()=>toggleWindow('vizPanel');
function resetView() {
  if(teachingPresentation){teachingCancelCamera();teachingPresentation.orbit=[...viewPoses.chamber];teachingQueueRecovery();return;}
  document.getElementById('viewMode').value=sim.viewMode='chamber';
  sim.orbit=[...viewPoses.chamber];
}
document.getElementById('cameraHome').onclick=resetView;

const fxSelect=document.getElementById('preset-viz');
const toolbarPreset=document.getElementById('globalPreset');
const lookNames=[...Object.keys(chamberLooks), ...Object.keys(lookPresets), ...Object.keys(XenoField.KINETIC_DEMOS)];
for(const name of lookNames){
  fxSelect.add(new Option(name,name));toolbarPreset.add(new Option(name,name));
}
const fxBanks={...XenoField.KINETIC_GROUP_KEYS,
  mask:['maskEnabled','maskSourceA','maskSourceB','maskSourceMix','maskMixMode','maskBrightness','maskContrast','maskGamma','maskThreshold','maskSoftness','maskInvert','maskScale'],
  clouds:['procCloudDepthClip','procCloudSkipLight','procCloudRenderScale','procCloudOpacity','procCloudDepthSoftness'],
  skysynth:['freqY','freqX','radius','diagonal','warp','fieldContrast','radiance','speed','hueShift','generatorFPS'],
  projection:['projectionA','projectionB','projectionMix','projectionMaskSource','projectionWrap','projectionScaleX','projectionScaleY','projectionScaleZ','projectionWarp'],
  noixture:['noixtureMode','noixtureScale','noixtureContrast','noixtureDrift']
};
const bankSelect=document.getElementById('fxBank');
for(const name of Object.keys(fxBanks)) bankSelect.add(new Option(name,name));
function refreshEffects() { gpu?.chamber?.refreshStack(); showRenderer(); }
function changeEffect(key,value) {
  sim.fxOverrides[key]=value;
  refreshEffects();
}
function renderEffectBank() {
  const bank=bankSelect.value, settings=selectedStack(), specs=XenoField.KINETIC_PARAMETERS;
  const keys=new Set([...fxBanks[bank],...Object.keys(specs).filter(k=>specs[k].group===bank)]);
  // The dedicated bloom sliders below own amount and threshold.
  for(const key of [...Object.keys(fxSwitches),'positiveAmount','positiveThreshold']) keys.delete(key);
  const panel=document.getElementById('fxParams');
  panel.replaceChildren();
  for(const key of keys){
    const val=settings[key], spec=XenoField.PARAMETERS[key], choices=XenoField.CHOICES[key];
    const label=document.createElement('label');
    label.className='fx-row';
    label.textContent=spec?.label||key.replace(/([a-z])([A-Z])/g,'$1 $2');
    label.title=spec?.help||key;
    let input;
    if(choices){
      input=document.createElement('select');
      for(const v of choices) input.add(new Option(v,v));
      input.value=val;
      input.onchange=()=>changeEffect(key,input.value);
    }else{
      input=document.createElement('input');
      if(typeof val==='boolean'){
        input.type='checkbox';input.checked=val;input.onchange=()=>changeEffect(key,input.checked);
      }else if(typeof val==='number'){
        input.type='number';input.step=spec?.step||.01;
        input.min=spec?.hardMin??(key==='maskBrightness'?-4:0);
        input.max=spec?.hardMax??(key==='maskSourceMix'?1:16);
        input.value=val;
        input.onchange=()=>{
          if(!Number.isFinite(input.valueAsNumber)){input.value=selectedStack()[key];return;}
          let next=clamp(input.valueAsNumber,Number(input.min),Number(input.max));
          if(XenoField.KINETIC_INTEGER_KEYS.includes(key)) next=Math.round(next);
          input.value=next; changeEffect(key,next);
        };
      }else if(/Color$/.test(key)){
        input.type='color';input.value='#'+val;input.oninput=()=>changeEffect(key,input.value.slice(1));
      }else continue;
    }
    input.dataset.fx=key;label.append(input);panel.append(label);
  }
}
function syncVisualUI() {
  document.getElementById('toggleRF').textContent=sim.rfOn?'■ EXTINGUISH':'▶ IGNITE';
  document.getElementById('toggleRF').className=sim.rfOn?'btn-danger':'btn-primary';
  document.getElementById('fxEnabled').checked=sim.fxEnabled;
  fxSelect.value=sim.fxPreset;
  toolbarPreset.value=sim.fxPreset;
  document.getElementById('fxTarget').value=sim.fxTarget;
  const stack=selectedStack(), switches=document.getElementById('fxSwitches');
  switches.replaceChildren();
  for(const [key,text] of Object.entries(fxSwitches)){
    const input=document.createElement('input');input.type='checkbox';input.checked=stack[key];input.dataset.fx=key;
    input.onchange=()=>changeEffect(key,input.checked);
    const label=document.createElement('label');label.append(input,text);switches.append(label);
  }
  renderEffectBank();
  document.getElementById('viewMode').value=sim.viewMode;
  document.getElementById('renderQuality').value=sim.quality;
  document.getElementById('waferSize').value=sim.waferSize;
  document.getElementById('maskType').value=sim.maskType;
  document.getElementById('maskThick').value=sim.maskThickness;
  document.getElementById('lutSelect').value=sim.lut;
  document.getElementById('editLut').value=sim.lutCustom;
  const preset=selectedStack();
  // UI synchronisation must not mutate project settings.
  for(const [id,key] of Object.entries(checkboxMap)) document.getElementById(id).checked=!!sim[key];
  for(const range of document.querySelectorAll('#turbPanel input[type=range]')){
    range.value=sim[range.id];document.getElementById(range.id+'N').value=sim[range.id];
  }
  const vizNumbers={bloomInt:'bloomIntensity',bloomThresh:'bloomThreshold',exposure:'exposure',gamma:'gamma',particleCount:'particleCount',trailLength:'trailLength',lutContrast:'lutContrast',lutSat:'lutSat',lutHue:'lutHue'};
  for(const [id,key] of Object.entries(vizNumbers)){
    document.getElementById(id).value=document.getElementById(id+'R').value=sim[key];
  }
  syncCloudTransform();
}
function chooseLook(name) {
  sim.fxPreset=name;sim.fxOverrides={};sim.fxEnabled=true;sim.fxTarget='preset';
  sim.lutCustom='#a468ff';
  const preset=selectedStack();
  const hostLook=chamberLooks[name]||lookPresets[name]||XenoField.KINETIC_DEMOS[name]?.settings||{};
  // The host owns these controls; use explicit look values, not unrelated vendor defaults.
  for(const key of ['bloomIntensity','bloomThreshold','turbDensity','turbScale','turbTempFreq','turbAniso','lut','lutSat','lutHue']){
    sim[key]=hostLook[key]??(key==='bloomThreshold'&&name!=='Chamber spectrum'&&preset.positiveEnabled?preset.positiveThreshold:initialSim[key]);
  }
}
function lookSlug(name) {
  const legacy=n=>n.toLowerCase().replaceAll(' ','-');
  const slug=legacy(name),first=lookNames.find(n=>legacy(n)===slug);
  return first===name?slug:slug+'~'+encodeURIComponent(name);
}
function rememberLook() {
  // Store the selection on this history entry, so a refresh returns to the
  // same preset and illumination. Opening the bare file still starts idle.
  const params=new URLSearchParams(location.hash.slice(1));
  params.set('look',lookSlug(sim.fxPreset));
  params.set('rf',sim.rfOn?'on':'off');
  if(sim.dimension==='2d') params.set('view','2d'); else params.delete('view');
  const hash='#'+params.toString();
  if(location.hash!==hash) {
    try { history.replaceState(history.state,'',hash); } catch { /* A sandboxed preview can still switch looks in place. */ }
  }
}
function readLinkedLook() {
  const params=new URLSearchParams(location.hash.slice(1));
  const name=lookNames.find(n=>lookSlug(n)===params.get('look'));
  if(!name) return false;
  settleProcessInputs();
  chooseLook(name);
  const preset=selectedStack();
  if(preset.lut) sim.lut=preset.lut;
  if(preset.lutSat) sim.lutSat=preset.lutSat;
  if(preset.lutHue) sim.lutHue=preset.lutHue;
  const wasRFOn=sim.rfOn;
  sim.rfOn=params.get('rf')==='on';
  sim.dimension=params.get('view')==='2d'?'2d':'3d';
  if(sim.rfOn!==wasRFOn)processHistory.mark(sim.rfOn?'rf-on':'rf-off',sim);
  return true;
}
fxSelect.onchange=()=>{
  chooseLook(fxSelect.value);
  sim.lutCustom='#a468ff';
  const preset=selectedStack();
  if(preset.lut) sim.lut=preset.lut;
  if(preset.lutSat) sim.lutSat=preset.lutSat;
  if(preset.lutHue) sim.lutHue=preset.lutHue;
  rememberLook();
  syncVisualUI();refreshEffects();
};
toolbarPreset.onchange=()=>{
  fxSelect.value=toolbarPreset.value;fxSelect.onchange();
  const preset=selectedStack();
  if(preset.lut) sim.lut=preset.lut;
  if(preset.lutSat) sim.lutSat=preset.lutSat;
  if(preset.lutHue) sim.lutHue=preset.lutHue;
  syncVisualUI();
  setDimension('3d');
};
window.addEventListener('hashchange',()=>{
  if(!readLinkedLook()) return;
  syncVisualUI();refreshEffects();setDimension(sim.dimension,true);
});
document.getElementById('resetFX').onclick=()=>{
  const graph=gpu?.chamber?.kinetic;
  if(graph){
    graph.temporal?.reset(null,'clear history');graph.historyValid=false;graph.previousImageValid=false;
    showNotification('Temporal and feedback history cleared');
  }
};
document.getElementById('fxEnabled').onchange=e=>{sim.fxEnabled=e.target.checked;refreshEffects();};
document.getElementById('fxTarget').onchange=e=>{sim.fxTarget=e.target.value;refreshEffects();};
bankSelect.onchange=renderEffectBank;
for(const range of document.querySelectorAll('#turbPanel input[type=range]')){
  const number=document.getElementById(range.id+'N');
  const change=entered=>{
    // Assigning an empty number to a range invokes the browser's midpoint
    // default. Validate first so an unfinished edit cannot alter the volume.
    let value=Number.isFinite(entered)?clamp(entered,Number(range.min),Number(range.max)):sim[range.id];
    if(['turbRay','turbLight','turbShadow','turbCache','turbNoiseType','turbOctaves'].includes(range.id))value=Math.round(value);
    sim[range.id]=value;range.value=String(value);number.value=String(value);
  };
  range.oninput=()=>change(range.valueAsNumber);number.onchange=()=>change(number.valueAsNumber);
}
const cloudVectors={Pos:'cloudPosition',Scl:'cloudScale',Rot:'cloudRotation'};
function syncCloudTransform() {
  for(const [prefix,key] of Object.entries(cloudVectors)){
    ['X','Y','Z'].forEach((axis,i)=>document.getElementById('turb'+prefix+axis).value=sim[key][i].toFixed(2));
  }
  for(const tool of ['Move','Scale','Rotate']) document.getElementById('turbTool'+tool).classList.toggle('active',sim.cloudTool===tool.toLowerCase());
  for(const axis of ['X','Y','Z']) document.getElementById('turbAxis'+axis).classList.toggle('active',sim.cloudAxis===axis.toLowerCase());
}
for(const tool of ['Move','Scale','Rotate']) document.getElementById('turbTool'+tool).onclick=()=>{sim.cloudTool=tool.toLowerCase();syncCloudTransform();};
['X','Y','Z'].forEach((axis,i)=>{
  document.getElementById('turbAxis'+axis).onclick=()=>{
    sim.cloudAxis=sim.cloudAxis===axis.toLowerCase()?'xyz':axis.toLowerCase();syncCloudTransform();
  };
  for(const [prefix,key] of Object.entries(cloudVectors)){
    document.getElementById('turb'+prefix+axis).onchange=e=>{
      const val=e.target.valueAsNumber;
      if(Number.isFinite(val)) sim[key][i]=key==='cloudScale'?clamp(val,.05,5):clamp(val,-360,360);
      syncCloudTransform();
    };
  }
});
function zoom(factor){teachingCancelCamera();const o=teachingOrbit();o[2]=clamp(o[2]*factor,64,750);if(teachingPresentation)teachingQueueRecovery();}
let orbitGesture=null;
canvas3D.addEventListener('pointerdown',e=>{
  if(e.button!==0 || orbitGesture) return;
  teachingCancelCamera();
  orbitGesture={id:e.pointerId,x:e.clientX,y:e.clientY};canvas3D.setPointerCapture(e.pointerId);canvas3D.focus();
});
canvas3D.addEventListener('pointermove',e=>{
  if(orbitGesture?.id!==e.pointerId)return;
  const dx=e.clientX-orbitGesture.x,dy=e.clientY-orbitGesture.y;
  orbitGesture.x=e.clientX;orbitGesture.y=e.clientY;
  if(teachingPresentation||!sim.turbEditMode){
    const o=teachingOrbit();o[0]-=dx*.007;o[1]=clamp(o[1]+dy*.006,-1.35,1.35);return;
  }
  const vector=sim.cloudTool==='move'?sim.cloudPosition:sim.cloudTool==='rotate'?sim.cloudRotation:sim.cloudScale;
  for(const [i,axis] of ['x','y','z'].entries()){
    if(sim.cloudAxis!=='xyz'&&sim.cloudAxis!==axis)continue;
    const delta=i===1?-dy:dx;
    vector[i]=sim.cloudTool==='scale'?clamp(vector[i]*Math.exp(delta*.006),.05,5):clamp(vector[i]+delta*.35,-360,360);
  }
  syncCloudTransform();
});
canvas3D.addEventListener('lostpointercapture',()=>orbitGesture=null);
canvas3D.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(clamp(e.deltaY,-500,500)*.0012));},{passive:false});
canvas3D.addEventListener('keydown',e=>{
  teachingCancelCamera();const o=teachingOrbit();
  switch(e.key){
    case 'ArrowLeft':o[0]-=.12;break;case 'ArrowRight':o[0]+=.12;break;
    case 'ArrowUp':o[1]=clamp(o[1]+.08,-1.35,1.35);break;
    case 'ArrowDown':o[1]=clamp(o[1]-.08,-1.35,1.35);break;
    case '+':case '=':zoom(.9);break;case '-':zoom(1.1);break;case 'Home':resetView();break;
    default:return;
  } e.preventDefault();
});

// Standalone configuration schema; no executable data or silent partial imports.
const PROJECT_SCHEMA='prettyplasma.project/1';
const projectEnums={
  dimension:['2d','3d'],fxPreset:lookNames,
  fxTarget:['preset','constant','chamber-wall','silicon-wafer','plasma-bulk','ion-traces','gas-streams','rf-flux'],
  viewMode:Object.keys(viewPoses),quality:['low','med','high','ultra'],
  maskType:['oxide','nitride','pr','amorphous_c'],
  lut:['plasma','thermal','scientific','falsecolor','custom'],
  cloudTool:['move','scale','rotate'],cloudAxis:['xyz','x','y','z'],
  recipeMode:['custom','si_deep','si_shallow','sio2','sin','pr_strip','clean']
};
const projectRanges={
  icpPower:[0,3000],biasPower:[0,1000],biasFreq:[2,60],
  pulseDuty:[0,100],pulseFreq:[0,100],pressure:[.5,200],
  throttle:[0,100],pumpSpeed:[0,100],waferSize:[100,300],
  electrodeTemp:[-100,250],heBack:[0,50],targetDepth:[0,50],
  selectivity:[1,1000],targetRate:[0,10000],maskThickness:[.1,10],
  maskRemain:[0,10],etchDepth:[0,100],etchRate:[0,10000],
  uniformity:[0,100],processTime:[0,1e9],time:[0,1e9],
  dt:[0,1],frame:[0,1e10],particleCount:[1000,500000],
  trailLength:[1,64],bloomIntensity:[0,5],bloomThreshold:[0,2],
  exposure:[0,10],gamma:[.1,5],lutContrast:[0,10],
  lutSat:[0,10],lutHue:[-360,360],fps:[0,1e5],
  ne:[0,5e12],ni:[0,7.5e12],Te:[0,20],ionEnergy:[0,5000],
  dcBias:[-5000,0],sheathWidth:[0,100],plasmaPot:[0,100],
  floatPot:[-100,100],
  turbDensity:[0,5],turbCoverage:[0,1],turbScale:[.5,20],
  turbAltitude:[0,1],turbDetail:[0,2],turbRay:[4,64],
  turbLight:[1,8],turbShadow:[0,32],turbSun:[0,50],
  turbHeight:[0,20],turbCache:[16,128],turbUpdate:[.1,4],
  turbSmooth:[0,1],turbNoiseType:[0,3],turbOctaves:[1,8],
  turbLacunarity:[1.5,3.5],turbGain:[.3,.7],
  turbAniso:[0,2],turbTempFreq:[0,2]
};
function validateProject(data) {
  if(!data || typeof data!=='object' || Array.isArray(data))
    throw new Error('Expected project object');
  if(data.schema!==undefined && data.schema!==PROJECT_SCHEMA)
    throw new Error('Unsupported project schema');
  if(!data.sim || typeof data.sim!=='object' || Array.isArray(data.sim))
    throw new Error('Expected sim object');
  function examine(value,depth=0,legacySpecies=false){
    if(depth>6)throw new Error('Project nesting too deep');
    if(value&&typeof value==='object'){
      if(Object.keys(value).length>512)throw new Error('Excessive project properties');
      for(const [key,v] of Object.entries(value)){
        if(['__proto__','constructor','prototype'].includes(key))
          throw new Error('Forbidden property');
        examine(v,depth+1,legacySpecies||(data.schema===undefined&&depth===1&&key==='species'&&value===data.sim));
      }
    }else if(typeof value==='number' &&
      (!Number.isFinite(value)||(!legacySpecies&&Math.abs(value)>1e15)))
      throw new Error('Non-finite or unbounded number');
    else if(typeof value==='string' && value.length>256)
      throw new Error('Oversized string');
  }
  examine(data);
  const saved=data.sim,next=structuredClone(initialSim);
  const legacy=data.schema===undefined;
  const derived=new Set(['ne','ni','Te','ionEnergy','dcBias','sheathWidth','plasmaPot','floatPot','species','etchRate','uniformity','gpuTimings','fps']);
  for(const [key,value] of Object.entries(saved)){
    if(!Object.hasOwn(initialSim,key))throw new Error('Unknown setting '+key);
    const sample=initialSim[key];
    if(key==='fxOverrides'||(legacy&&derived.has(key)))continue;
    if(Array.isArray(sample)){
      if(!Array.isArray(value)||value.length!==sample.length)
        throw new Error('Invalid array '+key);
      if(!value.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=10000))
        throw new Error('Invalid array entries '+key);
      if(key==='orbit' && (value[1]<-1.35||value[1]>1.35||
        value[2]<64||value[2]>750))throw new Error('Invalid orbit');
      if(key==='cloudPosition' && value.some(n=>Math.abs(n)>360))throw new Error('Invalid cloud position');
      if(key==='cloudRotation' && value.some(n=>Math.abs(n)>360))throw new Error('Invalid cloud rotation');
      if(key==='cloudScale' && value.some(n=>n<.05||n>5))
        throw new Error('Invalid cloud scale');
      next[key]=value.slice();
    }else if(sample&&typeof sample==='object'){
      if(!value||typeof value!=='object'||Array.isArray(value))
        throw new Error('Invalid object '+key);
      for(const [k,v] of Object.entries(value)){
        if(!Object.hasOwn(sample,k))throw new Error('Unknown property '+key+'.'+k);
        if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1e15)
          throw new Error('Invalid quantity '+key+'.'+k);
        if(key==='flows'&&v>({sf6:500,o2:200,ar:300,he:200,cl2:200,chf3:100}[k]))throw new Error('Flow out of range');
        next[key][k]=v;
      }
    }else{
      if(typeof value!==typeof sample)
        throw new Error('Invalid type '+key);
      if(typeof value==='number'){
        if(!Number.isFinite(value))throw new Error('Non-finite '+key);
        const [min,max]=projectRanges[key]||[-10000,10000];
        if(value<min||value>max)throw new Error('Out of range '+key);
        if(['particleCount','trailLength','turbRay','turbLight','turbShadow','turbCache','turbNoiseType','turbOctaves','frame'].includes(key)&&!Number.isInteger(value))throw new Error('Expected integer '+key);
      }
      if(projectEnums[key]&&!projectEnums[key].includes(value))
        throw new Error('Invalid enumeration '+key);
      next[key]=value;
    }
  }
  if(![100,150,200,300].includes(next.waferSize))
    throw new Error('Invalid wafer size');
  if(!/^#[0-9a-f]{6}$/i.test(next.lutCustom))
    throw new Error('Invalid LUT colour');
  const overrides=Object.hasOwn(saved,'fxOverrides')?saved.fxOverrides:{};
  if(!overrides||typeof overrides!=='object'||Array.isArray(overrides))
    throw new Error('Invalid optical overrides');
  for(const [key,value] of Object.entries(overrides)){
    const dedicated=['volumeEnabled','procCloudEnabled','depthEnabled','distortionEnabled','temporalEnabled','feedbackEnabled','positiveEnabled','darkEnabled','colourEnabled'];
    if(!Object.hasOwn(XenoField.KINETIC_PARAMETERS,key) && !dedicated.includes(key) &&
      !Object.values(fxBanks).some(keys=>keys.includes(key)))
      throw new Error('Unknown optical parameter '+key);
    const spec=XenoField.PARAMETERS[key],base=XenoField.DEFAULTS[key];
    if(XenoField.CHOICES[key]){
      if(!XenoField.CHOICES[key].includes(value))
        throw new Error('Invalid choice '+key);
    }else if(typeof base==='number'){
      if(typeof value!=='number'||!Number.isFinite(value)||
        value<(spec?.hardMin??-4)||value>(spec?.hardMax??16)||
        (XenoField.KINETIC_INTEGER_KEYS.includes(key)&&!Number.isInteger(value)))
        throw new Error('Invalid optical number '+key);
    }else if(typeof base==='boolean'){
      if(typeof value!=='boolean')throw new Error('Invalid optical toggle '+key);
    }else if(typeof base==='string'){
      if(typeof value!=='string'||value.length>96 ||
        (/Color$/.test(key) ? !/^[0-9a-f]{6}$/i.test(value) : value!==base))
        throw new Error('Unrecognised optical string '+key);
    }else throw new Error('Unsupported optical parameter '+key);
    next.fxOverrides[key]=value;
  }
  if(!Object.hasOwn(saved,'maskThickness'))next.maskThickness=Math.max(1.5,Object.hasOwn(saved,'maskRemain')?next.maskRemain:0);
  // Preserve accumulated wear. Only reconstruct when remaining thickness was absent.
  if(!Object.hasOwn(saved,'maskRemain'))next.maskRemain=Math.max(0,next.maskThickness-next.etchDepth/Math.max(1,next.selectivity));
  if(next.maskRemain>next.maskThickness)throw new Error('Remaining mask exceeds initial thickness');
  next.running=false;
  return next;
}

// Export/Import
document.getElementById('exportProject').addEventListener('click', () => {
  const data = {
    schema: PROJECT_SCHEMA,
    sim: { ...sim, running: false },
    timestamp: Date.now(),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `plasma-chamber-${Date.now()}.json`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  showNotification('PROJECT DOWNLOAD REQUESTED');
});

let projectImportGeneration=0,projectImportReader=null;
document.getElementById('importProject').addEventListener('click', () => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = (e) => {
    const file = e.target.files?.[0];
    if(!file)return;
    const generation=++projectImportGeneration;
    // Selecting a newer file supersedes pending reads, including stale errors.
    if(projectImportReader?.readyState===FileReader.LOADING)projectImportReader.abort();
    projectImportReader=null;
    if(file.size>1048576){showNotification('IMPORT FAILED: file exceeds 1 MiB','error');return;}
    const reader = projectImportReader = new FileReader();
    reader.onload = (e) => {
      if(generation!==projectImportGeneration)return;
      projectImportReader=null;
      try {
        // Do not modify live state or GPU resources until all data is valid.
        const next=validateProject(JSON.parse(e.target.result));
        settleProcessInputs();
        Object.assign(sim,next);
        processHistory.mark('project-import',sim);
        resetProcessTiming();
        gpu?.chamber?.clearImpacts();
        syncUIFromSim();
        syncVisualUI();refreshEffects();setDimension(sim.dimension,true);
        showNotification('PROJECT IMPORTED');
      } catch (err) {
        showNotification('IMPORT FAILED: ' + err.message, 'error');
      }
    };
    reader.onerror=()=>{if(generation!==projectImportGeneration)return;projectImportReader=null;showNotification('IMPORT FAILED: '+(reader.error?.message||'File could not be read'),'error');};
    reader.onabort=()=>{if(generation!==projectImportGeneration)return;projectImportReader=null;showNotification('IMPORT CANCELLED');};
    try{reader.readAsText(file);}catch(err){projectImportReader=null;showNotification('IMPORT FAILED: '+err.message,'error');}
  };
  input.click();
});

// PNG capture: explicit current-texture copy in the same render submission.
// Canvas fallback and 2D overlay compositing remain separate.
let pngCapturePending=false;
document.getElementById('capture').addEventListener('click', async () => {
  if(pngCapturePending||teachingGPUThumbInFlight||gpu&&PlasmaProfile.busy()){showNotification('GPU busy; retry capture');return;}
  pngCapturePending=true;
  try{
    const link=document.createElement('a');link.download='plasma-chamber-'+Date.now()+'.png';
    const chamber=visible3D(),owner=gpu;
    let capture;
    if(chamber){capture=gpuReadbackCanvas(await chamber.draw(0,'capture',true));if(gpu!==owner||visible3D()!==chamber)throw Error('Renderer changed during capture');}
    else{
      capture=document.createElement('canvas');capture.width=fallbackCanvas.width;capture.height=fallbackCanvas.height;
      const ctx=capture.getContext('2d');ctx.drawImage(fallbackCanvas,0,0);
      if(owner){const overlay=gpuReadbackCanvas(await owner.renderer.draw(owner.context,0,'capture',true));if(gpu!==owner||visible3D())throw Error('Renderer changed during capture');ctx.drawImage(overlay,0,0);}
    }
    link.href=capture.toDataURL('image/png');link.click();showNotification('PNG DOWNLOAD REQUESTED');
  }catch(e){showNotification('PNG CAPTURE FAILED: '+e.message,'error');}
  finally{pngCapturePending=false;}
});

document.getElementById('restartRenderer').addEventListener('click', startGPU);
document.getElementById('diagnostics').addEventListener('click', () => {
  const chamber=visible3D(), layer=chamber?canvas3D:canvas;
  const message = `${statusEl.textContent} · ${layer.width} × ${layer.height}`+
    (chamber?`\nScene frames: ${chamber.frames} · Active passes: ${Object.keys(chamber.passStats).join(', ')||'base HDR'}`:'')+
    (chamber?.effectWarning?`\n${chamber.effectWarning}`:'');
  document.getElementById('metrics').textContent = message;
  showNotification(message);
});
// plasma-profile-panel:start
/* @include src/profile-panel.js */// plasma-profile-panel:end
/* @include src/process-history-ui.js */

// Start with the RF and process controls beside the viewport rather than
// covering the first frame with every instrument window.
for (const id of windows) document.getElementById(id).style.display = 'none';
if (innerWidth > 720) {
  toggleWindow('rfPanel');
  const rf = document.getElementById('rfPanel');
  const processTop = rf.offsetTop + rf.offsetHeight + 8;
  if (processTop + 154 < innerHeight) {
    toggleWindow('processPanel');
    document.getElementById('processPanel').style.top = processTop + 'px';
  }
}
readLinkedLook();
// Panel presets for chamber subpanels
const panelPresets = {
  rf: {
    'Default': { icpPower:1200, biasPower:300, biasFreq:13.56, pulseDuty:100, pulseFreq:0 },
    'High power': { icpPower:2500, biasPower:500, biasFreq:13.56, pulseDuty:100, pulseFreq:0 },
    'Low power': { icpPower:300, biasPower:50, biasFreq:13.56, pulseDuty:100, pulseFreq:0 },
    'Pulsed': { icpPower:1500, biasPower:400, biasFreq:13.56, pulseDuty:50, pulseFreq:10 },
    'Dual freq': { icpPower:1200, biasPower:300, biasFreq:27.12, pulseDuty:100, pulseFreq:0 },
    'Etch': { icpPower:1500, biasPower:400, biasFreq:13.56, pulseDuty:100, pulseFreq:0 },
    'Deposition': { icpPower:800, biasPower:0, biasFreq:13.56, pulseDuty:100, pulseFreq:0 },
  },
  gas: {
    'Default': { sf6:100, o2:20, ar:50, he:0, cl2:0, chf3:0, pressure:20, throttle:50, pumpSpeed:80 },
    'Deep Si etch': { sf6:130, o2:15, ar:80, he:0, cl2:0, chf3:0, pressure:15, throttle:40, pumpSpeed:90 },
    'Shallow etch': { sf6:50, o2:25, ar:30, he:0, cl2:0, chf3:0, pressure:30, throttle:60, pumpSpeed:70 },
    'SiO2 etch': { recipeMode:'sio2', sf6:30, o2:10, ar:50, he:0, cl2:0, chf3:40, pressure:20, throttle:50, pumpSpeed:80 },
    'Si3N4 etch': { recipeMode:'sin', sf6:40, o2:0, ar:50, he:0, cl2:0, chf3:30, pressure:10, throttle:45, pumpSpeed:85 },
    'PR strip': { recipeMode:'pr_strip', sf6:0, o2:200, ar:0, he:0, cl2:0, chf3:0, pressure:100, throttle:80, pumpSpeed:60 },
    'Chamber clean': { recipeMode:'clean', sf6:200, o2:50, ar:0, he:0, cl2:0, chf3:0, pressure:50, throttle:70, pumpSpeed:90 },
  },
  wafer: {
    'Default': { waferSize:150, maskType:'pr', electrodeTemp:20, heBack:10, targetDepth:2.0, selectivity:50, targetRate:200 },
    'Hot etch': { waferSize:150, maskType:'pr', electrodeTemp:80, heBack:5, targetDepth:2.0, selectivity:50, targetRate:300 },
    'Cold etch': { waferSize:150, maskType:'pr', electrodeTemp:-20, heBack:15, targetDepth:2.0, selectivity:50, targetRate:150 },
    'Deep trench': { waferSize:200, maskType:'oxide', electrodeTemp:20, heBack:10, targetDepth:5.0, selectivity:80, targetRate:100 },
    'Shallow': { waferSize:150, maskType:'pr', electrodeTemp:20, heBack:10, targetDepth:0.5, selectivity:30, targetRate:400 },
    '300mm': { waferSize:300, maskType:'oxide', electrodeTemp:20, heBack:10, targetDepth:2.0, selectivity:50, targetRate:200 },
  },
  physics: {
    'Default': {},
    'High density': {},
    'Low density': {},
  },
  process: {
    'Default': { processMode:'manual' },
    'Etch 2um': { processMode:'manual' },
    'Endpoint': { processMode:'endpoint' },
    'Recipe': { processMode:'recipe' },
  },
  perf: {
    'Default': {},
    'High quality': {},
    'Low quality': {},
  },
  turb: {
    'Default': { turbDensity:2.5, turbCoverage:.7, turbScale:5.85, turbAltitude:.4, turbDetail:.3, turbRay:16, turbLight:2, turbShadow:8, turbSun:15, turbHeight:5, turbCache:64, turbUpdate:1, turbSmooth:.95 },
    'Dense': { turbDensity:4, turbCoverage:.9, turbScale:3, turbAltitude:.5, turbDetail:.5, turbRay:32, turbLight:4, turbShadow:16, turbSun:20, turbHeight:8, turbCache:96, turbUpdate:1, turbSmooth:.9 },
    'Light': { turbDensity:1, turbCoverage:.4, turbScale:8, turbAltitude:.3, turbDetail:.1, turbRay:8, turbLight:1, turbShadow:4, turbSun:10, turbHeight:3, turbCache:32, turbUpdate:2, turbSmooth:.98 },
    'Cellular': { turbDensity:3, turbCoverage:.8, turbScale:4, turbAltitude:.45, turbDetail:1.5, turbRay:24, turbLight:3, turbShadow:12, turbSun:18, turbHeight:6, turbCache:64, turbUpdate:1, turbSmooth:.92 },
  },
};

// Populate panel preset dropdowns
for (const [panel, presets] of Object.entries(panelPresets)) {
  const select = document.getElementById('preset-' + panel);
  if (!select) continue;
  select.setAttribute('aria-label',(select.closest('.window')?.getAttribute('aria-label')||panel)+' preset');
  select.options.length = 0;
  for (const name of Object.keys(presets)) {
    const visualOnly=panel==='gas'&&['sio2','sin','pr_strip','clean'].includes(presets[name].recipeMode);
    select.add(new Option(name+(visualOnly?' · VISUAL ONLY':''),name));
  }
}

// Wire up panel preset LOAD buttons
document.querySelectorAll('[data-panel-load]').forEach(btn => {
  btn.addEventListener('click', () => {
    const panel = btn.dataset.panelLoad;
    const select = document.getElementById('preset-' + panel);
    const name = select.value;
    const presets=panelPresets[panel],preset=presets&&Object.hasOwn(presets,name)?presets[name]:null;
    if (!preset) return;
    if(['rf','gas','wafer','process'].includes(panel))settleProcessInputs();
    // Apply preset values to sim
    for (const [key, val] of Object.entries(preset)) {
      if (key === 'flows' || key.startsWith('flow')) {
        if (sim.flows[key.replace('flow','').toLowerCase()] !== undefined) {
          sim.flows[key.replace('flow','').toLowerCase()] = val;
        }
      } else if (sim[key] !== undefined) {
        sim[key] = val;
      } else if (key === 'sf6' || key === 'o2' || key === 'ar' || key === 'he' || key === 'cl2' || key === 'chf3') {
        sim.flows[key] = val;
      } else if (key === 'pressure') {
        sim.pressure = val;
      } else if (key === 'throttle') {
        sim.throttle = val;
      } else if (key === 'pumpSpeed') {
        sim.pumpSpeed = val;
      }
    }
    if(panel==='gas')sim.recipeMode=preset.recipeMode??'custom';
    if(['rf','gas','wafer','process'].includes(panel))processHistory.mark('preset-load',sim);
    syncUIFromSim();
    syncVisualUI();
    showNotification(panel.toUpperCase() + ' PRESET LOADED: ' + name);
  });
});

// Wire up panel preset SAVE buttons
document.querySelectorAll('[data-panel-save]').forEach(btn => {
  btn.addEventListener('click', () => {
    const panel = btn.dataset.panelSave;
    const select = document.getElementById('preset-' + panel);
    const name = prompt('Preset name (saved for this tab session):')?.trim();
    if (!name) return;
    if (!panelPresets[panel]) panelPresets[panel] = {};
    // Capture current values
    const preset = {};
    // RF panel
    if (panel === 'rf') {
      preset.icpPower = sim.icpPower; preset.biasPower = sim.biasPower;
      preset.biasFreq = sim.biasFreq; preset.pulseDuty = sim.pulseDuty; preset.pulseFreq = sim.pulseFreq;
    } else if (panel === 'gas') {
      preset.recipeMode=sim.recipeMode;
      preset.sf6 = sim.flows.sf6; preset.o2 = sim.flows.o2; preset.ar = sim.flows.ar;
      preset.he = sim.flows.he; preset.cl2 = sim.flows.cl2; preset.chf3 = sim.flows.chf3;
      preset.pressure = sim.pressure; preset.throttle = sim.throttle; preset.pumpSpeed = sim.pumpSpeed;
    } else if (panel === 'wafer') {
      preset.waferSize = sim.waferSize; preset.maskType = sim.maskType;
      preset.electrodeTemp = sim.electrodeTemp; preset.heBack = sim.heBack;
      preset.targetDepth = sim.targetDepth; preset.selectivity = sim.selectivity;
      preset.targetRate = sim.targetRate;
    } else if (panel === 'turb') {
      preset.turbDensity = sim.turbDensity; preset.turbCoverage = sim.turbCoverage;
      preset.turbScale = sim.turbScale; preset.turbAltitude = sim.turbAltitude;
      preset.turbDetail = sim.turbDetail; preset.turbRay = sim.turbRay;
      preset.turbLight = sim.turbLight; preset.turbShadow = sim.turbShadow;
      preset.turbSun = sim.turbSun; preset.turbHeight = sim.turbHeight;
      preset.turbCache = sim.turbCache; preset.turbUpdate = sim.turbUpdate;
      preset.turbSmooth = sim.turbSmooth;
    }
    // A preset name is a dictionary key, including names such as __proto__.
    Object.defineProperty(panelPresets[panel],name,{value:preset,enumerable:true,configurable:true,writable:true});
    const visualOnly=panel==='gas'&&['sio2','sin','pr_strip','clean'].includes(preset.recipeMode);
    const label=name+(visualOnly?' · VISUAL ONLY':''),existing=[...select.options].filter(option=>option.value===name);
    if(existing.length){existing[0].textContent=label;for(const duplicate of existing.slice(1))duplicate.remove();}
    else select.add(new Option(label,name));
    select.value = name;
    showNotification(panel.toUpperCase() + ' PRESET SAVED FOR THIS TAB: ' + name);
  });
});

// Wire up panel preset DELETE buttons
document.querySelectorAll('[data-panel-delete]').forEach(btn => {
  btn.addEventListener('click', () => {
    const panel = btn.dataset.panelDelete;
    const select = document.getElementById('preset-' + panel);
    const name = select.value;
    if (panelPresets[panel] && Object.hasOwn(panelPresets[panel],name)) {
      delete panelPresets[panel][name];
      for(const option of [...select.options])if(option.value===name)option.remove();
      showNotification(panel.toUpperCase() + ' PRESET DELETED: ' + name);
    }
  });
});

// Intentionally unsupported controls are disabled, not silently accepted.
// Experimental optical and turbulence controls remain available.
const reservedControlIds=[
  'rfMode','pulseDuty','pulseFreq','pulseRise','pulseFall',
  'matchNet','tuneCap','loadCap','throttle','pumpSpeed',
  'targetRate','uniformityTarget','edgeRing','centerFast','facetAngle',
  'heFlow','processMode','addStep','removeStep','loadRecipe','saveRecipe',
  'tooltipsEnabled','highDPI','showStats','headerBG'
];
for(const id of reservedControlIds){
  const el=document.getElementById(id);
  if(!el)continue;
  el.disabled=true;
  el.title='RESERVED — no implemented effect; see docs/CONTROL-AUDIT.md';
  el.setAttribute('aria-label',(el.getAttribute('aria-label')||id)+' (reserved, not implemented)');
  const paired=document.getElementById(id+'R');
  if(paired){paired.disabled=true;paired.title=el.title;}
  const parent=el.closest('.param');
  if(parent)for(const b of parent.querySelectorAll('button[data-target]')){
    b.disabled=true;b.title=el.title;
  }
}
for(const el of document.querySelectorAll('[data-panel-global-lock],[data-submenu-lock]')){
  el.disabled=true;el.title='RESERVED — preset locks not implemented';
}
for(const id of ['oes704','oes777','oes440','interfero','laserRefl','meanE','maxE','druyvesteyn']){
  document.getElementById(id)?.setAttribute('title','UNSUPPORTED — no endpoint sensor is simulated');
}
for(const readout of document.querySelectorAll('input[readonly]')){
  const paired=document.getElementById(readout.id+'R');
  if(paired){paired.disabled=true;paired.title='Read-only derived or reserved value';}
}
for(const panel of ['process','physics','perf']){
  for(const action of ['load','save','delete']){
    const button=document.querySelector('[data-panel-'+action+'="'+panel+'"]');
    if(button){button.disabled=true;button.title='RESERVED — panel preset has no implemented effect';}
  }
}
for(const group of ['process','physics','perf']){
  const select=document.getElementById('preset-'+group);
  if(!select)continue;
  select.disabled=true;
  select.title='RESERVED — no implemented panel preset behaviour';
  for(const option of select.options)if(option.value!=='Default'){
    option.disabled=true;option.title='RESERVED — no implemented preset behaviour';
  }
}
for(const option of document.getElementById('preset-rf').options){
  if(['Pulsed','Dual freq','Deposition'].includes(option.value)){
    option.disabled=true;option.title='RESERVED — RF kinetics not implemented';
  }
}
for(const option of document.getElementById('gasRecipe').options){
  if(['sio2','sin','pr_strip','clean'].includes(option.value))
    option.textContent+=' · VISUAL ONLY';
}
/* @include src/teaching/ui.js */
initTeachingUI();
initPhysicalReferenceUI();
initTeachingRecovery();
syncUIFromSim();
syncVisualUI();
resizeView();
updateUI();
performance.mark('chamber-preview-ready');
window.addEventListener('resize', resizeView);
syncProcessVisibility();
requestAnimationFrame(timestamp => {
  renderLoop(timestamp);
  // Yield the first paint before asking the browser to wake its GPU process.
  setTimeout(startGPU, 0);
});
