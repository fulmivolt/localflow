import { decodeAudio } from './audio.js';

export function setupPhone({ api, token, notice, refresh }) {
  const $ = id => document.getElementById(id), host = crypto.randomUUID();
  let state, worker, rejectInference, ready = false, active = null, ticking = false, enabled = false, preparing = false;
  function dispose() { worker?.terminate(); worker = null; rejectInference?.(new Error('Elaborazione annullata.')); rejectInference = null; }
  function infer(payload) {
    return new Promise((resolve, reject) => {
      worker ||= new Worker('/inference.js', { type: 'module' }); rejectInference = reject;
      worker.onmessage = ({ data }) => {
        if (data.type === 'status') $('phone-host').textContent = data.message;
        else if (data.type === 'result') { rejectInference = null; resolve(data.text); }
        else if (data.type === 'error') { rejectInference = null; reject(new Error(data.message)); }
      };
      worker.onerror = () => { dispose(); };
      worker.postMessage(payload, payload.audio ? [payload.audio.buffer] : []);
    });
  }
  function render(value) {
    state = value;
    const labels = { off: 'Spento', starting: 'Avvio', ready: 'Pronto', error: 'Errore' };
    $('phone-status').textContent = `${labels[state.status]}${state.error ? ': ' + state.error : ''}`;
    $('phone-host').textContent = state.hostReady ? 'Modello vocale pronto sul PC. Mantieni aperta questa scheda.' : 'Motore PC non attivo. Avvia l’accesso telefono per caricare il modello vocale.';
    $('phone-url').textContent = state.origin || 'Nessun indirizzo attivo';
    const select = $('phone-interface'), previous = select.value;
    select.replaceChildren(...state.interfaces.map(n => new Option(`${n.name} · ${n.address}`, n.address)));
    if ([...select.options].some(o => o.value === previous)) select.value = previous;
    select.disabled = state.status === 'ready' || state.status === 'starting';
    $('phone-start').disabled = preparing || state.status === 'ready' || state.status === 'starting';
    $('phone-stop').disabled = state.status === 'off';
    $('phone-new-qr').disabled = state.status !== 'ready';
    $('phone-copy').disabled = !state.pairing;
    $('phone-disconnect-all').disabled = !state.devices.length;
    $('phone-qr').hidden = !state.pairing;
    if (state.pairing && $('phone-qr').src !== state.pairing.qr) $('phone-qr').src = state.pairing.qr;
    $('phone-fingerprint').textContent = state.fingerprint || 'Disponibile dopo l’avvio dell’accesso telefono.';
    $('phone-devices').replaceChildren();
    if (!state.devices.length) $('phone-devices').textContent = 'Nessun telefono associato.';
    for (const device of state.devices) {
      const row = document.createElement('article'); row.className = 'card list-item';
      const description = document.createElement('div'); description.className = 'copy';
      const name = document.createElement('strong'); name.textContent = device.name;
      const detail = document.createElement('p'); detail.textContent = `${device.address} · Ultima attività: ${new Date(device.lastActivity).toLocaleTimeString()}`;
      const button = document.createElement('button'); button.textContent = 'Disconnetti';
      button.onclick = () => api('phone/disconnect', { id: device.id }).then(render).catch(e => notice(e.message));
      description.append(name, detail); row.append(description, button); $('phone-devices').append(row);
    }
    countdown();
  }
  function countdown() {
    const left = Math.max(0, Math.ceil(((state?.pairing?.expires || 0) - Date.now()) / 1000));
    $('phone-expiry').textContent = left ? `QR monouso · scade tra ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Genera un nuovo QR per associare un telefono.';
    if (!left) { $('phone-qr').hidden = true; $('phone-copy').disabled = true; }
  }
  async function prepare() {
    if (ready) return;
    if (preparing) throw new Error('Caricamento modello vocale in corso. Attendi.');
    preparing = true; $('phone-start').disabled = true; $('phone-status').textContent = 'Avvio · caricamento modello vocale sul PC…';
    try {
      const desktop = await api('state'), model = desktop.models.find(m => m.id === desktop.settings.selectedModel);
      if (!desktop.runtime || !model?.installed) throw new Error('Installa il runtime e un modello vocale in Modelli AI, poi avvia l’accesso telefono.');
      await infer({ model, preload: true });
      await api('phone/heartbeat', { host }); ready = true; enabled = true;
    } catch (e) { dispose(); throw e; }
    finally { preparing = false; $('phone-start').disabled = state?.status === 'ready'; }
  }
  async function run(job) {
    const task = { id: job.id, cancelled: false, controller: new AbortController() }; active = task;
    const check = () => { if (task.cancelled) throw new Error('Annullato.'); };
    try {
      const response = await fetch(`/api/phone/audio?id=${encodeURIComponent(job.id)}&host=${host}`, { headers: { 'X-LocalFlow-Token': token }, signal: task.controller.signal });
      if (!response.ok) throw new Error('Audio non più disponibile sul PC.');
      const { audio, duration } = await decodeAudio(await response.arrayBuffer(), 3000); check();
      await api('phone/validated', { host, id: job.id, duration }); check();
      const text = await infer({ model: job.model, audio, language: job.language }); check();
      await api('phone/result', { host, id: job.id, text });
      await refresh();
    } catch (error) {
      if (!task.cancelled) await api('phone/result', { host, id: job.id, error: `Audio non elaborato: ${error.message}` }).catch(() => {});
    } finally { if (active === task) active = null; }
  }
  async function tick() {
    if (ticking || !enabled) return;
    ticking = true;
    try {
      const heartbeat = await api('phone/heartbeat', { host });
      if (active && heartbeat.active !== active.id) { active.cancelled = true; active.controller.abort(); dispose(); }
      if (!active && state?.status === 'ready') {
        const { job } = await api('phone/claim', { host });
        if (job) void run(job);
      }
    } catch (error) {
      if (active) { active.cancelled = true; active.controller.abort(); dispose(); }
      $('phone-host').textContent = `PC non pronto: ${error.message}`;
    } finally { ticking = false; }
  }
  function action(id, fn) { $(id).onclick = async () => { try { await fn(); } catch (e) { notice(e.message); $('phone-status').textContent = 'Errore · ' + e.message; } }; }
  action('phone-start', async () => { await prepare(); render(await api('phone/start', { address: $('phone-interface').value })); });
  action('phone-new-qr', async () => render(await api('phone/qr', {})));
  action('phone-copy', async () => { if (state.pairing?.expires > Date.now()) { await navigator.clipboard.writeText(state.pairing.url); notice('Link monouso copiato. Scade dopo 5 minuti.', true); } });
  action('phone-disconnect-all', async () => render(await api('phone/disconnect', {})));
  action('phone-stop', async () => {
    enabled = false; ready = false;
    if (active) { active.cancelled = true; active.controller.abort(); } dispose();
    render(await api('phone/stop', {}));
  });
  action('phone-certificate', async () => {
    const response = await fetch('/api/phone/certificate', { headers: { 'X-LocalFlow-Token': token } });
    if (!response.ok) throw new Error('Certificato non disponibile.');
    const url = URL.createObjectURL(await response.blob()), link = document.createElement('a');
    link.href = url; link.download = 'LocalFlow-CA.crt'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  setInterval(countdown, 1000); setInterval(tick, 2000);
  let polling = false;
  setInterval(async () => { if (polling || preparing) return; polling = true; try { render(await api('phone/state')); } catch { $('phone-status').textContent = 'Errore · Server PC non raggiungibile'; } finally { polling = false; } }, 5000);
  api('phone/state').then(render).catch(e => notice(e.message));
  // Warm installed modello vocale on PC startup; installation itself always remains explicit.
  prepare().catch(e => { $('phone-host').textContent = e.message; });
  window.addEventListener('beforeunload', e => { if (state?.status === 'ready') { e.preventDefault(); e.returnValue = ''; } });
}
