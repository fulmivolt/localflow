import { speechOptions, textMessages, detectWhisperLanguage } from './inference-options.js';
let transformer;
let current;
let pipe;
let busy=false;
self.onmessage=async({data})=>{
  if(busy){self.postMessage({type:'error',message:'Inferenza già in corso.'});return;}
  busy=true;
  try{
    const options=data.model.category==='speech'&&!data.preload?speechOptions(data.model,data.language):null;
    if(!transformer&&data.model.engine!=='parakeet'){
      transformer=await import('/vendor/transformers.min.js');
      transformer.env.allowRemoteModels=false;
      transformer.env.allowLocalModels=true;
      transformer.env.localModelPath='/models/';
      transformer.env.useBrowserCache=false;
      transformer.env.backends.onnx.wasm.wasmPaths='/vendor/ort/';
      transformer.env.backends.onnx.wasm.numThreads=1;
    }
    if(current!==data.model.id){
      if(pipe)await pipe.dispose();pipe=null;current=null;
      self.postMessage({type:'status',message:'Caricamento del modello locale…'});
      if(data.model.engine==='parakeet'){
        const {ParakeetModel}=await import('/vendor/parakeet/parakeet.js');
        const base=`/models/${data.model.repo}/${data.model.modelPath}`;
        pipe=await ParakeetModel.fromUrls({encoderUrl:base+'encoder-model.int8.onnx',decoderUrl:base+'decoder_joint-model.int8.onnx',tokenizerUrl:base+'vocab.txt',preprocessorUrl:base+'nemo128.onnx',backend:'wasm',preprocessorBackend:'onnx',wasmPaths:'/vendor/parakeet/ort/',cpuThreads:1,nMels:128});
        pipe.dispose=async()=>{await pipe.encoderSession.release();await pipe.joinerSession.release();await pipe.preprocessor.session?.release();};
      }else{
        if(data.model.device==='webgpu'&&(!navigator.gpu||!await navigator.gpu.requestAdapter()))throw new Error('Questo modello richiede WebGPU sul PC. Usa un browser compatibile oppure scegli Whisper, Parakeet, Orukeet o Gemma 3 1B.');
        pipe=await transformer.pipeline(data.model.task,data.model.repo,{device:data.model.device||'wasm',dtype:data.model.dtype});
      }
      current=data.model.id;
    }
    if(data.preload){self.postMessage({type:'result',text:''});return;}
    self.postMessage({type:'status',message:data.model.category==='speech'?'Trascrizione sul dispositivo…':'Elaborazione locale…'});
    let text;
    if(data.model.category==='speech'){
      if(data.model.engine!=='parakeet'&&data.model.family!=='cohere'&&(!data.language||data.language==='auto')){
        options.language=await detectWhisperLanguage(pipe,data.audio,transformer.Tensor);
      }
      const result=data.model.engine==='parakeet'?await pipe.transcribeLongAudio(data.audio,16000,{chunkLengthS:30,returnTimestamps:false}):await pipe(data.audio,options);text=result.text;
    }else{
      const messages=textMessages(data.text,data.instruction);
      const result=await pipe(messages,{max_new_tokens:512,do_sample:false,return_full_text:false,tokenizer_encode_kwargs:{enable_thinking:false}});
      const generated=result[0].generated_text;
      text=typeof generated==='string'?generated:generated.at(-1).content;
    }
    self.postMessage({type:'result',text:text.trim()});
  }catch(e){self.postMessage({type:'error',message:e.message});}
  finally{busy=false;}
};
