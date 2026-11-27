'use strict';

const express = require('express');

/** GET /api/status: is the event open? The front end uses this on load. */
module.exports = function statusRoutes(config) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const now = config.now();
    res.json({
      open: now < config.cutoff,
      serverTime: now.toISOString(),
      cutoff: config.cutoff.toISOString(),
    });
  });

  return router;
};
