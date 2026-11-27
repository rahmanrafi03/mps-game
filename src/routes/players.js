'use strict';

const crypto = require('node:crypto');
const express = require('express');
const { cleanText } = require('../lib/validate');

/**
 * POST /api/players
 * Body: { name, org, eventCode }
 * Called by the registration form that opens after scanning the venue QR.
 */
module.exports = function playerRoutes(db, config) {
  const router = express.Router();
  const insert = db.prepare(
    'INSERT INTO players (id, name, org, created_at) VALUES (?, ?, ?, ?)'
  );

  router.post('/', (req, res) => {
    const now = config.now();
    if (now >= config.cutoff) {
      return res.status(403).json({ error: 'closed', message: 'The games closed at 1:00 PM.' });
    }

    const { name, org, eventCode } = req.body || {};

    if (!safeEqual(eventCode, config.eventCode)) {
      return res.status(403).json({ error: 'bad_event_code', message: 'Please scan the QR code at the venue.' });
    }

    const cleanName = cleanText(name);
    const cleanOrg = cleanText(org);
    if (!cleanName || !cleanOrg) {
      return res.status(400).json({
        error: 'invalid_input',
        message: 'Name and organisation must each be 2 to 60 characters.',
        fields: { name: !cleanName, org: !cleanOrg },
      });
    }

    const id = crypto.randomUUID();
    insert.run(id, cleanName, cleanOrg, now.toISOString());
    res.status(201).json({ playerId: id, name: cleanName, org: cleanOrg });
  });

  return router;
};

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

module.exports.safeEqual = safeEqual;
