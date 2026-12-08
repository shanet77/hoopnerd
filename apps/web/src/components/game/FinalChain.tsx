import React from "react";
import type { Player, PlayerConnection } from "@repo/types";
import { ChainBoard } from "./ChainBoard";

interface FinalChainProps {
  startingPlayer?: Player | null;
  connections: PlayerConnection[];
}

export function FinalChain({
  startingPlayer,
  connections,
}: FinalChainProps) {
  if (!startingPlayer) return null;

  return (
    <section aria-label="Chain">
      <div className="max-h-[50vh] overflow-y-auto overscroll-contain">
        <ChainBoard startingPlayer={startingPlayer} connections={connections} />
      </div>
    </section>
  );
}
