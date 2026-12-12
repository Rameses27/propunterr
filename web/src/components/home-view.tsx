"use client";

import {
  ArrowUpRight,
  Flame,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { edgePct, longDate, odds, pct, relativeAge } from "@/lib/format";
import { leagueName } from "@/lib/leagues";
import type { DayView, DayPrediction, Pick } from "@/lib/view";
import type { PriceMode, SiteData, Ticket, TicketLeg } from "@/lib/types";
import { EmptyState } from "@/components/wensity/empty-state";
import { Chip, Panel, ProbBar, SectionTitle, Stat, TierBadge } from "./ui";
import { SlipCard } from "./slip-card";
import { useLive } from "@/lib/use-live";

const PRICE_LABELS: Record<PriceMode, string> = {
  auto: "Auto prices",
  real: "Bookie only",
  any: "Allow fair odds",
};

export function HomeView({
  data,
  day,
  view,
  tickets,
  priceMode,
  onPriceMode,
  locks,
  bans,
  onLock,
  onBan,
  onReset,
  onSelect,
  onOpenMatches,
  onOpenLive,
}: {
  data: SiteData;
  day: string;
  view: DayView;
  tickets: Ticket[];
  priceMode: PriceMode;
  onPriceMode: (mode: PriceMode) => void;
  locks: Record<number, Set<string>>;
  bans: Record<number, Set<string>>;
  onLock: (target: number, leg: TicketLeg) => void;
  onBan: (target: number, leg: TicketLeg) => void;
  onReset: (target: number) => void;
  onSelect: (p: DayPrediction) => void;
  onOpenMatches: () => void;
  onOpenLive: () => void;
}) {
  const comps = [...new Set(view.shown.map((p) => p.comp))];
  const leagues = new Set(view.shown.map((p) => p.comp)).size;
  const topConf = view.picks[0]?.conf ?? 0;
  const bestEdge = view.valueRows[0]?.edge ?? 0;

  return (
    <div className="space-y-8">
      <section className="panel relative overflow-hidden p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-[#c8f135]/10 blur-3xl" />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#c8f135]/30 bg-[#c8f135]/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#d9ff52]">
              <Sparkles className="size-3" /> Matchday board
            </span>
            <Chip>{data.demo ? "Synthetic demo" : "Live database"}</Chip>
            {data.sync && (
              <Chip>
                synced {relativeAge(data.sync.finished_at ?? data.sync.started_at)}
              </Chip>
            )}
          </div>
          <h1 className="mt-4 font-display text-3xl font-semibold leading-[1.05] tracking-tight text-white sm:text-5xl">
            {longDate(day)}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#8fa79a]">
            {view.shown.length
              ? `${view.shown.length} fixtures across ${leagues} competition${
                  leagues === 1 ? "" : "s"
                }. One pick per match, precomputed prices, and slips whose totals actually land near 2×, 5× and 10×.`
              : "No predictable fixtures on this date for the selected competitions. Pick another day or widen the filters."}
          </p>
          <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Stat label="Fixtures" value={view.shown.length} hint={`${leagues} leagues`} />
            <Stat
              label="Picks over filter"
              value={view.visiblePicks.length}
              hint={`of ${view.picks.length} modelled`}
              accent
            />
            <Stat
              label="Strongest pick"
              value={topConf ? pct(topConf) : "–"}
              hint={view.picks[0]?.pick_pretty ?? "No qualifying pick"}
            />
            <Stat
              label="Best value edge"
              value={bestEdge ? edgePct(bestEdge) : "–"}
              hint={view.valueRows[0]?.pick_pretty ?? "No price edge found"}
            />
          </div>
        </div>
      </section>

      <LiveStrip
        day={day}
        comps={comps}
        demo={data.demo}
        onOpenLive={onOpenLive}
      />

      <section>
        <SectionTitle
          eyebrow="One pick per match"
          title="Safest picks"
          caption="The most likely outcome across every market. Confidence drops when data is thin, a team is tired, or the Poisson and Elo models disagree."
          action={
            view.visiblePicks.length > 9 ? (
              <button
                type="button"
                onClick={onOpenMatches}
                className="hidden shrink-0 items-center gap-1 text-xs font-medium text-[#c8f135] hover:underline sm:flex"
              >
                All matches <ArrowUpRight className="size-3.5" />
              </button>
            ) : undefined
          }
        />
        {view.shown.length === 0 ? (
          <Panel>
            <EmptyState
              icon={<ShieldCheck className="size-8 text-[#6f857a]" />}
              title="No fixtures to model"
              description="The worker only precomputes matches it knows both teams for. Change the date, add competitions in Filters, or switch to demo mode."
            />
          </Panel>
        ) : view.visiblePicks.length === 0 ? (
          <Panel>
            <EmptyState
              icon={<ShieldCheck className="size-8 text-[#6f857a]" />}
              title="No picks reach the minimum confidence"
              description="Lower the confidence filter, or untick the near-certain filter to include short prices."
            />
          </Panel>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {view.visiblePicks.slice(0, 9).map((pick, i) => (
              <PickCard
                key={pick.p.id}
                pick={pick}
                rank={i + 1}
                onSelect={() => onSelect(pick.p)}
              />
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionTitle
          eyebrow="Daily multiples"
          title="2× · 5× · 10× slips"
          caption="The target fixes the win chance: roughly 1 in 2, 1 in 5 and 1 in 10. Lock a leg to keep it, or swap it for the next best. One leg per match."
          action={
            <div className="flex shrink-0 gap-1 rounded-lg border border-white/10 bg-white/[0.02] p-1">
              {(Object.keys(PRICE_LABELS) as PriceMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onPriceMode(mode)}
                  className={cn(
                    "rounded-md px-2 py-1 text-[10px] font-semibold transition",
                    priceMode === mode
                      ? "bg-[#c8f135] text-[#0a110e]"
                      : "text-[#8fa79a] hover:text-white",
                  )}
                >
                  {PRICE_LABELS[mode]}
                </button>
              ))}
            </div>
          }
        />
        <div className="grid gap-3 lg:grid-cols-3">
          {tickets.map((ticket) => (
            <SlipCard
              key={ticket.target}
              ticket={ticket}
              predictions={view.shown}
              locks={locks}
              bans={bans}
              onLock={onLock}
              onBan={onBan}
              onReset={onReset}
              onSelect={onSelect}
            />
          ))}
        </div>
      </section>

      <section>
        <SectionTitle
          eyebrow="Against the book"
          title="Value picks"
          caption="Edge = model probability × best price − 1. Treat anything above 15% with suspicion: the model may be missing lineups, injuries or motivation."
        />
        <Panel className="overflow-hidden">
          {view.valueRows.length === 0 ? (
            <EmptyState
              icon={<TrendingUp className="size-8 text-[#6f857a]" />}
              title="No clear value against current prices"
              description={
                view.shown.some((p) => Object.keys(p.odds ?? {}).length)
                  ? "Every qualifying market is priced at or below the model's fair odds."
                  : "No bookmaker prices were found for these matches. ESPN provides prices for many leagues; add ODDS_API_KEY for more."
              }
            />
          ) : (
            <>
              <div className="hidden grid-cols-[1.7fr_1fr_0.6fr_0.6fr_0.6fr] gap-3 border-b border-white/[0.06] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6f857a] sm:grid">
                <span>Match</span>
                <span>Pick</span>
                <span className="text-right">Model</span>
                <span className="text-right">Price</span>
                <span className="text-right">Edge</span>
              </div>
              <div className="divide-y divide-white/[0.05]">
                {view.valueRows.slice(0, 8).map((row, i) => (
                  <button
                    key={`${row.p.id}-${row.label}-${i}`}
                    type="button"
                    onClick={() => onSelect(row.p)}
                    className="grid w-full grid-cols-2 gap-2 px-4 py-3 text-left transition hover:bg-white/[0.025] sm:grid-cols-[1.7fr_1fr_0.6fr_0.6fr_0.6fr] sm:items-center sm:gap-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-white">
                        {row.p.home} v {row.p.away}
                      </p>
                      <p className="truncate text-[10px] text-[#6f857a]">
                        {leagueName(row.p.comp)} · {row.p.time}
                      </p>
                    </div>
                    <p className="truncate text-right text-xs text-[#b9cabd] sm:text-left">
                      {row.pick_pretty}
                    </p>
                    <p className="hidden text-right text-xs tabular-nums text-[#8fa79a] sm:block">
                      {pct(row.prob)}
                    </p>
                    <p className="text-right text-xs font-medium tabular-nums text-white">
                      {odds(row.odds)}
                    </p>
                    <p
                      className={cn(
                        "hidden text-right text-xs font-semibold tabular-nums sm:block",
                        row.edge >= 0.15 ? "text-amber-300" : "text-[#c8f135]",
                      )}
                    >
                      {edgePct(row.edge)}
                    </p>
                  </button>
                ))}
              </div>
            </>
          )}
        </Panel>
        {view.picks.length > 0 && (
          <p className="mt-2 text-[10px] text-[#6f857a]">
            {view.picks.length} modelled matches · one pick per match · probabilities come from a
            Dixon-Coles scoreline matrix with per-league home advantage.
          </p>
        )}
      </section>
    </div>
  );
}

function PickCard({
  pick,
  rank,
  onSelect,
}: {
  pick: Pick;
  rank: number;
  onSelect: () => void;
}) {
  const { p } = pick;
  const group = p.markets.find((m) => m[1] === pick.label)?.[0] ?? "";
  const price = p.odds?.[pick.label];
  return (
    <button
      type="button"
      onClick={onSelect}
      className="panel panel-hover group relative flex flex-col p-4 text-left"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="grid size-5 shrink-0 place-items-center rounded-md bg-white/[0.05] text-[9px] font-bold tabular-nums text-[#c8f135]">
            {rank}
          </span>
          <span className="truncate text-[10px] font-medium uppercase tracking-wide text-[#8fa79a]">
            {leagueName(p.comp)}
          </span>
        </span>
        <span className="shrink-0 text-[11px] font-semibold tabular-nums text-[#8fa79a]">
          {p.time}
        </span>
      </div>

      <p className="mt-3 truncate text-sm font-semibold text-white">
        {p.home} <span className="font-normal text-[#6f857a]">v</span> {p.away}
      </p>

      <div className="mt-2 rounded-lg border border-[#c8f135]/15 bg-[#c8f135]/[0.055] px-2.5 py-2">
        <p className="truncate text-[13px] font-semibold text-[#e6ff9a]">{pick.pick_pretty}</p>
        <p className="mt-0.5 flex items-center justify-between text-[10px] text-[#8fa79a]">
          <span className="truncate">{group}</span>
          <span className="shrink-0 font-semibold tabular-nums text-[#d9ff52]">
            {price ? `@${odds(price)}` : "fair " + odds(1 / pick.prob)}
          </span>
        </p>
      </div>

      <div className="mt-3">
        <ProbBar value={pick.conf} label={pct(pick.conf)} />
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
        <TierBadge tier={pick.tier} />
        <span className="flex items-center gap-1 text-[10px] text-[#6f857a]">
          {p.top && <Star className="size-3 fill-[#c8f135] text-[#c8f135]" />}
          <Flame className="size-3" /> appeal {p.appeal.toFixed(2)}
        </span>
      </div>

      {p.flags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {p.flags.slice(0, 2).map((f) => (
            <Chip key={f} tone="warn">
              {f}
            </Chip>
          ))}
        </div>
      )}
    </button>
  );
}

function LiveStrip({
  day,
  comps,
  demo,
  onOpenLive,
}: {
  day: string;
  comps: string[];
  demo: boolean;
  onOpenLive: () => void;
}) {
  const { rows, loading } = useLive({
    enabled: !demo && comps.length > 0,
    day,
    comps,
    refresh: 30,
  });

  if (demo || comps.length === 0) return null;
  const live = rows.filter((r) => r.status === "IN_PLAY");
  const shown = (live.length ? live : rows.filter((r) => r.status === "TIMED")).slice(0, 8);
  if (!loading && shown.length === 0) return null;

  return (
    <section className="panel overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "size-1.5 rounded-full",
              live.length ? "live-dot bg-[#c8f135]" : "bg-[#6f857a]",
            )}
          />
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8fa79a]">
            {live.length ? `${live.length} live now` : "Coming up"}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenLive}
          className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[#c8f135] hover:underline"
        >
          Live board <ArrowUpRight className="size-3" />
        </button>
      </div>
      <div className="no-scrollbar flex gap-2 overflow-x-auto p-3">
        {loading && shown.length === 0
          ? Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-20 w-56 shrink-0 animate-pulse rounded-xl bg-white/[0.04]" />
            ))
          : shown.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={onOpenLive}
                className="w-56 shrink-0 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5 text-left transition hover:border-[#c8f135]/25 hover:bg-white/[0.04]"
              >
                <div className="flex items-center justify-between text-[9px] uppercase tracking-wide text-[#6f857a]">
                  <span className="truncate">{m.league}</span>
                  <span className={m.status === "IN_PLAY" ? "text-[#c8f135]" : ""}>
                    {m.status === "IN_PLAY" ? m.minute : new Date(m.date).toLocaleTimeString("en-GB", {
                      timeZone: "Africa/Lagos",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <div className="mt-1.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-white">{m.home}</span>
                    <span className="tabular-nums text-xs text-[#c8f135]">{m.hg ?? "–"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-white">{m.away}</span>
                    <span className="tabular-nums text-xs text-[#c8f135]">{m.ag ?? "–"}</span>
                  </div>
                </div>
              </button>
            ))}
      </div>
    </section>
  );
}
