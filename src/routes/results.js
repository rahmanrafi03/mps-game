'use strict';

const express = require('express');
const { isValidGameKey, maxFor } = require('../lib/games');
const { gamePoints } = require('../lib/ranking');
const { cleanText, isUuid } = require('../lib/validate');

/**
 * POST /api/results
 * Body: { playerId, gameKey, score, badge }
 * Sent by the front end when a game's results screen becomes visible.
 *
 * Rules:
 *  - Rejected after the cut-off (server clock, not the phone's).
 *  - One attempt per game: the first submission is kept; later ones are ignored.
 *  - Score must be a whole number from 0 to the game's max.
 */
module.exports = function resultRoutes(db, config) {
  const router = express.Router();
  const findPlayer = db.prepare('SELECT id FROM players WHERE id = ?');
  const insert = db.prepare(`
    INSERT OR IGNORE INTO results (player_id, game_key, score, max, badge, points, completed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const existing = db.prepare(
    'SELECT score, max, badge, points, completed_at FROM results WHERE player_id = ? AND game_key = ?'
  );

  router.post('/', (req, res) => {
    const now = config.now();
    if (now >= config.cutoff) {
      return res.status(403).json({ error: 'closed', message: 'The games closed at 1:00 PM.' });
    }

    const { playerId, gameKey, score, badge } = req.body || {};

    if (!isUuid(playerId) || !findPlayer.get(playerId)) {
      return res.status(404).json({ error: 'unknown_player', message: 'Please register first.' });
    }
    if (!isValidGameKey(gameKey)) {
      return res.status(400).json({ error: 'invalid_game' });
    }
    const max = maxFor(gameKey);
    if (!Number.isInteger(score) || score < 0 || score > max) {
      return res.status(400).json({ error: 'invalid_score', message: `Score must be a whole number from 0 to ${max}.` });
    }
    const cleanBadge = badge == null ? null : cleanText(String(badge), { min: 1, max: 40 });

    const points = gamePoints(score, max);
    const info = insert.run(playerId, gameKey, score, max, cleanBadge, points, now.toISOString());

    if (info.changes === 0) {
      // Already submitted: keep the first result (one attempt per game).
      return res.status(200).json({ accepted: false, reason: 'already_submitted', result: existing.get(playerId, gameKey) });
    }
    res.status(201).json({ accepted: true, points });
  });

  return router;
};
