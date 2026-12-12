"""Multi-API fallback data router with circuit-breaker cooldowns and DB caching."""
import os
import time

import pandas as pd
import requests

from concurrent.futures import ThreadPoolExecutor

from config import ALL, ESPN_LEAGUES, FOOTBALL_DATA_COMPS, OTHERS, WORLD
import db
from normalize import canonical_team

COLS = db.COLS
_FD_BASE = "https://api.football-data.org/v4"
_ESPN_BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer"
_HL_BASE = "https://soccer.highlightly.net"

_HL_LEAGUE_NAMES = {
    "CL": "UEFA Champions League",
    "EL": "UEFA Europa League",
    "UECL": "UEFA Conference League",
    "PL": "Premier League",
    "PD": "La Liga",
    "SA": "Serie A",
    "BL1": "Bundesliga",
    "FL1": "Ligue 1",
    "DED": "Eredivisie",
    "PPL": "Primeira Liga",
    "ELC": "Championship",
}


def _season_start() -> int:
    now = pd.Timestamp.now(tz="UTC")
    return now.year if now.month >= 7 else now.year - 1


# ----------------------------------------------------------------- Provider 1: football-data.org
def _fd_get(path: str, params: dict, key: str) -> dict:
    for attempt in range(2):
        r = requests.get(_FD_BASE + path, params=params, headers={"X-Auth-Token": key}, timeout=30)
        if r.status_code == 429 and attempt == 0:
            time.sleep(62)
            continue
        r.raise_for_status()
        return r.json()
    raise RuntimeError("football-data.org rate limit exceeded")


def _fd_rows(js: dict, comp: str) -> list[dict]:
    rows = []
    for m in js.get("matches", []):
        h, a = m.get("homeTeam") or {}, m.get("awayTeam") or {}
        if not h.get("name") or not a.get("name"):
            continue
        sc = m.get("score") or {}
        ft = sc.get("regularTime") or sc.get("fullTime") or {}
        home_raw = h.get("shortName") or h["name"]
        away_raw = a.get("shortName") or a["name"]
        rows.append(dict(
            id=str(m["id"]),
            comp=comp,
            date=m["utcDate"],
            status=m["status"],
            home=canonical_team(home_raw),
            away=canonical_team(away_raw),
            home_full=h["name"],
            away_full=a["name"],
            hg=ft.get("home"),
            ag=ft.get("away"),
        ))
    return rows


def _fetch_football_data_comp(comp: str, key: str) -> pd.DataFrame:
    start = _season_start()
    seasons = [start] if comp in OTHERS else [start, start - 1]
    frames = []
    for idx, s in enumerate(seasons):
        if idx > 0:
            time.sleep(6.2)
        js = _fd_get(f"/competitions/{comp}/matches", {"season": s}, key)
        df = pd.DataFrame(_fd_rows(js, comp), columns=COLS)
        if not df.empty:
            frames.append(df)
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame(columns=COLS)


# ----------------------------------------------------------------- Provider 2: ESPN public JSON (no key)
def _espn_status(ev_status: dict) -> str:
    st_type = (ev_status or {}).get("type") or {}
    name = str(st_type.get("name", "")).upper()
    state = str(st_type.get("state", "")).lower()
    if state == "post" or "FINAL" in name or "FULL_TIME" in name:
        return "FINISHED"
    if "POSTPONED" in name:
        return "POSTPONED"
    if "CANCEL" in name:
        return "CANCELLED"
    if state == "in":
        return "IN_PLAY"
    return "TIMED"


def _espn_rows(js: dict, comp: str) -> list[dict]:
    rows = []
    for ev in js.get("events", []):
        comps = ev.get("competitions") or []
        if not comps:
            continue
        c = comps[0]
        competitors = c.get("competitors") or []
        home_c = next((x for x in competitors if x.get("homeAway") == "home"), None)
        away_c = next((x for x in competitors if x.get("homeAway") == "away"), None)
        if not home_c or not away_c:
            continue
        ht = home_c.get("team") or {}
        at = away_c.get("team") or {}
        h_name = ht.get("shortDisplayName") or ht.get("displayName") or ht.get("name")
        a_name = at.get("shortDisplayName") or at.get("displayName") or at.get("name")
        if not h_name or not a_name:
            continue
        status = _espn_status(c.get("status") or ev.get("status"))
        hg = ag = None
        if status == "FINISHED":
            try:
                hg = int(float(home_c.get("score")))
                ag = int(float(away_c.get("score")))
            except (TypeError, ValueError):
                hg = ag = None
        rows.append(dict(
            id=f"espn-{ev.get('id')}",
            comp=comp,
            date=ev.get("date"),
            status=status,
            home=canonical_team(h_name),
            away=canonical_team(a_name),
            home_full=ht.get("displayName") or h_name,
            away_full=at.get("displayName") or a_name,
            hg=hg,
            ag=ag,
        ))
    return rows


# Primary host first, then ESPN's alternate host as a backup.
_ESPN_HOSTS = [
    _ESPN_BASE,
    "https://site.web.api.espn.com/apis/site/v2/sports/soccer",
]
_ESPN_HEADERS = {"User-Agent": "Mozilla/5.0 (football-predictor personal app)"}


def _espn_get_month(slug: str, month: str) -> dict:
    """One month of scoreboard (month = YYYYMM). Retries 5xx/network errors once,
    then tries the backup host. 403/429 are raised at once so the caller can cool down."""
    last: Exception | None = None
    for base in _ESPN_HOSTS:
        for _ in range(2):
            try:
                r = requests.get(
                    f"{base}/{slug}/scoreboard",
                    params={"dates": month, "limit": 500},
                    headers=_ESPN_HEADERS,
                    timeout=25,
                )
                r.raise_for_status()
                return r.json()
            except requests.HTTPError as e:
                code = e.response.status_code if e.response is not None else 0
                if code in (403, 429):
                    raise
                last = e
                if code < 500:
                    break  # a 4xx will not fix itself on the same host
                time.sleep(2)
            except requests.RequestException as e:
                last = e
                time.sleep(2)
    raise last  # type: ignore[misc]


def _fetch_espn_comp(comp: str, days_back: int = 120, days_ahead: int = 7) -> pd.DataFrame:
    slug = ESPN_LEAGUES.get(comp)
    if not slug:
        return pd.DataFrame(columns=COLS)
    now = pd.Timestamp.now(tz="UTC").normalize()
    start = now - pd.Timedelta(days=days_back)
    end = now + pd.Timedelta(days=days_ahead)

    # ESPN retired date ranges (they return HTTP 400), so ask one month at a time.
    months = []
    cur = pd.Timestamp(year=start.year, month=start.month, day=1)
    while cur.tz_localize(None) <= end.tz_localize(None):
        months.append(cur.strftime("%Y%m"))
        cur = cur + pd.offsets.MonthBegin(1)

    rows = []
    last_error: Exception | None = None
    for month in months:
        try:
            rows.extend(_espn_rows(_espn_get_month(slug, month), comp))
        except requests.HTTPError as e:
            code = e.response.status_code if e.response is not None else 0
            if code in (403, 429):
                raise
            last_error = e
        except requests.RequestException as e:
            last_error = e

    if not rows:
        if last_error is not None:
            raise last_error  # every month failed: report it
        return pd.DataFrame(columns=COLS)
    return pd.DataFrame(rows, columns=COLS).drop_duplicates(subset=["id"])


# ----------------------------------------------------------------- Provider 3: Highlightly (optional key)
def _hl_status(state: dict) -> str:
    desc = str((state or {}).get("description", "")).upper()
    code = str((state or {}).get("code", "")).upper()
    if desc in ("FT", "AET", "PEN", "FINISHED") or "FINISH" in desc:
        return "FINISHED"
    if "POSTP" in desc:
        return "POSTPONED"
    if "CANCEL" in desc:
        return "CANCELLED"
    if code == "IN_PLAY" or "HALF" in desc or "LIVE" in desc:
        return "IN_PLAY"
    return "TIMED"


def _hl_parse_score(state: dict) -> tuple[int | None, int | None]:
    cur = ((state or {}).get("score") or {}).get("current")
    if isinstance(cur, str) and "-" in cur:
        parts = cur.split("-")
        try:
            return int(parts[0].strip()), int(parts[1].strip())
        except ValueError:
            return None, None
    return None, None


def _fetch_highlightly_comp(comp: str, key: str, league_name: str | None = None) -> pd.DataFrame:
    league_name = league_name or _HL_LEAGUE_NAMES.get(comp)
    if not league_name:
        return pd.DataFrame(columns=COLS)
    headers = {"x-rapidapi-key": key}
    season = _season_start()
    r = requests.get(
        f"{_HL_BASE}/matches",
        params={"leagueName": league_name, "season": season},
        headers=headers,
        timeout=25,
    )
    r.raise_for_status()
    payload = r.json()
    items = payload.get("data", payload) if isinstance(payload, dict) else payload
    if not isinstance(items, list):
        return pd.DataFrame(columns=COLS)

    rows = []
    for m in items:
        ht = m.get("homeTeam") or {}
        at = m.get("awayTeam") or {}
        h_name, a_name = ht.get("name"), at.get("name")
        if not h_name or not a_name:
            continue
        state = m.get("state") or {}
        status = _hl_status(state)
        hg, ag = _hl_parse_score(state) if status == "FINISHED" else (None, None)
        rows.append(dict(
            id=f"hl-{m.get('id')}",
            comp=comp,
            date=m.get("date"),
            status=status,
            home=canonical_team(h_name),
            away=canonical_team(a_name),
            home_full=h_name,
            away_full=a_name,
            hg=hg,
            ag=ag,
        ))
    return pd.DataFrame(rows, columns=COLS) if rows else pd.DataFrame(columns=COLS)


# ----------------------------------------------------------------- Worldwide leagues (ESPN, Highlightly backup)
def _sync_world_comp(comp: str, days_back: int, hl_key: str = "") -> tuple[str, pd.DataFrame, str | None, str | None]:
    """Returns (comp, df, source, error). Highlightly is tried only when ESPN raised an error,
    never when ESPN simply has no fixtures (off-season), to save its quota."""
    err = None
    try:
        df = _fetch_espn_comp(comp, days_back=days_back, days_ahead=7)
        return comp, df, "ESPN", None
    except requests.HTTPError as e:
        code = e.response.status_code if e.response is not None else 0
        err = f"HTTP {code}"
    except Exception as e:  # network errors, bad JSON, ...
        err = str(e)[:80]
    if hl_key:
        try:
            df = _fetch_highlightly_comp(comp, hl_key, league_name=WORLD[comp][0])
            if not df.empty:
                return comp, df, "Highlightly", None
            err += "; Highlightly: no data"
        except Exception as e:
            err += f"; Highlightly: {str(e)[:50]}"
    return comp, pd.DataFrame(columns=COLS), None, err


def sync_world(force: bool = False, workers: int = 6, hl_key: str = "") -> tuple[list[str], int]:
    """Pull every worldwide league, ESPN first and Highlightly as backup, in parallel.

    First run fetches ~200 days of history per league; later runs only the last 14 days.
    A league no source can serve is skipped and reported, never fatal, and its stored
    fixtures are left untouched.
    """
    hl_key = hl_key or os.environ.get("HIGHLIGHTLY_KEY", "")
    cool, _ = db.is_in_cooldown("espn")
    if cool:
        return ["Worldwide leagues skipped: ESPN is in cooldown"], 0
    cov = db.coverage_by_comp()
    jobs = []
    for comp in WORLD:
        have = cov.get(comp, {}).get("finished", 0)
        jobs.append((comp, 14 if (have >= 40 and not force) else 200, hl_key))
    notes, total, blocked = [], 0, 0
    with ThreadPoolExecutor(max_workers=workers) as ex:
        for comp, df, source, err in ex.map(lambda j: _sync_world_comp(*j), jobs):
            if err:
                blocked += err.startswith(("HTTP 403", "HTTP 429"))
                notes.append(f"{ALL.get(comp, comp)}: {err}")
            elif not df.empty:
                total += db.upsert_matches(df, source or "ESPN")
    if blocked >= 5:
        db.set_cooldown("espn", 15, "Many HTTP 403/429 responses")
        notes.append("ESPN is blocking requests from this server; worldwide sync paused for 15 minutes")
    return notes, total


# ----------------------------------------------------------------- Unified Fallback Router
def load_matches(
    fd_key: str = "",
    high_key: str = "",
    force_refresh: bool = False,
    cache_ttl_hours: float = 4.0,
) -> tuple[pd.DataFrame, list[str], list[str]]:
    """Load matches via DB cache first, otherwise run multi-provider fallback router.

    Returns (df, warnings, sources_used).
    """
    db.init_db()
    age = db.last_sync_age_hours()
    stored = db.load_stored_matches()

    if not force_refresh and not stored.empty and age is not None and age < cache_ttl_hours:
        db.settle_predictions(stored)
        return stored, [], [f"{db.db_backend_label()} cache ({age:.1f}h old)"]

    warnings: list[str] = []
    sources_used: set[str] = set()
    fd_cool, fd_err = db.is_in_cooldown("football-data.org")
    hl_cool, hl_err = db.is_in_cooldown("highlightly")
    espn_cool, espn_err = db.is_in_cooldown("espn")
    first_fd = True

    for comp, name in ALL.items():
        if comp in WORLD:      # handled in parallel by sync_world() below
            continue
        fetched = pd.DataFrame(columns=COLS)
        used_source = None

        # 1. Try football-data.org when supported, key provided, and not in cooldown
        if fd_key and comp in FOOTBALL_DATA_COMPS and not fd_cool:
            try:
                if not first_fd:
                    time.sleep(6.2)
                first_fd = False
                fetched = _fetch_football_data_comp(comp, fd_key)
                if not fetched.empty:
                    used_source = "football-data.org"
                    db.clear_cooldown("football-data.org")
            except requests.HTTPError as e:
                code = e.response.status_code if e.response is not None else 0
                if code in (401, 403):
                    db.set_cooldown("football-data.org", 60, f"HTTP {code}")
                    fd_cool = True
                elif code == 429:
                    db.set_cooldown("football-data.org", 10, "HTTP 429 rate limit")
                    fd_cool = True
                warnings.append(f"{name}: football-data.org HTTP {code} → falling back")
            except Exception as e:
                warnings.append(f"{name}: football-data.org error ({e}) → falling back")

        # 2. Try Highlightly when key provided and not in cooldown (covers EL, UECL, Top 5)
        if fetched.empty and high_key and not hl_cool:
            try:
                fetched = _fetch_highlightly_comp(comp, high_key)
                if not fetched.empty:
                    used_source = "Highlightly"
                    db.clear_cooldown("highlightly")
            except requests.HTTPError as e:
                code = e.response.status_code if e.response is not None else 0
                if code in (401, 403):
                    db.set_cooldown("highlightly", 60, f"HTTP {code}")
                    hl_cool = True
                elif code == 429:
                    db.set_cooldown("highlightly", 15, "HTTP 429 rate limit")
                    hl_cool = True
                warnings.append(f"{name}: Highlightly HTTP {code} → falling back")
            except Exception as e:
                warnings.append(f"{name}: Highlightly error ({e}) → falling back")

        # 3. Fallback to ESPN public JSON (covers UCL, UEL, UECL, Top 5, Others with no key)
        if fetched.empty and comp in ESPN_LEAGUES and not espn_cool:
            try:
                fetched = _fetch_espn_comp(comp, days_back=120, days_ahead=7)
                if not fetched.empty:
                    used_source = "ESPN"
                    db.clear_cooldown("espn")
            except requests.HTTPError as e:
                code = e.response.status_code if e.response is not None else 0
                if code in (403, 429):
                    db.set_cooldown("espn", 15, f"HTTP {code}")
                    espn_cool = True
                warnings.append(f"{name}: ESPN HTTP {code}")
            except Exception as e:
                warnings.append(f"{name}: ESPN error ({e})")

        if not fetched.empty and used_source:
            db.upsert_matches(fetched, used_source)
            sources_used.add(used_source)

    world_notes, world_rows = sync_world(force=force_refresh, hl_key=high_key)
    warnings.extend(world_notes)
    if world_rows:
        sources_used.add("ESPN (worldwide)")

    final_df = db.load_stored_matches()
    if final_df.empty:
        raise RuntimeError(
            "No match data could be loaded from any provider. "
            + ("; ".join(warnings) if warnings else "Check network or enable Demo Mode.")
        )

    db.settle_predictions(final_df)
    return final_df, warnings, sorted(sources_used) or [db.db_backend_label()]