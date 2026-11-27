'use strict';

/**
 * Scoring tests for the 8 games (spec Section 7 worked examples + Section 11
 * band boundaries).
 *
 * These run the REAL game code from public/index.html (not a copy of the
 * formulas) inside a Node `vm` with a tiny fake DOM. Each worked example plays
 * the path through the same functions the buttons call (start, choose per
 * stage, show results) and reads the score and band from the results screen.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const SCRIPT = HTML.match(/<script>([\s\S]*?)<\/script>/)[1];

// Exposes the game state objects and lets tests replace an evaluate function
// (function declarations are reassignable bindings in the same script).
const HOOK = `
;globalThis.__T = {
  state, coldState, hb, lm, fm, ld, toll, ev, TOLL_Q,
  get: (name) => eval(name),
  override: (name, fn) => { eval(name + ' = fn'); },
};`;

function fakeElement(id) {
  const classes = new Set();
  return {
    id,
    hidden: false,
    textContent: '',
    innerHTML: '',
    className: '',
    value: '',
    style: {},
    dataset: {},
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      toggle: (c, on) => ((on ?? !classes.has(c)) ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c),
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    scrollIntoView() {},
    getAttribute: () => '',
    setAttribute() {},
    getContext: () => null,
  };
}

/** Loads a fresh copy of the page script. Each call has its own state. */
function loadGame(store = new Map(), env = {}) {
  const listeners = {};
  const els = new Map();
  const document = {
    getElementById: (id) => {
      if (!els.has(id)) els.set(id, fakeElement(id));
      return els.get(id);
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
    hidden: false,
  };
  const ctx = {
    document,
    window: { scrollTo() {} },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    location: { search: '', href: 'http://localhost/', pathname: '/', hash: '' },
    history: { replaceState() {} },
    URL, URLSearchParams, console, Math, JSON, Number, String, Object, Array, Promise,
    MutationObserver: class { observe() {} },
    fetch: env.fetch || (() => Promise.reject(new Error('offline in tests'))),
    setTimeout: env.setTimeout || (() => 0),
    setInterval: env.setInterval || (() => 0),
    clearTimeout: () => {},
    Date: env.Date || Date,
  };
  vm.createContext(ctx);
  vm.runInContext(SCRIPT + HOOK, ctx, { filename: 'public/index.html' });
  const T = ctx.__T;
  const fn = (name) => T.get(name);
  const text = (id) => document.getElementById(id).textContent;
  const tap = () => { const e = { stopped: false, preventDefault() {}, stopPropagation() { this.stopped = true; } }; (listeners.click || []).forEach((f) => f(e)); return e; };
  return { T, fn, text, store, tap, active: (id) => document.getElementById(id).classList.contains('active') };
}

/** Plays a path like "1A, 2B, 3C" through a game's choose function. */
function play(g, startName, chooseName, showName, pathStr) {
  g.fn(startName)();
  for (const step of pathStr.split(',').map((s) => s.trim())) {
    g.fn(chooseName)(Number(step.slice(0, -1)), step.slice(-1));
  }
  g.fn(showName)();
}

// Section 7 band tables, highest first: [threshold, title].
const BANDS = {
  farm:     [[850, 'Supply Chain Champion'], [650, 'Fleet Pro'], [450, 'Learning the Roads'], [250, 'Back to Basics'], [0, 'Try Again, Ravi!']],
  cold:     [[85, 'Cold Chain Champion'], [65, 'Steady Hands'], [45, 'Learning the Cold'], [25, 'Warm Delivery'], [0, 'Try Again, Ravi!']],
  harbor:   [[85, 'Harbour Champion'], [65, 'Dock Pro'], [45, 'Learning the Tides'], [25, 'Late Landing'], [0, 'Try Again, Geetha!']],
  lastmile: [[85, 'Last Mile Champion'], [65, 'City Pro'], [45, 'Finding the Shortcuts'], [25, 'Stuck in Traffic'], [0, 'Try Again, Smita!']],
  fleet:    [[85, 'Fleet Champion'], [65, 'Fleet Pro'], [45, 'Keeping the Wheels Turning'], [25, 'Off Schedule'], [0, 'Try Again, Arun!']],
  load:     [[85, 'Load Master'], [65, 'Packing Pro'], [45, 'Learning the Load'], [25, 'Loose Load'], [0, 'Try Again, Dinesh!']],
  toll:     [[85, 'Toll Expert'], [65, 'Road Smart'], [45, 'On the Toll Road'], [25, 'Still Learning'], [0, 'Try Again']],
  ev:       [[85, 'Battery Champion'], [65, 'Fleet Pro'], [45, 'Learning the Charge'], [25, 'Running Low'], [0, 'Try Again, Nisha!']],
};

const bandFor = (game, score) => BANDS[game].find(([min]) => score >= min)[1];

/** For each band threshold t > 0: score t gets that band, t - 1 gets the next one down. */
function boundaryCases(game) {
  return BANDS[game].filter(([t]) => t > 0).flatMap(([t]) => [t, t - 1]);
}

// ─────────────────────────── Worked examples (Section 7) ───────────────────────────

test('Farm to Home: worked examples', async (t) => {
  await t.test('best path 1A 2A 3A 4A 5A 6B scores 970', () => {
    const g = loadGame();
    play(g, 'startGame', 'makeChoice', 'showResults', '1A, 2A, 3A, 4A, 5A, 6B');
    assert.equal(Math.round(g.T.state.freshness), 88);
    assert.equal(g.T.state.cost, 5800);
    assert.equal(g.text('res-score'), 970);
    assert.equal(g.text('res-badge'), 'Supply Chain Champion');
  });

  await t.test('all-cheap path 1A 2B 3B 4B 5B 6C scores 255', () => {
    const g = loadGame();
    play(g, 'startGame', 'makeChoice', 'showResults', '1A, 2B, 3B, 4B, 5B, 6C');
    assert.equal(Math.round(g.T.state.freshness), 46);
    assert.equal(g.T.state.cost, 2200);
    assert.equal(g.text('res-score'), 255);
    assert.equal(g.text('res-badge'), 'Back to Basics');
  });
});

test('Cold Chain Crisis: worked examples', async (t) => {
  await t.test('best practical path 1A 2A 3B 4B 5B 6A scores 92', () => {
    const g = loadGame();
    play(g, 'startCold', 'coldChoose', 'showColdResults', '1A, 2A, 3B, 4B, 5B, 6A');
    const c = g.T.coldState;
    assert.equal(c.time, 660);
    assert.equal(c.out, 55);
    assert.equal(c.cost, 3000);
    assert.equal(c.rejected, false);
    assert.equal(c.frozen, false);
    assert.equal(g.fn('coldScores')().total, 92);
    assert.equal(g.text('cres-score'), 92);
    assert.equal(g.text('cres-badge'), 'Cold Chain Champion');
  });

  await t.test('freeze trap 1A 2C 3A 4A 5B 6B scores 33, batch frozen', () => {
    const g = loadGame();
    play(g, 'startCold', 'coldChoose', 'showColdResults', '1A, 2C, 3A, 4A, 5B, 6B');
    const c = g.T.coldState;
    assert.equal(c.frozen, true);
    assert.equal(c.time, 510);
    assert.equal(c.out, 75);
    assert.equal(c.cost, 2750);
    assert.equal(g.fn('coldScores')().safe, 0);
    assert.equal(g.text('cres-score'), 33);
  });

  await t.test('rejected at handover 1A 2A 3A 4C 5A 6A: safe = 0', () => {
    const g = loadGame();
    play(g, 'startCold', 'coldChoose', 'showColdResults', '1A, 2A, 3A, 4C, 5A, 6A');
    const c = g.T.coldState;
    assert.equal(c.rejected, true);
    assert.equal(c.time, 540);
    assert.equal(c.out, 190);
    assert.equal(g.fn('coldScores')().safe, 0);
  });
});

test('Harbor Rush: worked examples', async (t) => {
  // Spec v5 lists this path as "... 6B", but 6B is "Drop the small restaurants",
  // which contradicts the example's own result (S arrives at 240, revenue 64,500).
  // The stated result matches 6A exactly, so 6B is a typo in the spec.
  await t.test('best path 1A 2A 3A 4A 5A 6A scores 99 (spec says 6B: typo)', () => {
    const g = loadGame();
    play(g, 'startHarbor', 'harborChoose', 'showHarborResults', '1A, 2A, 3A, 4A, 5A, 6A');
    const r = g.fn('evaluateHarbor')();
    assert.equal(r.onTimePct, 100);
    assert.equal(r.qualityPct, 100);
    assert.equal(r.revenue, 64500);
    assert.equal(g.T.hb.cost, 1750);
    assert.equal(g.text('hres-score'), 99);
    assert.equal(g.text('hres-badge'), 'Harbour Champion');
  });

  await t.test('spec path with 6B drops the small restaurants and scores 89', () => {
    const g = loadGame();
    play(g, 'startHarbor', 'harborChoose', 'showHarborResults', '1A, 2A, 3A, 4A, 5A, 6B');
    assert.equal(g.fn('evaluateHarbor')().statuses.S, 'Not served');
    assert.equal(g.text('hres-score'), 89);
  });

  await t.test('all late 1B 2B 3B 4B 5A 6A scores 0', () => {
    const g = loadGame();
    play(g, 'startHarbor', 'harborChoose', 'showHarborResults', '1B, 2B, 3B, 4B, 5A, 6A');
    const r = g.fn('evaluateHarbor')();
    assert.equal(r.onTimePct, 0);
    assert.equal(r.qualityPct, 0);
    assert.equal(r.marginPct, 0);
    assert.equal(g.text('hres-score'), 0);
  });
});

test('Last Mile Chaos: worked examples', async (t) => {
  await t.test('best path 1B 2B 3C 4A 5C 6A scores 96', () => {
    const g = loadGame();
    play(g, 'startLastMile', 'lmChoose', 'showLastMileResults', '1B, 2B, 3C, 4A, 5C, 6A');
    const r = g.fn('evaluateLastMile')();
    assert.equal(r.onTimePct, 100);
    assert.equal(Math.round(r.firstPct), 93);
    assert.equal(g.T.lm.cost, 320);
    assert.equal(g.text('lmres-score'), 96);
    assert.equal(g.text('lmres-badge'), 'Last Mile Champion');
  });

  await t.test('weak path 1A 2C 3B 4C 5B 6C scores 39', () => {
    const g = loadGame();
    play(g, 'startLastMile', 'lmChoose', 'showLastMileResults', '1A, 2C, 3B, 4C, 5B, 6C');
    const r = g.fn('evaluateLastMile')();
    assert.equal(r.onTimePct, 0);
    assert.equal(Math.round(r.firstPct), 60);
    assert.equal(g.T.lm.cost, 60);
    assert.equal(g.text('lmres-score'), 39);
  });
});

test("Fleet Manager's Day: worked examples", async (t) => {
  await t.test('best path 1B 2B 3C 4A 5C 6C scores 87', () => {
    const g = loadGame();
    play(g, 'startFleet', 'fmChoose', 'showFleetResults', '1B, 2B, 3C, 4A, 5C, 6C');
    const r = g.fn('evaluateFleet')();
    assert.equal(g.T.fm.cost, 2200);
    assert.equal(r.served, 6);
    assert.equal(r.healthPct, 90);
    assert.equal(r.budgetPct, 100);
    assert.equal(g.text('fmres-score'), 87);
    assert.equal(g.text('fmres-badge'), 'Fleet Champion');
  });

  await t.test('weak path 1A 2C 3B 4C 5B 6B scores 53', () => {
    const g = loadGame();
    play(g, 'startFleet', 'fmChoose', 'showFleetResults', '1A, 2C, 3B, 4C, 5B, 6B');
    const r = g.fn('evaluateFleet')();
    assert.equal(r.served, 0);
    assert.equal(r.healthPct, 75);
    assert.equal(g.T.fm.cost, 2300);
    assert.equal(g.text('fmres-score'), 53);
  });
});

test('Load Master: worked examples', async (t) => {
  await t.test('best path 1A 2A 3A 4B 5A scores 100', () => {
    const g = loadGame();
    play(g, 'startLoad', 'ldChoose', 'showLoadResults', '1A, 2A, 3A, 4B, 5A');
    const r = g.fn('evaluateLoad')();
    assert.equal(r.loaded, 11);
    assert.equal(r.cargoPct, 100);
    assert.equal(r.unloadPct, 100);
    assert.equal(g.text('ldres-score'), 100);
    assert.equal(g.text('ldres-badge'), 'Load Master');
  });

  await t.test('glass crushed 1A 2A 3C 4C 5A scores 57', () => {
    const g = loadGame();
    play(g, 'startLoad', 'ldChoose', 'showLoadResults', '1A, 2A, 3C, 4C, 5A');
    const r = g.fn('evaluateLoad')();
    assert.equal(r.loaded, 10);
    assert.equal(g.T.ld.broken, 3);
    assert.equal(r.cargoPct, 0);
    assert.equal(g.text('ldres-score'), 57);
  });
});

test('Toll Trivia: worked examples', async (t) => {
  function answer(g, correctCount) {
    g.fn('startToll')();
    const Q = g.T.TOLL_Q;
    for (let i = 0; i < Q.length; i++) {
      const right = Q[i].a;
      const wrong = ['A', 'B', 'C'].find((l) => l !== right);
      g.fn('tollAnswer')(i < correctCount ? right : wrong);
      g.fn('tollNext')();
    }
  }

  await t.test('8 of 8 = 100%, Toll Expert', () => {
    const g = loadGame();
    answer(g, 8);
    assert.equal(g.text('tres-score'), 8);
    assert.equal(g.text('tres-badge'), 'Toll Expert');
  });

  await t.test('5 of 8 = 62.5%, On the Toll Road', () => {
    const g = loadGame();
    answer(g, 5);
    assert.equal(g.text('tres-score'), 5);
    assert.equal(g.text('tres-badge'), 'On the Toll Road');
  });
});

test('EV Fleet Challenge: worked examples', async (t) => {
  await t.test('best path 1A 2B 3C 4A 5B scores 91', () => {
    const g = loadGame();
    play(g, 'startEV', 'evChoose', 'showEVResults', '1A, 2B, 3C, 4A, 5B');
    assert.equal(g.T.ev.missed, 1);
    assert.equal(g.T.ev.health, 93);
    assert.equal(g.T.ev.cost, 700);
    assert.equal(g.text('evres-score'), 91);
    assert.equal(g.text('evres-badge'), 'Battery Champion');
  });

  await t.test('heavy wear 1B 2A 3B 4B 5C scores 77', () => {
    const g = loadGame();
    play(g, 'startEV', 'evChoose', 'showEVResults', '1B, 2A, 3B, 4B, 5C');
    assert.equal(g.T.ev.missed, 1);
    assert.equal(g.T.ev.health, 82);
    assert.equal(g.T.ev.cost, 650);
    assert.equal(g.text('evres-score'), 77);
  });
});

// ─────────────────────────── Band boundaries (Section 11) ───────────────────────────

// Games whose results screen reads the score from an evaluate function:
// replace only the total and check the band the real results screen picks.
const VIA_EVALUATE = [
  { game: 'cold', evalName: 'coldScores', key: 'total', show: 'showColdResults', scoreId: 'cres-score', badgeId: 'cres-badge' },
  { game: 'harbor', evalName: 'evaluateHarbor', key: 'total', show: 'showHarborResults', scoreId: 'hres-score', badgeId: 'hres-badge' },
  { game: 'lastmile', evalName: 'evaluateLastMile', key: 'total', show: 'showLastMileResults', scoreId: 'lmres-score', badgeId: 'lmres-badge' },
  { game: 'fleet', evalName: 'evaluateFleet', key: 'total', show: 'showFleetResults', scoreId: 'fmres-score', badgeId: 'fmres-badge' },
  { game: 'load', evalName: 'evaluateLoad', key: 'total100', show: 'showLoadResults', scoreId: 'ldres-score', badgeId: 'ldres-badge' },
];

for (const c of VIA_EVALUATE) {
  test(`${c.game}: band boundaries`, async (t) => {
    for (const score of boundaryCases(c.game)) {
      await t.test(`score ${score} -> ${bandFor(c.game, score)}`, () => {
        const g = loadGame();
        const real = g.fn(c.evalName);
        g.T.override(c.evalName, () => ({ ...real(), [c.key]: score }));
        g.fn(c.show)();
        assert.equal(Number(g.text(c.scoreId)), score);
        assert.equal(g.text(c.badgeId), bandFor(c.game, score));
      });
    }
  });
}

/**
 * Farm and EV compute the score inside the results function, so we sweep the
 * real state (cost) and collect every score -> band pair the game produces.
 */
function sweep(configs, run) {
  const seen = new Map();
  for (const cfg of configs) {
    for (let cost = cfg.from; cost <= cfg.to; cost += cfg.step) {
      const { score, badge } = run(cfg, cost);
      seen.set(score, badge);
    }
  }
  return seen;
}

test('Farm to Home: band boundaries (849/850, 649/650, 449/450, 249/250)', () => {
  const g = loadGame();
  const seen = sweep(
    [
      { freshness: 88, time: 8, from: 0, to: 50400, step: 5 },   // scores ~276 to 976
      { freshness: 40, time: 8, from: 0, to: 12600, step: 5 },   // scores ~180 to 376
    ],
    (cfg, cost) => {
      g.fn('resetState')();
      Object.assign(g.T.state, { freshness: cfg.freshness, time: cfg.time, cost, priceFactor: 1 });
      g.fn('showResults')();
      return { score: Number(g.text('res-score')), badge: g.text('res-badge') };
    }
  );
  for (const score of boundaryCases('farm')) {
    assert.ok(seen.has(score), `sweep did not produce score ${score}`);
    assert.equal(seen.get(score), bandFor('farm', score), `score ${score}`);
  }
});

test('EV Fleet Challenge: band boundaries', () => {
  const g = loadGame();
  const seen = sweep(
    [
      { missed: 0, health: 95, from: 0, to: 2500, step: 1 },   // scores 70 to 100
      { missed: 0, health: 70, from: 0, to: 2500, step: 1 },   // scores 35 to 65
      { missed: 12, health: 95, from: 0, to: 2500, step: 1 },  // scores 35 to 65
      { missed: 12, health: 70, from: 0, to: 2500, step: 1 },  // scores 0 to 30
    ],
    (cfg, cost) => {
      g.fn('startEV')();
      Object.assign(g.T.ev, { missed: cfg.missed, health: cfg.health, cost });
      g.fn('showEVResults')();
      return { score: Number(g.text('evres-score')), badge: g.text('evres-badge') };
    }
  );
  for (const score of boundaryCases('ev')) {
    assert.ok(seen.has(score), `sweep did not produce score ${score}`);
    assert.equal(seen.get(score), bandFor('ev', score), `score ${score}`);
  }
});

test('Toll Trivia: every score 0 to 8 gets the right band (7 of 8 and 8 of 8)', () => {
  for (let s = 0; s <= 8; s++) {
    const g = loadGame();
    g.fn('startToll')();
    g.T.toll.score = s;
    g.fn('showTollResults')();
    assert.equal(g.text('tres-badge'), bandFor('toll', (s / 8) * 100), `${s} of 8`);
  }
});

// ─────────────────────────── All-or-nothing rules (Section 11) ───────────────────────────

test("Fleet Manager's Day: budget is all-or-nothing at 3,000 / 3,001", () => {
  const g = loadGame();
  g.fn('startFleet')();
  g.T.fm.cost = 3000;
  assert.equal(g.fn('evaluateFleet')().budgetPct, 100);
  g.T.fm.cost = 3001;
  assert.equal(g.fn('evaluateFleet')().budgetPct, 0);
});

test('Cold Chain Crisis: frozen or rejected batch has safe = 0', () => {
  const g = loadGame();
  g.fn('startCold')();
  Object.assign(g.T.coldState, { loss: 0, frozen: true, rejected: false });
  assert.equal(g.fn('coldScores')().safe, 0);
  Object.assign(g.T.coldState, { frozen: false, rejected: true });
  assert.equal(g.fn('coldScores')().safe, 0);
  Object.assign(g.T.coldState, { frozen: false, rejected: false });
  assert.equal(g.fn('coldScores')().safe, 100);
});

// ─────────────────────────── No restart after answering ───────────────────────────

test('No restart: going back to the intro and pressing Start keeps the answers', async (t) => {
  await t.test('Farm: answer stage 1, Start again -> same state, back on stage 1', () => {
    const g = loadGame();
    g.fn('startGame')();
    g.fn('makeChoice')(1, 'C');
    const after = JSON.stringify(g.T.state);
    g.fn('goTo')('screen-intro');
    g.fn('startGame')();
    assert.equal(JSON.stringify(g.T.state), after);
    assert.ok(g.active('screen-stage-1'));
  });

  await t.test('Cold: two stages answered, Start resumes on stage 2', () => {
    const g = loadGame();
    g.fn('startCold')();
    g.fn('coldChoose')(1, 'B');
    g.fn('coldChoose')(2, 'C');
    const after = JSON.stringify(g.T.coldState);
    g.fn('startCold')();
    assert.equal(JSON.stringify(g.T.coldState), after);
    assert.ok(g.active('screen-cold-2'));
  });

  await t.test('page reload mid-game: Start replays saved answers, score unchanged', () => {
    const first = loadGame();
    first.fn('startEV')();
    first.fn('evChoose')(1, 'B');
    first.fn('evChoose')(2, 'A');
    const reloaded = loadGame(first.store); // same localStorage, fresh page
    reloaded.fn('startEV')();
    assert.equal(reloaded.T.ev.health, first.T.ev.health);
    assert.equal(reloaded.T.ev.cost, first.T.ev.cost);
    for (const step of ['3B', '4B', '5C']) reloaded.fn('evChoose')(Number(step[0]), step[1]);
    reloaded.fn('showEVResults')();
    assert.equal(reloaded.text('evres-score'), 77); // spec heavy-wear path 1B 2A 3B 4B 5C
  });

  await t.test('Toll: answered questions stay answered after Start', () => {
    const g = loadGame();
    g.fn('startToll')();
    const right = g.T.TOLL_Q[0].a;
    g.fn('tollAnswer')(right);
    g.fn('tollNext')();
    g.fn('startToll')();
    assert.equal(g.T.toll.index, 1);
    assert.equal(g.T.toll.score, 1);
  });

  await t.test('finishing a game clears its progress record', () => {
    const g = loadGame();
    play(g, 'startLoad', 'ldChoose', 'showLoadResults', '1A, 2A, 3A, 4B, 5A');
    g.fn('saveGameResult')(g.fn('GAME_LIST').find((x) => x.key === 'load'));
    const progress = JSON.parse(g.store.get('mps_progress') || '{}');
    assert.equal(progress.load, undefined);
  });
});

// ─────────────────────────── 1:00 PM cut-off (spec 4.5, O-12) ───────────────────────────

function clockEnv({ phoneOffsetMs = 0, open = true, cutoffInMs = 60000 }) {
  // Server time is fixed at SERVER_T; the phone clock may be wrong by phoneOffsetMs.
  const SERVER_T = Date.parse('2026-12-03T07:29:00Z');
  let phoneNow = SERVER_T + phoneOffsetMs;
  const FakeDate = class extends Date { static now() { return phoneNow; } };
  const timers = [];
  const env = {
    Date: FakeDate,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    fetch: async (url) => {
      if (String(url).startsWith('/api/status')) {
        const serverNow = phoneNow - phoneOffsetMs;
        return { ok: true, json: async () => ({
          open: open && serverNow < SERVER_T + cutoffInMs,
          serverTime: new Date(serverNow).toISOString(),
          cutoff: new Date(SERVER_T + cutoffInMs).toISOString(),
        }) };
      }
      throw new Error('offline');
    },
  };
  return { env, timers, advance: (ms) => { phoneNow += ms; } };
}

const flush = () => new Promise((r) => setImmediate(r));

test('Cut-off: closed on load when the server says closed', async () => {
  const c = clockEnv({ open: false });
  const g = loadGame(new Map(), c.env);
  await flush(); await flush();
  assert.equal(g.fn('gamesClosed'), true);
});

test('Cut-off: open before 1 PM, closes on the first tap after it', async () => {
  const c = clockEnv({ cutoffInMs: 60000 });
  const g = loadGame(new Map(), c.env);
  await flush(); await flush();
  assert.equal(g.fn('gamesClosed'), false);
  assert.equal(g.tap().stopped, false);       // 12:59: taps work
  c.advance(61000);                           // now 1:00:01 PM
  assert.equal(g.tap().stopped, true);        // tap is blocked
  assert.equal(g.fn('gamesClosed'), true);
});

test('Cut-off: a timer is set for the cut-off and closes an idle page', async () => {
  const c = clockEnv({ cutoffInMs: 60000 });
  const g = loadGame(new Map(), c.env);
  await flush(); await flush();
  const t = c.timers.find((x) => x.ms >= 60000 && x.ms <= 62000);
  assert.ok(t, 'timer scheduled at the cut-off');
  c.advance(61000);
  t.fn();
  await flush(); await flush();
  assert.equal(g.fn('gamesClosed'), true);
});

test('Cut-off: a phone clock set to the past does not keep the games open', async () => {
  const c = clockEnv({ cutoffInMs: 60000, phoneOffsetMs: -3 * 3600 * 1000 }); // phone 3 h behind
  const g = loadGame(new Map(), c.env);
  await flush(); await flush();
  c.advance(61000);
  assert.equal(g.tap().stopped, true);
  assert.equal(g.fn('gamesClosed'), true);
});
