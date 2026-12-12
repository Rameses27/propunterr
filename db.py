"""Persistent storage: Neon PostgreSQL in production, local SQLite fallback on PC.

Schema initialisation runs once per database (not once per query). Besides match
history and logged picks, the worker stores precomputed predictions, model metadata,
backtest calibration and sync-run bookkeeping so the website only ever reads rows.
"""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import sqlite3
from typing import Any

import pandas as pd

from model import settle_market
from normalize import canonical_team, team_slug

COLS = ["id", "comp", "date", "status", "home", "away", "home_full", "away_full", "hg", "ag"]
_LOCAL_DB = Path(__file__).parent / "data" / "predictor.db"
_SCHEMA_DONE: set[str] = set()


def _pg_url() -> str:
    return os.environ.get("DATABASE_URL", "").strip()


def using_postgres() -> bool:
    return bool(_pg_url())


def db_backend_label() -> str:
    return "Neon PostgreSQL" if using_postgres() else f"Local SQLite ({_LOCAL_DB.name})"


def _db_key() -> str:
    return _pg_url() or str(_LOCAL_DB)


@contextmanager
def _conn():
    url = _pg_url()
    if url:
        import psycopg
        with psycopg.connect(url) as conn:
            yield conn, "%s"
    else:
        _LOCAL_DB.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(_LOCAL_DB, timeout=15)
        try:
            yield conn, "?"
            conn.commit()
        finally:
            conn.close()


_SCHEMA = [
    """
    CREATE TABLE IF NOT EXISTS matches (
        uid TEXT PRIMARY KEY,
        comp TEXT NOT NULL,
        date TEXT NOT NULL,
        status TEXT NOT NULL,
        home TEXT NOT NULL,
        away TEXT NOT NULL,
        home_full TEXT NOT NULL,
        away_full TEXT NOT NULL,
        hg INTEGER,
        ag INTEGER,
        source TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS provider_state (
        provider TEXT PRIMARY KEY,
        cooldown_until TEXT,
        last_error TEXT,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS predictions (
        match_uid TEXT NOT NULL,
        comp TEXT NOT NULL,
        match_date TEXT NOT NULL,
        home TEXT NOT NULL,
        away TEXT NOT NULL,
        market TEXT NOT NULL,
        pick_label TEXT NOT NULL,
        prob REAL NOT NULL,
        conf REAL NOT NULL,
        tier TEXT NOT NULL,
        fair_odds REAL,
        best_odds REAL,
        outcome TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        settled_at TEXT,
        PRIMARY KEY (match_uid, market)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS match_predictions (
        match_uid TEXT PRIMARY KEY,
        comp TEXT NOT NULL,
        match_date TEXT NOT NULL,
        home TEXT NOT NULL,
        away TEXT NOT NULL,
        home_full TEXT NOT NULL,
        away_full TEXT NOT NULL,
        lh REAL NOT NULL,
        la REAL NOT NULL,
        markets TEXT NOT NULL,
        ah TEXT NOT NULL,
        top_scores TEXT NOT NULL,
        data_factor REAL NOT NULL,
        agree TEXT NOT NULL,
        flags TEXT NOT NULL,
        appeal REAL NOT NULL,
        odds TEXT NOT NULL,
        status TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS model_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS backtests (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        days INTEGER NOT NULL,
        payload TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS sync_runs (
        id TEXT PRIMARY KEY,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        status TEXT NOT NULL,
        sources TEXT NOT NULL,
        warnings TEXT NOT NULL,
        counts TEXT NOT NULL,
        error TEXT
    )
    """,
]

_INDEXES = [
    "CREATE INDEX IF NOT EXISTS idx_matches_date ON matches (date)",
    "CREATE INDEX IF NOT EXISTS idx_matches_comp ON matches (comp)",
    "CREATE INDEX IF NOT EXISTS idx_pred_date ON match_predictions (match_date)",
    "CREATE INDEX IF NOT EXISTS idx_pred_comp ON match_predictions (comp)",
    "CREATE INDEX IF NOT EXISTS idx_history_date ON predictions (match_date)",
]


def init_db() -> None:
    """Create tables and indexes once per database/process."""
    key = _db_key()
    if key in _SCHEMA_DONE:
        return
    with _conn() as (conn, _):
        cur = conn.cursor()
        for statement in _SCHEMA:
            cur.execute(statement)
        for statement in _INDEXES:
            try:
                cur.execute(statement)
            except Exception:
                pass          # index already provided by the primary key
    _SCHEMA_DONE.add(key)


def _ensure() -> None:
    if _db_key() not in _SCHEMA_DONE:
        init_db()


def make_match_uid(comp: str, utc_date, home: str, away: str) -> str:
    """Provider-neutral match ID so switching APIs never duplicates or splits history."""
    ts = pd.Timestamp(utc_date)
    day = ts.tz_convert("UTC").strftime("%Y-%m-%d") if ts.tzinfo else str(utc_date)[:10]
    return f"{comp}:{day}:{team_slug(home)}:{team_slug(away)}"


def upsert_matches(df: pd.DataFrame, source: str) -> int:
    """Insert or update normalized matches in the database."""
    if df is None or df.empty:
        return 0
    _ensure()
    now_iso = pd.Timestamp.now(tz="UTC").isoformat()
    rows = []
    for r in df.itertuples():
        home = canonical_team(r.home)
        away = canonical_team(r.away)
        date_iso = (pd.Timestamp(r.date).tz_convert("UTC").isoformat()
                    if pd.Timestamp(r.date).tzinfo else pd.Timestamp(r.date, tz="UTC").isoformat())
        uid = make_match_uid(r.comp, date_iso, home, away)
        hg = None if pd.isna(r.hg) else int(r.hg)
        ag = None if pd.isna(r.ag) else int(r.ag)
        rows.append((
            uid, r.comp, date_iso, r.status, home, away,
            str(getattr(r, "home_full", home) or home),
            str(getattr(r, "away_full", away) or away),
            hg, ag, source, now_iso,
        ))

    with _conn() as (conn, ph):
        cur = conn.cursor()
        cur.executemany(
            f"""
            INSERT INTO matches (uid, comp, date, status, home, away, home_full, away_full, hg, ag, source, updated_at)
            VALUES ({','.join([ph] * 12)})
            ON CONFLICT (uid) DO UPDATE SET
                date = excluded.date,
                status = excluded.status,
                home_full = excluded.home_full,
                away_full = excluded.away_full,
                hg = COALESCE(excluded.hg, matches.hg),
                ag = COALESCE(excluded.ag, matches.ag),
                source = excluded.source,
                updated_at = excluded.updated_at
            """,
            rows,
        )
    return len(rows)


def load_stored_matches() -> pd.DataFrame:
    """Load all persisted matches as a DataFrame matching COLS."""
    _ensure()
    with _conn() as (conn, _):
        cur = conn.cursor()
        cur.execute("SELECT uid, comp, date, status, home, away, home_full, away_full, hg, ag FROM matches ORDER BY date ASC")
        data = cur.fetchall()
    if not data:
        return pd.DataFrame(columns=COLS)
    df = pd.DataFrame(data, columns=COLS)
    df["date"] = pd.to_datetime(df["date"], utc=True)
    return df


def last_sync_age_hours() -> float | None:
    _ensure()
    with _conn() as (conn, _):
        cur = conn.cursor()
        cur.execute("SELECT MAX(updated_at) FROM matches")
        row = cur.fetchone()
    if not row or not row[0]:
        return None
    ts = pd.Timestamp(row[0])
    if ts.tzinfo is None:
        ts = ts.tz_localize("UTC")
    return float((pd.Timestamp.now(tz="UTC") - ts).total_seconds() / 3600.0)


def is_in_cooldown(provider: str) -> tuple[bool, str | None]:
    _ensure()
    with _conn() as (conn, ph):
        cur = conn.cursor()
        cur.execute(f"SELECT cooldown_until, last_error FROM provider_state WHERE provider = {ph}", (provider,))
        row = cur.fetchone()
    if not row or not row[0]:
        return False, None
    until = pd.Timestamp(row[0])
    if until.tzinfo is None:
        until = until.tz_localize("UTC")
    if until > pd.Timestamp.now(tz="UTC"):
        return True, row[1]
    return False, None


def set_cooldown(provider: str, minutes: int, error: str) -> None:
    _ensure()
    now = pd.Timestamp.now(tz="UTC")
    until = (now + pd.Timedelta(minutes=minutes)).isoformat()
    with _conn() as (conn, ph):
        cur = conn.cursor()
        cur.execute(
            f"""
            INSERT INTO provider_state (provider, cooldown_until, last_error, updated_at)
            VALUES ({ph}, {ph}, {ph}, {ph})
            ON CONFLICT (provider) DO UPDATE SET
                cooldown_until = excluded.cooldown_until,
                last_error = excluded.last_error,
                updated_at = excluded.updated_at
            """,
            (provider, until, str(error)[:300], now.isoformat()),
        )


def clear_cooldown(provider: str) -> None:
    _ensure()
    now = pd.Timestamp.now(tz="UTC").isoformat()
    with _conn() as (conn, ph):
        cur = conn.cursor()
        cur.execute(
            f"""
            INSERT INTO provider_state (provider, cooldown_until, last_error, updated_at)
            VALUES ({ph}, NULL, NULL, {ph})
            ON CONFLICT (provider) DO UPDATE SET
                cooldown_until = NULL,
                last_error = NULL,
                updated_at = excluded.updated_at
            """,
            (provider, now),
        )


def list_provider_states() -> list[dict]:
    _ensure()
    with _conn() as (conn, _):
        cur = conn.cursor()
        cur.execute("SELECT provider, cooldown_until, last_error, updated_at FROM provider_state ORDER BY provider")
        rows = cur.fetchall()
    return [
        {"provider": r[0], "cooldown_until": r[1], "last_error": r[2], "updated_at": r[3]}
        for r in rows
    ]


def log_predictions(picks: list[dict]) -> None:
    """Persist today's safest picks so they can be graded once matches finish."""
    if not picks:
        return
    _ensure()
    now_iso = pd.Timestamp.now(tz="UTC").isoformat()
    rows = []
    for c in picks:
        p = c["p"]
        uid = make_match_uid(p["comp"], p["date_utc"], p["home"], p["away"])
        fair = round(1.0 / c["prob"], 2) if c["prob"] > 0.01 else None
        best_odds = p["odds"].get(c["label"]) if p.get("odds") else None
        rows.append((
            uid, p["comp"], str(p["date_utc"]), p["home"], p["away"],
            c["label"], c["pick_pretty"], float(c["prob"]), float(c["conf"]),
            c["tier"], fair, best_odds, "pending", now_iso,
        ))
    with _conn() as (conn, ph):
        cur = conn.cursor()
        cur.executemany(
            f"""
            INSERT INTO predictions (
                match_uid, comp, match_date, home, away, market, pick_label,
                prob, conf, tier, fair_odds, best_odds, outcome, created_at
            ) VALUES ({','.join([ph] * 14)})
            ON CONFLICT (match_uid, market) DO UPDATE SET
                prob = excluded.prob,
                conf = excluded.conf,
                tier = excluded.tier,
                fair_odds = excluded.fair_odds,
                best_odds = COALESCE(excluded.best_odds, predictions.best_odds)
            """,
            rows,
        )


def settle_predictions(df: pd.DataFrame) -> int:
    """Grade pending predictions against finished matches in `df`."""
    if df is None or df.empty:
        return 0
    _ensure()
    fin = df[df["status"] == "FINISHED"].dropna(subset=["hg", "ag"])
    if fin.empty:
        return 0
    scores = {}
    for r in fin.itertuples():
        uid = make_match_uid(r.comp, r.date, r.home, r.away)
        scores[uid] = (int(r.hg), int(r.ag))

    with _conn() as (conn, ph):
        cur = conn.cursor()
        cur.execute("SELECT match_uid, market FROM predictions WHERE outcome = 'pending'")
        pending = cur.fetchall()
        updates = []
        now_iso = pd.Timestamp.now(tz="UTC").isoformat()
        for uid, market in pending:
            if uid in scores:
                hg, ag = scores[uid]
                outcome = settle_market(market, hg, ag)
                updates.append((outcome, now_iso, uid, market))
        if updates:
            cur.executemany(
                f"UPDATE predictions SET outcome = {ph}, settled_at = {ph} WHERE match_uid = {ph} AND market = {ph}",
                updates,
            )
    return len(updates)


def load_prediction_history(limit: int = 200) -> pd.DataFrame:
    _ensure()
    cols = [
        "match_uid", "comp", "match_date", "home", "away", "market",
        "pick_label", "prob", "conf", "tier", "fair_odds", "best_odds", "outcome", "created_at",
    ]
    with _conn() as (conn, ph):
        cur = conn.cursor()
        cur.execute(
            f"SELECT {','.join(cols)} FROM predictions ORDER BY match_date DESC, conf DESC LIMIT {ph}",
            (limit,),
        )
        rows = cur.fetchall()
    return pd.DataFrame(rows, columns=cols)


# ----------------------------------------------------------------- precomputed predictions
def save_predictions(rows: list[dict]) -> int:
    """Upsert the worker's precomputed match predictions (idempotent per match)."""
    if not rows:
        return 0
    _ensure()
    now_iso = pd.Timestamp.now(tz="UTC").isoformat()
    values = []
    for r in rows:
        values.append((
            r["match_uid"], r["comp"], r["match_date"], r["home"], r["away"],
            r["home_full"], r["away_full"], float(r["lh"]), float(r["la"]),
            json.dumps(r["markets"], separators=(",", ":")),
            json.dumps(r["ah"], separators=(",", ":")),
            json.dumps(r["top_scores"], separators=(",", ":")),
            float(r["data_factor"]), r["agree"],
            json.dumps(r["flags"], separators=(",", ":")),
            float(r["appeal"]),
            json.dumps(r["odds"], separators=(",", ":")),
            r["status"], now_iso,
        ))
    with _conn() as (conn, ph):
        cur = conn.cursor()
        cur.executemany(
            f"""
            INSERT INTO match_predictions (
                match_uid, comp, match_date, home, away, home_full, away_full,
                lh, la, markets, ah, top_scores, data_factor, agree, flags,
                appeal, odds, status, updated_at
            ) VALUES ({','.join([ph] * 19)})
            ON CONFLICT (match_uid) DO UPDATE SET
                match_date = excluded.match_date,
                status = excluded.status,
                lh = excluded.lh,
                la = excluded.la,
                markets = excluded.markets,
                ah = excluded.ah,
                top_scores = excluded.top_scores,
                data_factor = excluded.data_factor,
                agree = excluded.agree,
                flags = excluded.flags,
                appeal = excluded.appeal,
                odds = excluded.odds,
                updated_at = excluded.updated_at
            """,
            values,
        )
    return len(values)


def load_predictions(start_iso: str, end_iso: str) -> list[dict]:
    """Read precomputed predictions for a UTC window, oldest kickoff first."""
    _ensure()
    with _conn() as (conn, ph):
        cur = conn.cursor()
        cur.execute(
            f"""SELECT match_uid, comp, match_date, home, away, home_full, away_full,
                       lh, la, markets, ah, top_scores, data_factor, agree, flags,
                       appeal, odds, status, updated_at
                FROM match_predictions
                WHERE match_date >= {ph} AND match_date < {ph}
                ORDER BY match_date ASC""",
            (start_iso, end_iso),
        )
        rows = cur.fetchall()
    out = []
    for r in rows:
        out.append({
            "match_uid": r[0], "comp": r[1], "match_date": r[2], "home": r[3], "away": r[4],
            "home_full": r[5], "away_full": r[6], "lh": float(r[7]), "la": float(r[8]),
            "markets": json.loads(r[9]), "ah": json.loads(r[10]), "top_scores": json.loads(r[11]),
            "data_factor": float(r[12]), "agree": r[13], "flags": json.loads(r[14]),
            "appeal": float(r[15]), "odds": json.loads(r[16]), "status": r[17],
            "updated_at": r[18],
        })
    return out


def save_backtest(days: int, payload: dict) -> str:
    """Store the worker's historical calibration run."""
    _ensure()
    now = pd.Timestamp.now(tz="UTC")
    run_id = now.strftime("%Y%m%dT%H%M%SZ")
    with _conn() as (conn, ph):
        cur = conn.cursor()
        cur.execute(
            f"INSERT INTO backtests (id, created_at, days, payload) VALUES ({ph}, {ph}, {ph}, {ph})"
            f" ON CONFLICT (id) DO UPDATE SET payload = excluded.payload",
            (run_id, now.isoformat(), int(days), json.dumps(payload, default=str)),
        )
    return run_id


def load_latest_backtest() -> dict | None:
    _ensure()
    with _conn() as (conn, _):
        cur = conn.cursor()
        cur.execute("SELECT id, created_at, days, payload FROM backtests ORDER BY created_at DESC LIMIT 1")
        row = cur.fetchone()
    if not row:
        return None
    return {"id": row[0], "created_at": row[1], "days": row[2], "payload": json.loads(row[3])}


# ----------------------------------------------------------------- worker bookkeeping
def save_meta(key: str, value: dict | list | Any) -> None:
    _ensure()
    now = pd.Timestamp.now(tz="UTC").isoformat()
    with _conn() as (conn, ph):
        cur = conn.cursor()
        cur.execute(
            f"""INSERT INTO model_meta (key, value, updated_at) VALUES ({ph}, {ph}, {ph})
                ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at""",
            (key, json.dumps(value, default=str), now),
        )


def load_meta() -> dict:
    _ensure()
    with _conn() as (conn, _):
        cur = conn.cursor()
        cur.execute("SELECT key, value, updated_at FROM model_meta")
        rows = cur.fetchall()
    return {r[0]: {"value": json.loads(r[1]), "updated_at": r[2]} for r in rows}


def start_sync_run() -> str:
    _ensure()
    run_id = pd.Timestamp.now(tz="UTC").strftime("%Y%m%dT%H%M%SZ")
    with _conn() as (conn, ph):
        cur = conn.cursor()
        cur.execute(
            f"INSERT INTO sync_runs (id, started_at, status, sources, warnings, counts) "
            f"VALUES ({ph}, {ph}, 'running', '[]', '[]', '{{}}')",
            (run_id, pd.Timestamp.now(tz="UTC").isoformat()),
        )
    return run_id


def finish_sync_run(run_id: str, status: str, sources: list[str] | None = None,
                    warnings: list[str] | None = None, counts: dict | None = None,
                    error: str | None = None) -> None:
    _ensure()
    with _conn() as (conn, ph):
        cur = conn.cursor()
        cur.execute(
            f"""UPDATE sync_runs SET finished_at = {ph}, status = {ph}, sources = {ph},
                       warnings = {ph}, counts = {ph}, error = {ph} WHERE id = {ph}""",
            (pd.Timestamp.now(tz="UTC").isoformat(), status,
             json.dumps(sources or []), json.dumps(warnings or []),
             json.dumps(counts or {}, default=str), error, run_id),
        )


def load_latest_sync() -> dict | None:
    _ensure()
    with _conn() as (conn, _):
        cur = conn.cursor()
        cur.execute(
            "SELECT id, started_at, finished_at, status, sources, warnings, counts, error "
            "FROM sync_runs ORDER BY started_at DESC LIMIT 1"
        )
        r = cur.fetchone()
    if not r:
        return None
    return {
        "id": r[0], "started_at": r[1], "finished_at": r[2], "status": r[3],
        "sources": json.loads(r[4]), "warnings": json.loads(r[5]),
        "counts": json.loads(r[6]), "error": r[7],
    }


def prune_predictions(before_iso) -> int:
    """Drop precomputed rows for long-finished matches to keep the free tier small."""
    _ensure()
    cutoff = pd.Timestamp(before_iso).tz_convert("UTC").isoformat()
    with _conn() as (conn, ph):
        cur = conn.cursor()
        cur.execute(f"DELETE FROM match_predictions WHERE match_date < {ph}", (cutoff,))
        return int(cur.rowcount or 0)


def coverage_by_comp() -> dict[str, dict]:
    """Per-competition coverage: finished matches stored, newest finished date, upcoming fixtures."""
    _ensure()
    with _conn() as (conn, _):
        cur = conn.cursor()
        cur.execute(
            "SELECT comp, "
            "SUM(CASE WHEN status = 'FINISHED' THEN 1 ELSE 0 END), "
            "MAX(CASE WHEN status = 'FINISHED' THEN date END), "
            "SUM(CASE WHEN status <> 'FINISHED' THEN 1 ELSE 0 END) "
            "FROM matches GROUP BY comp"
        )
        rows = cur.fetchall()
    return {
        r[0]: {"finished": int(r[1] or 0), "last_finished": r[2], "upcoming": int(r[3] or 0)}
        for r in rows
    }
