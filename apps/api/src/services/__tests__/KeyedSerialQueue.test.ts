import { describe, it, expect, vi } from "vitest";
import { KeyedSerialQueue } from "../match/KeyedSerialQueue";

const deferred = <T>() => {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

describe("KeyedSerialQueue", () => {
  it("runs tasks for the same key one at a time in order", async () => {
    const queue = new KeyedSerialQueue();
    const gate = deferred<void>();
    const order: string[] = [];

    const first = queue.run("room", async () => {
      order.push("first:start");
      await gate.promise;
      order.push("first:end");
      return 1;
    });
    const second = queue.run("room", async () => {
      order.push("second");
      return 2;
    });

    await vi.waitFor(() => expect(order).toContain("first:start"));
    expect(order).toEqual(["first:start"]);
    gate.resolve();

    expect(await Promise.all([first, second])).toEqual([1, 2]);
    expect(order).toEqual(["first:start", "first:end", "second"]);
  });

  it("does not hold up tasks for other keys", async () => {
    const queue = new KeyedSerialQueue();
    const gate = deferred<void>();

    const blocked = queue.run("a", () => gate.promise.then(() => "a"));
    const free = await queue.run("b", async () => "b");

    expect(free).toBe("b");
    gate.resolve();
    expect(await blocked).toBe("a");
  });

  it("passes a failure to its caller and keeps running later tasks", async () => {
    const queue = new KeyedSerialQueue();

    const failing = queue.run("room", async () => {
      throw new Error("boom");
    });
    const next = queue.run("room", async () => "ok");

    await expect(failing).rejects.toThrow("boom");
    expect(await next).toBe("ok");
  });
});
