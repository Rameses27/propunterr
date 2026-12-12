"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, CircleDot, Goal, Info, Shield, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { edgePct, kickoffTime, longDate, odds, pct } from "@/lib/format";
import { leagueName } from "@/lib/leagues";
import { NOT_PICKS, pretty } from "@/lib/markets";
import type { DayPrediction } from "@/lib/view";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/wensity/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/wensity/tabs";
import { Button } from "@/components/wensity/button";
import { AgreeBadge, Chip, Divider, ProbBar, ValueRow } from "./ui";

const GROUPS: Record<string, string[]> = {
  result: ["Result", "Double chance", "Draw no bet"],
  goals: ["Total goals", "BTTS", "Team goals", "Goal ranges"],
  handicap: [],
  clean: ["Handicap", "Clean sheet"],
  scores: [],
};

export function Inspector({
  prediction,
  onClose,
  onOpenMatches,
}: {
  prediction: DayPrediction | null;
  onClose: () => void;
  onOpenMatches: () => void;
}) {
  const [tab, setTab] = useState("result");
  const p = prediction;

  const probs = useMemo(
    () => Object.fromEntries((p?.markets ?? []).map((m) => [m[1], m[2]])),
    [p],
  );
  const fair = (prob: number | undefined) => (prob && prob > 0.001 ? odds(1 / prob) : "–");

  return (
    <Sheet open={Boolean(p)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" accessibilityTitle="Match inspector">
        {p && (
          <>
            <SheetHeader className="pb-3">
              <div className="flex items-center gap-2 pr-8">
                <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#c8f135]">
                  {leagueName(p.comp)}
                </span>
                <span className="text-[10px] text-[#6f857a]">·</span>
                <span className="text-[10px] text-[#8fa79a]">
                  {longDate(p.match_date.slice(0, 10))} · {kickoffTime(p.match_date)}
                </span>
              </div>
              <SheetTitle className="mt-2 text-lg leading-tight">
                {p.home} <span className="font-normal text-[#6f857a]">v</span> {p.away}
              </SheetTitle>
              <SheetDescription className="sr-only">
                Every market for {p.home} versus {p.away}
              </SheetDescription>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Chip tone="lime">
                  <Goal className="size-3" /> xG {p.lh.toFixed(2)} – {p.la.toFixed(2)}
                </Chip>
                <AgreeBadge agree={p.agree} />
                <Chip>
                  <Shield className="size-3" /> factor {pct(p.data_factor)}
                </Chip>
                {p.top && (
                  <Chip tone="lime">
                    <Star className="size-3 fill-current" /> top appeal
                  </Chip>
                )}
                {p.flags.map((f) => (
                  <Chip key={f} tone="warn">
                    {f}
                  </Chip>
                ))}
              </div>
            </SheetHeader>

            <SheetBody className="space-y-5 pt-0">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["Home", "Home win"],
                    ["Draw", "Draw"],
                    ["Away", "Away win"],
                  ] as const
                ).map(([label, key]) => (
                  <div
                    key={key}
                    className={cn(
                      "rounded-xl border border-white/[0.07] bg-white/[0.02] p-2.5 text-center",
                      key !== "Draw" && (probs[key] ?? 0) > 0.5 && "border-[#c8f135]/25 bg-[#c8f135]/[0.05]",
                    )}
                  >
                    <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[#6f857a]">
                      {label}
                    </p>
                    <p className="mt-1 font-display text-lg font-semibold tabular-nums text-white">
                      {pct(probs[key] ?? 0)}
                    </p>
                    <p className="text-[9px] tabular-nums text-[#8fa79a]">fair {fair(probs[key])}</p>
                    <ProbBar value={probs[key] ?? 0} className="mt-1.5" />
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {p.top_scores.slice(0, 6).map(([score, prob]) => (
                  <span
                    key={score}
                    className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-2 py-1 text-[10px] tabular-nums text-[#b9cabd]"
                  >
                    <strong className="text-white">{score}</strong>{" "}
                    <span className="text-[#8fa79a]">{pct(prob, 1)}</span>
                  </span>
                ))}
              </div>

              <Tabs value={tab} onValueChange={setTab} variant="segmented" size="sm">
                <TabsList className="grid w-full grid-cols-5">
                  <TabsTrigger value="result" className="px-1 text-[10px]">
                    Result
                  </TabsTrigger>
                  <TabsTrigger value="goals" className="px-1 text-[10px]">
                    Goals
                  </TabsTrigger>
                  <TabsTrigger value="handicap" className="px-1 text-[10px]">
                    AH
                  </TabsTrigger>
                  <TabsTrigger value="clean" className="px-1 text-[10px]">
                    Clean
                  </TabsTrigger>
                  <TabsTrigger value="scores" className="px-1 text-[10px]">
                    Scores
                  </TabsTrigger>
                </TabsList>

                {Object.entries(GROUPS).map(([key, groups]) => (
                  <TabsContent key={key} value={key} className="pt-3">
                    {key === "handicap" ? (
                      <AhTable p={p} />
                    ) : key === "scores" ? (
                      <ScoreTable p={p} />
                    ) : (
                      <MarketTable p={p} groups={groups} />
                    )}
                  </TabsContent>
                ))}
              </Tabs>

              <Divider />

              <div className="grid grid-cols-2 gap-x-4">
                <ValueRow label="Model" value={p.agree} />
                <ValueRow label="Data factor" value={pct(p.data_factor)} />
                <ValueRow label="Appeal" value={p.appeal.toFixed(2)} />
                <ValueRow
                  label="Markets"
                  value={`${p.markets.length + p.ah.length} priced`}
                />
              </div>

              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6f857a]">
                  <Info className="size-3" /> Reading the numbers
                </p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#8fa79a]">
                  Fair odds are 1 ÷ probability before margin. Best price is the highest quote found
                  from ESPN or The Odds API. Edge is probability × price − 1; a large edge usually
                  means the market knows something the model does not.
                </p>
              </div>
            </SheetBody>

            <div className="flex items-center justify-between gap-2 border-t border-white/[0.07] px-5 py-3">
              <span className="flex items-center gap-1.5 text-[10px] text-[#6f857a]">
                <CircleDot className="size-3 text-[#c8f135]" /> Precomputed by the sync worker
              </span>
              <Button variant="secondary" size="sm" onClick={onOpenMatches}>
                All matches <ArrowUpRight className="size-3.5" />
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function MarketTable({ p, groups }: { p: DayPrediction; groups: string[] }) {
  const rows = p.markets.filter((m) => groups.includes(m[0]));
  if (!rows.length) return <Empty />;
  return (
    <div className="divide-y divide-white/[0.05]">
      {rows.map(([group, label, prob]) => {
        const price = p.odds?.[label];
        const edge = price ? prob * price - 1 : null;
        const hide = NOT_PICKS.has(group);
        return (
          <div key={label} className="py-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium leading-snug text-white">
                  {pretty(label, p.home, p.away)}
                </p>
                <p className="mt-0.5 text-[9px] uppercase tracking-wide text-[#6f857a]">{group}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-xs font-semibold tabular-nums text-[#c8f135]">{pct(prob)}</p>
                {price ? (
                  <p className="text-[9px] tabular-nums text-[#8fa79a]">best {odds(price)}</p>
                ) : (
                  <p className="text-[9px] tabular-nums text-[#6f857a]">fair {odds(1 / prob)}</p>
                )}
              </div>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <ProbBar value={prob} className="flex-1" />
              {edge !== null && !hide && (
                <span
                  className={cn(
                    "w-11 text-right text-[9px] font-semibold tabular-nums",
                    edge >= 0.15 ? "text-amber-300" : edge > 0 ? "text-[#c8f135]" : "text-[#6f857a]",
                  )}
                >
                  {edgePct(edge)}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AhTable({ p }: { p: DayPrediction }) {
  const [side, setSide] = useState<"Home" | "Away">("Home");
  const rows = p.ah.filter((a) => a.side === side);
  return (
    <div>
      <div className="mb-2 flex gap-1 rounded-lg border border-white/10 bg-white/[0.02] p-1">
        {(["Home", "Away"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSide(s)}
            className={cn(
              "flex-1 rounded-md px-2 py-1 text-[11px] font-medium transition",
              side === s ? "bg-white/[0.09] text-white" : "text-[#8fa79a]",
            )}
          >
            {s === "Home" ? p.home : p.away}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-[1fr_2.6rem_2.6rem_2.6rem_2.8rem] gap-1 border-b border-white/[0.06] pb-1.5 text-[9px] font-semibold uppercase tracking-wide text-[#6f857a]">
        <span>Line</span>
        <span className="text-right">Win</span>
        <span className="text-right">½</span>
        <span className="text-right">Push</span>
        <span className="text-right">Fair</span>
      </div>
      <div className="divide-y divide-white/[0.04]">
        {rows.map((a) => (
          <div
            key={a.label}
            className="grid grid-cols-[1fr_2.6rem_2.6rem_2.6rem_2.8rem] items-center gap-1 py-1.5 text-[10px] tabular-nums"
          >
            <span className="truncate text-[#b9cabd]">{a.line > 0 ? `+${a.line}` : a.line}</span>
            <span className="text-right text-white">{pct(a.win)}</span>
            <span className="text-right text-[#8fa79a]">{pct(a.half_win)}</span>
            <span className="text-right text-[#8fa79a]">{pct(a.push)}</span>
            <span className="text-right font-medium text-[#c8f135]">{odds(1 / a.fair_prob)}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[9px] leading-relaxed text-[#6f857a]">
        Fair cover blends wins, half wins and pushes. A quarter line can win or lose half the stake.
      </p>
    </div>
  );
}

function ScoreTable({ p }: { p: DayPrediction }) {
  return (
    <div className="space-y-2">
      {p.top_scores.map(([score, prob]) => (
        <div key={score} className="flex items-center gap-2">
          <span className="w-9 text-xs font-semibold tabular-nums text-white">{score}</span>
          <ProbBar value={prob} tone={prob > 0.1 ? "lime" : "slate"} className="flex-1" />
          <span className="w-11 text-right text-[10px] tabular-nums text-[#8fa79a]">
            {pct(prob, 1)}
          </span>
        </div>
      ))}
    </div>
  );
}

function Empty() {
  return <p className="py-6 text-center text-xs text-[#6f857a]">No markets in this group.</p>;
}
