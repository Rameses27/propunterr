import { NOT_PICKS, pretty, priceSignal } from "./markets";
import type { Prediction, PriceMode, Ticket, TicketLeg } from "./types";

export type SlipPrediction = Prediction & { time: string };

const MIN_LEGS: Record<number, number> = { 2: 2, 5: 3, 10: 4 };
const MAX_LEGS: Record<number, number> = { 2: 3, 5: 5, 10: 7 };
const LEG_FLOOR: Record<number, [number, number]> = {
  2: [0.55, 0.55],
  5: [0.5, 0.5],
  10: [0.42, 0.4],
};

export type LockMap = Record<number, Set<string>>;

function legCandidates(
  preds: SlipPrediction[],
  allowFair: boolean,
  minConf: number,
  banned: Set<string>,
  minProb: number,
): TicketLeg[][] {
  const pool: TicketLeg[][] = [];
  preds.forEach((p) => {
    const cands: TicketLeg[] = [];
    for (const [group, label, prob] of p.markets) {
      if (NOT_PICKS.has(group) || !(prob >= minProb && prob < 0.93)) continue;
      const key = `${p.id}|${label}`;
      if (banned.has(key)) continue;
      let conf = Math.min(0.99, prob * p.data_factor);
      const book = p.odds?.[label];
      const hasBook = Boolean(book && book > 1.04);
      if (!hasBook && !allowFair) continue;
      const odds = hasBook ? Number(book) : Math.round((1 / prob) * 100) / 100;
      const [mult, flag] = priceSignal(prob, hasBook ? odds : null);
      conf *= mult;
      if (conf < minConf) continue;
      const edge = hasBook ? prob * odds - 1 : 0;
      cands.push({
        match_uid: p.id,
        comp: p.comp,
        home: p.home,
        away: p.away,
        time: p.time,
        label,
        pick_pretty: pretty(label, p.home, p.away),
        prob,
        conf,
        odds,
        odds_source: hasBook ? "Bookie" : "Fair",
        edge,
        price_flag: flag,
      });
    }
    const bestPerBand = new Map<number, TicketLeg>();
    for (const c of [...cands].sort((a, b) => b.conf - a.conf)) {
      const band = c.odds < 1.2 ? 0 : c.odds < 1.4 ? 1 : c.odds < 1.7 ? 2 : 3;
      if (!bestPerBand.has(band)) bestPerBand.set(band, c);
    }
    if (bestPerBand.size) {
      pool.push([...bestPerBand.values()].sort((a, b) => b.conf - a.conf));
    }
  });
  pool.sort((a, b) => b[0].conf - a[0].conf);
  return pool.slice(0, 26);
}

interface State {
  odds: number;
  conf: number;
  prob: number;
  legs: TicketLeg[];
  used: Set<string>;
}

function searchTicket(
  pool: TicketLeg[][],
  target: number,
  locked: TicketLeg[],
): State | null {
  const lo = target * 0.92;
  const hi = target * 1.3;
  const t = Math.trunc(target);
  const minLegs = MIN_LEGS[t] ?? 2;
  const maxLegs = MAX_LEGS[t] ?? 6;

  let odds0 = 1;
  let conf0 = 1;
  let prob0 = 1;
  const used0 = new Set<string>();
  for (const l of locked) {
    odds0 *= l.odds;
    conf0 *= l.conf;
    prob0 *= l.prob;
    used0.add(l.match_uid);
  }

  let beam: State[] = [{ odds: odds0, conf: conf0, prob: prob0, legs: [...locked], used: used0 }];
  let best: State | null = null;

  for (const cands of pool) {
    if (used0.has(cands[0].match_uid)) continue;
    const next = [...beam];
    for (const state of beam) {
      if (state.legs.length >= maxLegs) continue;
      for (const leg of cands) {
        const no = state.odds * leg.odds;
        if (no > hi) continue;
        const st: State = {
          odds: no,
          conf: state.conf * leg.conf,
          prob: state.prob * leg.prob,
          legs: [...state.legs, leg],
          used: new Set(state.used).add(leg.match_uid),
        };
        next.push(st);
        if (
          no >= lo &&
          no <= hi &&
          st.legs.length >= minLegs &&
          (best === null || st.conf > best.conf)
        ) {
          best = st;
        }
      }
    }
    const groups = new Map<string, State[]>();
    for (const st of next) {
      const progress = Math.min(
        12,
        Math.trunc((Math.log(Math.max(st.odds, 1)) / Math.log(target)) * 8),
      );
      const key = `${st.legs.length}|${progress}`;
      const arr = groups.get(key) ?? [];
      arr.push(st);
      groups.set(key, arr);
    }
    beam = [...groups.values()].flatMap((grp) =>
      [...grp].sort((a, b) => b.conf - a.conf).slice(0, 6),
    );
  }
  return best;
}

export function buildTickets(
  preds: SlipPrediction[],
  targets: readonly number[] = [2, 5, 10],
  priceMode: PriceMode = "auto",
  locked: LockMap = {},
  banned: LockMap = {},
): Ticket[] {
  const out: Ticket[] = [];
  for (const target of targets) {
    const t = Math.trunc(target);
    const ban = banned[t] ?? new Set<string>();
    const [minProb, minConf] = LEG_FLOOR[t] ?? [0.55, 0.55];
    const lockKeys = locked[t] ?? new Set<string>();
    let result: State | null = null;

    const modes = priceMode === "real" ? [false] : priceMode === "any" ? [true] : [false, true];
    for (const allowFair of modes) {
      const pool = legCandidates(preds, allowFair, minConf, ban, minProb);
      const seen = new Set<string>();
      const lockLegs: TicketLeg[] = [];
      for (const cands of pool) {
        for (const c of cands) {
          const key = `${c.match_uid}|${c.label}`;
          if (!lockKeys.has(key) || seen.has(c.match_uid)) continue;
          seen.add(c.match_uid);
          lockLegs.push(c);
        }
      }
      result = searchTicket(pool, target, lockLegs);
      if (result) {
        break;
      }
    }

    if (!result) {
      const n = legCandidates(preds, priceMode !== "real", minConf, ban, minProb).length;
      out.push({
        target: t,
        ok: false,
        legs: [],
        reason: `Only ${n} match${n === 1 ? "" : "es"} have a qualifying pick right now, not enough to reach ${t}x honestly.`,
      });
      continue;
    }

    const sources = new Set(result.legs.map((l) => l.odds_source));
    const warnings = [...new Set(result.legs.map((l) => l.price_flag).filter(Boolean))].sort();
    out.push({
      target: t,
      ok: true,
      reason: "",
      total_odds: Math.round(result.odds * 100) / 100,
      joint_prob: result.prob,
      joint_conf: result.conf,
      ev: result.prob * result.odds - 1,
      basis:
        sources.size === 1 && sources.has("Bookie")
          ? "Bookmaker prices"
          : sources.size === 1 && sources.has("Fair")
            ? "Model fair odds"
            : "Mixed prices",
      warnings,
      legs: result.legs,
    });
  }
  return out;
}

export function addToSet(map: LockMap, target: number, key: string): LockMap {
  const next: LockMap = { ...map };
  const set = new Set(next[target] ?? []);
  set.add(key);
  next[target] = set;
  return next;
}

export function toggleSet(map: LockMap, target: number, key: string): LockMap {
  const next: LockMap = { ...map };
  const set = new Set(next[target] ?? []);
  if (set.has(key)) set.delete(key);
  else set.add(key);
  next[target] = set;
  return next;
}

export function clearTarget(map: LockMap, target: number): LockMap {
  const next: LockMap = { ...map };
  next[target] = new Set();
  return next;
}
