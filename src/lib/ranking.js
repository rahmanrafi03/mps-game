'use strict';

const { TOTAL_GAMES } = require('./games');

/**
 * Pure ranking logic (spec Section 8.4). No Express, no database:
 * easy to unit test.
 */

/** Points for one game: best % rounded to one decimal place, max 100. */
function gamePoints(score, max) {
  if (!(max > 0)) return 0;
  const pct = (score / max) * 100;
  return Math.round(Math.min(Math.max(pct, 0), 100) * 10) / 10;
}

/** Round a total to one decimal place, avoiding floating-point noise. */
function round1(n) {
  return Math.round(n * 10) / 10;
}

/**
 * Build a per-player summary from raw rows.
 *
 * @param {Array<{id,name,org,created_at}>} players
 * @param {Array<{player_id,game_key,points,completed_at}>} results
 * @param {Date} cutoff  Results completed after this are ignored (defensive;
 *                       the API already rejects them).
 */
function summarisePlayers(players, results, cutoff) {
  const cutoffIso = cutoff.toISOString();
  const byPlayer = new Map();

  for (const p of players) {
    byPlayer.set(p.id, {
      id: p.id,
      name: p.name,
      org: p.org,
      createdAt: p.created_at,
      total: 0,
      gamesCompleted: 0,
      lastCompletedAt: null,
    });
  }

  for (const r of results) {
    const s = byPlayer.get(r.player_id);
    if (!s) continue;
    if (r.completed_at > cutoffIso) continue;
    s.total += r.points;
    s.gamesCompleted += 1;
    if (!s.lastCompletedAt || r.completed_at > s.lastCompletedAt) {
      s.lastCompletedAt = r.completed_at;
    }
  }

  for (const s of byPlayer.values()) {
    s.total = round1(s.total);
    s.eligible = s.gamesCompleted === TOTAL_GAMES;
  }
  return byPlayer;
}

/**
 * Rank eligible players: highest total first; ties broken by the earlier
 * completion of their 8th game; then by registration time and id so the
 * order is always deterministic.
 */
function rankPlayers(summaries) {
  const eligible = [...summaries.values()].filter((s) => s.eligible);
  eligible.sort((a, b) =>
    b.total - a.total ||
    a.lastCompletedAt.localeCompare(b.lastCompletedAt) ||
    a.createdAt.localeCompare(b.createdAt) ||
    a.id.localeCompare(b.id)
  );
  return eligible.map((s, i) => ({ ...s, rank: i + 1 }));
}

module.exports = { gamePoints, round1, summarisePlayers, rankPlayers };
