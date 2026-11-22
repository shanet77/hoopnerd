import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import {
  SocketProvider,
  useSocket,
  waitForConnection,
  type GameSocket,
  type SocketFactory,
} from "./socket";

type Listener = () => void;

const createFakeSocket = (connected = false) => {
  const listeners = new Map<string, Listener[]>();
  const socket = {
    connected,
    id: "fake",
    on: vi.fn((event: string, listener: Listener) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      return socket;
    }),
    once: vi.fn((event: string, listener: Listener) => socket.on(event, listener)),
    off: vi.fn((event: string, listener: Listener) => {
      listeners.set(
        event,
        (listeners.get(event) ?? []).filter((l) => l !== listener),
      );
      return socket;
    }),
    disconnect: vi.fn(),
    fire: (event: string) => {
      if (event === "connect") socket.connected = true;
      for (const listener of listeners.get(event) ?? []) listener();
    },
  };
  return socket;
};

type FakeSocket = ReturnType<typeof createFakeSocket>;

const renderProvider = (lazy: boolean, factory: SocketFactory) => {
  const context: { current: ReturnType<typeof useSocket> | null } = {
    current: null,
  };
  const Probe = () => {
    context.current = useSocket();
    return null;
  };
  const view = render(
    <SocketProvider lazy={lazy} createSocket={factory}>
      <Probe />
    </SocketProvider>,
  );
  return { context, view };
};

describe("SocketProvider", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates the socket on mount by default", async () => {
    const fake = createFakeSocket();
    const factory = vi.fn(async () => fake as unknown as GameSocket);

    renderProvider(false, factory);
    await act(async () => {});

    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("defers socket creation until connect is called when lazy", async () => {
    const fake = createFakeSocket();
    const factory = vi.fn(async () => fake as unknown as GameSocket);

    const { context } = renderProvider(true, factory);
    await act(async () => {});
    expect(factory).not.toHaveBeenCalled();

    let resolved: GameSocket | null = null;
    await act(async () => {
      const pending = context.current!.connect().then((s) => {
        resolved = s;
      });
      await Promise.resolve();
      fake.fire("connect");
      await pending;
    });

    expect(factory).toHaveBeenCalledTimes(1);
    expect(resolved).toBe(fake);
    expect(context.current!.isConnected).toBe(true);
  });

  it("reuses a single socket across repeated connect calls", async () => {
    const fake = createFakeSocket(true);
    const factory = vi.fn(async () => fake as unknown as GameSocket);

    const { context } = renderProvider(true, factory);
    await act(async () => {
      await context.current!.connect();
      await context.current!.connect();
    });

    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("retries socket creation after a failed attempt", async () => {
    const fake = createFakeSocket(true);
    const factory = vi
      .fn<SocketFactory>()
      .mockRejectedValueOnce(new Error("chunk load failed"))
      .mockResolvedValueOnce(fake as unknown as GameSocket);

    const { context } = renderProvider(true, factory);
    await act(async () => {
      await expect(context.current!.connect()).rejects.toThrow();
    });
    await act(async () => {
      await expect(context.current!.connect()).resolves.toBe(fake);
    });

    expect(factory).toHaveBeenCalledTimes(2);
  });

  it("disconnects the socket on unmount", async () => {
    const fake = createFakeSocket(true);
    const factory = vi.fn(async () => fake as unknown as GameSocket);

    const { context, view } = renderProvider(true, factory);
    await act(async () => {
      await context.current!.connect();
    });
    view.unmount();

    expect(fake.disconnect).toHaveBeenCalled();
  });
});

describe("waitForConnection", () => {
  it("rejects when the socket does not connect in time", async () => {
    vi.useFakeTimers();
    const fake: FakeSocket = createFakeSocket();

    const pending = waitForConnection(fake as unknown as GameSocket, 1000);
    vi.advanceTimersByTime(1000);

    await expect(pending).rejects.toThrow(/timed out/);
    vi.useRealTimers();
  });
});
