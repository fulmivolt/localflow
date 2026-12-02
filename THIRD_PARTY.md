# Componenti di terze parti

L'archivio sorgente non include runtime di terze parti, pesi dei modelli o Node.js. Questi componenti restano soggetti alle loro licenze.

| Componente | Provenienza | Licenza / riferimento |
| --- | --- | --- |
| Transformers.js 4.3.2, bundle browser | `@huggingface/transformers` su jsDelivr/npm; versione e SHA-256 in `lib/runtime-files.json` | [Apache-2.0](https://github.com/huggingface/transformers.js/blob/4.3.2/LICENSE) |
| ONNX Runtime Web 1.31.0-dev.20260914-8d85527a0 e 1.24.1 | jsDelivr/npm; runtime browser WebAssembly/WebGPU per Transformers.js e WebAssembly per Parakeet | [MIT](https://github.com/microsoft/onnxruntime/blob/main/LICENSE) |
| parakeet.js 1.4.4 | [ysdede/parakeet.js](https://github.com/ysdede/parakeet.js), jsDelivr/npm | MIT |
| Whisper Tiny ONNX | [onnx-community/whisper-tiny](https://huggingface.co/onnx-community/whisper-tiny) | [Whisper upstream MIT](https://github.com/openai/whisper/blob/main/LICENSE) |
| Whisper Base ONNX | [onnx-community/whisper-base](https://huggingface.co/onnx-community/whisper-base) | Apache-2.0 indicata nel repository di conversione; Whisper upstream MIT |
| Whisper Small e Large v3 Turbo ONNX | [Small](https://huggingface.co/onnx-community/whisper-small), [Turbo](https://huggingface.co/onnx-community/whisper-large-v3-turbo) | Whisper upstream MIT |
| Parakeet TDT v3 0.6B ONNX | [istupakov/parakeet-tdt-0.6b-v3-onnx](https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx) | CC-BY-4.0 |
| Orukeet 0.6B | [oruk/orukeet](https://huggingface.co/oruk/orukeet) | CC-BY-SA-4.0 |
| Cohere Transcribe ONNX | [onnx-community/cohere-transcribe-03-2026-ONNX](https://huggingface.co/onnx-community/cohere-transcribe-03-2026-ONNX) | Apache-2.0 |
| Qwen 3.5 2B e 4B ONNX | [2B](https://huggingface.co/onnx-community/Qwen3.5-2B-ONNX-OPT), [4B](https://huggingface.co/onnx-community/Qwen3.5-4B-ONNX-OPT) | Apache-2.0 |
| Gemma 3 1B e 4B ONNX | [1B](https://huggingface.co/onnx-community/gemma-3-1b-it-ONNX), [4B](https://huggingface.co/onnx-community/gemma-3-4b-it-ONNX) | [Termini Gemma](https://ai.google.dev/gemma/terms) |
| SmolLM2 135M Instruct | [HuggingFaceTB/SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) | Apache-2.0, come indicato nella model card |
| Node.js e SQLite integrato | [Node.js](https://nodejs.org/) | [Licenze Node.js e componenti](https://github.com/nodejs/node/blob/main/LICENSE) |
| node-forge 1.4.4 | [digitalbazaar/forge](https://github.com/digitalbazaar/forge), npm; certificati locali | BSD-3-Clause OR GPL-2.0 |
| qrcode 1.5.4 | [soldair/node-qrcode](https://github.com/soldair/node-qrcode), npm; QR generato sul PC | MIT |

Le dipendenze npm sono fissate nel lockfile e installate soltanto sul PC. `node_modules/` non fa parte del sorgente; in caso di redistribuzione includere anche le licenze dei pacchetti transitivi.

Il setup verifica prima i file originali e poi adatta gli import dei moduli browser per usare esclusivamente percorsi locali. Non include il downloader Hub di parakeet.js. I file ONNX suddivisi vengono scaricati con tutti gli shard della sola quantizzazione selezionata; le componenti visive di Qwen/Gemma non sono installate. L'accesso ai repository pubblici del catalogo non richiede un account; questo non elimina gli obblighi delle rispettive licenze.

Le revisioni esatte dei modelli sono in `lib/models.mjs`. Il programma scarica anche le model card quando disponibili. Prima di ridistribuire runtime o pesi in un pacchetto distinto, includere i testi di licenza e gli avvisi richiesti dai rispettivi componenti.
