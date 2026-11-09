const CURRENT_FEED_TO_BREF: Record<string, string> = {
  BKN: "BRK",
  CHA: "CHO",
  PHX: "PHO",
  NO: "NOP",
  SA: "SAS",
  GS: "GSW",
};

export interface TeamAliasMerge {
  from: string;
  to: string;
  minSeasonYear?: number;
}

export const TEAM_ALIAS_MERGES: readonly TeamAliasMerge[] = [
  { from: "BKN", to: "BRK" },
  { from: "PHX", to: "PHO" },
  { from: "CHA", to: "CHO", minSeasonYear: 2015 },
];

export function toBrefAbbreviation(currentFeedAbbreviation: string): string {
  const upper = currentFeedAbbreviation.trim().toUpperCase();
  return CURRENT_FEED_TO_BREF[upper] ?? upper;
}
