import { describe, expect, it } from "vitest";
import { secondsUntil } from "./useTurnCountdown";

describe("secondsUntil", () => {
	it("rounds partial seconds up so the last second still shows 1", () => {
		expect(secondsUntil(10_400, 25_000, 10_000)).toBe(1);
	});

	it("never goes below zero after the deadline passes", () => {
		expect(secondsUntil(10_000, 25_000, 15_000)).toBe(0);
	});

	it("caps at the turn length when the local clock runs behind the server", () => {
		expect(secondsUntil(100_000, 25_000, 50_000)).toBe(25);
	});

	it("shows the full turn length when there is no deadline", () => {
		expect(secondsUntil(null, 30_000, 0)).toBe(30);
	});
});
