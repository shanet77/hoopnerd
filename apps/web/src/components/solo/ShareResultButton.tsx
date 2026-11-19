"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Share2 } from "lucide-react";
import { Button } from "@repo/ui/button";
import {
  browserShareEnvironment,
  shareText,
  type ShareEnvironment,
  type ShareOutcome,
} from "../../app/lib/shareResult";

const FEEDBACK_MS = 2000;

const FEEDBACK_COPY: Partial<Record<ShareOutcome, string>> = {
  copied: "Copied to clipboard!",
  failed: "Couldn't share. Try again.",
};

export function ShareResultButton({
  text,
  variant = "primary",
  onShare,
  getEnvironment = browserShareEnvironment,
}: {
  text: string;
  variant?: "primary" | "basketball";
  onShare?: (outcome: ShareOutcome) => void;
  getEnvironment?: () => ShareEnvironment;
}) {
  const [outcome, setOutcome] = useState<ShareOutcome | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const handleClick = async () => {
    const result = await shareText(text, getEnvironment());
    onShare?.(result);
    setOutcome(result);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setOutcome(null), FEEDBACK_MS);
  };

  const copied = outcome === "copied";
  const feedback = outcome ? FEEDBACK_COPY[outcome] : undefined;

  return (
    <div className="space-y-1">
      <Button variant={variant} className="w-full" onClick={handleClick}>
        <span className="inline-flex items-center justify-center gap-2">
          {copied ? (
            <Check className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Share2 className="h-5 w-5" aria-hidden="true" />
          )}
          {copied ? "Copied!" : "Share Result"}
        </span>
      </Button>
      <p
        role="status"
        aria-live="polite"
        className={
          outcome === "failed"
            ? "text-center text-sm text-error-dark dark:text-error-light"
            : "sr-only"
        }
      >
        {feedback}
      </p>
    </div>
  );
}
