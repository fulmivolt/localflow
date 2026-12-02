import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import files from './runtime-files.json' with { type:'json' };

export const RUNTIME_ID='transformers-4.3.2-parakeet-1.4.4-v1';
export const RUNTIME_FILES=files;
export function runtimeReady(root){
  try{return JSON.parse(readFileSync(join(root,'vendor','runtime.json'),'utf8')).id===RUNTIME_ID&&files.every(f=>existsSync(join(root,'vendor',f.name)));}
  catch{return false;}
}
