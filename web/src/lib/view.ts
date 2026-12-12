import { bestPick, NOT_PICKS, pretty, tier } from "./markets";
import { kickoffTime, inDay } from "./format";
import { compsForScopes } from "./leagues";
import type { Prediction, SiteData } from "./types";

export interface DayPrediction extends Prediction {
  time: string;
  top: boolean;
}

export interface Pick {
  p: DayPrediction;
  label: string;
  pick_pretty: string;
  prob: number;
  conf: number;
  tier: string;
}

export interface ValueRow {
  p: DayPrediction;
  label: string;
  pick_pretty: string;
  prob: number;
  odds: number;
  edge: number;
}

export interface DayView {
  shown: DayPrediction[];
  picks: Pick[];
  visiblePicks: Pick[];
  eligible: DayPrediction[];
  valueRows: ValueRow[];
}

export function matchKey(p: { comp: string; home: string; away: string }): string {
  return `${p.comp}|${p.home}|${p.away}`;
}

export function computeDay(
  data: SiteData,
  day: string,
  scopes: string[],
  minConf: number,
  hideShort: boolean,
  strict: boolean,
): DayView {
  const allowed = compsForScopes(scopes);
  const candidates = data.predictions.filter(
    (p) => allowed.has(p.comp) && inDay(p.match_date, day),
  );

  const shown: DayPrediction[] = candidates
    .map((p) => ({ ...p, time: kickoffTime(p.match_date), top: false }))
    .sort((a, b) => Date.parse(a.match_date) - Date.parse(b.match_date));

  const topIds = new Set(
    [...shown]
      .sort((a, b) => b.appeal - a.appeal)
      .slice(0, 3)
      .map((p) => p.id),
  );
  for (const p of shown) p.top = topIds.has(p.id);

  const picks: Pick[] = [];
  for (const p of shown) {
    const b = bestPick(p.markets, hideShort ? 0.93 : 1);
    if (!b) continue;
    const conf = Math.min(0.99, b[2] * p.data_factor);
    picks.push({
      p,
      label: b[1],
      pick_pretty: pretty(b[1], p.home, p.away),
      prob: b[2],
      conf,
      tier: tier(conf),
    });
  }
  picks.sort((a, b) => b.conf - a.conf);

  const eligible = shown.filter(
    (p) =>
      !strict ||
      (p.data_factor >= 0.8 &&
        !p.flags.some((f) => f.toLowerCase().includes("limited")) &&
        p.agree !== "Split"),
  );

  const valueRows: ValueRow[] = [];
  for (const p of shown) {
    for (const [group, label, prob] of p.markets) {
      const price = p.odds?.[label];
      if (!price || prob < 0.3 || prob * price - 1 < 0.05 || NOT_PICKS.has(group)) continue;
      valueRows.push({
        p,
        label,
        pick_pretty: pretty(label, p.home, p.away),
        prob,
        odds: price,
        edge: prob * price - 1,
      });
    }
  }
  valueRows.sort((a, b) => b.edge - a.edge);

  return {
    shown,
    picks,
    visiblePicks: picks.filter((c) => c.conf * 100 >= minConf),
    eligible,
    valueRows,
  };
}
