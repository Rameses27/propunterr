"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Database,
  House,
  LayoutList,
  Radio,
  SlidersHorizontal,
  Sparkles,
  Target,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { addDays, dayKey, todayKey } from "@/lib/format";
import { SCOPE_KEYS, SCOPES, compsForScopes } from "@/lib/leagues";
import { computeDay, matchKey, type DayPrediction } from "@/lib/view";
import { buildTickets, addToSet, toggleSet, clearTarget, type LockMap } from "@/lib/slips";
import type { PriceMode, SiteData, TicketLeg } from "@/lib/types";
import { Button } from "@/components/wensity/button";
import { Select } from "@/components/wensity/select";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/wensity/sheet";
import { Switch } from "@/components/wensity/switch";
import { HomeView } from "./home-view";
import { MatchesView } from "./matches-view";
import { LiveView } from "./live-view";
import { AccuracyView } from "./accuracy-view";
import { SystemView } from "./system-view";
import { Inspector } from "./inspector";

type Tab = "home" | "live" | "matches" | "accuracy" | "system";

const TABS: { id: Tab; label: string; icon: typeof House }[] = [
  { id: "home", label: "Home", icon: House },
  { id: "live", label: "Live", icon: Radio },
  { id: "matches", label: "Matches", icon: LayoutList },
  { id: "accuracy", label: "Accuracy", icon: Target },
  { id: "system", label: "System", icon: Database },
];

function initialDay(data: SiteData): string {
  const today = data.anchor || todayKey();
  const days = [...new Set(data.predictions.map((p) => dayKey(p.match_date)))].sort();
  if (days.includes(today)) return today;
  return days.find((d) => d >= today) ?? days[days.length - 1] ?? today;
}

export function App({ data }: { data: SiteData }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [demoBusy, setDemoBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("home");
  const [day, setDay] = useState(() => initialDay(data));
  const [scopes, setScopes] = useState<string[]>(SCOPE_KEYS);
  const [minConf, setMinConf] = useState(65);
  const [hideShort, setHideShort] = useState(true);
  const [strict, setStrict] = useState(true);
  const [priceMode, setPriceMode] = useState<PriceMode>("auto");
  const [refresh, setRefresh] = useState(60);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selected, setSelected] = useState<DayPrediction | null>(null);
  const [locks, setLocks] = useState<LockMap>({});
  const [bans, setBans] = useState<LockMap>({});

  const view = useMemo(
    () => computeDay(data, day, scopes, minConf, hideShort, strict),
    [data, day, scopes, minConf, hideShort, strict],
  );

  const tickets = useMemo(
    () => buildTickets(view.eligible, [2, 5, 10], priceMode, locks, bans),
    [view.eligible, priceMode, locks, bans],
  );

  const pickMap = useMemo(() => {
    const map = new Map<string, { label: string; pretty: string }[]>();
    for (const pick of view.visiblePicks.slice(0, 14)) {
      const k = matchKey(pick.p);
      map.set(k, [
        ...(map.get(k) ?? []),
        { label: pick.label, pretty: pick.pick_pretty },
      ]);
    }
    return map;
  }, [view.visiblePicks]);

  const picksMap = useMemo(() => {
    const map = new Map<string, { label: string; pretty: string; target?: number }[]>();
    for (const pick of view.visiblePicks.slice(0, 12)) {
      const k = matchKey(pick.p);
      map.set(k, [
        ...(map.get(k) ?? []),
        { label: pick.label, pretty: pick.pick_pretty },
      ]);
    }
    for (const tk of tickets) {
      if (!tk.ok) continue;
      for (const leg of tk.legs) {
        const k = matchKey(leg);
        map.set(k, [
          ...(map.get(k) ?? []),
          { label: leg.label, pretty: `${leg.pick_pretty} (${tk.target}x slip)`, target: tk.target },
        ]);
      }
    }
    return map;
  }, [view.visiblePicks, tickets]);

  const toggleDemo = useCallback(async () => {
    setDemoBusy(true);
    try {
      await fetch("/api/demo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ demo: !data.demo }),
      });
      startTransition(() => router.refresh());
    } finally {
      setDemoBusy(false);
    }
  }, [data.demo, router]);

  const onLock = useCallback((target: number, leg: TicketLeg) => {
    setLocks((prev) => toggleSet(prev, target, `${leg.match_uid}|${leg.label}`));
  }, []);

  const onBan = useCallback((target: number, leg: TicketLeg) => {
    const key = `${leg.match_uid}|${leg.label}`;
    setBans((prev) => addToSet(prev, target, key));
    setLocks((prev) => {
      const next = { ...prev };
      const set = new Set(next[target] ?? []);
      set.delete(key);
      next[target] = set;
      return next;
    });
  }, []);

  const onReset = useCallback((target: number) => {
    setBans((prev) => clearTarget(prev, target));
    setLocks((prev) => clearTarget(prev, target));
  }, []);

  const allowedComps = useMemo(() => [...compsForScopes(scopes)], [scopes]);
  const liveComps = useMemo(
    () => [...new Set(view.shown.map((p) => p.comp))],
    [view.shown],
  );

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#0a110e]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setTab("home")}
            className="flex shrink-0 items-center gap-2.5 text-left"
            aria-label="Punterr home"
          >
            <span className="grid size-9 place-items-center rounded-xl bg-[#c8f135] text-base font-black text-[#0a110e] shadow-[0_0_28px_-8px_rgba(200,241,53,0.65)]">
              P
            </span>
            <span className="hidden sm:block">
              <span className="block font-display text-[15px] font-semibold leading-none text-white">
                Punterr
              </span>
              <span className="mt-1 block text-[9px] font-semibold uppercase tracking-[0.22em] text-[#8fa79a]">
                Football model
              </span>
            </span>
          </button>

          <div className="mx-auto flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
            <button
              type="button"
              onClick={() => setDay((d) => addDays(d, -1))}
              className="grid size-7 place-items-center rounded-lg text-[#8fa79a] transition hover:bg-white/[0.06] hover:text-white"
              aria-label="Previous day"
            >
              <ChevronLeft className="size-4" />
            </button>
            <label className="relative flex items-center gap-1.5 px-1">
              <CalendarDays className="size-3.5 text-[#c8f135]" />
              <input
                type="date"
                value={day}
                onChange={(e) => e.target.value && setDay(e.target.value)}
                aria-label="Matchday"
                className="w-[7.6rem] bg-transparent text-center text-xs font-medium text-white outline-none [color-scheme:dark] sm:w-[8.5rem] sm:text-sm"
              />
            </label>
            <button
              type="button"
              onClick={() => setDay((d) => addDays(d, 1))}
              className="grid size-7 place-items-center rounded-lg text-[#8fa79a] transition hover:bg-white/[0.06] hover:text-white"
              aria-label="Next day"
            >
              <ChevronRight className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setDay(todayKey())}
              className="hidden rounded-lg px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[#c8f135] transition hover:bg-[#c8f135]/10 sm:block"
            >
              Today
            </button>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={toggleDemo}
              disabled={demoBusy || pending}
              className={cn(
                "hidden items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide transition sm:flex",
                data.demo
                  ? "border-[#c8f135]/40 bg-[#c8f135]/10 text-[#d9ff52]"
                  : "border-white/10 bg-white/[0.03] text-[#8fa79a] hover:text-white",
              )}
              title="Toggle synthetic demo data"
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  data.demo ? "bg-[#c8f135]" : "bg-[#6f857a]",
                )}
              />
              Demo
            </button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setFiltersOpen(true)}
              leftIcon={<SlidersHorizontal className="size-4" />}
            >
              <span className="hidden sm:inline">Filters</span>
            </Button>
          </div>
        </div>

        <div className="mx-auto hidden max-w-7xl px-4 pb-2 sm:px-6 lg:block">
          <nav className="flex items-center gap-1">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={cn(
                  "relative flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition",
                  tab === id
                    ? "text-white"
                    : "text-[#8fa79a] hover:bg-white/[0.04] hover:text-white",
                )}
              >
                <Icon className={cn("size-4", tab === id && "text-[#c8f135]")} />
                {label}
                {tab === id && (
                  <span className="absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-[#c8f135]" />
                )}
              </button>
            ))}
            <span className="ml-auto flex items-center gap-2 text-[11px] text-[#6f857a]">
              <span className="size-1.5 rounded-full bg-[#c8f135]" />
              {data.dbLabel}
            </span>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-7">
        {data.demo && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#c8f135]/20 bg-[#c8f135]/[0.06] px-4 py-2.5 text-xs text-[#d9ff52]">
            <span>
              <strong className="font-semibold">Demo mode.</strong>{" "}
              Fixtures and results are synthetic and shift to today automatically.
            </span>
            {data.hasKeys.DATABASE_URL ? (
              <button
                type="button"
                onClick={toggleDemo}
                className="rounded-md border border-[#c8f135]/30 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide hover:bg-[#c8f135]/10"
              >
                Try live data
              </button>
            ) : (
              <span className="rounded-md border border-[#c8f135]/20 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[#c8f135]/70">
                Set DATABASE_URL for live rows
              </span>
            )}
          </div>
        )}
        {data.error && (
          <div className="mb-4 rounded-xl border border-rose-400/30 bg-rose-400/[0.08] px-4 py-2.5 text-xs text-rose-200">
            {data.error}
          </div>
        )}

        <div key={tab} className="rise-in">
          {tab === "home" && (
            <HomeView
              data={data}
              day={day}
              view={view}
              tickets={tickets}
              priceMode={priceMode}
              onPriceMode={setPriceMode}
              locks={locks}
              bans={bans}
              onLock={onLock}
              onBan={onBan}
              onReset={onReset}
              onSelect={setSelected}
              onOpenMatches={() => setTab("matches")}
              onOpenLive={() => setTab("live")}
            />
          )}
          {tab === "live" && (
            <LiveView
              data={data}
              day={day}
              comps={liveComps}
              picksMap={picksMap}
              refresh={refresh}
            />
          )}
          {tab === "matches" && (
            <MatchesView
              data={data}
              day={day}
              view={view}
              pickMap={pickMap}
              onSelect={setSelected}
            />
          )}
          {tab === "accuracy" && <AccuracyView data={data} />}
          {tab === "system" && (
            <SystemView
              data={data}
              day={day}
              onOpenFilters={() => setFiltersOpen(true)}
            />
          )}
        </div>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0a110e]/95 backdrop-blur-xl lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn(
                "flex flex-col items-center gap-1 py-2.5 text-[10px] font-medium transition",
                tab === id ? "text-[#c8f135]" : "text-[#6f857a]",
              )}
            >
              <Icon className="size-5" />
              {label}
            </button>
          ))}
        </div>
      </nav>

      <Inspector
        prediction={selected}
        onClose={() => setSelected(null)}
        onOpenMatches={() => {
          setSelected(null);
          setTab("matches");
        }}
      />

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="right" accessibilityTitle="Matchday controls">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <SlidersHorizontal className="size-4 text-[#c8f135]" />
              Matchday controls
            </SheetTitle>
            <SheetDescription>
              Everything updates instantly. Nothing here re-runs the model — the worker has already
              precomputed every price.
            </SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-7">
            <section>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#6f857a]">
                Competitions
              </p>
              <div className="grid grid-cols-2 gap-2">
                {SCOPE_KEYS.map((scope) => {
                  const active = scopes.includes(scope);
                  return (
                    <button
                      key={scope}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setScopes((prev) =>
                          prev.includes(scope)
                            ? prev.filter((s) => s !== scope)
                            : [...prev, scope],
                        )
                      }
                      className={cn(
                        "rounded-lg border px-3 py-2 text-left text-xs font-medium transition",
                        active
                          ? "border-[#c8f135]/45 bg-[#c8f135]/10 text-[#d9ff52]"
                          : "border-white/10 bg-white/[0.02] text-[#8fa79a] hover:border-white/20",
                      )}
                    >
                      <span className="block">{scope}</span>
                      <span className="mt-0.5 block text-[10px] font-normal text-[#6f857a]">
                        {Object.keys(SCOPES[scope]).length} leagues
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[10px] text-[#6f857a]">
                {allowedComps.length} competitions selected. World includes ~30 ESPN leagues.
              </p>
            </section>

            <section>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#6f857a]">
                  Minimum confidence
                </p>
                <span className="rounded-md bg-[#c8f135]/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#d9ff52]">
                  {minConf}%
                </span>
              </div>
              <input
                type="range"
                min={50}
                max={90}
                step={5}
                value={minConf}
                onChange={(e) => setMinConf(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-[#c8f135]"
              />
              <div className="mt-1 flex justify-between text-[10px] text-[#6f857a]">
                <span>50%</span>
                <span>70%</span>
                <span>90%</span>
              </div>
            </section>

            <section className="space-y-1">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#6f857a]">
                Picks & slips
              </p>
              <Switch
                checked={hideShort}
                onCheckedChange={setHideShort}
                label="Hide near-certain picks"
                description="Skip markets above 93% — they win often but pay almost nothing."
              />
              <Switch
                checked={strict}
                onCheckedChange={setStrict}
                label="Strict quality filter"
                description="Only slips from matches with enough data and agreeing models."
              />
              <div className="pt-3">
                <p className="mb-1.5 text-xs font-medium text-[#b9cabd]">Slip prices</p>
                <Select
                  aria-label="Slip prices"
                  value={priceMode}
                  onValueChange={(v) => setPriceMode(v as PriceMode)}
                  options={[
                    { value: "auto", label: "Auto — real prices first" },
                    { value: "real", label: "Bookmaker prices only" },
                    { value: "any", label: "Allow model fair odds" },
                  ]}
                  fullWidth
                />
              </div>
            </section>

            <section className="space-y-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#6f857a]">
                Live & data
              </p>
              <div>
                <p className="mb-1.5 text-xs font-medium text-[#b9cabd]">Live refresh</p>
                <Select
                  aria-label="Live refresh interval"
                  value={String(refresh)}
                  onValueChange={(v) => setRefresh(Number(v))}
                  options={[
                    { value: "30", label: "Every 30 seconds" },
                    { value: "60", label: "Every 60 seconds" },
                    { value: "90", label: "Every 90 seconds" },
                    { value: "120", label: "Every 2 minutes" },
                  ]}
                  fullWidth
                />
              </div>
              <Switch
                checked={data.demo}
                onCheckedChange={() => void toggleDemo()}
                label="Demo mode"
                description="Synthetic fixtures with shiftable dates — no database or API keys needed."
              />
            </section>

            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-[11px] leading-relaxed text-[#8fa79a]">
              <Sparkles className="mb-1.5 size-3.5 text-[#c8f135]" />
              The model precomputes predictions, prices and backtests every two hours. This page
              only reads stored rows, so swapping legs and changing prices is instant.
            </div>
          </SheetBody>
        </SheetContent>
      </Sheet>
    </div>
  );
}
