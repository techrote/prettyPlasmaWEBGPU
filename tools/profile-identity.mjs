// Exact byte and inline script identity, including source commit/tree from git.
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const file=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const bytes=fs.readFileSync(file),html=bytes.toString('utf8').replace(/\r\n?/g,'\n');
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const hash=(alg,v)=>createHash(alg).update(v).digest('hex');
function git(...args){try{return execFileSync('git',args,{cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{return null;}}
const applicationBlob=hash('sha1',Buffer.concat([Buffer.from('blob '+bytes.length+'\0'),bytes]));
const trackedStatus=git('status','--porcelain','--untracked-files=normal');
console.log(JSON.stringify({schema:'plasma-profile-identity/1',head:git('rev-parse','HEAD'),tree:git('rev-parse','HEAD^{tree}'),
  sourceDirty:trackedStatus===null?null:trackedStatus.length>0,applicationMatchesHead:applicationBlob===git('rev-parse','HEAD:plasma-chamber-webgpu.html'),applicationBlob,
  applicationSHA256:hash('sha256',bytes),inlineScriptsSHA256:hash('sha256',JSON.stringify(scripts)),bytes:bytes.length},null,2));
