'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

/**
 * Opens (or creates) the SQLite database and makes sure the tables exist.
 * Pass ':memory:' for tests.
 */
function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');   // better concurrency for many phones at once
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS players (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      org         TEXT NOT NULL,
      created_at  TEXT NOT NULL          -- ISO 8601 UTC, server clock
    );

    CREATE TABLE IF NOT EXISTS results (
      player_id     TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      game_key      TEXT NOT NULL,
      score         INTEGER NOT NULL,
      max           INTEGER NOT NULL,
      badge         TEXT,
      points        REAL NOT NULL,       -- score / max x 100, 1 decimal
      completed_at  TEXT NOT NULL,       -- ISO 8601 UTC, server clock
      PRIMARY KEY (player_id, game_key)  -- one attempt per game
    );

    CREATE INDEX IF NOT EXISTS idx_results_player ON results(player_id);
  `);

  return db;
}

module.exports = { openDatabase };
