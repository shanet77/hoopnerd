"use client";

import { useEffect, useState } from "react";

const TICK_MS = 250;

export function secondsUntil(
	turnDeadline: number | null,
	turnDurationMs: number,
	now: number,
): number {
	const durationSeconds = Math.ceil(turnDurationMs / 1000);
	if (turnDeadline === null) return durationSeconds;
	const remaining = Math.ceil((turnDeadline - now) / 1000);
	return Math.min(durationSeconds, Math.max(0, remaining));
}

export function useTurnCountdown(
	turnDeadline: number | null,
	turnDurationMs: number,
	now: () => number = Date.now,
) {
	const [timeRemaining, setTimeRemaining] = useState(() =>
		secondsUntil(turnDeadline, turnDurationMs, now()),
	);

	useEffect(() => {
		const update = () =>
			setTimeRemaining(secondsUntil(turnDeadline, turnDurationMs, now()));
		update();
		if (turnDeadline === null) return;
		const timer = setInterval(update, TICK_MS);
		return () => clearInterval(timer);
	}, [turnDeadline, turnDurationMs, now]);

	return timeRemaining;
}
