import React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { useStickToBottom } from "./useStickToBottom";

const Panel = ({ items }: { items: number }) => {
  const { ref, onScroll } = useStickToBottom<HTMLDivElement>(items);
  return <div data-testid="panel" ref={ref} onScroll={onScroll} />;
};

const setMetrics = (
  el: HTMLElement,
  metrics: { scrollHeight: number; clientHeight: number },
) => {
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: metrics.scrollHeight });
  Object.defineProperty(el, "clientHeight", { configurable: true, value: metrics.clientHeight });
};

describe("useStickToBottom", () => {
  it("follows new content while the reader is at the bottom", () => {
    const { getByTestId, rerender } = render(<Panel items={1} />);
    const panel = getByTestId("panel");

    setMetrics(panel, { scrollHeight: 1000, clientHeight: 400 });
    rerender(<Panel items={2} />);

    expect(panel.scrollTop).toBe(1000);
  });

  it("leaves the scroll position alone once the reader scrolls up", () => {
    const { getByTestId, rerender } = render(<Panel items={1} />);
    const panel = getByTestId("panel");

    setMetrics(panel, { scrollHeight: 1000, clientHeight: 400 });
    panel.scrollTop = 100;
    fireEvent.scroll(panel);

    setMetrics(panel, { scrollHeight: 1200, clientHeight: 400 });
    rerender(<Panel items={2} />);

    expect(panel.scrollTop).toBe(100);
  });
});
