// Keep canonical modules and the offline application identical, without a CDN
// or build dependency. Other HTML remains byte-for-byte unchanged.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertInlineSource,buildStandalone} from './build-standalone.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const embeddedModules=Object.freeze([
  {file:'src/profiling.js',start:'<!-- plasma-profiler:start -->',end:'<!-- plasma-profiler:end -->',script:true},
  {file:'src/profile-panel.js',start:'// plasma-profile-panel:start',end:'// plasma-profile-panel:end'},
  ...[['models/plasma-reference.js','plasma-reference-core'],['models/process-kernel.js','plasma-process-core'],['src/process-clock.js','plasma-process-clock']]
    .map(([file,id])=>({file,start:'// '+id+':start',end:'// '+id+':end',marked:true}))
]);
export function assembleEmbedded(html, directory=root) {
  for(const m of embeddedModules){
    const a=html.indexOf(m.start),b=html.indexOf(m.end,a+m.start.length);
    if(a<0||b<a||html.indexOf(m.start,a+m.start.length)>=0||html.indexOf(m.end,b+m.end.length)>=0)
      throw Error('Missing or ambiguous embedded module '+m.file);
    const source=fs.readFileSync(path.join(directory,m.file),'utf8').replace(/\r\n?/g,'\n').trimEnd();
    assertInlineSource(source,m.file);
    const block=m.marked?source:m.start+'\n'+(m.script?'<script>\n':'')+source+'\n'+(m.script?'</script>\n':'')+m.end;
    if(m.marked&&(!source.startsWith(m.start+'\n')||!source.endsWith(m.end)))throw Error('Canonical markers missing in '+m.file);
    html=html.slice(0,a)+block+html.slice(b+m.end.length);
  }
  return html;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2);
  if(args.some(a=>!['--check','--write'].includes(a))||args.length>1)throw Error('Usage: node tools/sync-embedded.mjs [--check|--write]');
  const file=path.join(root,'plasma-chamber-webgpu.html'),html=fs.readFileSync(file,'utf8'),built=buildStandalone(),next=built.html;
  if(args.includes('--write')){fs.writeFileSync(file,next);console.log('Built '+built.manifest.sources.length+' canonical source files.');}
  else if(html!==next){console.error('Generated application differs. Run node tools/build-standalone.mjs --write.');process.exitCode=1;}
  else console.log('PASS '+built.manifest.sources.length+' canonical source files match the standalone application.');
}
