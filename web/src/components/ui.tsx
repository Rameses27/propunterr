import * as React from "react";
import { cn } from "@/lib/utils";
import { Badge, type BadgeVariant } from "@/components/wensity/badge";

export function Panel({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("panel", className)} {...props}>
      {children}
    </div>
  );
}

export function SectionTitle({
  eyebrow,
  title,
  caption,
  action,
  className,
}: {
  eyebrow?: string;
  title: string;
  caption?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex items-end justify-between gap-4", className)}>
      <div>
        {eyebrow && (
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#c8f135]">
            {eyebrow}
          </p>
        )}
        <h2 className="font-display text-xl font-semibold text-white sm:text-2xl">{title}</h2>
        {caption && <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#8fa79a]">{caption}</p>}
      </div>
      {action}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  accent = false,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  accent?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("panel px-4 py-3.5", className)}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#6f857a]">{label}</p>
      <p
        className={cn(
          "mt-1 font-display text-xl font-semibold tabular-nums sm:text-2xl",
          accent ? "text-[#c8f135]" : "text-white",
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-0.5 truncate text-[11px] text-[#8fa79a]">{hint}</p>}
    </div>
  );
}

const TONES = {
  lime: "from-[#93b326] to-[#c8f135]",
  teal: "from-[#2dd4bf] to-[#5eead4]",
  amber: "from-[#d97706] to-[#fbbf24]",
  rose: "from-[#e11d48] to-[#fb7185]",
  slate: "from-[#475569] to-[#94a3b8]",
} as const;

export function ProbBar({
  value,
  tone = "lime",
  className,
  label,
}: {
  value: number;
  tone?: keyof typeof TONES;
  className?: string;
  label?: string;
}) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className={cn("h-full rounded-full bg-gradient-to-r", TONES[tone])}
          style={{ width: `${pct}%` }}
        />
      </div>
      {label !== undefined && (
        <span className="w-10 shrink-0 text-right text-[11px] font-medium tabular-nums text-[#b9cabd]">
          {label}
        </span>
      )}
    </div>
  );
}

const tierVariant: Record<string, BadgeVariant> = {
  Safest: "brand",
  Solid: "info",
  "Lower confidence": "neutral",
};

export function TierBadge({ tier, className }: { tier: string; className?: string }) {
  return (
    <Badge variant={tierVariant[tier] ?? "neutral"} size="sm" radius="pill" className={className}>
      {tier}
    </Badge>
  );
}

const outcomeVariant: Record<string, BadgeVariant> = {
  won: "success",
  half_win: "success",
  winning: "success",
  lost: "danger",
  half_loss: "warning",
  losing: "danger",
  push: "neutral",
  level: "neutral",
  pending: "neutral",
};

const outcomeLabel: Record<string, string> = {
  won: "Won",
  half_win: "Half win",
  winning: "Winning",
  lost: "Lost",
  half_loss: "Half loss",
  losing: "Losing",
  push: "Push",
  level: "Level",
  pending: "Pending",
};

export function OutcomeBadge({ outcome, className }: { outcome: string; className?: string }) {
  return (
    <Badge
      variant={outcomeVariant[outcome] ?? "neutral"}
      size="sm"
      radius="pill"
      dot={outcome === "winning" || outcome === "losing"}
      pulseDot={outcome === "winning"}
      className={className}
    >
      {outcomeLabel[outcome] ?? outcome}
    </Badge>
  );
}

export function AgreeBadge({ agree }: { agree: string }) {
  const variant: BadgeVariant =
    agree === "High" ? "success" : agree === "Split" ? "warning" : "neutral";
  return (
    <Badge variant={variant} size="sm" radius="pill">
      Model {agree.toLowerCase()}
    </Badge>
  );
}

export function Chip({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "lime" | "warn" | "danger";
  className?: string;
}) {
  const tones = {
    neutral: "border-white/10 bg-white/[0.035] text-[#b9cabd]",
    lime: "border-[#c8f135]/30 bg-[#c8f135]/10 text-[#d9ff52]",
    warn: "border-amber-400/25 bg-amber-400/10 text-amber-300",
    danger: "border-rose-400/25 bg-rose-400/10 text-rose-300",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function ValueRow({
  label,
  value,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-3 py-1.5 text-xs", className)}>
      <span className="text-[#8fa79a]">{label}</span>
      <span className="text-right font-medium tabular-nums text-[#e9f2ec]">{value}</span>
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn("h-px w-full bg-white/[0.06]", className)} />;
}
