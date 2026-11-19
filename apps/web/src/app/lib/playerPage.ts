import type {
  PublicPlayer,
  PublicPlayerDetail,
  PublicTeam,
  PublicTeammates,
} from "@repo/types";

export interface SeasonTeammates {
  seasonYear: number;
  seasonLabel: string;
  team: PublicTeam;
  teammates: PublicPlayer[];
}

export interface FrequentTeammate {
  player: PublicPlayer;
  seasonCount: number;
}

export interface CareerSummary {
  seasonCount: number;
  teamCount: number;
  firstSeasonLabel: string | null;
  lastSeasonLabel: string | null;
  teammateCount: number;
}

const SLUG_PATTERN = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/;
const MAX_SLUG_LENGTH = 160;

export function isPlausiblePlayerSlug(value: string): boolean {
  return value.length <= MAX_SLUG_LENGTH && SLUG_PATTERN.test(value);
}

export function playerPath(slug: string): string {
  return `/players/${slug}`;
}

export function possessive(name: string): string {
  return /s$/i.test(name) ? `${name}'` : `${name}'s`;
}

export function teamDisplayName(team: PublicTeam): string {
  return team.city ? `${team.city} ${team.name}` : team.name;
}

const stintKey = (seasonYear: number, teamId: number) =>
  `${seasonYear}:${teamId}`;

const byName = (a: PublicPlayer, b: PublicPlayer) =>
  a.name.localeCompare(b.name) || a.id - b.id;

export function groupTeammatesBySeason(
  detail: PublicPlayerDetail,
  teammates: PublicTeammates,
): SeasonTeammates[] {
  const groups = new Map<string, SeasonTeammates>();
  for (const roster of detail.rosters) {
    const key = stintKey(roster.seasonYear, roster.team.id);
    if (groups.has(key)) continue;
    groups.set(key, {
      seasonYear: roster.seasonYear,
      seasonLabel: roster.seasonLabel,
      team: roster.team,
      teammates: [],
    });
  }

  for (const { player, shared } of teammates.teammates) {
    for (const stint of shared) {
      const key = stintKey(stint.seasonYear, stint.team.id);
      const group = groups.get(key) ?? {
        seasonYear: stint.seasonYear,
        seasonLabel: stint.seasonLabel,
        team: stint.team,
        teammates: [],
      };
      group.teammates.push(player);
      groups.set(key, group);
    }
  }

  return [...groups.values()]
    .map((group) => ({ ...group, teammates: [...group.teammates].sort(byName) }))
    .sort(
      (a, b) =>
        b.seasonYear - a.seasonYear ||
        teamDisplayName(a.team).localeCompare(teamDisplayName(b.team)),
    );
}

export function frequentTeammates(
  teammates: PublicTeammates,
  limit: number,
): FrequentTeammate[] {
  return teammates.teammates
    .map(({ player, shared }) => ({
      player,
      seasonCount: new Set(shared.map((stint) => stint.seasonYear)).size,
    }))
    .filter(({ seasonCount }) => seasonCount > 1)
    .sort(
      (a, b) => b.seasonCount - a.seasonCount || byName(a.player, b.player),
    )
    .slice(0, limit);
}

export function summarizeCareer(
  detail: PublicPlayerDetail,
  teammates: PublicTeammates,
): CareerSummary {
  const ordered = [...detail.rosters].sort(
    (a, b) => a.seasonYear - b.seasonYear,
  );
  return {
    seasonCount: new Set(ordered.map((roster) => roster.seasonYear)).size,
    teamCount: new Set(ordered.map((roster) => roster.team.id)).size,
    firstSeasonLabel: ordered[0]?.seasonLabel ?? null,
    lastSeasonLabel: ordered[ordered.length - 1]?.seasonLabel ?? null,
    teammateCount: teammates.teammates.length,
  };
}

export function playerPageTitle(name: string): string {
  return `${possessive(name)} Teammates by Season`;
}

export function playerPageDescription(
  name: string,
  summary: CareerSummary,
): string {
  const span =
    summary.firstSeasonLabel && summary.lastSeasonLabel
      ? summary.firstSeasonLabel === summary.lastSeasonLabel
        ? ` in ${summary.firstSeasonLabel}`
        : ` from ${summary.firstSeasonLabel} to ${summary.lastSeasonLabel}`
      : "";
  const seasons = summary.seasonCount === 1 ? "season" : "seasons";
  const teammates = summary.teammateCount === 1 ? "teammate" : "teammates";
  return `Every NBA teammate ${name} played with, season by season: ${summary.teammateCount} ${teammates} over ${summary.seasonCount} ${seasons}${span}. Then build a teammate chain in HoopNerd.`;
}

export function buildPlayerJsonLd(siteUrl: string, detail: PublicPlayerDetail) {
  const url = `${siteUrl}${playerPath(detail.slug)}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ProfilePage",
        "@id": `${url}#page`,
        url,
        name: playerPageTitle(detail.name),
        inLanguage: "en",
        isPartOf: { "@id": `${siteUrl}/#website` },
        mainEntity: { "@id": `${url}#person` },
      },
      {
        "@type": "Person",
        "@id": `${url}#person`,
        name: detail.name,
        url,
        jobTitle: "Basketball player",
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "HoopNerd", item: siteUrl },
          { "@type": "ListItem", position: 2, name: detail.name, item: url },
        ],
      },
    ],
  };
}
