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
  // These counters are the kernel view exposed to this runner. An increment
  // does not identify the victim or prove which application caused pressure.
  try{
    const values=fs.readFileSync('/proc/vmstat','utf8').trim().split('\n').map(line=>line.split(/\s+/));
    info.vmStat=Object.fromEntries(values.filter(([key])=>key==='oom_kill'||key==='pgmajfault'||key.startsWith('allocstall_')).map(([key,value])=>[key,Number(value)]));
  }catch(error){info.vmStat={unavailable:error.code??error.message};}
  try{
    const lines=fs.readFileSync('/proc/pressure/memory','utf8').trim().split('\n');
    info.memoryPressure=Object.fromEntries(lines.map(line=>{const [kind,...values]=line.split(/\s+/);return [kind,Object.fromEntries(values.map(value=>{const [key,n]=value.split('=');return [key,Number(n)];}))];}));
  }catch(error){info.memoryPressure={unavailable:error.code??error.message};}
  try{
    const meminfo=fs.readFileSync('/proc/meminfo','utf8');info.availableBytes=Number(meminfo.match(/^MemAvailable:\s+(\d+)/m)?.[1])*1024;
    const rows=execFileSync('ps',['-eo','pid=,ppid=,rss=,cputime=,stat=,comm='],{encoding:'utf8',timeout:2000}).trim().split('\n').map(line=>{
      const [pid,parent,rss,cpu,state,...name]=line.trim().split(/\s+/),parts=cpu.split(/[-:]/).map(Number);
      const cpuSeconds=parts.length===4?parts[0]*86400+parts[1]*3600+parts[2]*60+parts[3]:parts[0]*3600+parts[1]*60+parts[2];
      return {pid:Number(pid),parent:Number(parent),residentBytes:Number(rss)*1024,cpuSeconds,state,name:name.join(' ')};
    });
    // PID namespaces can hide other workloads. This is all visible processes,
    // not a whole-host inventory; summing RSS also counts shared pages again.
    // Keep the largest 64 rows and full summary bounded without command lines.
    info.processNamespace={visibleCount:rows.length,summedRSSBytes:rows.reduce((n,row)=>n+row.residentBytes,0),
      sharedPagesMayBeCountedMoreThanOnce:true,truncated:rows.length>64,
      largestProcesses:[...rows].sort((a,b)=>b.residentBytes-a.residentBytes).slice(0,64)};
    const owned=new Set([pid]);let changed=true;
    while(changed){changed=false;for(const row of rows)if(owned.has(row.parent)&&!owned.has(row.pid)){owned.add(row.pid);changed=true;}}
    info.processes=rows.filter(row=>owned.has(row.pid)).map(row=>{
      let type='browser',residentBreakdown={};
      try{type=fs.readFileSync('/proc/'+row.pid+'/cmdline','utf8').match(/--type=([^\0 ]+)/)?.[1]||type;}catch{}
      try{const status=fs.readFileSync('/proc/'+row.pid+'/status','utf8');for(const key of ['RssAnon','RssFile','RssShmem','VmSwap','VmHWM'])residentBreakdown[key]=Number(status.match(new RegExp('^'+key+':\\s+(\\d+)','m'))?.[1])*1024;}catch{}
      return {...row,type,residentBreakdown};
    });
  }catch(error){info.error=error.message;}
  return info;
}
