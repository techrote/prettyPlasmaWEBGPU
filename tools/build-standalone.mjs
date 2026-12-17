// Reproducible text assembly. Includes preserve the original classic-script
// scopes, shader bytes and vendor notices; no transpiler or runtime loader.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export function assertInlineSource(text,name){
  const tag=/\.(?:m?js)$/.test(name)?'script':name.endsWith('.css')?'style':null;
  // HTML end tags may include attributes, whitespace or a self-closing slash.
  // JS/CSS string quoting does not protect the enclosing HTML parser.
  if(tag&&new RegExp('</'+tag+'(?=[\\t\\n\\f\\r />])','i').test(text))throw Error('Unsafe closing '+tag+' tag in '+name);
}
export function buildStandalone(directory=root){
  const base=fs.realpathSync(directory),sources=new Map();
  function expand(name,stack=[]){
    if(!/^(src|models)\/[A-Za-z0-9_./-]+$/.test(name)||name.split('/').some(p=>!p||p==='.'||p==='..'))throw Error('Invalid source include '+name);
    if(stack.includes(name))throw Error('Source include cycle: '+[...stack,name].join(' -> '));
    if(sources.has(name))throw Error('Source included more than once: '+name);
    if(stack.length>16||sources.size>=128)throw Error('Source graph exceeds assembly budget');
    const file=fs.realpathSync(path.join(base,...name.split('/'))),relative=path.relative(base,file);
    if(relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('Source escapes repository: '+name);
    const bytes=fs.readFileSync(file),text=bytes.toString('utf8');
    if(bytes.length>2*1024*1024||!Buffer.from(text).equals(bytes))throw Error('Invalid or excessive UTF-8 source '+name);
    if(text.includes('\r'))throw Error('Canonical source requires LF line endings: '+name);
    assertInlineSource(text,name);
    sources.set(name,{path:name,bytes:bytes.length,sha256:digest(bytes)});
    const parts=[];let size=0,cursor=0;
    const append=part=>{size+=Buffer.byteLength(part);if(size>4*1024*1024)throw Error('Expanded source exceeds assembly budget');parts.push(part);};
    for(const match of text.matchAll(/\/\* @include ([^\r\n*]+) \*\//g)){
      append(text.slice(cursor,match.index));append(expand(match[1],[...stack,name]));cursor=match.index+match[0].length;
    }
    append(text.slice(cursor));return parts.join('');
  }
  const html=expand('src/standalone.html');
  if(html.includes('/* @include '))throw Error('Unexpanded source include');
  if(Buffer.byteLength(html)>4*1024*1024)throw Error('Standalone application exceeds assembly budget');
  return {html,manifest:{schema:'prettyplasma.source-bundle/1',applicationSHA256:digest(html),
    bytes:Buffer.byteLength(html),sources:[...sources.values()].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)}};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2);let write=false,output=path.join(root,'plasma-chamber-webgpu.html'),manifest;
  for(let i=0;i<args.length;i++){
    if(args[i]==='--write')write=true;
    else if(args[i]==='--check')write=false;
    else if(args[i]==='--output'&&args[i+1]){output=path.resolve(args[++i]);write=true;}
    else if(args[i]==='--manifest'&&args[i+1])manifest=path.resolve(args[++i]);
    else throw Error('Usage: node tools/build-standalone.mjs [--check|--write|--output PATH] [--manifest PATH]');
  }
  const built=buildStandalone();
  if(write){fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,built.html);}
  else if(fs.readFileSync(output,'utf8')!==built.html){console.error('Standalone differs from canonical source. Run node tools/build-standalone.mjs --write.');process.exitCode=1;}
  if(manifest){fs.mkdirSync(path.dirname(manifest),{recursive:true});fs.writeFileSync(manifest,JSON.stringify(built.manifest,null,2)+'\n');}
  if(!process.exitCode)console.log((write?'Built':'PASS')+' '+built.manifest.sources.length+' source files; '+built.manifest.bytes+' bytes; SHA-256 '+built.manifest.applicationSHA256);
}
