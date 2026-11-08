"use client";

import { useEffect, useState } from "react";
import type { DailyPuzzleResult } from "@repo/types";
import {
  getSoloBest,
  getTodayPuzzleDate,
  getTodaysDailyResult,
} from "./userIdentity";

export function useLocalSoloStatus() {
  const [puzzleDate, setPuzzleDate] = useState("");
  const [dailyResult, setDailyResult] = useState<DailyPuzzleResult | null>(
    null,
  );
  const [personalBest, setPersonalBest] = useState(0);

  useEffect(() => {
    const now = new Date();
    setPuzzleDate(getTodayPuzzleDate(now));
    setDailyResult(getTodaysDailyResult(now));
    setPersonalBest(getSoloBest());
  }, []);

  return { puzzleDate, dailyResult, personalBest };
}
