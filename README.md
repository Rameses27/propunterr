# Punterr — football prediction model

A zero-cold-start football prediction board. A scheduled Python worker fits a Dixon–Coles model,
precomputes every prediction, price and backtest, and stores the results in Neon Postgres. The
website is a static-first Next.js app that only reads stored rows, so pages render instantly and
slip building, leg locking and price switching happen entirely in the browser.

- **Frontend** — Next.js App Router, React, TypeScript, Tailwind CSS and [Wensity UI](https://ui.wensity.com), deployed on Netlify.
- **Data** — Neon Postgres (free tier), written by the worker and read by the site.
- **Worker** — `sync.py` on a GitHub Actions cron (every two hours). It fetches fixtures and results,
  settles logged picks, fits the model, runs a calibration backtest, merges bookmaker prices from ESPN
  and The Odds API, and stores one precomputed row per fixture.
- **Demo Mode** — a synthetic dataset shipped as JSON. It shifts to today's date on load, so the board
  is never stale and works with no database or API keys.

## Views

| View | What it shows |
| --- | --- |
| Home | Matchday hero, safest pick per fixture, 2×/5×/10× slips (lock, swap, reset, copy), value picks against bookmaker prices |
| Live | ESPN scoreboard with scores, clock, goal/card events, followed matches and live grading of picks |
| Matches | Searchable, sortable fixture list with result model, goals markets and top pick |
| Accuracy | Logged picks and outcomes, tier filters, stored calibration backtest |
| System | Last sync run, model fit per league, competition coverage, environment keys and readiness |

Click any fixture to open the Match Inspector: 1X2, double chance, goals, BTTS, team goals, European
and Asian handicaps, clean sheets, correct scores and more — all from one scoreline matrix.

## Repository layout

```
model.py               model fit, markets, Asian handicap, slip builder, backtest
data.py                football-data.org + ESPN fixture/result loading
live.py                ESPN scoreboard parsing (shared by the worker)
odds.py                ESPN / The Odds API price fetching
db.py                  Neon Postgres schema, reads and writes
sync.py                worker entry point (fixtures → model → prices → predictions → backtest)
demo.py                synthetic fixture/results generator
scripts/export_demo.py exports the synthetic dataset to web/src/data/demo.json
.github/workflows/     two-hour sync workflow
web/                   Next.js app (see web/src/lib for the TypeScript ports)
```

The Python modules stay at the repository root so imports and tests keep working; the website lives
in `web/`.

## Local development

### Frontend

```bash
cd web
npm install
npm run dev          # http://localhost:3000
```

Without `DATABASE_URL` the app serves the demo dataset. `npm run typecheck`, `npm run test` and
`npm run build` are the other useful scripts.

### Worker

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows
pip install -r requirements.txt
python -m pytest -q tests
python sync.py
```

`sync.py` creates the schema on its first run. For a local SQLite database omit `DATABASE_URL`; for
Neon provide the pooled connection string.

Regenerate the demo dataset after model changes:

```bash
python scripts/export_demo.py
```

## Environment variables

| Name | Used by | Notes |
| --- | --- | --- |
| `DATABASE_URL` | worker + website | Neon Postgres connection string. Without it the worker uses local SQLite and the site serves demo data. |
| `APP_PASSWORD` | website | Optional. When set, the board is gated behind `/login` with a 30-day cookie. |
| `FOOTBALL_DATA_KEY` | worker | Recommended. Free key from football-data.org. |
| `ODDS_API_KEY` | worker | Optional. More bookmaker prices from the-odds-api.com. |
| `HIGHLIGHTLY_KEY` | worker | Optional. |
| `PREDICT_DAYS` | worker | Prediction window, default 10 days. |
| `BACKTEST_DAYS` | worker | Calibration window, default 90 days. |

ESPN's public endpoints need no key.

## Deploy

1. Create a Neon project and copy its pooled connection string.
2. Netlify: import the repo. The root `netlify.toml` builds `web/` with Node 22 and the Next.js runtime.
3. Netlify environment: `DATABASE_URL`, optional `APP_PASSWORD`.
4. GitHub repository secrets: `DATABASE_URL`, `FOOTBALL_DATA_KEY`, `ODDS_API_KEY`,
   `HIGHLIGHTLY_KEY` (whatever you have).
5. Run the **Sync predictions** workflow once (`workflow_dispatch`) to create tables and fill the board.
   It then runs every two hours (`15 */2 * * *`).

The site never runs the model on a page request. If the database is unreachable it falls back to the
demo dataset with a visible warning.

## Tests

```bash
python -m pytest -q tests        # Python model, database and live parsing
cd web && npm run test           # slip builder parity
```

## Disclaimer

Probabilities are model estimates, not guarantees. A 2× slip is roughly a coin flip; a 10× slip
loses most days. Never stake money you cannot afford to lose.
