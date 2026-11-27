'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/db');
const { loadConfig } = require('../src/config');
const { createApp } = require('../src/server');

const EVENT_CODE = 'test-event';
const ADMIN_KEY = 'test-admin-key';

/** Starts the app on a random port with an in-memory DB and a controllable clock. */
async function startServer() {
  let now = new Date('2026-12-03T05:00:00Z');
  const config = loadConfig({
    eventCode: EVENT_CODE,
    adminKey: ADMIN_KEY,
    dbPath: ':memory:',
    cutoffUtc: '2026-12-03T07:30:00Z',
    now: () => now,
  });
  const db = openDatabase(':memory:');
  const app = createApp(db, config);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    setNow: (iso) => { now = new Date(iso); },
    close: () => new Promise((r) => server.close(() => { db.close(); r(); })),
  };
}

async function post(base, path, body) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

async function register(base, name = 'Asha Rao', org = 'Acme Logistics') {
  return post(base, '/api/players', { name, org, eventCode: EVENT_CODE });
}

const ALL = { farm: 970, cold: 92, harbor: 99, lastmile: 96, fleet: 87, load: 100, toll: 5, ev: 91 };

test('API: full player journey', async (t) => {
  const srv = await startServer();
  t.after(srv.close);

  await t.test('status is open before the cut-off', async () => {
    const res = await fetch(srv.base + '/api/status');
    const body = await res.json();
    assert.equal(body.open, true);
  });

  await t.test('registration rejects a wrong event code', async () => {
    const r = await post(srv.base, '/api/players', { name: 'X Y', org: 'Org', eventCode: 'wrong' });
    assert.equal(r.status, 403);
  });

  await t.test('registration rejects empty fields', async () => {
    const r = await post(srv.base, '/api/players', { name: ' ', org: 'Org', eventCode: EVENT_CODE });
    assert.equal(r.status, 400);
  });

  await t.test('registration strips HTML characters', async () => {
    const r = await register(srv.base, '<b>Ravi</b>', 'Org "One"');
    assert.equal(r.status, 201);
    assert.equal(r.body.name, 'bRavi/b');
    assert.equal(r.body.org, 'Org One');
  });

  const reg = await register(srv.base);
  assert.equal(reg.status, 201);
  const playerId = reg.body.playerId;

  await t.test('rejects an unknown game and an out-of-range score', async () => {
    assert.equal((await post(srv.base, '/api/results', { playerId, gameKey: 'garage', score: 50 })).status, 400);
    assert.equal((await post(srv.base, '/api/results', { playerId, gameKey: 'toll', score: 9 })).status, 400);
    assert.equal((await post(srv.base, '/api/results', { playerId, gameKey: 'cold', score: 50.5 })).status, 400);
  });

  await t.test('rejects an unregistered player', async () => {
    const r = await post(srv.base, '/api/results', {
      playerId: '00000000-0000-4000-8000-000000000000', gameKey: 'cold', score: 50,
    });
    assert.equal(r.status, 404);
  });

  await t.test('first submission wins, second is ignored', async () => {
    const first = await post(srv.base, '/api/results', { playerId, gameKey: 'farm', score: 970, badge: 'Supply Chain Champion' });
    assert.equal(first.status, 201);
    assert.equal(first.body.points, 97);
    const second = await post(srv.base, '/api/results', { playerId, gameKey: 'farm', score: 1000 });
    assert.equal(second.status, 200);
    assert.equal(second.body.accepted, false);
    assert.equal(second.body.result.score, 970);
  });

  await t.test('not ranked until all 8 games are done', async () => {
    const res = await fetch(`${srv.base}/api/leaderboard?player=${playerId}`);
    const body = await res.json();
    assert.equal(body.me.gamesCompleted, 1);
    assert.equal(body.me.rank, null);
    assert.equal(body.top.length, 0);
  });

  await t.test('ranked after all 8 games with the spec total', async () => {
    for (const [gameKey, score] of Object.entries(ALL)) {
      if (gameKey === 'farm') continue;
      const r = await post(srv.base, '/api/results', { playerId, gameKey, score });
      assert.equal(r.status, 201, gameKey);
    }
    const body = await (await fetch(`${srv.base}/api/leaderboard?player=${playerId}`)).json();
    assert.equal(body.me.points, 724.5);
    assert.equal(body.me.rank, 1);
    assert.equal(body.top[0].name, 'Asha Rao');
    assert.equal(body.top[0].points, 724.5);
    assert.equal(body.playerCount, 2);
    assert.ok(!('id' in body.top[0]), 'player ids must not be public');
  });

  await t.test('admin endpoints need the key', async () => {
    assert.equal((await fetch(srv.base + '/api/admin/top5')).status, 401);
    const ok = await fetch(srv.base + '/api/admin/top5', { headers: { 'x-admin-key': ADMIN_KEY } });
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.equal(body.final, false);
    assert.equal(body.top5[0].points, 724.5);
    const csv = await fetch(`${srv.base}/api/admin/export.csv?key=${ADMIN_KEY}`);
    assert.equal(csv.status, 200);
    assert.match(await csv.text(), /Asha Rao/);
  });

  await t.test('everything is rejected after the cut-off', async () => {
    srv.setNow('2026-12-03T07:30:00Z');
    const status = await (await fetch(srv.base + '/api/status')).json();
    assert.equal(status.open, false);
    assert.equal((await register(srv.base, 'Late Comer')).status, 403);
    const second = await register(srv.base); // just to be sure
    assert.equal(second.status, 403);
    const top5 = await (await fetch(srv.base + '/api/admin/top5', { headers: { 'x-admin-key': ADMIN_KEY } })).json();
    assert.equal(top5.final, true);
  });
});

test('API: leaderboard gameCounts', async (t) => {
  const srv = await startServer();
  t.after(srv.close);
  const KEYS = ['farm', 'cold', 'harbor', 'lastmile', 'fleet', 'load', 'toll', 'ev'];
  const counts = async () => (await (await fetch(srv.base + '/api/leaderboard')).json()).gameCounts;

  await t.test('has all 8 keys and starts at 0', async () => {
    const c = await counts();
    assert.deepEqual(Object.keys(c).sort(), [...KEYS].sort());
    for (const k of KEYS) assert.equal(c[k], 0);
  });

  const { body: p } = await register(srv.base);

  await t.test('goes up by 1 after a result is submitted', async () => {
    const r = await post(srv.base, '/api/results', { playerId: p.playerId, gameKey: 'farm', score: 970, badge: 'x' });
    assert.equal(r.status, 201);
    const c = await counts();
    assert.equal(c.farm, 1);
    assert.equal(c.cold, 0);
  });

  await t.test('a duplicate submission does not increase the count', async () => {
    const r = await post(srv.base, '/api/results', { playerId: p.playerId, gameKey: 'farm', score: 500, badge: 'x' });
    assert.equal(r.body.accepted, false);
    assert.equal((await counts()).farm, 1);
  });
});

test('API: unknown API path returns JSON 404', async (t) => {
  const srv = await startServer();
  t.after(srv.close);
  const res = await fetch(srv.base + '/api/nope');
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error, 'not_found');
});
