import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { CATALOG, modelById, selectModelFiles } from '../lib/models.mjs';
import { speechOptions, textMessages, detectWhisperLanguage } from '../public/inference-options.js';
import { runtimeReady, RUNTIME_FILES, RUNTIME_ID } from '../lib/runtime.mjs';
import { startServer } from '../server.mjs';

test('Requested catalog models have pinned local engines, multilingual speech, and complete weight files',()=>{
  assert.equal(new Set(CATALOG.map(m=>m.id)).size,CATALOG.length);
  for(const id of ['parakeet-v3','orukeet','cohere-transcribe','qwen35-2b','qwen35-4b','gemma3-1b','gemma3-4b']){
    const m=modelById(id); assert.match(m.revision,/^[a-f0-9]{40}$/);assert.ok(m.files.length);
    assert.ok(m.engine==='parakeet'||['text-generation','automatic-speech-recognition'].includes(m.task));
    if(m.languages)assert.ok(m.languages.includes('it'));
  }
  assert.ok(modelById('qwen35-4b').files.includes('onnx/decoder_model_merged_q4.onnx_data_1'));
  assert.ok(modelById('orukeet').files.every(f=>f.startsWith(modelById('orukeet').modelPath)));
});
test('Download plans include required external shards and templates but never other quantizations or vision weights',()=>{
  const m=modelById('qwen35-4b');
  const file=(path,size=100)=>({path,size,type:'file'});
  const metadata=['config.json','tokenizer.json','tokenizer_config.json','chat_template.jinja'].map(x=>file(x));
  const tree=[...m.files.map(x=>file(x)),...metadata,file('onnx/vision_encoder_q4.onnx'),file('onnx/decoder_model_merged_fp16.onnx_data'),file('../outside.json')];
  const plan=selectModelFiles(m,tree);
  assert.equal(plan.files.length,m.files.length+metadata.length);
  assert.ok(plan.files.some(f=>f.path==='chat_template.jinja'));
  assert.throws(()=>selectModelFiles(m,tree.filter(f=>!f.path.endsWith('onnx_data_1'))),/mancante/);
  assert.throws(()=>selectModelFiles(m,[...tree,file('config.json')]),/non valido/);
  assert.throws(()=>selectModelFiles(m,tree.map(f=>({...f,size:4_000_000_000}))),/Dimensione/);
  assert.throws(()=>selectModelFiles(m,tree.map(f=>({...f,size:-1}))),/non valido/);
});
test('Transcription preserves source language; Cohere cannot silently default to English',()=>{
  const whisper=modelById('whisper-tiny');
  assert.deepEqual(speechOptions(whisper,'auto'),{task:'transcribe',chunk_length_s:30,stride_length_s:5});
  assert.equal(speechOptions(whisper,'it').language,'it');assert.equal(speechOptions(whisper,'it').task,'transcribe');
  assert.equal(speechOptions(whisper,'en').task,'transcribe');
  assert.throws(()=>speechOptions(modelById('cohere-transcribe'),'auto'),/richiede la lingua/);
  assert.equal(speechOptions(modelById('cohere-transcribe'),'it').language,'it');
  assert.throws(()=>speechOptions(modelById('cohere-transcribe'),'xx'),/non supportata/);
  for(const id of ['parakeet-v3','orukeet'])assert.deepEqual(speechOptions(modelById(id),'auto'),{});
  const messages=textMessages('Questo testo è italiano.','Riassumi.');
  assert.match(messages[0].content,/Keep the language of the input/);assert.ok(messages[1].content.endsWith('Questo testo è italiano.'));
});
test('Old/partial runtimes are not marked ready for the new models',async t=>{
  const root=await mkdtemp(join(tmpdir(),'localflow-runtime-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(join(root,'vendor'));await writeFile(join(root,'vendor','transformers.min.js'),'old');
  assert.equal(runtimeReady(root),false);
  await writeFile(join(root,'vendor','runtime.json'),JSON.stringify({id:RUNTIME_ID}));assert.equal(runtimeReady(root),false);
  for(const f of RUNTIME_FILES){const path=join(root,'vendor',f.name);await mkdir(join(path,'..'),{recursive:true});await writeFile(path,'fixture');}
  assert.equal(runtimeReady(root),true);
});

test('Whisper auto detection selects Italian from language logits, limits audio, and releases tensors',async()=>{
  const disposed=[];
  class Tensor{constructor(type,data,dims){Object.assign(this,{type,data,dims});}dispose(){disposed.push(this);}}
  const features=new Tensor('float32',new Float32Array(2),[1,2]);
  const values=new Float32Array(16);values[2]=20;values[10]=5;values[12]=7;values[15]=999;
  const logits=new Tensor('float32',values,[1,2,8]),cache=new Tensor('float32',new Float32Array(1),[1]);
  const model=async input=>{
    assert.deepEqual(input.decoder_input_ids.data,BigInt64Array.of(1n));
    return {logits,past_key_values:{cache,alias:cache}};
  };
  model.generation_config={decoder_start_token_id:1,lang_to_id:{'<|en|>':2,'<|it|>':4}};
  const pipe={model,processor:async audio=>{assert.equal(audio.length,480000);return {input_features:features};}};
  assert.equal(await detectWhisperLanguage(pipe,new Float32Array(16000*60),Tensor),'it');
  assert.equal(disposed.length,4);assert.equal(new Set(disposed).size,4);
});

test('Whisper auto detection never silently substitutes English when detection is unavailable',async()=>{
  await assert.rejects(()=>detectWhisperLanguage({model:{}},new Float32Array(),class {}),/Seleziona la lingua/);
  let released=0;
  class Tensor{constructor(){}dispose(){released++;}}
  const model=async()=>{throw Error('Decoder unavailable');};model.generation_config={decoder_start_token_id:1,lang_to_id:{'<|it|>':2}};
  await assert.rejects(()=>detectWhisperLanguage({model,processor:async()=>({input_features:new Tensor()})},new Float32Array(16000),Tensor),/Decoder unavailable/);
  assert.equal(released,2);
});
test('Summary selection persists separately and desktop serves model shards and chat templates',async t=>{
  const root=await mkdtemp(join(tmpdir(),'localflow-catalog-'));
  const instance=await startServer({dataDir:root,port:0});
  t.after(async()=>{await new Promise(r=>instance.server.close(r));await rm(root,{recursive:true,force:true});});
  const api=async(path,body)=>{
    const r=await fetch(instance.origin+'/api/'+path,{method:body?'POST':'GET',headers:{'X-LocalFlow-Token':instance.token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    return {status:r.status,data:await r.json()};
  };
  const initial=(await api('state')).data.settings;
  assert.equal((await api('settings',{settings:{...initial,selectedTextModel:'gemma3-4b',processingProvider:'local'}})).status,200);
  const saved=(await api('state')).data.settings;
  assert.equal(saved.selectedTextModel,'gemma3-4b');assert.equal(saved.selectedModel,initial.selectedModel);
  assert.equal((await api('settings',{settings:{...saved,selectedTextModel:'whisper-tiny'}})).status,400);
  assert.equal((await api('settings',{settings:{...saved,selectedModel:'qwen35-2b'}})).status,400);
  const dir=join(root,'models','onnx-community','fixture');await mkdir(join(dir,'onnx'),{recursive:true});
  for(const path of ['onnx/model_q4.onnx_data','onnx/model_q4.onnx_data_1','chat_template.jinja']){
    await writeFile(join(dir,path),'fixture');const r=await fetch(instance.origin+'/models/onnx-community/fixture/'+path);
    assert.equal(r.status,200);assert.equal(await r.text(),'fixture');
  }
  await writeFile(join(root,'models','secret.key'),'private');
  assert.equal((await fetch(instance.origin+'/models/secret.key')).status,404);
});
