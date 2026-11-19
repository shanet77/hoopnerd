import { describe, expect, it } from "vitest";
import type {
  PublicPlayer,
  PublicPlayerDetail,
  PublicRosterEntry,
  PublicSharedStint,
  PublicTeam,
  PublicTeammates,
} from "@repo/types";
import {
  buildPlayerJsonLd,
  frequentTeammates,
  groupTeammatesBySeason,
  isPlausiblePlayerSlug,
  playerPageDescription,
  playerPageTitle,
  possessive,
  summarizeCareer,
  teamDisplayName,
} from "./playerPage";

const team = (id: number, city: string, name: string): PublicTeam => ({
  id,
  abbreviation: name.slice(0, 3).toUpperCase(),
  name,
  city,
  slug: name.toLowerCase(),
});

const cavs = team(1, "Cleveland", "Cavaliers");
const heat = team(2, "Miami", "Heat");
const lakers = team(3, "Los Angeles", "Lakers");

const player = (id: number, name: string): PublicPlayer => ({
  id,
  slug: name.toLowerCase().replace(/\s+/g, "-"),
  name,
  position: "G",
});

const label = (seasonYear: number) =>
  `${seasonYear - 1}-${String(seasonYear).slice(2)}`;

const roster = (seasonYear: number, onTeam: PublicTeam): PublicRosterEntry => ({
  seasonYear,
  seasonLabel: label(seasonYear),
  team: onTeam,
  age: null,
  experience: null,
  position: null,
});

const stint = (seasonYear: number, onTeam: PublicTeam): PublicSharedStint => ({
  seasonYear,
  seasonLabel: label(seasonYear),
  team: onTeam,
});

const lebron = player(1, "LeBron James");
const wade = player(2, "Dwyane Wade");
const irving = player(3, "Kyrie Irving");
const davis = player(4, "Anthony Davis");
const bosh = player(5, "Chris Bosh");

const detail: PublicPlayerDetail = {
  ...lebron,
  rosters: [
    roster(2012, heat),
    roster(2015, cavs),
    roster(2020, lakers),
    roster(2016, cavs),
    roster(2010, cavs),
  ],
};

const teammates: PublicTeammates = {
  player: lebron,
  teammates: [
    { player: irving, shared: [stint(2016, cavs), stint(2015, cavs)] },
    { player: wade, shared: [stint(2012, heat), stint(2015, cavs)] },
    { player: bosh, shared: [stint(2012, heat)] },
    { player: davis, shared: [stint(2020, lakers)] },
  ],
};

describe("isPlausiblePlayerSlug", () => {
  it("accepts hyphenated slugs and numeric ids", () => {
    expect(isPlausiblePlayerSlug("lebron-james")).toBe(true);
    expect(isPlausiblePlayerSlug("LeBron-James-2")).toBe(true);
    expect(isPlausiblePlayerSlug("42")).toBe(true);
  });

  it("rejects malformed or oversized values", () => {
    expect(isPlausiblePlayerSlug("")).toBe(false);
    expect(isPlausiblePlayerSlug("-lebron")).toBe(false);
    expect(isPlausiblePlayerSlug("lebron--james")).toBe(false);
    expect(isPlausiblePlayerSlug("le bron")).toBe(false);
    expect(isPlausiblePlayerSlug("a".repeat(161))).toBe(false);
  });
});

describe("possessive", () => {
  it("adds an apostrophe only for names ending in s", () => {
    expect(possessive("LeBron James")).toBe("LeBron James'");
    expect(possessive("Kobe Bryant")).toBe("Kobe Bryant's");
  });
});

describe("teamDisplayName", () => {
  it("joins city and name, falling back to the name", () => {
    expect(teamDisplayName(heat)).toBe("Miami Heat");
    expect(teamDisplayName({ ...heat, city: "" })).toBe("Heat");
  });
});

describe("groupTeammatesBySeason", () => {
  it("lists every stint newest first with teammates sorted by name", () => {
    const seasons = groupTeammatesBySeason(detail, teammates);

    expect(
      seasons.map((s) => [s.seasonLabel, s.team.name, s.teammates.map((p) => p.name)]),
    ).toEqual([
      ["2019-20", "Lakers", ["Anthony Davis"]],
      ["2015-16", "Cavaliers", ["Kyrie Irving"]],
      ["2014-15", "Cavaliers", ["Dwyane Wade", "Kyrie Irving"]],
      ["2011-12", "Heat", ["Chris Bosh", "Dwyane Wade"]],
      ["2009-10", "Cavaliers", []],
    ]);
  });

  it("keeps mid-season trades as separate stints in the same season", () => {
    const traded: PublicPlayerDetail = {
      ...lebron,
      rosters: [roster(2012, heat), roster(2012, cavs)],
    };

    const seasons = groupTeammatesBySeason(traded, { player: lebron, teammates: [] });

    expect(seasons.map((s) => s.team.name)).toEqual(["Cavaliers", "Heat"]);
  });
});

describe("frequentTeammates", () => {
  it("ranks teammates shared over multiple seasons", () => {
    expect(frequentTeammates(teammates, 10)).toEqual([
      { player: wade, seasonCount: 2 },
      { player: irving, seasonCount: 2 },
    ]);
  });

  it("honors the limit", () => {
    expect(frequentTeammates(teammates, 1)).toHaveLength(1);
  });
});

describe("summarizeCareer and page copy", () => {
  const summary = summarizeCareer(detail, teammates);

  it("summarizes seasons, teams and span", () => {
    expect(summary).toEqual({
      seasonCount: 5,
      teamCount: 3,
      firstSeasonLabel: "2009-10",
      lastSeasonLabel: "2019-20",
      teammateCount: 4,
    });
  });

  it("builds the title and description", () => {
    expect(playerPageTitle("LeBron James")).toBe("LeBron James' Teammates by Season");
    expect(playerPageDescription("LeBron James", summary)).toBe(
      "Every NBA teammate LeBron James played with, season by season: 4 teammates over 5 seasons from 2009-10 to 2019-20. Then build a teammate chain in HoopNerd.",
    );
  });

  it("uses singular wording for one-season careers", () => {
    expect(
      playerPageDescription("Rookie", {
        seasonCount: 1,
        teamCount: 1,
        firstSeasonLabel: "2025-26",
        lastSeasonLabel: "2025-26",
        teammateCount: 1,
      }),
    ).toBe(
      "Every NBA teammate Rookie played with, season by season: 1 teammate over 1 season in 2025-26. Then build a teammate chain in HoopNerd.",
    );
  });
});

describe("buildPlayerJsonLd", () => {
  it("describes a profile page about the player", () => {
    const jsonLd = buildPlayerJsonLd("https://example.com", detail);
    const types = jsonLd["@graph"].map((node) => node["@type"]);

    expect(types).toEqual(["ProfilePage", "Person", "BreadcrumbList"]);
    expect(jsonLd["@graph"][1]).toMatchObject({
      name: "LeBron James",
      url: "https://example.com/players/lebron-james",
    });
  });
});
