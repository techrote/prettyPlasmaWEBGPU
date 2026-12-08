// plasma-gpu-capture:start
// Explicit on-demand readback from the actual current presentation texture.
// Never sample an expired swap-chain image through Canvas2D drawImage.
function unpackGPUCanvas(bytes,width,height,stride,format,premultiplied=false){
  if(!['rgba8unorm','bgra8unorm'].includes(format)||!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||!Number.isInteger(stride)||stride<width*4||bytes.length<stride*height)throw Error('Invalid GPU canvas readback layout');
  const pixels=new Uint8ClampedArray(width*height*4),bgra=format==='bgra8unorm';
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const s=y*stride+x*4,t=(y*width+x)*4,a=bytes[s+3],f=premultiplied&&a?255/a:1;
    pixels[t]=a||!premultiplied?bytes[s+(bgra?2:0)]*f:0;
    pixels[t+1]=a||!premultiplied?bytes[s+1]*f:0;
    pixels[t+2]=a||!premultiplied?bytes[s+(bgra?0:2)]*f:0;
    pixels[t+3]=a;
  }
  return {width,height,pixels};
}
function encodeGPUCanvasReadback(device,encoder,texture,format,premultiplied=false,readbacks){
  const width=texture.width,height=texture.height,stride=Math.ceil(width*4/256)*256,size=stride*height;
  if(!['rgba8unorm','bgra8unorm'].includes(format)||!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||!Number.isSafeInteger(size)||size>64*1024*1024||size>(device.limits?.maxBufferSize??Infinity))throw Error('GPU capture exceeds bounded readback domain');
  let buffer=PlasmaProfile.allocate(device,'buffer',{label:'explicit GPU canvas capture',size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
  let readback,reading=false;
  const discard=()=>{readbacks?.delete(readback);if(buffer){const b=buffer;buffer=null;PlasmaProfile.destroy(b);}};
  try{encoder.copyTextureToBuffer({texture},{buffer,bytesPerRow:stride,rowsPerImage:height},{width,height,depthOrArrayLayers:1});}
  catch(error){discard();throw error;}
  readback={discard,async read(){
    if(!buffer)throw Error('GPU capture retired');
    if(reading)throw Error('GPU capture already being read');
    const b=buffer;reading=true;
    try{await b.mapAsync(GPUMapMode.READ);if(buffer!==b)throw Error('GPU capture retired');const result=unpackGPUCanvas(new Uint8Array(b.getMappedRange()),width,height,stride,format,premultiplied);b.unmap();return result;}
    finally{discard();}
  }};
  readbacks?.add(readback);return readback;
}
function gpuReadbackCanvas(frame){
  const c=document.createElement('canvas');c.width=frame.width;c.height=frame.height;
  c.getContext('2d').putImageData(new ImageData(frame.pixels,frame.width,frame.height),0,0);
  return c;
}
// plasma-gpu-capture:end
