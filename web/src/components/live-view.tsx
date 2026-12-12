"use client";

import { useMemo, useState } from "react";
import { ExternalLink, MapPin, Radio, RefreshCw, Star, Tv } from "lucide-react";
import { cn } from "@/lib/utils";
import { inDay, kickoffTime, relativeAge } from "@/lib/format";
import { pickState } from "@/lib/markets";
import type { SiteData } from "@/lib/types";
import { EmptyState } from "@/components/wensity/empty-state";
import { Button } from "@/components/wensity/button";
import { Chip, OutcomeBadge, SectionTitle, Stat } from "./ui";
import { useLive, useLiveGroups } from "@/lib/use-live";

export type LivePick = { label: string; pretty: string; target?: number };

export function LiveView({
  data,
  day,
  comps,
  picksMap,
  refresh,
}: {
  data: SiteData;
  day: string;
  comps: string[];
  picksMap: Map<string, LivePick[]>;
  refresh: number;
}) {
  const { rows, notes, fetchedAt, loading, error, refresh: refreshNow } = useLive({
    enabled: !data.demo && comps.length > 0,
    day,
    comps,
    refresh,
  });
  const [followed, setFollowed] = useState<Set<string>>(new Set());

  const dayRows = useMemo(
    () => rows.filter((r) => inDay(r.date, day)),
    [rows, day],
  );
  const groups = useLiveGroups(dayRows);

  const toggleFollow = (id: string) =>
    setFollowed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (data.demo) {
    return (
      <div className="space-y-4">
        <SectionTitle eyebrow="Live board" title="Live games" caption="Scores, clock and in-play picks." />
        <div className="panel">
          <EmptyState
            icon={<Radio className="size-8 text-[#6f857a]" />}
            title="Live scores are not available in demo mode"
            description="The demo dataset is static and synthetic. Switch off Demo mode in Filters to read ESPN's public scoreboard for the selected competitions."
          />
        </div>
      </div>
    );
  }

  const sorted = (list: typeof dayRows) =>
    [...list].sort((a, b) => {
      const af = followed.has(a.id) ? 0 : 1;
      const bf = followed.has(b.id) ? 0 : 1;
      return af - bf || Date.parse(a.date) - Date.parse(b.date);
    });

  return (
    <div className="space-y-5">
      <SectionTitle
        eyebrow="ESPN public scoreboard"
        title="Live games"
        caption="Polled every few seconds with a short edge cache. Follow a match to keep it on top. Pick states are graded live against every market."
        action={
          <Button
            variant="secondary"
            size="sm"
            onClick={refreshNow}
            leftIcon={<RefreshCw className={cn("size-3.5", loading && "animate-spin")} />}
          >
            Refresh
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Live now" value={groups.live.length} accent hint="in play" />
        <Stat label="Upcoming" value={groups.upcoming.length} hint="not started" />
        <Stat label="Finished" value={groups.finished.length} hint="today" />
        <Stat
          label="Updated"
          value={fetchedAt ? relativeAge(fetchedAt) : "–"}
          hint={comps.length + " leagues asked"}
        />
      </div>

      {notes.length > 0 && (
        <div className="rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-[10px] text-amber-200">
          {notes.slice(0, 3).map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-400/25 bg-rose-400/[0.07] px-3 py-2 text-xs text-rose-200">
          {error}. ESPN may be blocking the request; try again or check the System tab.
        </div>
      )}

      {loading && dayRows.length === 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-40 animate-pulse rounded-2xl bg-white/[0.04]" />
          ))}
        </div>
      ) : dayRows.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Tv className="size-8 text-[#6f857a]" />}
            title="Nothing from ESPN for this date"
            description="No fixtures were returned for the selected competitions. It may be out of season, the league code may be unsupported, or ESPN may be rate-limiting this server."
          />
        </div>
      ) : (
        <div className="space-y-6">
          {(
            [
              ["Live now", groups.live],
              ["Finished today", groups.finished],
              ["Coming up", groups.upcoming],
              ["Other", groups.other],
            ] as const
          ).map(([title, list]) =>
            list.length ? (
              <section key={title}>
                <div className="mb-2 flex items-center gap-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8fa79a]">
                    {title}
                  </h3>
                  <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[9px] tabular-nums text-[#8fa79a]">
                    {list.length}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {sorted([...list]).map((m) => (
                    <LiveCard
                      key={m.id}
                      match={m}
                      followed={followed.has(m.id)}
                      onFollow={() => toggleFollow(m.id)}
                      picks={picksMap.get(`${m.comp}|${m.home}|${m.away}`) ?? []}
                    />
                  ))}
                </div>
              </section>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}

function LiveCard({
  match: m,
  followed,
  onFollow,
  picks,
}: {
  match: ReturnType<typeof useLiveGroups>["live"][number];
  followed: boolean;
  onFollow: () => void;
  picks: LivePick[];
}) {
  const live = m.status === "IN_PLAY";
  const finished = m.status === "FINISHED";
  const seen = new Set<string>();
  const unique = picks.filter((p) => {
    const key = `${p.label}|${p.pretty}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return (
    <div
      className={cn(
        "panel overflow-hidden",
        live && "border-[#c8f135]/25 bg-[#c8f135]/[0.035]",
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2">
        <span className="flex min-w-0 items-center gap-1.5">
          {live && <span className="live-dot size-1.5 shrink-0 rounded-full bg-[#c8f135]" />}
          <span className="truncate text-[10px] font-semibold uppercase tracking-wide text-[#8fa79a]">
            {m.league}
          </span>
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className={cn(
              "rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
              live
                ? "bg-[#c8f135]/15 text-[#d9ff52]"
                : finished
                  ? "bg-white/[0.06] text-[#8fa79a]"
                  : "bg-white/[0.04] text-[#6f857a]",
            )}
          >
            {m.status === "IN_PLAY" || m.status === "TIMED"
              ? m.minute || kickoffTime(m.date)
              : m.minute || m.status}
          </span>
          <button
            type="button"
            onClick={onFollow}
            title={followed ? "Unfollow" : "Follow this match"}
            className={cn(
              "grid size-6 place-items-center rounded-md transition",
              followed ? "text-[#c8f135]" : "text-[#6f857a] hover:text-white",
            )}
          >
            <Star className={cn("size-3.5", followed && "fill-[#c8f135]")} />
          </button>
        </div>
      </div>

      <div className="px-3 py-2.5">
        {(
          [
            [m.home, m.hg],
            [m.away, m.ag],
          ] as const
        ).map(([name, goals], i) => (
          <div key={i} className="flex items-center justify-between gap-3 py-0.5">
            <span
              className={cn(
                "truncate text-sm",
                goals !== null && ((m.hg ?? 0) > (m.ag ?? 0)) === (i === 0) && goals !== m.ag
                  ? "font-semibold text-white"
                  : "text-[#d6e2da]",
              )}
            >
              {name}
            </span>
            <span className="w-6 text-right font-display text-lg font-semibold tabular-nums text-[#c8f135]">
              {goals ?? "–"}
            </span>
          </div>
        ))}
      </div>

      {m.events.length > 0 && (
        <div className="border-t border-white/[0.05] px-3 py-2">
          <div className="flex flex-wrap gap-1.5">
            {m.events.slice(-5).map((e, i) => (
              <span
                key={i}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9px]",
                  e.kind === "goal"
                    ? "border-[#c8f135]/25 bg-[#c8f135]/10 text-[#d9ff52]"
                    : e.kind === "red"
                      ? "border-rose-400/30 bg-rose-400/10 text-rose-300"
                      : "border-amber-400/25 bg-amber-400/10 text-amber-300",
                )}
              >
                {e.kind === "goal" ? "⚽" : "▮"} {e.minute} {e.player}
                {e.note ? ` (${e.note})` : ""}
              </span>
            ))}
          </div>
        </div>
      )}

      {unique.length > 0 && (
        <div className="space-y-1 border-t border-white/[0.05] px-3 py-2">
          <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[#6f857a]">
            Our picks
          </p>
          {unique.slice(0, 4).map((pick, i) => {
            const state = pickState(pick.label, m.hg, m.ag, m.status);
            return (
              <div key={`${pick.label}-${i}`} className="flex items-center justify-between gap-2">
                <span className="truncate text-[10px] text-[#b9cabd]">
                  {pick.pretty}
                  {pick.target ? (
                    <span className="ml-1 text-[#6f857a]">· {pick.target}×</span>
                  ) : null}
                </span>
                <OutcomeBadge outcome={state} />
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-white/[0.05] px-3 py-1.5 text-[9px] text-[#6f857a]">
        <span className="inline-flex min-w-0 items-center gap-1">
          <MapPin className="size-2.5 shrink-0" />
          <span className="truncate">{m.venue || m.venue_country || "Venue TBC"}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {Object.keys(m.prices).length > 0 && (
            <Chip tone="lime">{Object.keys(m.prices).length} prices</Chip>
          )}
          {m.link && (
            <a
              href={m.link}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 hover:text-white"
            >
              ESPN <ExternalLink className="size-2.5" />
            </a>
          )}
        </span>
      </div>
    </div>
  );
}
