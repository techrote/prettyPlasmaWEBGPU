
/* @include models/process-kernel.js */
/* @include src/process-clock.js */
/* @include models/process-history.js */
// The wafer, chamber fittings, particle transport and field geometry share one
// world space. SceneAux uses exactly the visible opaque surfaces, so a glass
// wall transmits the plasma while the chuck occludes it.
/* @include src/teaching/core.js */
const chamberUniforms = /* wgsl */ `
struct View {
  vp: mat4x4f, eye: vec4f, right: vec4f, up: vec4f, forward: vec4f,
  plasma: vec4f, mixGas: vec4f, wafer: vec4f, clock: vec4f,
  grade: vec4f, screen: vec4f, overlays: vec4f, ions: vec4f, tint: vec4f, material:vec4f,
  tracerVisibility:vec4f, teaching:vec4f
}
@group(0) @binding(0) var<uniform> u: View;
struct LayerOut { @location(0) radiance:vec4f, @location(1) layers:vec4f }
const TAU = 6.283185307;
fn sat(x:f32)->f32 { return clamp(x,0.,1.); }
fn waferCell(xz:vec2f)->vec2f {return clamp((xz/(155.*u.wafer.w)+.5)*64.-.5,vec2f(0.),vec2f(63.));}
fn random(seed:u32)->f32 {
  let a = seed * 747796405u + 2891336453u;
  let b = ((a >> ((a >> 28u) + 4u)) ^ a) * 277803737u;
  return f32((b >> 22u) ^ b) / 4294967296.;
}
`;

const chamberSurface = chamberUniforms + /* wgsl */ `
@group(0) @binding(1) var surfaceSampler: sampler;
@group(0) @binding(2) var environment: texture_2d<f32>;
@group(0) @binding(3) var detail: texture_2d<f32>;
@group(0) @binding(4) var routedMask: texture_2d<f32>;
@group(0) @binding(5) var<storage,read> impactMap:array<vec2f>;
fn waferImpact(xz:vec2f)->vec2f {
  let uv=waferCell(xz);let a=vec2u(uv);let b=min(a+1u,vec2u(63u));let f=fract(uv);
  return mix(mix(impactMap[64u*a.y+a.x],impactMap[64u*a.y+b.x],f.x),
             mix(impactMap[64u*b.y+a.x],impactMap[64u*b.y+b.x],f.x),f.y);
}
struct Surface {
  @builtin(position) clip: vec4f, @location(0) world: vec3f,
  @location(1) normal: vec3f, @location(2) @interpolate(flat) material: u32
}
@vertex fn mesh(@location(0) position:vec3f, @location(1) normal:vec3f, @location(2) id:f32)->Surface {
  var p = position;
  let m = u32(id);
  if (m == 3u) {
    p = vec3f(p.x * u.wafer.w, p.y, p.z * u.wafer.w);
    let die = fract((p.xz + 7.0) / 12.0);
    let exposed = smoothstep(.04,.12,min(min(die.x,die.y),min(1.-die.x,1.-die.y)));
    p.y -= u.wafer.x * (0.3 + exposed + min(1.,waferImpact(p.xz).y)) * 1.4 * u.overlays.x;
  }
  return Surface(u.vp * vec4f(p,1), p, normal, m);
}
fn dieGrid(p:vec2f, period:f32,pixel:vec2f)->f32 {
  let q = p / period;
  let edge = abs(fract(q+.5)-.5) / max(pixel/period,vec2f(.001));
  return 1.-smoothstep(.12,1.15,min(edge.x,edge.y));
}
fn waferRadiance(p:vec3f,n:vec3f,v:vec3f,env:vec3f,pixel:vec2f,footprint:vec2f)->vec3f {
  let tilt = 1.-sat(dot(n,v));
  let impact=waferImpact(p.xz);
  let filmPhase = tilt * 3.7 + length(p.xz)*.024 + u.material.y + (u.wafer.x*5.+min(1.,impact.y))*u.overlays.x;
  let film = .5+.5*cos(filmPhase+vec3f(0.,2.,4.));
  let die = floor((p.xz+7.)/12.);
  var pattern = detailSample(p.xz*.021);
  if(u.material.x>.5){
    pattern=0.;
    for(var i=0;i<32;i++){pattern+=detailSample((p.xz+footprint*((f32(i)+.5)/32.-.5))*.021)/32.;}
  }
  let street = dieGrid(p.xz+7.,12.,pixel);
  let traces = dieGrid(p.xz + vec2f(die.y*1.3,die.x*.8),2.1,pixel) * .24;
  var col = vec3f(.020,.027,.054) + film * vec3f(.12,.071,.18) + env*.12;
  col *= .85 + .15*pattern + .1*sin(dot(die,vec2f(2.81,1.76)));
  col = mix(col,vec3f(.045,.088,.14),max(street*.87,traces));
  let heat = u.overlays.y * u.wafer.z;
  let response = u.plasma.x*(.1+.21*u.ions.x)*exp(-dot(p.xz,p.xz)*.00028);
  let hot=vec3f(1.48,.44,.095)*min(1.5,impact.x)*(.14+.65*u.overlays.y)*u.plasma.x;
  return col + hot + u.tint.rgb*response*(.65+.35*pattern) + vec3f(.48,.13,.025)*heat;
}
fn detailSample(uv:vec2f)->f32 {
  return textureSampleLevel(detail,surfaceSampler,fract(uv),0.).r;
}
@fragment fn shade(s:Surface)->LayerOut {
  let p=s.world; let n=normalize(s.normal); let v=normalize(u.eye.xyz-p);
  let pixel=fwidth(p.xz);
  let dx=dpdx(p.xz);let dy=dpdy(p.xz);let footprint=select(dx,dy,dot(dy,dy)>dot(dx,dx));
  let reflected=reflect(-v,n);
  let envUV=vec2f(atan2(reflected.z,reflected.x)/TAU+.5,acos(clamp(reflected.y,-1.,1.))/3.14159);
  let env=textureSampleLevel(environment,surfaceSampler,envUV,0.).rgb;
  let key=normalize(vec3f(-.56,.86,.72));let halfVec=normalize(key+v);
  let spec=pow(sat(dot(n,halfVec)),55.);
  let fres=pow(1.-abs(dot(n,v)),3.);
  // Two long softboxes break up the cylindrical silhouette.
  let stripX=(reflected.x+.52)*4.;let stripZ=(reflected.z-.77)*5.1;
  let keyStrip=exp(-stripX*stripX)*sat(.6+reflected.y);
  let fillStrip=exp(-stripZ*stripZ)*sat(.9+reflected.x);
  // Fade grooves to their mean when a pixel covers multiple machining marks.
  let groovePhase=p.y*9.+length(p.xz)*3.;
  let grooveContrast=1.-smoothstep(1.5,3.14159,fwidth(groovePhase));
  let brushed=.94+.06*grooveContrast*cos(groovePhase);
  var color=vec3f(.068,.096,.138)*(.35+.60*sat(dot(n,key)));
  color+=vec3f(.62,.75,.9)*(keyStrip*.41+spec)+vec3f(.32,.51,.68)*fillStrip*.31+env*.043;
  color*=brushed;
  if(s.material==1u){color*=vec3f(.22,.24,.27);}
  if(s.material==2u){
    color=color*vec3f(1.82,.8,.33)+vec3f(.073,.018,.004);
    color+=vec3f(.29,.062,.012)*u.plasma.x*(.92+.08*sin(u.clock.x));
  }
  if(s.material==3u){color=waferRadiance(p,n,v,env,pixel,footprint)+spec*.45;}
  if(s.material==4u){color=vec3f(.025,.085,.10)+(.16+u.plasma.x)*u.tint.rgb*1.6;}
  if(s.material==6u){
    let cell=fract(p.xz/7.)-.5;
    let footprintInCells=max(pixel.x,pixel.y)/7.;
    let edgeWidth=max(.045,.5*footprintInCells);
    let opening=1.-smoothstep(.185-edgeWidth,.185+edgeWidth,length(cell));
    let hole=mix(opening,.108,smoothstep(.4,1.,footprintInCells));
    color=mix(color*.9+vec3f(.1,.12,.13),vec3f(.012,.017,.021),hole);
  }
  let mask=textureSampleLevel(routedMask,surfaceSampler,s.clip.xy/u.screen.xy,0.).b;
  let bounce=exp(-abs(p.y)*.025)*u.plasma.x*mask;
  var id=vec4f(.25,0.,0.,0.);
  if(s.material==3u){id=vec4f(1.,sat(waferImpact(p.xz).x)*sat(u.plasma.x),0.,0.);}
  if(s.material==2u){id.a=sat(u.plasma.x)*.55;}
  return LayerOut(vec4f(color+fres*vec3f(.06,.12,.19)+u.tint.rgb*bounce*.055,1.),id);
}
struct Aux { @location(0) distance:f32, @location(1) surface:vec4f }
@fragment fn signals(s:Surface)->Aux{
  var energy=select(.12,u.plasma.x,s.material==2u||s.material==4u);
  if(s.material==3u){energy=(.2+waferImpact(s.world.xz).x)*u.plasma.x;}
  return Aux(length(s.world-u.eye.xyz),vec4f(normalize(s.normal),sat(energy)));
}
@fragment fn glass(s:Surface)->LayerOut {
  let n=normalize(s.normal);let v=normalize(u.eye.xyz-s.world);
  let rim=pow(1.-abs(dot(n,v)),3.);
  let strip=pow(sat(dot(reflect(-v,n),normalize(vec3f(-.78,.16,.61)))),42.);
  let glassTint=select(vec3f(.065,.17,.25)+rim*vec3f(.19,.34,.48),vec3f(.1,.27,.35)+rim*vec3f(.24,.49,.59),u.material.w>.5);
  let opacity=select(.020+.23*rim,.036+.32*rim,u.material.w>.5)+.13*strip;
  return LayerOut(vec4f(glassTint+strip*.8,opacity),vec4f(.14*rim,0.,0.,0.));
}
`;

const transportShader = chamberUniforms + /* wgsl */ `
struct Tracer { pos:vec4f, velocity:vec4f }
@group(1) @binding(0) var<storage,read_write> moving:array<Tracer>;
@group(1) @binding(1) var<storage,read> visible:array<Tracer>;
@group(1) @binding(2) var<storage,read_write> hits:array<atomic<u32>>;
@group(1) @binding(3) var<storage,read_write> impact:array<vec2f>;
@compute @workgroup_size(64) fn updateWafer(@builtin(global_invocation_id) gid:vec3u) {
  let i=gid.x;let hitCount=f32(atomicExchange(&hits[i],0u))*50000./max(1000.,u.clock.w);
  let energy=hitCount*.11*u.ions.x;
  impact[i]=vec2f(min(3.,impact[i].x*exp(-u.clock.z*4.)+energy),min(10.,impact[i].y+energy*.001*u.ions.y));
}
fn port(angle:f32,radius:f32,height:f32)->vec3f{return vec3f(cos(angle)*radius,height,sin(angle)*radius);}
fn species(seed:f32)->u32 {
  if(u.plasma.x<.001){return 0u;}
  if(seed < .22+u.mixGas.x*.16){return 1u;}
  if(seed < .61){return 2u;}
  if(seed < .64+u.ions.y*.1){return 3u;}
  return 0u;
}
@compute @workgroup_size(64) fn advance(@builtin(global_invocation_id) gid:vec3u) {
  let i=gid.x;if(i>=u32(u.clock.w)){return;}
  let seed=random(i+617u);let kind=species(seed);var p=moving[i];
  let epoch=u32(u.eye.w*7.);let angle=TAU*random(i*3u+epoch);
  if(p.pos.w<=0.||p.pos.y < -51.||p.pos.y>54.||length(p.pos.xz)>94.||p.velocity.w!=f32(kind)){
    var y=mix(-47.,49.,random(i+epoch*91u));
    var radius=88.*sqrt(random(i*7u+epoch));
    var a=angle;
    if(kind==0u && p.pos.w!=0.){y=49.;radius=55.+random(i+epoch)*5.;a=round(angle/TAU*16.)*TAU/16.;}
    if(kind==3u){y=-48.;radius=min(radius,69.*u.wafer.w);}
    p=Tracer(vec4f(port(a,radius,y),1.4+seed*3.),vec4f(0.,0.,0.,f32(kind)));
  }
  let radial=p.pos.xz/max(length(p.pos.xz),1.);
  let swirl=vec2f(-radial.y,radial.x);
  let f=u.plasma.w;let energy=u.ions.x;let pressure=u.plasma.z;
  var lateral=swirl*(1.+5.*f) + radial*smoothstep(3.,46.,-p.pos.y)*f*19.;
  var vertical=-6.-22.*f;
  if(kind==1u){lateral=swirl*3.-radial*4.;vertical=-(23.+78.*energy)/(1.+.3*pressure);}
  if(kind==2u){lateral=swirl*(20.+66.*u.plasma.x);vertical=14.*sin(p.pos.x*.053+u.clock.y+seed*TAU);}
  if(kind==3u){lateral=radial*17.;vertical=23.+12.*seed;}
  let eddy=sin(p.pos.zxy*.082+vec3f(u.clock.y)+seed*TAU)*u.tint.w*3.;
  let v=mix(p.velocity.xyz,vec3f(lateral.x,vertical,lateral.y)+eddy,min(1.,u.clock.z*6.));
  let next=p.pos.xyz+v*u.clock.z;
  if(kind==1u && p.pos.y>=-49.4 && next.y< -49.4 && length(next.xz)<77.5*u.wafer.w){
    let cell=vec2u(waferCell(next.xz));atomicAdd(&hits[cell.y*64u+cell.x],1u);
  }
  moving[i]=Tracer(vec4f(next,p.pos.w-u.clock.z),vec4f(v,f32(kind)));
}
struct LightSprite { @builtin(position) clip:vec4f,@location(0) uv:vec2f,@location(1) color:vec3f,@location(2) weights:vec2f }
@vertex fn tracer(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32)->LightSprite{
  let p=visible[i];let seed=random(i+617u);let kind=u32(p.velocity.w);
  let corner=vec2f(f32(v&1u),f32(v>>1u))*2.-1.;
  let speed=length(p.velocity.xyz);
  let width=clamp(33./sqrt(u.clock.w),.08,.53) * (.6+.86*random(i+29u));
  let projected=vec2f(dot(p.velocity.xyz,u.right.xyz),dot(p.velocity.xyz,u.up.xyz));
  let tangent=normalize(projected+vec2f(.0001));
  let lateral=vec2f(-tangent.y,tangent.x);
  let ext=width+speed*u.screen.z*.00068;
  let offset=tangent*ext*corner.x+lateral*width*corner.y;
  let pos=p.pos.xyz+u.right.xyz*offset.x+u.up.xyz*offset.y;
  var color=vec3f(.13,.46,.85);
  if(kind==1u){color=mix(vec3f(1.65,.39,.115),vec3f(1.55,1.04,.28),u.mixGas.y);}
  if(kind==2u){color=vec3f(.20,1.13,1.32);}
  if(kind==3u){color=vec3f(.29,1.40,.65);}
  let brightness=.16+1.7*pow(random(i+37u),8.);
  let strike=select(1.,1.+1.2*exp(-abs(p.pos.y+48.)*.2)*u.ions.x,kind==1u);
  let shown=u.tracerVisibility[min(kind,3u)];
  return LightSprite(u.vp*vec4f(pos,1.),corner,color*brightness*strike*shown,
                     vec2f(select(0.,shown,kind==1u),select(0.,shown,kind==0u)));
}
@fragment fn sparkle(s:LightSprite)->LayerOut{
  let falloff=exp(-3.7*dot(s.uv,s.uv));
  return LayerOut(vec4f(s.color*falloff,1.),vec4f(0.,s.weights*falloff,0.));
}
`;

// Shared illustrative winding geometry, in chamber scene units (not mm).
// The entire conductor lies beyond the 101.08-radius flange and support envelope.
const ICP_WINDING = Object.freeze({radius:105, startY:32, pitch:5.1, turns:4,
  tube:1.65, startAngle:Math.PI/4, localCount:16, bundleCount:8,
  localRadius:2.55, bundleRadial:18, bundleVertical:16});
function icpFrame(t) {
  const c=ICP_WINDING, a=c.startAngle+2*Math.PI*c.turns*t;
  const x=Math.cos(a), z=Math.sin(a), slope=c.pitch/(2*Math.PI*c.radius);
  const scale=Math.hypot(1,slope);
  return {center:[c.radius*x,c.startY+c.pitch*c.turns*t,c.radius*z],
    radial:[x,0,z], tangent:[-z/scale,slope/scale,x/scale],
    binormal:[slope*z/scale,1/scale,-slope*x/scale]};
}
function icpOffset(frame,r,angle) {
  const x=r*Math.cos(angle), y=r*Math.sin(angle);
  return frame.center.map((v,i)=>v+x*frame.radial[i]+y*frame.binormal[i]);
}
// Small closed loops encircle local conductor sections; larger closed loops
// encircle the winding bundle. These are teaching guides, not a field solver.
function icpFluxPoint(index,t) {
  const c=ICP_WINDING, a=2*Math.PI*t;
  if(index<c.localCount) return icpOffset(icpFrame((index+.5)/c.localCount),c.localRadius,a);
  const phi=c.startAngle+2*Math.PI*(index-c.localCount+.5)/c.bundleCount;
  const r=c.radius+c.bundleRadial*Math.cos(a);
  return [r*Math.cos(phi),c.startY+c.pitch*c.turns/2+c.bundleVertical*Math.sin(a),r*Math.sin(phi)];
}

/* @include models/plasma-reference.js */
const PlasmaReference=createPlasmaReference(ICP_WINDING,icpFrame);

// Winding-only, fixed-current reference, in scene units. The common mu0*I/(4*pi)
// factor is deliberately omitted; relative directions/magnitudes are not tesla.
function teachingFieldSegments(perTurn=96){
  if(!Number.isInteger(perTurn)||perTurn<24||perTurn>192)throw Error('Invalid field sampling');
  const n=ICP_WINDING.turns*perTurn,segments=[];
  for(let i=0;i<n;i++){
    const a=icpFrame(i/n).center,b=icpFrame((i+1)/n).center;
    segments.push([...(a.map((x,j)=>(x+b[j])*.5)),...(b.map((x,j)=>x-a[j]))]);
  }
  return segments;
}
function teachingWindingField(point,segments,polarity=1){
  if(!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite)||![-1,1].includes(polarity))throw Error('Invalid field query');
  let x=0,y=0,z=0;
  // Exclude the finite conductor neighborhood. No artificial singular arrows.
  const near=(ICP_WINDING.tube+1.5)**2;
  for(const [px,py,pz,dx,dy,dz] of segments){
    const rx=point[0]-px,ry=point[1]-py,rz=point[2]-pz;
    const d2=rx*rx+ry*ry+rz*rz;
    const length2=dx*dx+dy*dy+dz*dz;
    const q=Math.max(-.5,Math.min(.5,(rx*dx+ry*dy+rz*dz)/length2));
    if((rx-q*dx)**2+(ry-q*dy)**2+(rz-q*dz)**2<=near)return null;
    const w=polarity/(d2*Math.sqrt(d2));
    x+=(dy*rz-dz*ry)*w;y+=(dz*rx-dx*rz)*w;z+=(dx*ry-dy*rx)*w;
  }
  return [x,y,z];
}
const teachingFieldCache=new Map();
function teachingFieldSamples(angle=0){
  const degrees=Math.round(angle*180/Math.PI);
  if(!Number.isFinite(angle)||![0,45,90,135].includes(degrees)||Math.abs(angle-degrees*Math.PI/180)>1e-8)throw Error('Unsupported field plane');
  if(teachingFieldCache.has(degrees))return teachingFieldCache.get(degrees);
  const segments=teachingFieldSegments(),samples=[],c=Math.cos(angle),s=Math.sin(angle);
  for(let y=-90;y<=90;y+=15)for(let x=-135;x<=135;x+=15){
    const field=teachingWindingField([x*c,y,x*s],segments);
    if(field){const b=[field[0]*c+field[2]*s,field[1],-field[0]*s+field[2]*c];samples.push({x,y,b,magnitude:Math.hypot(...field)});}
  }
  teachingFieldCache.set(degrees,samples);return samples;
}

const icpF32 = x=>x.toFixed(8);

const fluxShader = chamberUniforms + /* wgsl */ `
struct Ribbon { @builtin(position) clip:vec4f,@location(0) weights:vec2f,@location(1) edge:f32,@location(2) color:vec3f }
fn path(i:u32,t:f32)->vec3f {
  var angle=TAU*fract(f32(i)*.6180339);
  var r=0.;var y=0.;
  if(i<16u){ // gas inlet → wafer edge → exhaust
    angle=f32(i)*TAU/16.+t*t*.31;
    r=57.-18.*sin(3.14*t)+32.*pow(t,4.);
    y=50.-96.*t+4.*sin(t*TAU);
  }else if(i<40u){ // Illustrative RF loops share the actual winding dimensions.
    let k=i-16u;let c=cos(TAU*t);let s=sin(TAU*t);
    let radius=${icpF32(ICP_WINDING.radius)};let pitch=${icpF32(ICP_WINDING.pitch)};
    let turns=${icpF32(ICP_WINDING.turns)};let startY=${icpF32(ICP_WINDING.startY)};
    let startAngle=${icpF32(ICP_WINDING.startAngle)};
    if(k<${ICP_WINDING.localCount}u){
      let f=(f32(k)+.5)/${icpF32(ICP_WINDING.localCount)};
      let a=startAngle+TAU*turns*f;let ca=cos(a);let sa=sin(a);
      let center=vec3f(radius*ca,startY+pitch*turns*f,radius*sa);
      let radial=vec3f(ca,0.,sa);let slope=pitch/(TAU*radius);
      let binormal=normalize(vec3f(slope*sa,1.,-slope*ca));
      return center+${icpF32(ICP_WINDING.localRadius)}*(radial*c+binormal*s);
    }
    angle=startAngle+TAU*(f32(k-${ICP_WINDING.localCount}u)+.5)/${icpF32(ICP_WINDING.bundleCount)};
    r=radius+${icpF32(ICP_WINDING.bundleRadial)}*c;
    y=startY+pitch*turns*.5+${icpF32(ICP_WINDING.bundleVertical)}*s;
  }else{ // sheath / potential contours
    let k=f32(i-40u);angle=t*TAU;r=67.*u.wafer.w+k*.9;
    y=-47.+k*(1.+u.plasma.y*1.5);
  }
  return vec3f(cos(angle)*r,y,sin(angle)*r);
}
@vertex fn ribbon(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32)->Ribbon {
  let t=f32(v/2u)/64.;let side=f32(v&1u)*2.-1.;
  let pos=path(i,t);let dir=normalize(path(i,t+.001)-pos);
  let normal=normalize(cross(dir,normalize(u.eye.xyz-pos))+vec3f(.00001));
  var width=.28;var col=mix(vec3f(.08,.58,1.15),vec3f(.3,1.,1.),u.mixGas.w);
  var wave=pow(.5+.5*cos(TAU*(t*2.1-u.eye.w*(.35+u.plasma.w*.9))),8.);
  if(i<16u){col*=u.plasma.w*(.13+1.85*wave);width+=wave*.24;}
  else if(i<40u){wave=select(.5+.5*cos(t*TAU*2.-u.clock.x+f32(i)),.65,u.teaching.x>0.&&u.plasma.x<=0.);col=vec3f(.69,.19,1.25)*max(u.plasma.x,u.teaching.x*.65)*(.15+1.2*wave*wave);width=select(.30+.35*wave,.18+.12*wave,i<32u);}
  else{col=mix(vec3f(.15,.87,1.03),vec3f(.61,.29,1.),f32(i-40u)/7.)*(.28+u.plasma.y*.72);width=.25;}
  return Ribbon(u.vp*vec4f(pos+normal*side*width,1.),vec2f(select(0.,1.,i<16u),select(0.,1.,i>=16u&&i<40u)),side,col);
}
@fragment fn filament(s:Ribbon)->LayerOut{
  let alpha=1.-abs(s.edge)*.85;
  return LayerOut(vec4f(s.color*alpha,1.),vec4f(0.,0.,s.weights*alpha));
}
`;

const chamberDisplay = chamberUniforms + /* wgsl */ `
@group(0) @binding(1) var ss:sampler;
@group(0) @binding(2) var hdr:texture_2d<f32>;
struct Pixel { @builtin(position) clip:vec4f, @location(0) uv:vec2f }
@vertex fn quad(@builtin(vertex_index) i:u32)->Pixel{
  let q=vec2f(f32((i<<1u)&2u),f32(i&2u));
  return Pixel(vec4f(q*2.-1.,0.,1.),vec2f(q.x,1.-q.y));
}
@fragment fn display(s:Pixel)->@location(0) vec4f{
  let c=max(textureSampleLevel(hdr,ss,s.uv,0.).rgb,vec3f(0.));
  let axis=normalize(vec3f(1.));let a=u.grade.x;
  let rotated=c*cos(a)+cross(axis,c)*sin(a)+axis*dot(axis,c)*(1.-cos(a));
  let rgb=max(vec3f(0.),mix(vec3f(dot(c,vec3f(.2126,.7152,.0722))),rotated,u.grade.y))*u.grade.w;
  let tone=rgb*(2.51*rgb+.03)/(rgb*(2.43*rgb+.59)+.14);
  let vignette=1.-dot(s.uv-.5,s.uv-.5)*.34;
  let output=pow(clamp((tone-.5)*u.screen.w+.5,vec3f(0.),vec3f(1.)),vec3f(1./u.grade.z));
  return vec4f(output*vignette,1.);
}
`;

function chamberGeometry() {
  const vertices = [], ranges = [], teachingParts = [];
  const tau = Math.PI * 2;
  function part(name, build) {
    const start = vertices.length / 7;
    build();
    ranges.push({ name, start, count: vertices.length / 7 - start });
  }
  function teachingPart(name,build){const start=vertices.length/7;build();teachingParts.push({name,start,count:vertices.length/7-start});}
  // Lathe a section in radius/height coordinates. Each profile edge gets its
  // own normal so machined bevels and flat faces have distinct highlights.
  function lathe(profile, material, segments = 96, x = 0, z = 0) {
    for (let j = 1; j < profile.length; j++) {
      const [r0,h0] = profile[j-1], [r1,h1] = profile[j];
      const dr = r1-r0, dy = h1-h0, length = Math.hypot(dr,dy);
      if (!length) continue;
      for (let i = 0; i < segments; i++) {
        for (const [side,upper] of [[0,0],[0,1],[1,1],[0,0],[1,1],[1,0]]) {
          const angle=(i+side)*tau/segments, c=Math.cos(angle), s=Math.sin(angle);
          const r=upper?r1:r0, h=upper?h1:h0;
          const notch=material===3 && c>.998 ? .974 : 1;
          vertices.push(x+r*c*notch,h,z+r*s,dy*c/length,-dr/length,dy*s/length,material);
        }
      }
    }
  }
  function torus(r,y,tube,m) {
    lathe(Array.from({length:9},(_,i)=>[r+tube*Math.cos(i*tau/8),y+tube*Math.sin(i*tau/8)]),m);
  }
  part('body', () => {
    teachingPart('base',()=>{
      lathe([[0,-70],[90,-70],[99,-67],[101,-64],[101,-60],[98,-58],[77,-58],[74,-54],[0,-54]],0);
      torus(99,-63,.65,1); torus(99,-60.3,.48,4);
    });
    teachingPart('chuck',()=>lathe([[74,-59],[74,-53],[72,-51],[0,-51]],1));
    teachingPart('top',()=>{
      lathe([[77,55],[95,55],[101,57],[101,61],[99,64],[76,64],[75,62],[75,56],[77,55]],0);
      torus(100.4,59,.68,1); torus(77,63.5,.55,4);
      for(let j=0;j<16;j++){const a=tau*j/16;lathe([[0,63.8],[2.5,63.8],[2.5,65.3],[1.8,65.8],[0,65.8]],1,6,89*Math.cos(a),89*Math.sin(a));}
    });
    teachingPart('showerhead',()=>{
      lathe([[0,54],[76,54],[78,56],[0,56]],6);
      for(let j=0;j<16;j++){const a=tau*j/16;lathe([[2.6,54],[2.6,50.5],[1.6,50],[1.4,54]],0,12,57*Math.cos(a),57*Math.sin(a));}
    });
    teachingPart('supports',()=>{
      for(let j=0;j<4;j++){const a=tau*j/4;lathe([[2,-59],[2,55]],0,12,97*Math.cos(a),97*Math.sin(a));}
    });
  });
  part('coil', () => {
    // Sweep one continuous conductor, with no overlapping ring/vertical link.
    const c=ICP_WINDING, steps=c.turns*96, sides=12;
    const frames=Array.from({length:steps+1},(_,i)=>icpFrame(i/steps));
    function vertex(frame,j) {
      const a=j*tau/sides, n=frame.radial.map((v,i)=>v*Math.cos(a)+frame.binormal[i]*Math.sin(a));
      vertices.push(...frame.center.map((v,i)=>v+c.tube*n[i]),...n,2);
    }
    for(let i=0;i<steps;i++) for(let j=0;j<sides;j++){
      for(const [k,l] of [[0,0],[0,1],[1,1],[0,0],[1,1],[1,0]]) vertex(frames[i+k],j+l);
    }
    // Flat terminal faces close the tube at its two distinct axial endpoints.
    for(const end of [0,1]){
      const f=frames[end*steps], n=f.tangent.map(v=>end?v:-v);
      for(let j=0;j<sides;j++){
        vertices.push(...f.center,...n,2);
        for(const k of (end?[j,j+1]:[j+1,j])) vertices.push(...icpOffset(f,c.tube,k*tau/sides),...n,2);
      }
    }
  });
  part('wafer', () => {
    lathe([[0,-51],[77,-51],[78,-50.3],[77.5,-49.4]],3);
    // Several concentric vertex rings allow the etch profile to deform in depth.
    lathe(Array.from({length:29},(_,i)=>[77.5*(28-i)/28,-49.4]),3);
  });
  part('glass', () => {
    lathe([[95,-58],[95,55]],5);
    lathe([[0,62],[75,62]],5);
  });
  return {vertices:new Float32Array(vertices),ranges,teachingParts};
}

const fullStack = Object.freeze({
  freqY:.16,freqX:.27,radius:.18,diagonal:.11,warp:.8,fieldContrast:1.8,radiance:1,speed:.16,generatorFPS:12,
  volumeEnabled:true, volumeSpace:'world-box', volumeSize:188, volumeOffsetY:0,
  volumeSource:'perlin', volumeSourceB:'ridge', volumeScale:3.4, volumeDensity:.13,
  volumeColor:'936CFF', volumeLightColor:'A8DEFF', volumeEmission:1.25, volumeLighting:'cached-march',
  volumeThreshold:.57, volumeSoftness:.09, volumeDropout:0, volumeDither:.18,
  volumeEnvironment:.18, volumeCellEdges:.12, volumeRenderScale:'3', volumeSteps:'16',
  volumeDensityFPS:10, volumeLightFPS:6, volumeMicrodetail:.22, volumeBlend:'screen',
  depthEnabled:true, depthOperator:'edge-glow', depthAmount:.17, depthNear:130, depthFar:480,
  temporalEnabled:true, temporalSamples:'4', temporalWeight:.78, temporalResponse:.2,
  distortionEnabled:true, distortionSource:'volume-gradient', distortionStrength:5, distortionChromatic:.55,
  feedbackEnabled:true, feedbackAmount:.12, feedbackPersistence:.63, feedbackDecay:.92, feedbackWarp:.006,
  positiveEnabled:true, positiveRadius:13, darkEnabled:true, darkMask:'silhouette', darkAmount:.15,
  colourEnabled:true, colourMask:'silicon-wafer', colourAmount:.065, colourSpeed:.013,
  depthMask:'chamber-wall', distortionMask:'plasma-bulk', feedbackMask:'ion-traces',
  procCloudEnabled:true, procCloudRenderScale:3, procCloudOpacity:.09,
  maskEnabled:true, maskSourceA:'rf-flux', maskSourceB:'gas-streams', maskSourceMix:.4, maskSoftness:.5,
  textureBudgetMB:320, maxRenderMP:3, downsampleFilter:'catmull-rom'
});
// Optical settings of the 3D preview before effects were routed by component.
// Both chamber looks use the same geometry, transport and XenoField pipelines.
const classicGlowName = 'Classic glow';
const chamberLooks = Object.freeze({
  'Chamber spectrum': fullStack,
  [classicGlowName]: {
    ...fullStack, hueShift:0, positiveThreshold:.8,
    depthMask:'constant', distortionMask:'constant', feedbackMask:'constant',
    colourMask:'volume-emission', colourAmount:.16,
    maskSourceA:'surface-energy', maskSourceB:'volume-density'
  }
});
const fxSwitches = {
  volumeEnabled:'XenoVolume', procCloudEnabled:'Cloud filaments', depthEnabled:'Depth FX',
  distortionEnabled:'RGB distortion', temporalEnabled:'Temporal AA', feedbackEnabled:'Feedback trails',
  positiveEnabled:'Positive bloom', darkEnabled:'Dark bloom', colourEnabled:'Colour LUT'
};
const viewPoses = {
  chamber:[.62,.35,326,0], wafer:[.5,.27,165,-48], plasma:[.82,.10,215,3],
  sheath:[.51,.13,180,-40], particles:[1.1,.04,170,5], fields:[.51,.28,264,22]
};
function selectedStack(name=sim.fxPreset,overrides=sim.fxOverrides) {
  const demo = XenoField.KINETIC_DEMOS[name];
  const defaults = {...XenoField.DEFAULTS, sceneMode:'mesh', textureBudgetMB:320, maxRenderMP:3,
    depthNear:130,depthFar:480,volumeSize:188,volumeOffsetY:0,volumeColor:'936CFF'};
  if (demo) {
    Object.assign(defaults, demo.settings);
    // The upstream demonstrations target oceans and planets hundreds of metres
    // away. Keep their generators/operators but place the volume in the reactor.
    Object.assign(defaults,{volumeSize:188,volumeOffsetX:0,volumeOffsetY:0,volumeOffsetZ:0});
    if(defaults.volumeSpace==='camera-slab'){defaults.volumeRange=250;defaults.volumeOffsetZ=160;}
    defaults.temporalEnabled = defaults.temporalSamples !== 'off';
    defaults.textureBudgetMB = 320;
    defaults.maxRenderMP = 3;
  } else Object.assign(defaults, chamberLooks[name] || lookPresets[name] || fullStack);
  return Object.assign(defaults,overrides);
}

function mixHex(a,b,t) {
  const channels = [0,2,4].map(i => {
    const x=parseInt(a.slice(i,i+2),16), y=parseInt(b.slice(i,i+2),16);
    return Math.round(x+(y-x)*t).toString(16).padStart(2,'0');
  });
  return channels.join('');
}
const palettes3D = {
  plasma:['081527','164670','347db1','58eadc','af7bf8','ffd4ab'],
  thermal:['060c23','273e8a','893480','e15340','ffb343','fff3ba'],
  scientific:['180f37','414487','2a788e','22a884','7ad151','fde725'],
  falsecolor:['111441','2f40ac','21c9da','ffdf58','ee577f','ece6ff']
};

/* @include src/render/capture.js */
/* @include src/reference/world.js */

/* @include src/reference/scalar-section.js */
/* @include src/reference/survey.js */

const worldReferenceShader=chamberUniforms + /* wgsl */ `
struct WorldFieldVertex { @builtin(position) position:vec4f, @location(0) color:vec4f, @location(1) @interpolate(linear) edge:f32 }
@vertex fn worldFieldVertex(@builtin(vertex_index) id:u32,@location(0) pointA:vec3f,@location(1) color:vec4f,@location(2) pointB:vec3f)->WorldFieldVertex{
  var out:WorldFieldVertex;
  out.position=vec4f(2.0,2.0,2.0,1.0);out.color=vec4f(0.0);out.edge=0.0;
  var a=u.vp*vec4f(pointA,1.0);var b=u.vp*vec4f(pointB,1.0);
  let nearZ=0.0001;
  if(a.z<nearZ&&b.z<nearZ){return out;}
  if(a.z<nearZ){a=mix(a,b,(nearZ-a.z)/(b.z-a.z));}
  if(b.z<nearZ){b=mix(b,a,(nearZ-b.z)/(a.z-b.z));}
  if(a.w<=0.00001||b.w<=0.00001){return out;}
  let size=max(u.screen.xy,vec2f(1.0));
  let delta=(b.xy/b.w-a.xy/a.w)*size;
  let len=length(delta);
  if(len<0.0001){return out;}
  let normal=vec2f(-delta.y,delta.x)/len;
  let side=select(-1.0,1.0,(id&1u)==1u);
  let q=select(a,b,id>=2u);
  let offset=normal*side*clamp(u.teaching.y,1.0,4.0)/size;
  out.position=vec4f(q.xy+offset*q.w,q.zw);
  out.color=color;out.edge=side;return out;
}
@fragment fn worldFieldFragment(v:WorldFieldVertex)->LayerOut{
  var out:LayerOut;let coverage=1.0-smoothstep(0.68,1.0,abs(v.edge));
  out.radiance=vec4f(v.color.rgb,v.color.a*coverage);out.layers=vec4f(0.0);return out;
}
`;


const scalarSectionShader=chamberUniforms+`
struct ScalarStyle { params:vec4f }
@group(1) @binding(0) var<uniform> style:ScalarStyle;
struct ScalarVertex { @builtin(position) position:vec4f, @location(0) @interpolate(flat) value:vec2f }
@vertex fn scalarVertex(@location(0) point:vec3f,@location(1) value:vec2f)->ScalarVertex{
  var out:ScalarVertex;out.position=u.vp*vec4f(point,1.0);out.value=value;return out;
}
fn palette(t:f32)->vec3f{
  let stops=array<vec3f,5>(${SCALAR_PALETTE.map(c=>'vec3f('+c.map(x=>x.toFixed(4)).join(',')+')').join(',')});
  let k=clamp(t,0.0,1.0)*4.0;
  let i=min(3u,u32(k));
  return mix(stops[i],stops[i+1u],k-f32(i));
}
@fragment fn scalarFragment(v:ScalarVertex)->LayerOut{
  let f=select(v.value.x,v.value.y,style.params.y>0.5);
  let raw=select(f,f*f,style.params.y>1.5);
  let r=clamp(raw*style.params.x,0.0,1.0);
  let t=select(r,log(1.0+999.0*r)/log(1000.0),style.params.z>0.5);
  let c=palette(t);
  var out:LayerOut;out.radiance=vec4f(pow(c,vec3f(2.2)),style.params.w);out.layers=vec4f(0.0);return out;
}
`;

class ChamberRenderer3D {
  constructor(device, canvas, format) {
    this.device=device; this.canvas=canvas; this.format=format;
    this.uniforms=new Float32Array(176); this.frames=0;
    this.width=0; this.height=0; this.sampleCount=1; this.capacity=0;
    this.opaqueRanges=[]; this.pendingDestroy=[]; this.lastFrameTime=-1;this.impactsClearPending=false;
    this.camera={orbit:307}; this.passStats={};
    this.disposed=false;this.effectsGeneration=0;this.ownedResources=new Map();this.destroyedResources=new WeakSet();
    this.readbacks=new Set();
    this.kinetic=this.pendingKinetic=this.ocean=null;
    this.worldReferenceStats={B:0,E:0,trace:0,section:0,probe:0,disk:0,normal:0,circulation:0,transect:0,gaussBox:0,gaussFlux:0,marker:'hidden',emfSign:0,diskStatus:'hidden',boxStatus:'hidden',uploads:0};this.worldReferenceKey=null;this.worldReferenceBuffer=null;
    this.scalarSectionKey=null;this.scalarSectionStyleKey=null;this.scalarSectionBuffer=null;this.scalarStyleBuffer=null;this.scalarSectionStats={tiles:0,excluded:0,vertices:0,uploads:0,styleUploads:0,active:false};
  }
  own(resource,owner=null) {
    if(this.disposed){PlasmaProfile.destroy(resource);throw new Error("3D renderer has been disposed");}
    this.ownedResources.set(resource,owner);
  }
  releaseOwner(owner) {
    this.retire([...this.ownedResources].filter(([,group])=>group===owner).map(([resource])=>resource));
  }
  retire(resources) {
    // A history resize may retire a texture referenced by an earlier pass in
    // the *same unsubmitted encoder*. Release it just after this frame submits.
    const changed=new Set();
    for(const r of resources)if(r&&!this.pendingDestroy.includes(r)){
      const owner=this.ownedResources.get(r);if(owner?.invalidateBindings)changed.add(owner);
      PlasmaProfile.retire(r);this.pendingDestroy.push(r);
    }
    for(const owner of changed)owner.invalidateBindings();
    if(this.disposed)this.flushRetired();
  }
  flushRetired() {
    for(const resource of this.pendingDestroy.splice(0)){
      this.ownedResources.delete(resource);
      if(!this.destroyedResources.has(resource)){PlasmaProfile.destroy(resource);this.destroyedResources.add(resource);}
    }
  }
  disposeEffects() {
    // Invalidate outstanding compilation before releasing its owned resources.
    this.effectsGeneration++;
    const graphs=new Set([this.kinetic,this.pendingKinetic]);
    this.kinetic=this.pendingKinetic=null;
    for(const graph of graphs)graph?.dispose();
    this.ocean?.dispose();this.ocean=null;
    this.flushRetired();
  }
  dispose() {
    if(this.disposed)return;
    this.disposed=true;
    for(const readback of [...this.readbacks])readback.discard();
    this.disposeEffects();
    const fields=['buffer','hits','impact','meshBuffer','lutTexture','white','detail','plasmaEnvironment','skyUniform',
      'hdr','depth','msaa','chamberLayers','layerMSAA','particles','worldReferenceBuffer','scalarSectionBuffer','scalarStyleBuffer'];
    for(const key of fields)this[key]=null;
    // Includes resources allocated before a failed multi-resource assignment.
    this.retire([...this.ownedResources.keys()]);
    this.flushRetired();
    this.context?.unconfigure();
    this.context=null;this.displayTexture=this.displayGroup=this.sceneGroup=this.skyGroup=this.cameraGroup=this.writeGroup=this.readGroup=this.scalarSectionGroup=null;
  }
  onError(message) { if(!this.disposed)this.effectWarning=message; }
  gpuTimestampWrites(label) { return PlasmaProfile.writes(this.device,label); }
  texture(label,format,width,height,usage,sampleCount=1) {
    return PlasmaProfile.allocate(this.device,'texture',{label,format,size:[width,height],usage,sampleCount},this);
  }
  async init(signal,report=()=>{}) {
    if(signal.aborted||this.disposed)return;
    const d=this.device, stages=GPUShaderStage;
    this.context=this.canvas.getContext('webgpu');
    if (!this.context) throw new Error('3D canvas context unavailable');
    this.context.configure({device:d,format:this.format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC,alphaMode:'opaque'});
    this.buffer=PlasmaProfile.allocate(d,'buffer',{label:'chamber camera and process',size:this.uniforms.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST},this);
    this.cameraLayout=d.createBindGroupLayout({entries:[{binding:0,visibility:stages.COMPUTE|stages.VERTEX|stages.FRAGMENT,buffer:{type:'uniform'}}]});
    this.cameraGroup=d.createBindGroup({layout:this.cameraLayout,entries:[{binding:0,resource:{buffer:this.buffer}}]});
    this.sceneLayout=d.createBindGroupLayout({entries:[
      {binding:0,visibility:stages.VERTEX|stages.FRAGMENT,buffer:{type:'uniform'}},
      {binding:1,visibility:stages.FRAGMENT,sampler:{}},
      ...[2,3,4].map(binding=>({binding,visibility:stages.FRAGMENT,texture:{}})),
      {binding:5,visibility:stages.VERTEX|stages.FRAGMENT,buffer:{type:'read-only-storage'}}
    ]});
    this.writeLayout=d.createBindGroupLayout({entries:[0,2,3].map(binding=>({binding,visibility:stages.COMPUTE,buffer:{type:'storage'}}))});
    this.readLayout=d.createBindGroupLayout({entries:[{binding:1,visibility:stages.VERTEX,buffer:{type:'read-only-storage'}}]});
    this.surfaceModule=d.createShaderModule({label:'chamber, coil, etched silicon and quartz',code:chamberSurface});
    this.transportModule=d.createShaderModule({label:'3D discharge transport',code:transportShader});
    this.fluxModule=d.createShaderModule({label:'RF flux and showerhead streamlines',code:fluxShader});
    this.worldReferenceModule=d.createShaderModule({label:'calculated physical field geometry',code:worldReferenceShader});
    this.scalarSectionModule=d.createShaderModule({label:'quantitative section sample tiles',code:scalarSectionShader});
    this.scalarSectionLayout=d.createBindGroupLayout({entries:[{binding:0,visibility:stages.FRAGMENT,buffer:{type:'uniform'}}]});
    const display=d.createShaderModule({label:'chamber HDR display',code:chamberDisplay});
    const synth=d.createShaderModule({label:'XenoField SkySynth',code:XenoField.SKYSYNTH_GPU});
    const dynamics=d.createPipelineLayout({bindGroupLayouts:[this.cameraLayout,this.writeLayout]});
    async function stage(label,promise){
      report(label,'begin');
      try{const result=await promise;report(label,'pass');return result;}
      catch(e){report(label,'error',e.message);throw e;}
    }
    // Compilation info is diagnostic, separate from pipeline validation.
    for(const [label,module] of [['surface',this.surfaceModule],['transport',this.transportModule],['flux',this.fluxModule],['display',display],['skysynth',synth]]){
      if(module.getCompilationInfo)module.getCompilationInfo().then(info=>{
        for(const m of info.messages.slice(0,12))report('WGSL '+label,m.type,m.lineNum+':'+m.linePos+' '+m.message);
      }).catch(e=>report('WGSL '+label,'diagnostic unavailable',e.message));
    }
    const [basic,aux,compute,wafer,post,sky]=await Promise.all([
      stage('reactor-scene',this.makeScenePipelines(1)),stage('SceneAux',this.meshPipeline(1,'signals',['r32float','rgba16float'])),
      stage('particle-compute',d.createComputePipelineAsync({label:'advect chamber particles',layout:dynamics,compute:{module:this.transportModule,entryPoint:'advance'}})),
      stage('wafer-compute',d.createComputePipelineAsync({label:'wafer ion strike map',layout:dynamics,compute:{module:this.transportModule,entryPoint:'updateWafer'}})),
      stage('display',d.createRenderPipelineAsync({label:'tone-map chamber',layout:'auto',vertex:{module:display,entryPoint:'quad'},fragment:{module:display,entryPoint:'display',targets:[{format:this.format}]}})),
      stage('skysynth',d.createRenderPipelineAsync({label:'synthesize chamber illumination',layout:'auto',vertex:{module:synth,entryPoint:'synthVertex'},fragment:{module:synth,entryPoint:'synthFragment',targets:[{format:'rgba16float'}]}}))
    ]);
    if(signal.aborted||this.disposed) return;
    this.pipelines={1:basic}; this.auxPipeline=aux; this.advance=compute; this.updateWafer=wafer; this.display=post; this.synth=sky;
    this.hits=PlasmaProfile.allocate(d,'buffer',{label:'ion hits per wafer cell',size:64*64*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST},this);
    this.impact=PlasmaProfile.allocate(d,'buffer',{label:'wafer excitation and integrated dose',size:64*64*8,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST},this);
    const mesh=chamberGeometry(); this.opaqueRanges=mesh.ranges.filter(p=>p.name!=='glass');
    this.teachingRanges=[...mesh.teachingParts,...this.opaqueRanges.filter(p=>p.name!=='body')];
    this.glassRange=mesh.ranges.find(p=>p.name==='glass');
    this.meshBuffer=PlasmaProfile.allocate(d,'buffer',{label:'reactor solid geometry',size:mesh.vertices.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST},this);
    d.queue.writeBuffer(this.meshBuffer,0,mesh.vertices);
    this.sampler=d.createSampler({magFilter:'linear',minFilter:'linear'});
    const bindCopy=GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST;
    this.lutTexture=this.texture('shared discharge LUT','rgba8unorm',256,1,bindCopy);
    this.white=this.texture('neutral scene mask','rgba8unorm',1,1,bindCopy);
    d.queue.writeTexture({texture:this.white},new Uint8Array([255,255,255,255]),{bytesPerRow:4},[1,1]);
    const atlas=XenoField.detailAtlas(64);
    this.detail=PlasmaProfile.allocate(d,'texture',{label:'XenoField detail atlas',size:[64,64],mipLevelCount:atlas.length,format:'rgba16float',usage:bindCopy},this);
    atlas.forEach(({width,height,data},i)=>d.queue.writeTexture({texture:this.detail,mipLevel:i},data,{bytesPerRow:width*8},[width,height]));
    this.plasmaEnvironment=this.texture('SkySynth radiance','rgba16float',96,48,GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT);
    this.skyUniform=PlasmaProfile.allocate(d,'buffer',{size:48,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST},this);
    this.skyGroup=d.createBindGroup({layout:sky.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:this.skyUniform}},{binding:1,resource:this.sampler},
      {binding:2,resource:this.lutTexture.createView()},{binding:3,resource:this.white.createView()}
    ]});
    this.refreshStack();
  }
  meshPipeline(count, fragment, formats, blend) {
    const d=this.device,module=this.surfaceModule;
    return d.createRenderPipelineAsync({label:`chamber ${fragment} ${count}x`,
      layout:d.createPipelineLayout({bindGroupLayouts:[this.sceneLayout]}),
      vertex:{module,entryPoint:'mesh',buffers:[{arrayStride:28,attributes:[
        {shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'},
        {shaderLocation:2,offset:24,format:'float32'}]}]},
      fragment:{module,entryPoint:fragment,targets:formats.map(format=>({
        format,blend:format==='rgba8unorm'&&blend?{
          color:{srcFactor:'one',dstFactor:'one',operation:'max'},
          alpha:{srcFactor:'one',dstFactor:'one',operation:'max'}
        }:blend
      }))},
      depthStencil:{format:'depth24plus',depthWriteEnabled:!blend,depthCompare:'less-equal'},
      multisample:{count}});
  }
  async makeScenePipelines(count) {
    const d=this.device;
    const glassBlend={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}};
    const add={color:{srcFactor:'one',dstFactor:'one'},alpha:{srcFactor:'zero',dstFactor:'one'}};
    const luminous=(module,vs,fs,layouts,label)=>d.createRenderPipelineAsync({label,layout:d.createPipelineLayout({bindGroupLayouts:layouts}),
      vertex:{module,entryPoint:vs},fragment:{module,entryPoint:fs,targets:[
        {format:'rgba16float',blend:add},{format:'rgba8unorm',blend:{color:{srcFactor:'one',dstFactor:'one'},alpha:{srcFactor:'one',dstFactor:'one'}}}]},
      primitive:{topology:'triangle-strip'},multisample:{count},depthStencil:{format:'depth24plus',depthCompare:'less-equal',depthWriteEnabled:false}});
    const fieldBlend={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'zero',dstFactor:'one'}};
    const world=d.createRenderPipelineAsync({label:'calculated B/E teaching geometry '+count+'x',layout:d.createPipelineLayout({bindGroupLayouts:[this.cameraLayout]}),
      vertex:{module:this.worldReferenceModule,entryPoint:'worldFieldVertex',buffers:[{arrayStride:56,stepMode:'instance',attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x4'},{shaderLocation:2,offset:28,format:'float32x3'}]}]},
      fragment:{module:this.worldReferenceModule,entryPoint:'worldFieldFragment',targets:[{format:'rgba16float',blend:fieldBlend},{format:'rgba8unorm',writeMask:0}]},
      primitive:{topology:'triangle-strip'},multisample:{count},depthStencil:{format:'depth24plus',depthCompare:'less-equal',depthWriteEnabled:false}});
    const scalar=d.createRenderPipelineAsync({label:'quantitative section tiles '+count+'x',layout:d.createPipelineLayout({bindGroupLayouts:[this.cameraLayout,this.scalarSectionLayout]}),
      vertex:{module:this.scalarSectionModule,entryPoint:'scalarVertex',buffers:[{arrayStride:20,attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x2'}]}]},
      fragment:{module:this.scalarSectionModule,entryPoint:'scalarFragment',targets:[{format:'rgba16float',blend:fieldBlend},{format:'rgba8unorm',writeMask:0}]},
      primitive:{topology:'triangle-list'},multisample:{count},depthStencil:{format:'depth24plus',depthCompare:'less-equal',depthWriteEnabled:false}});
    const [opaque,glass,paths,tracers,reference,scalarSection]=await Promise.all([
      this.meshPipeline(count,'shade',['rgba16float','rgba8unorm']),this.meshPipeline(count,'glass',['rgba16float','rgba8unorm'],glassBlend),
      luminous(this.fluxModule,'ribbon','filament',[this.cameraLayout],'3D field streamlines'),
      luminous(this.transportModule,'tracer','sparkle',[this.cameraLayout,this.readLayout],'3D particle trails'),world,scalar
    ]);
    return {opaque,glass,paths,tracers,reference,scalarSection};
  }
  async initEffects(signal,report=()=>{}) {
    const renderer=this,generation=++this.effectsGeneration;
    const lifetime={get aborted(){return signal.aborted||renderer.disposed||renderer.effectsGeneration!==generation;}};
    let ocean,kinetic,complete=false;
    try{
      if(lifetime.aborted)return;
      report('XenoField FFT','begin');
      ocean=new XenoField.OceanSimulation(this.device);this.ocean=ocean;
      await ocean.init(lifetime);
      if(lifetime.aborted)return;
      report('XenoField FFT','pass');report('XenoField kinetic','begin');
      kinetic=new XenoField.KineticCompositorGPU(this);this.pendingKinetic=kinetic;
      await kinetic.init(lifetime);
      if(lifetime.aborted)return;
      if(!kinetic.aux?.ready)throw new Error('Scene depth pass unavailable');
      this.pendingKinetic=null;this.kinetic=kinetic;
      this.rebuildSceneGroup();
      report('XenoField kinetic','pass');complete=true;
    }finally{
      if(!complete){
        if(this.kinetic===kinetic)this.kinetic=null;
        if(this.pendingKinetic===kinetic)this.pendingKinetic=null;
        if(this.ocean===ocean)this.ocean=null;
        kinetic?.dispose();ocean?.dispose();this.flushRetired();
      }
    }
  }
  rebuildSceneGroup() {
    if(this.disposed||!this.buffer||!this.plasmaEnvironment||!this.detail||!this.white||!this.impact)return;
    this.sceneGroup=this.device.createBindGroup({layout:this.sceneLayout,entries:[
      {binding:0,resource:{buffer:this.buffer}},{binding:1,resource:this.materialSampler||this.sampler},
      {binding:2,resource:this.plasmaEnvironment.createView()},{binding:3,resource:this.detail.createView()},
      {binding:4,resource:(this.kinetic?.preMask||this.white).createView()},{binding:5,resource:{buffer:this.impact}}
    ]});
  }
  refreshStack() {
    this.base=selectedStack();
    this.materialSampler=this.device.createSampler(XenoField.samplerDescriptor(this.base.textureFilter));
    this.rebuildSceneGroup();
    this.kinetic?.temporal?.reset(null,'chamber effect settings changed');
  }
  clearImpacts() {
    // Multiple imports can request the same clear before the next 3D frame.
    // Clear exactly once in that frame, before any particle or wafer dispatch.
    this.impactsClearPending=true;
  }
  settings() {
    const look=teachingPresentation?.look;
    if(look&&look!=='inherit'&&this.teachingLook!==look){this.teachingLook=look;this.teachingBase=selectedStack(look,{});}
    const s={...(look&&look!=='inherit'?this.teachingBase:this.base)};
    if(sim.fxTarget!=='preset'&&(!look||look==='inherit')){
      for(const key of ['depthMask','distortionMask','feedbackMask','positiveMask','darkMask','colourMask']) s[key]=sim.fxTarget;
    }
    const power=(sim.rfOn&&sim.ne>0&&sim.icpPower>0&&totalFlow()>0&&sim.pressure>0) ? clamp(sim.icpPower/1200,0,2.5) : 0;
    const mix=sim.flows, total=Math.max(1,totalFlow());
    const density=power*Math.sqrt(sim.pressure/20);
    this.power=power;
    s.volumeEnabled &&= power>0;
    s.procCloudEnabled &&= power>0 && sim.turbEnabled;
    s.volumeColor=mixHex(s.volumeColor,'4ADEBF',mix.sf6/total*.39);
    s.volumeColor=mixHex(s.volumeColor,'F890C0',mix.o2/total*.45);
    s.volumeDensity*=density;
    s.volumeEmission*=.8+.38*power;
    s.volumeSpeed=sim.turbAnimate?s.volumeSpeed:0;
    s.volumeWarp*=sim.turbEnabled?sim.turbAniso*2:0;
    s.positiveAmount=sim.bloomIntensity*(s.positiveAmount/.3)*.48;
    s.positiveThreshold=sim.bloomThreshold;
    s.renderScale=({low:.6,med:.85,high:1,ultra:1})[sim.quality]||.85;
    if(sim.quality==='ultra') s.ssaaArea=String(Math.max(2,Number(s.ssaaArea)));
    if(!s.temporalEnabled) s.temporalSamples='off';
    const pos=sim.cloudPosition, size=sim.cloudScale;
    Object.assign(s,{procCloudCenterX:pos[0],procCloudCenterY:pos[1],procCloudCenterZ:pos[2],
      procCloudSizeX:180*size[0],procCloudSizeY:102*size[1],procCloudSizeZ:180*size[2],
      cloudRotation:sim.cloudRotation.map(deg=>deg*Math.PI/180),
      cloudNoise:[sim.turbNoiseType,sim.turbOctaves,sim.turbLacunarity,sim.turbGain],
      chamberField:[Math.sqrt(total/170),sim.ionEnergy/150,+sim.showDensity,power],
      procCloudDensity:sim.turbDensity*density, procCloudCoverage:sim.turbCoverage,
      procCloudScale:sim.turbScale,procCloudHeight:sim.turbHeight,procCloudAltitude:sim.turbAltitude,
      procCloudDetail:sim.turbDetail,procCloudCacheRes:sim.turbCache,procCloudCacheSmooth:sim.turbSmooth,
      procCloudCacheUpdate:Math.round(8/Math.max(.1,sim.turbUpdate)),procCloudRaySteps:sim.turbRay,
      procCloudLightSteps:sim.turbLight,procCloudShadowDark:sim.turbShadow,procCloudSunIntensity:sim.turbSun,
      procCloudEditActive:sim.turbEditMode,procCloudShowBounds:sim.turbEditMode,procCloudWindSpeed:sim.turbTempFreq*.13,
      paused:!sim.turbAnimate});
    if(teachingPresentation){
      // Presentation switches do not affect power, transport, or wafer accumulation.
      s.volumeEnabled=teachingVisible('volume')&&power>0&&!!this.kinetic;
      s.procCloudEnabled=teachingVisible('clouds')&&power>0&&!!this.kinetic;
      s.procCloudEditActive=false;s.procCloudShowBounds=false;
      if(!teachingVisible('optics')||!this.kinetic){
        for(const key of Object.keys(fxSwitches))if(key!=='volumeEnabled'&&key!=='procCloudEnabled')s[key]=false;
        s.temporalSamples='off';s.kineticDebug='final';s.maskEnabled=false;
      }
    }else if(!sim.fxEnabled||!this.kinetic){
      for(const key of Object.keys(fxSwitches)) s[key]=false;
      s.temporalSamples='off';s.kineticDebug='final';s.maskEnabled=false;
    }
    if(s.msaa==='4'&&!this.pipelines[4]){
      if(!this.msaaPending){this.msaaPending=this.makeScenePipelines(4).then(p=>{this.pipelines[4]=p;}).catch(e=>this.onError(e.message));}
      s.msaa='1';
    }
    return s;
  }
  resize(s) {
    const d=this.device;
    const plan=XenoField.planRenderSize(s,Math.max(1,viewport.clientWidth),Math.max(1,viewport.clientHeight),devicePixelRatio,d.limits);
    const sameAllocation=plan.signature===this.plan?.signature;
    this.plan=plan; // estimates/reserve may change even when dimensions do not
    if(sameAllocation) return;
    this.retire([this.hdr,this.depth,this.msaa,this.chamberLayers,this.layerMSAA]);
    this.width=plan.width;this.height=plan.height;this.sampleCount=plan.msaa;
    this.canvas.width=this.outputWidth=plan.outputWidth;this.canvas.height=this.outputHeight=plan.outputHeight;
    const usage=GPUTextureUsage.RENDER_ATTACHMENT;
    this.hdr=this.texture('chamber HDR','rgba16float',this.width,this.height,usage|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC);
    this.chamberLayers=this.texture('visible materials and emissions','rgba8unorm',this.width,this.height,usage|GPUTextureUsage.TEXTURE_BINDING);
    this.depth=this.texture('chamber occlusion','depth24plus',this.width,this.height,usage,this.sampleCount);
    this.msaa=this.sampleCount===4?this.texture('MSAA chamber radiance','rgba16float',this.width,this.height,usage,4):null;
    this.layerMSAA=this.sampleCount===4?this.texture('MSAA chamber layers','rgba8unorm',this.width,this.height,usage,4):null;
    this.displayTexture=null;
  }
  prepareParticles(count) {
    if(count<=this.capacity) return;
    this.retire([this.particles]);this.capacity=count;
    this.particles=PlasmaProfile.allocate(this.device,'buffer',{label:'3D particle transport state',size:count*32,usage:GPUBufferUsage.STORAGE},this);
    this.writeGroup=this.device.createBindGroup({layout:this.writeLayout,entries:[
      {binding:0,resource:{buffer:this.particles}},{binding:2,resource:{buffer:this.hits}},{binding:3,resource:{buffer:this.impact}}]});
    this.readGroup=this.device.createBindGroup({layout:this.readLayout,entries:[{binding:1,resource:{buffer:this.particles}}]});
  }
  updateCamera(s,dt,count) {
    const [yaw,pitch,dist,focus]=teachingOrbit();
    const aspect=this.width/this.height, distance=dist/Math.min(1,aspect);
    const eye=[Math.sin(yaw)*Math.cos(pitch)*distance,focus+Math.sin(pitch)*distance,Math.cos(yaw)*Math.cos(pitch)*distance];
    const forward=[-eye[0]/distance,(focus-eye[1])/distance,-eye[2]/distance];
    const basis=XenoField.cameraMatrix(eye,forward,aspect,.4,4000,.83);
    this.camera.orbit=distance;
    const a=this.uniforms;
    // HDR geometry, SceneAux depth, layer masks and history must agree on a
    // stationary pixel grid. The optical integrators vary samples along rays.
    a.set(basis.matrix,0);
    a.set([...eye,sim.time,...basis.right,aspect,...basis.up,basis.tan,...forward,3],16);
    const flow=totalFlow(),mix=sim.flows, inv=1/Math.max(1,flow);
    a.set([this.power,Math.min(2,Math.abs(sim.dcBias)/150),sim.pressure/20,Math.sqrt(flow/170),
      mix.sf6*inv,mix.ar*inv,mix.o2*inv,mix.he*inv,
      clamp(sim.etchDepth/Math.max(.01,sim.targetDepth),0,1),sim.uniformity/100,clamp((sim.electrodeTemp-20)/130,0,1),Math.min(1.18,Math.sqrt(sim.waferSize/150)),
      sim.time*(1+sim.biasFreq*.16),this.kinetic?.time??sim.time,dt,count,
      sim.lutHue*Math.PI/180,sim.lutSat,sim.gamma,sim.exposure,
      this.width,this.height,sim.trailLength,sim.lutContrast,
      +teachingVisible('etch',sim.showEtchProfile),+sim.showTemp,+teachingVisible('potential',sim.showPotential),+sim.showDensity,
      sim.ionEnergy/150,sim.running&&sim.etchRate>0?1:0,sim.sheathWidth,0,
      ...[0,2,4].map(i=>parseInt(s.volumeColor.slice(i,i+2),16)/255),sim.turbEnabled?sim.turbDensity:0],32);
    a.set([+(s.textureFilter==='manual32'),({oxide:1.4,nitride:3.2,pr:.3,amorphous_c:4.6})[sim.maskType]||0,+sim.showIons,+(sim.fxPreset===classicGlowName)],68);
    a.set(['neutral','ions','electrons','products'].map(k=>+teachingVisible(k,sim.showParticles&&(k!=='ions'||sim.showIons))),72);
    a.set([+(!!teachingPresentation&&teachingVisible('field')),teachingPresentation?.physical?.worldWidth??1,0,0],76);
    a.set([-.41,.85,.33],136);
    this.device.queue.writeBuffer(this.buffer,0,a);
  }
  encodeEnvironment(encoder,s) {
    const name=sim.lut+sim.lutCustom;
    if(name!==this.paletteName){
      const stops=palettes3D[sim.lut]||['061025','183451',sim.lutCustom.slice(1),'e9f9fa'];
      const data=new Uint8Array(256*4);
      for(let i=0;i<256;i++){
        const t=i/255*(stops.length-1),j=Math.min(stops.length-2,Math.floor(t));
        const hex=mixHex(stops[j],stops[j+1],t-j);
        data.set([0,2,4].map(k=>parseInt(hex.slice(k,k+2),16)).concat(255),i*4);
      }
      this.device.queue.writeTexture({texture:this.lutTexture},data,{bytesPerRow:1024},[256,1]);
      this.paletteName=name;this.skyTime=-1;
    }
    if(sim.time-this.skyTime<1/Math.max(1,s.generatorFPS)) return;
    this.skyTime=sim.time;
    this.device.queue.writeBuffer(this.skyUniform,0,new Float32Array([
      s.freqY,s.freqX,s.radius,s.diagonal,s.warp,s.fieldContrast,s.radiance*(.6+.63*this.power),
      sim.time*s.speed,(sim.time*s.hueShift/360)%1,1,1,0]));
    const pass=PlasmaProfile.beginPass(encoder,'render',{label:'SkySynth illumination',colorAttachments:[{
      view:this.plasmaEnvironment.createView(),loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});
    pass.setPipeline(this.synth);pass.setBindGroup(0,this.skyGroup);PlasmaProfile.draw(pass,3);pass.end();
  }
  drawOpaque(pass,auxiliary) {
    pass.setPipeline(auxiliary?this.auxPipeline:this.pipelines[this.sampleCount].opaque);
    pass.setBindGroup(0,this.sceneGroup);pass.setVertexBuffer(0,this.meshBuffer);
    for(const p of (teachingPresentation?this.teachingRanges:this.opaqueRanges)){
      if(!teachingVisible(p.name,p.name==='wafer'?sim.showWafer:p.name==='coil'?sim.showCoil:true)) continue;
      PlasmaProfile.draw(pass,p.count,1,p.start);
    }
  }
  prepareScalarSection(){
    const p=teachingPresentation?.physical,s=this.scalarSectionStats;
    if(!p?.enabled||!p.worldFields||p.scalarKind==='none'){s.active=false;return 0;}
    const grid=referenceSamples(p),spec=scalarReferenceSpec(p,grid);
    // Zero physical input has no 3D magnitude surface. The CPU chart still
    // displays exact zero values and excluded samples.
    if(!(spec.gain>0)){s.active=false;return 0;}
    const d=this.device;
    if(this.scalarSectionKey!==grid.key){
      const data=buildScalarSection(grid);
      if(data.vertices.length){
        if(!this.scalarSectionBuffer)this.scalarSectionBuffer=PlasmaProfile.allocate(d,'buffer',{label:'bounded scalar section sample tiles',size:SCALAR_VERTEX_LIMIT*20,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST},this);
        d.queue.writeBuffer(this.scalarSectionBuffer,0,data.vertices);s.uploads++;
      }
      Object.assign(s,{tiles:data.tiles,excluded:data.excluded,vertices:data.vertices.length/5});this.scalarSectionKey=grid.key;
    }
    if(!this.scalarStyleBuffer){
      this.scalarStyleBuffer=PlasmaProfile.allocate(d,'buffer',{label:'scalar section colour scale',size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST},this);
      this.scalarSectionGroup=d.createBindGroup({layout:this.scalarSectionLayout,entries:[{binding:0,resource:{buffer:this.scalarStyleBuffer}}]});
    }
    const values=[spec.ratio,spec.index,+spec.log,spec.alpha],key=values.join('/');
    if(key!==this.scalarSectionStyleKey){d.queue.writeBuffer(this.scalarStyleBuffer,0,new Float32Array(values));s.styleUploads++;this.scalarSectionStyleKey=key;}
    s.active=s.vertices>0;return s.active?s.vertices:0;
  }
  prepareWorldReference(){
    const p=teachingPresentation?.physical,stats=this.worldReferenceStats;
    if(!p?.enabled||!p.worldFields||!(p.B||p.E||p.trace||p.worldSection||p.worldProbe||p.worldFaraday||p.profileGuide&&p.profileKind!=='none'||p.gauss&&p.gaussWorld)){Object.assign(stats,{B:0,E:0,trace:0,section:0,probe:0,disk:0,normal:0,circulation:0,transect:0,gaussBox:0,gaussFlux:0,marker:'hidden',emfSign:0,diskStatus:'hidden',boxStatus:'hidden'});this.worldReferenceKey=null;return 0;}
    const grid=referenceSamples(p),key=worldFieldKey(p,grid.key);
    if(this.worldReferenceKey!==key){
      let paths=[];if(p.trace){referencePaths(grid,p);paths=referenceTrace.worldPaths;}
      const data=buildReferenceWorldVertices(p,grid,paths),context=buildReferenceWorldContext(p,grid,p.worldFaraday?referenceFaradayDisk(p):null,p.profileGuide&&p.profileKind!=='none'?referenceSurveyProfile(p):null,p.gauss&&p.gaussWorld?referenceGaussBox(p):null);
      const vertices=new Float32Array(data.vertices.length+context.vertices.length);vertices.set(data.vertices);vertices.set(context.vertices,data.vertices.length);
      if(vertices.length){
        if(!this.worldReferenceBuffer)this.worldReferenceBuffer=PlasmaProfile.allocate(this.device,'buffer',{label:'bounded calculated teaching field vertices',size:WORLD_RENDER_MAX_VERTICES*28,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST},this);
        this.device.queue.writeBuffer(this.worldReferenceBuffer,0,vertices);stats.uploads++;
      }
      Object.assign(stats,data.counts,context.counts,{marker:context.marker,emfSign:context.emfSign,diskStatus:context.diskStatus,boxStatus:context.boxStatus});this.worldReferenceKey=key;
    }
    return stats.B+stats.E+stats.trace+stats.section+stats.probe+stats.disk+stats.normal+stats.circulation+stats.transect+stats.gaussBox+stats.gaussFlux;
  }
  draw(dt,kind='frame',capture=false) {
    if(this.disposed)throw new Error('3D renderer has been disposed');
    const d=this.device,s=this.settings();
    this.resize(s);
    const count=(sim.rfOn&&sim.ne>0&&sim.icpPower>0&&totalFlow()>0&&sim.pressure>0)?clamp(Math.floor(sim.particleCount)||1000,1000,500000):800;
    this.prepareParticles(count);this.updateCamera(s,dt,count);
    const worldVertices=this.prepareWorldReference(),scalarVertices=this.prepareScalarSection();
    const encoder=PlasmaProfile.encoder(d,{label:'chamber → XenoField → display'},kind);
    const clearImpacts=this.impactsClearPending;
    if(clearImpacts){encoder.clearBuffer(this.hits);encoder.clearBuffer(this.impact);PlasmaProfile.count(encoder,'waferClears');}
    this.encodeEnvironment(encoder,s);
    if(s.volumeEnabled&&!s.paused&&(s.volumeSource==='spectral'||s.volumeSourceB==='spectral')) this.ocean.encode(encoder,dt,s,this.gpuTimestampWrites('Spectral FFT'));
    this.kinetic?.prepare(s,dt);
    {
      const step=PlasmaProfile.beginPass(encoder,'compute',{label:'Particle transport'});
      step.setPipeline(this.advance);step.setBindGroup(0,this.cameraGroup);step.setBindGroup(1,this.writeGroup);
      PlasmaProfile.dispatch(step,Math.ceil(count/64));step.end();
      PlasmaProfile.count(encoder,'particleUpdates',count);
      const wafer=PlasmaProfile.beginPass(encoder,'compute',{label:'Wafer impact accumulation'});
      wafer.setPipeline(this.updateWafer);wafer.setBindGroup(0,this.cameraGroup);wafer.setBindGroup(1,this.writeGroup);
      PlasmaProfile.dispatch(wafer,64);wafer.end();PlasmaProfile.count(encoder,'waferDispatches');
    }
    this.kinetic?.beforeScene(encoder,s);
    const hdrView=this.hdr.createView();
    const layerView=this.chamberLayers.createView();
    const pass=PlasmaProfile.beginPass(encoder,'render',{label:'reactor HDR scene',colorAttachments:[{
      view:this.msaa?.createView()||hdrView,resolveTarget:this.msaa?hdrView:undefined,
      loadOp:'clear',storeOp:'store',clearValue:{r:.004,g:.010,b:.019,a:1}},
      {view:this.layerMSAA?.createView()||layerView,resolveTarget:this.layerMSAA?layerView:undefined,
      loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:0}}],
      depthStencilAttachment:{view:this.depth.createView(),depthLoadOp:'clear',depthStoreOp:'discard',depthClearValue:1}});
    this.drawOpaque(pass,false);
    const pipelines=this.pipelines[this.sampleCount];
    if(scalarVertices){pass.setPipeline(pipelines.scalarSection);pass.setBindGroup(0,this.cameraGroup);pass.setBindGroup(1,this.scalarSectionGroup);pass.setVertexBuffer(0,this.scalarSectionBuffer);PlasmaProfile.draw(pass,scalarVertices);}
    pass.setPipeline(pipelines.paths);pass.setBindGroup(0,this.cameraGroup);
    if(teachingVisible('gas',sim.showGasFlow)&&totalFlow()>0) PlasmaProfile.draw(pass,130,16);
    if(teachingVisible('field',sim.showFieldLines)&&(this.power>0||teachingPresentation)) PlasmaProfile.draw(pass,130,24,0,16);
    if(teachingPresentation){
      if(this.power>0&&teachingVisible('sheath'))PlasmaProfile.draw(pass,130,2,0,40);
      if(this.power>0&&teachingVisible('potential'))PlasmaProfile.draw(pass,130,5,0,42);
    }else if(sim.showSheath&&this.power>0) PlasmaProfile.draw(pass,130,sim.showPotential?7:2,0,40);
    if(teachingPresentation?['neutral','ions','electrons','products'].some(k=>teachingVisible(k)):sim.showParticles){
      pass.setPipeline(pipelines.tracers);pass.setBindGroup(0,this.cameraGroup);pass.setBindGroup(1,this.readGroup);PlasmaProfile.draw(pass,4,count);PlasmaProfile.count(encoder,'particlesDrawn',count);
    }
    if(worldVertices){pass.setPipeline(pipelines.reference);pass.setBindGroup(0,this.cameraGroup);pass.setVertexBuffer(0,this.worldReferenceBuffer);PlasmaProfile.draw(pass,4,worldVertices/2);}
    pass.setPipeline(pipelines.glass);pass.setBindGroup(0,this.sceneGroup);pass.setVertexBuffer(0,this.meshBuffer);
    if(teachingVisible('glass'))PlasmaProfile.draw(pass,this.glassRange.count,1,this.glassRange.start);pass.end();
    const result=this.kinetic?.afterScene(encoder,s)||this.hdr;
    if(result!==this.displayTexture){
      this.displayTexture=result;
      this.displayGroup=d.createBindGroup({layout:this.display.getBindGroupLayout(0),entries:[
        {binding:0,resource:{buffer:this.buffer}},{binding:1,resource:this.sampler},{binding:2,resource:result.createView()}]});
    }
    const target=this.context.getCurrentTexture();
    const out=PlasmaProfile.beginPass(encoder,'render',{label:'display 3D chamber',colorAttachments:[{
      view:target.createView(),loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});
    out.setPipeline(this.display);out.setBindGroup(0,this.displayGroup);PlasmaProfile.draw(out,3);out.end();
    let readback,captureError;
    if(capture)try{readback=encodeGPUCanvasReadback(d,encoder,target,this.format,false,this.readbacks);}catch(e){captureError=e;}
    try{PlasmaProfile.submit(d,encoder);}catch(e){readback?.discard();throw e;}
    if(clearImpacts)this.impactsClearPending=false;
    this.flushRetired();
    this.frames++;this.lastFrameTime=sim.time;
    this.passStats=this.kinetic?.passCounts||{};
    if(capture)return captureError?Promise.reject(captureError):readback.read();
  }
}

