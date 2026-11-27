# MPS Summit Games

Mobile-first games for the MPS Summit (3 December 2026, Bangalore).
One plain HTML file (no framework) served by a small Node.js backend that
handles registration, results, the leaderboard and the 1:00 PM IST cut-off.

Spec: `docs/2026-11-26-mps-summit-games-requirements-v5.docx`

## Setup

Requires Node.js 20.6 or newer (`node -v`).

```bash
npm install
cp .env.example .env        # then edit EVENT_CODE and ADMIN_KEY
cp /path/to/2026-12-03-mps-summit-games-app-v1.html public/index.html
npm start                   # http://localhost:3000/?k=<EVENT_CODE>
npm test                    # unit + API tests
```

`npm run dev` restarts the server automatically when files change.

The prototype file is renamed to `public/index.html` so it opens at the root
URL. The original name was `2026-12-03-mps-summit-games-app-v1.html`.

## Environment variables

| Variable | Purpose |
|---|---|
| `PORT` | Server port (default 3000) |
| `CUTOFF_UTC` | Games close. 1:00 PM IST on 3 Dec 2026 = `2026-12-03T07:30:00Z` |
| `EVENT_CODE` | Code in the QR URL (`?k=`). Registration needs it |
| `ADMIN_KEY` | Secret for admin endpoints |
| `DB_PATH` | SQLite file (default `data/games.db`) |
| `TRUST_PROXY` | `1` when behind Nginx / a cloud load balancer |
| `RATE_LIMIT_API_PER_MIN`, `RATE_LIMIT_REGISTER_PER_MIN` | Per-IP limits. Keep generous: venue Wi-Fi shares one IP |

## API

All times use the **server** clock. Phone clocks are never trusted.

| Method | Path | Body / query | Notes |
|---|---|---|---|
| GET | `/api/health` | | `{ ok: true }` |
| GET | `/api/status` | | `{ open, serverTime, cutoff }` |
| POST | `/api/players` | `{ name, org, eventCode }` | 201 `{ playerId, name, org }`. 403 if wrong code or closed. 400 if name/org not 2 to 60 chars |
| POST | `/api/results` | `{ playerId, gameKey, score, badge }` | 201 `{ accepted: true, points }`. 200 `{ accepted: false }` if already submitted. 403 after cut-off |
| GET | `/api/leaderboard?player=ID` | | `{ top[15], playerCount, rankedCount, gameCounts, open, me }`. `gameCounts` = players who finished each game before the cut-off, all 8 keys, e.g. `{ farm: 12, cold: 0, … }` |
| GET | `/api/admin/top5` | header `x-admin-key` or `?key=` | Top 5. `final: true` after the cut-off |
| GET | `/api/admin/export.csv` | header `x-admin-key` or `?key=` | All players, per-game points, rank |

Game keys and max scores (spec 8.3): `farm` 1000, `toll` 8, and
`cold`, `harbor`, `lastmile`, `fleet`, `load`, `ev` 100.

### Scoring and ranking (spec 8.4)

- Game points = score / max x 100, rounded to 1 decimal. Max 100 per game.
- Total = sum of 8 game points. Max 800.
- Only players who finished all 8 games before the cut-off are ranked.
- Ties: the earlier completion of the 8th game ranks higher.
- One attempt per game: the first submission is stored, later ones are ignored.

## Event-day operations

- **Before the event:** clear test data with
  `node --env-file=.env scripts/reset-db.js --yes`
- **QR code:** `node --env-file=.env scripts/generate-qr.js https://your-domain`
  writes `qr/mps-summit-games-qr.png`
- **Back up** `data/games.db` (and the `-wal` file next to it) during the day.
- **Top 5 after 1:00 PM:** open `https://your-domain/api/admin/top5?key=ADMIN_KEY`
- **Full results:** `https://your-domain/api/admin/export.csv?key=ADMIN_KEY`

## Known limits

- Scores are calculated on the phone. The server checks the range (0 to max)
  but cannot detect a faked score within that range.
- A player who clears browser data or changes phone registers again as a new
  player. Cross-device progress is out of scope.
