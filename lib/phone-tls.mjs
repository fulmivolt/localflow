import forge from 'node-forge';
import { generateKeyPair, randomBytes, X509Certificate } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const keyPair = async () => {
  const pair = await promisify(generateKeyPair)('rsa', { modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  return { publicKey: forge.pki.publicKeyFromPem(pair.publicKey), privateKey: forge.pki.privateKeyFromPem(pair.privateKey) };
};
function certificate(keys, name, days) {
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01' + randomBytes(16).toString('hex');
  cert.validity.notBefore = new Date(Date.now() - 300000);
  cert.validity.notAfter = new Date(Date.now() + days * 86400000);
  cert.setSubject([{ name: 'commonName', value: name }]);
  return cert;
}

// Only this directory receives certificate material. Never serve the CA private key.
export async function localCertificate(dataDir, address) {
  const dir = join(dataDir, 'phone-tls');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  let ca, caKey, caPem;
  try {
    caPem = await readFile(join(dir, 'ca.crt'), 'utf8');
    ca = forge.pki.certificateFromPem(caPem);
    caKey = forge.pki.privateKeyFromPem(await readFile(join(dir, 'ca.key'), 'utf8'));
    if (ca.validity.notAfter < new Date(Date.now() + 86400000)) throw new Error('CA scaduta.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const keys = await keyPair();
    ca = certificate(keys, 'LocalFlow local development CA', 3650);
    ca.setIssuer(ca.subject.attributes);
    ca.setExtensions([{ name: 'basicConstraints', cA: true, critical: true, pathLenConstraint: 0 },
      { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true }]);
    ca.sign(keys.privateKey, forge.md.sha256.create());
    caKey = keys.privateKey;
    caPem = forge.pki.certificateToPem(ca);
    await writeFile(join(dir, 'ca.key'), forge.pki.privateKeyToPem(caKey), { mode: 0o600 });
    await writeFile(join(dir, 'ca.crt'), caPem, { mode: 0o600 });
  }
  if (!address) return { ca: caPem, fingerprint: new X509Certificate(caPem).fingerprint256 };
  const keys = await keyPair();
  const cert = certificate(keys, 'LocalFlow LAN', 90);
  cert.setIssuer(ca.subject.attributes);
  cert.setExtensions([{ name: 'basicConstraints', cA: false, critical: true },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
    { name: 'extKeyUsage', serverAuth: true }, { name: 'subjectAltName', altNames: [{ type: 7, ip: address }] }]);
  cert.sign(caKey, forge.md.sha256.create());
  // The short-lived server key remains in memory; restart/changed IP gets a new leaf, same CA.
  return { key: forge.pki.privateKeyToPem(keys.privateKey), cert: forge.pki.certificateToPem(cert),
    ca: caPem, fingerprint: new X509Certificate(caPem).fingerprint256 };
}
