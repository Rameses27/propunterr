"""Background worker: sync fixtures/results, settle picks, fit the model, precompute
predictions/odds/backtest and write everything to the database.

Run by .github/workflows/sync.yml every few hours. The website only reads these rows,
so no request ever waits on an API or a model fit.
"""
from __future__ import annotations

import os
import sys
import traceback

import pandas as pd

import db
import model as M
import odds as O
from data import load_matches
from live import fetch_board

DONE = {"FINISHED", "POSTPONED", "CANCELLED", "SUSPENDED", "AWARDED"}
PREDICT_DAYS = int(os.environ.get("PREDICT_DAYS", "10"))
PREDICT_PAST_HOURS = 6
BACKTEST_DAYS = int(os.environ.get("BACKTEST_DAYS", "90"))
RUN_BACKTEST = os.environ.get("RUN_BACKTEST", "1") != "0"
PRUNE_DAYS = int(os.environ.get("PRUNE_DAYS", "21"))


def build_rows(df: pd.DataFrame, model: M.Model, board: list[dict], events: list[dict]):
    """Precompute every market for every upcoming fixture, with merged bookmaker prices."""
    now = pd.Timestamp.now(tz="UTC")
    horizon = now + pd.Timedelta(days=PREDICT_DAYS)
    fx = df[(~df.status.isin(DONE))
            & (df.date >= now - pd.Timedelta(hours=PREDICT_PAST_HOURS))
            & (df.date <= horizon)]
    board_by_key = {(r["comp"], r["home"], r["away"]): r for r in board}
    rows, picks = [], []
    for r in fx.itertuples():
        if not (model.knows(r.home) and model.knows(r.away)):
            continue
        lh, la = model.lambdas(r.home, r.away, r.comp)
        P = M.score_matrix(lh, la, model.rho_for(r.comp))
        markets = M.markets_for(P)
        factor, n_recent = M.data_factor(model, r.home, r.away)
        agree_mult, agree_label = M.model_agreement(model, r.home, r.away, markets)
        flags = []
        if n_recent < 8:
            flags.append("limited recent data")
        for t in (r.home, r.away):
            if M.short_rest(model, t, r.date):
                flags.append(f"{t} played in the last 3 days")
        rest_mult = 0.97 if any("played" in f for f in flags) else 1.0

        espn_p = (board_by_key.get((r.comp, r.home, r.away)) or {}).get("prices", {})
        api_p = (O.match_prices(events, (r.home, r.home_full), (r.away, r.away_full), r.date)
                 if events else {})
        prices = {k: max(espn_p.get(k, 0), api_p.get(k, 0)) for k in set(espn_p) | set(api_p)}

        row = dict(
            match_uid=db.make_match_uid(r.comp, r.date, r.home, r.away),
            comp=r.comp, match_date=r.date.isoformat(), home=r.home, away=r.away,
            home_full=r.home_full, away_full=r.away_full,
            lh=lh, la=la, markets=markets,
            ah=M.asian_handicap_for(P), top_scores=M.top_scores(P),
            data_factor=min(1.0, factor * rest_mult * agree_mult), agree=agree_label,
            flags=flags, appeal=model.rating(r.home) + model.rating(r.away),
            odds=prices, status=r.status,
        )
        rows.append(row)

        b = M.best_pick(markets, 0.93)
        if b:
            conf = min(0.99, b[2] * row["data_factor"])
            picks.append(dict(
                p=dict(comp=r.comp, date_utc=r.date, home=r.home, away=r.away, odds=prices),
                label=b[1], pick_pretty=M.pretty(b[1], r.home, r.away),
                prob=b[2], conf=conf, tier=M.tier(conf),
            ))
    return rows, picks


def log_top_picks(picks: list[dict]) -> int:
    """Keep the ten strongest picks per matchday for the accuracy tracker."""
    if not picks:
        return 0
    by_day: dict[str, list[dict]] = {}
    for c in picks:
        day = pd.Timestamp(c["p"]["date_utc"]).tz_convert("Africa/Lagos").strftime("%Y-%m-%d")
        by_day.setdefault(day, []).append(c)
    total = 0
    for day_picks in by_day.values():
        day_picks.sort(key=lambda c: -c["conf"])
        db.log_predictions(day_picks[:10])
        total += min(10, len(day_picks))
    return total


def main() -> int:
    db.init_db()
    run_id = db.start_sync_run()
    counts: dict = {}
    warnings: list[str] = []
    sources: list[str] = []
    try:
        fd_key = os.environ.get("FOOTBALL_DATA_KEY", "").strip()
        high_key = os.environ.get("HIGHLIGHTLY_KEY", "").strip()
        okey = os.environ.get("ODDS_API_KEY", "").strip()

        print("Syncing fixtures and results...")
        df, warnings, sources = load_matches(fd_key=fd_key, high_key=high_key, force_refresh=True)
        counts["matches"] = len(df)

        settled = db.settle_predictions(df)
        counts["settled"] = settled
        print(f"  {len(df)} matches stored, {settled} picks graded")

        print("Fitting model (global + per-league)...")
        model = M.fit(df, pd.Timestamp.now(tz="UTC"))
        counts["leagues_fitted"] = len(model.leagues)

        comps = tuple(sorted(df[~df.status.isin(DONE)].comp.unique()))
        board: list[dict] = []
        if comps:
            now = pd.Timestamp.now(tz="UTC")
            d0 = (now - pd.Timedelta(days=1)).strftime("%Y%m%d")
            d1 = (now + pd.Timedelta(days=PREDICT_DAYS)).strftime("%Y%m%d")
            board, notes = fetch_board(comps, d0, d1)
            warnings.extend(notes)
        events: list[dict] = []
        if okey and comps:
            events, owarns = O.load_odds(okey, comps)
            warnings.extend(owarns)

        print("Precomputing predictions...")
        rows, picks = build_rows(df, model, board, events)
        counts["predictions"] = db.save_predictions(rows)
        counts["picks_logged"] = log_top_picks(picks)
        print(f"  {counts['predictions']} match predictions, {counts['picks_logged']} picks logged")

        db.save_meta("model", {
            "fitted_at": pd.Timestamp.now(tz="UTC").isoformat(),
            "matches": int(len(df)),
            "leagues": {
                c: {"h": float(lf.h), "rho": float(lf.rho), "teams": len(lf.teams)}
                for c, lf in model.leagues.items()
            },
            "global": {"h": float(model.h), "rho": float(model.rho_global)},
        })

        if RUN_BACKTEST:
            print(f"Running {BACKTEST_DAYS}-day backtest...")
            try:
                res = M.backtest(df, pd.Timestamp.now(tz="UTC"), BACKTEST_DAYS)
                if res:
                    payload = {
                        "n": int(res["n"]),
                        "acc_1x2": float(res["acc_1x2"]),
                        "acc_o25": float(res["acc_o25"]),
                        "acc_btts": float(res["acc_btts"]),
                        "calib": res["calib"].to_dict("records"),
                    }
                    db.save_backtest(BACKTEST_DAYS, payload)
                    counts["backtest_n"] = int(res["n"])
                    print(f"  backtest on {res['n']} matches")
                else:
                    warnings.append("Backtest skipped: not enough finished matches in the window")
            except Exception as exc:                     # a bad backtest must not fail the sync
                warnings.append(f"Backtest failed: {exc}")
                traceback.print_exc()

        pruned = db.prune_predictions(pd.Timestamp.now(tz="UTC") - pd.Timedelta(days=PRUNE_DAYS))
        counts["predictions_pruned"] = pruned

        db.finish_sync_run(run_id, "ok", sources, warnings, counts)
        print(f"Sync complete in run {run_id}: {counts}")
        if warnings:
            print("Notes:")
            for w in warnings[:20]:
                print(f"  - {w}")
        return 0
    except Exception as exc:
        db.finish_sync_run(run_id, "failed", sources, warnings, counts, str(exc)[:500])
        traceback.print_exc()
        return 1


if __name__ == "__main__":
    sys.exit(main())
