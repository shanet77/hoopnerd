import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("goatcounter", () => {
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv;
    delete window.goatcounter;
  });

  it("prefixes the host and collapses room ids", async () => {
    const { goatcounterPath } = await import("./goatcounter");
    expect(goatcounterPath("hoopnerd.xyz", "/solo")).toBe("hoopnerd.xyz/solo");
    expect(goatcounterPath("hoopnerd.xyz", "/room/abc123")).toBe(
      "hoopnerd.xyz/room/:id",
    );
    expect(goatcounterPath("hoopnerd.xyz", "/")).toBe("hoopnerd.xyz/");
  });

  it("does nothing outside production", async () => {
    const count = vi.fn();
    window.goatcounter = { count };
    const { countPageview } = await import("./goatcounter");
    countPageview("/solo");
    vi.runAllTimers();
    expect(count).not.toHaveBeenCalled();
  });

  it("waits for count.js to load, then counts once", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    const { countPageview } = await import("./goatcounter");
    countPageview("/room/xyz");

    const count = vi.fn();
    vi.advanceTimersByTime(250);
    window.goatcounter = { count };
    vi.runAllTimers();

    expect(count).toHaveBeenCalledTimes(1);
    expect(count).toHaveBeenCalledWith({
      path: `${window.location.host}/room/:id`,
    });
  });

  it("counts events by name, prefixed with the host", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    const count = vi.fn();
    window.goatcounter = { count };
    const { countEvent } = await import("./goatcounter");
    countEvent("solo_run_created");

    expect(count).toHaveBeenCalledWith({
      path: `${window.location.host}/solo_run_created`,
      event: true,
    });
  });
});
