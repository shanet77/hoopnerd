export const formatSeasonLabel = (seasonYear: number): string => {
  const startYear = seasonYear - 1;
  const endSuffix = String(seasonYear % 100).padStart(2, "0");
  return `${startYear}-${endSuffix}`;
};
