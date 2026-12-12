"""Generate the static demo dataset used by the Next.js app (no database required).

    python scripts/export_demo.py

The date anchor is stored with the file; the web app shifts fixtures onto whichever
matchday the visitor selects, so the demo never goes stale.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import model as M          # noqa: E402
from config import ALL     # noqa: E402
from demo import demo_data  # noqa: E402

OUT = ROOT / "web" / "src" / "data" / "demo.json"
DONE = {"FINISHED", "POSTPONED", "CANCELLED", "SUSPENDED", "AWARDED"}


def price(prob: float, i: int, j: int) -> float:
    fair = 1.0 / max(prob, 0.01)
    noise = 1.03 + 0.12 * ((i * 7 + j * 3) % 5) / 4.0
    return round(max(1.02, fair * noise), 2)


def main() -> None:
    df = demo_data(seed=7)
    now = pd.Timestamp.now(tz="UTC")
    anchor = now.normalize()
    model = M.fit(df, now)

    preds = []
    fixtures = df[~df.status.isin(DONE)].sort_values("date").reset_index(drop=True)
    for i, r in enumerate(fixtures.itertuples()):
        # Spread the demo across three matchdays so the date picker has content.
        kickoff = r.date + pd.Timedelta(days=i % 3)
        lh, la = model.lambdas(r.home, r.away, r.comp)
        P = M.score_matrix(lh, la, model.rho_for(r.comp))
        markets = M.markets_for(P)
        factor, n_recent = M.data_factor(model, r.home, r.away)
        agree_mult, agree_label = M.model_agreement(model, r.home, r.away, markets)
        flags = ["limited recent data"] if i % 7 == 3 else []
        odds = {}
        for j, (g, label, prob) in enumerate(markets):
            if g in M.NOT_PICKS or prob > 0.97:
                continue
            odds[label] = price(prob, i, j)
        preds.append({
            "id": f"demo-{r.comp}-{i}",
            "comp": r.comp,
            "match_date": kickoff.isoformat(),
            "home": r.home,
            "away": r.away,
            "home_full": r.home_full,
            "away_full": r.away_full,
            "lh": lh,
            "la": la,
            "markets": markets,
            "ah": M.asian_handicap_for(P),
            "top_scores": M.top_scores(P),
            "data_factor": min(1.0, factor * agree_mult),
            "agree": agree_label,
            "flags": flags,
            "appeal": model.rating(r.home) + model.rating(r.away),
            "odds": odds,
            "status": "TIMED",
        })

    # Synthetic logged picks from finished demo matches, so the Accuracy view has content.
    hist = []
    finished = df[df.status == "FINISHED"].sort_values("date").tail(60)
    for k, r in enumerate(finished.itertuples()):
        lh, la = model.lambdas(r.home, r.away, r.comp)
        P = M.score_matrix(lh, la, model.rho_for(r.comp))
        mk = M.markets_for(P)
        b = M.best_pick(mk, 0.93)
        if not b:
            continue
        _, label, prob = b
        conf = min(0.99, prob * 0.95)
        outcome = M.settle_market(label, int(r.hg), int(r.ag))
        hist.append({
            "match_uid": f"demo-hist-{k}",
            "comp": r.comp,
            "match_date": r.date.isoformat(),
            "home": r.home,
            "away": r.away,
            "market": label,
            "pick_label": M.pretty(label, r.home, r.away),
            "prob": round(prob, 4),
            "conf": round(conf, 4),
            "tier": M.tier(conf),
            "fair_odds": round(1 / prob, 2),
            "best_odds": round(1 / prob * 1.05, 2),
            "outcome": outcome,
            "created_at": r.date.isoformat(),
        })

    res = M.backtest(df, now, 60, per_league=True)
    backtest = None
    if res:
        backtest = {
            "id": "demo",
            "created_at": now.isoformat(),
            "days": 60,
            "payload": {
                "n": int(res["n"]),
                "acc_1x2": float(res["acc_1x2"]),
                "acc_o25": float(res["acc_o25"]),
                "acc_btts": float(res["acc_btts"]),
                "calib": json.loads(res["calib"].to_json(orient="records")),
            },
        }

    fin = df[df.status == "FINISHED"]
    coverage = {}
    for comp, g in df.groupby("comp"):
        finished_g = fin[fin.comp == comp]
        coverage[comp] = {
            "finished": int(len(finished_g)),
            "last_finished": finished_g.date.max().isoformat() if len(finished_g) else None,
            "upcoming": int(len(g) - len(finished_g)),
        }

    payload = {
        "anchor": anchor.strftime("%Y-%m-%d"),
        "generated_at": now.isoformat(),
        "predictions": preds,
        "history": list(reversed(hist)),
        "backtest": backtest,
        "coverage": coverage,
        "sync": {
            "id": "demo",
            "started_at": now.isoformat(),
            "finished_at": now.isoformat(),
            "status": "ok",
            "sources": ["Demo synthetic data"],
            "warnings": [],
            "counts": {"matches": int(len(df)), "predictions": len(preds)},
            "error": None,
        },
        "model": {
            "fitted_at": now.isoformat(),
            "matches": int(len(df)),
            "leagues": {
                c: {"h": round(float(lf.h), 4), "rho": round(float(lf.rho), 4), "teams": len(lf.teams)}
                for c, lf in model.leagues.items()
            },
            "global": {"h": round(float(model.h), 4), "rho": round(float(model.rho_global), 4)},
        },
        "meta": {"model": {"value": {"fitted_at": now.isoformat()}, "updated_at": now.isoformat()}},
        "providers": [],
        "config": {
            "all": ALL,
            "tz": "Africa/Lagos",
        },
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, separators=(",", ":"), default=str), encoding="utf-8")
    print(f"wrote {OUT} ({OUT.stat().st_size / 1024:.0f} KB): "
          f"{len(preds)} fixtures, {len(hist)} history rows, backtest {backtest and backtest['payload']['n']}")


if __name__ == "__main__":
    main()
