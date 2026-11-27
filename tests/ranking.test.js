'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { gamePoints, summarisePlayers, rankPlayers } = require('../src/lib/ranking');
const { GAMES, GAME_KEYS } = require('../src/lib/games');

const CUTOFF = new Date('2026-12-03T07:30:00Z');

function player(id, createdAt = '2026-12-03T03:00:00.000Z') {
  return { id, name: `Player ${id}`, org: 'Org', created_at: createdAt };
}

function result(playerId, gameKey, score, completedAt) {
  return {
    player_id: playerId,
    game_key: gameKey,
    points: gamePoints(score, GAMES[gameKey].max),
    completed_at: completedAt,
  };
}

/** All 8 games for one player, finishing at `lastAt`. */
function fullSet(playerId, scores, lastAt) {
  return GAME_KEYS.map((key, i) =>
    result(playerId, key, scores[key], i === GAME_KEYS.length - 1 ? lastAt : '2026-12-03T04:00:00.000Z')
  );
}

const SPEC_EXAMPLE = { farm: 970, cold: 92, harbor: 99, lastmile: 96, fleet: 87, load: 100, toll: 5, ev: 91 };

test('gamePoints: matches spec rounding', () => {
  assert.equal(gamePoints(970, 1000), 97.0);
  assert.equal(gamePoints(5, 8), 62.5);
  assert.equal(gamePoints(1, 3), 33.3);
  assert.equal(gamePoints(100, 100), 100);
  assert.equal(gamePoints(0, 100), 0);
});

test('Section 8.4 worked example totals 724.5', () => {
  const s = summarisePlayers([player('a')], fullSet('a', SPEC_EXAMPLE, '2026-12-03T05:00:00.000Z'), CUTOFF);
  const a = s.get('a');
  assert.equal(a.total, 724.5);
  assert.equal(a.gamesCompleted, 8);
  assert.equal(a.eligible, true);
});

test('players with fewer than 8 games are not ranked', () => {
  const partial = fullSet('b', SPEC_EXAMPLE, '2026-12-03T05:00:00.000Z').slice(0, 7);
  const s = summarisePlayers([player('b')], partial, CUTOFF);
  assert.equal(s.get('b').eligible, false);
  assert.deepEqual(rankPlayers(s), []);
});

test('higher total ranks first', () => {
  const better = { ...SPEC_EXAMPLE, toll: 8 };
  const players = [player('low'), player('high')];
  const results = [
    ...fullSet('low', SPEC_EXAMPLE, '2026-12-03T05:00:00.000Z'),
    ...fullSet('high', better, '2026-12-03T06:00:00.000Z'),
  ];
  const ranked = rankPlayers(summarisePlayers(players, results, CUTOFF));
  assert.deepEqual(ranked.map((p) => p.id), ['high', 'low']);
  assert.deepEqual(ranked.map((p) => p.rank), [1, 2]);
});

test('tie-break: earlier 8th-game completion ranks higher', () => {
  const players = [player('late'), player('early')];
  const results = [
    ...fullSet('late', SPEC_EXAMPLE, '2026-12-03T06:30:00.000Z'),
    ...fullSet('early', SPEC_EXAMPLE, '2026-12-03T05:15:00.000Z'),
  ];
  const ranked = rankPlayers(summarisePlayers(players, results, CUTOFF));
  assert.deepEqual(ranked.map((p) => p.id), ['early', 'late']);
});

test('results after the cut-off are ignored', () => {
  const results = fullSet('c', SPEC_EXAMPLE, '2026-12-03T07:31:00.000Z');
  const s = summarisePlayers([player('c')], results, CUTOFF);
  assert.equal(s.get('c').gamesCompleted, 7);
  assert.equal(s.get('c').eligible, false);
});
