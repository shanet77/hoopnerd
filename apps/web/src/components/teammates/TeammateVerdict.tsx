import { CircleCheck, CircleX } from "lucide-react";
import type { PlayerSearchResult } from "@repo/types";
import type { TeammateCheckResult } from "../../app/lib/teammateCheck";
import { teamDisplayName } from "../../app/lib/playerPage";

interface TeammateVerdictProps {
  player: PlayerSearchResult;
  other: PlayerSearchResult;
  result: TeammateCheckResult;
}

export function describeVerdict(
  playerName: string,
  otherName: string,
  playedTogether: boolean,
): string {
  return playedTogether
    ? `${playerName} and ${otherName} played together.`
    : `${playerName} and ${otherName} never played together.`;
}

export function TeammateVerdict({ player, other, result }: TeammateVerdictProps) {
  const { playedTogether, shared } = result;
  const Icon = playedTogether ? CircleCheck : CircleX;
  const tone = playedTogether
    ? "border-success bg-success-light/60 dark:bg-success/15 text-success-dark dark:text-success-light"
    : "border-error bg-error-light/60 dark:bg-error/15 text-error-dark dark:text-error-light";

  return (
    <section
      aria-live="polite"
      className={`rounded-xl border-2 p-5 text-center space-y-3 ${tone}`}
    >
      <Icon className="h-10 w-10 mx-auto" aria-hidden="true" />
      <p className="font-title text-4xl font-bold uppercase tracking-tight">
        {playedTogether ? "Yes" : "No"}
      </p>
      <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
        {describeVerdict(player.name, other.name, playedTogether)}
      </p>
      {shared.length > 0 && (
        <ul className="space-y-1 text-sm text-gray-700 dark:text-gray-300">
          {shared.map((stint) => (
            <li key={`${stint.seasonYear}-${stint.team.id}`}>
              <span className="font-semibold">{stint.seasonLabel}</span>{" "}
              {teamDisplayName(stint.team)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
