'use strict';

/**
 * The single source of truth for the 8 games and their maximum scores
 * (spec Section 8.3). Validation and ranking both read from here.
 */
const GAMES = Object.freeze({
  farm:     { name: 'Farm to Home: Save the Tomatoes', max: 1000 }, // have to calculate points as score / max * 100
  cold:     { name: 'Cold Chain Crisis',               max: 100 },
  harbor:   { name: 'Harbor Rush',                     max: 100 },
  lastmile: { name: 'Last Mile Chaos',                 max: 100 },
  fleet:    { name: "Fleet Manager's Day",             max: 100 },
  load:     { name: 'Load Master',                     max: 100 },
  toll:     { name: 'Toll Trivia',                     max: 8 }, // have to calculate points as score / max * 100
  ev:       { name: 'EV Fleet Challenge',              max: 100 },
});

const GAME_KEYS = Object.freeze(Object.keys(GAMES));
const TOTAL_GAMES = GAME_KEYS.length; // 8

function isValidGameKey(key) {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(GAMES, key);
}

function maxFor(key) {
  return isValidGameKey(key) ? GAMES[key].max : null;
}

module.exports = { GAMES, GAME_KEYS, TOTAL_GAMES, isValidGameKey, maxFor };
