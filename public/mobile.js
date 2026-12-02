const $ = id => document.getElementById(id);
const translations = {
  it: { local:'Elaborazione locale sul tuo computer', pairTitle:'Associa questo telefono', pairDescription:'Il codice vale 5 minuti e si può usare una sola volta.', deviceName:'Nome del telefono', pair:'Associa', spokenLanguage:'Lingua della registrazione', automatic:'Automatica', record:'Registra', stop:'Ferma', cancel:'Annulla', ready:'Pronto quando vuoi', limits:'Massimo 50 minuti · 30 MB. Tieni aperta questa pagina durante la registrazione.', upload:'Carica audio', microphoneHelp:'Microfono non disponibile: verifica HTTPS, fiducia nel certificato e permesso microfono, oppure carica un file audio.', transcript:'La tua trascrizione', copy:'Copia', share:'Condividi', new:'Nuova registrazione', privacy:'I modelli AI restano sul PC. Solo audio attraverso la Wi-Fi locale: nessun cloud, account, costo o download di modelli sul telefono.', pcRequired:'Il PC deve restare acceso con LocalFlow aperto nel browser.', scan:'Scansiona un nuovo QR dalla sezione Telefono sul PC.', disconnected:'Sessione scaduta o disconnessa. Scansiona un nuovo QR sul PC.', offline:'PC non raggiungibile. Controlla Wi-Fi, PC acceso e accesso telefono attivo.', hostUnavailable:'Motore PC non disponibile. Mantieni aperta la scheda LocalFlow sul PC.', connected:'Connesso attraverso la rete locale', recording:'Registrazione…', uploading:'Invio locale al PC…', queued:'In coda · posizione', validating:'Verifica audio sul PC…', transcribing:'Trascrizione sul PC…', complete:'Completato', cancelled:'Annullato', tooLarge:'Audio troppo grande: massimo 30 MB.', empty:'Nessun audio registrato.', copied:'Testo copiato.', shareUnavailable:'Condivisione non disponibile: usa Copia.', error:'Errore', retry:'Riprova quando il collegamento è disponibile.', expiredQR:'QR scaduto o già usato. Generane uno nuovo sul PC.', invalidAudio:'Audio non valido o formato non supportato dal browser del PC. Usa WAV, MP3, M4A, WebM o Ogg; durata da 0,5 secondi a 50 minuti.', interrupted:'Registrazione interrotta dal sistema. Riprova mantenendo la pagina aperta.' },
  en: { local:'Local processing on your computer', pairTitle:'Pair this phone', pairDescription:'The code expires after 5 minutes and can only be used once.', deviceName:'Phone name', pair:'Pair', spokenLanguage:'Recording language', automatic:'Automatic', record:'Record', stop:'Stop', cancel:'Cancel', ready:'Ready when you are', limits:'Up to 50 minutes · 30 MB. Keep this page open while recording.', upload:'Upload audio', microphoneHelp:'Microphone unavailable: check HTTPS, certificate trust and microphone permission, or upload an audio file.', transcript:'Your transcription', copy:'Copy', share:'Share', new:'New recording', privacy:'AI models stay on your PC. Only audio over local Wi-Fi: no cloud, account, fees or model downloads on your phone.', pcRequired:'Keep the PC on with LocalFlow open in its browser.', scan:'Scan a new QR from the Phone section on your PC.', disconnected:'Session expired or disconnected. Scan a new QR on your PC.', offline:'PC unreachable. Check Wi-Fi, that the PC is on and phone access is enabled.', hostUnavailable:'PC engine unavailable. Keep the LocalFlow browser tab open on the PC.', connected:'Connected over your local network', recording:'Recording…', uploading:'Sending locally to PC…', queued:'In queue · position', validating:'Validating audio on PC…', transcribing:'Transcribing on PC…', complete:'Complete', cancelled:'Cancelled', tooLarge:'Audio too large: maximum 30 MB.', empty:'No audio recorded.', copied:'Text copied.', shareUnavailable:'Sharing unavailable: use Copy.', error:'Error', retry:'Try again when connected.', expiredQR:'QR expired or already used. Generate a new one on your PC.', invalidAudio:'Invalid audio or format unsupported by the PC browser. Use WAV, MP3, M4A, WebM or Ogg; duration from 0.5 seconds to 50 minutes.', interrupted:'Recording interrupted by the system. Try again with this page open.' }
};
let locale = navigator.language.startsWith('it') ? 'it' : 'en';
const t = key => translations[locale][key] || key;
let pairingToken = new URLSearchParams(location.hash.slice(1)).get('pair');
history.replaceState(null, '', '/'); // The one-use secret never enters a request URL or persistent storage.
let paired = false, serverBusy = false, connected = false, hostReady = false, recording = false, starting = false;
let recorder, stream, context, analyser, animation, clock, started, chunks = [], size = 0, discarded = false, uploadController, events, lastState;
let operation = 0, lastResultId;
let languageRequired=false;
function message(key) { $('status').textContent = t(key); }
function controls() {
  $('record').textContent = t(recording ? 'stop' : 'record'); $('record').classList.toggle('recording', recording);
  const languageMissing=languageRequired&&$('language').value==='auto';
  $('record').disabled = starting || (!recording && (serverBusy || !!uploadController || !connected || !hostReady || languageMissing));
  $('audio-file').disabled = recording || starting || serverBusy || !!uploadController || !connected || !hostReady || languageMissing;
  $('language').disabled = recording || starting || serverBusy || !!uploadController;
  $('cancel').hidden = !(recording || starting || serverBusy || uploadController);
  $('language-hint').hidden=!languageRequired;
  $('language-hint').textContent=locale==='it'?'Il modello sul PC richiede la lingua parlata. Scegli Italiano o English prima di registrare.':'The PC model requires the spoken language. Choose Italiano or English before recording.';
}
$('language').onchange=controls;
function localize() {
  document.documentElement.lang = locale; $('ui-language').value = locale;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  if (lastState) render(lastState); controls();
}
$('ui-language').onchange = () => { locale = $('ui-language').value; localize(); };
async function request(path, { body, signal, type = 'application/json' } = {}) {
  try {
    const response = await fetch('/phone/' + path, { method: body === undefined ? 'GET' : 'POST',
      credentials:'same-origin', headers: body === undefined ? {} : { 'Content-Type':type }, body, signal: signal || AbortSignal.timeout(15000) });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401) { if (path !== 'pair') revoke(); throw new Error(t(path === 'pair' ? 'expiredQR' : 'disconnected')); }
      if (response.status === 413) throw new Error(t('tooLarge'));
      if (response.status === 415 || response.status === 422) throw new Error(t('invalidAudio'));
      throw new Error(locale === 'it' ? data.error : `${t('error')} (${response.status}). ${t('retry')}`);
    }
    return data;
  } catch (error) {
    if (error.name === 'TypeError' || error.name === 'TimeoutError') { connected = false; controls(); throw new Error(t('offline')); }
    throw error;
  }
}
function revoke() {
  paired = false; connected = false; events?.close(); serverBusy = false;
  uploadController?.abort(); uploadController = null; void stopCapture(true);
  $('connection').textContent = t('disconnected'); controls();
}
function render(data) {
  lastState = data; connected = true; hostReady = data.hostReady; paired = true; languageRequired=!!data.languageRequired;
  $('language').options[0].disabled=languageRequired;
  $('computer').textContent = data.computer; $('dictation').hidden = false; $('pairing').hidden = true;
  $('connection').textContent = t(data.hostReady ? 'connected' : 'hostUnavailable');
  const job = data.job; serverBusy = job && ['queued', 'validating', 'transcribing'].includes(job.status);
  if (!recording && !starting && !uploadController) {
    if (job?.status === 'error') $('status').textContent = locale === 'it' ? `${t('error')}: ${job.error}` : t('invalidAudio');
    else if (job) $('status').textContent = `${t(job.status)}${job.status === 'queued' ? ' ' + job.position : ''}`;
    else message('ready');
  }
  if (job?.status === 'complete' && job.id !== lastResultId) { lastResultId = job.id; $('transcript').value = job.text; $('result').hidden = false; }
  controls();
}
function connectEvents() {
  events?.close(); events = new EventSource('/phone/events');
  events.onmessage = e => render(JSON.parse(e.data));
  events.addEventListener('revoked', revoke);
  events.onerror = () => { connected = false; $('connection').textContent = t('offline'); controls(); };
}
async function submit(blob) {
  if (!blob.size) throw new Error(t('empty'));
  if (blob.size > 30_000_000) throw new Error(t('tooLarge'));
  const op = ++operation;
  uploadController = new AbortController(); const controller = uploadController;
  const timeout = setTimeout(() => controller.abort(), 120000);
  message('uploading'); controls();
  try {
    const result = await request(`audio?language=${$('language').value}`, { body:blob, type:blob.type, signal:controller.signal });
    if (op === operation) { uploadController = null; render(result); }
  } catch (e) { if (op === operation) throw new Error(e.name === 'AbortError' ? t('offline') : e.message); }
  finally { clearTimeout(timeout); if (uploadController === controller) uploadController = null; controls(); }
}
async function release() {
  clearInterval(clock); cancelAnimationFrame(animation);
  stream?.getTracks().forEach(track => { track.onended = null; track.stop(); }); stream = null;
  const closing = context; context = null;
  if (closing && closing.state !== 'closed') await closing.close();
  $('level').value = 0;
}
async function stopCapture(cancel = false) {
  if (cancel) { discarded = true; ++operation; }
  if (recording) starting = true;
  if (recorder?.state === 'recording' || recorder?.state === 'paused') recorder.stop();
  recording = false; await release(); controls();
}
async function record() {
  if (recording) return stopCapture();
  if (starting || serverBusy || uploadController) return;
  starting = true; controls(); discarded = false; chunks = []; size = 0;
  const op = ++operation;
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error(t('microphoneHelp'));
    stream = await navigator.mediaDevices.getUserMedia({ audio:{ channelCount:1, echoCancellation:true, noiseSuppression:true }, video:false });
    if (op !== operation || !paired) { await release(); return; }
    const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
    recorder = new MediaRecorder(stream, { ...(mime ? { mimeType:mime } : {}), audioBitsPerSecond:48000 });
    recorder.ondataavailable = ({ data }) => {
      if (discarded || !data.size) return; size += data.size;
      if (size > 30_000_000) { void stopCapture(true); chunks = []; message('tooLarge'); return; }
      chunks.push(data);
    };
    recorder.onerror = () => { void stopCapture(true); message('interrupted'); };
    recorder.onstop = async () => {
      const blob = discarded ? null : new Blob(chunks, { type:recorder.mimeType }); chunks = [];
      await release(); recording = false; starting = false; controls();
      if (blob) { try { await submit(blob); } catch (e) { $('status').textContent = e.message; } }
    };
    stream.getAudioTracks()[0].onended = () => { void stopCapture(true); message('interrupted'); };
    context = new AudioContext(); await context.resume();
    if (op !== operation || !paired) { await release(); return; }
    analyser = context.createAnalyser(); analyser.fftSize = 256;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const level = () => { if (!recording) return; analyser.getByteTimeDomainData(samples); $('level').value = Math.min(1, Math.sqrt(samples.reduce((n, v) => n + ((v - 128) / 128) ** 2, 0) / samples.length) * 8); animation = requestAnimationFrame(level); };
    recorder.start(1000); started = performance.now(); recording = true; message('recording'); level();
    clock = setInterval(() => {
      const elapsed = Math.floor((performance.now() - started) / 1000);
      $('duration').value = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;
      if (elapsed >= 3000) void stopCapture();
    }, 250);
  } catch (error) { await release(); $('microphone-help').hidden = false; throw error; }
  finally { starting = false; controls(); }
}
function action(id, fn) { $(id).onclick = async () => { try { await fn(); } catch (error) { $('status').textContent = error.message; $('connection').textContent = error.message; } }; }
action('pair', async () => {
  $('pair').disabled = true;
  try { const data = await request('pair', { body:JSON.stringify({ token:pairingToken, name:$('device-name').value || (navigator.userAgent.includes('iPhone') ? 'iPhone' : 'Telefono') }) }); pairingToken = null; render(data); connectEvents(); }
  finally { $('pair').disabled = false; }
});
action('record', record);
action('cancel', async () => {
  ++operation; uploadController?.abort(); uploadController = null; await stopCapture(true); chunks = [];
  render(await request('cancel', { body:'{}' })); message('cancelled');
});
$('audio-file').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  const mime = { m4a:'audio/mp4', mp4:'audio/mp4', mp3:'audio/mpeg', wav:'audio/wav', webm:'audio/webm', ogg:'audio/ogg' }[file.name.split('.').pop().toLowerCase()];
  try { await submit(file.type ? file : new Blob([file], { type:mime || 'application/octet-stream' })); }
  catch (error) { $('status').textContent = error.message; }
};
action('copy', async () => { await navigator.clipboard.writeText($('transcript').value); message('copied'); });
action('share', async () => { if (navigator.share) { try { await navigator.share({ text:$('transcript').value }); } catch (e) { if (e.name !== 'AbortError') throw e; } } else message('shareUnavailable'); });
action('new', () => { $('transcript').value = ''; $('result').hidden = true; $('duration').value = '00:00'; message('ready'); $('record').focus(); });
window.addEventListener('offline', () => { connected = false; $('connection').textContent = t('offline'); controls(); });
window.addEventListener('online', () => { if (paired) void recover(); });
window.addEventListener('beforeunload', e => { if (recording || starting || uploadController) { e.preventDefault(); e.returnValue = ''; } });
let checking = false;
async function recover() {
  if (checking || !paired) return; checking = true;
  try { render(await request('state')); if (events?.readyState === EventSource.CLOSED) connectEvents(); }
  catch (e) { $('connection').textContent = e.message; }
  finally { checking = false; }
}
setInterval(recover, 15000); localize();
if (pairingToken) { $('pairing').hidden = false; $('connection').textContent = t('pairDescription'); }
else {
  try { render(await request('state')); connectEvents(); }
  catch { $('connection').textContent = t('scan'); }
}
if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) $('microphone-help').hidden = false;
