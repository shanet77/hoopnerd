"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, LoaderCircle, Search } from "lucide-react";
import type { PlayerSearchResult } from "@repo/types";
import { Button } from "@repo/ui/button";
import { FeedbackBanner } from "@repo/ui/feedback-banner";
import { ThemeToggle } from "../../components/ThemeToggle";
import { Basketball } from "../../components/icons/Basketball";
import { PlayerSlot } from "../../components/teammates/PlayerSlot";
import { TeammateVerdict } from "../../components/teammates/TeammateVerdict";
import { createPublicApiClient } from "../lib/publicApiClient";
import {
  createTeammateChecker,
  type CheckTeammates,
  type TeammateCheckResult,
} from "../lib/teammateCheck";

const DEFAULT_API_HOST =
  process.env.NEXT_PUBLIC_API_HOST || "http://localhost:3001";

const defaultCheckTeammates = createTeammateChecker({
  api: createPublicApiClient({
    baseUrl: DEFAULT_API_HOST,
    revalidateSeconds: 0,
    fetch: (url, init) => fetch(url, init),
  }),
});

interface PlayedTogetherClientProps {
  apiHost?: string;
  checkTeammates?: CheckTeammates;
}

type CheckState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "done"; result: TeammateCheckResult }
  | { status: "error" };

const headingClass =
  "text-[11px] font-bold uppercase tracking-widest text-gray-600 dark:text-gray-400";

export default function PlayedTogetherClient({
  apiHost = DEFAULT_API_HOST,
  checkTeammates = defaultCheckTeammates,
}: PlayedTogetherClientProps) {
  const [player, setPlayer] = useState<PlayerSearchResult | null>(null);
  const [other, setOther] = useState<PlayerSearchResult | null>(null);
  const [check, setCheck] = useState<CheckState>({ status: "idle" });

  const samePlayer = player !== null && player.id === other?.id;
  const canCheck =
    player !== null &&
    other !== null &&
    !samePlayer &&
    check.status !== "checking";

  const choose =
    (setter: (value: PlayerSearchResult | null) => void) =>
    (value: PlayerSearchResult | null) => {
      setter(value);
      setCheck({ status: "idle" });
    };

  const handleCheck = async () => {
    if (!player || !other || samePlayer) return;
    setCheck({ status: "checking" });
    try {
      const result = await checkTeammates(player.id, other.id);
      setCheck({ status: "done", result });
    } catch (error) {
      console.error("Teammate check failed:", error);
      setCheck({ status: "error" });
    }
  };

  return (
    <main
      id="main-content"
      className="min-h-screen bg-gray-50 dark:bg-gray-900 py-10 px-4"
    >
      <div className="max-w-md mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Lobby
          </Link>
          <ThemeToggle />
        </div>

        <div className="text-center space-y-2">
          <Basketball className="h-10 w-10 mx-auto text-basketball" />
          <h1 className="font-title text-4xl font-bold text-gray-800 dark:text-gray-100 tracking-tight uppercase">
            Played Together?
          </h1>
          <p className="text-sm font-medium text-gray-600 dark:text-gray-400">
            Pick two NBA players to see if they were ever teammates
          </p>
        </div>

        <section className="space-y-3" aria-label="Players to compare">
          <h2 className={headingClass}>Player 1</h2>
          <PlayerSlot
            apiHost={apiHost}
            label="Search first player"
            player={player}
            autoFocus
            onChange={choose(setPlayer)}
          />
          <h2 className={`${headingClass} pt-2`}>Player 2</h2>
          <PlayerSlot
            apiHost={apiHost}
            label="Search second player"
            player={other}
            onChange={choose(setOther)}
          />
        </section>

        {samePlayer && (
          <FeedbackBanner variant="warning">
            Pick two different players.
          </FeedbackBanner>
        )}

        <Button
          onClick={handleCheck}
          disabled={!canCheck}
          variant="primary"
          size="lg"
          className="w-full"
        >
          {check.status === "checking" ? (
            <span className="inline-flex items-center justify-center gap-2">
              <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
              Checking...
            </span>
          ) : (
            <span className="inline-flex items-center justify-center gap-2">
              <Search className="h-5 w-5" aria-hidden="true" />
              Check
            </span>
          )}
        </Button>

        {check.status === "error" && (
          <FeedbackBanner variant="error">
            Couldn&apos;t check those players. Try again.
          </FeedbackBanner>
        )}

        {check.status === "done" && player && other && (
          <TeammateVerdict player={player} other={other} result={check.result} />
        )}
      </div>
    </main>
  );
}
