# Verifica della versione 0.2.0

## Catalogo esteso e lingua originale — 2 dicembre 2026

- Catalogo di 7 modelli vocali e 5 modelli di testo. Verificati sui repository pubblici i file richiesti, le revisioni fissate e le dimensioni dei download, inclusi gli shard esterni ONNX. Nessun peso nuovo scaricato durante questa estensione.
- Runtime aggiornato con `npm run setup`: 13 artefatti browser JavaScript/WebAssembly, impronte SHA-256 verificate. Nessuna nuova dipendenza nativa. Il runtime precedente viene riconosciuto come da aggiornare; i modelli già installati sono riutilizzati.
- **31 test automatici**, inclusi tutti i 23 precedenti: catalogo, selezione dei file e shard, lingua originale, rilevamento Whisper, selezione separata del modello di testo, migrazione delle impostazioni, runtime incompleto, endpoint statici e blocco mobile di Cohere senza lingua.
- Chrome PC: cataloghi Trascrizione / Riassunti e riscrittura e selettore separato nelle impostazioni verificati attraverso interfaccia e screenshot. Il worker browser ha precaricato Whisper Base con il runtime nuovo: “Modello vocale pronto sul PC”. Accesso telefono lasciato spento; scheda e server di verifica chiusi al termine.
- Inferenza reale WebAssembly con Whisper Base già installato, eseguita in un harness Node del bundle browser e servendo i modelli da loopback; richieste esterne del runtime bloccate. Campione inglese `jfk.wav` di [whisper.cpp](https://github.com/ggml-org/whisper.cpp/tree/master/samples): rilevamento `en` e trascrizione inglese. Campione italiano sintetico `000019.wav` di [committa/serena-synthetic-it-27h](https://huggingface.co/datasets/committa/serena-synthetic-it-27h): rilevamento `it`, risultato italiano «Il logopedista ha incoraggiato il paziente a svolgere esercizi vocali regolari per migliorare la propria voce.» Audio scaricato prima della prova soltanto in memoria; nessun campione o testo di prova aggiunto alla cronologia.
- Il runtime Whisper 4.3.2 omette ancora il rilevamento automatico e usa inglese se non specificato. LocalFlow esegue quindi un passo decoder locale sui primi 30 secondi, sceglie il token lingua con punteggio più alto e passa esplicitamente la lingua con `task: transcribe`. Il test verifica selezione italiana, esclusione dei token non linguistici e rilascio dei tensori. Se il rilevamento non è disponibile, richiede la lingua invece di assumere inglese.

**Limiti:** i nuovi pesi Parakeet, Orukeet, Cohere, Whisper Small/Turbo, Qwen e Gemma non sono stati tutti scaricati ed eseguiti. La verifica del catalogo e delle API non è una misura di qualità, memoria o velocità su questi modelli. Occorre provarli su hardware PC compatibile, in particolare quelli WebGPU. Le prove vocali nuove verificano il motore WASM e il ricampionamento; non sono prove di registrazione su telefoni fisici. Il rilevamento dei primi 30 secondi può sbagliare su silenzio, clip brevi o audio con più lingue: in questi casi selezionare esplicitamente la lingua.

Prova manuale aggiuntiva: installare un modello per volta, selezionarlo nel relativo catalogo, trascrivere una frase italiana e una inglese, verificare un riassunto italiano nel Blocco note e ripetere con Internet disconnesso. Per Cohere verificare il blocco “Automatica” sia su desktop sia su telefono. Per i modelli WebGPU verificare anche il messaggio su PC/browser senza GPU compatibile.

## Correzione apertura QR da app esterna

Il filtro Fetch Metadata rifiutava anche la navigazione iniziale `GET /` con `Sec-Fetch-Site: cross-site`, compatibile con l'apertura da un lettore QR o link esterno. Il test di regressione riproduceva HTTP 403 prima della correzione. Ora la sola navigazione principale (`navigate` / `document`) può aprire la pagina pubblica, senza creare sessioni o consumare il QR. Host e sottorete sono sempre verificati; API, pairing POST, iframe e risorse richieste da origini esterne mantengono i controlli precedenti.

Suite aggiornata: **23 test passati**. Sono coperti anche origine esterna/null sulla navigazione, pairing successivo same-origin e tentativi di estendere l'eccezione alle API. Questa verifica riproduce le intestazioni della richiesta; la nuova scansione sul telefono dell'utente resta da confermare. Per caricare la correzione occorre riavviare Node, ricaricare il desktop e generare un nuovo QR.

## Estensione PC host + telefono — 2 dicembre 2026

Ambiente di verifica: Windows, Node.js 24.19.0, Chrome sul PC.

- **21 test automatici passati**, inclusi tutti i 7 test precedenti. Copertura: QR monouso/scadenza/rigenerazione, sessioni e IP, isolamento delle API desktop, MIME/firme/dimensione, validazione della durata, coda FIFO, cancellazione e rigetto dei risultati tardivi, revoca/SSE, perdita del motore PC, CA persistente, SAN e verifica TLS reale, listener su IP LAN effettivo, cronologia disabilitata e nessun file audio scritto.
- `npm ci --ignore-scripts`: dipendenze JavaScript pure fissate nel lockfile. Audit npm dell'installazione: nessuna vulnerabilità segnalata al momento della prova.
- Runtime e Whisper Tiny scaricati e verificati sul PC, nelle directory ignorate da Git. Nessun modello o runtime esposto dal listener mobile.
- Pagina **Telefono** aperta in Chrome: Whisper precaricato, selezione IP LAN, stato pronto, URL HTTPS, QR visibile con timer e istruzioni certificato verificati attraverso interfaccia e screenshot.
- **Percorso reale completo** con client HTTPS Node che simula un telefono: pairing monouso, cookie separato, upload in memoria del campione pubblico `jfk.wav` di whisper.cpp, decodifica e ricampionamento nella scheda PC, inferenza Whisper WebAssembly reale, risultato restituito al client: «And so my fellow Americans ask not what your country can do for you, ask what you can do for your country.» Nessuna chiamata a provider cloud.
- **Due client HTTPS contemporanei**: osservata posizione 2 in coda; cancellata una trascrizione attiva; il lavoro successivo è stato completato dal worker PC. Osservati via SSE reale gli stati `idle`, `queued`, `validating`, `transcribing`, `cancelled`. Tutte le sessioni di prova revocate e listener LAN arrestato al termine.
- TLS verificato con la CA specifica del progetto, senza disabilitare la validazione dei certificati e senza installare CA nell'archivio di sistema per i test. Campione audio scaricato in memoria, non distribuito nel repository.

Limiti della verifica: non sono stati usati telefoni Android/iPhone fisici; registrazione MediaRecorder, permessi microfono, installazione/fiducia della CA e condivisione di sistema richiedono una prova sui dispositivi reali. Non è stata registrata una sessione di 50 minuti né misurato il consumo RAM al limite. I test di protocollo e inferenza non equivalgono a queste prove. La matrice CI Windows/macOS/Linux è configurata ma non è stata eseguita su GitHub in questa sessione. Il motore richiede esplicitamente che il browser PC rimanga aperto; non è un servizio di inferenza headless Node.

### Prova manuale ripetibile su telefono

1. Installa runtime/Whisper sul PC, avvia LocalFlow e lascia aperta la sua scheda. Trasferisci e considera attendibile la sola CA pubblica sul telefono seguendo README.
2. Con entrambi nella stessa LAN, avvia l'accesso, scansiona il QR e associa. Verifica che il medesimo QR non possa associare un secondo dispositivo e che un codice non usato scada in 5 minuti.
3. Registra una breve frase italiana e una inglese, controllando livello, durata, arresto del microfono, risultato, copia e condivisione. Ripeti con file WAV/MP3 e con un file corrotto o maggiore di 30 MB.
4. Associa un secondo telefono; invia da entrambi. Verifica posizione in coda, annullamento del primo e completamento del secondo. Disconnetti un telefono e controlla che perda immediatamente l'accesso.
5. Interrompi Wi-Fi, chiudi la scheda PC e arresta il server in prove distinte: verifica messaggi e ripristino. Disabilita la cronologia sul desktop e verifica che il risultato successivo non vi compaia.
6. Controlla separatamente durata massima, comportamento al blocco schermo e codec su Safari iPhone/Chrome Android. Rimuovi il certificato di prova dal telefono a fine test.

## Verifica precedente della modalità desktop

Data: 26 novembre 2026. Ambiente: Windows, Node.js 24.19.0, browser Chromium integrato.

## Verificato

- 7 test automatici passati: elaborazione Unicode, snippet, pulizia, estrazione della risposta OpenAI, ricampionamento audio, controllo di integrità e integrazione del server locale.
- Server su `127.0.0.1:4318`, interfaccia caricata e controllata visivamente.
- Setup del runtime browser completato con i tre hash SHA-256 fissati corrispondenti.
- Whisper Tiny installato dall'interfaccia: circa 45.2 MB, file verificati.
- Importazione del campione pubblico `jfk.wav` di whisper.cpp e trascrizione effettiva nel browser: «And so my fellow Americans ask not what your country can do for you, ask what you can do for your country.» Tempo mostrato dall'app: circa 4.1 secondi su questa macchina. Il tempo non è un benchmark riproducibile su altri computer.
- SmolLM2 135M installato e verificato (circa 185.5 MB), inferenza locale eseguita senza errori del runtime. **La qualità delle riscritture provate è insufficiente**: con un'istruzione italiana ha ripreso parte dell'istruzione; con un'istruzione inglese ha lasciato un errore grammaticale. Rimane un'opzione sperimentale, non il provider predefinito.
- Ripristinato il provider predefinito «Solo regole locali». Nessuna chiave reale è stata inserita.

## Non verificato dal vivo

- Registrazione della voce dell'utente dal microfono; il percorso di inferenza è stato provato con importazione audio.
- Whisper Base e prestazioni su computer differenti.
- Chiamate reali alle API OpenAI/Anthropic: richiedono una chiave dell'utente e disponibilità del modello nell'account. Il parsing OpenAI è coperto da test; questo non equivale a una chiamata reale.
- Compatibilità completa con browser diversi, Linux e macOS. Il workflow GitHub è incluso, ma non è stato eseguito su GitHub finché il repository non viene pubblicato.
- Nessuna certificazione antivirus o audit di sicurezza indipendente. La nuova app non genera o distribuisce un eseguibile Windows e non modifica le protezioni del sistema.

L'archivio sorgente esclude database, registrazioni, modelli scaricati, runtime scaricato, chiavi e il vecchio prototipo Tauri. Il campione audio usato per la prova non viene distribuito.
