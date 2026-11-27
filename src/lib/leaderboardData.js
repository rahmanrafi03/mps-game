'use strict';

const { summarisePlayers, rankPlayers } = require('./ranking');

/** Loads everything needed for ranking. Small data set (hundreds of rows). */
function loadRanking(db, cutoff) {
  const players = db.prepare('SELECT id, name, org, created_at FROM players').all();
  const results = db.prepare('SELECT player_id, game_key, points, completed_at FROM results').all();
  const summaries = summarisePlayers(players, results, cutoff);
  const ranked = rankPlayers(summaries);
  return { summaries, ranked, playerCount: players.length };
}

module.exports = { loadRanking };
