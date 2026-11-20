import { describe, expect, it, vi } from "vitest";

const countEvent = vi.fn();

vi.mock("./goatcounter", () => ({ countEvent }));

describe("analytics", () => {
  it("sends events to GoatCounter by name", async () => {
    const { trackEvent } = await import("./analytics");
    trackEvent("room_created", { mode: "public" });
    expect(countEvent).toHaveBeenCalledWith("room_created");
  });
});
