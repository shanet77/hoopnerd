import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ConfirmButton } from "./ConfirmButton";

const renderButton = (
  overrides: Partial<React.ComponentProps<typeof ConfirmButton>> = {},
) => {
  const onConfirm = vi.fn();
  render(
    <ConfirmButton
      onConfirm={onConfirm}
      confirmLabel="Tap again to leave"
      disarmAfterMs={1000}
      {...overrides}
    >
      Leave
    </ConfirmButton>,
  );
  return onConfirm;
};

afterEach(() => {
  vi.useRealTimers();
});

describe("ConfirmButton", () => {
  it("asks for a second tap before confirming", () => {
    const onConfirm = renderButton();

    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Tap again to leave" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("confirms on the first tap when confirmation is not required", () => {
    const onConfirm = renderButton({ requireConfirm: false });

    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("disarms after the timeout", () => {
    vi.useFakeTimers();
    const onConfirm = renderButton();

    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("disarms when focus moves away", () => {
    const onConfirm = renderButton();

    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    fireEvent.blur(screen.getByRole("button", { name: "Tap again to leave" }));

    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
