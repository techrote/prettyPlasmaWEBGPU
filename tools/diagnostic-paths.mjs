// Refuse a diagnostic report destination that aliases any loaded input.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const resolved=file=>path.resolve(file instanceof URL?fileURLToPath(file):file);
function canonicalTarget(file){
  // New output directories are permitted; resolve their nearest existing
  // ancestor so a symlinked parent cannot hide equality with an input path.
  let candidate=file;const suffix=[];
  for(;;){
    try{return path.join(fs.realpathSync(candidate),...suffix);}
    catch(error){if(error.code!=='ENOENT')throw error;}
    const parent=path.dirname(candidate);if(parent===candidate)throw Error('Cannot resolve diagnostic target');
    suffix.unshift(path.basename(candidate));candidate=parent;
  }
}
export function assertDiagnosticOutput(output,protectedFiles){
  const target=resolved(output),canonical=canonicalTarget(target);
  let destination;
  try{destination=fs.statSync(target);}catch(error){if(error.code!=='ENOENT')throw error;}
  for(const file of protectedFiles){
    const input=resolved(file),real=fs.realpathSync(input),source=fs.statSync(input);
    assert.notEqual(canonical,real,'Diagnostic report must not replace protected input: '+input);
    if(destination)assert.ok(destination.dev!==source.dev||destination.ino!==source.ino,'Diagnostic report and protected input refer to the same file: '+input);
  }
  return target;
}
