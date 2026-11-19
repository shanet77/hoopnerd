import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ShareResultButton } from "./ShareResultButton";

describe("ShareResultButton", () => {
  it("copies the text and confirms", async () => {
    const writeClipboard = vi.fn().mockResolvedValue(undefined);
    const onShare = vi.fn();
    render(
      <ShareResultButton
        text="HoopNerd Daily"
        onShare={onShare}
        getEnvironment={() => ({ writeClipboard, prefersNativeShare: false })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /share result/i }));

    expect(
      await screen.findByRole("button", { name: /copied/i }),
    ).toBeInTheDocument();
    expect(writeClipboard).toHaveBeenCalledWith("HoopNerd Daily");
    expect(onShare).toHaveBeenCalledWith("copied");
    expect(screen.getByRole("status")).toHaveTextContent("Copied to clipboard!");
  });

  it("shows an error when sharing is unavailable", async () => {
    render(
      <ShareResultButton
        text="HoopNerd Daily"
        getEnvironment={() => ({ prefersNativeShare: false })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /share result/i }));

    expect(await screen.findByText("Couldn't share. Try again.")).toBeVisible();
  });
});
