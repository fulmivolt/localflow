export function speechOptions(model,language='auto'){
  if(model.requiresLanguage&&language==='auto')throw new Error('Cohere Transcribe richiede la lingua parlata: seleziona Italiano, English o un’altra lingua supportata. Per il rilevamento automatico usa Whisper, Parakeet o Orukeet.');
  if(language!=='auto'&&model.languages&&!model.languages.includes(language))throw new Error('Lingua non supportata dal modello selezionato.');
  if(model.engine==='parakeet')return {};
  if(model.family==='cohere')return {language,max_new_tokens:1024};
  return {task:'transcribe',chunk_length_s:30,stride_length_s:5,...(language==='auto'?{}:{language})};
}

// Transformers.js 4 defaults Whisper to English when language is omitted.
// Detect it from the first decoder step, restricted to language token logits,
// then pass the detected language explicitly to the transcription pipeline.
export async function detectWhisperLanguage(pipe,audio,Tensor){
  const config=pipe.model.generation_config;
  if(!config?.lang_to_id||!Number.isInteger(config.decoder_start_token_id))throw new Error('Il modello non dispone del rilevamento della lingua. Seleziona la lingua parlata nelle impostazioni.');
  let features,ids,output;
  try{
    features=await pipe.processor(audio.subarray(0,30*16000));
    ids=new Tensor('int64',BigInt64Array.of(BigInt(config.decoder_start_token_id)),[1,1]);
    output=await pipe.model({...features,decoder_input_ids:ids});
    const logits=output.logits, vocabulary=logits.dims.at(-1), offset=logits.data.length-vocabulary;
    let best=-Infinity,language;
    for(const [token,id] of Object.entries(config.lang_to_id)){
      const score=logits.data[offset+id];
      if(Number.isInteger(id)&&id>=0&&id<vocabulary&&Number.isFinite(score)&&score>best){best=score;language=token.slice(2,-2);}
    }
    if(!language)throw new Error('Lingua non rilevata. Seleziona la lingua parlata nelle impostazioni.');
    return language;
  }finally{
    const seen=new Set();
    const release=value=>{
      if(!value||typeof value!=='object'||seen.has(value))return;seen.add(value);
      if(value instanceof Tensor)value.dispose();
      else if(!ArrayBuffer.isView(value))for(const child of Object.values(value))release(child);
    };
    release(features);release(ids);release(output);
  }
}
export const textMessages=(text,instruction)=>[
  {role:'system',content:'Follow the requested editing task. Preserve facts. Do not invent details. Keep the language of the input text unless the user explicitly asks for a translation. Return only the final text, without reasoning or commentary.'},
  {role:'user',content:`${instruction}\n\n${text}`},
];
