import { createHash, timingSafeEqual } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import type { Request, Response } from "express";
import type { ApiError } from "@repo/types";

export const RATE_LIMIT_WINDOW_MS = 60_000;
export const RATE_LIMIT_MAX = 60;

/**
 * Resolves the per-IP request budget from the `RATE_LIMIT_MAX` environment
 * variable, falling back to the default for unset or invalid values.
 */
export const parseRateLimitMax = (raw: string | undefined): number => {
  if (raw === undefined) return RATE_LIMIT_MAX;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return RATE_LIMIT_MAX;
  return parsed;
};

export const INTERNAL_TOKEN_HEADER = "x-internal-token";

const digest = (value: string): Buffer =>
  createHash("sha256").update(value).digest();

export const parseInternalToken = (
  raw: string | undefined,
): string | undefined => {
  const token = raw?.trim();
  return token ? token : undefined;
};

export const hasInternalToken = (
  req: Request,
  expected: string | undefined,
): boolean => {
  if (expected === undefined) return false;
  const provided = req.get(INTERNAL_TOKEN_HEADER);
  if (!provided) return false;
  return timingSafeEqual(digest(provided), digest(expected));
};

const EXEMPT_PATHS = new Set(["/health", "/api/version"]);

/**
 * Health checks, the version probe, and CORS preflight requests do not count
 * against the per-IP budget.
 */
export const isRateLimitExempt = (req: Request): boolean => {
  if (req.method === "OPTIONS") return true;
  const path = req.originalUrl.split("?")[0];
  return EXEMPT_PATHS.has(path);
};

export type RateLimiterOptions = {
  windowMs?: number;
  limit?: number;
  internalToken?: string;
};

/**
 * Per-IP limiter for the HTTP API. Mounted under `/api`, so Socket.IO and
 * `/health` are excluded by path.
 */
export const createRateLimiter = (options: RateLimiterOptions = {}) =>
  rateLimit({
    windowMs: options.windowMs ?? RATE_LIMIT_WINDOW_MS,
    limit: options.limit ?? RATE_LIMIT_MAX,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: (req: Request) =>
      isRateLimitExempt(req) || hasInternalToken(req, options.internalToken),
    handler: (_req: Request, res: Response) => {
      const body: ApiError = {
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests. Please try again later.",
        },
      };
      res.status(429).json(body);
    },
  });
