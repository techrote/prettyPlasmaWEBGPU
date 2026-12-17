// A second, deliberately small host for the existing optical graph.
// It loads no chamber geometry, process kernel, application UI or model state.
// XenoField, PlasmaProfile and the capture helper are the canonical shared code.
const OpticalFixtureHost = (() => {
  const SCENE = `
struct View { vp:mat4x4f, eye:vec4f, right:vec4f, up:vec4f, forward:vec4f };
@group(0) @binding(0) var<uniform> view:View;
@group(0) @binding(1) var mask:texture_2d<f32>;
@group(0) @binding(2) var samp:sampler;
struct Point { @builtin(position) clip:vec4f, @location(0) world:vec3f, @location(1) uv:vec2f };
@vertex fn quad(@builtin(vertex_index) i:u32)->Point {
  let p=vec2f(f32((i<<1u)&2u),f32(i&2u));let xy=p*2.0-1.0;
  let world=vec3f(xy*view.up.w*view.eye.z*vec2f(view.right.w,1.0),0.0);
  return Point(view.vp*vec4f(world,1.0),world,vec2f(p.x,1.0-p.y));
}
struct Scene { @location(0) radiance:vec4f, @location(1) semantics:vec4f };
@fragment fn scene(p:Point)->Scene {
  let routed=textureSampleLevel(mask,samp,p.uv,0.0).b;
  let color=vec3f(.12+p.uv.x*1.6,.08+p.uv.y*.8,.2+(1.0-p.uv.x)*.7)*(.4+.6*routed);
  let surface=select(.25,1.0,p.uv.x>.5);
  return Scene(vec4f(color,1.0),vec4f(surface,p.uv.y,1.0-p.uv.y,.35));
}
struct Aux { @location(0) distance:f32, @location(1) normalEnergy:vec4f };
@fragment fn auxiliary(p:Point)->Aux { return Aux(length(p.world-view.eye.xyz),vec4f(0.0,0.0,1.0,.6)); }
`;
  const DISPLAY = `
@group(0) @binding(0) var source:texture_2d<f32>;
struct Point { @builtin(position) clip:vec4f, @location(0) uv:vec2f };
@vertex fn quad(@builtin(vertex_index) i:u32)->Point {
  let p=vec2f(f32((i<<1u)&2u),f32(i&2u));return Point(vec4f(p*2.0-1.0,0.0,1.0),vec2f(p.x,1.0-p.y));
}
@fragment fn display(p:Point)->@location(0) vec4f {
  let size=textureDimensions(source);let xy=clamp(vec2i(p.uv*vec2f(size)),vec2i(0),vec2i(size)-1);
  let rgb=max(vec3f(0.0),textureLoad(source,xy,0).rgb);
  return vec4f(pow(rgb/(1.0+rgb),vec3f(1.0/2.2)),1.0);
}
`;
  return class OpticalFixtureHost {
    constructor(device,canvas,format='rgba8unorm') {
      if(!['rgba8unorm','bgra8unorm'].includes(format))throw Error('Unsupported fixture presentation format');
      this.device=device;this.canvas=canvas;this.format=format;
      this.uniforms=new Float32Array(176);this.frames=0;this.sampleCount=1;
      this.camera={orbit:4};this.ownedResources=new Map();this.pending=new Set();this.readbacks=new Set();
      this.warnings=[];this.disposed=false;this.ready=false;this.sceneGroupRebuilds=0;
      this.cssWidth=128;this.cssHeight=96;
      this.settings={...XenoField.DEFAULTS,sceneMode:'field',msaa:'1',ssaaArea:'1',renderScale:1,
        textureBudgetMB:64,maxRenderMP:1,paused:true,depthEnabled:true,depthNear:1,depthFar:8,
        depthAmount:.15,depthPyramidEnabled:true,depthPyramidLevels:4,temporalEnabled:true,temporalSamples:'4',
        maskEnabled:true,maskSourceA:'chamber-wall',maskSourceB:'silicon-wafer',maskSourceMix:0,
        maskSoftness:1,positiveEnabled:true,positiveThreshold:.7,positiveAmount:.15,bloomResolution:'2',
        volumeEnabled:false,volumeResolution:'16',volumeSteps:'4',volumeRenderScale:'4',volumeLightSteps:1,
        volumeSource:'perlin',volumeSourceB:'perlin',volumeSpace:'world-box',volumeSize:8,volumeRange:10,
        volumeOffsetX:0,volumeOffsetY:0,volumeOffsetZ:0,volumeDensity:.2,
        procCloudEnabled:false,procCloudCacheRes:16,procCloudRenderScale:4,procCloudRaySteps:4,procCloudLightSteps:1,
        procCloudCenterX:0,procCloudCenterY:0,procCloudCenterZ:0,procCloudSizeX:8,procCloudSizeY:8,procCloudSizeZ:8};
    }
    own(resource,owner=null) {
      if(this.disposed){PlasmaProfile.destroy(resource);throw Error('Fixture host disposed');}
      this.ownedResources.set(resource,owner);
    }
    retire(resources) {
      const changed=new Set();
      for(const resource of resources)if(resource&&!this.pending.has(resource)){
        const owner=this.ownedResources.get(resource);if(owner?.invalidateBindings)changed.add(owner);
        PlasmaProfile.retire(resource);this.pending.add(resource);
      }
      for(const owner of changed)owner.invalidateBindings();
      if(this.disposed)this.flushRetired();
    }
    releaseOwner(owner) {this.retire([...this.ownedResources].filter(([,group])=>group===owner).map(([resource])=>resource));}
    flushRetired() {
      for(const resource of this.pending){this.ownedResources.delete(resource);PlasmaProfile.destroy(resource);}
      this.pending.clear();
    }
    onError(message) {this.warnings.push(message);}
    gpuTimestampWrites(label) {return PlasmaProfile.writes(this.device,label);}
    texture(label,format,width,height,usage) {return PlasmaProfile.allocate(this.device,'texture',{label,format,size:[width,height],usage},this);}
    async init(signal={aborted:false}) {
      let complete=false;
      try{
        if(signal.aborted||this.disposed)return false;
        const d=this.device,stage=GPUShaderStage,copy=GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST;
        this.context=this.canvas.getContext('webgpu');if(!this.context)throw Error('Fixture WebGPU context unavailable');
        this.context.configure({device:d,format:this.format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC,alphaMode:'opaque'});
        this.uniformBuffer=PlasmaProfile.allocate(d,'buffer',{label:'fixture camera',size:this.uniforms.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST},this);
        this.sceneLayout=d.createBindGroupLayout({entries:[{binding:0,visibility:stage.VERTEX|stage.FRAGMENT,buffer:{type:'uniform'}},
          {binding:1,visibility:stage.FRAGMENT,texture:{}},{binding:2,visibility:stage.FRAGMENT,sampler:{}}]});
        this.sampler=d.createSampler({magFilter:'linear',minFilter:'linear'});
        this.white=this.texture('fixture neutral mask','rgba8unorm',1,1,copy);
        this.detail=this.texture('fixture detail atlas','rgba16float',1,1,copy);
        this.plasmaEnvironment=this.texture('fixture environment','rgba16float',1,1,copy);
        this.lutTexture=this.texture('fixture LUT','rgba8unorm',256,1,copy);
        d.queue.writeTexture({texture:this.white},new Uint8Array([255,255,255,255]),{bytesPerRow:4},[1,1]);
        for(const texture of [this.detail,this.plasmaEnvironment])d.queue.writeTexture({texture},new Uint16Array([0x3800,0x3800,0x3800,0x3c00]),{bytesPerRow:8},[1,1]);
        const lut=new Uint8Array(1024);for(let i=0;i<256;i++)lut.set([i,255-i,128,255],i*4);
        d.queue.writeTexture({texture:this.lutTexture},lut,{bytesPerRow:1024},[256,1]);
        // The current XenoVolume shader binds spectral storage even for perlin.
        // A valid neutral input fulfils that interface without an ocean simulation.
        this.spectral=PlasmaProfile.allocate(d,'buffer',{label:'fixture neutral spectral input',size:32,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST},this);
        this.ocean={cascades:[{state:this.spectral}]};
        const module=d.createShaderModule({label:'independent planar host',code:SCENE});
        const layout=d.createPipelineLayout({bindGroupLayouts:[this.sceneLayout]});
        const pipeline=(entry,targets)=>d.createRenderPipelineAsync({label:'fixture '+entry,layout,vertex:{module,entryPoint:'quad'},
          fragment:{module,entryPoint:entry,targets:targets.map(format=>({format}))},depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less-equal'}});
        const display=d.createShaderModule({label:'independent host display',code:DISPLAY});
        [this.scenePipeline,this.auxPipeline,this.displayPipeline]=await Promise.all([
          pipeline('scene',['rgba16float','rgba8unorm']),pipeline('auxiliary',['r32float','rgba16float']),
          d.createRenderPipelineAsync({label:'fixture presentation',layout:'auto',vertex:{module:display,entryPoint:'quad'},fragment:{module:display,entryPoint:'display',targets:[{format:this.format}]}})
        ]);
        if(signal.aborted||this.disposed)return false;
        this.rebuildSceneGroup();
        this.graph=this.kinetic=new XenoField.KineticCompositorGPU(this);
        await this.graph.init(signal);
        if(signal.aborted||this.disposed)return false;
        this.ready=complete=true;return true;
      }finally{if(!complete)this.dispose();}
    }
    rebuildSceneGroup() {
      if(this.disposed||!this.uniformBuffer||!this.white)return;
      this.sceneGroup=this.device.createBindGroup({layout:this.sceneLayout,entries:[
        {binding:0,resource:{buffer:this.uniformBuffer}},{binding:1,resource:(this.graph?.preMask||this.white).createView()},{binding:2,resource:this.sampler}]});
      this.sceneGroupRebuilds++;
    }
    resize(width,height) {
      if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>1024||height>1024)throw Error('Fixture size outside bounded domain');
      this.cssWidth=width;this.cssHeight=height;
    }
    prepareTargets(s) {
      if(s.msaa!=='1')throw Error('Fixture explicitly supports single-sample geometry only');
      const plan=XenoField.planRenderSize(s,this.cssWidth,this.cssHeight,1,this.device.limits);
      if(plan.signature===this.plan?.signature)return;
      this.plan=plan;this.retire([this.hdr,this.chamberLayers,this.depth]);
      this.width=plan.width;this.height=plan.height;this.outputWidth=this.canvas.width=plan.outputWidth;this.outputHeight=this.canvas.height=plan.outputHeight;
      const usage=GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST;
      this.hdr=this.texture('fixture HDR','rgba16float',this.width,this.height,usage);
      this.chamberLayers=this.texture('fixture semantic channels','rgba8unorm',this.width,this.height,usage);
      this.depth=this.texture('fixture occlusion','depth24plus',this.width,this.height,GPUTextureUsage.RENDER_ATTACHMENT);
    }
    drawOpaque(pass,auxiliary) {
      pass.setPipeline(auxiliary?this.auxPipeline:this.scenePipeline);pass.setBindGroup(0,this.sceneGroup);PlasmaProfile.draw(pass,3);
    }
    draw(overrides={},dt=0,kind='frame',capture=false) {
      if(this.disposed||!this.ready)throw Error('Fixture host unavailable');
      const d=this.device,s={...this.settings,...overrides};this.prepareTargets(s);
      const eye=[0,0,4],forward=[0,0,-1],aspect=this.width/this.height,basis=XenoField.cameraMatrix(eye,forward,aspect,.1,4000,.83);
      this.uniforms.set(basis.matrix,0);this.uniforms.set([...eye,0,...basis.right,aspect,...basis.up,basis.tan,...forward,3],16);
      this.uniforms.set([-.41,.85,.33],136);d.queue.writeBuffer(this.uniformBuffer,0,this.uniforms);
      let readback;
      try{
        this.graph.prepare(s,dt);
        const encoder=PlasmaProfile.encoder(d,{label:'independent optical host'},kind);
        this.graph.beforeScene(encoder,s);
        const scene=PlasmaProfile.beginPass(encoder,'render',{label:'fixture HDR scene',colorAttachments:[this.hdr,this.chamberLayers].map(texture=>({view:texture.createView(),loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:0}})),depthStencilAttachment:{view:this.depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}});
        this.drawOpaque(scene,false);scene.end();
        const result=this.graph.afterScene(encoder,s),target=this.context.getCurrentTexture();
        const group=d.createBindGroup({layout:this.displayPipeline.getBindGroupLayout(0),entries:[{binding:0,resource:result.createView()}]});
        const display=PlasmaProfile.beginPass(encoder,'render',{label:'fixture presentation',colorAttachments:[{view:target.createView(),loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});
        display.setPipeline(this.displayPipeline);display.setBindGroup(0,group);PlasmaProfile.draw(display,3);display.end();
        if(capture)readback=encodeGPUCanvasReadback(d,encoder,target,this.format,false,this.readbacks);
        PlasmaProfile.submit(d,encoder);this.flushRetired();this.frames++;
        return capture?readback.read():result;
      }catch(error){readback?.discard();PlasmaProfile.cancel();throw error;}
    }
    dispose() {
      if(this.disposed)return;this.disposed=true;this.ready=false;
      for(const readback of [...this.readbacks])readback.discard();
      this.graph?.dispose();this.retire([...this.ownedResources.keys()]);this.flushRetired();this.context?.unconfigure();
      this.sceneGroup=null;this.graph=this.kinetic=null;
    }
  };
})();
