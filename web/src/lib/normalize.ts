const DROP = new Set([
  "fc", "afc", "cf", "sc", "ssc", "sv", "fk", "cd", "ud", "rc", "ac", "as",
  "sk", "vfb", "fsv", "tsg", "rcd", "sd", "ca", "og", "us", "ss", "calcio",
  "de", "del", "la", "le", "les", "the", "and",
]);

const ALIASES: Record<string, string> = {
  "manchester united": "Man United",
  "man united": "Man United",
  "man utd": "Man United",
  "manchester city": "Man City",
  "man city": "Man City",
  "tottenham hotspur": "Tottenham",
  tottenham: "Tottenham",
  spurs: "Tottenham",
  "wolverhampton wanderers": "Wolves",
  wolverhampton: "Wolves",
  wolves: "Wolves",
  "brighton hove albion": "Brighton",
  "brighton and hove albion": "Brighton",
  brighton: "Brighton",
  "newcastle united": "Newcastle",
  newcastle: "Newcastle",
  "west ham united": "West Ham",
  "west ham": "West Ham",
  "nottingham forest": "Nottingham Forest",
  "nottm forest": "Nottingham Forest",
  "crystal palace": "Crystal Palace",
  "aston villa": "Aston Villa",
  "leicester city": "Leicester",
  leicester: "Leicester",
  "ipswich town": "Ipswich",
  ipswich: "Ipswich",
  bournemouth: "Bournemouth",
  "paris saint germain": "PSG",
  "paris sg": "PSG",
  psg: "PSG",
  "bayern munchen": "Bayern Munich",
  "bayern munich": "Bayern Munich",
  bayern: "Bayern Munich",
  "borussia dortmund": "Dortmund",
  dortmund: "Dortmund",
  "bayer 04 leverkusen": "Leverkusen",
  "bayer leverkusen": "Leverkusen",
  leverkusen: "Leverkusen",
  "rb leipzig": "RB Leipzig",
  leipzig: "RB Leipzig",
  "eintracht frankfurt": "Frankfurt",
  internazionale: "Inter Milan",
  "internazionale milano": "Inter Milan",
  "inter milan": "Inter Milan",
  inter: "Inter Milan",
  milan: "AC Milan",
  "ac milan": "AC Milan",
  juventus: "Juventus",
  napoli: "Napoli",
  roma: "AS Roma",
  lazio: "Lazio",
  atalanta: "Atalanta",
  "atletico madrid": "Atletico Madrid",
  atletico: "Atletico Madrid",
  "real madrid": "Real Madrid",
  barcelona: "Barcelona",
  "athletic club": "Athletic Bilbao",
  "athletic bilbao": "Athletic Bilbao",
  "real sociedad": "Real Sociedad",
  "real betis": "Real Betis",
  "sporting cp": "Sporting CP",
  "sporting lisbon": "Sporting CP",
  "sporting clube portugal": "Sporting CP",
  benfica: "Benfica",
  "sl benfica": "Benfica",
  porto: "Porto",
  ajax: "Ajax",
  "psv eindhoven": "PSV",
  psv: "PSV",
  feyenoord: "Feyenoord",
};

export function normTokens(name: string): string {
  const s = String(name ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return s
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !DROP.has(t))
    .join(" ");
}

export function canonicalTeam(name: string): string {
  const raw = String(name ?? "").trim();
  if (!raw) return raw;
  return ALIASES[normTokens(raw)] ?? raw;
}

export function teamKey(name: string): string {
  return normTokens(canonicalTeam(name)).replace(/ /g, "-");
}
