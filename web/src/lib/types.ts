export type Market = [group: string, label: string, probability: number];

export interface AhRow {
  label: string;
  side: "Home" | "Away";
  line: number;
  win: number;
  half_win: number;
  push: number;
  half_loss: number;
  loss: number;
  fair_prob: number;
}

export interface Prediction {
  id: string;
  comp: string;
  match_date: string;
  home: string;
  away: string;
  home_full: string;
  away_full: string;
  lh: number;
  la: number;
  markets: Market[];
  ah: AhRow[];
  top_scores: [score: string, probability: number][];
  data_factor: number;
  agree: "High" | "Moderate" | "Split" | string;
  flags: string[];
  appeal: number;
  odds: Record<string, number>;
  status: string;
}

export interface HistoryRow {
  match_uid: string;
  comp: string;
  match_date: string;
  home: string;
  away: string;
  market: string;
  pick_label: string;
  prob: number;
  conf: number;
  tier: string;
  fair_odds: number | null;
  best_odds: number | null;
  outcome: string;
  created_at: string;
}

export interface CalibrationRow {
  Predicted: string;
  Picks: number;
  Avg_probability: number;
  Actually_won: number;
}

export interface BacktestPayload {
  n: number;
  acc_1x2: number;
  acc_o25: number;
  acc_btts: number;
  calib: CalibrationRow[];
}

export interface Backtest {
  id: string;
  created_at: string;
  days: number;
  payload: BacktestPayload;
}

export interface SyncRun {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  sources: string[];
  warnings: string[];
  counts: Record<string, number | string>;
  error: string | null;
}

export interface LeagueMeta {
  h: number;
  rho: number;
  teams: number;
}

export interface ModelMeta {
  fitted_at: string;
  matches: number;
  leagues: Record<string, LeagueMeta>;
  global: { h: number; rho: number };
}

export interface CoverageRow {
  finished: number;
  last_finished: string | null;
  upcoming: number;
}

export interface DemoFile {
  anchor: string;
  generated_at: string;
  predictions: Prediction[];
  history: HistoryRow[];
  backtest: Backtest | null;
  coverage: Record<string, CoverageRow>;
  sync: SyncRun;
  model: ModelMeta;
  meta?: Record<string, { value: unknown; updated_at: string }>;
  providers?: unknown[];
  config?: { all: Record<string, string>; tz: string };
}

export interface SiteData {
  demo: boolean;
  generated_at: string;
  anchor: string;
  predictions: Prediction[];
  history: HistoryRow[];
  backtest: Backtest | null;
  sync: SyncRun | null;
  model: ModelMeta | null;
  coverage: Record<string, CoverageRow>;
  sources: string[];
  warnings: string[];
  dbLabel: string;
  hasKeys: Record<string, boolean>;
  config: { all: Record<string, string>; tz: string };
  error?: string;
}

export type PriceMode = "auto" | "real" | "any";

export interface TicketLeg {
  match_uid: string;
  comp: string;
  home: string;
  away: string;
  time: string;
  label: string;
  pick_pretty: string;
  prob: number;
  conf: number;
  odds: number;
  odds_source: "Bookie" | "Fair";
  edge: number;
  price_flag: string;
}

export interface Ticket {
  target: number;
  ok: boolean;
  reason: string;
  total_odds?: number;
  joint_prob?: number;
  joint_conf?: number;
  ev?: number;
  basis?: string;
  warnings?: string[];
  legs: TicketLeg[];
}

export interface LiveRow {
  id: string;
  comp: string;
  league: string;
  date: string;
  status: string;
  minute: string;
  home: string;
  away: string;
  hg: number | null;
  ag: number | null;
  venue: string;
  venue_country: string;
  events: {
    kind: "goal" | "red" | "yellow";
    minute: string;
    player: string;
    side: "home" | "away";
    note: string;
  }[];
  prices: Record<string, number>;
  link: string;
}

export interface LiveResponse {
  rows: LiveRow[];
  notes: string[];
  fetched_at: string;
  demo?: boolean;
}
