// Geometry qualification uses the actual embedded scene code, not duplicated fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const scene=html.split('<!-- chamber-scene:begin -->')[1].split('<!-- chamber-scene:end -->')[0];
const source=scene.match(/<script>([\s\S]*?)<\/script>/)[1];
const ctx=vm.createContext({});
vm.runInContext(source,ctx);
const get=expr=>vm.runInContext(expr,ctx);
const spec=get('ICP_WINDING');
const mesh=get('chamberGeometry()');
const radius=(x,z)=>Math.hypot(x,z);
test('one swept copper tube with two distinct capped ends, finite vertices and unit normals',()=>{
  const r=mesh.ranges.filter(p=>p.name==='coil');assert.equal(r.length,1);
  const {start,count}=r[0];
  assert.equal(count,spec.turns*96*12*6+2*12*3);
  for(let i=start*7;i<(start+count)*7;i+=7){
    const a=mesh.vertices.slice(i,i+7);
    assert.ok(a.every(Number.isFinite));assert.ok(Math.abs(Math.hypot(...a.slice(3,6))-1)<1e-6);assert.equal(a[6],2);
  }
  const ends=get('[icpFrame(0).center,icpFrame(1).center]');
  assert.ok(Math.abs(ends[1][1]-ends[0][1]-spec.pitch*spec.turns)<1e-9);
  assert.ok(Math.hypot(ends[1][0]-ends[0][0],ends[1][2]-ends[0][2])<1e-9);
  for(let i=0;i<=384;i++){
    const f=get('icpFrame('+i+'/384)');
    assert.ok(Math.abs(Math.hypot(f.center[0],f.center[2])-spec.radius)<1e-9);
    assert.ok(Math.abs(f.center[1]-spec.startY-spec.pitch*spec.turns*i/384)<1e-9);
  }
});
test('actual copper mesh clears all body hardware and quartz radially, including support bars',()=>{
  let min=Infinity,max=0;
  for(const p of mesh.ranges){
    if(!['body','glass','coil'].includes(p.name))continue;
    for(let i=p.start*7;i<(p.start+p.count)*7;i+=7){
      const r=radius(mesh.vertices[i],mesh.vertices[i+2]);
      if(p.name==='coil')min=Math.min(min,r);else max=Math.max(max,r);
    }
  }
  assert.ok(min-max>2,'measured radial clearance '+(min-max));
  assert.ok(spec.pitch>2*spec.tube);
});
test('closed RF guide paths surround the shared winding; local circles stay in its normal plane',()=>{
  assert.equal(spec.localCount+spec.bundleCount,24);
  for(let k=0;k<24;k++){
    const a=get('icpFluxPoint('+k+',0)'),b=get('icpFluxPoint('+k+',1)');
    assert.ok(Math.hypot(...a.map((v,i)=>v-b[i]))<1e-8);
    for(let j=0;j<64;j++){
      const p=get('icpFluxPoint('+k+','+j+'/64)');assert.ok(p.every(Number.isFinite));
      if(k<spec.localCount){
        const f=get('icpFrame(('+k+'+.5)/ICP_WINDING.localCount)');
        const v=p.map((x,i)=>x-f.center[i]);
        assert.ok(Math.abs(Math.hypot(...v)-spec.localRadius)<1e-8);
        assert.ok(Math.abs(v.reduce((a,x,i)=>a+x*f.tangent[i],0))<1e-8);
      }
    }
  }
  assert.ok(spec.localRadius-.30>spec.tube);
  assert.ok(spec.pitch-spec.localRadius-.30>spec.tube);
  assert.ok(spec.bundleVertical>spec.pitch*spec.turns/2+spec.tube);
  assert.ok(spec.bundleRadial>spec.tube);
});
test('render integration retains 24 field ribbons and uses the same winding in Canvas',()=>{
  assert.match(html,/strokeICP\(t=>icpFrame\(t\)\.center/);
  assert.match(html,/strokeICP\(t=>icpFluxPoint\(k,t\)/);
  assert.match(html,/draw\(pass,130,24,0,16\)/);
  assert.match(get('fluxShader'),/let radius=105\.00000000;let pitch=5\.10000000;/);
});
