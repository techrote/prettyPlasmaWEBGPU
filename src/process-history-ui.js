// Process observations are optional, bounded, and separate from project state.
let processHistoryDrawKey=null;
function updateProcessHistoryUI(){
  const info=processHistory.info(),button=document.getElementById('recordProcessHistory');
  button.textContent=info.recording?'PAUSE RECORDING':'RECORD HISTORY';button.setAttribute('aria-pressed',String(info.recording));
  document.getElementById('exportProcessHistory').disabled=!info.count;
  document.getElementById('clearProcessHistory').disabled=!info.count;
  document.getElementById('processHistoryStatus').textContent=(info.recording?'Recording':'Paused')+' · '+info.count+' / '+info.capacity+' observations'+
    (info.dropped?' · '+info.dropped+' oldest replaced':'')+(info.lastError?' · '+info.lastError:'');
  const details=document.getElementById('processHistoryDetails'),canvas=document.getElementById('processHistoryChart');
  if(!details.open||!canvas.offsetWidth||!canvas.offsetHeight)return;
  const key=[info.version,canvas.width,canvas.height].join('|');if(key===processHistoryDrawKey)return;
  processHistoryDrawKey=key;
  const rows=processHistory.rows(),ctx=canvas.getContext('2d',{willReadFrequently:true}),W=canvas.width,H=canvas.height;
  ctx.clearRect(0,0,W,H);ctx.font='13px monospace';ctx.fillStyle='#b7cad2';
  if(!rows.length){canvas.setAttribute('aria-label','Empty illustrative process history');ctx.fillText('Record a run to inspect its illustrative history.',12,30);return;}
  const first=rows[0].elapsedSeconds,last=rows.at(-1).elapsedSeconds,span=Math.max(.5,last-first);
  const draw=(field,label,top,color)=>{
    const left=16,right=W-18,bottom=top+77,max=Math.max(field==='ne'?1:1e-6,...rows.map(row=>row[field]))*1.05;
    ctx.fillStyle=color;ctx.fillText(label+' · 0–'+(max>=1e4||max<.001?max.toExponential(2):max.toPrecision(3)),left,top-7);
    ctx.strokeStyle='#314650';ctx.beginPath();ctx.moveTo(left,top);ctx.lineTo(left,bottom);ctx.lineTo(right,bottom);ctx.stroke();
    ctx.strokeStyle=color;ctx.lineWidth=1.5;ctx.beginPath();let connected=false;
    for(const row of rows){
      if(['recording-start','clear','reset','project-import'].includes(row.event))connected=false;
      const x=left+(right-left)*(row.elapsedSeconds-first)/span,y=bottom-72*row[field]/max;
      if(connected)ctx.lineTo(x,y);else ctx.moveTo(x,y);connected=row.event!=='recording-stop';
    }
    ctx.stroke();
  };
  draw('ne','Electron density [cm⁻³]',28,'#8edaf7');draw('etchDepth','Etch depth [µm]',146,'#dbb671');
  ctx.fillStyle='#b7cad2';ctx.fillText(first.toFixed(2)+'–'+last.toFixed(2)+' admitted simulation seconds',16,H-10);
  canvas.setAttribute('aria-label','Illustrative process history: '+rows.length+' observations from '+first.toFixed(2)+' to '+last.toFixed(2)+' admitted simulation seconds. Latest electron density '+rows.at(-1).ne.toExponential(3)+' per cubic centimetre; etch depth '+rows.at(-1).etchDepth.toPrecision(5)+' micrometres. Full values are available in CSV.');
}
document.getElementById('recordProcessHistory').addEventListener('click',()=>{
  if(processHistory.info().recording)processHistory.stop(sim);else processHistory.start(sim);
  updateProcessHistoryUI();
});
document.getElementById('clearProcessHistory').addEventListener('click',()=>{processHistory.clear(sim);updateProcessHistoryUI();});
document.getElementById('processHistoryDetails').addEventListener('toggle',updateProcessHistoryUI);
document.getElementById('exportProcessHistory').addEventListener('click',()=>{
  if(!processHistory.info().count)return;
  const url=URL.createObjectURL(new Blob([processHistory.csv()],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');
  link.href=url;link.download='plasma-process-history-'+Date.now()+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  showNotification('ILLUSTRATIVE PROCESS HISTORY CSV DOWNLOAD REQUESTED');
});
