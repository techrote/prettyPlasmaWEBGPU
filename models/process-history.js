// Bounded observations of the illustrative process. This observer never mutates
// process state, advances the kernel, interpolates measurements or owns its clock.
const PlasmaHistory=(()=>{
  'use strict';
  const columns=[
    ['elapsedSeconds','admitted_simulation_s','s'],['event','event',''],
    ['processTime','process_elapsed_s','s'],['ne','electron_density_proxy_cm-3','cm^-3'],
    ['ni','ion_density_proxy_cm-3','cm^-3'],['Te','electron_temperature_proxy_eV','eV'],
    ['ionEnergy','ion_energy_proxy_eV','eV'],['dcBias','dc_bias_proxy_V','V'],
    ['etchRate','etch_rate_proxy_nm_per_min','nm/min'],['etchDepth','etch_depth_proxy_um','µm'],
    ['maskRemain','mask_remaining_proxy_um','µm'],['rfOn','rf_enabled','boolean'],
    ['running','process_running','boolean'],['icpPower','icp_power_W','W'],
    ['biasPower','bias_power_W','W'],['pressure','pressure_mTorr','mTorr'],
    ['targetDepth','target_depth_um','µm'],['maskThickness','initial_mask_um','µm'],
    ['selectivity','selectivity','ratio'],['electrodeTemp','electrode_temperature_C','°C'],
    ['heBack','helium_backside_Torr','Torr'],['recipeMode','recipe',''],
    ...['sf6','o2','ar','he','cl2','chf3'].map(key=>['flow_'+key,key+'_flow_sccm','sccm'])
  ].map(([key,heading,unit])=>Object.freeze({key,heading,unit}));
  Object.freeze(columns);
  const events=new Set(['sample','recording-start','recording-stop','clear','rf-on','rf-off','start','stop','reset','project-import','recipe-change','input-change','preset-load','endpoint','hidden','visible']);
  function create({capacity=2048,intervalSeconds=.5}={}){
    if(!Number.isInteger(capacity)||capacity<2||capacity>8192||!Number.isFinite(intervalSeconds)||intervalSeconds<.1||intervalSeconds>60)throw Error('Invalid process history bounds');
    const ring=new Array(capacity);
    let head=0,count=0,dropped=0,elapsed=0,compensation=0,recording=false,nextSample=Infinity,version=0,invalidSamples=0,lastError=null;
    function invalid(message){invalidSamples++;lastError=message;version++;return false;}
    function append(event,state){
      if(!events.has(event))return invalid('Unknown history event');
      const row={elapsedSeconds:elapsed,event};
      for(const {key} of columns.slice(2)){
        const value=key.startsWith('flow_')?state?.flows?.[key.slice(5)]:state?.[key];
        if(key==='rfOn'||key==='running'){
          if(typeof value!=='boolean')return invalid('Invalid history flag: '+key);
        }else if(key==='recipeMode'){
          if(typeof value!=='string'||!/^[a-z][a-z0-9_]{0,31}$/.test(value))return invalid('Invalid history recipe');
        }else if(typeof value!=='number'||!Number.isFinite(value)||Math.abs(value)>1e15)return invalid('Invalid history quantity: '+key);
        row[key]=value;
      }
      if(count===capacity){ring[head]=row;head=(head+1)%capacity;dropped++;}
      else {ring[(head+count)%capacity]=row;count++;}
      version++;return true;
    }
    function advance(dt,state){
      if(!Number.isFinite(dt)||dt<0||dt>1)return invalid('Invalid admitted history interval');
      // Compensated summation avoids accumulating clock drift during long runs.
      const increment=dt-compensation,total=elapsed+increment;
      compensation=(total-elapsed)-increment;elapsed=total;
      if(recording&&elapsed+1e-10>=nextSample){
        append('sample',state);
        // A long admitted interval yields one actual observation, never invented
        // intermediate states. Normal kernel steps are 1/120 second or shorter.
        nextSample+=Math.max(1,Math.floor((elapsed-nextSample+1e-10)/intervalSeconds)+1)*intervalSeconds;
      }
    }
    function start(state){if(recording)return false;recording=true;nextSample=elapsed+intervalSeconds;version++;return append('recording-start',state);}
    function stop(state){if(!recording)return false;append('recording-stop',state);recording=false;nextSample=Infinity;version++;return true;}
    function mark(event,state){return recording?append(event,state):false;}
    function clear(state){ring.fill(undefined);head=count=dropped=invalidSamples=0;lastError=null;version++;nextSample=recording?elapsed+intervalSeconds:Infinity;if(recording)append('clear',state);}
    const rows=()=>Array.from({length:count},(_,i)=>({...ring[(head+i)%capacity]}));
    const info=()=>({recording,count,capacity,dropped,elapsedSeconds:elapsed,intervalSeconds,invalidSamples,lastError,version});
    function snapshot(){return {schema:'prettyplasma.process-history/1',model:'Illustrative equilibrium-relaxation and silicon/SF6 etch proxy; not a calibrated measurement',
      clock:'Admitted simulation seconds since page load; hidden and discarded wall time excluded. Rows are actual observations, not interpolated states.',
      ...info(),columns:columns.map(item=>({...item})),rows:rows()};}
    function csv(){
      const escape=value=>typeof value==='string'?'"'+value.replaceAll('"','""')+'"':typeof value==='boolean'?value?'1':'0':String(value);
      return columns.map(item=>item.heading).join(',')+'\r\n'+rows().map(row=>columns.map(item=>escape(row[item.key])).join(',')).join('\r\n')+(count?'\r\n':'');
    }
    return Object.freeze({advance,start,stop,mark,clear,rows,info,snapshot,csv});
  }
  return Object.freeze({create,columns});
})();
