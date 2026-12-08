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
            aria-label="Back to lobby"
            className="rounded-lg p-2 text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <ThemeToggle />
        </div>

        <div className="text-center space-y-2">
          <Basketball className="h-10 w-10 mx-auto text-basketball" />
          <h1 className="font-title text-4xl font-bold text-gray-800 dark:text-gray-100 tracking-tight uppercase">
            Played Together?
          </h1>
        </div>

        <section className="space-y-3" aria-label="Players">
          <PlayerSlot
            apiHost={apiHost}
            label="Player 1"
            player={player}
            autoFocus
            onChange={choose(setPlayer)}
          />
          <PlayerSlot
            apiHost={apiHost}
            label="Player 2"
            player={other}
            onChange={choose(setOther)}
          />
        </section>

        {samePlayer && (
          <FeedbackBanner variant="warning">
            Same player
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
              <span className="sr-only">Checking</span>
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
            Something went wrong
          </FeedbackBanner>
        )}

        {check.status === "done" && player && other && (
          <TeammateVerdict player={player} other={other} result={check.result} />
        )}
      </div>
    </main>
  );
}
