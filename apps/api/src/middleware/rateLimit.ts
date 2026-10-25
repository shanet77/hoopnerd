import { rateLimit } from "express-rate-limit";
import type { Request, Response } from "express";
import type { ApiError } from "@repo/types";

export const RATE_LIMIT_WINDOW_MS = 60_000;
export const RATE_LIMIT_MAX = 60;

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
    skip: isRateLimitExempt,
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
