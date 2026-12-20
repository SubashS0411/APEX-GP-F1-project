import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import qrcode from 'qrcode';
import { loadOrCreateCertificate } from './cert.mjs';
import { buildLanInfo } from './network.mjs';
import { attachRelayServer } from './relay.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number.parseInt(process.env.PORT || '3000', 10) || 3000;

async function main() {
  const lanInfo = buildLanInfo(PORT);
  const certData = await loadOrCreateCertificate(lanInfo.lanIps);

  const app = express();
  app.disable('x-powered-by');

  // Expose LAN discovery endpoint so the host page builds QR codes with the LAN IP, never localhost
  app.get('/api/lan-info', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildLanInfo(PORT));
  });

  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR, { maxAge: '1h' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      const indexFile = path.resolve(DIST_DIR, 'index.html');
      if (indexFile.startsWith(DIST_DIR + path.sep) && fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build missing. Run npm run party first.');
      }
    });
  } else {
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res
        .status(503)
        .type('text/plain')
        .send('Built game (/dist) not found. Run "npm run party" to build and launch.');
    });
  }

  const httpsServer = https.createServer(
    { key: certData.key, cert: certData.cert },
    app
  );

  // Also ensure TCP_NODELAY on underlying HTTPS sockets for lowest latency WS frames
  httpsServer.on('connection', (socket) => {
    socket.setNoDelay(true);
  });

  attachRelayServer(httpsServer, { path: '/ws' });

  httpsServer.listen(PORT, '0.0.0.0', async () => {
    const fresh = buildLanInfo(PORT);
    console.log('');
    console.log('APEX GP — Local Wi-Fi Party Server');
    console.log('──────────────────────────────────────────────────────────');
    console.log(`TLS cert : ${certData.regenerated ? 'generated & cached in /server/.cert' : 'loaded from /server/.cert'}`);
    console.log(`Local    : ${fresh.localhostUrl}`);
    if (fresh.urls.length > 0) {
      for (const u of fresh.urls) {
        console.log(`LAN      : ${u}`);
      }
      try {
        const qr = await qrcode.toString(fresh.urls[0], { type: 'terminal', small: true });
        console.log('');
        console.log(`Scan on phone (same Wi-Fi) → ${fresh.urls[0]}`);
        console.log(qr);
      } catch {
        // Non-fatal if terminal does not support QR rendering
      }
    } else {
      console.log('LAN      : No external IPv4 interface detected (connect to Wi-Fi or hotspot).');
    }
    console.log('WebSocket: wss://<host>:' + PORT + '/ws');
    console.log('Note     : Accept the self-signed certificate once per device.');
    console.log('──────────────────────────────────────────────────────────');
    console.log('');
  });
}

main().catch((err) => {
  console.error('Failed to start party relay server:', err);
  process.exit(1);
});
