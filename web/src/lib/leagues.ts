export const TZ = "Africa/Lagos";

export const TOP5: Record<string, string> = {
  PL: "Premier League",
  PD: "La Liga",
  SA: "Serie A",
  BL1: "Bundesliga",
  FL1: "Ligue 1",
};

export const EUROPE: Record<string, string> = {
  CL: "Champions League",
  EL: "Europa League",
  UECL: "Conference League",
};

export const OTHERS: Record<string, string> = {
  DED: "Eredivisie",
  PPL: "Primeira Liga",
  ELC: "Championship",
};

export const WORLD: Record<string, string> = {
  SCO: "Scottish Premiership",
  BEL: "Belgian Pro League",
  TUR: "Turkish Super Lig",
  GRE: "Greek Super League",
  AUT: "Austrian Bundesliga",
  SUI: "Swiss Super League",
  DEN: "Danish Superliga",
  SWE: "Allsvenskan",
  NOR: "Eliteserien",
  RUS: "Russian Premier League",
  ENG3: "English League One",
  ESP2: "Spanish Segunda",
  ITA2: "Italian Serie B",
  GER2: "German 2. Bundesliga",
  FRA2: "French Ligue 2",
  USA: "MLS",
  MEX: "Liga MX",
  BRA: "Brazilian Serie A",
  ARG: "Argentine Primera",
  COL: "Colombian Primera A",
  CHI: "Chilean Primera",
  JPN: "J1 League",
  KOR: "K League 1",
  CHN: "Chinese Super League",
  AUS: "A-League Men",
  KSA: "Saudi Pro League",
  RSA: "South African PSL",
  LIB: "Copa Libertadores",
  SUD: "Copa Sudamericana",
  CAFCL: "CAF Champions League",
};

export const ALL: Record<string, string> = { ...EUROPE, ...TOP5, ...OTHERS, ...WORLD };

export const ESPN_LEAGUES: Record<string, string> = {
  CL: "uefa.champions",
  EL: "uefa.europa",
  UECL: "uefa.europa.conf",
  PL: "eng.1",
  PD: "esp.1",
  SA: "ita.1",
  BL1: "ger.1",
  FL1: "fra.1",
  DED: "ned.1",
  PPL: "por.1",
  ELC: "eng.2",
  SCO: "sco.1",
  BEL: "bel.1",
  TUR: "tur.1",
  GRE: "gre.1",
  AUT: "aut.1",
  SUI: "sui.1",
  DEN: "den.1",
  SWE: "swe.1",
  NOR: "nor.1",
  RUS: "rus.1",
  ENG3: "eng.3",
  ESP2: "esp.2",
  ITA2: "ita.2",
  GER2: "ger.2",
  FRA2: "fra.2",
  USA: "usa.1",
  MEX: "mex.1",
  BRA: "bra.1",
  ARG: "arg.1",
  COL: "col.1",
  CHI: "chi.1",
  JPN: "jpn.1",
  KOR: "kor.1",
  CHN: "chn.1",
  AUS: "aus.1",
  KSA: "ksa.1",
  RSA: "rsa.1",
  LIB: "conmebol.libertadores",
  SUD: "conmebol.sudamericana",
  CAFCL: "caf.champions",
};

export const SCOPES: Record<string, Record<string, string>> = {
  Europe: EUROPE,
  "Top 5": TOP5,
  "Other top leagues": OTHERS,
  World: WORLD,
};

export const SCOPE_KEYS = Object.keys(SCOPES);

export function leagueName(comp: string): string {
  return ALL[comp] ?? comp;
}

export function groupOf(comp: string): string {
  for (const [group, comps] of Object.entries(SCOPES)) {
    if (comp in comps) return group;
  }
  return "";
}

export function compsForScopes(scopes: string[]): Set<string> {
  const out = new Set<string>();
  for (const scope of scopes) {
    const group = SCOPES[scope];
    if (!group) continue;
    for (const code of Object.keys(group)) out.add(code);
  }
  return out;
}
