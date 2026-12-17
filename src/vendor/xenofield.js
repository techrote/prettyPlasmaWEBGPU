
/* XenoField 4.4b, techrote/XenoField @ e6bdf5e741a69976be81066329cecda4cd6e20f6
   https://github.com/techrote/XenoField
   Bundled for offline file:// use. SceneAux draws the reactor meshes; the volume and cloud
   passes confine emission to the vessel. Temporal buffers use the V4.4b parameter size.
# Third-party notices

## jeantimex/procedural-clouds

Portions of the procedural-cloud architecture, density-stage semantics and control vocabulary are derived from/reimplemented with reference to `jeantimex/procedural-clouds`.

MIT License

Copyright (c) 2026 Su

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## joshbrew/webgpu_realtime_clouds

Studied as an architectural reference for a directly compositable cloud renderer with a host-controlled world-space cloud box. No vendored dependency is required at runtime.

MIT License

Copyright (c) 2025 Joshua Brewster (Bubba Skrimp)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

*/
var XenoField = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // chamber-library.js
  var chamber_library_exports = {};
  __export(chamber_library_exports, {
    CHOICES: () => CHOICES,
    DEFAULTS: () => DEFAULTS,
    KINETIC_DEMOS: () => KINETIC_DEMOS,
    KINETIC_GROUP_KEYS: () => KINETIC_GROUP_KEYS,
    KINETIC_INTEGER_KEYS: () => KINETIC_INTEGER_KEYS,
    KINETIC_PARAMETERS: () => KINETIC_PARAMETERS,
    KineticCompositorGPU: () => KineticCompositorGPU,
    OceanSimulation: () => OceanSimulation,
    PARAMETERS: () => PARAMETERS,
    SKYSYNTH_GPU: () => SKYSYNTH_GPU,
    cameraMatrix: () => cameraMatrix,
    detailAtlas: () => detailAtlas,
    frameJitter: () => frameJitter,
    jitterMatrix: () => jitterMatrix,
    planRenderSize: () => planRenderSize,
    samplerDescriptor: () => samplerDescriptor
  });

  // src/render/kinetic/gpu-utils.js
  async function safePipeline(device, label, code2, entry = "main", targets = ["rgba16float"], layout = "auto", compute = false) {
    device.pushErrorScope("validation");
    let pending;
    try {
      if (typeof layout === "function") layout = layout();
      const module = device.createShaderModule({ label, code: code2 });
      pending = compute ? device.createComputePipelineAsync({ label, layout, compute: { module, entryPoint: entry } }) : device.createRenderPipelineAsync({ label, layout, vertex: { module, entryPoint: "quad" }, fragment: { module, entryPoint: entry, targets: targets.map((format) => ({ format })) }, primitive: { topology: "triangle-list" } });
    } catch (error2) {
      await device.popErrorScope();
      throw error2;
    }
    const [pipeline, error] = await Promise.all([pending, device.popErrorScope()]);
    if (error) throw new Error(`${label}: ${error.message}`);
    return pipeline;
  }
  function texture(owner, label, w, h, format = "rgba16float", extra = 0) {
    return PlasmaProfile.allocate(owner.device || owner.d,'texture',{ label, size: [w, h], format, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST | extra },owner);
  }
  function renderPass(encoder, pipeline, group, targets, label, timing, clear) {
    const desc = { label, colorAttachments: targets.map((t) => ({ view: t.createView ? t.createView() : t, loadOp: "clear", storeOp: "store", clearValue: clear || { r: 0, g: 0, b: 0, a: 0 } })) };
    const tw = timing?.(label);
    if (tw) desc.timestampWrites = tw;
    const p = PlasmaProfile.beginPass(encoder,'render',desc);
    p.setPipeline(pipeline);
    p.setBindGroup(0, group);
    PlasmaProfile.draw(p,3);
    p.end();
  }
  function computePass(encoder, pipeline, group, dimension, label, timing) {
    const desc = { label };
    const tw = timing?.(label);
    if (tw) desc.timestampWrites = tw;
    const p = PlasmaProfile.beginPass(encoder,'compute',desc);
    p.setPipeline(pipeline);
    p.setBindGroup(0, group);
    PlasmaProfile.dispatch(p,Math.ceil(dimension / 4), Math.ceil(dimension / 4), Math.ceil(dimension / 4));
    p.end();
  }

  // src/render/kinetic/scene-aux.js
  var DEPTH_REDUCE = (
    /*wgsl*/
    `
@group(0) @binding(0) var src:texture_2d<f32>;
struct Q{@builtin(position) pos:vec4f};
@vertex fn quad(@builtin(vertex_index) i:u32)->Q{var o:Q;o.pos=vec4f(vec2f(f32((i<<1u)&2u),f32(i&2u))*2.0-1.0,0.0,1.0);return o;}
@fragment fn main(v:Q)->@location(0) f32{let dims=vec2i(textureDimensions(src));let dst=max(vec2i(1),dims/2);let begin=vec2i(floor(floor(v.pos.xy)*vec2f(dims)/vec2f(dst)));let end=vec2i(ceil((floor(v.pos.xy)+1.0)*vec2f(dims)/vec2f(dst)));var d=1e20;for(var y=0;y<3;y++){for(var x=0;x<3;x++){let p=begin+vec2i(x,y);if(all(p<end)){d=min(d,textureLoad(src,min(p,dims-1),0).r);}}}return d;}
`
  );
  var SceneAuxGPU = class {
    constructor(renderer, owner=renderer) {
      this.r = renderer;
      this.owner = owner;
      this.d = renderer.device;
      this.ready = false;
      this.targets = [];
    }
    async init() {
      const d = this.d, r = this.r;
      try {
        const l = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "unfilterable-float" } }] });
        this.reduce = await safePipeline(d, "linear depth minimum pyramid", DEPTH_REDUCE, "main", ["r32float"], d.createPipelineLayout({ bindGroupLayouts: [l] }));
      } catch (e) {
        r.onError(`Depth pyramid disabled; full-resolution depth retained: ${e.message}`);
      }
      this.ready = true;
    }
    ensure(w, h, s) {
      const mips = Math.min(s.depthPyramidLevels, Math.floor(Math.log2(Math.max(w, h))) + 1), sig = `${w}:${h}:${mips}`;
      if (this.signature === sig) return;
      this.disposeTargets();
      this.signature = sig;
      this.width = w;
      this.height = h;
      this.mipCount = mips;
      this.depth = texture(this.owner, "SceneAux linear ray depth", w, h, "r32float");
      this.surface = texture(this.owner, "SceneAux world normal + energy", w, h);
      this.z = texture(this.owner, "SceneAux single-sample z", w, h, "depth24plus");
      this.targets = [this.depth, this.surface, this.z];
      this.pyramid = PlasmaProfile.allocate(this.d,'texture',{ label: "linear min-depth pyramid", size: [w, h], format: "r32float", mipLevelCount: mips, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST },this.owner);
      this.targets.push(this.pyramid);
      this.reductions = [];
      if (this.reduce) for (let i = 1; i < mips; i++) {
        const view = this.pyramid.createView({ baseMipLevel: i - 1, mipLevelCount: 1 }), out = this.pyramid.createView({ baseMipLevel: i, mipLevelCount: 1 });
        this.reductions.push({ out, group: this.d.createBindGroup({ layout: this.reduce.getBindGroupLayout(0), entries: [{ binding: 0, resource: view }] }) });
      }
    }
    encode(encoder, s, timing) {
      const r = this.r, far = Math.max(4e3, s.drawDistance * 1.8), desc = { label: "SceneAux", colorAttachments: [{ view: this.depth.createView(), loadOp: "clear", storeOp: "store", clearValue: { r: far, g: 0, b: 0, a: 0 } }, { view: this.surface.createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 0 } }], depthStencilAttachment: { view: this.z.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "discard" } };
      const tw = timing("SceneAux");
      if (tw) desc.timestampWrites = tw;
      const p = PlasmaProfile.beginPass(encoder,'render',desc);
      r.drawOpaque(p, true);
      p.end();
    }
    encodePyramid(encoder, timing, enabled) {
      encoder.copyTextureToTexture({ texture: this.depth }, { texture: this.pyramid }, [this.width, this.height]);
      if (!enabled || !this.reduce) return;
      for (const q of this.reductions) renderPass(encoder, this.reduce, q.group, [q.out], "Depth Pyramid", timing);
    }
    disposeTargets() {
      this.r.retire(this.targets);
      this.targets = [];
      this.signature = null;
    }
    dispose() {
      this.disposeTargets();
      this.ready = false;
    }
  };

  // src/render/shaders.js
  var STRUCTS = (
    /*wgsl*/
    `
struct Globals {
 vp:mat4x4f,
 cameraTime:vec4f, rightAspect:vec4f, upTan:vec4f, forwardMode:vec4f,
 env:vec4f, liquid:vec4f, fresnel:vec4f, pattern:vec4f, foam:vec4f,
 body:vec4f, foamTint:vec4f, distance:vec4f, clouds:vec4f, mixer:vec4f,
 noixture:vec4f, noixtureTint:vec4f, blendModes:vec4f,
 maskSources:vec4f, maskAdjust:vec4f, maskExtra:vec4f, maskMotion:vec4f,
 render:vec4f, finish:vec4f, cascade0:vec4f, cascade1:vec4f, cascade2:vec4f, extras:vec4f,
 ambientLight:vec4f, emissiveLight:vec4f, spotLight:vec4f, spotParams:vec4f,
 projection0:vec4f, projectionScale:vec4f, projectionRotation:vec4f, projectionOffset:vec4f,
 projectionOrigin:vec4f, projectionLayers:vec4f, projectionExtra:vec4f, projectionMisc:vec4f, quality:vec4f
};
@group(0) @binding(0) var<uniform> u:Globals;
fn sat(v:f32)->f32{return clamp(v,0.0,1.0);}
fn safeDiv(a:vec3f,b:vec3f)->vec3f{return a/max(abs(b),vec3f(1e-5))*sign(b+vec3f(1e-8));}
fn luma(c:vec3f)->f32{return dot(c,vec3f(.2126,.7152,.0722));}
struct QuadOut { @builtin(position) position:vec4f, @location(0) uv:vec2f };
@vertex fn quad(@builtin(vertex_index) i:u32)->QuadOut {
 let p=vec2f(f32((i<<1u)&2u),f32(i&2u));var o:QuadOut;
 o.position=vec4f(p*2.0-1.0,0.999999,1.0);o.uv=vec2f(p.x,1.0-p.y);return o;
}
`
  );
  var SCENE = STRUCTS + /*wgsl*/
  `
@group(0) @binding(1) var envSampler:sampler;
@group(0) @binding(2) var plasmaTexture:texture_2d<f32>;
@group(0) @binding(3) var detailTexture:texture_2d<f32>;
@group(0) @binding(4) var detailSampler:sampler;
@group(0) @binding(5) var hdriTexture:texture_2d<f32>;
@group(0) @binding(6) var kineticMaskTexture:texture_2d<f32>;
var<private> kineticScreenUV:vec2f;
// Native AF uses derivatives; manual32 is confined to selected 2D surface-detail lookups.
fn surfaceDetail(uv:vec2f)->vec4f {
 let dx=dpdx(uv);let dy=dpdy(uv);let dims=vec2f(textureDimensions(detailTexture));
 if(u.quality.z>.5){let lx=length(dx*dims);let ly=length(dy*dims);let major=select(dy,dx,lx>=ly);let lod=clamp(log2(max(1.0,min(lx,ly))),0.0,f32(textureNumLevels(detailTexture)-1u));var c=vec4f(0.0);for(var i=0;i<32;i++){c+=textureSampleLevel(detailTexture,detailSampler,uv+major*((f32(i)+.5)/32.0-.5),lod);}return c/32.0;}
 if(u.quality.w>.5){return textureSampleLevel(detailTexture,detailSampler,uv,0.0);}
 return textureSampleGrad(detailTexture,detailSampler,uv,dx,dy);
}
fn ray(uv:vec2f)->vec3f {let p=(uv-u.quality.xy/u.render.xy)*2.0-1.0;return normalize(u.forwardMode.xyz+u.rightAspect.xyz*p.x*u.rightAspect.w*u.upTan.w-u.upTan.xyz*p.y*u.upTan.w);}
fn envUV(d:vec3f)->vec2f {
 let r=vec3f(d.x*u.env.x-d.z*u.env.y,d.y,d.x*u.env.y+d.z*u.env.x);
 return vec2f(atan2(r.z,r.x)*0.159154943+0.5,acos(clamp(r.y,-1.0,1.0))*0.318309886);
}
fn rawPlasma(uv:vec2f,lod:f32)->vec3f{let level=clamp(lod+u.env.w,0.0,f32(textureNumLevels(plasmaTexture)-1u));return textureSampleLevel(plasmaTexture,envSampler,uv,level).rgb*u.env.z;}
fn rawHdri(uv:vec2f,lod:f32)->vec3f{let level=clamp(lod+u.env.w,0.0,f32(textureNumLevels(hdriTexture)-1u));return textureSampleLevel(hdriTexture,envSampler,uv,level).rgb*u.env.z;}
fn rawCrossfade(uv:vec2f,lod:f32)->vec3f{return mix(rawPlasma(uv,lod),rawHdri(uv,lod),sat(u.mixer.x));}

fn hash12(p:vec2f)->f32{let p3=fract(vec3f(p.xyx)*.1031);let q=p3+dot(p3,p3.yzx+33.33);return fract((q.x+q.y)*q.z);}
fn blendScreen(b:vec3f,s:vec3f)->vec3f{return 1.0-(1.0-b)*(1.0-s);}
fn blendOverlayCore(b:vec3f,s:vec3f)->vec3f{
 return vec3f(
  select(2.0*b.x*s.x,1.0-2.0*(1.0-b.x)*(1.0-s.x),b.x>.5),
  select(2.0*b.y*s.y,1.0-2.0*(1.0-b.y)*(1.0-s.y),b.y>.5),
  select(2.0*b.z*s.z,1.0-2.0*(1.0-b.z)*(1.0-s.z),b.z>.5));
}
fn blendHardLightCore(b:vec3f,s:vec3f)->vec3f{
 return vec3f(
  select(2.0*b.x*s.x,1.0-2.0*(1.0-b.x)*(1.0-s.x),s.x>.5),
  select(2.0*b.y*s.y,1.0-2.0*(1.0-b.y)*(1.0-s.y),s.y>.5),
  select(2.0*b.z*s.z,1.0-2.0*(1.0-b.z)*(1.0-s.z),s.z>.5));
}
fn softComponent(b:f32,s:f32)->f32{
 if(s<=.5){return b-(1.0-2.0*s)*b*(1.0-b);}var d=sqrt(max(b,0.0));if(b<=.25){d=((16.0*b-12.0)*b+4.0)*b;}return b+(2.0*s-1.0)*(d-b);
}
fn blendSoftLightCore(b:vec3f,s:vec3f)->vec3f{return vec3f(softComponent(b.x,s.x),softComponent(b.y,s.y),softComponent(b.z,s.z));}
fn dodgeCore(b:vec3f,s:vec3f)->vec3f{return min(vec3f(1.0),safeDiv(b,max(vec3f(1e-5),vec3f(1.0)-s)));}
fn burnCore(b:vec3f,s:vec3f)->vec3f{return max(vec3f(0.0),vec3f(1.0)-safeDiv(vec3f(1.0)-b,max(s,vec3f(1e-5))));}
fn vividCore(b:vec3f,s:vec3f)->vec3f{
 let lo=burnCore(b,clamp(s*2.0,vec3f(0.0),vec3f(1.0)));let hi=dodgeCore(b,clamp((s-.5)*2.0,vec3f(0.0),vec3f(1.0)));
 return vec3f(select(lo.x,hi.x,s.x>.5),select(lo.y,hi.y,s.y>.5),select(lo.z,hi.z,s.z>.5));
}
fn pinCore(b:vec3f,s:vec3f)->vec3f{
 let lo=min(b,s*2.0);let hi=max(b,(s-.5)*2.0);
 return vec3f(select(lo.x,hi.x,s.x>.5),select(lo.y,hi.y,s.y>.5),select(lo.z,hi.z,s.z>.5));
}
fn clipColor(c0:vec3f)->vec3f{
 var c=c0;let ll=luma(c);let mn=min(c.x,min(c.y,c.z));let mx=max(c.x,max(c.y,c.z));
 if(mn<0.0){c=vec3f(ll)+(c-vec3f(ll))*ll/max(ll-mn,1e-5);}let mx2=max(c.x,max(c.y,c.z));if(mx2>1.0){c=vec3f(ll)+(c-vec3f(ll))*(1.0-ll)/max(mx2-ll,1e-5);}return c;
}
fn setLum(c:vec3f,ll:f32)->vec3f{return clipColor(c+vec3f(ll-luma(c)));}
fn rgbToHsv(c:vec3f)->vec3f{
 let mx=max(c.x,max(c.y,c.z));let mn=min(c.x,min(c.y,c.z));let d=mx-mn;var h=0.0;
 if(d>1e-6){if(mx==c.x){h=(c.y-c.z)/d;}else if(mx==c.y){h=2.0+(c.z-c.x)/d;}else{h=4.0+(c.x-c.y)/d;}h=fract(h/6.0);if(h<0.0){h=h+1.0;}}
 let ss=select(0.0,d/max(mx,1e-6),mx>1e-6);return vec3f(h,ss,mx);
}
fn hsvToRgb(hsv:vec3f)->vec3f{let p=abs(fract(hsv.xxx+vec3f(0.0,2.0/3.0,1.0/3.0))*6.0-3.0);return hsv.z*mix(vec3f(1.0),clamp(p-1.0,vec3f(0.0),vec3f(1.0)),hsv.y);}
fn cbrtPositive(x:f32)->f32{return pow(max(x,0.0),1.0/3.0);}
fn rgbToOklab(c0:vec3f)->vec3f{
 let c=max(c0,vec3f(0.0));let ll=.4122214708*c.x+.5363325363*c.y+.0514459929*c.z;let mm=.2119034982*c.x+.6806995451*c.y+.1073969566*c.z;let ss=.0883024619*c.x+.2817188376*c.y+.6299787005*c.z;
 let l1=cbrtPositive(ll);let m1=cbrtPositive(mm);let s1=cbrtPositive(ss);return vec3f(.2104542553*l1+.793617785*m1-.0040720468*s1,1.9779984951*l1-2.428592205*m1+.4505937099*s1,.0259040371*l1+.7827717662*m1-.808675766*s1);
}
fn oklabToRgb(lab:vec3f)->vec3f{
 let l1=lab.x+.3963377774*lab.y+.2158037573*lab.z;let m1=lab.x-.1055613458*lab.y-.0638541728*lab.z;let s1=lab.x-.0894841775*lab.y-1.291485548*lab.z;let ll=l1*l1*l1;let mm=m1*m1*m1;let ss=s1*s1*s1;
 return max(vec3f(4.0767416621*ll-3.3077115913*mm+.2309699292*ss,-1.2684380046*ll+2.6097574011*mm-.3413193965*ss,-.0041960863*ll-.7034186147*mm+1.707614701*ss),vec3f(0.0));
}
fn oklabComponentBlend(base:vec3f,source:vec3f,mode:f32)->vec3f{
 let b=rgbToOklab(base);let s=rgbToOklab(source);let bc=length(b.yz);let sc=length(s.yz);var bd=vec2f(1.0,0.0);var sd=vec2f(1.0,0.0);if(bc>1e-6){bd=b.yz/bc;}if(sc>1e-6){sd=s.yz/sc;}
 if(mode<30.5){return oklabToRgb(vec3f(b.x,sd.x*bc,sd.y*bc));}if(mode<31.5){return oklabToRgb(vec3f(b.x,bd.x*sc,bd.y*sc));}if(mode<32.5){return oklabToRgb(vec3f(b.x,s.y,s.z));}return oklabToRgb(vec3f(s.x,b.y,b.z));
}
fn blendResult(baseRaw:vec3f,sourceRaw:vec3f,mode:f32)->vec3f{
 let b=clamp(baseRaw,vec3f(0.0),vec3f(1.0));let s=clamp(sourceRaw,vec3f(0.0),vec3f(1.0));
 if(mode<.5){return sourceRaw;}if(mode<1.5){return sourceRaw;}
 if(mode<2.5){return max(baseRaw,sourceRaw);}if(mode<3.5){return select(baseRaw,sourceRaw,luma(sourceRaw)>luma(baseRaw));}
 if(mode<4.5){return blendScreen(b,s);}if(mode<5.5){return dodgeCore(b,s);}if(mode<6.5){return baseRaw+sourceRaw;}
 if(mode<7.5){return min(baseRaw,sourceRaw);}if(mode<8.5){return select(baseRaw,sourceRaw,luma(sourceRaw)<luma(baseRaw));}
 if(mode<9.5){return baseRaw*sourceRaw;}if(mode<10.5){return burnCore(b,s);}if(mode<11.5){return baseRaw+sourceRaw-vec3f(1.0);}
 if(mode<12.5){return blendOverlayCore(b,s);}if(mode<13.5){return blendSoftLightCore(b,s);}if(mode<14.5){return blendHardLightCore(b,s);}
 if(mode<15.5){return vividCore(b,s);}if(mode<16.5){return pinCore(b,s);}if(mode<17.5){return baseRaw+2.0*sourceRaw-vec3f(1.0);}if(mode<18.5){return step(vec3f(1.0),baseRaw+sourceRaw);}
 if(mode<19.5){return abs(baseRaw-sourceRaw);}if(mode<20.5){return vec3f(.5)-2.0*(baseRaw-vec3f(.5))*(sourceRaw-vec3f(.5));}
 if(mode<21.5){return baseRaw-sourceRaw;}if(mode<22.5){return baseRaw-sourceRaw+vec3f(.5);}if(mode<23.5){return baseRaw+sourceRaw-vec3f(.5);}if(mode<24.5){return safeDiv(baseRaw,sourceRaw);}
 if(mode<25.5){let hb=rgbToHsv(b);let hs=rgbToHsv(s);return hsvToRgb(vec3f(hs.x,hb.y,hb.z));}
 if(mode<26.5){let hb=rgbToHsv(b);let hs=rgbToHsv(s);return hsvToRgb(vec3f(hb.x,hs.y,hb.z));}
 if(mode<27.5){return setLum(s,luma(b));}
 if(mode<28.5){let hb=rgbToHsv(b);let hs=rgbToHsv(s);return hsvToRgb(vec3f(hb.x,hb.y,hs.z));}
 if(mode<32.5){return oklabComponentBlend(b,s,mode);}return setLum(b,luma(s));
}
fn applyBlend(base:vec3f,source:vec3f,opacity:f32,mode:f32,uv:vec2f)->vec3f{
 let a=sat(opacity);if(mode>.5&&mode<1.5){let r=hash12(uv*4096.0+vec2f(u.cameraTime.w*17.0,-u.cameraTime.w*11.0));return select(base,source,r<a);}let mixed=blendResult(base,source,mode);return mix(base,mixed,a);
}

fn noixtureSample(uv0:vec2f)->f32{
 let drift=u.cameraTime.w*u.noixture.w*.025;let uv=uv0*max(u.noixture.y,.001)*7.0+vec2f(drift,-drift*.71);let p=textureSampleLevel(detailTexture,detailSampler,uv*.61,0.0);let mode=floor(u.noixtureTint.w+.5);var n=p.r;if(mode>.5&&mode<1.5){n=p.g;}else if(mode>1.5&&mode<2.5){n=p.b;}else if(mode>2.5){n=sat(p.a*.52+p.g*.28+p.b*.20);}return sat((n-.5)*max(u.noixture.z,.01)+.5);
}
fn cloudMask(coord:vec2f)->vec2f{
 let t=u.cameraTime.w*u.clouds.z*.02;let uv=coord*max(u.clouds.y,.01)*.055+vec2f(t,-t*.73);let per=textureSampleLevel(detailTexture,detailSampler,uv*.47,0.0).r;let billow=textureSampleLevel(detailTexture,detailSampler,uv*.23+vec2f(.37,.11),0.0).g;let ridge=textureSampleLevel(detailTexture,detailSampler,uv*.81-vec2f(.19,.27),0.0).b;let wisps=textureSampleLevel(detailTexture,detailSampler,uv*1.53+vec2f(.13,-.21),0.0).a;let field=per*.28+billow*.34+ridge*.25+wisps*.13;let coverage=smoothstep(max(.18,.84-u.distance.w*.48),1.0,field+wisps*.1);return vec2f(coverage,sat(ridge*.62+wisps*.38));
}
fn maskSourceValue(code:f32,uv0:vec2f)->f32{
 let drift=u.cameraTime.w*u.maskMotion.y*.025;let uv=fract((uv0-.5)*max(u.maskMotion.x,.01)+.5+vec2f(drift,-drift*.67));
 if(code<.5){return 1.0;}if(code<1.5){return luma(rawPlasma(uv,0.0));}if(code<2.5){return luma(rawHdri(uv,0.0));}if(code<3.5){return luma(rawCrossfade(uv,0.0));}
 if(code<4.5){return noixtureSample(uv);}if(code<5.5){return cloudMask(uv*vec2f(8.0,5.0)).x;}
 let d=textureSampleLevel(detailTexture,detailSampler,uv*7.0,0.0);if(code<6.5){return d.r;}if(code<7.5){return d.g;}if(code<8.5){return d.b;}if(code<9.5){return d.a;}if(code<10.5){return uv.y;}return sat(1.0-length(uv-.5)*1.41421356);
}
fn maskValue(uv:vec2f)->f32{
 if(max(u.maskSources.x,u.maskSources.y)>=11.5){return textureSampleLevel(kineticMaskTexture,envSampler,clamp(kineticScreenUV,vec2f(0.0),vec2f(1.0)),0.0).r;}
 let a=maskSourceValue(u.maskSources.x,uv);let b=maskSourceValue(u.maskSources.y,uv);let m=sat(u.maskSources.z);let mode=u.maskSources.w;var x=mix(a,b,m);
 if(mode>.5&&mode<1.5){x=a*b;}else if(mode>1.5&&mode<2.5){x=1.0-(1.0-a)*(1.0-b);}else if(mode>2.5&&mode<3.5){x=a+b*m;}else if(mode>3.5&&mode<4.5){x=abs(a-b*m);}else if(mode>4.5&&mode<5.5){x=min(a,b);}else if(mode>5.5){x=max(a,b);}
 x=(x-.5)*u.maskAdjust.y+.5+u.maskAdjust.x;x=pow(max(x,0.0),1.0/max(u.maskAdjust.z,.05));if(u.maskExtra.x<.499){x=smoothstep(u.maskAdjust.w-u.maskExtra.x,u.maskAdjust.w+u.maskExtra.x,x);}x=sat(x);if(u.maskExtra.y>.5){x=1.0-x;}return x;
}
fn maskFor(bit:u32,uv:vec2f)->f32{let bits=u32(max(u.maskExtra.z,0.0)+.5);if((bits&bit)==0u){return 1.0;}return maskValue(uv);}

fn mixEnvironment(uv:vec2f,lod:f32)->vec3f{
 let a=rawPlasma(uv,lod);let b=rawHdri(uv,lod);if(u.mixer.z<.5){return mix(a,b,sat(u.mixer.x));}let opacity=sat(u.mixer.x)*maskFor(1u,uv);return applyBlend(a,b,opacity,u.blendModes.x,uv);
}
fn applyNoixture(base:vec3f,uv:vec2f)->vec3f{
 if(u.mixer.w<.5||u.noixture.x<=.0001){return base;}let n=noixtureSample(uv);let tint=mix(vec3f(n),u.noixtureTint.rgb*n,.72);let opacity=u.noixture.x*maskFor(2u,uv);return applyBlend(base,tint,opacity,u.blendModes.y,uv);
}
fn envSample(d:vec3f,lod:f32)->vec3f{let uv=envUV(d);return applyNoixture(mixEnvironment(uv,lod),uv);}
fn smoothSample(uv:vec2f)->vec3f{let dims=vec2f(textureDimensions(plasmaTexture));let p=uv*dims-.5;let f=fract(p);let ss=f*f*(3.0-2.0*f);let q=(floor(p)+ss+.5)/dims;return applyNoixture(mixEnvironment(q,0.0),uv);}
fn cubicSample(uv:vec2f)->vec3f{
 let dims=vec2f(textureDimensions(plasmaTexture));let p=uv*dims-.5;let f=fract(p);let om=1.0-f;let w0=om*om*om/6.0;let w1=(3.0*f*f*f-6.0*f*f+4.0)/6.0;let w2=(-3.0*f*f*f+3.0*f*f+3.0*f+1.0)/6.0;let w3=f*f*f/6.0;let g0=w0+w1;let g1=w2+w3;let h0=(floor(p)-1.0+w1/g0+.5)/dims;let h1=(floor(p)+1.0+w3/g1+.5)/dims;let a=mixEnvironment(h0,0.0);let b=mixEnvironment(vec2f(h1.x,h0.y),0.0);let c=mixEnvironment(vec2f(h0.x,h1.y),0.0);let d=mixEnvironment(h1,0.0);return applyNoixture(a*g0.x*g0.y+b*g1.x*g0.y+c*g0.x*g1.y+d*g1.x*g1.y,uv);
}
fn cloudLayer(base:vec3f,coord:vec2f,tint:vec3f,opacity:f32,maskUV:vec2f)->vec3f{let m=cloudMask(coord);let layer=tint*(.48+.82*m.y)*m.x;let alpha=m.x*opacity*u.clouds.x*maskFor(4u,maskUV);return applyBlend(base,layer,alpha,u.blendModes.z,maskUV);}
fn sky(d:vec3f)->vec3f{
 if(u.extras.w<.5){return vec3f(.003,.004,.008);}let uv=envUV(d);var base=vec3f(0.0);if(u.extras.y>1.5){base=cubicSample(uv);}else if(u.extras.y>.5){base=smoothSample(uv);}else{base=envSample(d,0.0);}let horizon=mix(1.6,.55,abs(d.y));let cloudCoord=vec2f(uv.x*8.0,uv.y*5.0+.2);let tint=mix(base,vec3f(1.0),.3)*horizon;return cloudLayer(base,cloudCoord,tint,.55,uv);
}
`;
  var SKY = SCENE + /*wgsl*/
  `
@fragment fn skyFragment(v:QuadOut)->@location(0) vec4f{kineticScreenUV=v.position.xy/u.render.xy;return vec4f(clamp(sky(ray(v.uv)),vec3f(0.0),vec3f(60000.0)),1.0);}
`;
  var LIQUID = SCENE + /*wgsl*/
  `
@group(1) @binding(0) var<storage,read> state0:array<vec4f>;
@group(1) @binding(1) var<storage,read> state1:array<vec4f>;
@group(1) @binding(2) var<storage,read> state2:array<vec4f>;
struct Sample{displacement:vec4f,normalFoam:vec4f};
fn sampleState(c:u32,idx:u32,component:u32)->vec4f{if(c==0u){return state0[idx*2u+component];}if(c==1u){return state1[idx*2u+component];}return state2[idx*2u+component];}
fn waveSample(p:vec2f,info:vec4f,c:u32)->Sample{let n=u32(info.x);let f=fract(p/info.y+.5)*info.x;let i=vec2u(floor(f));let j=(i+vec2u(1u))%vec2u(n);let t=fract(f);let ids=vec4u(i.y*n+i.x,i.y*n+j.x,j.y*n+i.x,j.y*n+j.x);var o:Sample;o.displacement=mix(mix(sampleState(c,ids.x,0u),sampleState(c,ids.y,0u),t.x),mix(sampleState(c,ids.z,0u),sampleState(c,ids.w,0u),t.x),t.y);o.normalFoam=mix(mix(sampleState(c,ids.x,1u),sampleState(c,ids.y,1u),t.x),mix(sampleState(c,ids.z,1u),sampleState(c,ids.w,1u),t.x),t.y);return o;}
struct MeshIn{@location(0) pos:vec3f,@location(1) uv:vec2f};struct MeshOut{@builtin(position) position:vec4f,@location(0) world:vec3f,@location(1) normal:vec3f,@location(2) foam:f32};
@vertex fn liquidVertex(v:MeshIn)->MeshOut{let planet=u.forwardMode.w>.5;var base=v.pos*u.distance.x*1.08;var n=vec3f(0.0,1.0,0.0);if(planet){base=v.pos*120.0;n=normalize(v.pos);}else{base=base+vec3f(floor(u.cameraTime.x/8.0)*8.0,0.0,floor(u.cameraTime.z/8.0)*8.0);}let a=waveSample(base.xz,u.cascade0,0u);let b=waveSample(base.xz,u.cascade1,1u);let c=waveSample(base.xz,u.cascade2,2u);let disp=a.displacement.xyz*u.cascade0.z+b.displacement.xyz*u.cascade1.z+c.displacement.xyz*u.cascade2.z;let slope=a.normalFoam.xz*u.cascade0.z+b.normalFoam.xz*u.cascade1.z+c.normalFoam.xz*u.cascade2.z;var world=base+disp;if(planet){world=base+n*disp.y;let tangent=normalize(cross(vec3f(.2,1.0,.1),n));let bitangent=cross(n,tangent);n=normalize(n+tangent*slope.x+bitangent*slope.y);}else{n=normalize(vec3f(slope.x,1.0,slope.y));}var o:MeshOut;o.position=u.vp*vec4f(world,1.0);o.world=world;o.normal=n;o.foam=max(a.normalFoam.w,max(b.normalFoam.w,c.normalFoam.w));return o;}
fn relief(p:vec2f)->f32{let v=surfaceDetail(p).rgb*2.0-1.0;let g=u.pattern.yzw;return dot(v,g)/max(1.0,g.x+g.y+g.z);}
fn fastFresnel(nov:f32)->f32{let q=1.0-sat(nov);let q2=q*q;let q5=q2*q2*q;return sat(mix(u.fresnel.x,u.fresnel.y,mix(q2,q5,u.fresnel.z)));}
@fragment fn liquidFragment(v:MeshOut)->@location(0) vec4f{kineticScreenUV=v.position.xy/u.render.xy;
 let eye=u.cameraTime.xyz-v.world;let dist=length(eye);let view=eye/max(dist,.0001);let planet=u.forwardMode.w>.5;if(!planet&&dist>=u.distance.x){discard;}
 let coord=v.world.xz*u.pattern.x*.07+vec2f(u.cameraTime.w*u.foam.z*.025,-u.cameraTime.w*u.foam.z*.018);let r=relief(coord);let epsilon=1.0/128.0;let gx=relief(coord+vec2f(epsilon,0.0))-r;let gz=relief(coord+vec2f(0.0,epsilon))-r;let detailFade=1.0-smoothstep(u.distance.x*.35,u.distance.x*.85,dist);var n=normalize(v.normal+vec3f(-gx,0.0,-gz)*u.liquid.w*12.0*detailFade);let nov=dot(n,view);if(nov<0.0){n=-n;}
 let reflectedDir=reflect(-view,n);let reflection=envSample(reflectedDir,u.liquid.x*u.extras.x);let f=fastFresnel(abs(nov));let ridge=smoothstep(-.08,.5,r);let trough=smoothstep(.05,.55,-r);var color=u.body.rgb*u.liquid.z*(.65+.35*ridge)*(1.0-trough*.55);color=color*(1.0-f)+reflection*f*u.liquid.y;color=color+reflection*ridge*ridge*u.fresnel.w*.3;
 let rawFoam=smoothstep(.28,.84,v.foam);let breakup=textureSampleLevel(detailTexture,detailSampler,coord*2.17,0.0).a;let lace=textureSampleLevel(detailTexture,detailSampler,coord*4.11+vec2f(.17,-.09),0.0).g;let stream=textureSampleLevel(detailTexture,detailSampler,coord*vec2f(6.2,1.9)+vec2f(u.cameraTime.w*u.foam.z*.04,0.0),0.0).r;let streak=smoothstep(.36,.92,stream)*(.4+.6*u.body.w);let aeration=smoothstep(.05,.42,max(v.foam,ridge*.55+breakup*.32));let filament=rawFoam*smoothstep(.18,.85,mix(breakup,lace,u.foam.w*.5))*mix(.32,1.3,streak)*(.25+.75*ridge)*u.foam.x;let sheetFoam=sat(aeration*(.22+.78*breakup)*(.45+.55*u.foamTint.w));let microFoam=sat((ridge*.55+trough*.2)*u.foam.x*.35);let foamMask=sat(max(filament,max(sheetFoam,microFoam)));let foamColor=u.foamTint.rgb*u.foam.y*(.82+.35*lace)+reflection*.08*sheetFoam;let reflectionUV=envUV(reflectedDir);let foamOpacity=clamp(foamMask,0.0,.94)*maskFor(8u,reflectionUV);color=applyBlend(color,foamColor,foamOpacity,u.blendModes.w,reflectionUV);
 let ambient=u.ambientLight.rgb*u.ambientLight.a*(0.65+0.35*max(n.y,0.0));let spotDir=normalize(u.spotParams.xyz);let spotN=max(dot(n,spotDir),0.0);let spotPow=pow(spotN,mix(1.0,28.0,sat(u.spotParams.w)));let spot=u.spotLight.rgb*u.spotLight.a*spotPow*(0.2+0.8*f);let emissiveMask=sat(ridge*0.35+foamMask*0.75+sheetFoam*0.12);let emissive=u.emissiveLight.rgb*u.emissiveLight.a*emissiveMask;color=color+ambient*(u.body.rgb*0.45+vec3f(0.18))+spot+emissive;
 let cloudCoord=mix(v.world.xz,reflectedDir.xz*90.0,.28)+n.xz*18.0;color=cloudLayer(color,cloudCoord,mix(sky(vec3f(0.0,1.0,0.0)),vec3f(1.0),.18),.62*(.55+.45*f),reflectionUV);
 if(!planet){let fogStart=max(u.distance.x*.15,u.distance.x-u.distance.y);let fade=smoothstep(fogStart,u.distance.x*.96,dist);let seal=smoothstep(u.distance.x*.84,u.distance.x*.975,dist);let density=sat(fade*u.distance.z*(.7+.3*breakup));color=mix(color,sky(-view),max(seal,density));}
 return vec4f(clamp(color,vec3f(0.0),vec3f(60000.0)),1.0);
}
`;
  var MESH_SURFACE = SCENE + /*wgsl*/
  `
@group(1) @binding(0) var<storage,read> state0:array<vec4f>;
@group(1) @binding(1) var<storage,read> state1:array<vec4f>;
@group(1) @binding(2) var<storage,read> state2:array<vec4f>;
struct Sample{displacement:vec4f,normalFoam:vec4f};
fn sampleState(c:u32,idx:u32,component:u32)->vec4f{if(c==0u){return state0[idx*2u+component];}if(c==1u){return state1[idx*2u+component];}return state2[idx*2u+component];}
fn waveSample(p:vec2f,info:vec4f,c:u32)->Sample{let n=u32(info.x);let f=fract(p/info.y+.5)*info.x;let i=vec2u(floor(f));let j=(i+vec2u(1u))%vec2u(n);let t=fract(f);let ids=vec4u(i.y*n+i.x,i.y*n+j.x,j.y*n+i.x,j.y*n+j.x);var o:Sample;o.displacement=mix(mix(sampleState(c,ids.x,0u),sampleState(c,ids.y,0u),t.x),mix(sampleState(c,ids.z,0u),sampleState(c,ids.w,0u),t.x),t.y);o.normalFoam=mix(mix(sampleState(c,ids.x,1u),sampleState(c,ids.y,1u),t.x),mix(sampleState(c,ids.z,1u),sampleState(c,ids.w,1u),t.x),t.y);return o;}
fn rotX(p:vec3f,a:f32)->vec3f{let c=cos(a);let s=sin(a);return vec3f(p.x,p.y*c-p.z*s,p.y*s+p.z*c);}
fn rotY(p:vec3f,a:f32)->vec3f{let c=cos(a);let s=sin(a);return vec3f(p.x*c+p.z*s,p.y,-p.x*s+p.z*c);}
fn rotZ(p:vec3f,a:f32)->vec3f{let c=cos(a);let s=sin(a);return vec3f(p.x*c-p.y*s,p.x*s+p.y*c,p.z);}
fn transformP(p0:vec3f)->vec3f{var p=p0-u.projectionOrigin.xyz;p=rotX(p,u.projectionRotation.x);p=rotY(p,u.projectionRotation.y);p=rotZ(p,u.projectionRotation.z);p=p*u.projectionScale.xyz*.01+u.projectionOffset.xyz;let w=u.projectionOffset.w;if(w>0.0){p=p+sin(p.yzx*3.1+p.zxy*1.7+vec3f(u.cameraTime.w*.08))*w*.16;}return p;}
fn octEncode(n0:vec3f)->vec2f{var n=n0/(abs(n0.x)+abs(n0.y)+abs(n0.z)+1e-6);var e=n.xy;if(n.z<0.0){e=(vec2f(1.0)-abs(e.yx))*sign(e.xy+vec2f(1e-6));}return e*.5+.5;}
fn cubeMap(n:vec3f)->vec2f{let a=abs(n);var face=0.0;var q=vec2f(0.0);if(a.x>=a.y&&a.x>=a.z){q=vec2f(select(n.z,-n.z,n.x>0.0),n.y)/max(a.x,1e-5);face=select(1.0,0.0,n.x>0.0);}else if(a.y>=a.z){q=vec2f(n.x,select(-n.z,n.z,n.y>0.0))/max(a.y,1e-5);face=select(3.0,2.0,n.y>0.0);}else{q=vec2f(select(-n.x,n.x,n.z>0.0),n.y)/max(a.z,1e-5);face=select(5.0,4.0,n.z>0.0);}let row=floor(face/3.0);let cell=vec2f(face-row*3.0,row);return (cell+(q*.5+.5))/vec2f(3.0,2.0);}
fn dominantMap(p:vec3f,n:vec3f)->vec2f{let a=abs(n);if(a.x>=a.y&&a.x>=a.z){return p.yz;}if(a.y>=a.z){return p.xz;}return p.xy;}
fn tangentMap(p:vec3f,n:vec3f)->vec2f{let basisRef=select(vec3f(0,0,1),vec3f(0,1,0),abs(n.y)<.92);let t=normalize(cross(basisRef,n));let b=cross(n,t);return vec2f(dot(p,t),dot(p,b));}
fn projectorMap(p:vec3f)->vec2f{var d=p;d=rotX(d,-u.projectionRotation.x);d=rotY(d,-u.projectionRotation.y);d=rotZ(d,-u.projectionRotation.z);let z=max(abs(d.z),1e-3);let f=tan(max(.01,u.projectionExtra.x)*.5);return d.xy/(z*f)*.5+.5;}
fn mapping(code:f32,p0:vec3f,n0:vec3f,uv:vec2f)->vec2f{let p=transformP(p0);let n=normalize(n0);let c=i32(round(code));if(c==0){return p.xz;}if(c==1){return p.xy;}if(c==2){return p.yz;}if(c==3){return uv;}let d=normalize(p0-u.projectionOrigin.xyz+vec3f(1e-6));if(c==4){return vec2f(atan2(d.z,d.x)*.159154943+.5,acos(clamp(d.y,-1.0,1.0))*.318309886);}if(c==5){return vec2f(atan2(d.z,d.x)*.159154943+.5,(1.0-d.y)*.5);}if(c==6){return cubeMap(d);}if(c==7){return octEncode(d);}if(c==8){var w=pow(abs(n)+vec3f(1e-4),vec3f(max(.05,u.projectionScale.w)));w=w/max(w.x+w.y+w.z,1e-5);return p.yz*w.x+p.xz*w.y+p.xy*w.z;}if(c==9){return vec2f(atan2(p.z,p.x)*.159154943+.5,p.y);}if(c==10){return vec2f(atan2(p.z,p.x)*.159154943+.5,length(p.xz));}if(c==11){return vec2f(dot(p,vec3f(.754,.569,.326)),dot(p,vec3f(-.438,.812,.389)));}if(c==12){let wp=p0*.01;return vec2f(dot(wp,vec3f(.487,.743,.459)),dot(wp,vec3f(-.721,.221,.657)));}if(c==13){return tangentMap(p,n);}if(c==14){let q=p0-u.cameraTime.xyz;return vec2f(dot(q,u.rightAspect.xyz),dot(q,u.upTan.xyz))*.01;}if(c==15){return projectorMap(p0-u.projectionOrigin.xyz);}if(c==16){let view=normalize(p0-u.cameraTime.xyz);return octEncode(reflect(view,n));}if(c==17){let sph=vec2f(atan2(d.z,d.x)*.159154943+.5,acos(clamp(d.y,-1.0,1.0))*.318309886);let y=sph.y-.5;return vec2f(sph.x,.5+sign(y)*pow(abs(y)*2.0,.38)*.5);}if(c==18){return dominantMap(p,n);}let q=max(1.0,u.projectionOrigin.w);let qn=normalize(round(n*q)/q+vec3f(1e-5));return dominantMap(p,qn);}
fn projectionMask(p:vec3f,n:vec3f)->f32{let code=i32(round(u.projection0.w));if(code==0){return 1.0;}if(code==4){return sat(abs(n.y));}if(code==5){return sat(length(p-u.projectionOrigin.xyz)/max(1.0,u.projectionExtra.z));}let q=fract(transformP(p).xz*.31);let d=textureSampleLevel(detailTexture,detailSampler,q,0.0);if(code==1){return d.r;}if(code==2){return d.g;}return d.b;}
fn wrapProjection(q0:vec2f)->vec2f{var q=q0+u.projectionMisc.xy*u.cameraTime.w*.05;let mode=i32(round(u.projectionMisc.z));if(mode==1){return fract(q);}if(mode==2){let f=fract(q*.5)*2.0;return 1.0-abs(f-1.0);}if(mode==3){return clamp(q,vec2f(0.0),vec2f(1.0));}return q;}
fn masterMap(p:vec3f,n:vec3f,uv:vec2f)->vec2f{let a=mapping(u.projection0.x,p,n,uv);let b=mapping(u.projection0.y,p,n,uv);return wrapProjection(mix(a,b,sat(u.projection0.z*projectionMask(p,n))));}
fn layerMap(code:f32,p:vec3f,n:vec3f,uv:vec2f)->vec2f{if(code<-.5){return masterMap(p,n,uv);}return wrapProjection(mapping(code,p,n,uv));}
struct MeshIn{@location(0) pos:vec3f,@location(1) normal:vec3f,@location(2) uv:vec2f,@location(3) edgeScale:f32};
struct MeshOut{@builtin(position) position:vec4f,@location(0) world:vec3f,@location(1) normal:vec3f,@location(2) uv:vec2f,@location(3) edgeScale:f32,@location(4) waveFoam:f32};
@vertex fn meshVertex(v:MeshIn)->MeshOut{let n=normalize(v.normal);let coord=layerMap(u.projectionLayers.x,v.pos,n,v.uv)*220.0;let a=waveSample(coord,u.cascade0,0u);let b=waveSample(coord,u.cascade1,1u);let c=waveSample(coord,u.cascade2,2u);let height=(a.displacement.y*u.cascade0.z+b.displacement.y*u.cascade1.z+c.displacement.y*u.cascade2.z)*u.projectionExtra.y*.18;let safe=min(abs(height),max(.001,v.edgeScale*u.projectionExtra.w));let world=v.pos+n*safe*sign(height);var o:MeshOut;o.position=u.vp*vec4f(world,1.0);o.world=world;o.normal=n;o.uv=v.uv;o.edgeScale=v.edgeScale;o.waveFoam=max(a.normalFoam.w,max(b.normalFoam.w,c.normalFoam.w));return o;}
fn reliefAt(coord:vec2f)->f32{let q=surfaceDetail(coord*u.pattern.x*.43).rgb*2.0-1.0;return dot(q,u.pattern.yzw)/max(1.0,u.pattern.y+u.pattern.z+u.pattern.w);}
fn fastFresnelMesh(nov:f32)->f32{let q=1.0-sat(nov);let q2=q*q;let q5=q2*q2*q;return sat(mix(u.fresnel.x,u.fresnel.y,mix(q2,q5,u.fresnel.z)));}
@fragment fn meshFragment(v:MeshOut)->@location(0) vec4f{kineticScreenUV=v.position.xy/u.render.xy;let eye=u.cameraTime.xyz-v.world;let dist=length(eye);let view=eye/max(dist,1e-4);var n=normalize(v.normal);let pcoord=layerMap(u.projectionLayers.y,v.world,n,v.uv);let eps=.004;let r=reliefAt(pcoord);let rx=reliefAt(pcoord+vec2f(eps,0))-r;let ry=reliefAt(pcoord+vec2f(0,eps))-r;let basisRef=select(vec3f(0,0,1),vec3f(0,1,0),abs(n.y)<.92);let t=normalize(cross(basisRef,n));let bt=cross(n,t);n=normalize(n+(t*rx+bt*ry)*u.liquid.w*8.0);let nov=abs(dot(n,view));let reflectedDir=reflect(-view,n);let reflectionCode=u.projectionMisc.w;var reflection=vec3f(0.0);if(reflectionCode< -1.5){reflection=envSample(reflectedDir,u.liquid.x*u.extras.x);}else{let ruv=fract(layerMap(reflectionCode,v.world,n,v.uv));reflection=applyNoixture(mixEnvironment(ruv,u.liquid.x*u.extras.x),ruv);}let f=fastFresnelMesh(nov);let ridge=smoothstep(-.08,.5,r);let trough=smoothstep(.05,.55,-r);var color=u.body.rgb*u.liquid.z*(.52+.55*ridge)*(1.0-trough*.6);color=mix(color,reflection*u.liquid.y,f);let fcoord=layerMap(u.projectionLayers.z,v.world,n,v.uv);let fd=textureSampleLevel(detailTexture,detailSampler,fract(fcoord*.57),0.0);var foamMask=sat(smoothstep(.3,.76,v.waveFoam)*u.foam.x+fd.b*.22*ridge);let foamColor=u.foamTint.rgb*u.foam.y*(.65+.5*fd.g);let maskCoord=fract(layerMap(u.projectionRotation.w,v.world,n,v.uv));foamMask=foamMask*maskFor(8u,maskCoord);color=applyBlend(color,foamColor,foamMask,u.blendModes.w,fract(fcoord));let ecoord=layerMap(u.projectionLayers.w,v.world,n,v.uv);let ed=textureSampleLevel(detailTexture,detailSampler,fract(ecoord*.81),0.0);let ambient=u.ambientLight.rgb*u.ambientLight.a*(.55+.45*abs(n.y));let spotDir=normalize(u.spotParams.xyz);let spotPow=pow(max(dot(n,spotDir),0.0),mix(1.0,28.0,sat(u.spotParams.w)));let spot=u.spotLight.rgb*u.spotLight.a*spotPow*(.2+.8*f);let emissive=u.emissiveLight.rgb*u.emissiveLight.a*sat(ridge*.25+ed.b*.7+foamMask*.35);color+=ambient*(u.body.rgb*.35+vec3f(.12))+spot+emissive;let fogStart=max(u.distance.x*.15,u.distance.x-u.distance.y);let fade=smoothstep(fogStart,u.distance.x*.96,dist);color=mix(color,sky(-view),sat(fade*u.distance.z));return vec4f(clamp(color,vec3f(0.0),vec3f(60000.0)),1.0);}
`;
  var POST = STRUCTS + /*wgsl*/
  `
@group(0) @binding(1) var sceneSampler:sampler;
@group(0) @binding(2) var sceneTexture:texture_2d<f32>;
fn tone(x:vec3f)->vec3f{return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),vec3f(0.0),vec3f(1.0));}
@fragment fn displayFragment(v:QuadOut)->@location(0) vec4f{let stepUV=1.0/vec2f(textureDimensions(sceneTexture));var c=textureSampleLevel(sceneTexture,sceneSampler,v.uv,0.0).rgb;if(u.finish.x>.0001){var glow=vec3f(0.0);for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let sampleUV=clamp(v.uv+vec2f(f32(x),f32(y))*stepUV*u.finish.z,vec2f(0.0),vec2f(1.0));let s=textureSampleLevel(sceneTexture,sceneSampler,sampleUV,0.0).rgb;glow+=max(s-vec3f(u.finish.y),vec3f(0.0));}}c+=glow*(u.finish.x/9.0);}if(u.finish.w>.0001){let a=textureSampleLevel(sceneTexture,sceneSampler,v.uv+vec2f(stepUV.x,0.0),0.0).rgb;let b=textureSampleLevel(sceneTexture,sceneSampler,v.uv-vec2f(stepUV.x,0.0),0.0).rgb;let d=textureSampleLevel(sceneTexture,sceneSampler,v.uv+vec2f(0.0,stepUV.y),0.0).rgb;let e=textureSampleLevel(sceneTexture,sceneSampler,v.uv-vec2f(0.0,stepUV.y),0.0).rgb;c=max(vec3f(0.0),c+(c-(a+b+d+e)*.25)*u.finish.w);}c=tone(c*u.render.z);c=clamp((c-.5)*u.render.w+.5,vec3f(0.0),vec3f(1.0));return vec4f(pow(c,vec3f(1.0/2.2)),1.0);}
`;
  var SKYSYNTH_GPU = (
    /*wgsl*/
    `
struct SynthParams {
 wave:vec4f,
 shape:vec4f,
 timing:vec4f
};
@group(0) @binding(0) var<uniform> p:SynthParams;
@group(0) @binding(1) var synthSampler:sampler;
@group(0) @binding(2) var lutTexture:texture_2d<f32>;
@group(0) @binding(3) var previousTexture:texture_2d<f32>;
struct SynthQ { @builtin(position) position:vec4f, @location(0) uv:vec2f };
@vertex fn synthVertex(@builtin(vertex_index) i:u32)->SynthQ {
 let q=vec2f(f32((i<<1u)&2u),f32(i&2u));
 var o:SynthQ;
 o.position=vec4f(q*2.0-1.0,0.0,1.0);
 o.uv=vec2f(q.x,1.0-q.y);
 return o;
}
fn planarField(x:f32,y:f32,t:f32)->f32 {
 return (sin(x*p.wave.y+t)+sin(y*p.wave.x-t*1.2)+sin((x+y)*p.wave.w+t*.6)+sin(length(vec2f(x-18.0,y-12.0))*p.wave.z-t))*.25;
}
fn sphereField(uv:vec2f,t:f32)->f32 {
 let lon=6.283185307*uv.x;
 let lat=3.141592654*uv.y;
 let sp=sin(lat);
 let x=18.0+18.0*sp*cos(lon);
 let y=12.0+12.0*cos(lat);
 let z=sp*sin(lon);
 let warp=p.shape.x*sin(z*4.0+t*.17);
 return planarField(x+warp*3.0,y+warp*2.0,t+z*.35);
}
@fragment fn synthFragment(v:SynthQ)->@location(0) vec4f {
 let value=sphereField(v.uv,p.shape.w);
 let field=.5+.5*tanh(value*p.shape.y);
 let lutU=fract(field+p.timing.x);
 let lut=textureSampleLevel(lutTexture,synthSampler,vec2f(lutU,.5),0.0).rgb;
 let bright=.3+field*field*.7;
 let current=vec4f(lut*p.shape.z*bright,1.0);
 if(p.timing.z>.5){return current;}
 let previous=textureSampleLevel(previousTexture,synthSampler,v.uv,0.0);
 return mix(previous,current,clamp(p.timing.y,0.0,1.0));
}
`
  );
  var ENV_PREVIEW = SCENE + /*wgsl*/
  `
fn previewTone(x:vec3f)->vec3f{return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),vec3f(0.0),vec3f(1.0));}
@fragment fn previewFragment(v:QuadOut)->@location(0) vec4f{kineticScreenUV=v.uv;
 let lon=(v.uv.x-.5)*6.283185307;let lat=v.uv.y*3.141592654;let d=vec3f(sin(lat)*cos(lon),cos(lat),sin(lat)*sin(lon));let c=previewTone(sky(d)*u.render.z);return vec4f(pow(c,vec3f(1.0/2.2)),1.0);
}
`;

  // src/render/kinetic/projection-cache.js
  var first = MESH_SURFACE.indexOf("fn rotX(");
  var last = MESH_SURFACE.indexOf("struct MeshIn", first);
  if (first < 0 || last < first) throw new Error("Shared scene projection helpers were not found.");
  var uniforms = { projectionOrigin: 54, projectionRotation: 55, projectionScale: 56, projectionOffset: 57, projection0: 58, projectionExtra: 59, projectionMisc: 60, cameraTime: 4, rightAspect: 5, upTan: 6 };
  var CACHE_PROJECTION = MESH_SURFACE.slice(first, last).replace(/\bu\.([A-Za-z0-9_]+)/g, (_, key) => {
    if (!Object.hasOwn(uniforms, key)) throw new Error(`Unmapped volume projection uniform: ${key}`);
    return `k.p[${uniforms[key]}]`;
  }).replace(/\bdetailTexture\b/g, "atlas").replace(/\bdetailSampler\b/g, "samp");

  // src/core/kinetic-parameters.js
  var n = (label, group, value, min, max, step = 0.01, help = "", hardMin = min, hardMax = max) => ({ label, group, value, min, max, step, hardMin, hardMax, help: help || `${label}. Independent ${group} control; saved in panel and project presets.` });
  var KINETIC_INTEGER_KEYS = Object.freeze(["depthQuantize", "depthPyramidLevels", "volumeLightSteps", "volumeQuantize", "volumePosterize", "volumeSlices", "volumeStepQuantize", "debugMip", "procCloudRaySteps", "procCloudLightSteps", "procCloudCacheRes", "procCloudCacheUpdate", "procCloudRenderScale"]);
  var KINETIC_MASK_SOURCES = Object.freeze(["scene-depth", "inverse-depth", "depth-edge", "depth-band", "depth-sine", "depth-quantized", "depth-gradient", "silhouette", "normal-facing", "normal-edge", "surface-energy", "volume-density", "volume-light", "volume-edge", "volume-emission", "history-luma", "history-difference", "feedback"]);
  var KINETIC_PARAMETERS = Object.freeze({
    depthNear: n("Near m", "depth", 0, 0, 1e3, 1, "Near endpoint of the artistic depth remap.", 0, 1e4),
    depthFar: n("Far m", "depth", 600, 1, 2400, 1, "Far endpoint. Reversed endpoints invert the remap; coincident endpoints use a safe epsilon.", 1, 2e4),
    depthGamma: n("Depth gamma", "depth", 1, 0.1, 4, 0.01, "Curve applied to normalized linear ray distance.", 0.05, 12),
    depthBands: n("Band frequency", "depth", 8, 1, 64, 1, "Number of depth bands across the remapped range.", 1, 512),
    depthQuantize: n("Depth levels", "depth", 8, 2, 64, 1, "Discrete levels in the quantized-depth mask.", 2, 256),
    depthPhase: n("Band phase", "depth", 0, -1, 1, 0.01, "Phase in cycles.", -100, 100),
    depthDrift: n("Band cycles/s", "depth", 0.08, -1, 1, 0.01, "Animated band phase. Pausing freezes kinetic time.", -8, 8),
    depthRadius: n("Edge radius px", "depth", 2, 1, 32, 1, "Edge footprint in internal render pixels; coarse structure can use the depth pyramid.", 1, 128),
    depthEdge: n("Edge gain", "depth", 6, 0.1, 20, 0.1, "Contrast of depth discontinuities.", 0, 100),
    depthThreshold: n("Threshold", "depth", 0.5, 0, 1, 0.01),
    depthSoftness: n("Threshold softness", "depth", 0.08, 0, 0.5, 5e-3, "Zero uses a hard threshold; avoids equal-edge smoothstep."),
    depthAmount: n("Depth FX amount", "depth", 0.35, 0, 1, 0.01, "Opacity of the selected depth operator.", 0, 4),
    depthHue: n("Depth hue turns", "depth", 0.5, -2, 2, 0.01, "Colour rotation across the depth remap.", -16, 16),
    depthPyramidLevels: n("Pyramid levels", "performance", 6, 1, 9, 1, "Only generated when a consumer needs it. Min-distance reductions.", 1, 12),
    temporalWeight: n("History weight", "temporal", 0.9, 0, 0.99, 5e-3, "Upper bound; temporal sample target also limits accumulated history.", 0, 0.999),
    temporalDepthReject: n("Depth rejection", "temporal", 0.025, 1e-3, 0.15, 1e-3, "Relative reprojection depth disagreement. Surface/sky mismatches always reject.", 1e-4, 1),
    temporalLumaReject: n("Luma rejection", "temporal", 1.2, 0, 4, 0.01, "Higher values reject changing radiance faster.", 0, 32),
    temporalClamp: n("Neighbour clamp", "temporal", 1, 0, 1, 0.01, "Conservative 3\xD73 neighbourhood bounds. Zero disables clamping."),
    temporalResponse: n("Responsiveness", "temporal", 0.08, 0, 1, 0.01, "Minimum current-frame contribution, independently of history weight."),
    jitterScale: n("Volume sample jitter", "temporal", 1, 0, 2, 0.01, "Temporal sampling within each plasma/cloud ray step. Camera projection and surface depth stay fixed.", 0, 4),
    feedbackAmount: n("Feedback mix", "temporal", 0.65, 0, 1, 0.01, "Final feedback-layer opacity, independent of internal persistence."),
    feedbackPersistence: n("Persistence", "temporal", 0.88, 0, 1, 5e-3, "Amount of the previous transformed feedback image retained inside the feedback loop."),
    feedbackDecay: n("Feedback decay", "temporal", 0.94, 0, 1, 5e-3, "Per 60 Hz frame decay; normalized to elapsed display time."),
    feedbackGain: n("Feedback gain", "temporal", 1, 0, 2, 0.01, "Amplification is finite-clamped before half-float storage.", 0, 8),
    feedbackHue: n("Feedback hue \xB0/s", "temporal", 20, -180, 180, 1, "Colour rotation per second, independent of display FPS.", -1440, 1440),
    feedbackZoom: n("Feedback zoom/s", "temporal", 1, 0.5, 1.5, 5e-3, "Scale per second around the screen centre.", 0.1, 4),
    feedbackRotation: n("Feedback rotate \xB0/s", "temporal", 4, -90, 90, 0.1, "Warped history is separate from conservative AA.", -720, 720),
    feedbackX: n("Feedback X/s", "temporal", 0, -0.2, 0.2, 1e-3, "Normalized screen drift per second.", -2, 2),
    feedbackY: n("Feedback Y/s", "temporal", 0, -0.2, 0.2, 1e-3, "Normalized screen drift per second.", -2, 2),
    feedbackWarp: n("Feedback warp", "temporal", 0.01, 0, 0.15, 1e-3, "Animated spatial warp of kinetic history.", 0, 1),
    feedbackThreshold: n("Feedback luma gate", "temporal", 0, 0, 4, 0.01, "Only current radiance above this threshold enters history.", 0, 64),
    volumeDensityFPS: n("Density Hz", "volume", 15, 1, 60, 1, "Independent 3D-cache update clock. No catch-up burst after a stall.", 0.1, 120),
    volumeLightFPS: n("Lighting Hz", "volume", 10, 1, 60, 1, "Independent cached-light clock.", 0.1, 120),
    volumeDensity: n("Density", "volume", 1.8, 0, 8, 0.01, "Optical density applied during sparse marching.", 0, 32),
    volumeCoverage: n("Coverage", "volume", 0.55, 0, 1, 0.01),
    volumeThreshold: n("Density threshold", "volume", 0.4, 0, 1, 0.01),
    volumeSoftness: n("Threshold width", "volume", 0.18, 0, 0.5, 5e-3),
    volumeScale: n("Field scale", "volume", 4, 0.1, 16, 0.05, "Procedural cycles across the coarse cache.", 0.01, 128),
    volumeDetail: n("Detail mix", "volume", 0.3, 0, 1, 0.01, "One additional cached octave, not a per-pixel octave stack."),
    volumeWarp: n("Coordinate warp", "volume", 0.3, 0, 2, 0.01, "Warp evaluated only during cache generation.", 0, 8),
    volumePower: n("Density curve", "volume", 1, 0.1, 4, 0.01, "Post-shaping power; finite bounded density.", 0.05, 16),
    volumeQuantize: n("Cell snap", "volume", 0, 0, 48, 1, "Zero disables domain snapping. Otherwise snap to this many cells.", 0, 128),
    volumePosterize: n("Density levels", "volume", 0, 0, 16, 1, "Zero/one keep continuous density. Two or more posterize.", 0, 128),
    volumeDropout: n("Cell dropout", "volume", 0.18, 0, 1, 0.01, "Stable per-voxel dropout with controlled temporal phase."),
    volumeDither: n("Dither amount", "volume", 0.8, 0, 1, 0.01),
    volumePhaseSpeed: n("Dither phase Hz", "volume", 12, 0, 60, 0.1, "Zero freezes stochastic phases.", 0, 240),
    volumeEmission: n("Emission", "volume", 1.5, 0, 6, 0.01, "Cached secondary field drives radiance.", 0, 32),
    volumeAbsorption: n("Absorption", "volume", 1, 0, 4, 0.01, "Signed absorption and transmittance response.", 0, 16),
    volumeRim: n("Rim / phase", "volume", 0.5, 0, 3, 0.01, "Nonphysical directional/rim light response.", 0, 12),
    volumeEnvironment: n("Environment tint", "volume", 0.25, 0, 1, 0.01, "Shared SkySynth/HDRI colour contribution.", 0, 4),
    volumeAmbient: n("Volume ambient", "volume", 0.25, 0, 1, 0.01, "Minimum cached illumination.", 0, 4),
    volumeLightSteps: n("Light samples", "volume", 4, 1, 12, 1, "Short cached light march; live march is explicitly experimental.", 1, 32),
    volumeAttenuation: n("Shadow attenuation", "volume", 2, 0, 8, 0.01, "Cached density attenuation.", 0, 32),
    volumePhase: n("Generator phase", "volume", 0, -1, 1, 0.01, "Phase offset of the 3D field.", -100, 100),
    volumeSpeed: n("Generator speed", "volume", 0.15, -1, 1, 5e-3, "Animated 3D coordinates.", -8, 8),
    volumeSourceMix: n("Generator A/B", "volume", 0.25, 0, 1, 0.01),
    volumeMicrodetail: n("2D microdetail", "volume", 0.35, 0, 1, 0.01, "Cheap post-volume modulation. Does not increase cache resolution.", 0, 2),
    volumeMicroScale: n("Microdetail scale", "volume", 120, 4, 256, 1, "Projected fine detail frequency.", 1, 2048),
    volumeCellEdges: n("Voxel edge light", "volume", 0.3, 0, 2, 0.01, "Highlights coarse cell boundaries.", 0, 8),
    volumeSlices: n("Slice levels", "volume", 0, 0, 64, 1, "Zero disables ray-distance slice quantization.", 0, 256),
    volumeStepQuantize: n("Ray quantization", "volume", 0, 0, 32, 1, "Quantizes cache sampling along the ray; distinct from cache cells.", 0, 128),
    volumeSize: n("Box / tile size m", "volume", 320, 10, 1e3, 1, "World-box side length; mesh-local follows mesh scale.", 1, 8e3),
    volumeRange: n("Slab / tiled range m", "volume", 500, 10, 2e3, 1, "Finite ray interval even for the infinite tiled field.", 1, 1e4),
    volumeOffsetX: n("Volume X m", "volume", 0, -500, 500, 1, "World origin offset.", -1e4, 1e4),
    volumeOffsetY: n("Volume Y m", "volume", 40, -500, 500, 1, "World origin offset.", -1e4, 1e4),
    volumeOffsetZ: n("Volume Z m", "volume", 0, -500, 500, 1, "World origin offset; camera slab starts here along the view ray.", -1e4, 1e4),
    volumeShellOffset: n("Shell offset m", "volume", 3, -50, 100, 0.1, "Offset from visible surface or analytic planet radius.", -500, 1e3),
    volumeShellThickness: n("Shell thickness m", "volume", 24, 0.1, 120, 0.1, "Surface/mesh shells use the visible depth/normal proxy.", 0.01, 2e3),
    volumeDepthSoftness: n("Depth softness m", "volume", 4, 0, 40, 0.1, "Fade before a foreground depth intersection.", 0, 500),
    volumeTemporalWeight: n("Volume history", "volume", 0.88, 0, 0.99, 5e-3, "Separate low-resolution conservative volume history.", 0, 0.999),
    volumeAmount: n("Volume mix", "volume", 0.8, 0, 1, 0.01, "Compositing strength.", 0, 4),
    // V4.4b dedicated procedural-cloud instrument. Visible ranges intentionally match the
    // jeantimex playground so pathological end-stop states remain reproducible; hard caps
    // permit further experimentation without silently allocating unbounded resources.
    procCloudDensity: n("Density", "proc-cloud", 1, 0.1, 4, 0.05, "Reference cloud optical-density control. Extreme values intentionally create sheet/cell structures.", 0, 32),
    procCloudCoverage: n("Coverage", "proc-cloud", 0.8, 0, 1, 0.01, "Macro Voronoi coverage factor from the reference node graph.", 0, 4),
    procCloudScale: n("Scale", "proc-cloud", 3.75, 0.2, 15, 0.05, "Shared altitude/noise/Voronoi scale. High values can collapse the field into thin membranes.", 0.02, 128),
    procCloudAltitude: n("Altitude", "proc-cloud", 0.5, 0.1, 1, 0.01, "Reference vertical shaping input; values near the extrema can generate hollow scalloped forms.", 0.01, 4),
    procCloudDetail: n("Detail", "proc-cloud", 1, 0, 15, 0.5, "Voronoi fractal detail. Zero is deliberately useful for the large cellular structures shown in the reference video.", 0, 30),
    procCloudWindSpeed: n("Wind speed", "proc-cloud", 0.05, 0, 2, 0.05, "Animation rate applied to all 4D procedural coordinates.", -8, 8),
    procCloudRaySteps: n("Ray steps", "proc-cloud", 48, 16, 64, 1, "Primary view-ray samples. Visible range matches the source playground.", 4, 256),
    procCloudLightSteps: n("Light steps", "proc-cloud", 4, 1, 8, 1, "Nested live-light samples retained here specifically to reproduce the source cloud implementation.", 0, 64),
    procCloudShadowDark: n("Shadow dark", "proc-cloud", 5, 0.5, 20, 0.1, "Beer-style attenuation coefficient for the reference live light march.", 0, 128),
    procCloudSunIntensity: n("Sun intensity", "proc-cloud", 17, 0.5, 20, 0.1, "White directional-light multiplier used by the procedural cloud pass.", 0, 128),
    procCloudHeight: n("Cloud height", "proc-cloud", 1.5, 0.5, 5, 0.1, "Reference local procedural height. World-space Y size is controlled separately by the transform tool.", 0.05, 64),
    procCloudCacheRes: n("Cache res", "proc-cloud", 96, 32, 128, 1, "Density-cache edge length. Two ping-pong RGBA16F volumes are reused; no per-frame 3D allocation.", 16, 256),
    procCloudCacheUpdate: n("Cache update", "proc-cloud", 2, 1, 4, 1, "Generate a new 3D cache every N display frames, matching the reference control.", 1, 60),
    procCloudCacheSmooth: n("Cache smooth", "proc-cloud", 0, 0, 0.95, 0.01, "Temporal interpolation curve between cached density generations.", 0, 0.999),
    procCloudCenterX: n("Position X m", "proc-cloud", 0, -500, 500, 1, "World-space centre X of the raymarched cloud AABB.", -2e4, 2e4),
    procCloudCenterY: n("Position Y m", "proc-cloud", 90, -500, 500, 1, "World-space centre Y of the raymarched cloud AABB.", -2e4, 2e4),
    procCloudCenterZ: n("Position Z m", "proc-cloud", 0, -500, 500, 1, "World-space centre Z of the raymarched cloud AABB.", -2e4, 2e4),
    procCloudSizeX: n("Scale X m", "proc-cloud", 360, 1, 1e3, 1, "Independent world-space X extent of the cloud volume.", 0.1, 2e4),
    procCloudSizeY: n("Scale Y m", "proc-cloud", 160, 1, 600, 1, "Independent world-space Y extent. Does not alter the source Cloud Height parameter.", 0.1, 2e4),
    procCloudSizeZ: n("Scale Z m", "proc-cloud", 360, 1, 1e3, 1, "Independent world-space Z extent of the cloud volume.", 0.1, 2e4),
    procCloudRenderScale: n("Render divider", "proc-cloud", 1, 1, 4, 1, "1 renders at the kinetic internal resolution; 2\u20134 reduce cloud-ray framebuffer cost.", 1, 8),
    procCloudOpacity: n("Composite opacity", "proc-cloud", 1, 0, 1, 0.01, "Final alpha-over strength after the reference raymarch.", 0, 4),
    procCloudDepthSoftness: n("Depth softness m", "proc-cloud", 2, 0, 40, 0.1, "Fade cloud density before opaque scene depth to prevent hard intersections.", 0, 500),
    procCloudDragSensitivity: n("Gizmo sensitivity", "proc-cloud", 1, 0.05, 4, 0.05, "Multiplier for in-view move/scale manipulation.", 0.01, 20),
    distortionStrength: n("Displacement px", "compositor", 8, -32, 32, 0.1, "Signed screen displacement in internal pixels.", -512, 512),
    distortionScale: n("Vector scale", "compositor", 3, 0.1, 16, 0.01, "Procedural vector frequency.", 0.01, 128),
    distortionDepth: n("Depth response", "compositor", 0.5, -2, 2, 0.01),
    distortionThreshold: n("Vector threshold", "compositor", 0, 0, 1, 0.01),
    distortionChromatic: n("Chromatic split", "compositor", 0.3, 0, 2, 0.01, "Independent RGB offsets multiply this separation.", 0, 8),
    distortionR: n("Red offset", "compositor", 1, -2, 2, 0.01, "Red channel relative displacement.", -8, 8),
    distortionG: n("Green offset", "compositor", 0, -2, 2, 0.01, "Green channel relative displacement.", -8, 8),
    distortionB: n("Blue offset", "compositor", -1, -2, 2, 0.01, "Blue channel relative displacement.", -8, 8),
    distortionPhase: n("Vector phase", "compositor", 0, -1, 1, 0.01, "Phase of the procedural vector field.", -100, 100),
    distortionDirection: n("Vector angle \xB0", "compositor", 0, -180, 180, 1, "Rotate the selected displacement vectors.", -3600, 3600),
    distortionDrift: n("Vector drift", "compositor", 0.2, -2, 2, 0.01),
    positiveAmount: n("Positive bloom", "compositor", 0.3, 0, 2, 0.01, "Reduced-resolution threshold, separable blur, additive composition.", 0, 8),
    positiveThreshold: n("Positive threshold", "compositor", 1.5, 0, 8, 0.05, "HDR emission threshold.", 0, 128),
    positiveRadius: n("Positive radius px", "compositor", 12, 1, 64, 0.5, "Blur radius measured at full internal resolution.", 0.5, 256),
    darkAmount: n("Dark bloom", "compositor", 0.6, 0, 2, 0.01, "Blurred spatial mask multiplied into scene radiance. Not a vignette.", 0, 8),
    darkThreshold: n("Dark threshold", "compositor", 0.25, 0, 1, 0.01),
    darkRadius: n("Dark radius px", "compositor", 18, 1, 64, 0.5, "Independent negative-bloom radius.", 0.5, 256),
    colourAmount: n("LUT mix", "compositor", 0.35, 0, 1, 0.01),
    colourPhase: n("LUT phase", "compositor", 0, -1, 1, 0.01, "Artistic offset into the active shared palette.", -100, 100),
    colourSpeed: n("LUT cycles/s", "compositor", 0.03, -1, 1, 0.01, "Independent post-compositor LUT cycling.", -8, 8),
    maxRenderMP: n("Internal MP cap", "performance", 32, 1, 64, 1, "Bounded replacement for the old 3.7 MP cap. Memory and device limits also apply.", 0.25, 128),
    textureBudgetMB: n("Texture budget MiB", "performance", 768, 128, 2048, 16, "Conservative texture-allocation estimate, not a driver VRAM reading. Includes transition reserve.", 64, 8192),
    debugMip: n("Debug pyramid mip", "performance", 2, 0, 8, 1, "Clamped to the generated mip count.", 0, 11)
  });
  var KINETIC_CHOICES = Object.freeze({
    depthOperator: ["colour", "lut", "posterize", "bands", "contours", "edge-glow", "edge-darken", "desaturate", "hue", "fog", "inversion"],
    depthBlend: ["mix", "add", "screen", "multiply", "difference", "absorption"],
    temporalSamples: ["off", "2", "4", "8", "16", "32"],
    jitterPattern: ["halton", "ign", "checker2", "checker4", "blue-noise", "fixed"],
    feedbackBlend: ["mix", "add", "screen", "multiply", "difference", "max", "min"],
    feedbackResolution: ["1", "2", "4"],
    volumeResolution: ["16", "24", "32", "48", "64", "96"],
    volumeRenderScale: ["1", "2", "3", "4", "6", "8"],
    volumeSteps: ["4", "6", "8", "12", "16", "24", "32"],
    volumeSpace: ["world-box", "camera-slab", "surface-shell", "planet-shell", "mesh-local", "mesh-normal-shell", "screen-extrusion", "infinite-tiled"],
    volumeSource: ["perlin", "billow", "ridge", "voronoi", "cellular", "spectral", "projection", "noixture", "skysynth", "hash"],
    volumeSourceB: ["perlin", "billow", "ridge", "voronoi", "cellular", "spectral", "projection", "noixture", "skysynth", "hash"],
    volumeGeneratorBlend: ["mix", "multiply", "add", "difference", "xor"],
    volumeShape: ["none", "fold", "abs", "difference", "mirror", "repeat"],
    volumeLighting: ["gradient", "cached-march", "mip-shadow", "unlit", "live-march-experimental"],
    volumeInterpolation: ["nearest", "trilinear"],
    volumeDitherType: ["ign", "bayer4", "blue-noise", "hash", "none"],
    volumeMicroSource: ["atlas", "hash", "blue-noise", "noixture", "depth-edge", "normal-edge", "pattern"],
    volumeBlend: ["alpha", "add", "screen", "multiply", "difference", "absorption", "distortion", "lut", "mask"],
    distortionSource: ["normal", "depth-gradient", "volume-gradient", "procedural", "mask", "history-difference", "noixture", "projection"],
    bloomResolution: ["2", "3", "4", "6", "8"],
    msaa: ["1", "4"],
    ssaaArea: ["1", "2", "4", "8"],
    downsampleFilter: ["box", "bilinear", "catmull-rom", "lanczos2"],
    textureFilter: ["nearest", "bilinear", "trilinear", "af2", "af4", "af8", "af16", "manual32"],
    kineticDebug: ["final", "linear-depth", "depth-pyramid", "surface-aux", "surface-normal", "surface-energy", "volume-density", "volume-light", "volume-edge", "volume-emission", "raw-volume", "temporal-history", "history-rejection", "feedback", "positive-bloom", "dark-bloom", "distortion-vector", "mask-router"],
    procCloudTransformMode: ["move", "scale"],
    procCloudTransformAxis: ["xyz", "x", "y", "z", "xy", "xz", "yz"]
  });
  var KINETIC_BOOLEAN_KEYS = Object.freeze(["depthEnabled", "depthInvert", "depthPyramidEnabled", "temporalEnabled", "feedbackEnabled", "feedbackDepthReject", "volumeEnabled", "volumeInvert", "volumeInterpolate", "volumeDepthClip", "volumeTemporal", "volumeUseMask", "distortionEnabled", "distortionDepthGuard", "positiveEnabled", "darkEnabled", "colourEnabled", "procCloudEnabled", "procCloudSkipLight", "procCloudDepthClip", "procCloudEditActive", "procCloudShowBounds"]);
  var KINETIC_COLOR_KEYS = Object.freeze(["depthColor", "volumeColor", "volumeLightColor"]);
  var KINETIC_DEFAULTS = Object.freeze({
    ...Object.fromEntries(Object.entries(KINETIC_PARAMETERS).map(([key, p]) => [key, p.value])),
    ...Object.fromEntries(Object.entries(KINETIC_CHOICES).map(([key, v]) => [key, v[0]])),
    ...Object.fromEntries(KINETIC_BOOLEAN_KEYS.map((key) => [key, false])),
    depthColor: "3DD5EE",
    volumeColor: "53CCFF",
    volumeLightColor: "FFF0D0",
    depthPyramidEnabled: true,
    volumeInterpolate: true,
    volumeDepthClip: true,
    volumeTemporal: true,
    distortionDepthGuard: true,
    volumeResolution: "32",
    volumeRenderScale: "4",
    volumeSteps: "8",
    volumeSpace: "surface-shell",
    volumeSourceB: "ridge",
    volumeLighting: "gradient",
    volumeInterpolation: "trilinear",
    textureFilter: "trilinear",
    downsampleFilter: "catmull-rom",
    bloomResolution: "4",
    feedbackResolution: "2",
    kineticDebug: "final",
    procCloudTransformMode: "move",
    procCloudTransformAxis: "xyz",
    procCloudDepthClip: true,
    procCloudShowBounds: true
  });
  var KINETIC_GROUPS = Object.freeze(["depth", "temporal", "volume", "compositor", "aa", "performance"]);
  var KINETIC_GROUP_KEYS = Object.freeze({
    depth: ["depthEnabled", "depthInvert", "depthOperator", "depthBlend", "depthColor", "depthMask"],
    temporal: ["temporalEnabled", "temporalSamples", "jitterPattern", "feedbackEnabled", "feedbackDepthReject", "feedbackBlend", "feedbackResolution", "feedbackMask"],
    volume: ["volumeEnabled", "volumeSpace", "volumeResolution", "volumeRenderScale", "volumeSteps", "volumeSource", "volumeSourceB", "volumeGeneratorBlend", "volumeShape", "volumeLighting", "volumeInterpolation", "volumeDitherType", "volumeMicroSource", "volumeBlend", "volumeInvert", "volumeInterpolate", "volumeDepthClip", "volumeTemporal", "volumeUseMask", "volumeColor", "volumeLightColor", "volumeMask"],
    compositor: ["distortionEnabled", "distortionDepthGuard", "distortionSource", "distortionMask", "positiveEnabled", "positiveMask", "darkEnabled", "darkMask", "bloomResolution", "colourEnabled", "colourMask"],
    aa: ["msaa", "ssaaArea", "downsampleFilter", "textureFilter"],
    performance: ["depthPyramidEnabled", "kineticDebug"]
  });
  function kineticPanelKeys(group) {
    return [...KINETIC_GROUP_KEYS[group], ...Object.entries(KINETIC_PARAMETERS).filter(([, p]) => p.group === group).map(([k]) => k)];
  }

  // src/core/parameters.js
  var GROUP_INFO = Object.freeze({
    plasma: "SkySynth waveform synthesis. This parameter changes the low-resolution animated HDR field before reconstruction.",
    sampling: "SkySynth source sampling, reconstruction, and post-filtering pipeline. Higher values can cost CPU/GPU time or add latency.",
    environment: "Environment-map transport shared by the visible sky and liquid reflections.",
    liquid: "Spectral liquid motion. These controls change the large-scale simulated surface.",
    pattern: "Surface relief, luminous structure and foam shaping layered over the spectral liquid.",
    reflection: "Environment reflection and pseudo-Fresnel weighting. These controls largely determine apparent material character.",
    distance: "Distance sealing, procedural cloud treatment and horizon concealment.",
    finish: "Final HDR display shaping after the scene is rendered.",
    render: "Renderer workload and presentation limits. Increase cautiously.",
    lighting: "Ambient, emissive, and spotlight shaping layered onto the liquid material.",
    projection: "Projection mapping for sphere and imported-mesh surface fields. Mapping can deliberately preserve or exaggerate distortion.",
    geometry: "Imported-mesh conditioning, adaptive retessellation, spike handling, smoothing, and displacement safety.",
    modulation: "Transient SkySynth modulation; the base parameter values remain unchanged.",
    lut: "Palette/LUT editing and variation controls.",
    noixture: "SkyNoixture procedural overlays composited into the shared environment before sky/reflection use.",
    mixer: "SkyMixer compositing between animated SkySynth radiance and the loaded HDRI.",
    mask: "Live mask channel used to modulate mixer, SkyNoixture, cloud, and foam compositing."
  });
  var BLEND_MODE_GROUPS = Object.freeze([
    ["NORMAL", [
      ["normal", "Normal"],
      ["dissolve", "Dissolve"]
    ]],
    ["LIGHTEN", [
      ["lighten", "Lighten only"],
      ["luma-lighten", "Luma/Luminance lighten only"],
      ["screen", "Screen"],
      ["dodge", "Dodge"],
      ["addition", "Addition"]
    ]],
    ["DARKEN", [
      ["darken", "Darken only"],
      ["luma-darken", "Luma/Luminance darken only"],
      ["multiply", "Multiply"],
      ["burn", "Burn"],
      ["linear-burn", "Linear burn"]
    ]],
    ["CONTRAST", [
      ["overlay", "Overlay"],
      ["soft-light", "Soft light"],
      ["hard-light", "Hard light"],
      ["vivid-light", "Vivid light"],
      ["pin-light", "Pin light"],
      ["linear-light", "Linear light"],
      ["hard-mix", "Hard mix"]
    ]],
    ["DIFFERENCE", [
      ["difference", "Difference"],
      ["exclusion", "Exclusion"],
      ["subtract", "Subtract"],
      ["grain-extract", "Grain extract"],
      ["grain-merge", "Grain merge"],
      ["divide", "Divide"]
    ]],
    ["COMPONENT", [
      ["hsv-hue", "HSV Hue"],
      ["hsv-saturation", "HSV Saturation"],
      ["hsl-color", "HSL Color"],
      ["hsv-value", "HSV Value"]
    ]],
    ["LCH / LUMINANCE", [
      ["lch-hue", "LCh Hue"],
      ["lch-chroma", "LCh Chroma"],
      ["lch-color", "LCh Color"],
      ["lch-lightness", "LCh Lightness"],
      ["luminance", "Luminance"]
    ]]
  ]);
  var BLEND_MODES = Object.freeze(BLEND_MODE_GROUPS.flatMap(([, modes]) => modes.map(([value]) => value)));
  var MASK_SOURCES = Object.freeze(["constant", "skysynth-luma", "hdri-luma", "mixed-luma", "noixture", "clouds", "perlin", "billow", "ridge", "weave", "vertical", "radial", ...KINETIC_MASK_SOURCES, "chamber-wall", "silicon-wafer", "plasma-bulk", "ion-traces", "gas-streams", "rf-flux"]);
  var MASK_MIX_MODES = Object.freeze(["mix", "multiply", "screen", "addition", "difference", "minimum", "maximum"]);
  var UPSAMPLERS = Object.freeze(["nearest", "linear", "smooth", "bicubic", "catmull-rom", "lanczos2"]);
  var FILTER_STAGES = Object.freeze(["none", "pre", "mid", "post"]);
  var PROJECTION_MAPPINGS = Object.freeze(["planar-xz", "planar-xy", "planar-yz", "uv", "spherical", "equal-area", "cubemap", "octahedral", "triplanar", "cylindrical", "radial", "object3d", "world3d", "tangent-local", "camera", "projector", "reflection-vector", "polar-crush", "axis-dominant", "quantized-normal"]);
  var PROJECTION_LAYER_CHOICES = Object.freeze(["master", ...PROJECTION_MAPPINGS]);
  var PROJECTION_REFLECTION_CHOICES = Object.freeze(["environment", "master", ...PROJECTION_MAPPINGS]);
  var PROJECTION_WRAP_MODES = Object.freeze(["none", "repeat", "mirror", "clamp"]);
  var PROJECTION_MASKS = Object.freeze(["constant", "perlin", "billow", "ridge", "normal-up", "radial"]);
  var N = (label, group, value, min, max, step, hardMin = min, hardMax = max, help = "") => ({ label, group, value, min, max, step, hardMin, hardMax, help: help || `${label}: ${GROUP_INFO[group] || "Adjusts this rendering parameter."}` });
  var PARAMETERS = Object.freeze({
    ...KINETIC_PARAMETERS,
    freqY: N("Frequency Y", "plasma", 0.22, -1, 1, 5e-3, -4, 4),
    freqX: N("Frequency X", "plasma", 0.32, -1, 1, 5e-3, -4, 4),
    speed: N("Speed", "plasma", 0.3, -1.5, 1.5, 0.01, -8, 8),
    hueShift: N("LUT drift \xB0/s", "plasma", 7, -30, 30, 0.1, -360, 360),
    radius: N("Radius", "plasma", 0.24, -1, 1, 5e-3, -4, 4),
    diagonal: N("Diagonal wave", "plasma", 0.25, -1, 1, 5e-3, -4, 4),
    warp: N("Domain warp", "plasma", 0.18, 0, 1, 0.01, 0, 3),
    fieldContrast: N("Field contrast", "plasma", 1.5, 0.3, 3, 0.01, 0.05, 6),
    radiance: N("HDR radiance", "plasma", 4.5, 0.1, 12, 0.1, 0, 64, "Linear radiance, not 8-bit brightness. Values above 1 are retained."),
    sourceWidth: N("Synth width px", "sampling", 96, 32, 256, 2, 16, 512, "Base SkySynth panorama width. Height is half the width."),
    envMapWidth: N("Env-map width px", "sampling", 96, 64, 512, 2, 16, 1024, "Final shared environment-map width after the upsampling pipeline. Height remains half the width."),
    generatorFPS: N("Generator FPS", "sampling", 24, 6, 60, 1, 1, 60, "Independent of display FPS; at most one worker request is in flight."),
    spatialSmooth: N("Spatial smoothing", "sampling", 0.45, 0, 1, 0.01, 0, 1),
    temporalSmooth: N("Temporal smoothing s", "sampling", 0.08, 0, 0.5, 0.01, 0, 2),
    nlFilterStrength: N("NL filter strength", "sampling", 0.18, 0, 1, 0.01, 0, 1.5, "Edge-aware non-linear smoothing inserted into the upsampling pipeline."),
    nlFilterRadius: N("NL filter radius", "sampling", 1, 0, 3, 1, 0, 4, "0 disables neighbourhood accumulation; 1\u20133 trade more smoothing for more CPU cost."),
    envRotation: N("Environment yaw \xB0", "environment", 0, -180, 180, 1, -3600, 3600),
    envGain: N("Environment gain", "environment", 1, 0, 4, 0.01, 0, 16),
    envBlur: N("Environment blur LOD", "environment", 0, 0, 4, 0.05, 0, 9),
    waves: N("Wave energy", "liquid", 1.4, 0.1, 3, 0.01, 0, 4),
    choppiness: N("Choppiness", "liquid", 1.2, 0.3, 2, 0.01, 0, 2.5),
    swell: N("Swell mix", "liquid", 1.05, 0, 1.8, 0.01, 0, 2.5),
    windSea: N("Wind-sea mix", "liquid", 1.2, 0, 2, 0.01, 0, 3),
    capillary: N("Capillary mix", "liquid", 1.4, 0, 2.5, 0.01, 0, 3),
    current: N("Surface drift", "liquid", 0.24, -1, 1, 0.01, -3, 3),
    patternScale: N("Pattern scale", "pattern", 0.18, 0.02, 0.5, 5e-3, 5e-3, 2),
    perlinGain: N("Perlin relief", "pattern", 0.7, 0, 2, 0.01, 0, 3),
    billowGain: N("Billow relief", "pattern", 0.9, 0, 2, 0.01, 0, 3),
    ridgeGain: N("Ridge relief", "pattern", 1.2, 0, 2.5, 0.01, 0, 3),
    normalStrength: N("Normal relief", "pattern", 0.42, 0, 1.2, 0.01, 0, 2),
    energyEmission: N("Energy emission", "pattern", 0.55, 0, 3, 0.01, 0, 8),
    foamAmount: N("Crest filaments", "pattern", 0.65, 0, 1.5, 0.01, 0, 2.5),
    foamLight: N("Filament radiance", "pattern", 1.2, 0, 4, 0.01, 0, 12),
    foamBreakup: N("Foam breakup", "pattern", 1.1, 0, 2, 0.01, 0, 4),
    foamStreaks: N("Foam streaking", "pattern", 0.8, 0, 2, 0.01, 0, 4),
    foamPersistence: N("Foam persistence", "pattern", 0.7, 0, 2, 0.01, 0, 4),
    bodyGain: N("Body tint gain", "reflection", 0.22, 0, 1, 0.01, 0, 4),
    reflectionGain: N("Reflection gain", "reflection", 1.15, 0, 3, 0.01, 0, 8),
    fresnelBias: N("Face reflection", "reflection", 0.22, 0, 1, 0.01, 0, 1),
    fresnelEdge: N("Edge reflection", "reflection", 0.94, 0, 1, 0.01, 0, 1),
    fresnelShape: N("Fresnel curve", "reflection", 0.75, 0, 1, 0.01, 0, 1, "Blends square and fifth-power curves using multiplies, not pow()."),
    roughness: N("Reflection blur", "reflection", 0.14, 0, 1, 0.01, 0, 1),
    drawDistance: N("Draw distance m", "distance", 1050, 200, 1800, 10, 120, 2400),
    fogBand: N("Fog band m", "distance", 420, 40, 800, 10, 20, 1600),
    fogStrength: N("Distant cloud fog", "distance", 0.45, 0, 1, 0.01, 0, 2),
    cloudCoverage: N("Cloud coverage", "distance", 0.46, 0, 1, 0.01, 0, 1),
    cloudOpacity: N("Cloud blend amount", "distance", 0.34, 0, 1, 0.01, 0, 1.5),
    cloudScale: N("Cloud scale", "distance", 1.1, 0.2, 4, 0.01, 0.1, 8),
    cloudDrift: N("Cloud drift", "distance", 0.08, -1, 1, 0.01, -4, 4),
    meshResolution: N("Mesh vertices / side", "render", 384, 128, 512, 16, 64, 640, "Explicit geometry cap: 409,600 vertices. No FFT rebuild when this changes."),
    renderScale: N("Render scale", "render", 1, 0.5, 1.25, 0.05, 0.35, 1.5, "Scene resolution multiplier, independent of SSAA area. Subject to device dimensions and the configurable texture budget."),
    displayFPS: N("Display FPS cap", "render", 60, 15, 144, 1, 10, 240),
    exposure: N("Exposure", "finish", 1, 0.2, 2.5, 0.01, 0.05, 5),
    contrast: N("Display contrast", "finish", 1.06, 0.6, 1.6, 0.01, 0.4, 2),
    bloom: N("HDR glow", "finish", 0.16, 0, 0.6, 0.01, 0, 1),
    bloomThreshold: N("Glow threshold", "finish", 1.4, 0.1, 4, 0.05, 0, 16),
    bloomRadius: N("Glow radius px", "finish", 2.5, 0.5, 6, 0.1, 0.25, 12),
    sharpen: N("Sharpen", "finish", 0.12, 0, 0.5, 0.01, 0, 0.6),
    ambientIntensity: N("Ambient intensity", "lighting", 0.22, 0, 2, 0.01, 0, 8),
    emissiveIntensity: N("Emissive intensity", "lighting", 0.45, 0, 4, 0.01, 0, 12),
    spotIntensity: N("Spot intensity", "lighting", 0.55, 0, 4, 0.01, 0, 12),
    spotAzimuth: N("Spot azimuth \xB0", "lighting", 28, -180, 180, 1, -3600, 3600),
    spotElevation: N("Spot elevation \xB0", "lighting", 42, -89, 89, 1, -89, 89),
    spotFocus: N("Spot focus", "lighting", 0.52, 0, 1, 0.01, 0, 1),
    projectionMix: N("Projection A/B mix", "projection", 0, 0, 1, 0.01, 0, 1, "Crossfades mapping coordinates from Projection A to Projection B. Can be modulated by the projection mask source."),
    projectionScaleX: N("Projection scale X", "projection", 1, 0.05, 4, 0.01, 1e-3, 64),
    projectionScaleY: N("Projection scale Y", "projection", 1, 0.05, 4, 0.01, 1e-3, 64),
    projectionScaleZ: N("Projection scale Z", "projection", 1, 0.05, 4, 0.01, 1e-3, 64),
    projectionRotationX: N("Projection rotate X \xB0", "projection", 0, -180, 180, 1, -3600, 3600),
    projectionRotationY: N("Projection rotate Y \xB0", "projection", 0, -180, 180, 1, -3600, 3600),
    projectionRotationZ: N("Projection rotate Z \xB0", "projection", 0, -180, 180, 1, -3600, 3600),
    projectionOffsetX: N("Projection offset X", "projection", 0, -4, 4, 0.01, -128, 128),
    projectionOffsetY: N("Projection offset Y", "projection", 0, -4, 4, 0.01, -128, 128),
    projectionOffsetZ: N("Projection offset Z", "projection", 0, -4, 4, 0.01, -128, 128),
    projectionOriginX: N("Projection origin X", "projection", 0, -100, 100, 0.5, -1e4, 1e4),
    projectionOriginY: N("Projection origin Y", "projection", 0, -100, 100, 0.5, -1e4, 1e4),
    projectionOriginZ: N("Projection origin Z", "projection", 0, -100, 100, 0.5, -1e4, 1e4),
    projectionSharpness: N("Projection sharpness", "projection", 4, 0.25, 16, 0.05, 0.05, 64, "Controls triplanar weighting and hard-axis projection transitions."),
    projectionWarp: N("Coordinate warp", "projection", 0, 0, 2, 0.01, 0, 8),
    projectionDriftX: N("Projection drift X", "projection", 0, -2, 2, 0.01, -16, 16, "Animated coordinate drift along the first projected axis."),
    projectionDriftY: N("Projection drift Y", "projection", 0, -2, 2, 0.01, -16, 16, "Animated coordinate drift along the second projected axis."),
    projectionQuantize: N("Normal quantization", "projection", 6, 2, 24, 1, 1, 64, "Number of directional steps used by Quantized Normal mapping."),
    projectionDisplacement: N("Mesh displacement", "projection", 4, 0, 18, 0.1, 0, 80, "Displacement amplitude along the imported/spherical surface normal."),
    projectionDisplacementSafety: N("Displacement safety", "projection", 0.7, 0.05, 2, 0.01, 0, 4, "Caps displacement against local mesh edge scale to reduce foldover and self-intersection."),
    projectorFov: N("Projector FOV \xB0", "projection", 70, 10, 160, 1, 1, 179),
    meshScale: N("Mesh radius", "geometry", 100, 20, 180, 1, 1, 1e3),
    meshWeldEpsilon: N("Weld epsilon", "geometry", 2e-3, 0, 0.05, 5e-4, 0, 1),
    meshTargetEdge: N("Target edge length", "geometry", 12, 1, 40, 0.5, 0.05, 200),
    meshCurvatureAngle: N("Curvature split angle \xB0", "geometry", 35, 2, 120, 1, 1, 179, "Retessellation also splits triangles whose interpolated vertex normals diverge beyond this angle."),
    meshSubdivideLevels: N("Retessellation passes", "geometry", 2, 0, 4, 1, 0, 4),
    meshSmoothIterations: N("Smooth iterations", "geometry", 1, 0, 8, 1, 0, 32),
    meshSmoothStrength: N("Smooth strength", "geometry", 0.22, 0, 1, 0.01, 0, 1),
    meshSpikeThreshold: N("Spike threshold", "geometry", 2.8, 1, 8, 0.1, 0.5, 32),
    meshHardEdgeAngle: N("Hard-edge angle \xB0", "geometry", 55, 5, 175, 1, 1, 179),
    meshTriangleCap: N("Triangle cap", "geometry", 35e4, 1e4, 1e6, 1e4, 1e3, 2e6),
    mixerMix: N("HDRI mix", "mixer", 0.35, 0, 1, 0.01, 0, 1, "Blend opacity / influence of the HDRI input in SkyMixer."),
    noixtureAmount: N("Overlay amount", "noixture", 0.28, 0, 1, 0.01, 0, 1.5, "Strength of the SkyNoixture texture overlay applied to the shared environment."),
    noixtureScale: N("Overlay scale", "noixture", 1, 0.1, 4, 0.01, 0.05, 12, "Spatial scale of the SkyNoixture texture field."),
    noixtureContrast: N("Overlay contrast", "noixture", 1.35, 0.2, 3, 0.01, 0.05, 8, "Contrast remap applied to SkyNoixture before compositing."),
    noixtureDrift: N("Overlay drift", "noixture", 0.12, -1, 1, 0.01, -4, 4, "Animation drift speed of the SkyNoixture texture field."),
    maskSourceMix: N("Source mix", "mask", 0.5, 0, 1, 0.01, 0, 1, "Crossfade weight between mask source A and B before mask-mix processing."),
    maskBrightness: N("Mask brightness", "mask", 0, -1, 1, 0.01, -4, 4, "Adds an offset to the generated mask before thresholding."),
    maskContrast: N("Mask contrast", "mask", 1, 0, 3, 0.01, 0, 8, "Expands or compresses mask values around mid grey."),
    maskGamma: N("Mask gamma", "mask", 1, 0.2, 3, 0.01, 0.05, 8, "Power-law shaping for the generated mask."),
    maskThreshold: N("Mask threshold", "mask", 0, 0, 1, 0.01, 0, 1, "Threshold centre. Set softness high for a continuous mask."),
    maskSoftness: N("Mask softness", "mask", 0.5, 0, 0.5, 5e-3, 0, 1, "Width of the smooth threshold transition; 0 is a hard threshold."),
    maskScale: N("Mask scale", "mask", 1, 0.1, 4, 0.01, 0.05, 16, "Spatial scale used by procedural mask sources."),
    maskDrift: N("Mask drift", "mask", 0, -1, 1, 0.01, -4, 4, "Animation drift applied to procedural mask sources."),
    modAmplitude: N("AMP", "modulation", 25, 0, 100, 1, 0, 100),
    modHz: N("Hz", "modulation", 0.5, -3, 3, 0.01, -6, 6),
    modWidthMin: N("Width low %", "modulation", -100, -100, 100, 1, -100, 100),
    modWidthMax: N("Width high %", "modulation", 100, -100, 100, 1, -100, 100),
    modOffset: N("Offset", "modulation", 0, -100, 100, 1, -100, 100),
    lutRandomScale: N("Palette variation %", "lut", 25, 0, 100, 1, 0, 100)
  });
  var CHOICES = Object.freeze({
    ...KINETIC_CHOICES,
    ...Object.fromEntries(["volumeMask", "depthMask", "distortionMask", "feedbackMask", "positiveMask", "darkMask", "colourMask"].map((k) => [k, ["router", ...MASK_SOURCES]])),
    sceneMode: ["liquid", "planet", "field", "mesh"],
    meshAsset: ["showcase", "d20", "imported"],
    projectionA: PROJECTION_MAPPINGS,
    projectionB: PROJECTION_MAPPINGS,
    projectionMaskSource: PROJECTION_MASKS,
    projectionWrap: PROJECTION_WRAP_MODES,
    reflectionProjection: PROJECTION_REFLECTION_CHOICES,
    maskProjection: PROJECTION_LAYER_CHOICES,
    displacementProjection: PROJECTION_LAYER_CHOICES,
    patternProjection: PROJECTION_LAYER_CHOICES,
    foamProjection: PROJECTION_LAYER_CHOICES,
    emissionProjection: PROJECTION_LAYER_CHOICES,
    meshSpikeMode: ["leave", "relax", "clamp", "cull"],
    envMode: ["plasma", "hdri"],
    upsampling: UPSAMPLERS,
    upsamplingStageB: ["none", ...UPSAMPLERS],
    processingStage: FILTER_STAGES,
    cloudBlend: BLEND_MODES,
    noixtureMode: ["perlin", "billow", "ridge", "weave"],
    noixtureBlend: BLEND_MODES,
    mixerBlend: BLEND_MODES,
    foamBlend: BLEND_MODES,
    maskSourceA: MASK_SOURCES,
    maskSourceB: MASK_SOURCES,
    maskMixMode: MASK_MIX_MODES,
    modWave: ["sine", "smooth-triangle", "loop-noise", "wander-noise"]
  });
  var BOOLEAN_KEYS = [...KINETIC_BOOLEAN_KEYS, "meshRetessellate", "meshPreserveBoundary", "meshPreserveHardEdges", "modEnabled", "paused", "showSky", "mixerEnabled", "noixtureEnabled", "maskEnabled", "maskInvert", "maskMixer", "maskNoixture", "maskClouds", "maskFoam", "ambientEnabled", "emissiveEnabled", "spotEnabled"];
  var COLOR_KEYS = [...KINETIC_COLOR_KEYS, "bodyColor", "foamColor", "uiBackground", "noixtureColor", "ambientColor", "emissiveColor", "spotColor"];
  var DEFAULTS = Object.freeze({ ...KINETIC_DEFAULTS, volumeMask: "constant", depthMask: "constant", distortionMask: "constant", feedbackMask: "constant", positiveMask: "constant", darkMask: "depth-edge", colourMask: "scene-depth", ...Object.fromEntries(Object.entries(PARAMETERS).map(([k, s]) => [k, s.value])), sceneMode: "liquid", envMode: "plasma", upsampling: "bicubic", upsamplingStageB: "catmull-rom", processingStage: "mid", cloudBlend: "screen", noixtureMode: "billow", noixtureBlend: "soft-light", mixerBlend: "normal", foamBlend: "normal", maskSourceA: "mixed-luma", maskSourceB: "billow", maskMixMode: "mix", modWave: "sine", modEnabled: false, mixerEnabled: false, noixtureEnabled: false, maskEnabled: false, maskInvert: false, maskMixer: true, maskNoixture: false, maskClouds: false, maskFoam: false, paused: false, showSky: true, ambientEnabled: true, emissiveEnabled: true, spotEnabled: true, bodyColor: "081018", foamColor: "CFFFE8", noixtureColor: "D7E6FF", ambientColor: "A9C6FF", emissiveColor: "9BE8FF", spotColor: "FFF1C6", uiBackground: "071014", lutSlot: 0, meshAsset: "showcase", projectionA: "planar-xz", projectionB: "octahedral", projectionMaskSource: "constant", projectionWrap: "none", reflectionProjection: "environment", maskProjection: "master", displacementProjection: "master", patternProjection: "master", foamProjection: "master", emissionProjection: "master", meshSpikeMode: "relax", meshRetessellate: true, meshPreserveBoundary: true, meshPreserveHardEdges: true, modTargets: ["speed"] });
  var clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // src/core/lut.js
  var srgbToLinear = (x) => x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  function hexRGB(hex) {
    const s = String(hex).replace(/^#/, "");
    if (!/^[\da-f]{6}$/i.test(s)) throw new Error("A colour must have six hexadecimal digits.");
    return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
  }
  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a += 1831565813;
      let t = a;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // src/render/kinetic/quality.js
  function effectiveCloudCacheResolution(s) {
    const requested = Math.max(16, Math.min(256, Math.round(+s.procCloudCacheRes || 96)));
    const budget = Math.max(64, +s.textureBudgetMB || 768) * 1024 ** 2;
    const maxN = Math.max(16, Math.floor(Math.cbrt(budget * 0.35 / 16)));
    return Math.min(requested, maxN);
  }
  function hasKineticWork(s) {
    return s.depthEnabled || s.volumeEnabled || s.procCloudEnabled || s.distortionEnabled || s.feedbackEnabled || s.positiveEnabled || s.darkEnabled || s.colourEnabled || s.temporalEnabled || s.temporalSamples !== "off" || s.kineticDebug !== "final" || s.maskEnabled && [s.maskSourceA, s.maskSourceB].some((v) => /^(scene-|inverse-|depth-|normal-|surface-|volume-|history-|feedback|silhouette|chamber-|silicon-|plasma-|ion-|gas-|rf-)/.test(v));
  }
  function textureBytesPerPixel(s, msaa = Number(s.msaa) || 1) {
    let b = 8 + 4 * msaa + (msaa === 4 ? 32 : 0);
    b += 4 + (msaa === 4 ? 16 : 0);
    if (hasKineticWork(s)) b += 16 + 16 + 8 + 8 + 16 / 3;
    if (s.temporalEnabled || s.temporalSamples !== "off") b += 20;
    if (s.feedbackEnabled) b += 20 / (+s.feedbackResolution) ** 2 + 4;
    if (s.volumeEnabled) b += (20 + (s.volumeTemporal ? 24 : 0)) / (+s.volumeRenderScale) ** 2;
    if (s.procCloudEnabled) b += 8 / Math.max(1, +s.procCloudRenderScale || 1) ** 2;
    if (s.positiveEnabled || s.darkEnabled) b += 48 / (+s.bloomResolution) ** 2;
    return b;
  }
  function planRenderSize(s, cssWidth, cssHeight, dpr = 1, limits = { maxTextureDimension2D: 8192 }) {
    const limit = Math.max(1, limits.maxTextureDimension2D || 8192), pixelRatio = Math.max(0.1, Math.min(dpr || 1, 1.5));
    const wantedOutputWidth = Math.max(1, Math.round(cssWidth * pixelRatio)), wantedOutputHeight = Math.max(1, Math.round(cssHeight * pixelRatio));
    const msaa = +s.msaa === 4 ? 4 : 1, area = [1, 2, 4, 8].includes(+s.ssaaArea) ? +s.ssaaArea : 1, bpp = textureBytesPerPixel(s, msaa);
    const cloudN = s.procCloudEnabled ? effectiveCloudCacheResolution(s) : 0;
    const fixed = 32 * 1024 ** 2 + (s.volumeEnabled ? Math.ceil((+s.volumeResolution) ** 3 * 8 * 3 * 8 / 7) : 0) + (cloudN ? Math.ceil(cloudN ** 3 * 8 * 2) : 0);
    const budget = Math.max(64, s.textureBudgetMB || 768) * 1024 ** 2;
    const usable = Math.min(budget * 0.95, Math.max(budget * 0.68, fixed + 2 * 1024 ** 2));
    const outputPixels = Math.max(1, (usable - fixed) * 0.4 / 12);
    const outputScale = Math.min(1, limit / Math.max(wantedOutputWidth, wantedOutputHeight), Math.sqrt(outputPixels / (wantedOutputWidth * wantedOutputHeight)));
    const outputWidth = Math.max(1, Math.floor(wantedOutputWidth * outputScale)), outputHeight = Math.max(1, Math.floor(wantedOutputHeight * outputScale));
    const outputBytes = outputWidth * outputHeight * 12, axis = s.renderScale * Math.sqrt(area), wantW = Math.max(1, outputWidth * axis), wantH = Math.max(1, outputHeight * axis);
    const pixelsByMemory = Math.max(1, (usable - fixed - outputBytes) / bpp), pixels = Math.min((s.maxRenderMP || 32) * 1e6, pixelsByMemory);
    const scale = Math.min(1, Math.sqrt(pixels / (wantW * wantH)), limit / Math.max(wantW, wantH));
    const width = Math.max(1, Math.floor(wantW * scale)), height = Math.max(1, Math.floor(wantH * scale));
    return { width, height, outputWidth, outputHeight, requestedOutputWidth:wantedOutputWidth, requestedOutputHeight:wantedOutputHeight, requestedRenderWidth:Math.round(wantW), requestedRenderHeight:Math.round(wantH), msaa, requestedSSAA: area, effectivePixelFactor: width * height / (outputWidth * outputHeight), effectiveSSAA: width * height / (outputWidth * outputHeight * s.renderScale * s.renderScale), limited: scale < 0.999 || outputScale < 0.999, outputLimited: outputScale < 0.999, estimatedBytes: Math.ceil(width * height * bpp + fixed + outputBytes), budgetBytes: budget, transitionReserveBytes: Math.max(0, Math.floor(budget - usable)), signature: [width, height, outputWidth, outputHeight, msaa].join(":") };
  }
  function samplerDescriptor(mode = "trilinear") {
    const af = mode.startsWith("af") ? Math.min(16, Math.max(1, Number(mode.slice(2)) || 1)) : 1;
    return { addressModeU: "repeat", addressModeV: "repeat", magFilter: mode === "nearest" ? "nearest" : "linear", minFilter: mode === "nearest" ? "nearest" : "linear", mipmapFilter: mode === "nearest" || mode === "bilinear" ? "nearest" : "linear", maxAnisotropy: af };
  }
  function halton(index, base) {
    let f = 1, r = 0;
    for (let i = index; i > 0; i = Math.floor(i / base)) {
      f /= base;
      r += f * (i % base);
    }
    return r;
  }
  var BLUE_NOISE_JITTER = Object.freeze([[-0.25, -0.25], [0.25, 0.25], [0.256008877, -0.250397037], [-0.254206806, 0.260509522], [-0.013691864, 8554049e-9], [-0.487563948, -6140029e-9], [-0.486898847, -0.486908473], [132751e-9, 0.493173982], [0.253511477, 2799217e-9], [-725857e-9, -0.256920087], [0.25249268, 0.487934109], [0.493299145, 0.26202868], [-0.242112425, -0.485012061], [0.011077499, 0.249375754], [-0.260469627, -0.019397632], [-0.486616557, -0.238686903], [0.125635534, -0.128682564], [0.380289321, 0.128831299], [-0.360691911, 0.394337678], [0.123085816, -0.380592349], [0.366029205, -0.384434256], [0.379636183, -0.12720244], [-0.38214392, 0.141595945], [-0.115882356, 0.36672444], [-0.156396516, 0.114269809], [0.384011679, 0.385966897], [-0.120264016, -0.372162635], [-0.113537794, -0.128891878], [0.123221671, 0.376663319], [0.129888132, 0.122498005], [-0.381974838, -0.357926995], [-0.382409329, -0.123602205]].map(Object.freeze));
  function frameJitter(frame, s) {
    if (s.temporalSamples === "off") return [0, 0];
    const count = Math.max(2, +s.temporalSamples || 2), i = frame % count, scale = s.jitterScale;
    let x = 0, y = 0;
    switch (s.jitterPattern) {
      case "checker2":
        x = (i % 2 + 0.5) / 2 - 0.5;
        y = (Math.floor(i / 2) % 2 + 0.5) / 2 - 0.5;
        break;
      case "checker4":
        x = (i % 4 + 0.5) / 4 - 0.5;
        y = (Math.floor(i / 4) % 4 + 0.5) / 4 - 0.5;
        break;
      case "fixed":
        break;
      case "ign":
        x = i * 0.754877666 % 1 - 0.5;
        y = i * 0.569840296 % 1 - 0.5;
        break;
      case "blue-noise":
        [x, y] = BLUE_NOISE_JITTER[i % 32];
        break;
      default:
        x = halton(i + 1, 2) - 0.5;
        y = halton(i + 1, 3) - 0.5;
    }
    return [x * scale, y * scale];
  }
  function jitterMatrix(matrix, jitter, width, height) {
    const m = new Float32Array(matrix), x = 2 * jitter[0] / width, y = -2 * jitter[1] / height;
    for (let c = 0; c < 4; c++) {
      m[c * 4] += x * m[c * 4 + 3];
      m[c * 4 + 1] += y * m[c * 4 + 3];
    }
    return m;
  }
  function cameraDiscontinuity(previous, current) {
    if (!previous) return true;
    return previous.mode !== current.mode || Math.hypot(...current.position.map((x, i) => x - previous.position[i])) > Math.max(30, current.orbit * 0.3) || current.forward.reduce((a, x, i) => a + x * previous.forward[i], 0) < 0.78;
  }

  // src/render/kinetic/common.js
  var KINETIC_UNIFORM_BYTES = 80 * 16;
  var code = (key, value) => Math.max(0, CHOICES[key]?.indexOf(value) ?? 0);
  var maskCode = (value) => value === "router" ? -1 : Math.max(0, MASK_SOURCES.indexOf(value));
  function packKinetic(s, r, graph, dt) {
    const p = new Float32Array(320), put = (i, v) => p.set(v, i * 4), rgb = (h) => hexRGB(h).map(srgbToLinear), a = r.uniforms;
    p.set(graph.previousVP || a.subarray(0, 16), 0);
    put(4, [...a.subarray(16, 19), graph.time]);
    put(5, [...a.subarray(20, 24)]);
    put(6, [...a.subarray(24, 28)]);
    put(7, [...a.subarray(28, 31), Math.max(4e3, s.drawDistance * 1.8)]);
    put(8, [...graph.previousCamera || a.subarray(16, 19), graph.historyValid ? 1 : 0]);
    put(9, [r.width, r.height, r.frames, s.paused ? 0 : Math.min(0.25, Math.max(1 / 240, dt))]);
    put(10, [...r.frameJitter || [0, 0], ...graph.previousJitter || [0, 0]]);
    put(11, [s.depthNear, s.depthFar, s.depthGamma, s.depthInvert ? 1 : 0]);
    put(12, [s.depthBands, s.depthQuantize, s.depthPhase + graph.time * s.depthDrift, s.depthRadius]);
    put(13, [s.depthEdge, s.depthSoftness, s.depthThreshold, s.depthPyramidEnabled ? 1 : 0]);
    put(14, [s.temporalWeight, s.temporalDepthReject, s.temporalLumaReject, s.temporalClamp]);
    put(15, [s.temporalSamples === "off" ? 32 : +s.temporalSamples, s.temporalResponse, 0, 0]);
    put(16, [+s.volumeResolution, +s.volumeSteps, +s.volumeRenderScale, code("volumeSpace", s.volumeSpace)]);
    put(17, [s.volumeDensity, s.volumeCoverage, s.volumeThreshold, s.volumeSoftness]);
    put(18, [s.volumeScale, s.volumeDetail, s.volumeWarp, s.volumePower]);
    put(19, [s.volumeQuantize, s.volumeDropout, code("volumeDitherType", s.volumeDitherType), s.volumeDither]);
    put(20, [s.volumePhaseSpeed, s.volumeEmission, s.volumeAbsorption, s.volumeRim]);
    put(21, [...rgb(s.volumeColor), s.volumeEnvironment]);
    put(22, [...rgb(s.volumeLightColor), s.volumeAmbient]);
    put(23, [s.volumeShellOffset, s.volumeShellThickness, s.volumeRange, s.volumeSize]);
    put(24, [s.volumeOffsetX, s.volumeOffsetY, s.volumeOffsetZ, code("volumeSource", s.volumeSource)]);
    put(25, [code("volumeLighting", s.volumeLighting), s.volumeLightSteps, s.volumeAttenuation, s.volumeSpeed]);
    put(26, [code("volumeShape", s.volumeShape), s.volumeInvert ? 1 : 0, s.volumePhase, s.volumePosterize]);
    put(27, [s.volumeMicrodetail, code("volumeMicroSource", s.volumeMicroSource), s.volumeCellEdges, s.volumeMicroScale]);
    put(28, [...a.subarray(136, 139), s.volumeRim]);
    put(29, [graph.volume?.blend ?? 1, s.volumeInterpolate ? 1 : 0, s.volumeInterpolation === "nearest" ? 0 : 1, s.volumeSlices]);
    put(30, [code("volumeBlend", s.volumeBlend), s.volumeAmount, s.volumeDepthClip ? 1 : 0, s.volumeDepthSoftness]);
    put(31, [code("depthOperator", s.depthOperator), s.depthAmount, 0, code("depthBlend", s.depthBlend)]);
    put(32, [...rgb(s.depthColor), s.depthHue]);
    put(33, [s.distortionStrength, s.distortionScale, s.distortionDepth, s.distortionThreshold]);
    put(34, [s.distortionChromatic, s.distortionR, s.distortionG, s.distortionB]);
    put(35, [code("distortionSource", s.distortionSource), s.distortionPhase, s.distortionDirection * Math.PI / 180, s.distortionDrift]);
    put(36, [s.feedbackAmount, s.feedbackDecay, s.feedbackGain, s.feedbackHue * Math.PI / 180]);
    put(37, [s.feedbackZoom, s.feedbackRotation * Math.PI / 180, s.feedbackX, s.feedbackY]);
    put(38, [s.feedbackWarp, s.feedbackDepthReject ? 1 : 0, code("feedbackBlend", s.feedbackBlend), maskCode(s.feedbackMask)]);
    put(39, [s.positiveAmount, s.positiveThreshold, s.positiveRadius, maskCode(s.positiveMask)]);
    put(40, [s.darkAmount, s.darkThreshold, s.darkRadius, maskCode(s.darkMask)]);
    put(41, [s.colourAmount, s.colourPhase, s.colourSpeed, maskCode(s.colourMask)]);
    put(42, [maskCode(s.maskSourceA), maskCode(s.maskSourceB), s.maskSourceMix, Math.max(0, MASK_MIX_MODES.indexOf(s.maskMixMode))]);
    put(43, [s.maskBrightness, s.maskContrast, s.maskGamma, s.maskThreshold]);
    put(44, [s.maskSoftness, s.maskInvert ? 1 : 0, s.maskEnabled ? 1 : 0, s.maskScale]);
    put(45, [maskCode(s.volumeMask), maskCode(s.depthMask), maskCode(s.distortionMask), s.volumeUseMask ? 1 : 0]);
    put(46, [code("kineticDebug", s.kineticDebug), Math.min(s.debugMip, Math.max(0, (graph.aux?.mipCount || 1) - 1)), s.feedbackThreshold, s.distortionDepthGuard ? 1 : 0]);
    put(47, [code("downsampleFilter", s.downsampleFilter), r.outputWidth, r.outputHeight, graph.aux?.mipCount || 1]);
    put(48, [code("volumeSourceB", s.volumeSourceB), s.volumeSourceMix, code("volumeGeneratorBlend", s.volumeGeneratorBlend), s.volumeStepQuantize]);
    put(49, [s.projectionScaleX, s.projectionScaleY, s.projectionScaleZ, s.meshScale]);
    put(50, [s.projectionOffsetX, s.projectionOffsetY, s.projectionOffsetZ, code("projectionA", s.projectionA)]);
    put(51, [s.noixtureScale, s.noixtureContrast, code("noixtureMode", s.noixtureMode), s.noixtureDrift]);
    put(52, [s.mixerMix, r.hdriAvailable ? 1 : 0, s.envMode === "hdri" ? 1 : 0, s.mixerEnabled ? 1 : 0]);
    put(53, [s.feedbackPersistence, 0, 0, 0]);
    const rad = Math.PI / 180;
    put(54, [s.projectionOriginX, s.projectionOriginY, s.projectionOriginZ, s.projectionQuantize]);
    put(55, [s.projectionRotationX * rad, s.projectionRotationY * rad, s.projectionRotationZ * rad, 0]);
    put(56, [s.projectionScaleX, s.projectionScaleY, s.projectionScaleZ, s.projectionSharpness]);
    put(57, [s.projectionOffsetX, s.projectionOffsetY, s.projectionOffsetZ, s.projectionWarp]);
    put(58, [code("projectionA", s.projectionA), code("projectionB", s.projectionB), s.projectionMix, code("projectionMaskSource", s.projectionMaskSource)]);
    put(59, [s.projectorFov * rad, s.projectionDisplacement, s.meshScale, s.projectionDisplacementSafety]);
    put(60, [s.projectionDriftX, s.projectionDriftY, code("projectionWrap", s.projectionWrap), 0]);
    put(61, [s.procCloudDensity, s.procCloudCoverage, s.procCloudScale, s.procCloudAltitude]);
    put(62, [s.procCloudDetail, s.procCloudShadowDark, s.procCloudSunIntensity, s.procCloudHeight]);
    put(63, [graph.cloud?.blend ?? 1, s.procCloudCacheSmooth, s.procCloudSkipLight ? 1 : 0, s.procCloudOpacity]);
    put(64, [s.procCloudCenterX, s.procCloudCenterY, s.procCloudCenterZ, s.procCloudRaySteps]);
    put(65, [s.procCloudSizeX, s.procCloudSizeY, s.procCloudSizeZ, s.procCloudLightSteps]);
    put(66, [s.procCloudDepthClip ? 1 : 0, s.procCloudDepthSoftness, s.procCloudShowBounds ? 1 : 0, s.procCloudEditActive ? 1 : 0]);
    put(67, [graph.cloud?.cloudTime ?? graph.time * s.procCloudWindSpeed, s.procCloudCacheRes, s.procCloudCacheUpdate, s.procCloudRenderScale]);
    put(68, [code("procCloudTransformMode", s.procCloudTransformMode), code("procCloudTransformAxis", s.procCloudTransformAxis), s.procCloudDragSensitivity, 0]);
    put(69, [...Array.isArray(s.cloudRotation) ? s.cloudRotation : [0, 0, 0], 0]);
    put(70, Array.isArray(s.cloudNoise) ? s.cloudNoise : [0, 0, 0, 0]);
    put(71, Array.isArray(s.chamberField) ? s.chamberField : [0, 0, 0, 0]);
    put(72, [0, 0, 0, 0]);
    if (!s.paused && (graph.volumeActive || graph.cloudActive)) p.set(frameJitter(r.frames, s), 72 * 4);
    return p;
  }
  var COMMON = (
    /*wgsl*/
    `
struct Params { p:array<vec4f,80> }; @group(0) @binding(0) var<uniform> k:Params;
@group(0) @binding(1) var samp:sampler;
@group(0) @binding(2) var image:texture_2d<f32>;
@group(0) @binding(3) var depthTex:texture_2d<f32>;
@group(0) @binding(4) var auxTex:texture_2d<f32>;
@group(0) @binding(5) var volumeTex:texture_2d<f32>;
@group(0) @binding(6) var signalTex:texture_2d<f32>;
@group(0) @binding(7) var historyTex:texture_2d<f32>;
@group(0) @binding(8) var historyDepth:texture_2d<f32>;
@group(0) @binding(9) var feedbackTex:texture_2d<f32>;
@group(0) @binding(10) var atlasTex:texture_2d<f32>;
@group(0) @binding(11) var environmentTex:texture_2d<f32>;
@group(0) @binding(12) var lutTex:texture_2d<f32>;
@group(0) @binding(13) var noiseTex:texture_2d<f32>;
@group(0) @binding(14) var pyramidTex:texture_2d<f32>;
@group(0) @binding(15) var extraTex:texture_2d<f32>;
@group(0) @binding(16) var routerTex:texture_2d<f32>;
@group(0) @binding(17) var hdriTex:texture_2d<f32>;
struct Q { @builtin(position) position:vec4f,@location(0) uv:vec2f };
@vertex fn quad(@builtin(vertex_index) i:u32)->Q{let p=vec2f(f32((i<<1u)&2u),f32(i&2u));var o:Q;o.position=vec4f(p*2.0-1.0,0.0,1.0);o.uv=vec2f(p.x,1.0-p.y);return o;}
fn sat(x:f32)->f32{return clamp(x,0.0,1.0);}
fn luminance(c:vec3f)->f32{return dot(c,vec3f(.2126,.7152,.0722));}
fn bounded(c:vec4f)->vec4f{return clamp(c,vec4f(0.0),vec4f(60000.0));}
fn hash(p:vec3f)->f32{return fract(sin(dot(p,vec3f(127.1,311.7,74.7)))*43758.5453);}
fn at(t:texture_2d<f32>,uv:vec2f)->vec4f{let dim=vec2i(textureDimensions(t));return textureLoad(t,clamp(vec2i(floor(uv*vec2f(dim))),vec2i(0),dim-1),0);}
fn tap(t:texture_2d<f32>,uv:vec2f)->vec4f{return textureSampleLevel(t,samp,clamp(uv,vec2f(0.0),vec2f(1.0)),0.0);}
fn linearLoad(t:texture_2d<f32>,uv:vec2f)->vec4f{let d=vec2i(textureDimensions(t));let p=uv*vec2f(d)-.5;let i=vec2i(floor(p));let f=fract(p);return mix(mix(textureLoad(t,clamp(i,vec2i(0),d-1),0),textureLoad(t,clamp(i+vec2i(1,0),vec2i(0),d-1),0),f.x),mix(textureLoad(t,clamp(i+vec2i(0,1),vec2i(0),d-1),0),textureLoad(t,clamp(i+vec2i(1,1),vec2i(0),d-1),0),f.x),f.y);}
fn depthAt(uv:vec2f)->f32{return at(depthTex,uv).r;}
fn remapDepth(d:f32)->f32{let delta=k.p[11].y-k.p[11].x;let denom=select(max(delta,.0001),min(delta,-.0001),delta<0.0);var x=pow(sat((d-k.p[11].x)/denom),1.0/max(.05,k.p[11].z));if(k.p[11].w>.5){x=1.0-x;}return x;}
fn gate(x:f32,t:f32,w:f32)->f32{if(w<.00001){return select(0.0,1.0,x>=t);}return smoothstep(t-w,t+w,x);}
fn depthGrad(uv:vec2f)->vec2f{let px=max(1.0,k.p[12].w)/k.p[9].xy;let d=max(1.0,depthAt(uv));return vec2f(depthAt(uv+vec2f(px.x,0.0))-depthAt(uv-vec2f(px.x,0.0)),depthAt(uv+vec2f(0.0,px.y))-depthAt(uv-vec2f(0.0,px.y)))/d;}
fn depthEdge(uv:vec2f)->f32{return sat(length(depthGrad(uv))*k.p[13].x);}
fn normalEdge(uv:vec2f)->f32{let px=max(1.0,k.p[12].w)/k.p[9].xy;let n=at(auxTex,uv).xyz;return sat(length(n-at(auxTex,uv+vec2f(px.x,0.0)).xyz)+length(n-at(auxTex,uv+vec2f(0.0,px.y)).xyz));}
fn depthBand(uv:vec2f)->f32{return gate(.5+.5*sin((remapDepth(depthAt(uv))*k.p[12].x+k.p[12].z)*6.2831853),k.p[13].z,k.p[13].y);}
fn ray(uv:vec2f)->vec3f{let q=uv-k.p[10].xy/k.p[9].xy;return normalize(k.p[7].xyz+k.p[5].xyz*(q.x*2.0-1.0)*k.p[5].w*k.p[6].w+k.p[6].xyz*(1.0-q.y*2.0)*k.p[6].w);}
fn previousUV(uv:vec2f,d:f32)->vec3f{let w=k.p[4].xyz+ray(uv)*d;let vp=mat4x4f(k.p[0],k.p[1],k.p[2],k.p[3]);let clip=vp*vec4f(w,1.0);if(clip.w<=.00001){return vec3f(-1.0,-1.0,0.0);}return vec3f(clip.xy/clip.w*vec2f(.5,-.5)+.5,length(w-k.p[8].xyz));}
fn historyConfidence(uv:vec2f,d:f32)->f32{if(k.p[8].w<.5||any(uv<vec2f(0.0))||any(uv>vec2f(1.0))){return 0.0;}let old=at(historyDepth,uv).r;let isSky=d>=k.p[7].w*.98;let wasSky=old>=k.p[7].w*.98;if(isSky!=wasSky){return 0.0;}if(isSky){return 1.0;}return 1.0-gate(abs(old-d)/max(1.0,d),k.p[14].y,k.p[14].y*.35);}
fn hue(c:vec3f,angle:f32)->vec3f{let axis=normalize(vec3f(1.0));let co=cos(angle);return max(vec3f(0.0),c*co+cross(axis,c)*sin(angle)+axis*dot(axis,c)*(1.0-co));}
fn blend(base:vec3f,src:vec3f,mode:f32)->vec3f{let m=i32(round(mode));if(m==1){return base+src;}if(m==2){return base+src-base*src/max(vec3f(1.0),max(base,src));}if(m==3){return base*src;}if(m==4){return abs(base-src);}if(m==5){return max(base,src);}if(m==6){return min(base,src);}return src;}
fn source(code:f32,uv:vec2f)->f32{
 let c=i32(round(code));if(c<0){return tap(routerTex,uv).b;}if(c==0){return 1.0;}
 // The reactor has no external HDRI. Its spare texture slot carries the
 // visibility-tested wafer ID, ion emission, gas streams and RF flux.
 if(c>=30){
   let layers=tap(hdriTex,uv);
   if(c==30){return smoothstep(.01,.20,layers.r)*(1.-smoothstep(.40,.85,layers.r));}
   if(c==31){return smoothstep(.30,.96,layers.r);}
   if(c==32){return sat(max(tap(signalTex,uv).r,tap(volumeTex,uv).a));}
   if(c==33){return sat(layers.g);}
   if(c==34){return sat(layers.b);}
   return sat(layers.a);
 }
 if(c==2&&k.p[52].y<.5){return 0.0;}
 if(c==1){return luminance(tap(environmentTex,uv).rgb);}if(c==2){return luminance(tap(hdriTex,uv).rgb);}if(c==3){let m=select(k.p[52].z,k.p[52].x,k.p[52].w>.5)*k.p[52].y;return luminance(mix(tap(environmentTex,uv).rgb,tap(hdriTex,uv).rgb,m));}let q=fract((uv-.5)*max(.01,k.p[44].w)+.5+k.p[4].w*.01);let a=tap(atlasTex,fract(q*7.0));
 if(c==4){return sat((a.g-.5)*k.p[51].y+.5);}if(c==5){return gate(a.r*.6+a.g*.4,.5,.2);}if(c==6){return a.r;}if(c==7){return a.g;}if(c==8){return a.b;}if(c==9){return a.a;}if(c==10){return q.y;}if(c==11){return sat(1.0-length(q-.5)*1.41421356);}
 let d=remapDepth(depthAt(uv));if(c==12){return d;}if(c==13){return 1.0-d;}if(c==14){return depthEdge(uv);}if(c==15){return depthBand(uv);}if(c==16){return .5+.5*sin((d*k.p[12].x+k.p[12].z)*6.2831853);}if(c==17){return floor(d*k.p[12].y)/max(1.0,k.p[12].y-1.0);}if(c==18){return sat(length(depthGrad(uv)));}
 if(c==19){let level=i32(min(k.p[47].w-1.0,floor(log2(max(1.0,k.p[12].w)))));let dim=textureDimensions(pyramidTex,level);let nearD=textureLoad(pyramidTex,clamp(vec2i(uv*vec2f(dim)),vec2i(0),vec2i(dim)-1),level).r;return max(depthEdge(uv),sat((depthAt(uv)-nearD)/max(1.0,depthAt(uv))*k.p[13].x));}
 let aux=at(auxTex,uv);if(c==20){return sat(abs(dot(aux.xyz,-ray(uv))));}if(c==21){return normalEdge(uv);}if(c==22){return sat(aux.a);}let v=tap(signalTex,uv);if(c==23){return sat(v.r);}if(c==24){return sat(v.g);}if(c==25){return sat(v.b);}if(c==26){return sat(v.a);}if(c==27){return sat(luminance(tap(historyTex,uv).rgb));}if(c==28){return sat(abs(luminance(tap(image,uv).rgb)-luminance(tap(historyTex,uv).rgb)));}return sat(luminance(tap(feedbackTex,uv).rgb));
}
fn routed(uv:vec2f)->vec3f{let a=source(k.p[42].x,uv);let b=source(k.p[42].y,uv);let m=k.p[42].z;let mode=i32(round(k.p[42].w));var x=mix(a,b,m);if(mode==1){x=a*b;}if(mode==2){x=1.0-(1.0-a)*(1.0-b);}if(mode==3){x=a+b*m;}if(mode==4){x=abs(a-b*m);}if(mode==5){x=min(a,b);}if(mode==6){x=max(a,b);}x=pow(max(0.0,(x-.5)*k.p[43].y+.5+k.p[43].x),1.0/max(.05,k.p[43].z));if(k.p[44].x<.499){x=gate(x,k.p[43].w,k.p[44].x);}x=sat(x);if(k.p[44].y>.5){x=1.0-x;}return vec3f(a,b,x);}
fn effectMask(code:f32,uv:vec2f)->f32{if(code<-.5){return routed(uv).z;}return sat(source(code,uv));}
// Check both ends so a warped background sample cannot pull a bolt or flange
// into its neighbouring pixels. Use the same coverage as the chamber-wall mask.
fn touchesHardware(uv:vec2f,q:vec2f)->bool{return max(source(30.,uv),source(30.,q))>.5;}
fn guardedOffset(uv:vec2f,offset:vec2f)->vec2f{
 let q=clamp(uv+offset,vec2f(0.),vec2f(1.));
 if(k.p[46].w<.5){return q;}
 if(touchesHardware(uv,q)){return uv;}
 let d=depthAt(uv);let other=depthAt(q);
 return mix(uv,q,1.-gate(abs(other-d)/max(1.,d),.08,.04));
}
fn stochastic(pixel:vec2f,kind:f32,phase:f32)->f32{let c=i32(round(kind));if(c==4){return .5;}if(c==1){let v=vec2u(pixel)%vec2u(4u);let b=(v.x&1u)*2u+(v.y&1u);let a=((v.x>>1u)&1u)*2u+((v.y>>1u)&1u);let ranks=array<u32,4>(0u,2u,3u,1u);return fract((f32(ranks[b]*4u+ranks[a])+.5)/16.0+phase*.61803399);}if(c==2){let dim=vec2f(textureDimensions(noiseTex));return fract(at(noiseTex,fract((pixel+vec2f(17.0,29.0)*phase)/dim)).r+phase*.61803399);}if(c==3){return hash(vec3f(pixel,phase));}return fract(52.9829189*fract(dot(pixel+phase*vec2f(5.588238,5.588238),vec2f(.06711056,.00583715))));}
`
  );
  function createCommonLayout(d) {
    return d.createBindGroupLayout({ label: "kinetic shared texture vocabulary", entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "uniform", minBindingSize: KINETIC_UNIFORM_BYTES } }, { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } }, ...Array.from({ length: 16 }, (_, i) => ({ binding: i + 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: [3, 8, 14, 15].includes(i + 2) ? "unfilterable-float" : "float" } }))] });
  }

  // src/render/kinetic/volume-shaders.js
  var NOISE = (
    /*wgsl*/
    `
fn sat(x:f32)->f32{return clamp(x,0.0,1.0);}
fn hash(p:vec3f)->f32{return fract(sin(dot(p,vec3f(127.1,311.7,74.7)))*43758.5453);}
fn grad(p:vec3f)->vec3f{return normalize(vec3f(hash(p),hash(p+19.7),hash(p-31.3))*2.0-1.0+vec3f(.0001));}
fn perlin(p:vec3f)->f32{let cell=floor(p);let f=fract(p);let u=f*f*f*(f*(f*6.0-15.0)+10.0);var v=0.0;for(var z=0;z<2;z++){for(var y=0;y<2;y++){for(var x=0;x<2;x++){let o=vec3f(f32(x),f32(y),f32(z));let w=mix(1.0-u,u,o);v+=dot(grad(cell+o),f-o)*w.x*w.y*w.z;}}}return sat(.5+v*.85);}
fn cellular(p:vec3f)->vec2f{let c=floor(p);let f=fract(p);var d1=4.0;var d2=4.0;for(var z=-1;z<=1;z++){for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let o=vec3f(f32(x),f32(y),f32(z));let q=c+o;let j=vec3f(hash(q),hash(q+13.1),hash(q-21.7));let d=length(o+j-f);if(d<d1){d2=d1;d1=d;}else{d2=min(d2,d);}}}}return vec2f(d1,d2-d1);}
fn gate(x:f32,t:f32,w:f32)->f32{if(w<.00001){return select(0.0,1.0,x>=t);}return smoothstep(t-w,t+w,x);}
`
  );
  function densityShader(format = "rgba8unorm") {
    return (
      /*wgsl*/
      `
struct Params { p:array<vec4f,64> }; @group(0) @binding(0) var<uniform> k:Params;
@group(0) @binding(1) var samp:sampler;
@group(0) @binding(2) var previous:texture_3d<f32>;
@group(0) @binding(3) var outputCache:texture_storage_3d<${format},write>;
@group(0) @binding(4) var atlas:texture_2d<f32>;
@group(0) @binding(5) var environment:texture_2d<f32>;
@group(0) @binding(6) var mask:texture_2d<f32>;
@group(0) @binding(7) var<storage,read> spectral:array<vec4f>;
${NOISE}
${CACHE_PROJECTION}
fn field(code:f32,p:vec3f)->f32{let c=i32(round(code));if(c==9){return hash(floor(p));}if(c==3||c==4){let v=cellular(p);return select(sat(1.0-v.x),sat(v.y*2.5),c==4);}if(c==5){let dims=u32(sqrt(f32(arrayLength(&spectral)/2u)));let q=vec2u(fract(p.xz*.07)*f32(dims));let v=spectral[(q.y*dims+q.x)*2u];return sat(.5+v.y*.06+length(v.xz)*.02);}if(c==6){let world=p/max(.01,k.p[18].x)*k.p[23].w+k.p[24].xyz;let n=normalize(world-k.p[24].xyz+vec3f(.0001));let uv=masterMap(world,n,fract(p.xz*.17));return textureSampleLevel(atlas,samp,fract(uv),0.0).r;}if(c==7){let a=textureSampleLevel(atlas,samp,fract(p.xz*k.p[51].x*.11+k.p[4].w*k.p[51].w*.01),0.0);var v=a.r;if(k.p[51].z>.5&&k.p[51].z<1.5){v=a.g;}if(k.p[51].z>1.5){v=a.b;}return sat((v-.5)*k.p[51].y+.5);}if(c==8){let a=textureSampleLevel(environment,samp,fract(p.xy*.11+p.z*.03),0.0).rgb;return sat(dot(a,vec3f(.2126,.7152,.0722))*.2);}let v=perlin(p);if(c==1){return abs(v*2.0-1.0);}if(c==2){return 1.0-abs(v*2.0-1.0);}return v;}
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid:vec3u){let dims=textureDimensions(outputCache);if(any(gid>=dims)){return;}let uv=(vec3f(gid)+.5)/vec3f(dims);var p=(uv-.5)*k.p[18].x+vec3f(k.p[26].z)+k.p[4].w*k.p[25].w*vec3f(.31,.19,-.23);if(k.p[19].x>0.0){p=floor(p*k.p[19].x/k.p[18].x)*k.p[18].x/k.p[19].x;}p+=sin(p.yzx*1.73+p.zxy*.83)*k.p[18].z;let shape=i32(round(k.p[26].x));if(shape==4){p=1.0-abs(fract(p*.5)*2.0-1.0);}if(shape==5){p=fract(p);}
 let a=field(k.p[24].w,p);let b=field(k.p[48].x,p*1.37+3.1);let m=k.p[48].y;let mode=i32(round(k.p[48].z));var v=mix(a,b,m);if(mode==1){v=a*mix(1.0,b,m);}if(mode==2){v=sat(a+b*m);}if(mode==3){v=abs(a-b*m);}if(mode==4){v=abs(gate(a,.5,.02)-gate(b,.5,.02));}if(k.p[18].y>0.0){v=mix(v,field(k.p[24].w,p*2.03+7.7),k.p[18].y*.5);}if(shape==1){v=1.0-abs(fract(v*2.0)*2.0-1.0);}if(shape==2){v=abs(v*2.0-1.0);}if(shape==3){v=abs(v-b);}if(k.p[26].y>.5){v=1.0-v;}
 let structure=sat(abs(a-b)*2.0);v=gate(v+k.p[17].y*.5-.25,k.p[17].z,k.p[17].w);v=pow(max(v,0.0),k.p[18].w);if(k.p[26].w>=2.0){v=floor(v*(k.p[26].w-1.0)+.5)/(k.p[26].w-1.0);}if(k.p[45].w>.5){v*=textureSampleLevel(mask,samp,uv.xz,0.0).b;}
 let light=textureSampleLevel(previous,samp,uv,0.0).g;let emission=sat(structure*.75+v*v*.5);textureStore(outputCache,vec3i(gid),vec4f(sat(v),light,structure,emission));
}
`
    );
  }
  function lightShader(format = "rgba8unorm") {
    return (
      /*wgsl*/
      `
struct Params { p:array<vec4f,64> }; @group(0) @binding(0) var<uniform> k:Params;
@group(0) @binding(1) var samp:sampler;@group(0) @binding(2) var density:texture_3d<f32>;@group(0) @binding(3) var lit:texture_storage_3d<${format},write>;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid:vec3u){let dims=textureDimensions(lit);if(any(gid>=dims)){return;}let uv=(vec3f(gid)+.5)/vec3f(dims);let px=1.0/vec3f(dims);let c=textureSampleLevel(density,samp,uv,0.0);let mode=i32(round(k.p[25].x));let ld=normalize(k.p[28].xyz+vec3f(.0001));var lighting=1.0;
 if(mode==0){let g=vec3f(textureSampleLevel(density,samp,uv+vec3f(px.x,0,0),0.0).r-textureSampleLevel(density,samp,uv-vec3f(px.x,0,0),0.0).r,textureSampleLevel(density,samp,uv+vec3f(0,px.y,0),0.0).r-textureSampleLevel(density,samp,uv-vec3f(0,px.y,0),0.0).r,textureSampleLevel(density,samp,uv+vec3f(0,0,px.z),0.0).r-textureSampleLevel(density,samp,uv-vec3f(0,0,px.z),0.0).r);lighting=.3+.7*max(0.0,dot(normalize(-g+vec3f(.0001)),ld));}
 if(mode==1||mode==2){var optical=0.0;let steps=i32(k.p[25].y);for(var i=1;i<=32;i++){if(i>steps){break;}let stride=select(f32(i),pow(1.55,f32(i)),mode==2);let q=uv+ld*px*stride*2.0;if(any(q<vec3f(0.0))||any(q>vec3f(1.0))){break;}let lod=select(0.0,min(f32(textureNumLevels(density)-1u),log2(stride)),mode==2);optical+=textureSampleLevel(density,samp,q,lod).r*stride/f32(steps);}lighting=exp(-min(40.0,optical*k.p[25].z));}
 textureStore(lit,vec3i(gid),vec4f(c.r,clamp(lighting,0.0,1.0),c.b,c.a));
}
`
    );
  }
  function volumeMipShader(format = "rgba8unorm") {
    return (
      /*wgsl*/
      `
@group(0) @binding(0) var src:texture_3d<f32>;@group(0) @binding(1) var dst:texture_storage_3d<${format},write>;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid:vec3u){let dims=textureDimensions(dst);if(any(gid>=dims)){return;}let sd=textureDimensions(src);let begin=vec3i(floor(vec3f(gid)*vec3f(sd)/vec3f(dims)));let end=vec3i(ceil(vec3f(gid+1u)*vec3f(sd)/vec3f(dims)));var sum=vec4f(0.0);var count=0.0;for(var z=0;z<3;z++){for(var y=0;y<3;y++){for(var x=0;x<3;x++){let p=begin+vec3i(x,y,z);if(all(p<end)){sum+=textureLoad(src,min(p,vec3i(sd)-1),0);count+=1.0;}}}}textureStore(dst,vec3i(gid),sum/max(1.0,count));}
`
    );
  }
  var VOLUME_RAY = COMMON + /*wgsl*/
  `
@group(1) @binding(0) var cacheSampler:sampler;@group(1) @binding(1) var cacheA:texture_3d<f32>;@group(1) @binding(2) var cacheB:texture_3d<f32>;
fn cache(uvw:vec3f)->vec4f{let uv=clamp(uvw,vec3f(0.0),vec3f(1.0));var a=vec4f(0.0);var b=vec4f(0.0);if(k.p[29].z<.5){let dim=vec3i(textureDimensions(cacheA));let p=clamp(vec3i(uv*vec3f(dim)),vec3i(0),dim-1);a=textureLoad(cacheA,p,0);b=textureLoad(cacheB,p,0);}else{a=textureSampleLevel(cacheA,cacheSampler,uv,0.0);b=textureSampleLevel(cacheB,cacheSampler,uv,0.0);}return mix(a,b,select(1.0,k.p[29].x,k.p[29].y>.5));}
fn boxHit(ro:vec3f,rd:vec3f,centre:vec3f,halfSize:vec3f)->vec2f{let inv=sign(rd+vec3f(1e-8))/max(abs(rd),vec3f(1e-7));let a=(centre-halfSize-ro)*inv;let b=(centre+halfSize-ro)*inv;let lo=min(a,b);let hi=max(a,b);return vec2f(max(0.0,max(lo.x,max(lo.y,lo.z))),min(hi.x,min(hi.y,hi.z)));}
fn sphereHit(ro:vec3f,rd:vec3f,r:f32)->vec2f{let b=dot(ro,rd);let c=dot(ro,ro)-r*r;let disc=b*b-c;if(disc<0.0){return vec2f(1.0,-1.0);}let root=sqrt(disc);return vec2f(max(0.0,-b-root),-b+root);}
struct VolumeOut{@location(0) radiance:vec4f,@location(1) signals:vec4f,@location(2) depth:f32};
@fragment fn main(v:Q)->VolumeOut{
 var o:VolumeOut;o.radiance=vec4f(0.0);o.signals=vec4f(0.0);o.depth=k.p[7].w;
 let ro=k.p[4].xyz;let rd=ray(v.uv);let sceneD=depthAt(v.uv);let mode=i32(round(k.p[16].w));let origin=k.p[24].xyz;let size=k.p[23].w;var span=vec2f(0.0,k.p[23].z);let isSurface=mode==2||mode==5;
 if(mode==0){span=boxHit(ro,rd,origin,vec3f(size*.5));}
 if(mode==1){span=vec2f(max(0.0,k.p[24].z),max(0.0,k.p[24].z)+k.p[23].z);}
 if(isSurface){if(sceneD>=k.p[7].w*.98){return o;}var facing=1.0;if(mode==5){facing=max(.15,abs(dot(at(auxTex,v.uv).xyz,rd)));}let thickness=k.p[23].y/facing;span=vec2f(max(0.0,sceneD-k.p[23].x-thickness),max(0.0,sceneD-k.p[23].x));}
 if(mode==3){span=sphereHit(ro-origin,rd,max(1.0,62.0+k.p[23].x+k.p[23].y));}
 if(mode==4){span=boxHit(ro,rd,origin,vec3f(max(1.0,k.p[49].w)+k.p[23].y));}
 if(k.p[30].z>.5){span.y=min(span.y,sceneD);}if(span.y<=span.x){return o;}
 let count=i32(k.p[16].y);let stepSize=(span.y-span.x)/f32(count);let phase=floor(k.p[4].w*k.p[20].x);
 let noise=stochastic(v.position.xy,k.p[19].z,phase);
 let offset=clamp(k.p[72].x,-1.,1.)*min(noise,1.-noise);
 let jitter=select(mix(.5,noise+offset,k.p[19].w),.5,k.p[19].z>3.5);
 var trans=1.0;var color=vec3f(0.0);var signals=vec3f(0.0);var depthSum=0.0;
 for(var i=0;i<32;i++){if(i>=count||trans<.01){break;}var t=span.x+(f32(i)+jitter)*stepSize;if(k.p[29].w>=2.0){t=span.x+floor((t-span.x)/max(.0001,span.y-span.x)*k.p[29].w+.5)/k.p[29].w*(span.y-span.x);}let world=ro+rd*t;if(mode==3&&length(world-origin)<max(1.0,62.0+k.p[23].x)){continue;}
 var uvw=(world-origin)/size+.5;if(mode==1){uvw=vec3f(v.uv,(t-span.x)/max(.0001,span.y-span.x));}if(mode==4){uvw=(world-origin)/(2.0*(max(1.0,k.p[49].w)+k.p[23].y))+.5;}if(mode==6){uvw=vec3f(v.uv,t/k.p[23].z);}if(mode==7||isSurface){uvw=fract(uvw);}if(k.p[48].w>=2.0){uvw=floor(uvw*k.p[48].w+.5)/k.p[48].w;}
 let cell=floor(uvw*k.p[16].x);if(hash(cell+phase*vec3f(.37,.71,.13))<k.p[19].y){continue;}let c=cache(uvw);if(c.r<.003){continue;}let dither=stochastic(floor(v.position.xy/2.0)+cell.xy,k.p[19].z,phase);var density=c.r*k.p[17].x;if(dither>mix(1.0,c.r,k.p[19].w*.4)){continue;}
  // Optical emission is confined to the discharge between the showerhead and wafer.
  density *= (1.0-smoothstep(71.0,94.0,length(world.xz))) * smoothstep(-51.0,-39.0,world.y) * (1.0-smoothstep(35.0,54.0,world.y));
  // The ionization band sits below the coil. Sixteen showerhead streams feed
  // it; the lower, bias-dependent band follows the sheath above the wafer.
  let radius=length(world.xz);
  let coilXZ=(radius-57.)*.029;let coilY=(world.y-18.)*.042;let coilBand=exp(-coilXZ*coilXZ-coilY*coilY);
  let stream=.5+.5*cos(atan2(world.z,world.x)*16.+world.y*.013);
  let sheath=exp(-abs(world.y+43.)/(2.+3.*k.p[71].y));
  density*=.24+1.65*coilBand*(.60+stream*.40*min(1.6,k.p[71].x))+.64*sheath;
  if(k.p[30].z>.5&&k.p[30].w>0.0){density*=sat((sceneD-t)/k.p[30].w);}let alpha=1.0-exp(-min(40.0,density*stepSize*.08*max(.001,k.p[20].z)));let weight=trans*alpha;var light=c.g;
 // Nested lighting exists only behind the explicit experimental mode.
 if(k.p[25].x>3.5){var optical=0.0;for(var j=1;j<=32;j++){if(j>i32(k.p[25].y)){break;}let q=uvw+normalize(k.p[28].xyz)*f32(j)*2.0/k.p[16].x;if(any(q<vec3f(0.0))||any(q>vec3f(1.0))){break;}optical+=cache(q).r/k.p[25].y;}light=exp(-optical*k.p[25].z);}
 let edge=1.0-smoothstep(.015,.12,min(min(fract(uvw*k.p[16].x).x,fract(uvw*k.p[16].x).y),fract(uvw*k.p[16].x).z));let phaseLight=1.0+k.p[20].w*pow(abs(dot(rd,normalize(k.p[28].xyz))),4.0);var env=vec3f(0.0);if(k.p[21].w>0.0){let envMix=select(k.p[52].z,k.p[52].x,k.p[52].w>.5)*k.p[52].y;env=mix(tap(environmentTex,fract(uvw.xz)).rgb,tap(hdriTex,fract(uvw.xz)).rgb,envMix)*k.p[21].w;}
 let lit=k.p[21].rgb*(k.p[22].rgb*(light+k.p[22].w)*phaseLight+env)+k.p[21].rgb*(c.a*k.p[20].y+edge*k.p[27].z);
  let contours=1.-smoothstep(.0,.12,abs(fract(c.r*4.)-.5));
  let discharge=lit*(.92+.26*k.p[71].z*contours)+vec3f(.10,.29,.85)*coilBand*k.p[71].w+vec3f(.49,.13,.03)*sheath*k.p[71].y;
  color+=weight*discharge;signals+=weight*vec3f(light,c.b,c.a);depthSum+=weight*t;trans*=1.0-alpha;
 }
 let opacity=1.0-trans;o.radiance=bounded(vec4f(color,opacity));o.signals=vec4f(opacity,signals/max(.00001,opacity));if(opacity>.0001){o.depth=depthSum/opacity;}return o;
}
`;

  // src/render/kinetic/xenovolume.js
  var XenoVolumeGPU = class {
    constructor(graph) {
      this.g = graph;
      this.r = graph.r;
      this.d = graph.d;
      this.ready = false;
      this.current = 0;
      this.cacheTextures = [];
      this.screenTextures = [];
      this.generations = 0;
      this.lightingUpdates = 0;
      this.nextDensity = -1;
      this.nextLight = -1;
      this.blend = 1;
    }
    async init(formats = ["rgba8unorm", "rgba16float"]) {
      const d = this.d;
      let last2;
      for (const format of formats) {
        try {
          this.densityPipeline = await safePipeline(d, `Volume Density ${format}`, densityShader(format), "main", [], "auto", true);
          this.lightPipeline = await safePipeline(d, `Volume Light ${format}`, lightShader(format), "main", [], "auto", true);
          this.mipPipeline = await safePipeline(d, `Volume mips ${format}`, volumeMipShader(format), "main", [], "auto", true);
          this.format = format;
          last2 = null;
          break;
        } catch (e) {
          last2 = e;
        }
      }
      if (last2) throw last2;
      this.sampler = d.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear" });
      this.cacheLayout = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } }, ...[1, 2].map((binding) => ({ binding, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: "3d" } }))] });
      this.raySceneLayout = d.createBindGroupLayout({ label: "raymarch minimal scene inputs", entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "uniform", minBindingSize: 1280 } }, { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } }, ...[3, 4, 11, 13, 17].map((binding) => ({ binding, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: binding === 3 ? "unfilterable-float" : "float" } }))] });
      this.rayPipeline = await safePipeline(d, "Volume Raymarch", VOLUME_RAY, "main", ["rgba16float", "rgba16float", "r32float"], d.createPipelineLayout({ bindGroupLayouts: [this.raySceneLayout, this.cacheLayout] }));
      this.ready = true;
    }
    ensure(w, h, s) {
      const n2 = +s.volumeResolution;
      if (n2 !== this.n) {
        this.r.retire(this.cacheTextures);
        this.n = n2;
        this.mips = Math.floor(Math.log2(n2)) + 1;
        this.cacheTextures = Array.from({ length: 3 }, (_, i) => PlasmaProfile.allocate(this.d,'texture',{ label: `XenoVolume ${i === 2 ? "lighting scratch" : `generation ${i}`} ${n2}\xB3 ${this.format}`, size: [n2, n2, n2], dimension: "3d", format: this.format, mipLevelCount: this.mips, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST },this.g));
        this.caches = this.cacheTextures.slice(0, 2);
        this.scratch = this.cacheTextures[2];
        this.current = 0;
        this.first = true;
        this.nextDensity = -1;
        this.nextLight = -1;
        this.g.temporal?.reset("volume");
      }
      const width = Math.max(1, Math.ceil(w / +s.volumeRenderScale)), height = Math.max(1, Math.ceil(h / +s.volumeRenderScale));
      if (width !== this.width || height !== this.height) {
        this.r.retire(this.screenTextures);
        this.width = width;
        this.height = height;
        this.raw = texture(this.g, "sparse volume radiance / opacity", width, height);
        this.signals = texture(this.g, "volume density / light / structure / emission", width, height);
        this.depth = texture(this.g, "volume opacity-weighted ray distance", width, height, "r32float");
        this.screenTextures = [this.raw, this.signals, this.depth];
        this.g.temporal?.reset("volume");
      }
    }
    prepare(s, time) {
      const keys = Object.keys(s).filter((key) => /^volume(Source|Generator|Shape|Density$|Coverage|Threshold|Softness|Scale$|Detail$|Warp|Power|Quantize|Posterize|Invert|Phase$|UseMask)/.test(key) || /^projection|^projector|^noixture/.test(key));
      const signature = keys.map((key) => `${key}:${s[key]}`).join("|");
      const changed = signature !== this.signature;
      this.signature = signature;
      const densityRateChanged = this.densityRate !== s.volumeDensityFPS;
      const lightRateChanged = this.lightRate !== s.volumeLightFPS;
      this.densityRate = s.volumeDensityFPS;
      this.lightRate = s.volumeLightFPS;
      this.densityDue = this.first || changed || densityRateChanged || time >= this.nextDensity;
      const lightSignature = [s.volumeLighting, s.volumeLightSteps, s.volumeAttenuation, ...this.r.uniforms.subarray(136, 139)].join("|");
      const lightChanged = lightSignature !== this.lightSignature;
      this.lightSignature = lightSignature;
      this.lightDue = this.first || changed || lightChanged || lightRateChanged || time >= this.nextLight;
      this.mipsDue = s.volumeLighting === "mip-shadow" && (this.densityDue || this.first || lightChanged);
      if (this.densityDue) {
        if (!this.first) this.current = 1 - this.current;
        this.lastDensity = time;
        this.nextDensity = time + 1 / s.volumeDensityFPS;
        this.generations++;
      }
      if (this.lightDue) {
        this.nextLight = time + 1 / s.volumeLightFPS;
        this.lightingUpdates++;
      }
      this.blend = this.first ? 1 : Math.min(1, Math.max(0, (time - this.lastDensity) * s.volumeDensityFPS));
    }
    view(t, mip = void 0) {
      return t.createView({ dimension: "3d", ...mip === void 0 ? {} : { baseMipLevel: mip, mipLevelCount: 1 } });
    }
    group(pipeline, entries) {
      return this.d.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: entries.map((resource, binding) => ({ binding, resource })) });
    }
    encodeCache(encoder, s, timing) {
      const cur = this.caches[this.current], old = this.caches[1 - this.current], g = this.g;
      if (this.densityDue) {
        const group = this.group(this.densityPipeline, [{ buffer: g.buffer }, this.sampler, this.view(old), this.view(cur, 0), this.r.detail.createView(), this.r.plasmaEnvironment.createView(), (g.preMask || g.white).createView(), { buffer: this.r.ocean.cascades[0].state }]);
        computePass(encoder, this.densityPipeline, group, this.n, "Volume Density", timing);
        PlasmaProfile.count(encoder,"volumeGenerations");
      }
      if (this.mipsDue) {
        for (let mip = 1; mip < this.mips; mip++) {
          const group = this.group(this.mipPipeline, [this.view(cur, mip - 1), this.view(cur, mip)]);
          computePass(encoder, this.mipPipeline, group, Math.max(1, this.n >> mip), "Volume Density Mip", timing);
        }
      }
      if (this.lightDue) {
        const group = this.group(this.lightPipeline, [{ buffer: g.buffer }, this.sampler, this.view(cur), this.view(this.scratch, 0)]);
        computePass(encoder, this.lightPipeline, group, this.n, "Volume Light", timing);
        PlasmaProfile.count(encoder,"volumeLighting");
        encoder.copyTextureToTexture({ texture: this.scratch }, { texture: cur }, [this.n, this.n, this.n]);
      }
      if (this.first) {
        encoder.copyTextureToTexture({ texture: cur }, { texture: old }, [this.n, this.n, this.n]);
        this.first = false;
      }
    }
    encodeRay(encoder, resources, timing) {
      const desc = { label: "Volume Raymarch", colorAttachments: [this.raw, this.signals, this.depth].map((t) => ({ view: t.createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 0 } })) };
      const tw = timing("Volume Raymarch");
      if (tw) desc.timestampWrites = tw;
      const group = this.d.createBindGroup({ layout: this.cacheLayout, entries: [{ binding: 0, resource: this.sampler }, { binding: 1, resource: this.view(this.caches[1 - this.current]) }, { binding: 2, resource: this.view(this.caches[this.current]) }] });
      const p = PlasmaProfile.beginPass(encoder,'render',desc);
      p.setPipeline(this.rayPipeline);
      p.setBindGroup(0, this.d.createBindGroup({ layout: this.raySceneLayout, entries: [{ binding: 0, resource: { buffer: this.g.buffer } }, { binding: 1, resource: this.g.sampler }, { binding: 3, resource: resources.depth.createView() }, { binding: 4, resource: resources.aux.createView() }, { binding: 11, resource: resources.environment.createView() }, { binding: 13, resource: resources.noise.createView() }, { binding: 17, resource: resources.hdri.createView() }] }));
      p.setBindGroup(1, group);
      PlasmaProfile.draw(p,3);
      p.end();
      return this.raw;
    }
    metrics() {
      return { format: this.format, cache: this.n ? [this.n, this.n, this.n] : null, framebuffer: [this.width || 0, this.height || 0], generations: this.generations, lightingUpdates: this.lightingUpdates, interpolation: this.blend, cacheBytes: this.n ? Math.ceil(this.n ** 3 * (this.format === "rgba8unorm" ? 4 : 8) * 3 * 8 / 7) : 0 };
    }
    release() {
      this.r.retire([...this.cacheTextures, ...this.screenTextures]);
      this.cacheTextures = [];
      this.screenTextures = [];
      this.caches = null;
      this.raw = null;
      this.signals = null;
      this.depth = null;
      this.n = 0;
      this.width = 0;
      this.height = 0;
      this.signature = null;
      this.lightSignature = null;
      this.first = true;
    }
    dispose() {
      this.release();
      this.ready = false;
    }
  };

  // src/render/kinetic/procedural-cloud-shaders.js
  var CLOUD_NOISE = (
    /*wgsl*/
    `
fn pcg1(v0:u32)->u32{var v=v0*747796405u+2891336453u;v=((v>>((v>>28u)+4u))^v)*277803737u;return (v>>22u)^v;}
fn h4i(p:vec4i)->u32{var h=pcg1(bitcast<u32>(p.x)+0x9e3779b9u);h=pcg1(h^bitcast<u32>(p.y));h=pcg1(h^bitcast<u32>(p.z));h=pcg1(h^bitcast<u32>(p.w));return h;}
fn hf(h:u32)->f32{return f32(h&0x00ffffffu)/16777215.0;}
fn hv4(p:vec4i)->vec4f{let h=h4i(p);return vec4f(hf(pcg1(h)),hf(pcg1(h^0x68bc21ebu)),hf(pcg1(h^0x02e5be93u)),hf(pcg1(h^0xa511e9b3u)));}
fn fade4(t:vec4f)->vec4f{return t*t*t*(t*(t*6.0-15.0)+10.0);}
fn valueNoise4(p:vec4f)->f32{let b=vec4i(floor(p));let f=fade4(fract(p));var sum=0.0;for(var w=0;w<2;w++){for(var z=0;z<2;z++){for(var y=0;y<2;y++){for(var x=0;x<2;x++){let o=vec4i(x,y,z,w);let q=vec4f(f32(x),f32(y),f32(z),f32(w));let wt=mix(vec4f(1.0)-f,f,q);sum+=hf(h4i(b+o))*wt.x*wt.y*wt.z*wt.w;}}}}return sum;}
fn noise4Fbm(p:vec4f,detail:f32,roughness:f32,lacunarity:f32)->f32{var amp=1.0;var scale=1.0;var total=0.0;var norm=0.0;let whole=i32(clamp(floor(detail),0.0,15.0));for(var i=0;i<16;i++){if(i>whole){break;}total+=valueNoise4(p*scale)*amp;norm+=amp;amp*=roughness;scale*=lacunarity;}let rem=clamp(detail-floor(detail),0.0,1.0);if(rem>0.0&&whole<15){total+=valueNoise4(p*scale)*amp*rem;norm+=amp*rem;}return total/max(norm,1e-5);}
fn voronoi4(p:vec4f)->f32{let cell=vec4i(floor(p));let local=fract(p);var best=1e9;for(var w:i32=-1;w<=1;w=w+1){for(var z:i32=-1;z<=1;z=z+1){for(var y:i32=-1;y<=1;y=y+1){for(var x:i32=-1;x<=1;x=x+1){let o=vec4i(x,y,z,w);let point=vec4f(o)+hv4(cell+o);best=min(best,length(point-local));}}}}return best;}
fn voronoiFbm4(p:vec4f,detail:f32,roughness:f32,lacunarity:f32)->f32{var amp=1.0;var scale=1.0;var total=0.0;var norm=0.0;let whole=i32(clamp(floor(detail),0.0,15.0));for(var i=0;i<16;i++){if(i>whole){break;}total+=voronoi4(p*scale)*amp;norm+=amp;amp*=roughness;scale*=lacunarity;}let rem=clamp(detail-floor(detail),0.0,1.0);if(rem>0.0&&whole<15){total+=voronoi4(p*scale)*amp*rem;norm+=amp*rem;}return total/max(norm*1.5,1e-5);}
fn mapRange(v:f32,a:f32,b:f32,c:f32,d:f32)->f32{if(abs(b-a)<1e-5){return c;}let t=(v-a)/(b-a);return clamp(mix(c,d,t),min(c,d),max(c,d));}
`
  );
  var PROCEDURAL_CLOUD_DENSITY = (
    /*wgsl*/
    `
struct Params{p:array<vec4f,80>};
@group(0) @binding(0) var<uniform> k:Params;
@group(0) @binding(1) var outCache:texture_storage_3d<rgba16float,write>;
${CLOUD_NOISE}
fn cloudDensity(pos:vec3f)->f32{
 let time=k.p[67].x;let densityParam=k.p[61].x;let factorMacro=k.p[61].y;let scale=k.p[61].z;let altitude=k.p[61].w;let detail=k.p[62].x;let cloudHeight=max(.001,k.p[62].w);
 let lowAltDensity=.2;let factorDetail=1.0;let factorShaper=1.0;
 let objPos=vec3f(pos.x,pos.z,pos.y);let zNorm=pos.y/cloudHeight;let Z=1.0-clamp(zNorm,0.0,1.0);
 let altRamp=mapRange(Z,0.0,altitude/5.0,1.0-lowAltDensity,1.0);
 let stage1Noise=noise4Fbm(vec4f(objPos/max(.001,scale),time)*2.0,0.0,0.5,2.0);
 let altitudeMask=clamp(altRamp*stage1Noise,0.0,1.0);
 let v1=voronoiFbm4(vec4f(objPos/max(.001,scale),time)*5.0,detail,.5,3.0);
 let v1mapped=mapRange(v1,0.0,.75,factorMacro*-.4,factorMacro);
 let stage2=clamp(altitudeMask+clamp(v1mapped*.5,0.0,1.0),0.0,1.0);
 let v2=voronoiFbm4(vec4f(objPos/max(.001,scale),time)*2.0,detail*5.0,.75,2.5);
 let v2mapped=mapRange(v2,0.0,1.0,factorDetail*-.25,factorDetail);
 let stage3=clamp(stage2+v2mapped,0.0,1.0);
 let cutoff=mapRange(Z,altitude*scale,0.0,0.0,1.0);
 let shaped=clamp(stage3-cutoff,0.0,1.0);let finalShaped=clamp(shaped-(1.0-factorShaper),0.0,1.0);
 let falloff=mapRange(Z,0.0,altitude,0.0,1.0);
 let noise=noise4Fbm(vec4f(objPos*1.4,time),k.p[70].y-1.,k.p[70].w,k.p[70].z);
 var filament=finalShaped;
 let kind=i32(k.p[70].x);
 if(kind==0){filament=noise*noise;}
 if(kind==2){filament=pow(1.-abs(2.*noise-1.),5.)*.7;}
 if(kind==3){filament=abs(2.*noise-1.)*1.5;}
 return filament*(.55+.85*noise)*falloff*densityParam*5.0;
}
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid:vec3u){let dims=textureDimensions(outCache);if(any(gid>=dims)){return;}let uvw=(vec3f(gid)+.5)/vec3f(dims);let h=max(.001,k.p[62].w);let pos=vec3f((uvw.x-.5)*9.0,uvw.y*h,(uvw.z-.5)*9.0);let d=cloudDensity(pos);textureStore(outCache,vec3i(gid),vec4f(d,0.0,0.0,1.0));}
`
  );
  var PROCEDURAL_CLOUD_RAY = (
    /*wgsl*/
    `
struct Params{p:array<vec4f,80>};@group(0) @binding(0) var<uniform> k:Params;@group(0) @binding(1) var depthTex:texture_2d<f32>;
@group(1) @binding(0) var cs:sampler;@group(1) @binding(1) var cacheA:texture_3d<f32>;@group(1) @binding(2) var cacheB:texture_3d<f32>;
struct Q{@builtin(position) position:vec4f,@location(0) uv:vec2f};@vertex fn quad(@builtin(vertex_index)i:u32)->Q{let p=vec2f(f32((i<<1u)&2u),f32(i&2u));var o:Q;o.position=vec4f(p*2.0-1.0,0.0,1.0);o.uv=vec2f(p.x,1.0-p.y);return o;}
fn sat(x:f32)->f32{return clamp(x,0.0,1.0);}fn ray(uv:vec2f)->vec3f{let q=uv-k.p[10].xy/k.p[9].xy;return normalize(k.p[7].xyz+k.p[5].xyz*(q.x*2.0-1.0)*k.p[5].w*k.p[6].w+k.p[6].xyz*(1.0-q.y*2.0)*k.p[6].w);}fn depthAt(uv:vec2f)->f32{let d=vec2i(textureDimensions(depthTex));return textureLoad(depthTex,clamp(vec2i(floor(uv*vec2f(d))),vec2i(0),d-1),0).r;}
fn boxHit(ro:vec3f,rd:vec3f,c:vec3f,h:vec3f)->vec2f{let inv=sign(rd+vec3f(1e-8))/max(abs(rd),vec3f(1e-7));let a=(c-h-ro)*inv;let b=(c+h-ro)*inv;let lo=min(a,b);let hi=max(a,b);return vec2f(max(0.0,max(lo.x,max(lo.y,lo.z))),min(hi.x,min(hi.y,hi.z)));}
fn sampleDensity(uvw:vec3f)->f32{if(any(uvw<vec3f(0.0))||any(uvw>vec3f(1.0))){return 0.0;}let a=textureSampleLevel(cacheA,cs,uvw,0.0).r;let b=textureSampleLevel(cacheB,cs,uvw,0.0).r;return mix(a,b,sat(k.p[63].x));}
fn ign(p:vec2f)->f32{return fract(52.9829189*fract(dot(p,vec2f(.06711056,.00583715))));}
const SUN_DIR=vec3f(.189,.943,.283);const SUN_COLOR=vec3f(1.0);const AMBIENT=vec3f(.26,.30,.42);
fn hg(c:f32,g:f32)->f32{let g2=g*g;return (1.0-g2)/(12.56636*pow(max(1e-4,1.0+g2-2.0*g*c),1.5));}
fn lightMarch(uvw:vec3f)->f32{var shadow=0.0;let steps=i32(k.p[65].w);let h=max(.001,k.p[62].w);let uvStep=SUN_DIR*.15/vec3f(9.0,h,9.0);for(var i=1;i<=64;i++){if(i>steps){break;}shadow+=sampleDensity(uvw+uvStep*f32(i))*.15;}return exp(-shadow*k.p[62].y);}
fn edgeLine(q:vec3f)->f32{let d=min(q,vec3f(1.0)-q);let n=select(0,1,d.x<.012)+select(0,1,d.y<.012)+select(0,1,d.z<.012);return select(0.0,1.0,n>=2);}
// Inverse Euler transform takes a world ray into the editable cloud box.
fn boxVector(p:vec3f)->vec3f{
 let c=cos(-k.p[69].xyz);let s=sin(-k.p[69].xyz);
 let z=vec3f(c.z*p.x-s.z*p.y,s.z*p.x+c.z*p.y,p.z);
 let y=vec3f(c.y*z.x+s.y*z.z,z.y,-s.y*z.x+c.y*z.z);
 return vec3f(y.x,c.x*y.y-s.x*y.z,s.x*y.y+c.x*y.z);
}
@fragment fn main(v:Q)->@location(0) vec4f{let ro=k.p[4].xyz;let rd=ray(v.uv);let center=k.p[64].xyz;let size=max(k.p[65].xyz,vec3f(.001));let half=size*.5;let localOrigin=boxVector(ro-center);let localDir=boxVector(rd);var span=boxHit(localOrigin,localDir,vec3f(0.0),half);if(span.y<=span.x){return vec4f(0.0);}let sceneD=depthAt(v.uv);if(k.p[66].x>.5){span.y=min(span.y,sceneD);}if(span.y<=span.x){return vec4f(0.0);}let count=max(1,i32(k.p[64].w));let stepWorld=(span.y-span.x)/f32(count);let localScale=vec3f(9.0/size.x,max(.001,k.p[62].w)/size.y,9.0/size.z);let localStep=max(1e-5,length(localDir*localScale)*stepWorld);
 let noise=ign(v.position.xy);
 let dither=noise+clamp(k.p[72].y,-1.,1.)*min(noise,1.-noise);
 var trans=1.0;var color=vec3f(0.0);let cosTheta=dot(rd,SUN_DIR);let phase=mix(1.0,hg(cosTheta,.45),.6);
 for(var i=0;i<256;i++){if(i>=count||trans<.01){break;}let t=span.x+(f32(i)+dither)*stepWorld;let world=ro+rd*t;let uvw=(localOrigin+localDir*t)/size+.5;var d=sampleDensity(uvw)*(1.0-smoothstep(75.0,94.0,length(world.xz)))*smoothstep(-51.0,-40.0,world.y)*(1.0-smoothstep(37.0,54.0,world.y));if(d>.01){if(k.p[66].x>.5&&k.p[66].y>0.0){d*=sat((sceneD-t)/k.p[66].y);}let stepTrans=exp(-min(80.0,d*localStep));let shadow=select(lightMarch(uvw),1.0,k.p[63].z>.5);let scattering=shadow*phase*(1.0-exp(-d));let lit=mix(k.p[21].rgb,SUN_COLOR,.28)*scattering*k.p[62].z+AMBIENT*.5;color+=trans*(1.0-stepTrans)*lit;trans*=stepTrans;}}
 var alpha=1.0-trans;if(k.p[66].z>.5&&k.p[66].w>.5){let entry=(localOrigin+localDir*span.x)/size+.5;let line=edgeLine(clamp(entry,vec3f(0.0),vec3f(1.0)));if(line>.5){let a=.82;color=mix(color,vec3f(.02,1.2,1.3)*a,a);alpha=max(alpha,a);}}return vec4f(min(color,vec3f(60000.0)),sat(alpha));}
`
  );
  var PROCEDURAL_CLOUD_COMPOSITE = COMMON + /*wgsl*/
  `
@fragment fn main(v:Q)->@location(0) vec4f{let base=at(image,v.uv);let c=tap(volumeTex,v.uv);let strength=max(0.0,k.p[63].w);let a=sat(c.a*strength);return bounded(vec4f(c.rgb*strength+base.rgb*(1.0-a),1.0));}
`;

  // src/render/kinetic/procedural-cloud.js
  var ProceduralCloudGPU = class {
    constructor(graph) {
      this.g = graph;
      this.r = graph.r;
      this.d = graph.d;
      this.ready = false;
      this.current = 0;
      this.cacheTextures = [];
      this.screenTextures = [];
      this.first = true;
      this.generations = 0;
      this.blend = 1;
      this.frameSinceUpdate = 0;
    }
    async init() {
      const d = this.d;
      this.densityPipeline = await safePipeline(d, "Procedural Cloud Density", PROCEDURAL_CLOUD_DENSITY, "main", [], "auto", true);
      this.sampler = d.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear" });
      this.cacheLayout = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } }, { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: "3d" } }, { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: "3d" } }] });
      this.sceneLayout = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "uniform", minBindingSize: KINETIC_UNIFORM_BYTES } }, { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "unfilterable-float" } }] });
      this.rayPipeline = await safePipeline(d, "Procedural Cloud Raymarch", PROCEDURAL_CLOUD_RAY, "main", ["rgba16float"], d.createPipelineLayout({ bindGroupLayouts: [this.sceneLayout, this.cacheLayout] }));
      this.ready = true;
    }
    view(t) {
      return t.createView({ dimension: "3d" });
    }
    ensure(w, h, s) {
      const requested = Math.max(16, Math.round(+s.procCloudCacheRes || 96)), n2 = effectiveCloudCacheResolution(s);
      this.requestedN = requested;
      if (n2 !== this.n) {
        this.r.retire(this.cacheTextures);
        this.n = n2;
        this.cacheTextures = Array.from({ length: 2 }, (_, i) => PlasmaProfile.allocate(this.d,'texture',{ label: `Procedural cloud density generation ${i} ${n2}\xB3`, size: [n2, n2, n2], dimension: "3d", format: "rgba16float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST },this.g));
        this.current = 0;
        this.first = true;
        this.generations = 0;
        this.signature = null;
        this.frameSinceUpdate = 0;
      }
      const divider = Math.max(1, +s.procCloudRenderScale || 1), width = Math.max(1, Math.ceil(w / divider)), height = Math.max(1, Math.ceil(h / divider));
      if (width !== this.width || height !== this.height) {
        this.r.retire(this.screenTextures);
        this.width = width;
        this.height = height;
        this.raw = texture(this.g, "procedural cloud radiance / alpha", width, height);
        this.screenTextures = [this.raw];
      }
    }
    prepare(s, time, frame) {
      const keys = ["procCloudDensity", "procCloudCoverage", "procCloudScale", "procCloudAltitude", "procCloudDetail", "procCloudWindSpeed", "procCloudHeight"];
      const sig = keys.map((k) => `${k}:${s[k]}`).join("|");
      const changed = sig !== this.signature;
      this.signature = sig;
      const rate = Math.max(1, +s.procCloudCacheUpdate || 1);
      const cadenceChanged = rate !== this.cadence;
      this.cadence = rate;
      const cadenceDue = this.lastFrame === void 0 || frame - this.lastFrame >= rate;
      this.densityDue = this.first || changed || cadenceChanged || !s.paused && cadenceDue;
      if (this.densityDue) {
        if (!this.first) this.current = 1 - this.current;
        this.lastFrame = frame;
        this.frameSinceUpdate = 0;
        this.generations++;
      } else this.frameSinceUpdate = Math.max(0, frame - (this.lastFrame ?? frame));
      let linear = this.first ? 1 : Math.min(1, (this.frameSinceUpdate + 1) / rate);
      if (s.procCloudCacheSmooth > 0) linear = Math.pow(linear, 1 / (1 + s.procCloudCacheSmooth * 4));
      this.blend = linear;
      this.cloudTime = time * s.procCloudWindSpeed;
    }
    encodeCache(encoder, timing) {
      if (!this.densityDue) return;
      const cur = this.cacheTextures[this.current];
      const group = this.d.createBindGroup({ layout: this.densityPipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.g.buffer } }, { binding: 1, resource: this.view(cur) }] });
      computePass(encoder, this.densityPipeline, group, this.n, "Cloud Density", timing);
      PlasmaProfile.count(encoder,"cloudGenerations");
      if (this.first) {
        encoder.copyTextureToTexture({ texture: cur }, { texture: this.cacheTextures[1 - this.current] }, [this.n, this.n, this.n]);
        this.first = false;
        this.blend = 1;
      }
    }
    encodeRay(encoder, depth, timing) {
      const desc = { label: "Cloud Raymarch", colorAttachments: [{ view: this.raw.createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 0 } }] };
      const tw = timing("Cloud Raymarch");
      if (tw) desc.timestampWrites = tw;
      const scene = this.d.createBindGroup({ layout: this.sceneLayout, entries: [{ binding: 0, resource: { buffer: this.g.buffer } }, { binding: 1, resource: depth.createView() }] });
      const caches = this.d.createBindGroup({ layout: this.cacheLayout, entries: [{ binding: 0, resource: this.sampler }, { binding: 1, resource: this.view(this.cacheTextures[1 - this.current]) }, { binding: 2, resource: this.view(this.cacheTextures[this.current]) }] });
      const p = PlasmaProfile.beginPass(encoder,'render',desc);
      p.setPipeline(this.rayPipeline);
      p.setBindGroup(0, scene);
      p.setBindGroup(1, caches);
      PlasmaProfile.draw(p,3);
      p.end();
      return this.raw;
    }
    metrics() {
      return { cache: this.n ? [this.n, this.n, this.n] : null, requestedCache: this.requestedN || 0, cacheLimited: !!this.n && this.n !== (this.requestedN || this.n), framebuffer: [this.width || 0, this.height || 0], generations: this.generations, interpolation: this.blend, cacheBytes: this.n ? this.n ** 3 * 8 * 2 : 0, worldCenter: this.g.settings ? [this.g.settings.procCloudCenterX, this.g.settings.procCloudCenterY, this.g.settings.procCloudCenterZ] : null, worldSize: this.g.settings ? [this.g.settings.procCloudSizeX, this.g.settings.procCloudSizeY, this.g.settings.procCloudSizeZ] : null };
    }
    release() {
      this.r.retire([...this.cacheTextures, ...this.screenTextures]);
      this.cacheTextures = [];
      this.screenTextures = [];
      this.raw = null;
      this.n = 0;
      this.width = 0;
      this.height = 0;
      this.signature = null;
      this.lastFrame = void 0;
      this.first = true;
      this.blend = 1;
    }
    dispose() {
      this.release();
      this.ready = false;
    }
  };

  // src/render/kinetic/temporal.js
  var TEMPORAL_RESOLVE = COMMON + /*wgsl*/
  `
@fragment fn main(v:Q)->@location(0) vec4f{let uv=v.uv;let current=tap(image,uv);let d=depthAt(uv);let prev=previousUV(uv,d);var confidence=historyConfidence(prev.xy,prev.z);let old=tap(historyTex,prev.xy);let l0=luminance(current.rgb);let l1=luminance(old.rgb);confidence*=exp(-min(40.0,abs(l0-l1)/max(.1,max(l0,l1))*k.p[14].z));
 let px=1.0/vec2f(textureDimensions(image));var lo=current;var hi=current;for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let c=tap(image,uv+vec2f(f32(x),f32(y))*px);lo=min(lo,c);hi=max(hi,c);}}let history=mix(old,clamp(old,lo,hi),k.p[14].w);let age=min(k.p[15].x,max(1.0,k.p[15].z));let w=min(min(k.p[14].x,1.0-1.0/age),1.0-k.p[15].y)*confidence;return bounded(mix(current,history,w));}
`;
  var FEEDBACK = COMMON + /*wgsl*/
  `
@fragment fn main(v:Q)->@location(0) vec4f{let uv=v.uv;let dt=k.p[9].w;let zoom=pow(max(.1,k.p[37].x),dt);let a=k.p[37].y*dt;let c=cos(a);let si=sin(a);let q=(uv-.5)/zoom;var oldUV=vec2f(q.x*c-q.y*si,q.x*si+q.y*c)+.5-k.p[37].zw*dt;oldUV+=sin(oldUV.yx*17.0+k.p[4].w)*k.p[38].x*dt;
 var expectedDepth=depthAt(uv);
 let anchored=touchesHardware(uv,oldUV);
 if(anchored){let previous=previousUV(uv,expectedDepth);oldUV=previous.xy;expectedDepth=previous.z;}
 var valid=k.p[8].w;if(any(oldUV<vec2f(0.0))||any(oldUV>vec2f(1.0))){valid=0.0;}if(anchored||k.p[38].y>.5){valid*=historyConfidence(oldUV,expectedDepth);}
 let cur=tap(image,uv).rgb;let input=cur*gate(luminance(cur),k.p[46].z,.05);let old=hue(tap(feedbackTex,oldUV).rgb,k.p[36].w*dt)*pow(k.p[36].y,dt*60.0)*pow(max(.001,k.p[36].z),dt*60.0);let m=sat(k.p[53].x*effectMask(k.p[38].w,uv))*valid;return bounded(vec4f(mix(input,blend(input,old,k.p[38].z),m),1.0));}
`;
  var FEEDBACK_COMPOSITE = COMMON + /*wgsl*/
  `
@fragment fn main(v:Q)->@location(0) vec4f{let c=tap(image,v.uv).rgb;return bounded(vec4f(mix(c,tap(feedbackTex,v.uv).rgb,sat(k.p[36].x*effectMask(k.p[38].w,v.uv))),1.0));}
`;
  var TemporalFieldGPU = class {
    constructor(graph) {
      this.g = graph;
      this.d = graph.d;
      this.tracks = /* @__PURE__ */ new Map();
      this.resetCount = 0;
      this.lastReset = "initial";
    }
    async init() {
      const layout = this.d.createPipelineLayout({ bindGroupLayouts: [this.g.layout] });
      this.resolvePipeline = await safePipeline(this.d, "Temporal conservative", TEMPORAL_RESOLVE, "main", ["rgba16float"], layout);
      this.feedbackPipeline = await safePipeline(this.d, "Feedback independent", FEEDBACK, "main", ["rgba16float"], layout);
      this.feedbackComposite = await safePipeline(this.d, "Feedback composite", FEEDBACK_COMPOSITE, "main", ["rgba16float"], layout);
      this.ready = true;
    }
    track(name, w, h) {
      let t = this.tracks.get(name);
      if (t?.width === w && t?.height === h) return t;
      if (t) this.release(name);
      t = { width: w, height: h, index: 0, valid: false, age: 0, buffers: [texture(this.g, `${name} history A`, w, h), texture(this.g, `${name} history B`, w, h)], depth: texture(this.g, `${name} previous depth`, w, h, "r32float"), uniform: PlasmaProfile.allocate(this.d,'buffer',{ label: `${name} independent history controls`, size: KINETIC_UNIFORM_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST },this.g) };
      this.tracks.set(name, t);
      return t;
    }
    reset(name, reason = "settings discontinuity") {
      if (name) {
        const t = this.tracks.get(name);
        if (t) {
          t.valid = false;
          t.age = 0;
        }
      } else for (const t of this.tracks.values()) {
        t.valid = false;
        t.age = 0;
      }
      this.resetCount++;PlasmaProfile.event("historyResets");
      this.lastReset = reason;
    }
    resolve(encoder, name, current, depth, w, h, resources, s, timing) {
      const t = this.track(name, w, h), uniform = new Float32Array(this.g.params);
      uniform[8 * 4 + 3] = t.valid ? 1 : 0;
      uniform[15 * 4 + 2] = ++t.age;
      if (name === "volume") {
        uniform[14 * 4] = s.volumeTemporalWeight;
        uniform[15 * 4] = 32;
        uniform[15 * 4 + 1] = 0.02;
      }
      this.d.queue.writeBuffer(t.uniform, 0, uniform);
      const next = 1 - t.index;
      const group = this.g.group({ ...resources, image: current, depth, history: t.buffers[t.index], historyDepth: t.depth, buffer: t.uniform });
      renderPass(encoder, this.resolvePipeline, group, [t.buffers[next]], "Temporal", timing);
      encoder.copyTextureToTexture({ texture: depth }, { texture: t.depth }, [w, h]);
      t.index = next;
      t.valid = true;
      return t.buffers[next];
    }
    feedback(encoder, current, depth, w, h, resources, s, timing) {
      const width = Math.max(1, Math.ceil(w / +s.feedbackResolution)), height = Math.max(1, Math.ceil(h / +s.feedbackResolution)), t = this.track("feedback", width, height), uniform = new Float32Array(this.g.params);
      uniform[8 * 4 + 3] = t.valid ? 1 : 0;
      this.d.queue.writeBuffer(t.uniform, 0, uniform);
      if (!t.fullDepth || t.fullDepth.width !== w || t.fullDepth.height !== h) {
        if (t.fullDepth) this.g.r.retire([t.fullDepth]);
        t.fullDepth = texture(this.g, "feedback previous full depth", w, h, "r32float");
        t.valid = false;
        uniform[8 * 4 + 3] = 0;
        this.d.queue.writeBuffer(t.uniform, 0, uniform);
      }
      if (s.paused && t.valid) return t.buffers[t.index];
      const next = 1 - t.index, group = this.g.group({ ...resources, image: current, feedback: t.buffers[t.index], historyDepth: t.fullDepth, buffer: t.uniform });
      renderPass(encoder, this.feedbackPipeline, group, [t.buffers[next]], "Feedback", timing);
      encoder.copyTextureToTexture({ texture: depth }, { texture: t.fullDepth }, [w, h]);
      t.index = next;
      t.valid = true;
      t.age++;
      return t.buffers[next];
    }
    current(name) {
      const t = this.tracks.get(name);
      return t?.valid ? t.buffers[t.index] : null;
    }
    release(name) {
      const t = this.tracks.get(name);
      if (!t) return;
      this.g.r.retire([...t.buffers, t.depth, t.fullDepth, t.uniform]);
      this.tracks.delete(name);
    }
    dispose() {
      for (const name of this.tracks.keys()) this.release(name);
      this.ready = false;
    }
  };

  // src/render/kinetic/effects-shaders.js
  var MASK_ROUTE = COMMON + /*wgsl*/
  `@fragment fn main(v:Q)->@location(0) vec4f{return vec4f(routed(v.uv),1.0);}`;
  var DEPTH_FX = COMMON + /*wgsl*/
  `
@fragment fn main(v:Q)->@location(0) vec4f{let uv=v.uv;let c=tap(image,uv).rgb;let d=remapDepth(depthAt(uv));let edge=depthEdge(uv);let mode=i32(k.p[31].x);let tint=k.p[32].rgb;var layer=tint*d;var weight=1.0;
 if(mode==1){layer=tap(lutTex,vec2f(fract(d+k.p[41].y),.5)).rgb*max(1.0,luminance(c));}
 if(mode==2){let q=max(2.0,k.p[12].y);layer=floor(c*q)/q;weight=d;}
 if(mode==3){layer=tint*depthBand(uv);}
 if(mode==4){let f=abs(fract(d*k.p[12].x+k.p[12].z)-.5)*2.0;let width=clamp(length(depthGrad(uv))*k.p[12].x,.015,.45);layer=tint;weight=1.0-gate(f,width,k.p[13].y*.2);}
 if(mode==5){layer=c+tint*edge;}
 if(mode==6){layer=c*(1.0-edge);}
 if(mode==7){layer=vec3f(luminance(c));weight=d;}
 if(mode==8){layer=hue(c,d*k.p[32].w*6.2831853);}
 if(mode==9){layer=tint;weight=d;}
 if(mode==10){layer=vec3f(1.0)-c/max(vec3f(1.0),c);weight=1.0-d;}
 let b=i32(k.p[31].w);var mixed=blend(c,layer,k.p[31].w);if(b==5){mixed=c*exp(-max(vec3f(0.0),layer));}let m=effectMask(k.p[45].y,uv)*sat(k.p[31].y*weight);return bounded(vec4f(mix(c,mixed,m),1.0));}
`;
  var VOLUME_COMPOSITE = COMMON + /*wgsl*/
  `
fn volumeUpsample(uv:vec2f)->vec4f{let size=vec2f(textureDimensions(volumeTex));let p=uv*size-.5;let base=floor(p);let f=fract(p);var col=vec4f(0.0);var sum=0.0;let d=depthAt(uv);
 for(var y=0;y<2;y++){for(var x=0;x<2;x++){let q=(base+vec2f(f32(x),f32(y))+.5)/size;let a=tap(volumeTex,q);let sampleD=depthAt(q);let volumeD=at(extraTex,q).r;let spatial=select(1.0-f.x,f.x,x==1)*select(1.0-f.y,f.y,y==1);let edge=exp(-min(30.0,abs(sampleD-d)/max(1.0,d)*40.0));let visible=select(1.0,0.0,k.p[30].z>.5&&volumeD>d+max(.1,k.p[30].w));let w=spatial*edge*visible;col+=a*w;sum+=w;}}
 return col/max(.00001,sum);}
@fragment fn main(v:Q)->@location(0) vec4f{let uv=v.uv;let c=tap(image,uv).rgb;let vcol=volumeUpsample(uv);let mode=i32(k.p[30].x);let scale=k.p[27].w;let a=tap(atlasTex,fract(uv*vec2f(scale*.02,scale*.011)));let src=i32(k.p[27].y);var detail=a.g;if(src==1){detail=hash(vec3f(floor(uv*scale),floor(k.p[4].w*k.p[20].x)));}if(src==2){detail=stochastic(uv*k.p[9].xy,2.0,floor(k.p[4].w*k.p[20].x));}if(src==3){detail=sat((a.r-.5)*k.p[51].y+.5);}if(src==4){detail=depthEdge(uv);}if(src==5){detail=normalEdge(uv);}if(src==6){detail=a.b*a.a;}
 let micro=max(0.0,mix(1.0,detail*2.0,k.p[27].x));let alpha=sat(vcol.a*micro);let radiance=vcol.rgb*micro;let m=effectMask(k.p[45].x,uv)*k.p[30].y;var outColor=c*(1.0-alpha)+radiance;
 if(mode==1){outColor=c+radiance;}if(mode==2){outColor=blend(c,radiance,2.0);}if(mode==3){outColor=c*mix(vec3f(1.0),radiance,alpha);}if(mode==4){outColor=abs(c-radiance);}if(mode==5){outColor=c*exp(-alpha*k.p[20].z*3.0)+radiance*.05;}if(mode==6){let px=1.0/vec2f(textureDimensions(volumeTex));let grad=vec2f(tap(volumeTex,uv+vec2f(px.x,0)).a-tap(volumeTex,uv-vec2f(px.x,0)).a,tap(volumeTex,uv+vec2f(0,px.y)).a-tap(volumeTex,uv-vec2f(0,px.y)).a);outColor=tap(image,guardedOffset(uv,grad*k.p[33].x/k.p[9].xy)).rgb+radiance*.1;}if(mode==7){outColor=mix(c,tap(lutTex,vec2f(fract(alpha+k.p[41].y),.5)).rgb*max(1.0,luminance(c)),alpha);}if(mode==8){outColor=c*alpha;}
 return bounded(vec4f(mix(c,outColor,sat(m)),1.0));}
`;
  var DISTORTION_COMMON = (
    /*wgsl*/
    `
fn vectorAt(uv:vec2f)->vec2f{let src=i32(k.p[35].x);var v=at(auxTex,uv).xy;if(src==1){v=depthGrad(uv);}if(src==2){let p=1.0/vec2f(textureDimensions(signalTex));v=vec2f(tap(signalTex,uv+vec2f(p.x,0)).r-tap(signalTex,uv-vec2f(p.x,0)).r,tap(signalTex,uv+vec2f(0,p.y)).r-tap(signalTex,uv-vec2f(0,p.y)).r);}if(src==3){let q=uv*k.p[33].y*6.2831853+k.p[35].y*6.2831853+k.p[4].w*k.p[35].w;v=vec2f(sin(q.y+cos(q.x)),cos(q.x+sin(q.y)));}if(src==4){let p=1.0/k.p[9].xy;v=vec2f(routed(uv+vec2f(p.x,0)).z-routed(uv-vec2f(p.x,0)).z,routed(uv+vec2f(0,p.y)).z-routed(uv-vec2f(0,p.y)).z);}if(src==5){let a=tap(image,uv).rgb-tap(historyTex,uv).rgb;v=vec2f(a.r-a.b,a.g-a.b);}if(src==6||src==7){v=tap(atlasTex,fract(uv*k.p[33].y+k.p[4].w*k.p[35].w*.01)).rg*2.0-1.0;}
 let co=cos(k.p[35].z);let si=sin(k.p[35].z);v=vec2f(v.x*co-v.y*si,v.x*si+v.y*co);return v*gate(length(v),k.p[33].w,.03)*(1.0+remapDepth(depthAt(uv))*k.p[33].z);}
`
  );
  var DISTORTION = COMMON + DISTORTION_COMMON + /*wgsl*/
  `
@fragment fn main(v:Q)->@location(0) vec4f{let uv=v.uv;let offset=vectorAt(uv)*k.p[33].x/k.p[9].xy*effectMask(k.p[45].z,uv);let co=k.p[34];let r=tap(image,guardedOffset(uv,offset*(1.0+co.x*co.y))).r;let g=tap(image,guardedOffset(uv,offset*(1.0+co.x*co.z))).g;let b=tap(image,guardedOffset(uv,offset*(1.0+co.x*co.w))).b;return bounded(vec4f(r,g,b,1.0));}
`;
  function bloomMaskShader(dark = false) {
    return COMMON + /*wgsl*/
    `
@fragment fn main(v:Q)->@location(0) vec4f{${dark ? "let signal=effectMask(k.p[40].w,v.uv);let c=vec3f(gate(signal,k.p[40].y,.08));" : "let signal=effectMask(k.p[39].w,v.uv);let c=max(vec3f(0.0),tap(image,v.uv).rgb-k.p[39].y)*signal;"}return bounded(vec4f(c,1.0));}
`;
  }
  function bloomBlurShader(dark = false, vertical = false) {
    return COMMON + /*wgsl*/
    `
@fragment fn main(v:Q)->@location(0) vec4f{let radius=k.p[${dark ? 40 : 39}].z;let step=vec2f(${vertical ? "0.0,radius/k.p[9].y" : "radius/k.p[9].x,0.0"})/3.0;var color=tap(image,v.uv).rgb;var total=1.0;for(var i=1;i<=4;i++){let fi=f32(i);let w=exp(-fi*fi/4.5);color+=(tap(image,v.uv+step*fi).rgb+tap(image,v.uv-step*fi).rgb)*w;total+=2.0*w;}return bounded(vec4f(color/total,1.0));}
`;
  }
  function bloomCompositeShader(dark = false) {
    return COMMON + /*wgsl*/
    `
@fragment fn main(v:Q)->@location(0) vec4f{let base=tap(image,v.uv).rgb;let spread=linearLoad(extraTex,v.uv).rgb;return bounded(vec4f(${dark ? "base*exp(-spread*k.p[40].x*2.0)" : "base+spread*k.p[39].x"},1.0));}
`;
  }
  var COLOUR = COMMON + /*wgsl*/
  `
@fragment fn main(v:Q)->@location(0) vec4f{let c=tap(image,v.uv).rgb;let value=effectMask(k.p[41].w,v.uv);let q=fract(value+k.p[41].y+k.p[4].w*k.p[41].z);let tint=tap(lutTex,vec2f(q,.5)).rgb;return bounded(vec4f(mix(c,tint*max(1.0,luminance(c)),k.p[41].x*sat(value)),1.0));}
`;
  var AA_RESOLVE = COMMON + /*wgsl*/
  `
fn sinc(x:f32)->f32{if(abs(x)<.00001){return 1.0;}return sin(x*3.14159265)/(x*3.14159265);}
fn cubic(x:f32)->f32{let a=abs(x);if(a<=1.0){return (1.5*a-2.5)*a*a+1.0;}if(a<2.0){return ((-.5*a+2.5)*a-4.0)*a+2.0;}return 0.0;}
@fragment fn main(v:Q)->@location(0) vec4f{let mode=i32(k.p[47].x);if(mode==1){return tap(image,v.uv);}let dims=vec2f(textureDimensions(image));let footprint=max(vec2f(1.0),dims/k.p[47].yz);let centre=v.uv*dims;let radius=select(footprint*.5,footprint*2.0,mode>=2);let begin=vec2i(floor(centre-radius));let end=vec2i(ceil(centre+radius));var sum=vec4f(0.0);var weight=0.0;
 for(var y=0;y<20;y++){for(var x=0;x<20;x++){let p=begin+vec2i(x,y);if(any(p>=end)){continue;}let offset=(vec2f(p)+.5-centre)/footprint;var w=0.0;if(mode==0){let lo=max(vec2f(p),centre-footprint*.5);let hi=min(vec2f(p)+1.0,centre+footprint*.5);let overlap=max(vec2f(0.0),hi-lo);w=overlap.x*overlap.y;}else if(mode==2){w=cubic(offset.x)*cubic(offset.y);}else if(all(abs(offset)<vec2f(2.0))){w=sinc(offset.x)*sinc(offset.x*.5)*sinc(offset.y)*sinc(offset.y*.5);}sum+=textureLoad(image,clamp(p,vec2i(0),vec2i(dims)-1),0)*w;weight+=w;}}
 return bounded(sum/max(.00001,weight));}
`;
  var DEBUG_VIEW = COMMON + DISTORTION_COMMON + /*wgsl*/
  `
@fragment fn main(v:Q)->@location(0) vec4f{let uv=v.uv;let mode=i32(k.p[46].x);var c=tap(image,uv).rgb;
 if(mode==1){c=vec3f(remapDepth(depthAt(uv)));}if(mode==2){let level=i32(min(k.p[46].y,k.p[47].w-1.0));let dim=textureDimensions(pyramidTex,level);c=vec3f(remapDepth(textureLoad(pyramidTex,clamp(vec2i(uv*vec2f(dim)),vec2i(0),vec2i(dim)-1),level).r));}if(mode==3||mode==4){c=at(auxTex,uv).rgb*.5+.5;}if(mode==5){c=vec3f(at(auxTex,uv).a);}if(mode>=6&&mode<=9){let sig=tap(signalTex,uv);c=vec3f(sig[u32(mode-6)]);}if(mode==10){c=tap(volumeTex,uv).rgb;}if(mode==11){c=tap(historyTex,uv).rgb;}if(mode==12){let d=depthAt(uv);let prev=previousUV(uv,d);let accept=historyConfidence(prev.xy,prev.z);c=vec3f(1.0-accept,accept*.7,0.0);}if(mode==13){c=tap(feedbackTex,uv).rgb;}if(mode==14||mode==15){c=linearLoad(extraTex,uv).rgb;}if(mode==16){c=vec3f(vectorAt(uv)*.5+.5,.5);}if(mode==17){c=routed(uv);}
 return bounded(vec4f(c,1.0));}
`;

  // src/render/kinetic/blue-noise.js
  var BLUE_NOISE_BASE64 = "9hGhft+5MNKET/mJaCHnEV+/TXGqyg5qKfwAdbsQsiKg4773EseOujFiqZHly58AxEnuZh4utzuKoVRxyBieM2jELVICY+twtxhfMrTHjDmkJ9qQMFvXlUiw0Dnpk1DahEModag/5k2X2kUJWCVDYd6LOL6AV+gE2Si9O6pcgdBBhq/8x4gcnD7cleUOdk7U8XsVuvuDIOZ8GZlgIHExxQNp0VXcH2kEriJ+9rDUj/oXdNYK/ZKpTWR93w7+KucIne0UcTmnTfEIxm6pP/ebBlqzQWgJS6Y4wVfvhMf5nlznsJkLgZ/1ynPrwDRmEHm5K65PojRvFfK1HZRPbpe9VdYlXZbcKNRdgStSHM9cJcQxiunSmMXuZQfXK0QKrRiCOyT9R8BcK4k+VhaMoO06V5bwaxzF3kSGyzzpsNFDHXY3vuRDtw10wa3/juh4uoTfbqAgVS11F4+zb5y932lK8MBtixrqObQP2aVu4k0jydwHQNKNWbEqngpxXSsAhvWtjWoEglf4jzIXRKEANqMTP/0NuID3rj7hSP4WVIsuz5UNTtKpd9aYZfwn0AO8gKdph7ol7AJ9+VHZqfZ9wtlfD0zPn+whpUflbNZaxGjzUq9hzknbAmLRJYCmNnfypR52s+QpYABRIrt+TpEz914WMP5Rd6A8yGQggjUZm1M4o+m3LXQ7wGLOB7eGJ+KIItWTKYtyN6WJUb0MXtrBAkPpXTWde8L1jOJCCsetdke135vLDbJh3RSV6bLOSeW4JHkbYv4O2IkVe5ryPKwOSbh1BuC2F/TKG++W6LUjkGLXgLoI8UIZpDRqn/JhGNaVCj5lfUfvLoe2RXAGXZEOb/eP20KGp0qz9TdUG2R5+sydOvFYM5xkSHstaTt5SvgwrRhLyWqS31i9EtKFN+sqafLEHuOSGtRW9iOkwf982TtYBa7JHuVsKV7frtjBmDFaGmqngsvpDLqj1QeqzxSib8uX/YYT0C2B+3QkUbWae7JThaQ0u2enCHrQNlMaMKm90pwudlWbAdCSDH8qTAPrh9/FE0YhdZA7/FCP8ViF3AlWJjtgqFCzB0enwuYESdoRJdNfAPk/hcJImeh13JhjFIFL87DYPPpywEKk53PRrCVNj/+x2FTFJ3AYwTMfvT7tfdS06SPabOyVN12Obck0+phE565xzirkHGQNjLlG7ijebAyOFoKpTxzyZhiUPV98twk3Y4UD7KjYhmDedpljqRWOawObPIwcyNkQ8yKqhGS4eheQURChWrL5yStfAcqKpjvF7jJjyS20icxS/MAP7tZxoeQmlkNaDp9BrAH8I8M29kjFd/i9T2cqeJ5A4VUI7SrFONh48Ykwd6VC8qJwVPweX0velwrbdjgHry6DpjRJIMpSv/l0uuEr9MtSikTZX58n3VkuDYGq+7lSxBiT0UijZ/6xIUPBBU/bE4DCNRLPfLmjInn4WJ7tYt1xG8lqmvd9EDyrGzN/ZpAdbuOlewi7ghePs8/jQQGMMep+siN03ooGXZngZ+2Nu2iWIuuqRZEEb8+zQibCGY48ofRV4gC0XJLbZorv0QjCOrYQL/FN1WXno0xuH59e2nAMY/s2wxRSMtF/EjigHjL8R9NacuEs9TpUEInWcE24zgtFlieFPuYuvAZQoj9Ynux90mOXHK4uQgb0MYntvyWqzESkW5bztqHrSMiyc9BcpwZ8tQybYcDklvBeqwL/LXrqaLnYb8Qannnoyhe1/msmTaw/wnCL/MZ6uNdSDnpL9I4g2QN/PWIYbiaRVfMOg+G+K/I82YgUeSrDNd2Bm1ytIYo0EaZO/GRBJJBwL4cS4I0F+SncDE9qmhZglc06oBVYtG7rJ8vdjr33AdstSpg8Z5FUpiBIrLsIbKEeRNAU4UrI+VrgjQnPtPRf3sNJq8hc2JyBWqfkIjrurSf/t2XkhTPBnVGrC0sxpYJnq8DqHswS1n/G/ljbhfhQ6na5MpdrBZ1+IjqpfFMPO54C6nY5HG9CE802kbTVg0VyBIEszgn6QhiLbP17yVk50Bd6W6V19zFgAHI0nUAVx5MJYPeCwO0/scxr8C6W1a9/VSiS96K/7rBr9ABzVQ7D6FPgqUiZY3vN7S24H+MT8ZRG/wU4uEqYsO2PHFvStWcvrtJCEVcqdhbmTLsY5Gci+tBovQ1WLYlPIYZGvPqbNKaMFG6+H92uDl5FoGWLqm68KYfS5YwM3ydGv+Z5J4pH5H0ko9uzlMZhkQOdd0aMvzgXqEDietQH48Kn2yxmG9FiJNc79o5QMOSPyQTYL0kJ3legZCFvVcmBaxCr+wTdnxDxUYtpHuNH9y/aW//JCV6ce/GIIqxlmT13XQ+X5YdM8rqcWn0Bw3CfHX3yU7/ugq4ZyECnvusZpdc1TWylOV66bscB/jp9C6iBQa8eNaXuSNcFWc5G8LkW/zHGcz23BW9BDu0vptlA+lesO22PHWY38XgN+jCUP13wl8Yt7c2DHzKrRs+gvGXSHMOMatOCFcRnM7mdES9UkNGiUPQfz6J/05KxzGEjhgrBKtMPtOOd10qS0FCAA7h6IwuIXRVNmPrTeJUpVhfuS3PzDOhOtXMnlN53+2qH520iggivil40/CZTG3NF7Llq4JZ3/kYpWQC8K2Gy42n1zFDittp5wAhAXBTsZ9uElzClWDuaJNtA964OTSOz1AK+Pu1k10TiEMBn6YXgohKTNEwZXaaGy3Wpg/YSmCNInTKrcDwkpuhotuKLsAnDQLcE4rp5zGUAn1l+OuqYWjScTqjLL5oZfKuNPbcHN8VZ9nqy78YHNesZ4D1r0jvavg2GGv+Sx0SILqIdTjbzcSL5YIknEvuthuob1LuGyxjue+EXdFa582lM7xye1WiKLKoD0SiLULBlmk/EIayKc1nlZ9RVAe9fEfhzw9qBnlOoe9RMyJRTLke2bCpSBm1BtWIqkfwMiCrLAdlZeEj+GuRKZppCbtbzJLsLk+RRBfsdszibvXMwmdFRlANjJdIN4TETrzjmb9wV0JH/qdyf+I0L2b1Hod5BgJsxsckolrp0xNsc6KUSeT+E/G0ygMugRZHzJUes5Hu6JOFF9bVtRMCRaO+DCKK/f10LRXsyXCDNUoE0ZskfXb/4aIsP510IP48xg1e+M5jHWNUWtexhKcB3CoPbGFYKPWuxhTKYGYT+VqQkw1pBH/M0ncXmEbx2OaL1sgV48K8TSiHcPn6k87EV7rcJ+WnbA6gqTZ0/D9xq51DLZI+pzv2aEdVbx+WuLALSSHj6tY1p17IhVI/VqesVbiXmmDWLb+WnvFbMK2tL0F91QZMjSfOMc+/IepKtNxegtS3xRh+AWespeAlQOmu6iuUQmirgA0qEb/Q8ZgFMk8daQ9NVC845fAX7kxnfhJwmqeLFfLFiOrkKXCH6T86M9UEFcpLCMq9Iw6j2kdB98h9iPMdvVp/sF8uZKeKAtTPdh6kbu/+SWp4uckWovTkB/VMXN9cQ5x3SleI8vAF1KWB/x98TZuEAcI4WaCaqFEectN6HGdEuvj1fCqfDW/0gdgr0ZH8osRnvudVeDPJm1Hy8jWucUqWGay6rhGOd7avTH5hV8KWFyvk31kXsV9zFLHgHTqz4j3St+9R5RBKdzVG5kzPdSmzSQ4gg53uQUSykPecI+CzMQP5TEcrmMFYQSfmzNrskRxhbo36+lgSJaPdX6Mo4YQtMIIVTG++NOG3jPxbLoALpgQ1XrTXBGrbubhzPX4S7cAS013tJHZHZv4ppCHrTYJ3ntigM5TF1uz0RrpMeoYHmw92XMr1k2rMFooLvVHG8OKfF9JVs00mbC8ZQlq9EHu+MXiej8mm1eSU8pOhLD/aAOm3dTWOw/yOb04FDbfMrsDpoBOqnfiVT+CthsSWI+l4qaR1MBP4ndeKIKfIS4VmkNeWVDcA5Bf1h38cik3ItxAaSyIOhE0TKUfAswAHWWhZ8oNNeRQ3Ok3K71wvlQRea4InN5qKEWrA8Xap4OcZ+2BXHQXTajaxNnhGAVq9C36BW+x017tNyjglhd+lPtZbN9U8ohfu/NeQZOkx3kKvDSwq0PXYwv94VyfkC2GSUCUlpg/dTLF3nH8JsN+zMZRW5dkOwYJQrWKjfthujiTJ0QwqqyBOYcFiog++bzihi2HL2WxatYgxGmnwzj0y3Jvu/rCSfuBbGdkCI9aYCjfiEMesR2nwCtvUdNoZC2g74IOCNbeM+tB/WAGPFElf7BTWFJNGU8ceK9mgj6MAb5KVxNepbANyH9KQJzSxRuCZLq17Om07G5kCDz238xFRqyq5OwTBbf+1MkPZCry98tp7rvKZFeS1OHdGuVaFsgDlXiBSSzXc9Zi9Q4mGa5XLXGsQGiCttGqNjEEuZBSiefziTZRf/mwfGL6p2JIzq1UNwUhJm6ADboXI6BtxCD9DwBsjhUSn9mbITkLcifxM7lfB1P/6z4DiM8Miq7Fy86RvWA+x9rSbZVGwT4c9OZQuRIM2XN8WIX7nqlsKC/rNcmbFrPaq9DUnG63nVRf2kvGIukNhbD3i/VSxzHjh3jUiwW6I+ykpxtof4ulqeGcKm9DHfev8esD4SKFJlGTOQH0ks+Rp6W47fIFw0A27JUwnRT7QhoEeV9Qav3pHB4hIv+3DeKIsP6jYaQJUHOf1xPoC+YAinVHL00I7wrdd0yux+2Iqk1PA2aoKo9pWyL47mfhTrZ8joJ2nNRGEMTqZlyZINUL71ZJfUp9x4yoW0J+ZXGLFCjcovmUp8DD2cTwJmvg9gRgQmyJ8Lz0NZ4x1oQKrMgwA2frEWh5/9ftUm84A6uJx4G69OAmpTIOpjRpkC1JDtbtkY5gW6Y8beJvW4QJ4x6cGUdbFP6Cy3EX3NnPooWZ31vlbbPu4wHLM9mgFU5yPWROMvzH/D8zKjE+DMeatLJbo3ZX+sM/waeGCUgiHTdKxW9j/dGmSOc+ymTAa+ct0jRpAQb5hbxHPjX854vKZniQdekv0+FI91v1iNImY0+4cLo/dD1VWHokiyEeFU/YwWKW0Og5n/R8IjOdZhizsQuHTTKLflBKtMDpAw70cVNfjDq3IhtqBL2gf6N7vjFMVz3VfBHpcRwSvV7zm/bwdJxuSj1rg3zAGfbPeUHOmth/1fpPBKfi7Yhfa2HWzIjt51SxPVVOtnJLJAa6h6TZZgPZwri3ThYPFtBH1bJprNr2Mzfk8hXnst4FIPesEvUcw/CDOIFMZknBpDXOCjClizHqHuMooHy+N8l80a8Aas6BvP8QFGoTawQZnOrIjdPBuU+QbC8qHpr4TRtkbyom8hlbvXa636P+dxzZc2f/4tzz6EYr2bdzZZFewsXIvKMH24Tmqx6s4Mht1SIPgPTvFx1FaJPmwPShxiNpomZwPieljqRB+TVwuoKbwD2EqucJT0AuEdRfSowolQo9xBbfxZDZMzg1klcf8WxHc1areCLKQUsuCX03TE+Qrph9lLtA==";
  function blueNoiseBytes() {
    return Uint8Array.from(atob(BLUE_NOISE_BASE64), (c) => c.charCodeAt(0));
  }

  // src/render/kinetic/compositor.js
  var TIMING_KEYS = Object.freeze({ "SceneAux": "gpuSceneAuxMs", "Depth Pyramid": "gpuDepthPyramidMs", "Mask Router": "gpuMaskRouterMs", "Volume Density": "gpuVolumeDensityMs", "Volume Light": "gpuVolumeLightMs", "Volume Raymarch": "gpuVolumeRaymarchMs", "Volume Composite": "gpuVolumeCompositeMs", "Cloud Density": "gpuCloudDensityMs", "Cloud Raymarch": "gpuCloudRaymarchMs", "Cloud Composite": "gpuCloudCompositeMs", "Temporal": "gpuTemporalMs", "Depth FX": "gpuDepthFXMs", "Distortion": "gpuDistortionMs", "Feedback": "gpuFeedbackMs", "Positive Bloom": "gpuPositiveBloomMs", "Dark Bloom": "gpuDarkBloomMs", "Colour LUT": "gpuColourMs", "AA Resolve": "gpuAAResolveMs", "Debug": "gpuDebugMs" });
  var KineticCompositorGPU = class {
    constructor(renderer) {
      this.r = renderer;
      this.d = renderer.device;
      this.pipelines = {};
      this.errors = {};
      this.time = 0;
      this.historyValid = false;
      this.blooms = {};
      this.passCounts = {};
      this.previousImageValid = false;
      this.bindingCache=new Map();this.bindingIDs=new WeakMap();this.defaultViews=new WeakMap();this.nextBindingID=1;
      this.bindingStats={hits:0,misses:0,evictions:0,invalidations:0,viewsCreated:0};
      this.timing = (label) => {
        this.passCounts[label] = (this.passCounts[label] || 0) + 1;
        return this.r.gpuTimestampWrites(label);
      };
    }
    own(resource) {
      if(this.disposed){PlasmaProfile.destroy(resource);throw new Error("Optical compositor has been disposed");}
      this.r.own(resource,this);
    }
    async init(signal) {
      const d = this.d;
      if (this.disposed || signal?.aborted) return;
      this.layout = createCommonLayout(d);
      this.buffer = PlasmaProfile.allocate(d,'buffer',{ label: "kinetic controls", size: KINETIC_UNIFORM_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST },this);
      this.sampler = d.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear" });
      this.black = texture(this, "neutral kinetic black", 1, 1);
      this.white = texture(this, "neutral kinetic white", 1, 1);
      this.far = texture(this, "neutral far depth", 1, 1, "r32float");
      d.queue.writeTexture({ texture: this.black }, new Uint16Array([0, 0, 0, 0]), { bytesPerRow: 8 }, [1, 1]);
      d.queue.writeTexture({ texture: this.white }, new Uint16Array([15360, 15360, 15360, 15360]), { bytesPerRow: 8 }, [1, 1]);
      d.queue.writeTexture({ texture: this.far }, new Float32Array([2e4]), { bytesPerRow: 4 }, [1, 1]);
      this.noise = PlasmaProfile.allocate(d,'texture',{ label: "64\xB2 toroidal void-ranked blue noise", size: [64, 64], format: "r8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST },this);
      d.queue.writeTexture({ texture: this.noise }, blueNoiseBytes(), { bytesPerRow: 64 }, [64, 64]);
      const stages = { mask: MASK_ROUTE, depth: DEPTH_FX, volume: VOLUME_COMPOSITE, cloud: PROCEDURAL_CLOUD_COMPOSITE, distortion: DISTORTION, colour: COLOUR, aa: AA_RESOLVE, debug: DEBUG_VIEW, positiveMask: bloomMaskShader(false), positiveH: bloomBlurShader(false, false), positiveV: bloomBlurShader(false, true), positiveCompose: bloomCompositeShader(false), darkMask: bloomMaskShader(true), darkH: bloomBlurShader(true, false), darkV: bloomBlurShader(true, true), darkCompose: bloomCompositeShader(true) };
      const entries = Object.entries(stages);
      const stageLayout = d.createPipelineLayout({ bindGroupLayouts: [this.layout] });
      for (let i = 0; i < entries.length; i += 4) {
        await Promise.all(entries.slice(i, i + 4).map(async ([name, shader]) => {
          try {
            this.pipelines[name] = await safePipeline(d, `Kinetic ${name}`, shader, "main", ["rgba16float"], stageLayout);
          } catch (e) {
            this.fail(name, e);
          }
        }));
        if (this.disposed || signal?.aborted) return;
      }
      for (const [name, Class] of [["aux", SceneAuxGPU], ["temporal", TemporalFieldGPU], ["volume", XenoVolumeGPU], ["cloud", ProceduralCloudGPU]]) {
        try {
          const instance = new Class(name === "aux" ? this.r : this, this);
          this[name] = instance;
          await instance.init();
        } catch (e) {
          this[name]?.dispose?.();
          this[name] = null;
          this.fail(name, e);
        }
        if (this.disposed || signal?.aborted) return;
      }
      this.ready = true;
    }
    fail(name, error) {
      this.errors[name] = error?.message || String(error);
      this.r.onError(`V4.4b ${name} disabled; base scene retained: ${this.errors[name]}`);
    }
    resources(overrides = {}) {
      return { image: this.r.hdr || this.black, depth: this.auxActive ? this.aux.depth : this.far, aux: this.auxActive ? this.aux.surface : this.black, volume: this.volumeResult || (this.cloudActive ? this.cloud.raw : this.black), signals: this.volumeActive ? this.volume.signals : this.black, history: this.temporal?.current("scene") || (this.previousImageValid ? this.previousImage : null) || this.black, historyDepth: this.temporal?.tracks.get("scene")?.depth || this.far, feedback: this.temporal?.current("feedback") || this.black, atlas: this.r.detail, environment: this.r.plasmaEnvironment, lut: this.r.lutTexture, noise: this.noise, pyramid: this.pyramidActive ? this.aux.pyramid : this.auxActive ? this.aux.depth : this.far, extra: this.black, router: this.preMask || this.white, hdri: this.r.chamberLayers || this.r.hdriEnvironment || this.black, ...overrides };
    }
    invalidateBindings() {
      this.bindingCache.clear();this.defaultViews=new WeakMap();this.bindingStats.invalidations++;
    }
    bindingID(resource) {
      let id=this.bindingIDs.get(resource);
      if(!id){id=this.nextBindingID++;this.bindingIDs.set(resource,id);}
      return id;
    }
    defaultView(texture) {
      let view=this.defaultViews.get(texture);
      if(!view){view=texture.createView();this.defaultViews.set(texture,view);this.bindingStats.viewsCreated++;}
      return view;
    }
    group(overrides = {}) {
      const q = this.resources(overrides), keys = ["image", "depth", "aux", "volume", "signals", "history", "historyDepth", "feedback", "atlas", "environment", "lut", "noise", "pyramid", "extra", "router", "hdri"];
      const buffer=q.buffer||this.buffer,resources=keys.map(key=>q[key]),key=[buffer,...resources].map(resource=>this.bindingID(resource)).join(':');
      const cached=this.bindingCache.get(key);
      if(cached){this.bindingStats.hits++;return cached;}
      const group=this.d.createBindGroup({layout:this.layout,entries:[{binding:0,resource:{buffer}},{binding:1,resource:this.sampler},...resources.map((resource,i)=>({binding:i+2,resource:this.defaultView(resource)}))]});
      // A bounded FIFO covers alternating temporal targets and ordinary pass
      // combinations. Contents/uniform updates preserve binding identity.
      if(this.bindingCache.size>=128){this.bindingCache.delete(this.bindingCache.keys().next().value);this.bindingStats.evictions++;}
      this.bindingCache.set(key,group);this.bindingStats.misses++;return group;
    }
    prepare(s, dt) {
      this.settings = s;
      this.passCounts = {};
      if (!s.paused) this.time += Math.max(0, Math.min(dt, 0.1));
      const r = this.r, w = r.width, h = r.height;
      const sizeKey = [w, h, r.outputWidth, r.outputHeight, r.sampleCount].join(":");
      if (sizeKey !== this.sizeKey) {
        this.releaseScreen();
        this.sizeKey = sizeKey;
        this.historyValid = false;
        this.temporal?.reset(null, "resize / quality allocation");
      }
      const state = { mode: s.sceneMode, position: Array.from(r.uniforms.subarray(16, 19)), forward: Array.from(r.uniforms.subarray(28, 31)), orbit: r.camera.orbit };
      const semantic = [s.sceneMode, s.volumeSpace, s.volumeResolution, s.volumeRenderScale, s.volumeSource, s.volumeSourceB, s.temporalSamples, s.jitterPattern, s.volumeEnabled, s.procCloudEnabled, s.feedbackEnabled, s.projectionA, s.projectionB, s.meshAsset, s.depthEnabled, s.distortionEnabled].join("|");
      if (cameraDiscontinuity(this.cameraState, state) || semantic !== this.semantic || s.sceneMode === "mesh" && this.geometry !== r.customMesh) {
        this.temporal?.reset(null, "camera / mode / sampling discontinuity");
        this.historyValid = false;
        this.previousImageValid = false;
      }
      this.cameraState = state;
      this.semantic = semantic;
      this.geometry = r.customMesh;
      this.active = hasKineticWork(s);
      if (!this.active && this.wasActive) {
        this.releaseScreen();
        this.aux?.disposeTargets();
        for (const name of ["scene", "volume", "feedback"]) this.temporal?.release(name);
      }
      this.wasActive = this.active;
      this.auxActive = !!(this.active && this.aux?.ready);
      if (this.auxActive) this.aux.ensure(w, h, s);
      this.volumeActive = !!(s.volumeEnabled && this.volume?.ready && this.auxActive);
      if (this.volumeActive) {
        const priorRaw = this.volume.raw;
        this.volume.ensure(w, h, s);
        if (priorRaw !== this.volume.raw) this.volumeResult = null;
        this.volume.prepare(s, this.time);
      } else if (this.volume?.n) {
        this.volume.release();
        this.temporal?.release("volume");
        this.volumeResult = null;
      }
      this.cloudActive = !!(s.procCloudEnabled && this.cloud?.ready && this.auxActive);
      if (this.cloudActive) {
        this.cloud.ensure(w, h, s);
        this.cloud.prepare(s, this.time, r.frames);
      } else if (this.cloud?.n) this.cloud.release();
      const usesNew = (v) => /^(scene-|inverse-|depth-|normal-|surface-|volume-|history-|feedback|silhouette|chamber-|silicon-|plasma-|ion-|gas-|rf-)/.test(v);
      this.needSceneMask = !!(s.maskEnabled && [s.maskSourceA, s.maskSourceB].some(usesNew));
      this.needPreMask = this.needSceneMask || this.volumeActive && s.volumeUseMask;
      if (this.needPreMask && !this.preMask) {
        this.preMask = texture(this, "shared current depth / prior volume mask", w, h);
        r.rebuildSceneGroup();
      } else if (!this.needPreMask && this.preMask) {
        r.retire([this.preMask]);
        this.preMask = null;
        r.rebuildSceneGroup();
      }
      const activeMasks = [...s.maskEnabled ? [s.maskSourceA, s.maskSourceB] : [], s.volumeEnabled ? s.volumeMask : null, s.depthEnabled ? s.depthMask : null, s.distortionEnabled ? s.distortionMask : null, s.feedbackEnabled ? s.feedbackMask : null, s.positiveEnabled ? s.positiveMask : null, s.darkEnabled ? s.darkMask : null, s.colourEnabled ? s.colourMask : null];
      this.pyramidActive = !!(this.auxActive && this.aux.reduce && s.depthPyramidEnabled && (s.depthEnabled || s.darkEnabled || s.kineticDebug === "depth-pyramid" || activeMasks.includes("silhouette")));
      if (!s.temporalEnabled && s.temporalSamples === "off") this.temporal?.release("scene");
      if (!s.feedbackEnabled) this.temporal?.release("feedback");
      if (!s.volumeTemporal) {
        this.volumeResult = this.volumeActive ? this.volume.raw : null;
        this.temporal?.release("volume");
      }
      this.needPriorImage = [...s.maskEnabled ? [s.maskSourceA, s.maskSourceB] : [], s.volumeEnabled ? s.volumeMask : null, s.depthEnabled ? s.depthMask : null, s.distortionEnabled ? s.distortionMask : null, s.feedbackEnabled ? s.feedbackMask : null, s.positiveEnabled ? s.positiveMask : null, s.darkEnabled ? s.darkMask : null, s.colourEnabled ? s.colourMask : null, s.distortionEnabled ? s.distortionSource : null].some((v) => v?.startsWith("history"));
      if (this.needPriorImage && !this.previousImage) this.previousImage = texture(this, "prior scene for general history masks", w, h);
      if (!this.needPriorImage && this.previousImage) {
        r.retire([this.previousImage]);
        this.previousImage = null;
        this.previousImageValid = false;
      }
      if (this.active && !this.ping) this.ping = [texture(this, "compositor scratch A", w, h), texture(this, "compositor scratch B", w, h)];
      for (const kind of ["positive", "dark"]) if (!s[`${kind}Enabled`] && this.blooms[kind]) {
        r.retire(this.blooms[kind].textures);
        delete this.blooms[kind];
      }
      if ((w !== r.outputWidth || h !== r.outputHeight) && !this.resolved) this.resolved = texture(this, "high-quality presentation resolve", r.outputWidth, r.outputHeight);
      this.params = packKinetic(s, r, this, dt);
      this.params[47 * 4 + 3] = this.pyramidActive ? this.aux.mipCount : 1;
      this.params[46 * 4 + 1] = Math.min(s.debugMip, this.params[47 * 4 + 3] - 1);
      this.d.queue.writeBuffer(this.buffer, 0, this.params);
    }
    beforeScene(encoder, s) {
      if (!this.auxActive) return;
      this.aux.encode(encoder, s, this.timing);
      if (this.pyramidActive) this.aux.encodePyramid(encoder, this.timing, true);
      if (this.needPreMask && this.pipelines.mask) {
        const group = this.group({ image: this.previousImageValid ? this.previousImage : this.black, volume: this.volumeResult || (this.cloudActive ? this.cloud.raw : this.black), router: this.white });
        renderPass(encoder, this.pipelines.mask, group, [this.preMask], "Mask Router", this.timing);
      }
    }
    next(input) {
      return this.ping[0] === input ? this.ping[1] : this.ping[0];
    }
    run(encoder, key, input, label, extra = {}) {
      const pipeline = this.pipelines[key];
      if (!pipeline) return input;
      const out = this.next(input);
      renderPass(encoder, pipeline, this.group({ image: input, ...extra }), [out], label, this.timing);
      return out;
    }
    bloom(encoder, kind, input, s) {
      if (!["Mask", "H", "V", "Compose"].every((k) => this.pipelines[kind + k])) return input;
      const w = Math.max(1, Math.ceil(this.r.width / +s.bloomResolution)), h = Math.max(1, Math.ceil(this.r.height / +s.bloomResolution));
      let b = this.blooms[kind];
      if (!b || b.width !== w || b.height !== h) {
        if (b) this.r.retire(b.textures);
        b = { width: w, height: h, textures: [texture(this, `${kind} bloom mask`, w, h), texture(this, `${kind} bloom horizontal`, w, h), texture(this, `${kind} bloom vertical`, w, h)] };
        this.blooms[kind] = b;
      }
      const label = kind === "dark" ? "Dark Bloom" : "Positive Bloom";
      renderPass(encoder, this.pipelines[kind + "Mask"], this.group({ image: input }), [b.textures[0]], label, this.timing);
      renderPass(encoder, this.pipelines[kind + "H"], this.group({ image: b.textures[0] }), [b.textures[1]], label, this.timing);
      renderPass(encoder, this.pipelines[kind + "V"], this.group({ image: b.textures[1] }), [b.textures[2]], label, this.timing);
      return this.run(encoder, kind + "Compose", input, label, { extra: b.textures[2] });
    }
    afterScene(encoder, s) {
      let current = this.r.hdr;
      this.volumeResult = this.volumeActive ? this.volume.raw : null;
      if (this.volumeActive) {
        this.volume.encodeCache(encoder, s, this.timing);
        this.volumeResult = this.volume.encodeRay(encoder, this.resources({ volume: this.black, signals: this.black, extra: this.far }), this.timing);
        if (s.volumeTemporal && this.temporal?.ready) this.volumeResult = this.temporal.resolve(encoder, "volume", this.volumeResult, this.volume.depth, this.volume.width, this.volume.height, this.resources(), s, this.timing);
      }
      let cloudResult = null;
      if (this.cloudActive) {
        this.cloud.encodeCache(encoder, this.timing);
        cloudResult = this.cloud.encodeRay(encoder, this.aux.depth, this.timing);
      }
      if (this.active && this.auxActive) {
        if (s.depthEnabled) current = this.run(encoder, "depth", current, "Depth FX");
        if (this.volumeActive) current = this.run(encoder, "volume", current, "Volume Composite", { extra: this.volume.depth });
        if (this.cloudActive && cloudResult) current = this.run(encoder, "cloud", current, "Cloud Composite", { volume: cloudResult });
        if (s.distortionEnabled) current = this.run(encoder, "distortion", current, "Distortion");
        if ((s.temporalEnabled || s.temporalSamples !== "off") && this.temporal?.ready) current = this.temporal.resolve(encoder, "scene", current, this.aux.depth, this.r.width, this.r.height, this.resources(), s, this.timing);
        if (s.feedbackEnabled && this.temporal?.ready) {
          const feedback = this.temporal.feedback(encoder, current, this.aux.depth, this.r.width, this.r.height, this.resources(), s, this.timing), out = this.next(current);
          renderPass(encoder, this.temporal.feedbackComposite, this.group({ image: current, feedback }), [out], "Feedback", this.timing);
          current = out;
        }
        if (s.positiveEnabled) current = this.bloom(encoder, "positive", current, s);
        if (s.darkEnabled) current = this.bloom(encoder, "dark", current, s);
        if (s.colourEnabled) current = this.run(encoder, "colour", current, "Colour LUT");
        if (s.kineticDebug !== "final") {
          let extra = this.black;
          if (s.kineticDebug === "positive-bloom") extra = this.blooms.positive?.textures[0] || this.black;
          if (s.kineticDebug === "dark-bloom") extra = this.blooms.dark?.textures[0] || this.black;
          current = this.run(encoder, "debug", current, "Debug", { volume: this.volumeActive ? this.volume.raw : this.black, extra });
        }
      }
      if (this.resolved && this.pipelines.aa) {
        renderPass(encoder, this.pipelines.aa, this.group({ image: current }), [this.resolved], "AA Resolve", this.timing);
        current = this.resolved;
      }
      if (this.needPriorImage && this.previousImage) {
        encoder.copyTextureToTexture({ texture: this.r.hdr }, { texture: this.previousImage }, [this.r.width, this.r.height]);
        this.previousImageValid = true;
      }
      this.previousVP = new Float32Array(this.r.uniforms.subarray(0, 16));
      this.previousCamera = Array.from(this.r.uniforms.subarray(16, 19));
      this.previousJitter = [...this.r.frameJitter || [0, 0]];
      this.historyValid = true;
      return current;
    }
    releaseScreen() {
      this.invalidateBindings();
      this.r.retire([...this.ping || [], this.preMask, this.resolved, this.previousImage, ...Object.values(this.blooms).flatMap((v) => v.textures)]);
      this.ping = null;
      this.preMask = null;
      this.resolved = null;
      this.previousImage = null;
      this.previousImageValid = false;
      this.blooms = {};
      this.volumeResult = null;
      this.temporal?.reset(null, "resource generation changed");
      this.r.rebuildSceneGroup();
    }
    metrics() {
      return { active: this.active, bindings:{...this.bindingStats,entries:this.bindingCache.size,maxEntries:128}, passes: { ...this.passCounts }, timingActivity: Object.fromEntries(Object.entries(TIMING_KEYS).map(([label, key]) => [key, this.passCounts[label] || 0])), errors: { ...this.errors }, volume: this.volume?.metrics() || null, proceduralCloud: this.cloud?.metrics() || null, historyResets: this.temporal?.resetCount || 0, lastHistoryReset: this.temporal?.lastReset, historyTracks: Object.fromEntries([...this.temporal?.tracks || []].map(([key, t]) => [key, { size: [t.width, t.height], age: t.age, valid: t.valid }])), maskLatency: "Current depth/normal; previous-frame volume/history in scene materials. Current volume/history in compositor.", depthPyramidLevels: this.pyramidActive ? this.aux?.mipCount : 0 };
    }
    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      this.releaseScreen();
      this.aux?.dispose();
      this.volume?.dispose();
      this.cloud?.dispose();
      this.temporal?.dispose();
      this.r.retire([this.black, this.white, this.far, this.noise, this.buffer]);
      this.r.releaseOwner(this);
      this.black = this.white = this.far = this.noise = this.buffer = null;
      this.ready = false;
    }
  };

  // src/render/spectrum.js
  var TAU = Math.PI * 2;
  function gaussian(rng) {
    const u = Math.max(1e-7, rng()), v = Math.max(1e-7, rng());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  }
  function makeSpectrum(n2, span, seed, { wind = 10.5, peak = 90 } = {}) {
    const rng = seeded(seed), raw = new Float32Array(n2 * n2 * 2);
    const primary = -0.25, secondary = 1.02, g = 9.81;
    const windDir = [Math.cos(primary), Math.sin(primary)];
    const crossDir = [Math.cos(secondary), Math.sin(secondary)];
    const omegaPeak = Math.sqrt(g * TAU / Math.max(peak, 4));
    let energy = 0;
    for (let z = 0; z < n2; z++) for (let x = 0; x < n2; x++) {
      const sx = x <= n2 / 2 ? x : x - n2, sz = z <= n2 / 2 ? z : z - n2;
      const kx = TAU * sx / span, kz = TAU * sz / span, k = Math.hypot(kx, kz), o = (z * n2 + x) * 2;
      if (k < 1e-6) {
        raw[o] = raw[o + 1] = 0;
        continue;
      }
      const omega = Math.sqrt(g * k), sigma = omega <= omegaPeak ? 0.07 : 0.09;
      const r = Math.exp(-((omega - omegaPeak) ** 2) / (2 * sigma * sigma * omegaPeak * omegaPeak));
      const gamma = Math.pow(3.3, r);
      const base = 81e-4 * g * g / Math.max(omega ** 5, 1e-8) * Math.exp(-1.25 * Math.pow(omegaPeak / omega, 4)) * gamma;
      const jac = 0.5 * g / Math.max(omega, 1e-5), dir0 = Math.max(0, (kx * windDir[0] + kz * windDir[1]) / k);
      const dir1 = Math.max(0, (kx * crossDir[0] + kz * crossDir[1]) / k);
      const spreading = Math.pow(dir0, 4) * 0.86 + Math.pow(dir1, 6) * 0.14;
      const capillaryDamp = Math.exp(-Math.pow(k * 0.3, 2));
      const density = base * jac * spreading * capillaryDamp * (0.65 + 0.035 * wind);
      const s = Math.sqrt(Math.max(density, 0) * 0.5), re = gaussian(rng) * s, im = gaussian(rng) * s;
      raw[o] = re;
      raw[o + 1] = im;
      energy += re * re + im * im;
    }
    const desired = 0.72, scale = desired * n2 * n2 / Math.max(Math.sqrt(energy), 1e-6);
    for (let i = 0; i < raw.length; i++) raw[i] *= scale;
    const out = new Float32Array(n2 * n2 * 4);
    for (let z = 0; z < n2; z++) for (let x = 0; x < n2; x++) {
      const nx = (n2 - x) % n2, nz = (n2 - z) % n2, i = z * n2 + x, ni = nz * n2 + nx, o = i * 4;
      out[o] = raw[i * 2];
      out[o + 1] = raw[i * 2 + 1];
      out[o + 2] = raw[ni * 2];
      out[o + 3] = -raw[ni * 2 + 1];
    }
    return out;
  }

  // src/render/fft-shaders.js
  var SPECTRUM_EVOLVE_WGSL = (
    /* wgsl */
    `
struct Data { values: array<vec4<f32>> };
@group(0) @binding(0) var<storage, read> spectrum: Data;
@group(0) @binding(1) var<storage, read_write> dst: Data;
@group(0) @binding(2) var<storage, read> params: Data;
fn cmul(a:vec2f,b:vec2f)->vec2f{return vec2f(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3<u32>){
 let p=params.values[0];let n=u32(p.y+.5);let id=gid.x;if(id>=n*n){return;}let x=id%n;let z=id/n;
 let sx=select(f32(x),f32(i32(x)-i32(n)),x>n/2u);let sz=select(f32(z),f32(i32(z)-i32(n)),z>n/2u);
 let k=vec2f(sx,sz)*6.28318530718/p.z;let km=length(k);if(km<.00001){dst.values[id]=vec4f(0);return;}
 let omega=sqrt(9.81*km);let ph=omega*p.x;let e=vec2f(cos(ph),sin(ph));let em=vec2f(cos(ph),-sin(ph));let h=spectrum.values[id];
 let v=(cmul(h.xy,e)+cmul(h.zw,em))*p.w;dst.values[id]=vec4f(v,0,0);
}`
  );
  var BIT_REVERSE_WGSL = (
    /* wgsl */
    `
struct Data{values:array<vec4<f32>>};
@group(0) @binding(0) var<storage,read> src:Data;
@group(0) @binding(1) var<storage,read_write> dst:Data;
@group(0) @binding(2) var<storage,read> params:Data;
fn revbits(x0:u32,bits:u32)->u32{var x=x0;var r=0u;for(var i=0u;i<9u;i=i+1u){if(i<bits){r=(r<<1u)|(x&1u);x=x>>1u;}}return r;}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3<u32>){let p=params.values[0];let n=u32(p.x+.5);let axis=u32(p.y+.5);let bits=u32(p.z+.5);let id=gid.x;if(id>=n*n){return;}let x=id%n;let z=id/n;let c=select(x,z,axis==1u);let r=revbits(c,bits);let sid=select(z*n+r,r*n+x,axis==1u);dst.values[id]=src.values[sid];}
`
  );
  var FFT_STAGE_WGSL = (
    /* wgsl */
    `
struct Data{values:array<vec4<f32>>};
@group(0) @binding(0) var<storage,read> src:Data;
@group(0) @binding(1) var<storage,read_write> dst:Data;
@group(0) @binding(2) var<storage,read> params:Data;
fn cmul(a:vec2f,b:vec2f)->vec2f{return vec2f(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3<u32>){
 let p=params.values[0];let n=u32(p.x+.5);let axis=u32(p.y+.5);let stage=u32(p.z+.5);let id=gid.x;if(id>=n*n){return;}let x=id%n;let z=id/n;let coord=select(x,z,axis==1u);
 let m=1u<<(stage+1u);let halfSize=m>>1u;let j=coord%m;let k=j%halfSize;let base=coord-j;let ca=base+k;let cb=ca+halfSize;
 let ia=select(z*n+ca,ca*n+x,axis==1u);let ib=select(z*n+cb,cb*n+x,axis==1u);let a=src.values[ia].xy;let b=src.values[ib].xy;
 let angle=6.28318530718*f32(k)/f32(m);let w=vec2f(cos(angle),sin(angle));let wb=cmul(w,b);let out=select(a+wb,a-wb,j>=halfSize);dst.values[id]=vec4f(out,0,0);
}`
  );
  var FINALIZE_OCEAN_WGSL = (
    /* wgsl */
    `
struct Data{values:array<vec4<f32>>};
@group(0) @binding(0) var<storage,read> src:Data;
@group(0) @binding(1) var<storage,read_write> oceanState:Data;
@group(0) @binding(2) var<storage,read> params:Data;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3<u32>){
 let p=params.values[0];let fp=params.values[1];let n=u32(p.x+.5);let id=gid.x;if(id>=n*n){return;}let x=id%n;let z=id/n;let xm=(x+n-1u)%n;let xp=(x+1u)%n;let zm=(z+n-1u)%n;let zp=(z+1u)%n;let norm=1.0/(f32(n)*f32(n));
 let h=src.values[id].x*norm;let hx0=src.values[z*n+xm].x*norm;let hx1=src.values[z*n+xp].x*norm;let hz0=src.values[zm*n+x].x*norm;let hz1=src.values[zp*n+x].x*norm;let step=p.y/f32(n);
 let dx=(hx1-hx0)/(2.0*step);let dz=(hz1-hz0)/(2.0*step);let normal=normalize(vec3f(-dx,1.0,-dz));
 let horiz=vec2f(-dx,-dz)*p.z*.38;let lap=(hx1+hx0+hz1+hz0-4.0*h)/max(step*step,.0001);
 let compression=smoothstep(.024,.16,max(lap*p.z,0.0)*p.w)*.88+smoothstep(.62,1.55,h)*.10;
 let prevFoam=oceanState.values[id*2u+1u].w;let persisted=prevFoam*exp(-max(fp.x,0.0)*max(fp.y,.01));let foam=clamp(max(persisted,compression),0.0,1.0);
 oceanState.values[id*2u]=vec4f(horiz.x,h,horiz.y,smoothstep(.32,1.25,h));
 oceanState.values[id*2u+1u]=vec4f(normal,foam);
}`
  );

  // src/render/ocean.js
  async function checkedModule(device, code2, label) {
    const module = device.createShaderModule({ code: code2, label });
    if (!module.getCompilationInfo) return module;
    const info = await module.getCompilationInfo();
    const errors = info.messages.filter((m) => m.type === "error");
    if (errors.length) throw new Error(`${label}: ${errors.map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join("; ")}`);
    return module;
  }
  var CONFIGS = [{ n: 128, span: 1350, weight: 0.98, chop: 0.84, wind: 11.5, peak: 100 }, { n: 128, span: 275, weight: 0.29, chop: 0.48, wind: 9, peak: 27 }, { n: 64, span: 58, weight: 0.045, chop: 0.16, wind: 6.5, peak: 6.5 }];
  var OceanSimulation = class {
    constructor(device) {
      this.device = device;
      this.cascades = [];
      this.buffers = [];
      this.time = 0;
      this.dispatches = 0;
    }
    buffer(data, label, extra = 0) {
      const size = typeof data === "number" ? data : data.byteLength;
      const b = PlasmaProfile.allocate(this.device,'buffer',{ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | extra, label });
      this.buffers.push(b);
      if (typeof data !== "number") this.device.queue.writeBuffer(b, 0, data);
      return b;
    }
    async init(signal) {
      this.pipelines = {};
      for (const [key, code2] of Object.entries({ evolve: SPECTRUM_EVOLVE_WGSL, reverse: BIT_REVERSE_WGSL, stage: FFT_STAGE_WGSL, finalize: FINALIZE_OCEAN_WGSL })) {
        const module = await checkedModule(this.device, code2, `ocean ${key}`);
        if (this.disposed || signal?.aborted) return;
        this.pipelines[key] = await this.device.createComputePipelineAsync({ label: `ocean ${key}`, layout: "auto", compute: { module, entryPoint: "main" } });
        if (this.disposed || signal?.aborted) return;
      }
      const bind = (pipeline, bufs) => this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: bufs.map((buffer, binding) => ({ binding, resource: { buffer } })) });
      this.cascades = CONFIGS.map((config, index) => {
        const { n: n2, span } = config, cells = n2 * n2, c = { ...config };
        c.state = this.buffer(cells * 32, `ocean state ${index}`);
        c.spectrum = this.buffer(makeSpectrum(n2, span, 9137 + 93 + index * 977, config), `spectrum ${index}`);
        const a = this.buffer(cells * 16, "FFT A"), b = this.buffer(cells * 16, "FFT B");
        c.evolveParams = this.buffer(new Float32Array([0, n2, span, 1]), "evolution parameters");
        c.finalParams = this.buffer(new Float32Array([n2, span, config.chop, 1, 1 / 60, 0.62, 0, 0]), "finalize parameters");
        c.commands = [["evolve", bind(this.pipelines.evolve, [c.spectrum, a, c.evolveParams])]];
        let src = a, dst = b;
        const bits = Math.log2(n2);
        for (let axis = 0; axis < 2; axis++) {
          const param = this.buffer(new Float32Array([n2, axis, bits, 0]), "reverse parameters");
          c.commands.push(["reverse", bind(this.pipelines.reverse, [src, dst, param])]);
          [src, dst] = [dst, src];
          for (let stage = 0; stage < bits; stage++) {
            const p = this.buffer(new Float32Array([n2, axis, stage, 0]), "FFT stage parameters");
            c.commands.push(["stage", bind(this.pipelines.stage, [src, dst, p])]);
            [src, dst] = [dst, src];
          }
        }
        c.commands.push(["finalize", bind(this.pipelines.finalize, [src, c.state, c.finalParams])]);
        return c;
      });
    }
    encode(encoder, dt, s, timestampWrites = null) {
      this.time += Math.max(0, Math.min(dt, 0.05));
      const desc = { label: "Spectral FFT" };
      if (timestampWrites) desc.timestampWrites = timestampWrites;
      const pass = PlasmaProfile.beginPass(encoder,'compute',desc);
      for (const c of this.cascades) {
        this.device.queue.writeBuffer(c.evolveParams, 0, new Float32Array([this.time, c.n, c.span, s.waves]));
        this.device.queue.writeBuffer(c.finalParams, 0, new Float32Array([c.n, c.span, c.chop * s.choppiness, s.waves, dt, 0.62, 0, 0]));
        for (const [key, group] of c.commands) {
          pass.setPipeline(this.pipelines[key]);
          pass.setBindGroup(0, group);
          PlasmaProfile.dispatch(pass,Math.ceil(c.n * c.n / 64));
          this.dispatches++;
        }
      }
      pass.end();
    }
    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      for (const b of this.buffers) PlasmaProfile.destroy(b);
      this.buffers = [];
      this.cascades = [];
    }
  };

  // src/core/math.js
  var TAU2 = Math.PI * 2;
  var dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  var cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  function normal(a) {
    const n2 = Math.hypot(...a) || 1;
    return a.map((v) => v / n2);
  }
  function multiply(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  }
  function cameraMatrix(position, forward, aspect, near = 0.1, far = 4e3, fov = 0.92) {
    const right = normal(cross(forward, [0, 1, 0])), up = normal(cross(right, forward));
    const [r, u, f] = [right, up, forward];
    const view = new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, position), -dot(u, position), dot(f, position), 1]);
    const t = 1 / Math.tan(fov / 2), projection = new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, far / (near - far), -1, 0, 0, near * far / (near - far), 0]);
    return { matrix: multiply(projection, view), right, up, forward, tan: 1 / t };
  }

  // src/environment/pattern.js
  var TAU3 = Math.PI * 2;
  function downsample(data, w, h) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), out = new Float32Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const x0 = Math.floor(x * w / nw), x1 = Math.max(x0 + 1, Math.floor((x + 1) * w / nw)), y0 = Math.floor(y * h / nh), y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / nh));
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) for (let c = 0; c < 4; c++) out[(y * nw + x) * 4 + c] += data[(yy * w + xx) * 4 + c] / ((x1 - x0) * (y1 - y0));
    }
    return { data: out, width: nw, height: nh };
  }
  var f32 = new Float32Array(1);
  var u32 = new Uint32Array(f32.buffer);
  function halfFloat(value) {
    f32[0] = Math.max(-65504, Math.min(65504, Number.isFinite(value) ? value : 0));
    const x = u32[0], sign = x >>> 16 & 32768, e = (x >>> 23 & 255) - 127 + 15, m = x & 8388607;
    if (e <= 0) {
      if (e < -10) return sign;
      return sign | ((m | 8388608) >> 1 - e) + 4096 >> 13;
    }
    if (e >= 31) return sign | 31743;
    return sign | (e << 10) + (m + 4096 >> 13);
  }
  function mipChain(data, width, height) {
    const levels = [];
    while (true) {
      const half = new Uint16Array(data.length);
      for (let i = 0; i < data.length; i++) half[i] = halfFloat(data[i]);
      levels.push({ data: half, width, height });
      if (width === 1 && height === 1) break;
      ({ data, width, height } = downsample(data, width, height));
    }
    return levels;
  }

  // src/render/renderer.js
  function noise(x, y, period, seed) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, s = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const gradient = (a2, b2, dx, dy) => {
      a2 = (a2 % period + period) % period;
      b2 = (b2 % period + period) % period;
      const q = Math.sin(a2 * 127.1 + b2 * 311.7 + seed * 7.13) * 43758.5453;
      const angle = (q - Math.floor(q)) * Math.PI * 2;
      return Math.cos(angle) * dx + Math.sin(angle) * dy;
    };
    const a = gradient(ix, iy, fx, fy), b = gradient(ix + 1, iy, fx - 1, fy), c = gradient(ix, iy + 1, fx, fy - 1), d = gradient(ix + 1, iy + 1, fx - 1, fy - 1);
    return (a + (b - a) * s(fx)) * (1 - s(fy)) + (c + (d - c) * s(fx)) * s(fy);
  }
  function detailAtlas(size = 128) {
    const data = new Float32Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let v = 0, amp = 0.6, period = 8;
      for (let o = 0; o < 4; o++) {
        v += noise(x / size * period, y / size * period, period, 19 + o * 17) * amp;
        amp *= 0.5;
        period *= 2;
      }
      const i = (y * size + x) * 4;
      data[i] = clamp(0.5 + v, 0, 1);
      data[i + 1] = clamp(Math.abs(v) * 3.8, 0, 1);
      data[i + 2] = clamp(1 - Math.abs(v) * 3.3, 0, 1);
      data[i + 3] = clamp(0.5 + noise(x / size * 16, y / size * 16, 16, 73), 0, 1);
    }
    return mipChain(data, size, size);
  }

  // src/core/kinetic-presets.js
  var labels = { depth: "Depth", temporal: "Temporal", volume: "XenoVolume", compositor: "Compositor", aa: "AA / Filtering", performance: "Performance" };
  var KINETIC_PANEL_DEFINITIONS = Object.freeze(Object.fromEntries(KINETIC_GROUPS.map((id) => [id, { label: labels[id], keys: kineticPanelKeys(id) }])));
  var KINETIC_SUBMENUS = Object.freeze(Object.fromEntries(KINETIC_GROUPS.map((id) => [`kinetic-${id}`, { label: labels[id].toUpperCase(), globalPanel: "surface", keys: kineticPanelKeys(id) }])));
  var KINETIC_DEMOS = Object.freeze({
    "VOXEL SPRAY": { description: "24\xB3 nearest cells, stochastic dropout, a depth-coupled shell and stable reconstruction.", scene: "liquid", settings: { volumeEnabled: true, volumeResolution: "24", volumeSpace: "surface-shell", volumeSteps: "8", volumeInterpolation: "nearest", volumeDitherType: "blue-noise", volumeQuantize: 24, volumeDropout: 0.65, volumeDensity: 1.2, volumeThreshold: 0.61, volumeSoftness: 0.06, volumeSourceMix: 0.18, volumeCoverage: 0.45, volumeCellEdges: 0.8, volumeEmission: 1.4, volumeEnvironment: 0.06, volumeShellThickness: 42, volumeMicrodetail: 0.7, volumeMicroSource: "hash", volumeDensityFPS: 12, volumeLightFPS: 6, volumeTemporalWeight: 0.82, temporalSamples: "8", positiveEnabled: true, positiveAmount: 0.2, volumeColor: "71EEEF" } },
    "ION VEIL": { description: "Smooth cached plasma with a soft shell, depth-aware displacement and low-resolution bloom.", scene: "liquid", settings: { volumeEnabled: true, volumeResolution: "32", volumeSpace: "surface-shell", volumeShellThickness: 70, volumeThreshold: 0.42, volumeDensity: 0.25, volumeEmission: 0.8, volumeSourceB: "billow", volumeSourceMix: 0.15, volumeEnvironment: 0.08, volumeDropout: 0, volumeDither: 0.25, volumeMicrodetail: 0.1, volumeLighting: "cached-march", volumeLightSteps: 4, volumeSteps: "12", distortionEnabled: true, distortionSource: "volume-gradient", distortionStrength: 14, distortionChromatic: 0.2, temporalSamples: "8", positiveEnabled: true, positiveAmount: 0.32, volumeColor: "48FFD6" } },
    "PHASE DUST": { description: "Sparse hash cells, eight ray samples and chromatic shear; intentionally granular.", scene: "field", settings: { volumeEnabled: true, volumeSpace: "camera-slab", volumeResolution: "32", volumeSource: "hash", volumeSourceB: "cellular", volumeThreshold: 0.7, volumeSoftness: 0.03, volumeDensity: 0.7, volumeDropout: 0.78, volumeEmission: 1.5, volumeEnvironment: 0.04, volumeBlend: "add", volumeRenderScale: "3", volumeInterpolation: "nearest", volumeMicrodetail: 0.9, volumeMicroSource: "blue-noise", volumeSize: 340, volumeRange: 500, volumeDitherType: "bayer4", distortionEnabled: true, distortionSource: "procedural", distortionStrength: 18, distortionChromatic: 1.4, temporalSamples: "4", volumeColor: "E8C3FF" } },
    "CELLULAR STORM": { description: "Voronoi / cellular difference cache, cached shadows, positive and negative spread plus feedback.", scene: "field", settings: { volumeEnabled: true, volumeSpace: "world-box", volumeSize: 260, volumeOffsetX: 160, volumeOffsetY: 35, volumeOffsetZ: 190, volumeResolution: "32", volumeSource: "voronoi", volumeSourceB: "cellular", volumeGeneratorBlend: "difference", volumeSourceMix: 0.8, volumeThreshold: 0.38, volumeDensity: 0.45, volumeScale: 5, volumeEmission: 1.3, volumeEnvironment: 0.05, volumeLighting: "cached-march", volumeDropout: 0.1, volumeCellEdges: 1.5, positiveEnabled: true, positiveMask: "volume-emission", positiveAmount: 0.4, darkEnabled: true, darkMask: "volume-edge", darkThreshold: 0.2, darkAmount: 0.6, feedbackEnabled: true, feedbackAmount: 0.15, feedbackDecay: 0.88, feedbackRotation: 8, volumeColor: "FF994D" } },
    "VOID HALO": { description: "Absorptive planetary shell and a blurred silhouette mask, not a vignette.", scene: "planet", settings: { volumeEnabled: true, volumeSpace: "planet-shell", volumeOffsetY: 0, volumeResolution: "24", volumeShellThickness: 38, volumeShellOffset: 3, volumeBlend: "absorption", volumeDensity: 2, volumeEmission: 0, volumeSource: "ridge", volumeSourceB: "billow", volumeThreshold: 0.35, volumeDropout: 0.12, darkEnabled: true, darkMask: "silhouette", darkThreshold: 0.1, darkRadius: 32, darkAmount: 1.4, depthEnabled: true, depthOperator: "edge-glow", depthAmount: 0.5, depthColor: "8B67FF", temporalSamples: "8", volumeColor: "A264EF" } },
    "TEMPORAL CRYSTAL": { description: "Four-ray stepped nearest voxels feeding an independent long-lived difference/max feedback history.", scene: "mesh", settings: { volumeEnabled: true, volumeSpace: "mesh-normal-shell", volumeResolution: "16", volumeSteps: "4", volumeInterpolation: "nearest", volumeDitherType: "bayer4", volumeDensityFPS: 4, volumeLightFPS: 2, volumeInterpolate: false, volumeSource: "cellular", volumeShape: "fold", volumeQuantize: 16, volumeSlices: 12, volumeThreshold: 0.44, volumeDensity: 0.8, volumeEmission: 1.5, volumeCellEdges: 0.9, volumeEnvironment: 0.04, volumeTemporal: false, volumeMicrodetail: 0.6, feedbackEnabled: true, feedbackBlend: "max", feedbackPersistence: 0.995, feedbackAmount: 0.7, feedbackDecay: 0.985, feedbackGain: 1, feedbackZoom: 1.018, feedbackRotation: 10, feedbackHue: 40, feedbackWarp: 0.02, temporalSamples: "4", positiveEnabled: true, volumeColor: "D4FCFF" } },
    "CHROMATIC SHELL": { description: "A depth-coupled mesh-normal shell controls RGB-separated distortion with foreground guards.", scene: "mesh", settings: { volumeEnabled: true, volumeSpace: "mesh-normal-shell", volumeResolution: "32", volumeShellOffset: 2, volumeShellThickness: 28, volumeSource: "spectral", volumeSourceB: "ridge", volumeSourceMix: 0.65, volumeDensity: 0.7, volumeThreshold: 0.44, volumeEnvironment: 0.06, volumeBlend: "screen", volumeAmount: 0.4, volumeEmission: 2, distortionEnabled: true, distortionSource: "volume-gradient", distortionStrength: 36, distortionChromatic: 2, distortionR: 1, distortionG: 0, distortionB: -1, distortionMask: "volume-density", temporalSamples: "8", volumeColor: "9A85FF" } },
    "DENSE NEBULA": { description: "48\xB3 world cache, quarter-resolution rays, cached mip-shadow lighting and conservative history.", scene: "field", settings: { volumeEnabled: true, volumeSpace: "world-box", volumeOffsetX: 180, volumeOffsetY: 20, volumeOffsetZ: 210, volumeResolution: "48", volumeSteps: "16", volumeRenderScale: "4", volumeLighting: "mip-shadow", volumeLightSteps: 6, volumeLightFPS: 8, volumeDensityFPS: 15, volumeSource: "perlin", volumeSourceB: "billow", volumeSourceMix: 0.2, volumeScale: 4.4, volumeDensity: 0.14, volumeThreshold: 0.45, volumeSoftness: 0.13, volumeDropout: 0, volumeDither: 0.2, volumeEmission: 0.35, volumeEnvironment: 0.07, volumeAmbient: 0.14, volumeSize: 300, volumeRange: 700, volumeMicrodetail: 0.16, volumeTemporalWeight: 0.92, temporalSamples: "16", positiveEnabled: true, positiveAmount: 0.3, volumeColor: "D98DFF" } },
    "IMPOSSIBLE ATMOSPHERE": { description: "A planetary cache, animated depth strata, LUT cycling and slow warped screen feedback.", scene: "planet", settings: { volumeEnabled: true, volumeSpace: "planet-shell", volumeOffsetY: 0, volumeResolution: "32", volumeShellThickness: 75, volumeSource: "ridge", volumeSourceB: "skysynth", volumeSourceMix: 0.2, volumeThreshold: 0.5, volumeEmission: 0.6, volumeDensity: 0.45, volumeEnvironment: 0.05, depthEnabled: true, depthOperator: "bands", depthBlend: "screen", depthAmount: 0.35, depthNear: 120, depthFar: 700, depthBands: 18, depthDrift: 0.13, colourEnabled: true, colourMask: "depth-sine", colourAmount: 0.3, colourSpeed: 0.07, feedbackEnabled: true, feedbackAmount: 0.25, feedbackDecay: 0.92, feedbackZoom: 1.004, feedbackRotation: 2, feedbackWarp: 0.04, temporalSamples: "8", volumeColor: "A8F568" } },
    "ABSURD AA": { description: "Experimental native MSAA4 + 8\xD7 pixel-area SSAA + Temporal32 + manual AF32. Allocation limits remain active.", scene: "mesh", settings: { msaa: "4", ssaaArea: "8", temporalSamples: "32", temporalWeight: 0.97, temporalLumaReject: 3, temporalClamp: 1, downsampleFilter: "lanczos2", textureFilter: "manual32", maxRenderMP: 48, textureBudgetMB: 4096, volumeEnabled: false } }
  });
  var pick = (group, settings) => Object.fromEntries(kineticPanelKeys(group).map((key) => [key, settings[key] ?? DEFAULTS[key]]));
  var KINETIC_PANEL_PRESETS = Object.freeze(Object.fromEntries(KINETIC_GROUPS.map((group) => [group, Object.freeze({
    "Default": { description: "Neutral independent budget; optional effects disabled.", settings: pick(group, DEFAULTS) },
    ...Object.fromEntries(Object.entries(KINETIC_DEMOS).map(([name, demo]) => [name, { description: demo.description, settings: pick(group, { ...DEFAULTS, ...demo.settings }) }]))
  })])));
  var KINETIC_OUTPUT_PRESETS = Object.freeze(Object.fromEntries(["liquid", "planet", "mesh", "field"].map((scene) => [`Kinetic ${scene}`, { description: "V4.4b neutral display; artistic effects own their bloom budgets.", settings: { sceneMode: scene, meshResolution: 256, renderScale: 1, displayFPS: 60, exposure: 0.7, contrast: 1.15, bloom: 0, bloomThreshold: 1.5, bloomRadius: 2, sharpen: 0.08 } }])));
  var KINETIC_GLOBAL_PRESETS = Object.freeze(Object.fromEntries(Object.entries(KINETIC_DEMOS).map(([name, demo], i) => [name, { description: demo.description, panels: { skysynth: i % 2 ? "Soft Nebula" : "Glitch Lattice", liquid: "Glass Swell", reflection: "Kinetic Laboratory", pattern: "Dry Noise", atmosphere: "Kinetic Clear", lighting: "Noir Edge", output: `Kinetic ${demo.scene}`, modulation: "Disabled", lut: `Palette ${i % 10}`, noixture: "Off", mixer: "Synth Only", mask: "Off", geometry: demo.scene === "mesh" ? "D20 Conditioned" : "Default Surface", projection: demo.scene === "planet" ? "Octahedral Planet" : demo.scene === "mesh" ? "D20 Facet Storm" : "Planar Legacy", ...Object.fromEntries(KINETIC_GROUPS.map((group) => [group, name])) } }])));
  return __toCommonJS(chamber_library_exports);
})();

