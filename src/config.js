'use strict';

/**
 * Reads settings from environment variables (loaded from .env by `npm start`).
 * Fails fast at startup if a required secret is missing, so a misconfigured
 * server never goes live by accident.
 */

function required(name) {
  const value = process.env[name];
  if (!value || value.startsWith('change-me')) {
    throw new Error(`Missing or placeholder environment variable: ${name}. See .env.example.`);
  }
  return value;
}

function intFrom(name, fallback) {
  const raw = process.env[name];
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function loadConfig(overrides = {}) {
  const cutoffRaw = overrides.cutoffUtc ?? process.env.CUTOFF_UTC ?? '2026-12-03T07:30:00Z';
  const cutoff = new Date(cutoffRaw);
  if (Number.isNaN(cutoff.getTime())) {
    throw new Error(`CUTOFF_UTC is not a valid date: ${cutoffRaw}`);
  }

  return {
    port: overrides.port ?? intFrom('PORT', 3000),
    // 1:00 PM IST on 3 Dec 2026 = 07:30 UTC. Always compared against the SERVER clock.
    cutoff,
    eventCode: overrides.eventCode ?? required('EVENT_CODE'),
    adminKey: overrides.adminKey ?? required('ADMIN_KEY'),
    dbPath: overrides.dbPath ?? process.env.DB_PATH ?? 'data/games.db',
    trustProxy: overrides.trustProxy ?? process.env.TRUST_PROXY === '1',
    rateLimitApiPerMin: overrides.rateLimitApiPerMin ?? intFrom('RATE_LIMIT_API_PER_MIN', 1500),
    rateLimitRegisterPerMin: overrides.rateLimitRegisterPerMin ?? intFrom('RATE_LIMIT_REGISTER_PER_MIN', 300),
    // Injectable clock so tests can simulate "before" and "after" the cut-off.
    now: overrides.now ?? (() => new Date()),
  };
}

module.exports = { loadConfig };
