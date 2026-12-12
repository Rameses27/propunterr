"use client";

import { Activity, CheckCircle2, Database, KeyRound, LogOut, RefreshCw, ServerCog } from "lucide-react";
import { cn } from "@/lib/utils";
import { longDate, relativeAge } from "@/lib/format";
import { ALL, SCOPES, groupOf, leagueName } from "@/lib/leagues";
import type { SiteData } from "@/lib/types";
import { Badge } from "@/components/wensity/badge";
import { Button } from "@/components/wensity/button";
import { Chip, Panel, ProbBar, SectionTitle, Stat } from "./ui";

export function SystemView({
  data,
  day,
  onOpenFilters,
}: {
  data: SiteData;
  day: string;
  onOpenFilters: () => void;
}) {
  const sync = data.sync;
  const model = data.model;
  const counts = sync?.counts ?? {};
  const rows = Object.entries(data.coverage ?? {})
    .map(([comp, cov]) => ({ comp, ...cov }))
    .sort((a, b) => (groupOf(a.comp) || "z").localeCompare(groupOf(b.comp) || "z") || a.comp.localeCompare(b.comp));
  const unknown = Object.keys(data.coverage ?? {}).filter((c) => !(c in ALL));
  const keys = Object.entries(data.hasKeys);

  return (
    <div className="space-y-7">
      <SectionTitle
        eyebrow="Operations"
        title="System status"
        caption="The website is a read-only view. A GitHub Actions worker syncs fixtures, settles picks, refits the model and writes precomputed rows into Neon."
        action={
          <Button variant="secondary" size="sm" onClick={onOpenFilters} leftIcon={<RefreshCw className="size-3.5" />}>
            Data controls
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat label="Database" value={data.demo ? "Demo" : "Neon"} hint={data.dbLabel} accent />
        <Stat
          label="Stored matches"
          value={Number(counts.matches ?? model?.matches ?? 0).toLocaleString()}
          hint="training history"
        />
        <Stat
          label="Predictions"
          value={Number(counts.predictions ?? data.predictions.length).toLocaleString()}
          hint="precomputed rows"
        />
        <Stat
          label="Last sync"
          value={sync ? relativeAge(sync.finished_at ?? sync.started_at) : "never"}
          hint={sync ? `${sync.sources.length} source${sync.sources.length === 1 ? "" : "s"}` : "run the worker"}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.1fr_1fr]">
        <Panel className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#6f857a]">
              <ServerCog className="size-3.5" /> Latest sync run
            </p>
            <Badge
              variant={sync?.status === "ok" ? "success" : sync?.status === "failed" ? "danger" : "neutral"}
              size="sm"
              radius="pill"
              dot
            >
              {sync?.status ?? "none"}
            </Badge>
          </div>

          {sync ? (
            <div className="space-y-2">
              <Row label="Run ID" value={<code className="text-[10px] text-[#b9cabd]">{sync.id}</code>} />
              <Row label="Started" value={longDate(sync.started_at.slice(0, 10)) + " " + new Date(sync.started_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} />
              <Row label="Finished" value={relativeAge(sync.finished_at)} />
              <Row label="Sources" value={sync.sources.join(", ") || "–"} />
              <div className="mt-2 flex flex-wrap gap-1">
                {Object.entries(counts).map(([k, v]) => (
                  <Chip key={k}>
                    {k} <span className="font-semibold text-white">{String(v)}</span>
                  </Chip>
                ))}
              </div>
              {sync.warnings.length > 0 && (
                <div className="mt-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] p-2.5">
                  <p className="mb-1 text-[9px] font-semibold uppercase tracking-wide text-amber-300">
                    {sync.warnings.length} note{sync.warnings.length === 1 ? "" : "s"}
                  </p>
                  <ul className="max-h-32 space-y-1 overflow-y-auto text-[10px] leading-relaxed text-amber-100/80">
                    {sync.warnings.map((w) => (
                      <li key={w}>· {w}</li>
                    ))}
                  </ul>
                </div>
              )}
              {sync.error && (
                <p className="mt-2 rounded-lg border border-rose-400/25 bg-rose-400/[0.07] p-2.5 text-[10px] text-rose-200">
                  {sync.error}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-[#8fa79a]">
              No sync has run yet. Add DATABASE_URL and provider keys to the repository secrets, then
              run the “Sync predictions” workflow.
            </p>
          )}

          <div className="mt-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5 text-[10px] leading-relaxed text-[#8fa79a]">
            <Activity className="mr-1 inline size-3 text-[#c8f135]" />
            Cron every two hours. Workflow also refreshes on manual dispatch. All model work happens
            there, never on a page request.
          </div>
        </Panel>

        <Panel className="p-4">
          <p className="mb-3 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#6f857a]">
            <Database className="size-3.5" /> Model fit
          </p>
          {model ? (
            <>
              <Row label="Fitted" value={relativeAge(model.fitted_at)} />
              <Row label="Matches" value={model.matches.toLocaleString()} />
              <Row label="Global home advantage" value={model.global.h.toFixed(3)} />
              <Row label="Global rho" value={model.global.rho.toFixed(3)} />
              <div className="mt-3 space-y-2">
                <p className="text-[9px] font-semibold uppercase tracking-wide text-[#6f857a]">
                  Per-league fits ({Object.keys(model.leagues).length})
                </p>
                {Object.entries(model.leagues).map(([comp, lf]) => (
                  <div key={comp} className="grid grid-cols-[1fr_3rem_3rem] items-center gap-2">
                    <span className="truncate text-[10px] text-[#b9cabd]">{leagueName(comp)}</span>
                    <span className="text-right text-[10px] tabular-nums text-[#8fa79a]">
                      h {lf.h.toFixed(2)}
                    </span>
                    <span className="text-right text-[10px] tabular-nums text-[#8fa79a]">
                      ρ {lf.rho.toFixed(2)}
                    </span>
                  </div>
                ))}
                {Object.keys(model.leagues).length === 0 && (
                  <p className="text-[10px] text-[#6f857a]">No league has enough history yet.</p>
                )}
              </div>
            </>
          ) : (
            <p className="text-xs text-[#8fa79a]">No model metadata stored yet.</p>
          )}
        </Panel>
      </div>

      <section>
        <SectionTitle
          eyebrow="ESPN + football-data.org"
          title="Competition coverage"
          caption="A league needs roughly 40 stored results before its own fit is trusted; below that the global model covers it. Empty World leagues usually mean the ESPN slug is out of season or unsupported."
        />
        <Panel className="overflow-hidden">
          <div className="hidden grid-cols-[6.5rem_1fr_5rem_6rem_4.5rem_4rem] gap-2 border-b border-white/[0.06] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6f857a] md:grid">
            <span>Group</span>
            <span>Competition</span>
            <span className="text-right">Finished</span>
            <span>Newest</span>
            <span className="text-right">Upcoming</span>
            <span className="text-right">Status</span>
          </div>
          <div className="max-h-[26rem] divide-y divide-white/[0.05] overflow-y-auto">
            {rows.map((r) => {
              const status = r.finished >= 40 ? "OK" : r.finished > 0 ? "Thin" : "No data";
              return (
                <div
                  key={r.comp}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-4 py-2.5 text-[11px] md:grid-cols-[6.5rem_1fr_5rem_6rem_4.5rem_4rem] md:items-center md:gap-2 md:py-2"
                >
                  <span className="hidden text-[9px] uppercase tracking-wide text-[#6f857a] md:block">
                    {groupOf(r.comp) || "Other"}
                  </span>
                  <span className="min-w-0 truncate text-[#d6e2da]">
                    <span className="mr-1 font-mono text-[9px] text-[#6f857a] md:hidden">
                      {groupOf(r.comp) || "Other"}
                    </span>
                    <span className="mr-1 font-mono text-[9px] text-[#6f857a]">{r.comp}</span>
                    {leagueName(r.comp)}
                    <span className="mt-0.5 block text-[9px] tabular-nums text-[#8fa79a] md:hidden">
                      {r.finished} finished · {r.upcoming} upcoming · newest{" "}
                      {r.last_finished?.slice(0, 10) ?? "–"}
                    </span>
                  </span>
                  <span className="hidden text-right tabular-nums text-white md:block">{r.finished}</span>
                  <span className="hidden text-[10px] tabular-nums text-[#8fa79a] md:block">
                    {r.last_finished?.slice(0, 10) ?? "–"}
                  </span>
                  <span className="hidden text-right tabular-nums text-[#8fa79a] md:block">{r.upcoming}</span>
                  <span className="text-right">
                    <Badge
                      variant={status === "OK" ? "success" : status === "Thin" ? "warning" : "neutral"}
                      size="sm"
                      radius="pill"
                    >
                      {status}
                    </Badge>
                  </span>
                </div>
              );
            })}
            {rows.length === 0 && (
              <p className="px-4 py-6 text-center text-xs text-[#8fa79a]">
                No coverage rows yet — the worker has not stored matches.
              </p>
            )}
            {unknown.map((c) => (
              <div key={c} className="flex items-center gap-2 px-4 py-2 text-[11px] text-[#8fa79a]">
                <span className="font-mono text-[9px]">{c}</span>
                {leagueName(c)}
                <Chip>unknown to config</Chip>
              </div>
            ))}
          </div>
        </Panel>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-[#6f857a]">
          {Object.entries(SCOPES).map(([scope, comps]) => (
            <span key={scope} className="rounded-full border border-white/[0.08] px-2 py-0.5">
              {scope}: {Object.keys(comps).length}
            </span>
          ))}
          <span>· {Object.keys(ALL).length} configured competitions</span>
        </div>
      </section>

      <div className="grid gap-3 lg:grid-cols-[1fr_1fr]">
        <Panel className="p-4">
          <p className="mb-3 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#6f857a]">
            <KeyRound className="size-3.5" /> Environment
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {keys.map(([key, present]) => (
              <div
                key={key}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2",
                  present
                    ? "border-[#c8f135]/20 bg-[#c8f135]/[0.05]"
                    : "border-white/[0.07] bg-white/[0.02]",
                )}
              >
                <span className="truncate font-mono text-[9px] text-[#8fa79a]">{key}</span>
                <span
                  className={cn(
                    "shrink-0 text-[9px] font-semibold uppercase tracking-wide",
                    present ? "text-[#c8f135]" : "text-[#6f857a]",
                  )}
                >
                  {present ? "set" : "missing"}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[10px] leading-relaxed text-[#8fa79a]">
            ESPN needs no key. DATABASE_URL and APP_PASSWORD live in Netlify; the cron worker reads
            DATABASE_URL and provider keys from GitHub repository secrets.
          </p>
        </Panel>

        <Panel className="p-4">
          <p className="mb-3 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#6f857a]">
            <CheckCircle2 className="size-3.5" /> Readiness
          </p>
          <div className="space-y-2">
            <Check ok={!data.demo} label="Database-backed predictions" />
            <Check ok={Boolean(model)} label="Model metadata stored" />
            <Check ok={Boolean(sync && sync.status === "ok")} label="Last sync completed" />
            <Check ok={Boolean(data.backtest)} label="Stored backtest available" />
            <Check ok={data.predictions.length > 0} label="Upcoming predictions present" />
          </div>
          <div className="mt-3">
            <p className="mb-1 text-[9px] font-semibold uppercase tracking-wide text-[#6f857a]">
              Model confidence factor across this window
            </p>
            <div className="space-y-1">
              {data.predictions.slice(0, 6).map((p) => (
                <div key={p.id} className="flex items-center gap-2">
                  <span className="w-24 truncate text-[9px] text-[#8fa79a]">{p.home}</span>
                  <ProbBar value={p.data_factor} className="flex-1" />
                  <span className="w-8 text-right text-[9px] tabular-nums text-[#b9cabd]">
                    {Math.round(p.data_factor * 100)}%
                  </span>
                </div>
              ))}
              {data.predictions.length === 0 && (
                <p className="text-[10px] text-[#6f857a]">No rows in the current 14-day window.</p>
              )}
            </div>
          </div>
        </Panel>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4 text-[10px] text-[#6f857a]">
        <span>
          Board for {longDate(day)} · generated {relativeAge(data.generated_at)} ·{" "}
          {data.demo ? "synthetic demo" : "Neon PostgreSQL"}
        </span>
        {data.hasKeys.APP_PASSWORD && (
          <form action="/api/logout" method="post">
            <Button type="submit" variant="ghost" size="sm" leftIcon={<LogOut className="size-3.5" />}>
              Sign out
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 text-[11px]">
      <span className="text-[#8fa79a]">{label}</span>
      <span className="text-right font-medium text-[#e9f2ec]">{value}</span>
    </div>
  );
}

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span
        className={cn(
          "grid size-4 shrink-0 place-items-center rounded-full border text-[8px]",
          ok
            ? "border-[#c8f135]/40 bg-[#c8f135]/10 text-[#c8f135]"
            : "border-white/10 bg-white/[0.02] text-[#6f857a]",
        )}
      >
        {ok ? "✓" : "·"}
      </span>
      <span className={ok ? "text-[#d6e2da]" : "text-[#8fa79a]"}>{label}</span>
    </div>
  );
}
