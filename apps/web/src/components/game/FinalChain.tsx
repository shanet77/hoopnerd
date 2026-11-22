import React, { useId } from "react";
import type { Player, PlayerConnection } from "@repo/types";
import { ChainBoard } from "./ChainBoard";

interface FinalChainProps {
  startingPlayer?: Player | null;
  connections: PlayerConnection[];
  title?: string;
}

export function FinalChain({
  startingPlayer,
  connections,
  title = "The chain",
}: FinalChainProps) {
  const headingId = useId();
  if (!startingPlayer) return null;

  const linkCount = connections.length;

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h3
        id={headingId}
        className="text-center text-xs font-bold uppercase tracking-widest text-gray-600 dark:text-gray-300"
      >
        {title} · {linkCount} {linkCount === 1 ? "link" : "links"}
      </h3>
      <div className="max-h-[50vh] overflow-y-auto overscroll-contain">
        <ChainBoard startingPlayer={startingPlayer} connections={connections} />
      </div>
    </section>
  );
}
