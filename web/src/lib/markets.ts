import type { Market, TicketLeg } from "./types";

export const NOT_PICKS = new Set(["Draw no bet", "Goal ranges", "Asian Handicap"]);

type Fn = (h: number, a: number) => boolean;

export const MARKETS: { group: string; label: string; fn: Fn }[] = [];

function add(group: string, label: string, fn: Fn) {
  MARKETS.push({ group, label, fn });
}

add("Result", "Home win", (h, a) => h > a);
add("Result", "Draw", (h, a) => h === a);
add("Result", "Away win", (h, a) => h < a);
add("Double chance", "Home or Draw", (h, a) => h >= a);
add("Double chance", "Home or Away", (h, a) => h !== a);
add("Double chance", "Draw or Away", (h, a) => h <= a);
for (const x of [0.5, 1.5, 2.5, 3.5, 4.5]) {
  add("Total goals", `Over ${x} goals`, (h, a) => h + a > x);
  add("Total goals", `Under ${x} goals`, (h, a) => h + a < x);
}
add("BTTS", "BTTS Yes", (h, a) => h > 0 && a > 0);
add("BTTS", "BTTS No", (h, a) => h === 0 || a === 0);
add("BTTS", "BTTS & Over 2.5", (h, a) => h > 0 && a > 0 && h + a > 2.5);
add("BTTS", "BTTS & Under 2.5", (h, a) => h > 0 && a > 0 && h + a < 2.5);
for (const x of [0.5, 1.5, 2.5]) {
  add("Team goals", `Home over ${x} goals`, (h) => h > x);
  add("Team goals", `Away over ${x} goals`, (_h, a) => a > x);
}
add("Team goals", "Home under 1.5 goals", (h) => h < 1.5);
add("Team goals", "Away under 1.5 goals", (_h, a) => a < 1.5);
for (const x of [1.5, 2.5]) {
  add("Handicap", `Home -${x}`, (h, a) => h - a > x);
  add("Handicap", `Away -${x}`, (h, a) => a - h > x);
  add("Handicap", `Home +${x}`, (h, a) => h - a > -x);
  add("Handicap", `Away +${x}`, (h, a) => a - h > -x);
}
add("Clean sheet", "Home clean sheet", (_h, a) => a === 0);
add("Clean sheet", "Away clean sheet", (h) => h === 0);
add("Clean sheet", "Home win to nil", (h, a) => h > a && a === 0);
add("Clean sheet", "Away win to nil", (h, a) => a > h && h === 0);
add("Goal ranges", "0-1 goals", (h, a) => h + a <= 1);
add("Goal ranges", "2-3 goals", (h, a) => h + a >= 2 && h + a <= 3);
add("Goal ranges", "4+ goals", (h, a) => h + a >= 4);

export const FN: Record<string, Fn> = Object.fromEntries(MARKETS.map((m) => [m.label, m.fn]));
export const GROUP: Record<string, string> = Object.fromEntries(MARKETS.map((m) => [m.label, m.group]));

export function pretty(label: string, home: string, away: string): string {
  return label.split("Home").join(home).split("Away").join(away);
}

export function bestPick(markets: Market[], hideAbove = 0.93): Market | null {
  let best: Market | null = null;
  for (const m of markets) {
    if (NOT_PICKS.has(m[0]) || m[2] > hideAbove) continue;
    if (!best || m[2] > best[2]) best = m;
  }
  return best;
}

export function tier(conf: number): "Safest" | "Solid" | "Lower confidence" {
  return conf >= 0.8 ? "Safest" : conf >= 0.7 ? "Solid" : "Lower confidence";
}

export function priceSignal(prob: number, odds?: number | null): [number, string] {
  if (!odds || odds <= 1.01) return [1, ""];
  const edge = prob * odds - 1;
  if (edge > 0.25) return [0.85, "market disagrees strongly"];
  if (edge > 0.12) return [0.93, "market disagrees"];
  if (edge < -0.08) return [0.97, "market more confident"];
  return [1, ""];
}

const near = (x: number, y: number) => Math.abs(x - y) < 1e-9;

export type Outcome = "won" | "lost" | "push" | "half_win" | "half_loss";

export function settleMarket(label: string, hg: number, ag: number): Outcome {
  const fn = FN[label];
  if (fn) return fn(hg, ag) ? "won" : "lost";
  if (label === "Draw no bet: Home") return hg === ag ? "push" : hg > ag ? "won" : "lost";
  if (label === "Draw no bet: Away") return hg === ag ? "push" : ag > hg ? "won" : "lost";
  if (label.includes(" AH ")) {
    const idx = label.indexOf(" AH ");
    const side = label.slice(0, idx);
    const line = Number(label.slice(idx + 4));
    const diff = side === "Home" ? hg - ag : ag - hg;
    const net = diff + line;
    if (net >= 0.5) return "won";
    if (near(net, 0.25)) return "half_win";
    if (near(net, 0)) return "push";
    if (near(net, -0.25)) return "half_loss";
    return "lost";
  }
  return "lost";
}

export function pickState(
  label: string,
  hg: number | null,
  ag: number | null,
  status: string,
): string {
  if (hg === null || ag === null || status === "TIMED") return "pending";
  const res = settleMarket(label, hg, ag);
  if (status === "FINISHED") return res;
  return (
    { won: "winning", half_win: "winning", push: "level", half_loss: "losing", lost: "losing" }[
      res
    ] ?? "pending"
  );
}

export function legKey(leg: Pick<TicketLeg, "match_uid" | "label">): string {
  return `${leg.match_uid}|${leg.label}`;
}
