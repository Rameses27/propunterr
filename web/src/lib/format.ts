import { TZ } from "./leagues";

const DAY_MS = 86_400_000;

const dayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const longFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
});

const shortFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
});

export function todayKey(): string {
  return dayFmt.format(new Date());
}

export function dayKey(value: string | Date): string {
  return dayFmt.format(typeof value === "string" ? new Date(value) : value);
}

export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d) + days * DAY_MS);
  return next.toISOString().slice(0, 10);
}

export function dayWindow(key: string): [Date, Date] {
  const [y, m, d] = key.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, d) - 3_600_000);
  return [start, new Date(start.getTime() + DAY_MS)];
}

export function inDay(iso: string, key: string): boolean {
  const [start, end] = dayWindow(key);
  const t = new Date(iso).getTime();
  return t >= start.getTime() && t < end.getTime();
}

export function kickoffTime(iso: string): string {
  return timeFmt.format(new Date(iso));
}

export function longDate(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return longFmt.format(new Date(Date.UTC(y, m - 1, d)));
}

export function shortDate(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return shortFmt.format(new Date(Date.UTC(y, m - 1, d)));
}

export function relativeAge(iso: string | null | undefined): string {
  if (!iso) return "never";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "unknown";
  const mins = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export function pct(value: number, digits = 0): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export function edgePct(value: number, digits = 0): string {
  return `${value >= 0 ? "+" : ""}${(value * 100).toFixed(digits)}%`;
}

export function odds(value: number | null | undefined): string {
  return value && value > 0 ? value.toFixed(2) : "–";
}

export function num(value: number | null | undefined, digits = 2): string {
  return value === null || value === undefined ? "–" : value.toFixed(digits);
}
