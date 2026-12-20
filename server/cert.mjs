import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import selfsigned from 'selfsigned';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CERT_DIR = path.resolve(__dirname, '.cert');
const CERT_PATH = path.join(CERT_DIR, 'cert.pem');
const KEY_PATH = path.join(CERT_DIR, 'key.pem');
const META_PATH = path.join(CERT_DIR, 'meta.json');

function resolveSafeCertFile(fileName) {
  const resolved = path.resolve(CERT_DIR, fileName);
  if (!resolved.startsWith(CERT_DIR + path.sep)) {
    throw new Error('Certificate path escaped base directory');
  }
  return resolved;
}

/**
 * Loads a cached self-signed TLS certificate from /server/.cert, or generates
 * and caches a new one whenever missing or when LAN IPv4 SANs change.
 * @param {string[]} lanIps
 * @returns {Promise<{ key: string, cert: string, regenerated: boolean }>}
 */
export async function loadOrCreateCertificate(lanIps) {
  const sortedIps = Array.from(new Set(['127.0.0.1', ...lanIps])).sort();
  const ipSignature = sortedIps.join(',');

  if (fs.existsSync(CERT_PATH) && fs.existsSync(KEY_PATH) && fs.existsSync(META_PATH)) {
    try {
      const meta = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
      const ageMs = Date.now() - Number(meta.createdAt || 0);
      const maxAgeMs = 300 * 24 * 60 * 60 * 1000;
      if (meta.ipSignature === ipSignature && ageMs < maxAgeMs) {
        return {
          key: fs.readFileSync(resolveSafeCertFile('key.pem'), 'utf8'),
          cert: fs.readFileSync(resolveSafeCertFile('cert.pem'), 'utf8'),
          regenerated: false,
        };
      }
    } catch {
      // Fall through and regenerate cleanly if cached metadata is corrupt.
    }
  }

  fs.mkdirSync(CERT_DIR, { recursive: true, mode: 0o700 });

  const altNames = [
    { type: 2, value: 'localhost' },
    ...sortedIps.map((ip) => ({ type: 7, ip })),
  ];

  const attrs = [{ name: 'commonName', value: 'APEX GP Local Relay' }];
  const generated = await selfsigned.generate(attrs, {
    keySize: 2048,
    algorithm: 'sha256',
    notAfterDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      { name: 'subjectAltName', altNames },
    ],
  });

  const certFile = resolveSafeCertFile('cert.pem');
  const keyFile = resolveSafeCertFile('key.pem');
  const metaFile = resolveSafeCertFile('meta.json');

  fs.writeFileSync(keyFile, generated.private, { encoding: 'utf8', mode: 0o600 });
  fs.writeFileSync(certFile, generated.cert, { encoding: 'utf8', mode: 0o644 });
  fs.writeFileSync(
    metaFile,
    JSON.stringify({ ipSignature, createdAt: Date.now() }, null, 2),
    { encoding: 'utf8', mode: 0o644 }
  );

  return {
    key: generated.private,
    cert: generated.cert,
    regenerated: true,
  };
}
