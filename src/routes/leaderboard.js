'use strict';

const express = require('express');
const { loadRanking } = require('../lib/leaderboardData');
const { TOTAL_GAMES, GAME_KEYS } = require('../lib/games');
const { isUuid } = require('../lib/validate');

/**
 * GET /api/leaderboard?player=<id>
 * Returns the top 15 eligible players, the number of registered players
 * (for the "Playing" stat on the home page), and this player's own position.
 * Player ids are never exposed in the public list.
 */
module.exports = function leaderboardRoutes(db, config) {
  const router = express.Router();
  // Results completed after the cut-off are not counted, matching the ranking rules.
  const countByGame = db.prepare(
    'SELECT game_key, COUNT(*) AS count FROM results WHERE completed_at <= ? GROUP BY game_key'
  );

  router.get('/', (req, res) => {
    const { summaries, ranked, playerCount } = loadRanking(db, config.cutoff);

    const top = ranked.slice(0, 15).map((p) => ({
      rank: p.rank,
      name: p.name,
      org: p.org,
      points: p.total,
    }));

    let me = null;
    const playerId = req.query.player;
    if (isUuid(playerId) && summaries.has(playerId)) {
      const s = summaries.get(playerId);
      const r = ranked.find((p) => p.id === playerId);
      me = {
        name: s.name,
        org: s.org,
        gamesCompleted: s.gamesCompleted,
        totalGames: TOTAL_GAMES,
        points: s.total,
        eligible: s.eligible,
        rank: r ? r.rank : null, // null until all 8 games are done
      };
    }

    const gameCounts = Object.fromEntries(GAME_KEYS.map((k) => [k, 0]));
    for (const row of countByGame.all(config.cutoff.toISOString())) {
      if (Object.prototype.hasOwnProperty.call(gameCounts, row.game_key)) gameCounts[row.game_key] = row.count;
    }

    res.set('Cache-Control', 'no-store');
    res.json({
      top,
      playerCount,
      rankedCount: ranked.length,
      gameCounts,
      open: config.now() < config.cutoff,
      me,
    });
  });

  return router;
};
