"use client";

import React, { useEffect, useState } from "react";
import { Button } from "@repo/ui/button";

const DEFAULT_DISARM_MS = 3000;

type ConfirmButtonProps = Omit<
  React.ComponentProps<typeof Button>,
  "onClick"
> & {
  onConfirm: () => void;
  confirmLabel: string;
  requireConfirm?: boolean;
  disarmAfterMs?: number;
};

export function ConfirmButton({
  onConfirm,
  confirmLabel,
  requireConfirm = true,
  disarmAfterMs = DEFAULT_DISARM_MS,
  variant,
  children,
  "aria-label": ariaLabel,
  ...rest
}: ConfirmButtonProps) {
  const [armed, setArmed] = useState(false);
  const isArmed = armed && requireConfirm;

  useEffect(() => {
    if (!isArmed) return;
    const timer = setTimeout(() => setArmed(false), disarmAfterMs);
    return () => clearTimeout(timer);
  }, [isArmed, disarmAfterMs]);

  const handleClick = () => {
    if (!requireConfirm || isArmed) {
      setArmed(false);
      onConfirm();
      return;
    }
    setArmed(true);
  };

  return (
    <>
      <Button
        {...rest}
        variant={isArmed ? "danger" : variant}
        aria-label={isArmed ? confirmLabel : ariaLabel}
        onClick={handleClick}
        onBlur={() => setArmed(false)}
      >
        {isArmed ? confirmLabel : children}
      </Button>
      <span className="sr-only" role="status" aria-live="assertive">
        {isArmed ? confirmLabel : ""}
      </span>
    </>
  );
}
