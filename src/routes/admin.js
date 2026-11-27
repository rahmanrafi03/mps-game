'use strict';

const express = require('express');
const { loadRanking } = require('../lib/leaderboardData');
const { GAME_KEYS } = require('../lib/games');
const { safeEqual } = require('./players');

/**
 * Admin endpoints for the event team. Protected by ADMIN_KEY, sent either as
 * the `x-admin-key` header or the `?key=` query (handy for a browser download).
 *
 *   GET /api/admin/top5        Top 5 eligible players (final after the cut-off)
 *   GET /api/admin/export.csv  Every player with per-game points and rank
 */
module.exports = function adminRoutes(db, config) {
  const router = express.Router();

  router.use((req, res, next) => {
    const key = req.get('x-admin-key') || req.query.key;
    if (!safeEqual(key, config.adminKey)) {
      return res.status(401).json({ error: 'unauthorised' });
    }
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/top5', (req, res) => {
    const { ranked } = loadRanking(db, config.cutoff);
    res.json({
      final: config.now() >= config.cutoff,
      cutoff: config.cutoff.toISOString(),
      generatedAt: config.now().toISOString(),
      top5: ranked.slice(0, 5).map((p) => ({
        rank: p.rank,
        name: p.name,
        org: p.org,
        points: p.total,
        finishedAt: p.lastCompletedAt,
      })),
    });
  });

  router.get('/export.csv', (req, res) => {
    const { summaries, ranked } = loadRanking(db, config.cutoff);
    const rankById = new Map(ranked.map((p) => [p.id, p.rank]));

    const rows = db.prepare('SELECT player_id, game_key, points FROM results').all();
    const pointsByPlayer = new Map();
    for (const r of rows) {
      if (!pointsByPlayer.has(r.player_id)) pointsByPlayer.set(r.player_id, {});
      pointsByPlayer.get(r.player_id)[r.game_key] = r.points;
    }

    const header = ['rank', 'name', 'org', ...GAME_KEYS, 'total', 'games_completed', 'eligible', 'finished_at', 'registered_at'];
    const lines = [header.join(',')];

    const all = [...summaries.values()].sort((a, b) =>
      (rankById.get(a.id) ?? Infinity) - (rankById.get(b.id) ?? Infinity) || b.total - a.total
    );
    for (const s of all) {
      const pts = pointsByPlayer.get(s.id) || {};
      lines.push([
        rankById.get(s.id) ?? '',
        s.name,
        s.org,
        ...GAME_KEYS.map((k) => pts[k] ?? ''),
        s.total,
        s.gamesCompleted,
        s.eligible ? 'yes' : 'no',
        s.lastCompletedAt ?? '',
        s.createdAt,
      ].map(csvCell).join(','));
    }

    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="mps-summit-games-results.csv"');
    res.send('\uFEFF' + lines.join('\r\n')); // BOM so Excel reads UTF-8 names correctly
  });

  return router;
};

/** Escape for CSV and block spreadsheet formula injection from typed names. */
function csvCell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

module.exports.csvCell = csvCell;
