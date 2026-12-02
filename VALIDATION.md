# Verifica della versione 0.2.0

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
