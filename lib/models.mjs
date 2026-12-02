import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, open, rename, rm, readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';

const whisperFiles=['onnx/encoder_model_quantized.onnx','onnx/decoder_model_merged_quantized.onnx'];
const splitFiles=(name,parts=1)=>[`onnx/${name}.onnx`,...Array.from({length:parts},(_,i)=>`onnx/${name}.onnx_data${i?'_'+i:''}`)];
const multilingual=['bg','hr','cs','da','nl','en','et','fi','fr','de','el','hu','it','lv','lt','mt','pl','pt','ro','sk','sl','es','sv','ru','uk'];
const tdtFiles=['encoder-model.int8.onnx','decoder_joint-model.int8.onnx','nemo128.onnx','vocab.txt'];

export const CATALOG = [
  { id:'whisper-tiny', name:'Whisper Tiny', repo:'onnx-community/whisper-tiny', revision:'ff4177021cc41f7db950912b73ea4fdf7d01d8e7', task:'automatic-speech-recognition', dtype:'q8', category:'speech', size:'~45 MB', ram:'~500 MB', license:'MIT (Whisper)', description:'Rapido e multilingue. Il punto di partenza consigliato.' },
  { id:'whisper-base', name:'Whisper Base', repo:'onnx-community/whisper-base', revision:'27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c', task:'automatic-speech-recognition', dtype:'q8', category:'speech', size:'~80 MB', ram:'~800 MB', license:'Apache-2.0 (repository)', description:'Più accurato, con un consumo di memoria maggiore.' },
  { id:'smollm2', name:'SmolLM2 135M', repo:'HuggingFaceTB/SmolLM2-135M-Instruct', revision:'12fd25f77366fa6b3b4b768ec3050bf629380bac', task:'text-generation', dtype:'q4', category:'text', size:'~186 MB', ram:'~600 MB', license:'Apache-2.0', description:'Modello di testo leggero, soprattutto inglese. Qualità limitata: rivedi il risultato.' },
  { id:'whisper-small', name:'OpenAI Whisper Small', repo:'onnx-community/whisper-small', revision:'36050c46d777d46dc4b5f43f6d90574fc38f8732', task:'automatic-speech-recognition', dtype:'q8', category:'speech', size:'~250 MB', ram:'~1,5 GB', license:'MIT (Whisper)', description:'Whisper multilingue locale. Trascrive nella lingua parlata, senza tradurre.' },
  { id:'whisper-turbo', name:'OpenAI Whisper Large v3 Turbo', repo:'onnx-community/whisper-large-v3-turbo', revision:'360ebcde2559d60bb474678be3c1de9ef347d01a', task:'automatic-speech-recognition', dtype:'q8', category:'speech', size:'~1,1 GB', ram:'~4 GB', maxDownloadBytes:1_300_000_000, license:'MIT (Whisper)', description:'Whisper più grande, multilingue e completamente locale. Richiede più memoria sul PC.' },
  { id:'parakeet-v3', name:'NVIDIA Parakeet TDT v3 · 0.6B', repo:'istupakov/parakeet-tdt-0.6b-v3-onnx', revision:'8f23f0c03c8761650bdb5b40aaf3e40d2c15f1ce', engine:'parakeet', modelPath:'', files:tdtFiles, category:'speech', languages:multilingual, size:'~671 MB', ram:'~2 GB', license:'CC-BY-4.0', description:'25 lingue, italiano incluso. Riconoscimento della lingua automatico; esecuzione sul PC.' },
  { id:'orukeet', name:'Orukeet · 0.6B', repo:'oruk/orukeet', revision:'1fb87865d4f49b9b8b805e8c70d38200a229a07d', engine:'parakeet', modelPath:'onnx/combined-v0.1.0-int8/', files:tdtFiles.map(f=>'onnx/combined-v0.1.0-int8/'+f), category:'speech', languages:multilingual, size:'~672 MB', ram:'~2 GB', license:'CC-BY-SA-4.0', description:'Modello multilingue basato su Parakeet, con supporto italiano. Solo inferenza locale.' },
  { id:'cohere-transcribe', name:'Cohere Transcribe · 2B', repo:'onnx-community/cohere-transcribe-03-2026-ONNX', revision:'31b1c6211c9000d76b077ddd23b74c9090badeba', task:'automatic-speech-recognition', family:'cohere', dtype:'q4', device:'webgpu', files:[...splitFiles('encoder_model_q4'),...splitFiles('decoder_model_merged_q4')], category:'speech', languages:['en','fr','de','es','it','pt','nl','pl','el','ar','ja','zh','vi','ko'], requiresLanguage:true, size:'~2,13 GB', ram:'~6 GB', maxDownloadBytes:2_400_000_000, license:'Apache-2.0', description:'14 lingue, italiano incluso. Seleziona la lingua parlata; richiede WebGPU sul PC. Nessuna API Cohere.' },
  { id:'qwen35-2b', name:'Qwen 3.5 · 2B', repo:'onnx-community/Qwen3.5-2B-ONNX-OPT', revision:'ed446636739bf426e73c5a00714fd8e010d36c21', task:'text-generation', dtype:'q4', device:'webgpu', files:[...splitFiles('decoder_model_merged_q4'),...splitFiles('embed_tokens_q4')], category:'text', size:'~1,6 GB', ram:'~4 GB', maxDownloadBytes:2_000_000_000, license:'Apache-2.0', description:'Riassunti e riscrittura multilingue sul PC. Solo componente testuale; richiede WebGPU.' },
  { id:'qwen35-4b', name:'Qwen 3.5 · 4B', repo:'onnx-community/Qwen3.5-4B-ONNX-OPT', revision:'bb072268d0912bdc5cf4f41c8c6f53a03fd68624', task:'text-generation', dtype:'q4', device:'webgpu', files:[...splitFiles('decoder_model_merged_q4',2),...splitFiles('embed_tokens_q4')], category:'text', size:'~3,13 GB', ram:'~8 GB', maxDownloadBytes:3_500_000_000, license:'Apache-2.0', description:'Riassunti multilingue con un modello più grande. Richiede WebGPU e memoria disponibile sul PC.' },
  { id:'gemma3-1b', name:'Gemma 3 · 1B', repo:'onnx-community/gemma-3-1b-it-ONNX', revision:'a58439f40017d3b99c7d378ff525e54e0ba08ebf', task:'text-generation', dtype:'q4', files:splitFiles('model_q4'), category:'text', size:'~880 MB', ram:'~3 GB', maxDownloadBytes:1_100_000_000, license:'Gemma', licenseUrl:'https://ai.google.dev/gemma/terms', description:'Riassunti e riscrittura locale. Pesi soggetti ai termini Gemma; nessuna API Google.' },
  { id:'gemma3-4b', name:'Gemma 3 · 4B', repo:'onnx-community/gemma-3-4b-it-ONNX', revision:'944e625cdc227b1f1c41db1ae6bba655cda90104', task:'text-generation', dtype:'q4', device:'webgpu', files:[...splitFiles('decoder_model_merged_q4',2),...splitFiles('embed_tokens_q4')], category:'text', size:'~3,21 GB', ram:'~8 GB', maxDownloadBytes:3_500_000_000, license:'Gemma', licenseUrl:'https://ai.google.dev/gemma/terms', description:'Riassunti multilingue; viene installata solo la componente testuale. Richiede WebGPU sul PC e termini Gemma.' },
];
export const modelDir = (root, model) => join(root, 'models', model.repo);
export function modelById(id) { const m = CATALOG.find(x => x.id === id); if (!m) throw new Error('Modello sconosciuto.'); return m; }
export const installed = (root, m) => existsSync(join(modelDir(root, m), 'installed.json'));

export async function verifyFile(path, expected, size) {
  const h = createHash(expected.algorithm);
  if (expected.algorithm === 'sha1') h.update(`blob ${size}\0`);
  let total = 0;
  for await (const chunk of createReadStream(path)) { total += chunk.length; h.update(chunk); }
  return total === size && h.digest('hex') === expected.value;
}

const safePath=path=>typeof path==='string'&&/^[\w.-]+(?:\/[\w.-]+)*$/.test(path)&&!path.split('/').some(p=>p==='.'||p==='..');
export function selectModelFiles(model,tree){
  if(!Array.isArray(tree))throw new Error('Catalogo remoto non valido.');
  const weights=model.files||(model.category==='speech'?whisperFiles:['onnx/model_q4.onnx']);
  const metadata=/^[\w.-]+\.(json|txt|md|jinja)$/;
  const files=tree.filter(f=>f.type==='file'&&(weights.includes(f.path)||(model.engine!=='parakeet'&&metadata.test(f.path))));
  const required=model.engine==='parakeet'?weights:[...weights,'config.json','tokenizer.json','tokenizer_config.json'];
  for (const path of required) {
    if (!files.some(f => f.path === path)) throw new Error(`File richiesto mancante: ${path}`);
  }
  const total = files.reduce((n, f) => n + f.size, 0);
  if(files.some(f=>!safePath(f.path)||!Number.isSafeInteger(f.size)||f.size<1)||new Set(files.map(f=>f.path)).size!==files.length)throw new Error('File del catalogo non valido.');
  if (total > (model.maxDownloadBytes||800_000_000)) throw new Error('Dimensione inattesa del modello: installazione interrotta.');
  return {files,total};
}

export async function downloadModel(root, model, progress, signal) {
  const response = await fetch(`https://huggingface.co/api/models/${model.repo}/tree/${model.revision}?recursive=true&limit=1000`, { signal });
  if (!response.ok) throw new Error(`Catalogo remoto non disponibile (${response.status}).`);
  const {files,total}=selectModelFiles(model,await response.json());
  let completed = 0;
  const manifest = [];
  const directory = modelDir(root, model);
  await mkdir(directory, { recursive: true });
  for (const file of files) {
    signal.throwIfAborted();
    const target = join(directory, file.path);
    const expected = { algorithm: file.lfs ? 'sha256' : 'sha1', value: file.lfs?.oid || file.oid };
    if (!expected.value) throw new Error('Checksum remoto mancante.');
    if (existsSync(target) && await verifyFile(target, expected, file.size)) {
      completed += file.size; manifest.push({ path:file.path, expected, size:file.size }); continue;
    }
    await mkdir(dirname(target), { recursive: true });
    const partial = target + '.part';
    try {
      const download = await fetch(`https://huggingface.co/${model.repo}/resolve/${model.revision}/${file.path}`, { signal });
      if (!download.ok) throw new Error(`Download ${file.path}: HTTP ${download.status}`);
      const handle = await open(partial, 'w');
      let received = 0;
      try {
        for await (const chunk of download.body) {
          signal.throwIfAborted(); received += chunk.length;
          if (received > file.size) throw new Error('Dimensione del file inattesa.');
          await handle.writeFile(chunk);
          progress({ file:file.path, received:completed + received, total });
        }
      } finally { await handle.close(); }
      if (!await verifyFile(partial, expected, file.size)) throw new Error(`Verifica integrità fallita: ${file.path}`);
      await rm(target, { force: true });
      await rename(partial, target);
      completed += file.size;
      manifest.push({ path:file.path, expected, size:file.size });
    } finally { await rm(partial, { force: true }); }
  }
  await writeFile(join(directory,'installed.json'), JSON.stringify({ revision:model.revision, files:manifest }));
  progress({ file:'Verificato', received:total, total });
}

export async function verifyModel(root, model) {
  const directory = modelDir(root,model);
  const manifest = JSON.parse(await readFile(join(directory,'installed.json'),'utf8'));
  for (const f of manifest.files) {
    if (!safePath(f.path) || !await verifyFile(join(directory,f.path),f.expected,f.size)) throw new Error('Modello danneggiato. Reinstalla il modello.');
  }
  return true;
}
