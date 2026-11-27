'use strict';

const path = require('node:path');
const express = require('express');
const rateLimit = require('express-rate-limit');

const { loadConfig } = require('./config');
const { openDatabase } = require('./db');
const statusRoutes = require('./routes/status');
const playerRoutes = require('./routes/players');
const resultRoutes = require('./routes/results');
const leaderboardRoutes = require('./routes/leaderboard');
const adminRoutes = require('./routes/admin');

/**
 * Builds the Express app. Kept separate from listen() so tests can create an
 * app with an in-memory database and a fake clock.
 */
function createApp(db, config) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use(express.json({ limit: '10kb' }));

  // Venue Wi-Fi puts many phones behind one IP, so limits are generous.
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: config.rateLimitApiPerMin,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });
  const registerLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: config.rateLimitRegisterPerMin,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });

  app.use('/api', apiLimiter);
  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api/status', statusRoutes(config));
  app.use('/api/players', registerLimiter, playerRoutes(db, config));
  app.use('/api/results', resultRoutes(db, config));
  app.use('/api/leaderboard', leaderboardRoutes(db, config));
  app.use('/api/admin', adminRoutes(db, config));

  // Unknown API paths get JSON, not the HTML page.
  app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }));

  // The games themselves: public/index.html and anything else in public/.
  app.use(express.static(path.join(__dirname, '..', 'public'), {
    extensions: ['html'],
    setHeaders(res, filePath) {
      // Always fetch the latest HTML so fixes reach phones immediately.
      if (filePath.endsWith('.html')) res.set('Cache-Control', 'no-cache');
    },
  }));

  // Bad JSON and unexpected errors.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'invalid_json' });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'too_large' });
    }
    console.error(err);
    res.status(500).json({ error: 'server_error' });
  });

  return app;
}

if (require.main === module) {
  const config = loadConfig();
  const db = openDatabase(config.dbPath);
  const app = createApp(db, config);
  const server = app.listen(config.port, () => {
    console.log(`MPS Summit Games running on http://localhost:${config.port}`);
    console.log(`Cut-off (UTC): ${config.cutoff.toISOString()}`);
  });

  const shutdown = () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createApp };
