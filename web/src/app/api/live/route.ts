import { cookies } from "next/headers";
import { addDays, todayKey } from "@/lib/format";
import { ALL, ESPN_LEAGUES } from "@/lib/leagues";
import { canonicalTeam } from "@/lib/normalize";
import type { LiveResponse, LiveRow } from "@/lib/types";

export const runtime = "nodejs";

const BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const HEADERS = { "User-Agent": "Mozilla/5.0 (football-predictor personal app)" };
const TTL = 20_000;

type CacheEntry = { at: number; data: LiveResponse };
const cache = new Map<string, CacheEntry>();

function americanToDecimal(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim().toUpperCase().replace("EVEN", "+100");
  const x = Number(s);
  if (!Number.isFinite(x) || x === 0) return null;
  return x > 0 ? Math.round((1 + x / 100) * 100) / 100 : Math.round((1 + 100 / Math.abs(x)) * 100) / 100;
}

function lineValue(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const x = Number(String(value).toLowerCase().replace(/^[ou+ ]+/, "").trim());
  return Number.isFinite(x) ? x : null;
}

function signedLine(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const x = Number(String(value).trim());
  return Number.isFinite(x) ? x : null;
}

function block(blk: Record<string, unknown> | undefined) {
  if (!blk) return {} as Record<string, unknown>;
  return (blk.close ?? blk.open ?? {}) as Record<string, unknown>;
}

function extractPrices(competition: Record<string, unknown>): Record<string, number> {
  const oddsList = (competition.odds ?? []) as Record<string, unknown>[];
  if (!oddsList.length) return {};
  const odds = oddsList[0] ?? {};
  const out: Record<string, number> = {};

  const ml = (odds.moneyline ?? {}) as Record<string, Record<string, unknown>>;
  for (const [side, label] of [
    ["home", "Home win"],
    ["draw", "Draw"],
    ["away", "Away win"],
  ] as const) {
    const price = americanToDecimal(block(ml[side]).odds);
    if (price) out[label] = price;
  }

  const total = (odds.total ?? {}) as Record<string, Record<string, unknown>>;
  for (const [side, word] of [
    ["over", "Over"],
    ["under", "Under"],
  ] as const) {
    const blk = block(total[side]);
    const line = lineValue(blk.line);
    const price = americanToDecimal(blk.odds);
    if (line !== null && price) out[`${word} ${line} goals`] = price;
  }

  const spread = (odds.pointSpread ?? {}) as Record<string, Record<string, unknown>>;
  for (const [side, word] of [
    ["home", "Home"],
    ["away", "Away"],
  ] as const) {
    const blk = block(spread[side]);
    const line = signedLine(blk.line);
    const price = americanToDecimal(blk.odds);
    if (line !== null && price && (Math.abs(line) === 1.5 || Math.abs(line) === 2.5)) {
      out[`${word} ${line > 0 ? "+" : ""}${line}`] = price;
    }
  }
  return out;
}

function state(status: Record<string, unknown> | undefined): [string, string] {
  const t = ((status ?? {}).type ?? {}) as Record<string, unknown>;
  const name = String(t.name ?? "").toUpperCase();
  const st = String(t.state ?? "").toLowerCase();
  if (st === "post" || name.includes("FULL_TIME") || name.includes("FINAL")) return ["FINISHED", "FT"];
  if (name.includes("POSTPONED")) return ["POSTPONED", "PP"];
  if (name.includes("CANCEL")) return ["CANCELLED", "CAN"];
  if (name.includes("HALFTIME")) return ["IN_PLAY", "HT"];
  if (st === "in") {
    const clock = String((status ?? {}).displayClock ?? "").trim();
    return ["IN_PLAY", clock || "LIVE"];
  }
  return ["TIMED", ""];
}

function events(details: unknown, homeId: string): LiveRow["events"] {
  const out: LiveRow["events"] = [];
  for (const d of (details ?? []) as Record<string, unknown>[]) {
    const typeText = String(((d.type ?? {}) as Record<string, unknown>).text ?? "").toLowerCase();
    let kind: LiveRow["events"][number]["kind"] | null = null;
    if (d.scoringPlay || typeText.includes("goal")) kind = "goal";
    else if (d.redCard || typeText.includes("red card")) kind = "red";
    else if (d.yellowCard || typeText.includes("yellow")) kind = "yellow";
    if (!kind) continue;
    const who = ((d.athletesInvolved ?? []) as Record<string, unknown>[])[0] ?? {};
    out.push({
      kind,
      minute: String(((d.clock ?? {}) as Record<string, unknown>).displayValue ?? ""),
      player: String(who.shortName ?? who.displayName ?? ""),
      side: String(((d.team ?? {}) as Record<string, unknown>).id) === String(homeId) ? "home" : "away",
      note: d.ownGoal ? "own goal" : d.penaltyKick ? "penalty" : "",
    });
  }
  return out;
}

function score(value: unknown): number | null {
  const x = Number(value);
  return Number.isFinite(x) ? Math.trunc(x) : null;
}

function parseScoreboard(js: Record<string, unknown>, comp: string): LiveRow[] {
  const rows: LiveRow[] = [];
  for (const ev of (js.events ?? []) as Record<string, unknown>[]) {
    const comps = (ev.competitions ?? []) as Record<string, unknown>[];
    if (!comps.length) continue;
    const c = comps[0] ?? {};
    const cps = (c.competitors ?? []) as Record<string, unknown>[];
    const hc = cps.find((x) => x.homeAway === "home");
    const ac = cps.find((x) => x.homeAway === "away");
    if (!hc || !ac) continue;
    const ht = (hc.team ?? {}) as Record<string, unknown>;
    const at = (ac.team ?? {}) as Record<string, unknown>;
    const h = String(ht.shortDisplayName ?? ht.displayName ?? ht.name ?? "");
    const a = String(at.shortDisplayName ?? at.displayName ?? at.name ?? "");
    if (!h || !a) continue;
    const [status, minute] = state((c.status ?? ev.status) as Record<string, unknown>);
    const venue = (c.venue ?? {}) as Record<string, unknown>;
    const addr = (venue.address ?? {}) as Record<string, unknown>;
    const links = (ev.links ?? []) as Record<string, unknown>[];
    rows.push({
      id: `espn-${ev.id}`,
      comp,
      league: ALL[comp] ?? comp,
      date: String(ev.date ?? ""),
      status,
      minute,
      home: canonicalTeam(h),
      away: canonicalTeam(a),
      hg: status !== "TIMED" ? score(hc.score) : null,
      ag: status !== "TIMED" ? score(ac.score) : null,
      venue: String(venue.fullName ?? ""),
      venue_country: String(addr.country ?? ""),
      events: events(c.details, String(ht.id ?? "")),
      prices: extractPrices(c),
      link: String(
        links.find((l) => String(l.rel ?? "").includes("summary"))?.href ?? "",
      ),
    });
  }
  return rows;
}

async function fetchDay(comp: string, slug: string, day: string): Promise<[LiveRow[], string | null]> {
  try {
    const url = `${BASE}/${slug}/scoreboard?dates=${day.replace(/-/g, "")}&limit=300`;
    const res = await fetch(url, {
      headers: HEADERS,
      next: { revalidate: 20 },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return [[], `${ALL[comp] ?? comp}: HTTP ${res.status}`];
    return [parseScoreboard((await res.json()) as Record<string, unknown>, comp), null];
  } catch (error) {
    return [[], `${ALL[comp] ?? comp}: ${String(error).slice(0, 60)}`];
  }
}

async function fetchComp(comp: string, day: string): Promise<[LiveRow[], string | null]> {
  const slug = ESPN_LEAGUES[comp];
  if (!slug) return [[], null];

  // ESPN retired date-range requests (HTTP 400). A Lagos matchday spans the previous UTC
  // date and the selected one, so ask for both single days and merge by event id.
  const days = [day, addDays(day, -1)];
  const parts = await Promise.all(days.map((d) => fetchDay(comp, slug, d)));
  const byId = new Map<string, LiveRow>();
  for (const [rows] of parts) for (const row of rows) byId.set(row.id, row);
  const error = byId.size > 0 ? null : (parts.map(([, e]) => e).find(Boolean) ?? null);
  return [[...byId.values()], error];
}

export async function GET(request: Request) {
  const jar = await cookies();
  if (jar.get("fp_demo")?.value === "1") {
    return Response.json({
      rows: [],
      notes: ["Live scores are not available in demo mode."],
      fetched_at: new Date().toISOString(),
      demo: true,
    } satisfies LiveResponse);
  }

  const params = new URL(request.url).searchParams;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params.get("day") ?? "") ? params.get("day")! : todayKey();
  const comps = [...new Set((params.get("comps") ?? "").split(",").filter((c) => ESPN_LEAGUES[c]))]
    .sort()
    .slice(0, 28);

  if (!comps.length) {
    return Response.json({
      rows: [],
      notes: [],
      fetched_at: new Date().toISOString(),
    } satisfies LiveResponse);
  }

  const key = `${day}|${comps.join(",")}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return Response.json(hit.data);

  const parts = await Promise.all(comps.map((c) => fetchComp(c, day)));
  const rows = parts.flatMap(([r]) => r);
  const notes = parts.map(([, e]) => e).filter((e): e is string => Boolean(e));

  const data: LiveResponse = {
    rows,
    notes: notes.slice(0, 8),
    fetched_at: new Date().toISOString(),
  };
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 80) {
    for (const [k, v] of cache) if (Date.now() - v.at > 120_000) cache.delete(k);
  }
  return Response.json(data);
}
