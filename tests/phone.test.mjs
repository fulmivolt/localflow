import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable, Writable } from 'node:stream';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { X509Certificate } from 'node:crypto';
import https from 'node:https';
import { PhoneService, MAX_AUDIO, validateAudio, isPrivateIP, sameSubnet, lanInterfaces } from '../lib/phone.mjs';
import { localCertificate } from '../lib/phone-tls.mjs';
import { startServer } from '../server.mjs';

const network = { name:'Wi-Fi', address:'192.168.1.25', netmask:'255.255.255.0' };
const wav = () => {
  const bytes = Buffer.alloc(32044); bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(16000, 24);
  bytes.writeUInt32LE(32000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(32000, 40); return bytes;
};
function fixture(t, options = {}) {
  let clock = 100000;
  const completed = [];
  const service = new PhoneService({ dataDir:'unused', interfaces:() => [network], now:() => clock,
    getModel:() => ({ id:'whisper-tiny', name:'Whisper Tiny' }), complete:(text, job) => { completed.push(job.id); return text; }, ...options });
  service.status = 'ready'; service.network = network; service.origin = 'https://192.168.1.25:4319';
  service.heartbeat('host');
  t.after(() => service.close());
  return { service, completed, advance:ms => { clock += ms; },
    pair:async (name = 'Phone', ip = '192.168.1.40') => { await service.newPairing(); return service.pair(service.pairing.token, name, ip); } };
}
// Exercise the actual HTTPS route handler with controlled peer addresses and streamed bodies.
async function request(service, path, { method = 'GET', bytes = Buffer.alloc(0), session, ip = '192.168.1.40', headers = {}, keepOpen = false } = {}) {
  const req = Readable.from([bytes]); req.url = path; req.method = method;
  req.socket = { remoteAddress:ip };
  req.headers = { host:new URL(service.origin).host, ...(method === 'POST' ? { origin:service.origin, 'content-type':'application/json' } : {}),
    ...(session ? { cookie:`__Host-localflow=${session.token}` } : {}), ...headers };
  const chunks = []; const res = new Writable({ write(chunk, encoding, next) { chunks.push(Buffer.from(chunk)); next(); } });
  res.statusCode = 200;
  res.headers = {}; res.setHeader = (key, value) => { res.headers[key.toLowerCase()] = value; };
  res.writeHead = (code, h = {}) => { res.statusCode = code; res.headersSent = true; for (const [k, v] of Object.entries(h)) res.setHeader(k, v); };
  await service.handle(req, res);
  const raw = Buffer.concat(chunks).toString();
  if (!keepOpen) { req.emit('close'); res.destroy(); }
  return { status:res.statusCode, raw, data:raw.startsWith('{') ? JSON.parse(raw) : null, headers:res.headers, req, res, chunks };
}

test('QR is 256-bit, fragment-only, one-use, and regeneration revokes previous QR', async t => {
  const { service } = fixture(t);
  await service.newPairing(); const old = service.pairing.token;
  assert.equal(new URL(service.pairing.url).search, ''); assert.match(service.pairing.url, /#pair=/);
  assert.equal(Buffer.from(old, 'base64url').length, 32); assert.match(service.pairing.qr, /^data:image\/png;base64,/);
  await service.newPairing(); assert.throws(() => service.pair(old, 'x', '192.168.1.40'), { status:401 });
  const token = service.pairing.token, session = service.pair(token, 'Phone', '192.168.1.40');
  assert.notEqual(session.token, token); assert.throws(() => service.pair(token, 'x', session.ip), { status:401 });
});
test('QR expires exactly at five minutes; sessions expire and are IP-bound', async t => {
  const { service, advance, pair } = fixture(t);
  await service.newPairing(); const token = service.pairing.token; advance(300000);
  assert.throws(() => service.pair(token, 'x', '192.168.1.40'), { status:401 });
  const s = await pair(); assert.throws(() => service.authenticate(s.token, '192.168.1.41'), { status:401 });
  assert.equal(service.authenticate(s.token, s.ip), s); advance(2 * 3600_000);
  assert.throws(() => service.authenticate(s.token, s.ip), { status:401 }); assert.equal(service.sessions.size, 0);
});
test('Private IPv4 only, selected subnet, Host and Origin gates reject public and cross-site peers', async t => {
  const { service, pair } = fixture(t); const s = await pair();
  assert.equal(isPrivateIP('10.0.0.2'), true); assert.equal(isPrivateIP('172.31.1.2'), true);
  for (const ip of ['8.8.8.8', '127.0.0.1', '100.64.0.1', '192.168.1.999', '::1', '172.32.0.1']) assert.equal(isPrivateIP(ip), false);
  assert.equal(sameSubnet('192.168.2.40', network), false);
  for (const options of [{ ip:'8.8.8.8' }, { ip:'192.168.2.40' }, { headers:{ host:'evil.example' } },
    { headers:{ origin:'https://evil.example' } }, { headers:{ 'sec-fetch-site':'cross-site' } }]) {
    assert.equal((await request(service, '/phone/state', { session:s, ...options })).status, 403);
  }
  assert.equal((await request(service, '/phone/cancel', { method:'POST', session:s, headers:{ origin:'' } })).status, 403);
});
test('QR entry allows external top-level navigation without consuming the token or creating a session', async t => {
  const { service } = fixture(t);
  await service.newPairing(); const token = service.pairing.token;
  for (const site of ['cross-site', 'same-site', 'none']) {
    for (const origin of [undefined, 'null', 'https://scanner.example']) {
      const r = await request(service, '/', { headers:{ 'sec-fetch-site':site, 'sec-fetch-mode':'navigate', 'sec-fetch-dest':'document', ...(origin ? { origin } : {}) } });
      assert.equal(r.status, 200);
      assert.equal(r.headers['content-type'], 'text/html; charset=utf-8');
      assert.match(r.raw, /src="\/mobile.js"/);
      assert.equal(r.headers['set-cookie'], undefined);
      assert.ok(!r.raw.includes(token));
    }
  }
  assert.equal(service.pairing.token, token);
  assert.equal(service.sessions.size, 0);
  const paired = await request(service, '/phone/pair', { method:'POST', headers:{ 'sec-fetch-site':'same-origin' }, bytes:Buffer.from(JSON.stringify({ token, name:'Phone' })) });
  assert.equal(paired.status, 200);
});
test('QR navigation exception cannot bypass LAN, Host, API Origin or subresource protections', async t => {
  const { service, pair } = fixture(t); const s = await pair();
  const navigation = { 'sec-fetch-site':'cross-site', 'sec-fetch-mode':'navigate', 'sec-fetch-dest':'document' };
  for (const path of ['/phone/state', '/phone/events', '/api/state', '/mobile.js', '/mobile.css']) {
    assert.equal((await request(service, path, { session:s, headers:navigation })).status, 403, path);
  }
  for (const headers of [
    { ...navigation, host:'evil.example' },
    { ...navigation, 'sec-fetch-dest':'iframe' },
    { ...navigation, 'sec-fetch-mode':'cors', 'sec-fetch-dest':'empty' },
    { 'sec-fetch-site':'cross-site' },
  ]) assert.equal((await request(service, '/', { headers })).status, 403);
  assert.equal((await request(service, '/', { ip:'8.8.8.8', headers:navigation })).status, 403);
  await service.newPairing(); const token = service.pairing.token;
  for (const path of ['/phone/pair', '/phone/audio', '/phone/cancel', '/']) {
    assert.equal((await request(service, path, { method:'POST', session:s, headers:{ ...navigation, origin:'https://scanner.example' }, bytes:Buffer.from(JSON.stringify({ token })) })).status, 403);
  }
  assert.equal(service.pairing.token, token);
  assert.equal(service.sessions.size, 1);
});
test('Unpaired devices are rejected; paired phones cannot access admin, models, data, runtime or filesystem', async t => {
  const { service, pair } = fixture(t);
  for (const path of ['/phone/state', '/phone/events', '/phone/audio', '/api/state']) assert.equal((await request(service, path)).status, 401);
  const s = await pair();
  for (const path of ['/api/state', '/api/key', '/api/cloud', '/api/phone/certificate', '/api/phone/claim', '/models/config.json', '/vendor/transformers.min.js', '/app.js', '/data/localflow.sqlite', '/../../server.mjs', '/phone-tls/ca.key']) {
    assert.equal((await request(service, path, { session:s })).status, 403, path);
  }
  assert.equal((await request(service, '/phone/state', { session:s })).status, 200);
});
test('Pairing sets a secure HTTP-only separate cookie and exposes no desktop secrets', async t => {
  const { service } = fixture(t); await service.newPairing(); const token = service.pairing.token;
  const r = await request(service, '/phone/pair', { method:'POST', bytes:Buffer.from(JSON.stringify({ token, name:'My phone' })) });
  assert.equal(r.status, 200); assert.match(r.headers['set-cookie'], /HttpOnly; Secure; SameSite=Strict/);
  assert.ok(!r.raw.includes(token)); assert.deepEqual(Object.keys(r.data).sort(), ['computer', 'hostReady', 'job', 'languageRequired']);
  assert.equal((await request(service, '/phone/pair', { method:'POST', bytes:Buffer.from(JSON.stringify({ token })) })).status, 401);
});
test('Upload rejects size, unsupported MIME, forged file signatures and concurrent device work', async t => {
  const { service, pair } = fixture(t); const s = await pair();
  assert.throws(() => validateAudio(Buffer.alloc(MAX_AUDIO + 1), 'audio/wav'), { status:413 });
  assert.throws(() => validateAudio(wav(), 'text/plain'), { status:415 });
  assert.throws(() => validateAudio(Buffer.from('this is not an audio file'), 'audio/wav'), { status:415 });
  assert.throws(() => validateAudio(wav(), 'audio/mp4'), { status:415 });
  assert.equal((await request(service, '/phone/audio', { method:'POST', session:s, headers:{ 'content-length':String(MAX_AUDIO + 1) } })).status, 413);
  assert.equal((await request(service, '/phone/audio', { method:'POST', session:s, bytes:wav(), headers:{ 'content-type':'image/png' } })).status, 415);
  assert.equal((await request(service, '/phone/audio?language=it', { method:'POST', session:s, bytes:wav(), headers:{ 'content-type':'audio/wav' } })).status, 202);
  assert.equal((await request(service, '/phone/audio', { method:'POST', session:s, bytes:wav(), headers:{ 'content-type':'audio/wav' } })).status, 409);
});
test('Only PC decoder can validate actual duration before inference/result, bounded at 50 minutes', async t => {
  const { service, pair } = fixture(t); const s = await pair(); service.enqueue(s, wav(), 'audio/wav', 'it');
  const job = service.claim('host');
  assert.throws(() => service.finish(job.id, 'host', 'forged'), { status:409 });
  for (const duration of [NaN, Infinity, -1, 0.1, 3000.01]) assert.throws(() => service.validated(job.id, 'host', duration), { status:422 });
  assert.throws(() => service.validated(job.id, 'phone', 1), { status:409 });
  service.validated(job.id, 'host', 3000); assert.equal(s.job.bytes, null); assert.equal(s.job.status, 'transcribing');
  service.finish(job.id, 'host', 'valid'); assert.equal(s.job.text, 'valid');
});

test('Cohere phones must select a language before upload enters the queue',async t=>{
  const {service,pair}=fixture(t,{getModel:()=>({id:'cohere-transcribe',family:'cohere',requiresLanguage:true,languages:['it','en']})});
  const s=await pair();assert.equal(service.snapshot(s).languageRequired,true);
  const options={method:'POST',session:s,bytes:wav(),headers:{'content-type':'audio/wav'}};
  const rejected=await request(service,'/phone/audio?language=auto',options);
  assert.equal(rejected.status,400);assert.match(rejected.data.error,/richiede la lingua/);assert.equal(service.queue.length,0);
  assert.equal((await request(service,'/phone/audio?language=it',options)).status,202);
  assert.equal(service.claim('host').language,'it');
});
test('Multiple devices use FIFO with queue position; one active transcription globally', async t => {
  const { service, pair } = fixture(t); const a = await pair('A'), b = await pair('B', '192.168.1.41');
  service.enqueue(a, wav(), 'audio/wav', 'it'); service.enqueue(b, wav(), 'audio/wav', 'en');
  assert.equal(service.snapshot(a).job.position, 1); assert.equal(service.snapshot(b).job.position, 2);
  const job = service.claim('host'); assert.equal(job.id, a.job.id); assert.equal(service.claim('host'), null);
  assert.equal(service.snapshot(b).job.position, 1);
  service.validated(job.id, 'host', 1); service.finish(job.id, 'host', 'ciao');
  assert.equal(service.claim('host').id, b.job.id);
});
test('Cancellation releases queued/active audio and rejects late transcription and history', async t => {
  const { service, pair, completed } = fixture(t); const a = await pair(), b = await pair('B', '192.168.1.41');
  service.enqueue(a, wav(), 'audio/wav', 'it'); service.enqueue(b, wav(), 'audio/wav', 'en');
  const job = service.claim('host'); service.cancel(a);
  assert.equal(a.job.bytes, null); assert.equal(a.job.status, 'cancelled'); assert.equal(service.active, null);
  assert.throws(() => service.finish(job.id, 'host', 'late'), { status:409 }); assert.equal(completed.length, 0);
  service.cancel(b); assert.equal(b.job.bytes, null); assert.equal(service.queue.length, 0);
});
test('Disconnect individual/all devices closes SSE, cancels work, and revokes cookies', async t => {
  const { service, pair } = fixture(t); const a = await pair(), b = await pair('B', '192.168.1.41');
  const events = await request(service, '/phone/events', { session:a, keepOpen:true });
  assert.equal(events.headers['content-type'], 'text/event-stream');
  service.enqueue(a, wav(), 'audio/wav', 'it'); service.claim('host');
  service.disconnect(a.id); assert.equal(service.active, null); assert.equal(service.sessions.size, 1);
  assert.ok(Buffer.concat(events.chunks).toString().includes('event: revoked')); events.req.emit('close');
  assert.throws(() => service.authenticate(a.token, a.ip), { status:401 }); assert.equal(service.authenticate(b.token, b.ip), b);
  service.disconnect(); assert.equal(service.sessions.size, 0);
});
test('Host loss expires active work, no second host can claim a live lease, stop clears all', async t => {
  const { service, pair, advance } = fixture(t); const s = await pair();
  service.enqueue(s, wav(), 'audio/wav', 'auto'); service.claim('host');
  assert.throws(() => service.heartbeat('other-tab'), { status:409 });
  advance(20001); service.sweep(); assert.equal(service.active, null); assert.equal(s.job.bytes, null); assert.equal(s.job.status, 'error');
  await service.stop(); assert.equal(service.sessions.size, 0); assert.equal(service.pairing, null); assert.equal(service.status, 'off');
});
test('TLS CA persists, leaf IP SAN matches, key never exported, HTTPS verifies with local CA', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'localflow-tls-')); t.after(() => rm(dir, { recursive:true, force:true }));
  const ca = await localCertificate(dir), leaf = await localCertificate(dir, '127.0.0.1');
  assert.equal(ca.ca, leaf.ca); assert.equal(new X509Certificate(leaf.cert).checkIP('127.0.0.1'), '127.0.0.1');
  assert.equal(new X509Certificate(leaf.cert).verify(new X509Certificate(ca.ca).publicKey), true);
  assert.ok(!ca.ca.includes('PRIVATE KEY')); assert.equal((await localCertificate(dir)).fingerprint, ca.fingerprint);
  const server = https.createServer(leaf, (req, res) => res.end('local'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const result = await new Promise((resolve, reject) => https.get(`https://127.0.0.1:${server.address().port}`, { ca:ca.ca }, res => {
      let text = ''; res.on('data', c => { text += c; }); res.on('end', () => resolve(text));
    }).on('error', reject)); assert.equal(result, 'local');
  } finally { await new Promise(resolve => server.close(resolve)); }
});
test('Real LAN HTTPS serves isolated mobile page and stops listening', async t => {
  const networks = lanInterfaces(); if (!networks.length) return t.skip('No private IPv4 interface on this machine.');
  const dir = await mkdtemp(join(tmpdir(), 'localflow-lan-')); t.after(() => rm(dir, { recursive:true, force:true }));
  const service = new PhoneService({ dataDir:dir, getModel:() => ({ id:'whisper-tiny' }), complete:text => text });
  t.after(() => service.close()); service.heartbeat('host');
  const state = await service.start(networks[0].address, 0);
  assert.equal(state.status, 'ready'); assert.equal(service.server.address().address, networks[0].address);
  const request = path => new Promise((resolve, reject) => https.get(state.origin + path, { ca:service.tls.ca }, res => {
    let text = ''; res.on('data', c => { text += c; }); res.on('end', () => resolve({ status:res.statusCode, text }));
  }).on('error', reject));
  assert.match((await request('/')).text, /mobile.js/); assert.equal((await request('/api/state')).status, 401);
  await service.stop(); assert.equal(service.server, null);
});
test('End-to-end PC completion uses local dictionary/history preference, never saves audio or calls cloud', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'localflow-phone-history-'));
  const instance = await startServer({ dataDir:dir, port:0, phoneOptions:{ getModel:() => ({ id:'whisper-tiny', name:'Whisper Tiny' }) } });
  t.after(async () => { await instance.phone.close(); await new Promise(resolve => instance.server.close(resolve)); await rm(dir, { recursive:true, force:true }); });
  const api = async (path, body) => { const r = await fetch(instance.origin + '/api/' + path, { method:body ? 'POST' : 'GET',
    headers:{ 'X-LocalFlow-Token':instance.token, 'Content-Type':'application/json' }, body:body ? JSON.stringify(body) : undefined }); return r.json(); };
  const state = await api('state'); await api('settings', { settings:{ ...state.settings, processingProvider:'openai' } });
  await api('dictionary', { source:'akme', replacement:'Acme' });
  const service = instance.phone; service.status = 'ready'; service.origin = 'https://192.168.1.25:4319'; service.heartbeat('host');
  await service.newPairing(); const s = service.pair(service.pairing.token, 'Phone', '192.168.1.40');
  async function transcribe() {
    service.enqueue(s, wav(), 'audio/wav', 'it'); const job = service.claim('host'); service.validated(job.id, 'host', 1); service.finish(job.id, 'host', 'akme');
  }
  await transcribe(); assert.equal(s.job.text, 'Acme'); assert.equal((await api('state')).history.length, 1);
  await api('settings', { settings:{ ...state.settings, historyEnabled:false } }); await transcribe();
  assert.equal((await api('state')).history.length, 1);
  const files = await readdir(dir, { recursive:true });
  assert.ok(files.every(f => /^(phone-tls([/\\](ca\.key|ca\.crt))?|localflow\.sqlite(-wal|-shm)?)$/.test(f)), files.join(','));
  assert.equal(s.job.bytes, null);
});
