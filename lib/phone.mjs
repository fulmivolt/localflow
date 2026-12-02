import https from 'node:https';
import { randomBytes } from 'node:crypto';
import { networkInterfaces, hostname } from 'node:os';
import { readFile } from 'node:fs/promises';
import QRCode from 'qrcode';
import { localCertificate } from './phone-tls.mjs';
import { speechOptions } from '../public/inference-options.js';

export const MAX_AUDIO = 30_000_000;
export const MAX_DURATION = 50 * 60;
const QR_TTL = 5 * 60_000, SESSION_TTL = 12 * 3600_000, IDLE_TTL = 2 * 3600_000;
const secret = () => randomBytes(32).toString('base64url');
const fail = (status, message) => Object.assign(new Error(message), { status });
const ipNumber = ip => ip.split('.').reduce((n, v) => (n * 256 + Number(v)) >>> 0, 0);
export function isPrivateIP(ip) {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) || ip.split('.').some(n => +n > 255)) return false;
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}
export function lanInterfaces() {
  return Object.entries(networkInterfaces()).flatMap(([name, entries]) => entries
    .filter(i => i.family === 'IPv4' && !i.internal && isPrivateIP(i.address))
    .map(i => ({ name, address: i.address, netmask: i.netmask })));
}
export function sameSubnet(ip, network) {
  return isPrivateIP(ip) && ((ipNumber(ip) & ipNumber(network.netmask)) === (ipNumber(network.address) & ipNumber(network.netmask)));
}
export function validateAudio(bytes, mime) {
  if (bytes.length > MAX_AUDIO) throw fail(413, 'Audio troppo grande: massimo 30 MB.');
  const type = mime?.split(';')[0].trim().toLowerCase();
  const head = bytes.subarray(0, 64);
  const valid = {
    'audio/webm': head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])),
    'audio/ogg': head.toString('ascii', 0, 4) === 'OggS',
    'audio/mp4': head.toString('ascii', 4, 8) === 'ftyp',
    'audio/x-m4a': head.toString('ascii', 4, 8) === 'ftyp',
    'audio/mpeg': head.toString('ascii', 0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0),
    'audio/wav': head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WAVE',
    'audio/x-wav': head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WAVE',
  };
  if (bytes.length < 12 || !valid[type]) throw fail(415, 'Formato audio non valido. Usa WebM, M4A/MP4, Ogg, MP3 o WAV.');
  return type;
}
async function body(req, limit) {
  if (Number(req.headers['content-length']) > limit) throw fail(413, 'Audio troppo grande: massimo 30 MB.');
  const chunks = []; let count = 0;
  for await (const chunk of req) {
    count += chunk.length;
    if (count > limit) throw fail(413, 'Richiesta troppo grande.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export class PhoneService {
  constructor({ dataDir, getModel, complete, now = Date.now, interfaces = lanInterfaces, certificate = localCertificate }) {
    Object.assign(this, { dataDir, getModel, complete, now, interfaces, certificate });
    this.sessions = new Map(); this.queue = []; this.status = 'off'; this.error = ''; this.active = null;
    this.host = null; this.epoch = 0;
    this.timer = setInterval(() => this.sweep(), 5000); this.timer.unref();
  }
  hostReady() { return !!this.host && this.now() - this.host.lastSeen < 20000; }
  heartbeat(id) {
    if (typeof id !== 'string' || id.length > 100 || !id) throw fail(400, 'Host non valido.');
    if (this.hostReady() && this.host.id !== id) throw fail(409, 'Un’altra scheda PC sta gestendo i telefoni.');
    this.host = { id, lastSeen: this.now() };
    return { active: this.active?.id || null };
  }
  checkHost(id) { if (!this.hostReady() || this.host.id !== id) throw fail(409, 'Scheda PC non attiva.'); }
  state() {
    this.sweep();
    return { status: this.status, error: this.error, interfaces: this.interfaces(), address: this.network?.address,
      origin: this.origin, hostReady: this.hostReady(), computer: hostname(), fingerprint: this.tls?.fingerprint,
      pairing: this.pairing && this.pairing.expires > this.now() ? { url: this.pairing.url, expires: this.pairing.expires, qr: this.pairing.qr } : null,
      devices: [...this.sessions.values()].map(s => ({ id: s.id, name: s.name, address: s.ip, lastActivity: s.lastActivity })) };
  }
  async start(address, port = 4319) {
    if (this.status === 'starting') throw fail(409, 'Avvio già in corso.');
    if (this.server) return this.state();
    this.network = this.interfaces().find(n => n.address === address);
    if (!this.network) throw fail(400, 'Scegli un indirizzo IPv4 della rete locale.');
    if (!this.hostReady()) throw fail(409, 'Attendi il caricamento del modello vocale nella scheda PC.');
    this.getModel();
    this.status = 'starting'; this.error = ''; const epoch = ++this.epoch;
    let startingServer;
    try {
      this.tls = await this.certificate(this.dataDir, address);
      if (epoch !== this.epoch) throw fail(409, 'Avvio annullato.');
      const server = https.createServer({ key: this.tls.key, cert: this.tls.cert, minVersion: 'TLSv1.2', maxHeaderSize: 8192 }, (req, res) => this.handle(req, res));
      startingServer = server;
      this.server = server;
      server.requestTimeout = 120000; server.headersTimeout = 15000; server.maxRequestsPerSocket = 100;
      await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, address, resolve); });
      this.origin = `https://${address}:${server.address().port}`;
      this.status = 'ready';
      return await this.newPairing();
    } catch (error) {
      startingServer?.close();
      if (epoch === this.epoch) { this.server = null; this.status = 'error'; this.error = error.message; }
      throw error;
    }
  }
  async newPairing() {
    if (this.status !== 'ready') throw fail(409, 'Avvia prima l’accesso telefono.');
    const token = secret(), url = `${this.origin}/#pair=${token}`;
    const pairing = { token, url, expires: this.now() + QR_TTL };
    this.pairing = pairing; // Invalidate the previous code before asynchronous QR rendering.
    pairing.qr = await QRCode.toDataURL(url, { width: 280, margin: 3, errorCorrectionLevel: 'M' });
    return this.state();
  }
  pair(token, name, ip) {
    if (!this.pairing || this.pairing.expires <= this.now() || this.pairing.token !== token) throw fail(401, 'QR scaduto o già usato. Generane uno nuovo sul PC.');
    if (this.sessions.size >= 8) throw fail(429, 'Massimo 8 telefoni. Disconnetti un dispositivo.');
    this.pairing = null;
    const session = { id: secret(), token: secret(), name: typeof name === 'string' ? name.trim().slice(0, 80) || 'Telefono' : 'Telefono',
      ip, created: this.now(), lastActivity: this.now(), events: new Set(), job: null, uploading: false };
    this.sessions.set(session.token, session);
    return session;
  }
  authenticate(token, ip) {
    const s = this.sessions.get(token);
    if (!s || s.ip !== ip || this.now() - s.created >= SESSION_TTL || this.now() - s.lastActivity >= IDLE_TTL) {
      if (s && s.ip === ip) this.disconnect(s.id);
      throw fail(401, 'Sessione scaduta o disconnessa. Scansiona un nuovo QR sul PC.');
    }
    s.lastActivity = this.now(); return s;
  }
  snapshot(s) {
    const job = s.job;
    let languageRequired=false;
    try{languageRequired=!!this.getModel().requiresLanguage;}catch{/* Model may have been removed on the PC. */}
    return { computer: hostname(), hostReady: this.hostReady(), languageRequired, job: job ? { id: job.id, status: job.status,
      position: job.status === 'queued' ? this.queue.indexOf(job) + 1 : 0, text: job.text, error: job.error } : null };
  }
  emit(s) { for (const res of s.events) res.write(`data: ${JSON.stringify(this.snapshot(s))}\n\n`); }
  broadcast() { for (const s of this.sessions.values()) this.emit(s); }
  enqueue(s, bytes, mime, language) {
    if (s.job && ['queued', 'validating', 'transcribing'].includes(s.job.status)) throw fail(409, 'Una trascrizione è già in corso su questo telefono.');
    if (!this.hostReady()) throw fail(503, 'PC non pronto. Apri e mantieni attiva la scheda LocalFlow sul computer.');
    if (!this.sessions.has(s.token)) throw fail(401, 'Telefono disconnesso.');
    if (!['auto', 'it', 'en'].includes(language)) throw fail(400, 'Lingua non valida.');
    const type = validateAudio(bytes, mime), model = this.getModel();
    speechOptions(model,language);
    const job = { id: secret(), session: s, bytes, mime: type, language, model, status: 'queued', created: this.now() };
    s.job = job; this.queue.push(job); this.broadcast(); return this.snapshot(s);
  }
  claim(id) {
    this.checkHost(id);
    if (this.active || !this.queue.length) return null;
    const job = this.queue.shift(); this.active = job; job.status = 'validating'; job.started = this.now();
    this.broadcast(); return { id: job.id, mime: job.mime, language: job.language, model: job.model };
  }
  activeJob(id, host) {
    this.checkHost(host);
    if (!this.active || this.active.id !== id) throw fail(409, 'Elaborazione annullata o scaduta.');
    return this.active;
  }
  validated(id, host, duration) {
    const job = this.activeJob(id, host);
    // Duration comes only from the authenticated PC decoder, never from phone metadata.
    if (job.status !== 'validating' || !Number.isFinite(duration) || duration < 0.5 || duration > MAX_DURATION) throw fail(422, 'Durata audio non valida: da 0,5 secondi a 50 minuti.');
    job.duration = duration; job.status = 'transcribing'; job.bytes = null; this.emit(job.session);
  }
  finish(id, host, result, error) {
    const job = this.activeJob(id, host);
    if (!error && job.status !== 'transcribing') throw fail(409, 'Audio non ancora validato dal PC.');
    if (error) { job.status = 'error'; job.error = String(error).slice(0, 500); }
    else {
      if (typeof result !== 'string' || result.length > 100000) throw fail(400, 'Risultato non valido.');
      job.text = this.complete(result, job); job.status = 'complete';
    }
    job.bytes = null; this.active = null; this.broadcast();
  }
  cancel(s) {
    s.uploading = false; s.uploadController?.abort();
    const job = s.job;
    if (job && ['queued', 'validating', 'transcribing'].includes(job.status)) {
      job.status = 'cancelled'; job.bytes = null;
      this.queue = this.queue.filter(j => j !== job);
      if (this.active === job) this.active = null;
      this.broadcast();
    }
  }
  disconnect(id) {
    for (const [token, s] of this.sessions) if (!id || s.id === id) {
      this.cancel(s);
      for (const res of s.events) { res.write('event: revoked\ndata: {}\n\n'); res.end(); }
      this.sessions.delete(token);
    }
  }
  sweep() {
    if (this.pairing?.expires <= this.now()) this.pairing = null;
    for (const s of this.sessions.values()) if (this.now() - s.created >= SESSION_TTL || this.now() - s.lastActivity >= IDLE_TTL) this.disconnect(s.id);
    if (this.active && (!this.hostReady() || this.now() - this.active.started > 4 * 3600_000)) {
      const job = this.active; job.status = 'error'; job.error = 'Scheda PC non raggiungibile o elaborazione scaduta. Riapri LocalFlow sul PC.';
      job.bytes = null; this.active = null; this.broadcast();
    }
    for (const job of [...this.queue]) if (this.now() - job.created > 3600_000) {
      this.cancel(job.session); job.status = 'error'; job.error = 'Attesa scaduta. Invia nuovamente l’audio.'; this.emit(job.session);
    }
  }
  async stop() {
    ++this.epoch; this.pairing = null; this.disconnect(); this.host = null;
    const server = this.server; this.server = null; this.status = 'off'; this.origin = null;
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  }
  async close() { clearInterval(this.timer); await this.stop(); }

  async handle(req, res) {
    const send = (code, value) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(value)); };
    try {
      res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
      res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
      const ip = req.socket.remoteAddress?.replace(/^::ffff:/, '');
      if (!sameSubnet(ip || '', this.network)) throw fail(403, 'Accesso consentito solo dalla stessa rete locale.');
      if (req.headers.host !== new URL(this.origin).host) throw fail(403, 'Host non consentito.');
      const url = new URL(req.url, this.origin);
      // QR readers and external links may navigate cross-site. Only the public
      // landing document gets this exception: it exposes no session data and
      // does not consume a QR. Pairing remains a separate same-origin POST.
      const landingNavigation = req.method === 'GET' && url.pathname === '/'
        && req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'document';
      if (!landingNavigation && req.headers.origin && req.headers.origin !== this.origin) throw fail(403, 'Origine non consentita.');
      if (!landingNavigation && req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) throw fail(403, 'Origine non consentita.');
      if (req.method === 'POST' && req.headers.origin !== this.origin) throw fail(403, 'Origine richiesta.');
      const assets = { '/': ['mobile.html', 'text/html; charset=utf-8'], '/mobile.js': ['mobile.js', 'text/javascript'], '/mobile.css': ['mobile.css', 'text/css'] };
      if (req.method === 'GET' && assets[url.pathname]) {
        const [file, type] = assets[url.pathname]; res.setHeader('Content-Type', type);
        return res.end(await readFile(new URL('../public/' + file, import.meta.url)));
      }
      if (req.method === 'POST' && url.pathname === '/phone/pair') {
        if (!req.headers['content-type']?.startsWith('application/json')) throw fail(415, 'JSON richiesto.');
        const input = JSON.parse((await body(req, 2048)).toString());
        const s = this.pair(input.token, input.name, ip);
        res.setHeader('Set-Cookie', `__Host-localflow=${s.token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL / 1000}`);
        return send(200, this.snapshot(s));
      }
      const cookie = /(?:^|;\s*)__Host-localflow=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '')?.[1];
      const s = this.authenticate(cookie, ip);
      if (req.method === 'GET' && url.pathname === '/phone/state') return send(200, this.snapshot(s));
      if (req.method === 'GET' && url.pathname === '/phone/events') {
        if (s.events.size >= 2) throw fail(429, 'Troppi collegamenti aperti. Chiudi le altre schede del telefono.');
        res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' });
        s.events.add(res); this.emit(s);
        const keepalive = setInterval(() => { this.sweep(); if (!res.destroyed) res.write(': local\n\n'); }, 10000);
        req.on('close', () => { clearInterval(keepalive); s.events.delete(res); }); return;
      }
      if (req.method === 'POST' && url.pathname === '/phone/cancel') { this.cancel(s); return send(200, this.snapshot(s)); }
      if (req.method === 'POST' && url.pathname === '/phone/audio') {
        if (s.uploading || (s.job && ['queued', 'validating', 'transcribing'].includes(s.job.status))) throw fail(409, 'Una trascrizione è già in corso.');
        s.uploading = true;
        const controller = new AbortController(); s.uploadController = controller;
        const abort = () => req.destroy(); controller.signal.addEventListener('abort', abort, { once: true });
        try {
          const bytes = await body(req, MAX_AUDIO);
          controller.signal.throwIfAborted();
          return send(202, this.enqueue(s, bytes, req.headers['content-type'], url.searchParams.get('language') || 'auto'));
        } finally { controller.signal.removeEventListener('abort', abort); if (s.uploadController === controller) { s.uploading = false; s.uploadController = null; } }
      }
      // No desktop route, filesystem path, model, runtime, or database is mounted here.
      throw fail(403, 'Endpoint non disponibile sul telefono.');
    } catch (error) { if (!res.headersSent && !res.destroyed) send(error.status || 400, { error: error.message }); else if (!res.destroyed) res.end(); }
  }
}
