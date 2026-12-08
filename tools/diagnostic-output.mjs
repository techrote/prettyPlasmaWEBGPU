// Preserve the preceding complete checkpoint if a later write cannot finish.
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
export function writeDiagnosticJSON(file,value){
  const body=JSON.stringify(value,null,2);
  if(body===undefined)throw new TypeError('Diagnostic value is not JSON');
  const output=path.resolve(file),directory=path.dirname(output);
  fs.mkdirSync(directory,{recursive:true});
  const temporary=path.join(directory,path.basename(output)+'.tmp-'+randomUUID());
  try{
    fs.writeFileSync(temporary,body+'\n',{flag:'wx'});
    fs.renameSync(temporary,output);
  }catch(error){
    try{fs.rmSync(temporary,{force:true});}catch{}
    throw error;
  }
}
