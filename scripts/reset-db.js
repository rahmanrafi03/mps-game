'use strict';

/**
 * Deletes ALL players and results. Run once before the event to clear test data:
 *   node --env-file=.env scripts/reset-db.js --yes
 */
const { openDatabase } = require('../src/db');

if (!process.argv.includes('--yes')) {
  console.error('This deletes every player and result. Re-run with --yes to confirm.');
  process.exit(1);
}

const db = openDatabase(process.env.DB_PATH || 'data/games.db');
db.exec('DELETE FROM results; DELETE FROM players;');
db.close();
console.log('Database cleared.');
