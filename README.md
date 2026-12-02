# LocalFlow

Dettatura vocale open source, eseguita sul tuo computer dal codice sorgente. Modalità **PC host + telefono client tramite QR**, completamente locale: Whisper e tutti i modelli rimangono sul PC; il telefono registra e mostra il testo. Nessun cloud, account, API key, costo di servizio o download di modelli sul telefono. La modalità desktop mantiene separatamente il supporto facoltativo alle API OpenAI e Anthropic (Claude).

**Nessun `.exe` dell'app, installer, Rust o compilazione nativa.** L'interfaccia si apre nel browser; un piccolo server Node.js conserva i dati sul dispositivo. Node.js e il browser sono prerequisiti installati separatamente: anche un'app eseguita da sorgente richiede un ambiente di esecuzione.

## Avvio da GitHub o dal pacchetto sorgente

1. Installa **Node.js 24 LTS** dal [sito ufficiale](https://nodejs.org/), se non è già presente. Usa una versione aggiornata di Chrome o Edge.
2. Su GitHub scegli **Code → Download ZIP**, poi estrai la cartella. In alternativa estrai l'archivio sorgente di LocalFlow. Non eseguirlo dentro lo ZIP.
3. Apri un terminale nella cartella contenente `package.json` ed esegui:

   ```sh
   npm ci --ignore-scripts
   npm run setup
   npm start
   ```

4. Apri **http://127.0.0.1:4318**. In **Modelli AI**, installa **Whisper Tiny**. Poi torna a **Dettatura** e premi il microfono. Consenti l'accesso al microfono quando il browser lo richiede.

Su Windows, se PowerShell blocca `npm.ps1`, usa `npm.cmd ci --ignore-scripts`, `npm.cmd run setup` e `npm.cmd start`: non occorre cambiare la politica degli script. Le dipendenze npm per QR e certificati sono JavaScript, senza compilazione o dipendenze native. Sono necessarie solo sul PC.

Il setup scarica circa 40 MB di JavaScript e WebAssembly, verifica le impronte fissate in `lib/runtime-files.json` e li conserva in `vendor/`. Whisper Tiny richiede circa 45 MB aggiuntivi. Internet serve per questi download iniziali; dopo, con **Regole locali** o un modello locale, la dettatura funziona offline. Tieni il terminale aperto e usa **Ctrl+C** per arrestare il server. Chiudere la scheda non arresta il server.

**Aggiornamento da una versione precedente:** arresta LocalFlow, esegui nuovamente `npm run setup`, riavvia con `npm start` e ricarica la scheda. Il nuovo runtime è necessario per i modelli aggiunti. I modelli già installati rimangono sul PC; il setup non scarica pesi e non modifica la cronologia.

## Funzioni

- Registrazione desktop dal microfono scelto, fino a 2 minuti; avvio/arresto anche con `Ctrl+Shift+Spazio` mentre la pagina è attiva.
- Importazione desktop di file audio supportati dal browser, fino a 30 MB e 2 minuti; il percorso telefono supporta 50 minuti.
- Catalogo di trascrizione locale: Whisper Tiny, Base, Small e Large v3 Turbo; NVIDIA Parakeet TDT v3, Orukeet e Cohere Transcribe.
- Dizionario di sostituzioni con confini di parola e importazione/esportazione JSON.
- Snippet richiamabili pronunciando l'intera frase di attivazione.
- Pulizia conservativa degli intercalari, senza inviare testo online.
- Cronologia locale modificabile e disattivabile; ricerca ed esportazione delle ultime 250 voci visualizzate.
- Blocco note con salvataggio, esportazione, riscrittura e annullamento dell'ultima riscrittura.
- Riassunti e riscrittura locali con Qwen 3.5 2B/4B, Gemma 3 1B/4B e SmolLM2 135M; OpenAI e Claude facoltativi, solo per le azioni AI del Blocco note, con la propria chiave API.
- Download esplicito, annullamento, controllo dell'integrità ed eliminazione dei modelli.
- Accesso telefono opzionale HTTPS su LAN: QR monouso valido 5 minuti, sessioni revocabili, coda locale, audio fino a 50 minuti / 30 MB e interfaccia mobile italiano/inglese.

## Catalogo locale e lingua della trascrizione

In **Modelli AI** ci sono due cataloghi. Premi **Installa** per scaricare sul PC soltanto i modelli che vuoi usare; non occorre installarli tutti. **Usa per trascrizione** sceglie il motore vocale. **Usa per riassunti** sceglie separatamente il modello di testo e attiva il provider locale: nel **Blocco note**, scegli Riassumi e premi **Applica AI**. Puoi cambiare il modello di testo anche nelle impostazioni.

| Trascrizione | Download indicativo | Esecuzione sul PC | Lingua |
| --- | --- | --- | --- |
| OpenAI Whisper Tiny / Base / Small / Large v3 Turbo | 45 MB / 80 MB / 250 MB / 1,1 GB | WebAssembly | Rilevamento automatico oppure lingua selezionata |
| NVIDIA Parakeet TDT v3 0.6B | 671 MB | WebAssembly | Automatica, 25 lingue incluso italiano |
| Orukeet 0.6B | 672 MB | WebAssembly | Automatica, 25 lingue incluso italiano |
| Cohere Transcribe 2B | 2,13 GB | WebGPU | 14 lingue; selezione esplicita obbligatoria |

Whisper è il modello open source eseguito localmente: **non usa le API OpenAI**. Anche Cohere Transcribe usa pesi locali, senza API Cohere o account. Parakeet e Orukeet riconoscono automaticamente la lingua, anche quando la selezione dell'interfaccia è esplicita. Cohere non dispone del rilevamento automatico: scegli **Italiano** per una registrazione italiana e **English** per una inglese, anche sul telefono. L'app blocca l'invio con “Automatica” quando Cohere è selezionato.

**La dettatura trascrive nella lingua parlata, senza traduzione automatica.** Whisper usa sempre il task `transcribe`. Restano attive le eventuali regole locali, il dizionario e gli snippet configurati; nessun modello generativo o provider cloud riscrive automaticamente la dettatura. Riassunti, riscritture e traduzioni richiedono un'azione esplicita nel Blocco note.

| Riassunti e riscrittura | Download indicativo | Esecuzione sul PC |
| --- | --- | --- |
| SmolLM2 135M | 186 MB | WebAssembly; qualità limitata, soprattutto inglese |
| Qwen 3.5 2B / 4B | 1,6 GB / 3,13 GB | WebGPU |
| Gemma 3 1B / 4B | 880 MB / 3,21 GB | WebAssembly / WebGPU |

Per Qwen e Gemma 4B viene scaricata solo la componente testuale, senza encoder visivo. Le schede riportano licenze e memoria indicativa; Gemma è soggetto ai [termini Gemma](https://ai.google.dev/gemma/terms). WebGPU richiede un browser e una GPU compatibili **sul PC**. Se manca, scegli un modello WebAssembly; il telefono non esegue mai inferenza. Dimensioni e RAM sono indicative: i modelli grandi possono richiedere diversi GB aggiuntivi durante caricamento e generazione. I nuovi modelli sono integrati nel catalogo, ma non sono stati tutti scaricati ed eseguiti su hardware reale; vedi `VALIDATION.md`.

Revisioni, file ONNX e relativi shard sono fissati nel catalogo. Il download verifica dimensione e checksum; l'inferenza carica soltanto file installati dal server locale, con i download remoti del runtime disabilitati. Nessun peso è incluso nel repository.

## PC host + telefono client tramite QR

Il PC può usare Windows, macOS o Linux con Node.js 24 e un browser aggiornato (Chrome/Edge consigliati per il motore PC). Android e iPhone usano soltanto il browser: nessuna app, GPU, modello, account o chiave API sul telefono. Internet serve **solo sul PC** per installare inizialmente dipendenze, runtime e modelli; con questi già installati, il flusso telefono funziona senza Internet e non ha costi di API.

1. Avvia `npm start` sul PC e apri `http://127.0.0.1:4318`. Installa/seleziona un modello vocale in **Modelli AI** se necessario. La scheda carica il modello già installato senza avviare download automatici.
2. Collega telefono e PC alla stessa rete Wi-Fi (il PC può anche essere collegato via Ethernet alla stessa sottorete). Apri **Telefono** nella barra laterale.
3. Al primo uso, trasferisci e considera attendibile il certificato pubblico come descritto sotto.
4. Seleziona l'interfaccia Wi-Fi/LAN corretta e premi **Avvia accesso telefono**. L'indirizzo mostrato sarà per esempio `https://192.168.1.25:4319`. La porta desktop resta `4318` su loopback; HTTPS telefono usa una porta distinta, `4319`.
5. Scansiona il QR, assegna un nome al dispositivo e premi **Associa**. Il QR scade dopo **5 minuti**, vale **una sola volta** e viene sostituito da una sessione separata. La conferma evita che anteprime o scanner consumino involontariamente il codice. **Genera nuovo QR** invalida immediatamente quello precedente; non revoca le sessioni già associate.
6. Premi **Registra**, consenti il microfono, parla e premi **Ferma**. Puoi anche usare **Carica audio**. Il telefono mostra invio locale, posizione in coda, verifica, trascrizione sul PC e risultato; puoi copiarlo, condividerlo esplicitamente o iniziare una nuova registrazione.
7. **Disconnetti** revoca un telefono e annulla il suo lavoro; **Disconnetti tutti** revoca tutte le sessioni. **Arresta accesso telefono** chiude il listener HTTPS e cancella QR, sessioni e audio in attesa.

**Il PC deve restare acceso e la scheda LocalFlow deve rimanere aperta.** Il motore esistente è Transformers.js o parakeet.js con WebAssembly/WebGPU nel browser del PC, non un processo nativo Node. Node.js gestisce rete, HTTPS, autorizzazioni, coda e persistenza del testo. La scheda PC decodifica l'audio, riutilizza `public/audio.js` per il ricampionamento e `public/inference.js` per il modello vocale selezionato. Non è una modalità headless: chiudere/sospendere il browser PC interrompe l'elaborazione. La scheda host invia heartbeat; dopo circa 20 secondi senza heartbeat i lavori attivi falliscono con un messaggio recuperabile. Un'altra scheda può prendere il ruolo host soltanto dopo la scadenza del precedente.

Il percorso telefono applica dizionario, snippet e pulizia locale sul PC; **non chiama mai OpenAI, Claude o altri provider cloud**, anche se sono selezionati nelle impostazioni desktop. L'eventuale modello locale di riscrittura desktop resta una funzione desktop. Il telefono riceve solo il proprio risultato, non gli archivi di dizionario/snippet, modelli, note, cronologia o impostazioni. Il pulsante **Condividi** apre la condivisione di sistema del testo soltanto su tua richiesta: scegli tu la destinazione.

### HTTPS locale e certificato

I browser richiedono un contesto sicuro per il microfono: un IP LAN in HTTP non è equivalente a `localhost`. Vedi [documentazione getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia). LocalFlow genera al primo avvio una CA di sviluppo specifica del PC in `data/phone-tls/`. All'avvio dell'accesso telefono genera un certificato server con l'IP LAN selezionato nel SAN, valido 90 giorni, firmato dalla stessa CA. La chiave server resta in memoria. Non usa OpenSSL esterno, eseguibili aggiuntivi o servizi di certificazione online.

Il certificato serve a consentire HTTPS e quindi il microfono attraverso la rete locale; non pubblica il PC su Internet. **Prima di aprire il QR per la prima volta**:

1. Sul desktop premi **Scarica certificato pubblico**. Trasferisci `LocalFlow-CA.crt` al telefono via USB o condivisione locale. Non trasferire mai `ca.key`. Controlla il nome e, dove il dispositivo la mostra, l'impronta SHA-256 riportata nella pagina Telefono.
2. **iPhone/iPad:** apri il certificato e installa il profilo in **Impostazioni → Generali → VPN e gestione dispositivo**. Poi abilita la fiducia SSL in **Generali → Info → Impostazioni attendibilità certificati** per la CA LocalFlow. La sola installazione non basta: vedi [istruzioni Apple](https://support.apple.com/en-us/102390).
3. **Android:** nelle impostazioni cerca **Installa certificato CA**; normalmente si trova in **Sicurezza e privacy → Altre impostazioni di sicurezza → Crittografia e credenziali**. Seleziona la categoria CA e il file LocalFlow; i nomi cambiano con il produttore. I dispositivi gestiti possono impedire l'installazione. Vedi [gestione certificati Android/Pixel](https://support.google.com/pixelphone/answer/2844832).
4. Riapri il link HTTPS e consenti il microfono. Se il browser non offre la registrazione, usa **Carica audio**; anche l'upload richiede una connessione HTTPS valida. Non ignorare interstitial TLS e non disattivare protezioni del browser o dell'antivirus.

La fiducia in una CA è una scelta di sicurezza del dispositivo e non è limitata al microfono. Installa solo quella del tuo PC, proteggi la sua chiave privata e rimuovi profilo/CA quando non usi più LocalFlow. Su Windows i file ereditano i permessi dell'account; su sistemi POSIX directory e chiave sono create con permessi restrittivi. Non condividere la cartella dati. Se la CA è compromessa, rimuovila dai telefoni, arresta LocalFlow e rigenera la cartella `data/phone-tls` prima di associare nuovamente i dispositivi.

Se cambia l'IP del PC, arresta e riavvia l'accesso selezionando il nuovo IP: il certificato server viene rigenerato, mantenendo la CA. Le sessioni si perdono al riavvio e vanno associate nuovamente. Non viene modificato automaticamente l'archivio certificati di PC o telefono.

### Rete, limiti e problemi comuni

- L'accesso telefono è **spento per impostazione predefinita**. Il listener HTTPS si lega solo all'IPv4 privato selezionato, mai a `0.0.0.0` o a un IP pubblico. Accetta peer RFC1918 della stessa sottorete, controllando l'indirizzo reale del socket (ignora intestazioni proxy), Host e Origin. Non supporta IPv6, VPN obbligatorie, relay, UPnP o port forwarding.
- LocalFlow non configura router/firewall né espone porte Internet. Se il sistema richiede l'accesso di Node alla rete, limita l'autorizzazione alla rete privata/sottorete locale. Non creare inoltri porte o reverse proxy. L'app non può impedire a un amministratore di pubblicarla tramite un proxy esterno; questa configurazione non è supportata.
- Se il PC non è raggiungibile: verifica stessa Wi-Fi/sottorete, indirizzo corretto, server attivo, PC acceso e assenza di isolamento client nella rete ospiti. Non serve una connessione Internet. Dopo cambio rete/IP del telefono serve un nuovo pairing.
- Massimo **8 telefoni**, una registrazione/caricamento/lavoro pendente per dispositivo e **una trascrizione mobile attiva alla volta**, con coda FIFO e posizione aggiornata tramite SSE. Il riconoscimento desktop usa un worker distinto.
- Sessioni in memoria, cookie `Secure`, `HttpOnly`, `SameSite=Strict`, legate all'IP; scadono dopo **12 ore**, oppure **2 ore di inattività**. Il telefono attivo aggiorna la sessione ogni 15 secondi. Le connessioni SSE si chiudono alla revoca/scadenza. Il token QR è nel frammento URL, rimosso dalla barra dopo l'apertura, senza archiviazione persistente.
- Registrazione mobile: fino a **50 minuti**; tentativo di compressione Opus/WebM oppure MP4/AAC secondo il browser, a 48 kbit/s richiesti. Se il browser produce più dati, il limite **30 MB** prevale. Mantieni la pagina in primo piano: il sistema può sospendere il microfono bloccando lo schermo o cambiando app.
- Upload: massimo **30.000.000 byte**, MIME consentiti e firma del contenitore verificati da Node; decodifica reale e durata **0,5–3000 secondi** verificate dal motore PC autenticato prima di Whisper. Accetta WebM, MP4/M4A, Ogg, MP3 e WAV mono/stereo compatibili con il browser PC. Un contenitore valido ma corrotto viene rifiutato durante la decodifica. Se un codec non è supportato sul PC, usa WAV o MP3.
- Il limite di 50 minuti non garantisce elaborazione rapida o basso uso RAM: audio PCM decodificato e modelli risiedono nella memoria del PC. Coda: attesa massima 1 ora; elaborazione: timeout 4 ore. **Annulla** libera audio/coda e termina il worker di inferenza, senza aggiungere il risultato alla cronologia. Le registrazioni interrotte non vengono recuperate dopo ricaricamento.
- Audio esclusivamente in memoria di telefono, Node e browser PC; nessun file audio o upload temporaneo è scritto dall'app. Il sistema operativo può gestire memoria virtuale/swap: non è una promessa di cancellazione fisica della RAM. Il solo testo finito entra nella cronologia del PC se **Salva cronologia** è abilitato.

## OpenAI e Claude

In **Impostazioni**, inserisci la chiave del provider. Le chiavi rimangono nella memoria del server e vanno reinserite dopo il suo riavvio. Non sono salvate nel database, nei file di configurazione o nel browser dall'app.

Seleziona esplicitamente il provider per l'elaborazione e salva le impostazioni, confermando l'invio del testo. Gli identificativi dei modelli sono modificabili: inserisci un modello disponibile nel tuo account. Le chiamate API possono avere costi secondo il tuo contratto con il provider.

**L'audio resta locale anche usando le API.** Al provider scelto vengono inviati il testo e l'istruzione di elaborazione. OpenAI usa l'API Responses con `store: false`; Anthropic usa Messages. Le politiche del provider continuano ad applicarsi. Nessuna chiamata cloud è necessaria per trascrivere con Whisper.

## Dati e sicurezza

Il server desktop ascolta solo su `127.0.0.1`. Controlla Host, Origin e un token casuale per le richieste API. Il server telefono opzionale è separato, HTTPS e limitato alla LAN, con una lista esplicita di sole risorse mobile ed endpoint di sessione: non monta file, database, modelli o API amministrative desktop. Solo pagina mobile, CSS/JS e scambio QR sono accessibili prima del pairing. L'interfaccia carica script e modelli esclusivamente dal PC; non usa analytics, CDN a runtime o account obbligatori.

- `data/localflow.sqlite`: impostazioni, cronologia, dizionario, snippet e note. Questi dati **non sono cifrati**; proteggi l'account Windows e il disco.
- `data/models/`: modelli e manifest di integrità.
- `vendor/`: runtime browser scaricato dal setup.
- `data/phone-tls/`: CA locale e sua chiave privata, da non pubblicare o trasferire sul telefono.
- L'audio è elaborato in memoria e non viene salvato dall'app.

`data/` e `vendor/` sono esclusi da Git. Per un backup, arresta prima il server e copia `data/`; non caricarla su GitHub. Disattivare la cronologia impedisce nuove registrazioni testuali, senza cancellare quelle già presenti.

I download usano revisioni Hugging Face fissate, controllo della dimensione e SHA-256 dei pesi / hash Git dei file piccoli. Questi controlli verificano l'integrità, **non certificano l'assenza di malware**. Questa versione non richiede ripristini dalla quarantena, esclusioni antivirus o modifiche alle protezioni.

## Limiti della versione 0.2

È un'app locale nel browser, non un'app desktop nativa. Non offre scorciatoie globali, registrazione da altre applicazioni o incolla automatico: copia il risultato e usa `Ctrl+V` dove serve. Per questo non richiede accesso globale alla tastiera.

La registrazione desktop si arresta manualmente o dopo 2 minuti; quella mobile dopo 50 minuti o al limite di dimensione. Il controllo del silenzio desktop è un controllo del livello, non un sistema VAD avanzato. La precisione dipende da microfono, rumore, lingua e modello. SmolLM2 135M è molto piccolo e soprattutto inglese: può peggiorare il testo o inventare contenuti; rivedi sempre le riscritture. Per l'italiano, la modalità iniziale **Regole locali** evita questo limite del piccolo modello di scrittura.

Non sono inclusi aggiornamenti automatici, cifratura del database, avvio al login o un servizio in background. L'interfaccia è in italiano; la dettatura può rilevare la lingua automaticamente oppure usare italiano, inglese, tedesco, francese o spagnolo.

## Sviluppo e pubblicazione su GitHub

Il progetto usa `node-forge` e `qrcode` (JavaScript puro), con versioni e integrità fissate in `package-lock.json`, senza strumenti di compilazione:

```sh
npm ci --ignore-scripts
npm test
node --check server.mjs
node --check public/app.js
node --check public/inference.js
node --check public/phone-desktop.js
node --check public/mobile.js
```

I test mantengono le verifiche precedenti e coprono QR monouso/scaduti, peer non associati, isolamento degli endpoint amministrativi, Origin/Host/rete, upload troppo grandi e MIME/firme non valide, durata, cancellazione, coda multi-dispositivo, disconnessione, TLS reale e assenza di salvataggio audio. Il workflow in `.github/workflows/test.yml` configura i controlli su Node.js 24 in Windows, macOS e Linux. La prova del browser/microfono su telefoni fisici resta distinta dai test di protocollo; vedi `VALIDATION.md`.

Per pubblicare, crea un repository nel tuo account e carica **solo il contenuto sorgente di questa cartella**, inclusi `.gitignore` e `.github/`. Non caricare `data/`, `vendor/`, chiavi API o cartelle di compilazione del precedente prototipo. Il pacchetto sorgente è pronto per GitHub; la sua preparazione non implica che esista già un repository pubblico.

Struttura: `server.mjs` contiene server e persistenza; `lib/` elaborazione e download; `public/` interfaccia, audio e worker AI; `scripts/setup.mjs` installazione verificata del runtime; `tests/` verifiche automatiche.

## Licenza

Codice LocalFlow sotto [licenza MIT](LICENSE). Runtime e modelli mantengono le proprie licenze: vedi [THIRD_PARTY.md](THIRD_PARTY.md). I pesi e il runtime non sono inclusi nell'archivio sorgente.

## English quick start

LocalFlow is a source-distributed local dictation app. Install Node.js 24 LTS, run `npm ci --ignore-scripts`, `npm run setup`, then `npm start`. Open `http://127.0.0.1:4318` and install Whisper Tiny in **Modelli AI**. In **Telefono**, select your LAN interface and enable phone access. Transfer/trust the PC's public development CA certificate on your phone, scan the five-minute single-use QR and pair. The phone interface supports Italian and English. Keep the PC on and its LocalFlow browser tab open: Whisper runs there, while Node handles local HTTPS, sessions and the queue. The phone only records/uploads audio and displays text, with a 50-minute/30 MB limit. No models, cloud APIs, accounts, API keys or service costs on this path. All initial dependencies/models are downloaded on the PC only. Optional desktop cloud features are separate and are never used by phone dictation.
