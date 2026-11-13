export type FranchiseLineage = readonly string[];

export const FRANCHISE_LINEAGES: readonly FranchiseLineage[] = [
  ["TRI", "MLH", "STL", "ATL"],
  ["NYN", "NJN", "BRK"],
  ["CHH", "CHA", "CHO"],
  ["FTW", "DET"],
  ["PHW", "SFW", "GSW"],
  ["SDR", "HOU"],
  ["BUF", "SDC", "LAC"],
  ["MNL", "LAL"],
  ["VAN", "MEM"],
  ["NOH", "NOK", "NOP"],
  ["SEA", "OKC"],
  ["SYR", "PHI"],
  ["ROC", "CIN", "KCO", "KCK", "SAC"],
  ["NOJ", "UTA"],
  ["CHP", "CHZ", "BAL", "CAP", "WSB", "WAS"],
];

export const createFranchiseResolver = (
  lineages: readonly FranchiseLineage[] = FRANCHISE_LINEAGES,
): ((abbreviation: string) => FranchiseLineage) => {
  const byAbbreviation = new Map<string, FranchiseLineage>();
  for (const lineage of lineages) {
    for (const abbreviation of lineage) {
      byAbbreviation.set(abbreviation, lineage);
    }
  }
  return (abbreviation) => {
    const upper = abbreviation.trim().toUpperCase();
    return byAbbreviation.get(upper) ?? [upper];
  };
};
