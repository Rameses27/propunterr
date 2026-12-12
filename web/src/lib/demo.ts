import raw from "@/data/demo.json";
import { todayKey } from "./format";
import { ALL } from "./leagues";
import type { DemoFile, SiteData } from "./types";

const DAY_MS = 86_400_000;

function dayDiff(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / DAY_MS);
}

export function demoData(dbLabel = "Demo dataset (no database)"): SiteData {
  const file = raw as unknown as DemoFile;
  const today = todayKey();
  const delta = dayDiff(file.anchor, today) * DAY_MS;
  const shift = (iso: string | null | undefined): string =>
    iso ? new Date(new Date(iso).getTime() + delta).toISOString() : new Date().toISOString();

  const predictions = file.predictions.map((p) => ({
    ...p,
    match_date: shift(p.match_date),
  }));

  const history = file.history.map((h) => ({
    ...h,
    match_date: shift(h.match_date),
    created_at: shift(h.created_at),
  }));

  const backtest = file.backtest
    ? { ...file.backtest, created_at: shift(file.backtest.created_at) }
    : null;

  const sync = file.sync
    ? {
        ...file.sync,
        started_at: shift(file.sync.started_at),
        finished_at: shift(file.sync.finished_at),
      }
    : null;

  return {
    demo: true,
    generated_at: new Date().toISOString(),
    anchor: today,
    predictions,
    history,
    backtest,
    sync,
    model: file.model,
    coverage: file.coverage,
    sources: ["Demo synthetic data"],
    warnings: [],
    dbLabel,
    hasKeys: {
      DATABASE_URL: Boolean(process.env.DATABASE_URL?.trim()),
      FOOTBALL_DATA_KEY: Boolean(process.env.FOOTBALL_DATA_KEY?.trim()),
      HIGHLIGHTLY_KEY: Boolean(process.env.HIGHLIGHTLY_KEY?.trim()),
      ODDS_API_KEY: Boolean(process.env.ODDS_API_KEY?.trim()),
      APP_PASSWORD: Boolean(process.env.APP_PASSWORD?.trim()),
    },
    config: { all: ALL, tz: "Africa/Lagos" },
  };
}
