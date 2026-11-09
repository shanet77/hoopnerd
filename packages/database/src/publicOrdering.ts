import type { PublicSharedStint, PublicTeammate } from "@repo/types";

/**
 * Canonical ordering for public teammate payloads, shared by every
 * PlayersRepository implementation so responses stay identical across
 * storage backends.
 */
export const comparePublicSharedStints = (
  a: PublicSharedStint,
  b: PublicSharedStint,
): number => b.seasonYear - a.seasonYear || a.team.id - b.team.id;

export const comparePublicTeammates = (
  a: PublicTeammate,
  b: PublicTeammate,
): number =>
  b.shared.length - a.shared.length ||
  a.player.name.localeCompare(b.player.name) ||
  a.player.id - b.player.id;
