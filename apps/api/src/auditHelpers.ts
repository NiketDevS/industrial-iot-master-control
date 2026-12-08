import { z } from "zod";
import { StationIdSchema } from "@master/edge-contracts";

export const RoleSchema = z.enum(["viewer", "operator", "admin"]);

export const SessionClaimsSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i),
  email: z.string().email(),
  name: z.string().min(1),
  role: RoleSchema,
});

export function escapeRegexLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function hasNewerSequence(incoming: number, current: number | undefined): boolean {
  return current === undefined || incoming > current;
}

export function isNewerEdgeTimestamp(incoming: Date, current: Date | undefined): boolean {
  return current === undefined || incoming.getTime() > current.getTime();
}

export function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

export const AlertRuleInputSchema = z.object({
  name: z.string().trim().min(2).max(100),
  metric: z.enum(["gas", "temperature", "humidity"]),
  operator: z.enum(["above", "below"]),
  threshold: z.number().finite(),
  scope: z.union([z.literal("fleet"), StationIdSchema]).default("fleet"),
}).superRefine((rule, context) => {
  const bounds = rule.metric === "gas" ? [0, Number.POSITIVE_INFINITY]
    : rule.metric === "temperature" ? [-40, 80]
      : [0, 100];
  if (rule.threshold < bounds[0]! || rule.threshold > bounds[1]!) {
    context.addIssue({ code: "custom", path: ["threshold"], message: `Threshold is outside the supported range for ${rule.metric}.` });
  }
});

export interface FixedWindowResult {
  allowed: boolean;
  retryAfterMs: number;
}

/** Small bounded per-key limiter for login attempts; suitable for one API process. */
export function createFixedWindowLimiter(limit: number, windowMs: number, maxKeys = 10_000) {
  const windows = new Map<string, { count: number; resetsAt: number }>();
  let calls = 0;

  return {
    consume(key: string, now = Date.now()): FixedWindowResult {
      calls += 1;
      if (calls % 64 === 0) {
        for (const [storedKey, value] of windows) {
          if (value.resetsAt <= now) windows.delete(storedKey);
        }
      }
      let window = windows.get(key);
      if (!window || window.resetsAt <= now) {
        if (window) windows.delete(key);
        if (windows.size >= maxKeys) {
          const oldestKey = windows.keys().next().value as string | undefined;
          if (oldestKey !== undefined) windows.delete(oldestKey);
        }
        window = { count: 0, resetsAt: now + windowMs };
        windows.set(key, window);
      }
      if (window.count >= limit) {
        return { allowed: false, retryAfterMs: Math.max(0, window.resetsAt - now) };
      }
      window.count += 1;
      return { allowed: true, retryAfterMs: 0 };
    },
    clear(key: string): void {
      windows.delete(key);
    },
  };
}
