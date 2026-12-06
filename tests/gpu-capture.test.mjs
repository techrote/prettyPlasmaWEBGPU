import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const html=fs.readFileSync(new URL('../plasma-chamber-webgpu.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('// plasma-gpu-capture:start'),html.indexOf('// plasma-gpu-capture:end'));
const profile={allocate(d,type,desc){return d.createBuffer(desc)},destroy(b){b.destroy()}};
const api=new Function('PlasmaProfile','GPUBufferUsage','GPUMapMode',source+'\nreturn {unpackGPUCanvas,encodeGPUCanvasReadback};')(profile,{COPY_DST:1,MAP_READ:2},{READ:1});
test('GPU readback strips row padding, swizzles BGRA and unpremultiplies alpha',()=>{
 const bytes=new Uint8Array(512);bytes.set([10,20,30,255,0,64,128,128]);bytes.set([90,80,70,255,1,2,3,0],256);
 const a=api.unpackGPUCanvas(bytes,2,2,256,'bgra8unorm',true);
 assert.deepEqual(Array.from(a.pixels),[30,20,10,255,255,128,0,128,70,80,90,255,0,0,0,0]);
 assert.deepEqual(Array.from(api.unpackGPUCanvas(bytes,2,1,256,'rgba8unorm').pixels),[10,20,30,255,0,64,128,128]);
 assert.throws(()=>api.unpackGPUCanvas(bytes,2,2,4,'rgba8unorm'));
});
test('capture uses one aligned copy, maps after submission and always releases buffer',async()=>{
 let copied,freed=0,mapped=false,unmapped=false,submitted=false;
 const bytes=new Uint8Array(256);bytes.set([1,2,3,255]);
 const b={mapAsync:async()=>{assert.ok(submitted);mapped=true},getMappedRange:()=>bytes.buffer,unmap(){unmapped=true},destroy(){freed++}};
 const d={limits:{maxBufferSize:1024},createBuffer(desc){assert.equal(desc.size,256);return b}},e={copyTextureToBuffer(...args){copied=args}};
 const r=api.encodeGPUCanvasReadback(d,e,{width:1,height:1},'rgba8unorm');
 assert.equal(mapped,false);assert.equal(copied[1].bytesPerRow,256);submitted=true;
 const frame=await r.read();assert.deepEqual(Array.from(frame.pixels),[1,2,3,255]);assert.ok(mapped&&unmapped);assert.equal(freed,1);
 r.discard();assert.equal(freed,1);
 const bad=api.encodeGPUCanvasReadback(d,e,{width:1,height:1},'rgba8unorm');b.mapAsync=async()=>{throw Error('lost')};await assert.rejects(bad.read(),/lost/);assert.equal(freed,2);
 assert.throws(()=>api.encodeGPUCanvasReadback(d,e,{width:4096,height:4096},'rgba8unorm'),/bounded/);
});
