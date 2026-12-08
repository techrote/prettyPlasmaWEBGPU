// Linux process RSS and filesystem observations; neither is a driver-VRAM reading.
import fs from 'node:fs';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
export function sampleProcessMemory(pid,storagePaths=[]){
  const info={freeBytes:os.freemem(),totalBytes:os.totalmem(),processes:null};
  info.filesystems=Object.fromEntries(storagePaths.map(dir=>{
    try{const s=fs.statfsSync(dir);return [dir,{freeBytes:s.bfree*s.bsize,availableBytes:s.bavail*s.bsize,freeInodes:s.ffree,type:s.type}];}
    catch(error){return [dir,{error:error.message}];}
  }));
  if(process.platform!=='linux')return info;
  try{
    const meminfo=fs.readFileSync('/proc/meminfo','utf8');info.availableBytes=Number(meminfo.match(/^MemAvailable:\s+(\d+)/m)?.[1])*1024;
    const rows=execFileSync('ps',['-eo','pid=,ppid=,rss=,comm='],{encoding:'utf8',timeout:2000}).trim().split('\n').map(line=>{
      const [pid,parent,rss,...name]=line.trim().split(/\s+/);return {pid:Number(pid),parent:Number(parent),residentBytes:Number(rss)*1024,name:name.join(' ')};
    });
    const owned=new Set([pid]);let changed=true;
    while(changed){changed=false;for(const row of rows)if(owned.has(row.parent)&&!owned.has(row.pid)){owned.add(row.pid);changed=true;}}
    info.processes=rows.filter(row=>owned.has(row.pid)).map(row=>{
      let type='browser',residentBreakdown={};
      try{type=fs.readFileSync('/proc/'+row.pid+'/cmdline','utf8').match(/--type=([^\0 ]+)/)?.[1]||type;}catch{}
      try{const status=fs.readFileSync('/proc/'+row.pid+'/status','utf8');for(const key of ['RssAnon','RssFile','RssShmem','VmSwap'])residentBreakdown[key]=Number(status.match(new RegExp('^'+key+':\\s+(\\d+)','m'))?.[1])*1024;}catch{}
      return {...row,type,residentBreakdown};
    });
  }catch(error){info.error=error.message;}
  return info;
}
