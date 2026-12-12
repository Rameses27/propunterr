import { neon } from "@neondatabase/serverless";
import { todayKey } from "./format";
import { ALL } from "./leagues";
import type {
  Backtest,
  CoverageRow,
  HistoryRow,
  ModelMeta,
  Prediction,
  SiteData,
  SyncRun,
} from "./types";

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function parse<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}

function n(value: unknown, fallback = 0): number {
  const x = Number(value);
  return Number.isFinite(x) ? x : fallback;
}

function isoPlusDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

export async function loadFromDb(): Promise<SiteData> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = neon(url);

  const [predRows, histRows, btRows, syncRows, metaRows, covRows] = await Promise.all([
    sql`
      SELECT match_uid, comp, match_date, home, away, home_full, away_full,
             lh, la, markets, ah, top_scores, data_factor, agree, flags,
             appeal, odds, status
      FROM match_predictions
      WHERE match_date >= ${isoPlusDays(-1)} AND match_date < ${isoPlusDays(14)}
      ORDER BY match_date ASC
    `,
    sql`
      SELECT match_uid, comp, match_date, home, away, market, pick_label,
             prob, conf, tier, fair_odds, best_odds, outcome, created_at
      FROM predictions
      ORDER BY match_date DESC, conf DESC
      LIMIT 300
    `,
    sql`SELECT id, created_at, days, payload FROM backtests ORDER BY created_at DESC LIMIT 1`,
    sql`
      SELECT id, started_at, finished_at, status, sources, warnings, counts, error
      FROM sync_runs ORDER BY started_at DESC LIMIT 1
    `,
    sql`SELECT key, value, updated_at FROM model_meta`,
    sql`
      SELECT comp,
             SUM(CASE WHEN status = 'FINISHED' THEN 1 ELSE 0 END)::int AS finished,
             MAX(CASE WHEN status = 'FINISHED' THEN date END) AS last_finished,
             SUM(CASE WHEN status <> 'FINISHED' THEN 1 ELSE 0 END)::int AS upcoming
      FROM matches GROUP BY comp
    `,
  ]);

  const predictions: Prediction[] = (predRows as Record<string, unknown>[]).map((r) => ({
    id: String(r.match_uid),
    comp: String(r.comp),
    match_date: String(r.match_date),
    home: String(r.home),
    away: String(r.away),
    home_full: String(r.home_full),
    away_full: String(r.away_full),
    lh: n(r.lh),
    la: n(r.la),
    markets: parse(r.markets, []),
    ah: parse(r.ah, []),
    top_scores: parse(r.top_scores, []),
    data_factor: n(r.data_factor),
    agree: String(r.agree),
    flags: parse(r.flags, []),
    appeal: n(r.appeal),
    odds: parse(r.odds, {}),
    status: String(r.status),
  }));

  const history: HistoryRow[] = (histRows as Record<string, unknown>[]).map((r) => ({
    match_uid: String(r.match_uid),
    comp: String(r.comp),
    match_date: String(r.match_date),
    home: String(r.home),
    away: String(r.away),
    market: String(r.market),
    pick_label: String(r.pick_label),
    prob: n(r.prob),
    conf: n(r.conf),
    tier: String(r.tier),
    fair_odds: r.fair_odds === null ? null : n(r.fair_odds),
    best_odds: r.best_odds === null ? null : n(r.best_odds),
    outcome: String(r.outcome),
    created_at: String(r.created_at),
  }));

  let backtest: Backtest | null = null;
  const bt = (btRows as Record<string, unknown>[])[0];
  if (bt) {
    const payload = parse<Record<string, unknown>>(bt.payload, {});
    const calib = parse<Record<string, unknown>[]>(payload.calib, []).map((c) => ({
      Predicted: String(c.Predicted ?? ""),
      Picks: n(c.Picks),
      Avg_probability: n(c.Avg_probability),
      Actually_won: n(c.Actually_won),
    }));
    backtest = {
      id: String(bt.id),
      created_at: String(bt.created_at),
      days: n(bt.days),
      payload: {
        n: n(payload.n),
        acc_1x2: n(payload.acc_1x2),
        acc_o25: n(payload.acc_o25),
        acc_btts: n(payload.acc_btts),
        calib,
      },
    };
  }

  let sync: SyncRun | null = null;
  const sr = (syncRows as Record<string, unknown>[])[0];
  if (sr) {
    sync = {
      id: String(sr.id),
      started_at: String(sr.started_at),
      finished_at: sr.finished_at ? String(sr.finished_at) : null,
      status: String(sr.status),
      sources: parse(sr.sources, []),
      warnings: parse(sr.warnings, []),
      counts: parse(sr.counts, {}),
      error: sr.error ? String(sr.error) : null,
    };
  }

  const meta: Record<string, { value: unknown; updated_at: string }> = {};
  for (const row of metaRows as Record<string, unknown>[]) {
    meta[String(row.key)] = {
      value: parse(row.value, null),
      updated_at: String(row.updated_at),
    };
  }
  const model = (meta.model?.value as ModelMeta | undefined) ?? null;

  const coverage: Record<string, CoverageRow> = {};
  for (const row of covRows as Record<string, unknown>[]) {
    coverage[String(row.comp)] = {
      finished: n(row.finished),
      last_finished: row.last_finished ? String(row.last_finished) : null,
      upcoming: n(row.upcoming),
    };
  }

  const keys = process.env;
  return {
    demo: false,
    generated_at: new Date().toISOString(),
    anchor: todayKey(),
    predictions,
    history,
    backtest,
    sync,
    model,
    coverage,
    sources: sync?.sources ?? [],
    warnings: sync?.warnings ?? [],
    dbLabel: "Neon PostgreSQL",
    hasKeys: {
      "DATABASE_URL": Boolean(keys.DATABASE_URL?.trim()),
      "FOOTBALL_DATA_KEY": Boolean(keys.FOOTBALL_DATA_KEY?.trim()),
      "HIGHLIGHTLY_KEY": Boolean(keys.HIGHLIGHTLY_KEY?.trim()),
      "ODDS_API_KEY": Boolean(keys.ODDS_API_KEY?.trim()),
      "APP_PASSWORD": Boolean(keys.APP_PASSWORD?.trim()),
    },
    config: { all: ALL, tz: "Africa/Lagos" },
  };
}
