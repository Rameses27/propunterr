"use client";

import { useState } from "react";
import { ArrowLeftRight, Check, Copy, Lock, LockOpen, RotateCcw, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { odds, pct } from "@/lib/format";
import { leagueName } from "@/lib/leagues";
import type { DayPrediction } from "@/lib/view";
import type { Ticket, TicketLeg } from "@/lib/types";
import { Chip } from "./ui";

export function SlipCard({
  ticket,
  predictions,
  locks,
  bans,
  onLock,
  onBan,
  onReset,
  onSelect,
}: {
  ticket: Ticket;
  predictions: DayPrediction[];
  locks: Record<number, Set<string>>;
  bans: Record<number, Set<string>>;
  onLock: (target: number, leg: TicketLeg) => void;
  onBan: (target: number, leg: TicketLeg) => void;
  onReset: (target: number) => void;
  onSelect: (p: DayPrediction) => void;
}) {
  const [copied, setCopied] = useState(false);
  const lockSet = locks[ticket.target] ?? new Set<string>();
  const banSet = bans[ticket.target] ?? new Set<string>();
  const dirty = lockSet.size > 0 || banSet.size > 0;
  const byId = new Map(predictions.map((p) => [p.id, p]));

  async function copy() {
    if (!ticket.ok) return;
    const lines = ticket.legs.map(
      (leg) =>
        `${leg.home} v ${leg.away}: ${leg.pick_pretty} @ ${odds(leg.odds)}`,
    );
    const text = [...lines, `Total odds ${odds(ticket.total_odds)}`].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className={cn(
        "panel flex flex-col overflow-hidden",
        ticket.ok ? "border-white/[0.09]" : "border-white/[0.06]",
      )}
    >
      <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] px-4 py-3.5">
        <div>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-3xl font-bold leading-none tracking-tight text-[#c8f135]">
              {ticket.target}×
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#6f857a]">
              daily slip
            </span>
          </div>
          {ticket.ok ? (
            <p className="mt-1.5 text-[11px] text-[#8fa79a]">
              {ticket.legs.length} legs · {ticket.basis}
            </p>
          ) : (
            <p className="mt-1.5 text-[11px] text-[#8fa79a]">Cannot build honestly</p>
          )}
        </div>
        <div className="flex items-center gap-1">
          {ticket.ok && (
            <button
              type="button"
              onClick={copy}
              title="Copy slip"
              className="grid size-7 place-items-center rounded-md border border-white/10 text-[#8fa79a] transition hover:border-[#c8f135]/30 hover:text-[#c8f135]"
            >
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            </button>
          )}
          {dirty && (
            <button
              type="button"
              onClick={() => onReset(ticket.target)}
              title="Reset this slip"
              className="grid size-7 place-items-center rounded-md border border-white/10 text-[#8fa79a] transition hover:border-[#c8f135]/30 hover:text-[#c8f135]"
            >
              <RotateCcw className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {!ticket.ok ? (
        <div className="flex flex-1 flex-col justify-between gap-3 px-4 py-4">
          <p className="text-xs leading-relaxed text-[#8fa79a]">{ticket.reason}</p>
          <p className="text-[10px] text-[#6f857a]">
            Relax the strict filter or add competitions to open more legs.
          </p>
        </div>
      ) : (
        <>
          <div className="divide-y divide-white/[0.05]">
            {ticket.legs.map((leg) => {
              const locked = lockSet.has(`${leg.match_uid}|${leg.label}`);
              const p = byId.get(leg.match_uid);
              return (
                <div key={`${leg.match_uid}|${leg.label}`} className="flex items-center gap-1 px-2 py-2">
                  <button
                    type="button"
                    onClick={() => p && onSelect(p)}
                    className="min-w-0 flex-1 rounded-lg px-2 py-1 text-left transition hover:bg-white/[0.03]"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-semibold tabular-nums text-[#c8f135]">
                        {leg.time}
                      </span>
                      <span className="truncate text-[10px] uppercase tracking-wide text-[#6f857a]">
                        {leagueName(leg.comp)}
                      </span>
                    </div>
                    <p className="truncate text-xs font-medium text-white">
                      {leg.home} <span className="text-[#6f857a]">v</span> {leg.away}
                    </p>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] text-[#b9cabd]">{leg.pick_pretty}</span>
                      <span className="shrink-0 text-[11px] font-semibold tabular-nums text-[#c8f135]">
                        @{odds(leg.odds)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[9px] text-[#6f857a]">
                      {pct(leg.prob)} model · {pct(leg.conf)} confidence · {leg.odds_source}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onLock(ticket.target, leg)}
                    title={locked ? "Locked — kept when the slip rebuilds" : "Keep this leg"}
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-md border transition",
                      locked
                        ? "border-[#c8f135]/40 bg-[#c8f135]/10 text-[#c8f135]"
                        : "border-transparent text-[#6f857a] hover:border-white/10 hover:text-white",
                    )}
                  >
                    {locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onBan(ticket.target, leg)}
                    title="Swap this leg for the next best"
                    className="grid size-7 shrink-0 place-items-center rounded-md border border-transparent text-[#6f857a] transition hover:border-white/10 hover:text-white"
                  >
                    <ArrowLeftRight className="size-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="mt-auto border-t border-white/[0.06] bg-white/[0.015] px-4 py-3">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#6f857a]">
                  Total odds
                </p>
                <p className="font-display text-xl font-semibold tabular-nums text-white">
                  {odds(ticket.total_odds)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#6f857a]">
                  Win chance
                </p>
                <p className="font-display text-lg font-semibold tabular-nums text-[#c8f135]">
                  {pct(ticket.joint_prob ?? 0, 1)}
                </p>
              </div>
            </div>
            {ticket.warnings && ticket.warnings.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {ticket.warnings.map((w) => (
                  <Chip key={w} tone="warn">
                    <TriangleAlert className="size-2.5" /> {w}
                  </Chip>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
