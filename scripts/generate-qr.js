'use strict';

/**
 * Makes the venue QR code from the final URL + event code.
 *   node --env-file=.env scripts/generate-qr.js https://games.example.com
 * Writes qr/mps-summit-games-qr.png (large, high error correction for print).
 */
const fs = require('node:fs');
const QRCode = require('qrcode');

const baseUrl = process.argv[2];
if (!baseUrl || !/^https:\/\//.test(baseUrl)) {
  console.error('Usage: node --env-file=.env scripts/generate-qr.js https://your-domain');
  process.exit(1);
}
const code = process.env.EVENT_CODE;
if (!code || code.startsWith('change-me')) {
  console.error('Set EVENT_CODE in .env first.');
  process.exit(1);
}

const url = `${baseUrl.replace(/\/+$/, '')}/?k=${encodeURIComponent(code)}`;
fs.mkdirSync('qr', { recursive: true });
QRCode.toFile('qr/mps-summit-games-qr.png', url, { width: 1200, margin: 2, errorCorrectionLevel: 'H' })
  .then(() => console.log(`QR written to qr/mps-summit-games-qr.png for ${url}`))
  .catch((err) => { console.error(err); process.exit(1); });
