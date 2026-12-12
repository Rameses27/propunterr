"use client";

import { useMemo, useState } from "react";
import { BarChart3, CheckCircle2, ClipboardCheck, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import { pct, shortDate } from "@/lib/format";
import { leagueName } from "@/lib/leagues";
import type { SiteData } from "@/lib/types";
import { EmptyState } from "@/components/wensity/empty-state";
import { Chip, OutcomeBadge, Panel, ProbBar, SectionTitle, Stat, TierBadge } from "./ui";

const TIERS = ["All", "Safest", "Solid", "Lower confidence"] as const;
const OUTCOMES = ["All", "won", "lost", "push", "pending"] as const;

export function AccuracyView({ data }: { data: SiteData }) {
  const [tier, setTier] = useState<(typeof TIERS)[number]>("All");
  const [outcome, setOutcome] = useState<(typeof OUTCOMES)[number]>("All");

  const stats = useMemo(() => {
    const hist = data.history;
    const settled = hist.filter((h) => h.outcome !== "pending");
    const nonPush = settled.filter((h) => h.outcome !== "push");
    const wins = settled.filter((h) => h.outcome === "won" || h.outcome === "half_win").length;
    const safest = nonPush.filter((h) => h.tier === "Safest");
    const safestWins = safest.filter(
      (h) => h.outcome === "won" || h.outcome === "half_win",
    ).length;
    const solid = nonPush.filter((h) => h.tier === "Solid");
    const solidWins = solid.filter(
      (h) => h.outcome === "won" || h.outcome === "half_win",
    ).length;
    return {
      total: hist.length,
      settled: settled.length,
      hit: nonPush.length ? wins / nonPush.length : null,
      safest: safest.length ? safestWins / safest.length : null,
      solid: solid.length ? solidWins / solid.length : null,
      wins,
      pushes: settled.filter((h) => h.outcome === "push").length,
    };
  }, [data.history]);

  const rows = useMemo(() => {
    return data.history.filter(
      (h) =>
        (tier === "All" || h.tier === tier) &&
        (outcome === "All" || h.outcome === outcome),
    );
  }, [data.history, tier, outcome]);

  return (
    <div className="space-y-7">
      <SectionTitle
        eyebrow="Honesty check"
        title="Accuracy tracker"
        caption="The worker logs the ten strongest picks per matchday and grades them when matches finish. Nothing is filtered out retroactively."
      />

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat label="Logged picks" value={stats.total} hint="last 300 stored" />
        <Stat label="Settled" value={stats.settled} hint={`${stats.pushes} pushes`} />
        <Stat
          label="Overall hit rate"
          value={stats.hit === null ? "–" : pct(stats.hit, 1)}
          hint={`${stats.wins} wins / ${stats.settled - stats.pushes} graded`}
          accent
        />
        <Stat
          label="Safest tier"
          value={stats.safest === null ? "–" : pct(stats.safest, 1)}
          hint={stats.solid === null ? "no Solid picks yet" : `Solid ${pct(stats.solid, 1)}`}
        />
      </div>

      <section>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-lg border border-white/10 bg-white/[0.02] p-1">
            {TIERS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTier(t)}
                className={cn(
                  "rounded-md px-2 py-1 text-[10px] font-medium transition",
                  tier === t ? "bg-white/[0.09] text-white" : "text-[#8fa79a] hover:text-white",
                )}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1 rounded-lg border border-white/10 bg-white/[0.02] p-1">
            {OUTCOMES.map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => setOutcome(o)}
                className={cn(
                  "rounded-md px-2 py-1 text-[10px] font-medium capitalize transition",
                  outcome === o ? "bg-white/[0.09] text-white" : "text-[#8fa79a] hover:text-white",
                )}
              >
                {o}
              </button>
            ))}
          </div>
          <span className="ml-auto text-[10px] text-[#6f857a]">
            {rows.length} row{rows.length === 1 ? "" : "s"}
          </span>
        </div>

        <Panel className="overflow-hidden">
          {rows.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="size-8 text-[#6f857a]" />}
              title={data.history.length ? "No picks match these filters" : "No picks logged yet"}
              description={
                data.history.length
                  ? "Clear one of the tier or outcome filters."
                  : "Picks are saved by the sync worker each matchday and graded once the results land. In demo mode the history is synthetic."
              }
            />
          ) : (
            <>
              <div className="hidden grid-cols-[5rem_1fr_1.3fr_3.5rem_3.5rem_5.5rem_5rem] gap-2 border-b border-white/[0.06] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6f857a] lg:grid">
                <span>Date</span>
                <span>Match</span>
                <span>Pick</span>
                <span className="text-right">Prob</span>
                <span className="text-right">Conf</span>
                <span>Tier</span>
                <span className="text-right">Result</span>
              </div>
              <div className="divide-y divide-white/[0.05]">
                {rows.slice(0, 150).map((h) => (
                  <div
                    key={`${h.match_uid}-${h.market}`}
                    className="grid gap-1.5 px-4 py-3 lg:grid-cols-[5rem_1fr_1.3fr_3.5rem_3.5rem_5.5rem_5rem] lg:items-center lg:gap-2"
                  >
                    <span className="text-[10px] tabular-nums text-[#8fa79a]">
                      {shortDate(h.match_date.slice(0, 10))}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-white">
                        {h.home} <span className="font-normal text-[#6f857a]">v</span> {h.away}
                      </p>
                      <p className="truncate text-[9px] text-[#6f857a]">{leagueName(h.comp)}</p>
                    </div>
                    <p className="truncate text-[11px] text-[#d6e2da]">{h.pick_label}</p>
                    <span className="hidden text-right text-[11px] tabular-nums text-[#b9cabd] lg:block">
                      {pct(h.prob)}
                    </span>
                    <span className="hidden text-right text-[11px] tabular-nums text-[#b9cabd] lg:block">
                      {pct(h.conf)}
                    </span>
                    <div className="flex items-center justify-between gap-2 lg:block">
                      <TierBadge tier={h.tier} />
                      <span className="text-[10px] tabular-nums text-[#6f857a] lg:hidden">
                        {pct(h.prob)} model
                      </span>
                    </div>
                    <div className="text-right">
                      <OutcomeBadge outcome={h.outcome} />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </Panel>
      </section>

      <section>
        <SectionTitle
          eyebrow="Stored calibration"
          title="Historical check"
          caption="Refit on older data, predicted the most recent window, then compared model probabilities with what actually happened. Refreshed by the worker, not on every page load."
          action={
            data.backtest ? (
              <Chip tone="lime">
                <CheckCircle2 className="size-3" /> {data.backtest.payload.n} matches
              </Chip>
            ) : undefined
          }
        />
        {!data.backtest ? (
          <Panel>
            <EmptyState
              icon={<BarChart3 className="size-8 text-[#6f857a]" />}
              title="No stored backtest yet"
              description="Run sync.py with RUN_BACKTEST=1, or open the demo to see a synthetic calibration run."
            />
          </Panel>
        ) : (
          <div className="grid gap-3 lg:grid-cols-[1fr_1.35fr]">
            <div className="grid grid-cols-3 gap-2.5 lg:grid-cols-1">
              <Stat
                label="Result right"
                value={pct(data.backtest.payload.acc_1x2, 1)}
                hint="home / draw / away"
                accent
              />
              <Stat label="Over 2.5 right" value={pct(data.backtest.payload.acc_o25, 1)} hint="goals market" />
              <Stat label="BTTS right" value={pct(data.backtest.payload.acc_btts, 1)} hint="both teams score" />
            </div>
            <Panel className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#6f857a]">
                  Calibration · model said vs actually won
                </p>
                <Chip>{data.backtest.days}d window</Chip>
              </div>
              <div className="space-y-2.5">
                {data.backtest.payload.calib.map((row) => (
                  <div key={row.Predicted} className="grid grid-cols-[4.6rem_1fr_3.4rem] items-center gap-2">
                    <span className="text-[10px] tabular-nums text-[#8fa79a]">{row.Predicted}</span>
                    <div className="space-y-1">
                      <ProbBar value={row.Avg_probability} tone="lime" />
                      <ProbBar value={row.Actually_won} tone="teal" />
                    </div>
                    <span className="text-right text-[10px] tabular-nums text-[#b9cabd]">
                      {pct(row.Actually_won)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center gap-4 text-[9px] text-[#6f857a]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-4 rounded-full bg-gradient-to-r from-[#93b326] to-[#c8f135]" />
                  model said
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-4 rounded-full bg-gradient-to-r from-[#2dd4bf] to-[#5eead4]" />
                  actually won
                </span>
                <span className="ml-auto">
                  <Target className="mr-1 inline size-3" />
                  {data.backtest.id}
                </span>
              </div>
            </Panel>
          </div>
        )}
      </section>
    </div>
  );
}
