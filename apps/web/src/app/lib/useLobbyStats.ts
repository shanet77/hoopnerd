"use client";

import { useEffect, useState } from "react";
import { StatsResponse } from "@repo/types";
import { LOBBY_WINDOW_QUERY } from "./lobbyData";

export function useLobbyStats(initialStats: StatsResponse | null = null) {
  const [stats, setStats] = useState<StatsResponse | null>(initialStats);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (initialStats) return;
    const fetchStats = async () => {
      try {
        const apiHost =
          process.env.NEXT_PUBLIC_API_HOST || "http://localhost:3001";
        const response = await fetch(
          `${apiHost}/api/stats?${LOBBY_WINDOW_QUERY}`,
        );
        if (!response.ok) {
          setError(true);
          return;
        }
        const payload = (await response.json()) as StatsResponse;
        setStats(payload);
      } catch (err) {
        setError(true);
        console.error("Error fetching stats:", err);
      }
    };

    fetchStats();
  }, [initialStats]);

  return { stats, error };
}
