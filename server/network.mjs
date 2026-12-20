import os from 'node:os';

/**
 * Ranks IPv4 addresses so typical local Wi-Fi/hotspot ranges appear first.
 */
function lanPriority(ip) {
  if (ip.startsWith('192.168.')) return 0;
  if (ip.startsWith('10.')) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
  return 3;
}

/**
 * Returns all unique non-internal IPv4 addresses on this machine.
 * @returns {string[]}
 */
export function getLanIpv4Addresses() {
  const ifaces = os.networkInterfaces();
  const seen = new Set();

  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        seen.add(info.address);
      }
    }
  }

  return Array.from(seen).sort((a, b) => {
    const pa = lanPriority(a);
    const pb = lanPriority(b);
    if (pa !== pb) return pa - pb;
    return a.localeCompare(b);
  });
}

/**
 * Builds LAN discovery info payload for GET /api/lan-info and startup logs.
 * @param {number} port
 */
export function buildLanInfo(port) {
  const lanIps = getLanIpv4Addresses();
  const protocol = 'https';
  const localhostUrl = `${protocol}://localhost:${port}`;
  const urls = lanIps.map((ip) => `${protocol}://${ip}:${port}`);
  return {
    protocol,
    port,
    localhostUrl,
    lanIps,
    urls,
    primaryUrl: urls[0] ?? localhostUrl,
  };
}
