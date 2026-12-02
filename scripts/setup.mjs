import { mkdir, writeFile, rename, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { RUNTIME_ID, RUNTIME_FILES } from '../lib/runtime.mjs';

const directory = fileURLToPath(new URL('../vendor/', import.meta.url));
// Pinned browser-only artifacts. No npm lifecycle scripts or native binaries.
await mkdir(directory,{recursive:true});
await rm(join(directory,'runtime.json'),{force:true});
for (const {name,url,sha256} of RUNTIME_FILES) {
  console.log(`Download ${name}…`);
  const response = await fetch(url, { signal:AbortSignal.timeout(180000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  let bytes = Buffer.from(await response.arrayBuffer());
  if (createHash('sha256').update(bytes).digest('base64') !== sha256) throw new Error(`Checksum non valido: ${name}`);
  // Browser workers do not use import maps. Rewrite only the pinned module
  // specifiers after checksum verification; every runtime import stays local.
  if(name==='transformers.min.js')bytes=Buffer.from(bytes.toString().replaceAll('"onnxruntime-web/webgpu"','"./ort/ort.webgpu.bundle.min.mjs"').replaceAll('"onnxruntime-common"','"./ort/ort.webgpu.bundle.min.mjs"'));
  if(name==='parakeet/backend.js')bytes=Buffer.from(bytes.toString().replaceAll("'onnxruntime-web'","'./ort/ort.wasm.min.mjs'").replace('`https://cdn.jsdelivr.net/npm/onnxruntime-web@${ver}/dist/`',"'/vendor/parakeet/ort/'"));
  await mkdir(dirname(join(directory,name)),{recursive:true});
  const partial = join(directory,name+'.part');
  await writeFile(partial,bytes); await rm(join(directory,name),{force:true}); await rename(partial,join(directory,name));
}
await writeFile(join(directory,'runtime.json'),JSON.stringify({id:RUNTIME_ID}));
console.log('Runtime JavaScript/WebAssembly verificato. Avvia con npm start. I modelli si installano dalla libreria.');
