// Force the real diagnostic through startup failure with an owned mock process
// tree that ignores graceful termination. No native browser or GPU executes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {writeDiagnosticJSON} from './diagnostic-output.mjs';
import {assertDiagnosticOutput} from './diagnostic-paths.mjs';
if(process.platform!=='linux'){console.log('SKIP process-tree cleanup witness: Linux /proc observation required');process.exit(0);}
const tool=fileURLToPath(new URL('./gpu-diagnose.mjs',import.meta.url));
const input=fileURLToPath(new URL('../plasma-chamber-webgpu.html',import.meta.url));
const protectedFiles=[input,tool,new URL(import.meta.url),...['process-memory.mjs','diagnostic-output.mjs','diagnostic-paths.mjs'].map(name=>new URL(name,import.meta.url))];
const output=assertDiagnosticOutput(process.argv[2]||'plasma-browser-process-cleanup.json',protectedFiles);
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'plasma-owned-cleanup-')),ledger=path.join(dir,'owned.json'),mock=path.join(dir,'mock-chromium.mjs');
fs.writeFileSync(mock,`#!/usr/bin/env node\nimport fs from 'node:fs';import {spawn} from 'node:child_process';
if(process.argv.includes('--version')){console.log('Mock Chromium cleanup fixture');process.exit(0);}
process.on('SIGTERM',()=>{});
const child=spawn(process.execPath,['-e',"process.on('SIGTERM',()=>{});setInterval(()=>{},1000)"],{stdio:'ignore'});
fs.writeFileSync(process.env.OWNED_CLEANUP_LEDGER,JSON.stringify({parent:process.pid,child:child.pid}));
setInterval(()=>{},1000);
`,{mode:0o755});
const report={schema:'prettyplasma.browser-process-cleanup/1',startedAt:new Date().toISOString(),pass:false,
  scope:'Actual diagnostic startup-failure path with a mock executable and child that ignore SIGTERM. Linux process liveness is observed before outer safety cleanup. No native browser, WebGPU, application frame or physical hardware qualification.',
  diagnosticSHA256:hash(tool),harnessSHA256:hash(fileURLToPath(import.meta.url)),inputSHA256:hash(input)};
let runner,owned,stdout='',stderr='';
const live=pid=>{try{const stat=fs.readFileSync('/proc/'+pid+'/stat','utf8');return !stat.slice(stat.lastIndexOf(')')+2).startsWith('Z');}catch{return false;}};
const stop=(pid,group=false)=>{if(pid)try{process.kill(group?-pid:pid,'SIGKILL');}catch{}};
try{
  const started=performance.now();
  runner=spawn(process.execPath,[tool,input,path.join(dir,'unused-report.json')],{detached:true,env:{...process.env,CHROME_BIN:mock,OWNED_CLEANUP_LEDGER:ledger},stdio:['ignore','pipe','pipe']});
  runner.stdout.on('data',data=>{stdout=(stdout+data).slice(-16000);});runner.stderr.on('data',data=>{stderr=(stderr+data).slice(-16000);});
  for(let n=0;n<30&&!fs.existsSync(ledger);n++)await delay(100);
  owned=JSON.parse(fs.readFileSync(ledger));
  const timeout=new AbortController();
  try{await Promise.race([new Promise(resolve=>runner.once('exit',resolve)),delay(25000,null,{signal:timeout.signal})]);}
  finally{timeout.abort();}
  await delay(200);
  Object.assign(report,{elapsedMs:performance.now()-started,diagnosticExitCode:runner.exitCode,diagnosticSignal:runner.signalCode,
    owned,parentAlive:live(owned.parent),childAlive:live(owned.child),stdout,stderr});
  assert.equal(runner.exitCode,1,'The intended diagnostic startup failure must remain a failure');
  assert.match(stderr,/Timed out waiting for browser witness/);
  assert.equal(report.parentAlive,false,'The diagnostic left its uncooperative mock browser alive');
  assert.equal(report.childAlive,false,'The diagnostic left an owned child alive');
  report.pass=true;console.log('PASS diagnostic startup timeout cleans its uncooperative owned process tree');
}catch(error){report.error=error.stack;process.exitCode=1;}
finally{
  // This outer owner always cleans the fixture even when the tested driver fails
  // the regression or the final diagnostic JSON cannot be written.
  stop(owned?.parent,true);stop(runner?.pid,true);stop(owned?.child);stop(owned?.parent);
  await delay(100);fs.rmSync(dir,{recursive:true,force:true});report.finishedAt=new Date().toISOString();writeDiagnosticJSON(output,report);
}
