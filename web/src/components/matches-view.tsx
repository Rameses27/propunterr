"use client";

import { useMemo, useState } from "react";
import { ArrowUpDown, Search, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { pct } from "@/lib/format";
import { leagueName } from "@/lib/leagues";
import type { DayPrediction, DayView } from "@/lib/view";
import type { SiteData } from "@/lib/types";
import { EmptyState } from "@/components/wensity/empty-state";
import { Chip, Panel, ProbBar, SectionTitle, TierBadge } from "./ui";

type Sort = "time" | "confidence" | "appeal";

export function MatchesView({
  data,
  day,
  view,
  pickMap,
  onSelect,
}: {
  data: SiteData;
  day: string;
  view: DayView;
  pickMap: Map<string, { label: string; pretty: string }[]>;
  onSelect: (p: DayPrediction) => void;
}) {  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("time");
  const best = useMemo(() => new Map(view.picks.map((p) => [p.p.id, p])), [view.picks]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = view.shown.filter((p) =>
      needle
        ? `${p.home} ${p.away} ${leagueName(p.comp)}`.toLowerCase().includes(needle)
        : true,
    );
    const copy = [...list];
    if (sort === "confidence") {
      copy.sort((a, b) => (best.get(b.id)?.conf ?? 0) - (best.get(a.id)?.conf ?? 0));
    } else if (sort === "appeal") {
      copy.sort((a, b) => b.appeal - a.appeal);
    }
    return copy;
  }, [view.shown, q, sort, best]);

  return (
    <div className="space-y-4">
      <SectionTitle
        eyebrow={`${view.shown.length} fixtures · ${day}`}
        title="Every match, every market"
        caption="Click any fixture to open the Match Inspector: 65+ markets, Asian handicap settlement, correct scores and bookmaker edges. ⭐ marks the three most appealing fixtures."
      />

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#6f857a]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search team or league, e.g. Arsenal or MLS"
            className="h-10 w-full rounded-lg border border-white/10 bg-white/[0.03] pl-9 pr-3 text-sm text-white placeholder:text-[#6f857a] outline-none transition focus:border-[#c8f135]/40"
          />
        </label>
        <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.02] p-1">
          <ArrowUpDown className="ml-1.5 size-3.5 text-[#6f857a]" />
          {(["time", "confidence", "appeal"] as Sort[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSort(s)}
              className={cn(
                "rounded-md px-2.5 py-1 text-[11px] font-medium capitalize transition",
                sort === s ? "bg-white/[0.09] text-white" : "text-[#8fa79a] hover:text-white",
              )}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <Panel className="overflow-hidden">
        <div className="hidden grid-cols-[3.2rem_1fr_8.5rem_7rem_9rem] gap-3 border-b border-white/[0.06] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6f857a] lg:grid">
          <span>Time</span>
          <span>Fixture</span>
          <span>Result model</span>
          <span>Goals</span>
          <span className="text-right">Top pick</span>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon={<Search className="size-8 text-[#6f857a]" />}
            title={view.shown.length ? "Nothing matches that search" : "No fixtures on this date"}
            description={
              view.shown.length
                ? "Try a shorter team name, or clear the search."
                : "Pick another date, add competitions in Filters, or switch to demo mode."
            }
          />
        ) : (
          <div className="divide-y divide-white/[0.05]">
            {rows.map((p) => {
              const probs = Object.fromEntries(p.markets.map((m) => [m[1], m[2]]));
              const pick = best.get(p.id);
              const extra = pickMap.get(`${p.comp}|${p.home}|${p.away}`) ?? [];
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelect(p)}
                  className="grid w-full gap-2 px-3 py-3 text-left transition hover:bg-white/[0.025] sm:px-4 lg:grid-cols-[3.2rem_1fr_8.5rem_7rem_9rem] lg:items-center lg:gap-3"
                >
                  <div className="flex items-center gap-1.5 lg:block">
                    <span className="text-xs font-semibold tabular-nums text-[#c8f135]">{p.time}</span>
                    {p.top && <Star className="size-3 fill-[#c8f135] text-[#c8f135] lg:mt-0.5" />}
                    <span className="text-[10px] text-[#6f857a] lg:hidden">
                      · {leagueName(p.comp)}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">
                      {p.home} <span className="font-normal text-[#6f857a]">v</span> {p.away}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <span className="hidden text-[10px] text-[#8fa79a] lg:inline">
                        {leagueName(p.comp)}
                      </span>
                      <Chip>{p.agree}</Chip>
                      {p.flags.slice(0, 1).map((f) => (
                        <Chip key={f} tone="warn">
                          {f}
                        </Chip>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      {(["Home win", "Draw", "Away win"] as const).map((label) => (
                        <div key={label} className="flex items-center gap-1.5">
                          <span className="w-2.5 text-[9px] uppercase text-[#6f857a]">
                            {label[0]}
                          </span>
                          <ProbBar
                            value={probs[label] ?? 0}
                            tone={label === "Draw" ? "slate" : "lime"}
                            className="flex-1"
                          />
                          <span className="w-7 text-right text-[9px] tabular-nums text-[#8fa79a]">
                            {Math.round((probs[label] ?? 0) * 100)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-[10px] text-[#8fa79a] lg:block lg:space-y-1">
                    <span className="inline-flex items-center gap-1">
                      O2.5
                      <strong className="font-semibold tabular-nums text-white">
                        {pct(probs["Over 2.5 goals"] ?? 0)}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1 lg:flex">
                      BTTS
                      <strong className="font-semibold tabular-nums text-white">
                        {pct(probs["BTTS Yes"] ?? 0)}
                      </strong>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 lg:block lg:text-right">
                    {pick ? (
                      <>
                        <p className="truncate text-xs font-medium text-[#e6ff9a]">
                          {pick.pick_pretty}
                        </p>
                        <div className="mt-1 flex items-center gap-1.5 lg:justify-end">
                          <TierBadge tier={pick.tier} />
                          <span className="text-[10px] tabular-nums text-[#8fa79a]">
                            {pct(pick.conf)}
                          </span>
                        </div>
                      </>
                    ) : (
                      <span className="text-[10px] text-[#6f857a]">No pick</span>
                    )}
                    {extra.length > 1 && (
                      <p className="mt-1 hidden text-[9px] text-[#6f857a] lg:block">
                        +{extra.length - 1} slip leg{extra.length - 1 === 1 ? "" : "s"}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Panel>

      <p className="text-[10px] text-[#6f857a]">
        {rows.length} shown · {data.demo ? "synthetic demo" : "precomputed rows"} · probabilities
        are model estimates, not guarantees.
      </p>
    </div>
  );
}
