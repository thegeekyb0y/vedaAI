import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getEnv } from "@/lib/env";

export interface LimitCheck {
  bucket: string;
  identifier: string;
  limit: number;
  windowSeconds: number;
}

export interface LimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  /** Epoch milliseconds at which the window resets. */
  reset: number;
  retryAfter: number;
  unavailable?: boolean;
}

export type LimitEvaluation =
  | { ok: true; headers: Record<string, string> }
  | { ok: false; response: Response };

const limiterCache = new Map<string, Ratelimit>();
const memoryWindows = new Map<string, number[]>();

let redisClient: Redis | null = null;

const getRedis = (): Redis | null => {
  const env = getEnv();
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    return null;
  }
  if (!redisClient) {
    redisClient = new Redis({
      url: env.UPSTASH_REDIS_REST_URL,
      token: env.UPSTASH_REDIS_REST_TOKEN,
    });
  }
  return redisClient;
};

export const getClientIp = (request: Request): string => {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
};

const memoryLimit = (check: LimitCheck): LimitResult => {
  const now = Date.now();
  const windowMs = check.windowSeconds * 1000;
  const key = `${check.bucket}:${check.identifier}`;

  const hits = (memoryWindows.get(key) ?? []).filter(
    (timestamp) => timestamp > now - windowMs,
  );

  if (hits.length >= check.limit) {
    const reset = (hits[0] ?? now) + windowMs;
    memoryWindows.set(key, hits);
    return {
      success: false,
      limit: check.limit,
      remaining: 0,
      reset,
      retryAfter: Math.max(1, Math.ceil((reset - now) / 1000)),
    };
  }

  hits.push(now);
  memoryWindows.set(key, hits);

  return {
    success: true,
    limit: check.limit,
    remaining: Math.max(0, check.limit - hits.length),
    reset: now + windowMs,
    retryAfter: 0,
  };
};

export const checkLimit = async (check: LimitCheck): Promise<LimitResult> => {
  const redis = getRedis();

  if (!redis) {
    const deployedProduction =
      process.env.VERCEL === "1" && getEnv().NODE_ENV === "production";
    if (deployedProduction) {
      // Fail closed: production must not run without a distributed limiter.
      return {
        success: false,
        limit: check.limit,
        remaining: 0,
        reset: Date.now() + 60_000,
        retryAfter: 60,
        unavailable: true,
      };
    }
    return memoryLimit(check);
  }

  const cacheKey = `${check.bucket}:${check.limit}:${check.windowSeconds}`;
  let limiter = limiterCache.get(cacheKey);

  if (!limiter) {
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(
        check.limit,
        `${check.windowSeconds} s`,
      ),
      prefix: `vedaai:${check.bucket}`,
      analytics: false,
    });
    limiterCache.set(cacheKey, limiter);
  }

  try {
    const result = await limiter.limit(check.identifier);
    const now = Date.now();

    return {
      success: result.success,
      limit: result.limit,
      remaining: result.remaining,
      reset: result.reset,
      retryAfter: Math.max(0, Math.ceil((result.reset - now) / 1000)),
    };
  } catch {
    const deployedProduction =
      process.env.VERCEL === "1" && getEnv().NODE_ENV === "production";

    if (deployedProduction) {
      return {
        success: false,
        limit: check.limit,
        remaining: 0,
        reset: Date.now() + 60_000,
        retryAfter: 60,
        unavailable: true,
      };
    }

    // Local development: a transient Upstash failure should not block work.
    return memoryLimit(check);
  }
};

const headersFor = (result: LimitResult): Record<string, string> => ({
  "X-RateLimit-Limit": String(result.limit),
  "X-RateLimit-Remaining": String(result.remaining),
  "X-RateLimit-Reset": String(Math.floor(result.reset / 1000)),
});

const rejection = (result: LimitResult): Response => {
  const headers = {
    ...headersFor(result),
    "Retry-After": String(result.retryAfter || 60),
  };

  if (result.unavailable) {
    return Response.json(
      {
        error: {
          code: "RATE_LIMIT_UNAVAILABLE",
          message:
            "Rate limiting is not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.",
          retryable: true,
        },
      },
      { status: 503, headers },
    );
  }

  return Response.json(
    {
      error: {
        code: "RATE_LIMITED",
        message: "Too many requests. Please retry shortly.",
        retryable: true,
      },
    },
    { status: 429, headers },
  );
};

export const enforceLimits = async (
  checks: LimitCheck[],
): Promise<LimitEvaluation> => {
  let mostRestrictive: LimitResult | null = null;

  for (const check of checks) {
    const result = await checkLimit(check);
    if (!result.success) {
      return { ok: false, response: rejection(result) };
    }
    if (!mostRestrictive || result.remaining < mostRestrictive.remaining) {
      mostRestrictive = result;
    }
  }

  return {
    ok: true,
    headers: mostRestrictive
      ? headersFor(mostRestrictive)
      : {
          "X-RateLimit-Limit": "0",
          "X-RateLimit-Remaining": "0",
          "X-RateLimit-Reset": String(Math.floor(Date.now() / 1000)),
        },
  };
};

/* ── Route-specific policies ─────────────────────────────────────────────── */

export const enforceAuthRateLimit = async (
  request: Request,
): Promise<Response | null> => {
  const result = await enforceLimits([
    {
      bucket: "auth",
      identifier: getClientIp(request),
      limit: 20,
      windowSeconds: 60,
    },
  ]);
  return result.ok ? null : result.response;
};

export const enforceGenerateRateLimit = async (
  workspaceId: string,
  ip: string,
): Promise<LimitEvaluation> =>
  enforceLimits([
    {
      bucket: "generate:burst",
      identifier: workspaceId,
      limit: 5,
      windowSeconds: 60,
    },
    {
      bucket: "generate:daily",
      identifier: workspaceId,
      limit: getEnv().GENERATE_DAILY_LIMIT,
      windowSeconds: 86_400,
    },
    {
      bucket: "generate:ip",
      identifier: ip,
      limit: 20,
      windowSeconds: 60,
    },
  ]);

export const enforceCreateRateLimit = async (
  workspaceId: string,
): Promise<LimitEvaluation> =>
  enforceLimits([
    {
      bucket: "assignments:create",
      identifier: workspaceId,
      limit: 20,
      windowSeconds: 3_600,
    },
  ]);

export const enforceSourceWriteRateLimit = async (
  workspaceId: string,
  ip: string,
): Promise<LimitEvaluation> =>
  enforceLimits([
    {
      bucket: "sources:write",
      identifier: workspaceId,
      limit: 40,
      windowSeconds: 3_600,
    },
    {
      bucket: "sources:ip",
      identifier: ip,
      limit: 30,
      windowSeconds: 3_600,
    },
  ]);

export const enforcePdfRateLimit = async (
  workspaceId: string,
  ip: string,
): Promise<LimitEvaluation> =>
  enforceLimits([
    {
      bucket: "pdf:workspace",
      identifier: workspaceId,
      limit: 60,
      windowSeconds: 60,
    },
    {
      bucket: "pdf:ip",
      identifier: ip,
      limit: 30,
      windowSeconds: 60,
    },
  ]);

export const enforceBlueprintRateLimit = async (
  workspaceId: string,
): Promise<LimitEvaluation> =>
  enforceLimits([
    {
      bucket: "blueprints:write",
      identifier: workspaceId,
      limit: 30,
      windowSeconds: 3_600,
    },
  ]);

export const enforceBankWriteRateLimit = async (
  workspaceId: string,
): Promise<LimitEvaluation> =>
  enforceLimits([
    {
      bucket: "question-bank:write",
      identifier: workspaceId,
      limit: 120,
      windowSeconds: 3_600,
    },
  ]);

export const enforceEditRateLimit = async (
  workspaceId: string,
): Promise<LimitEvaluation> =>
  enforceLimits([
    {
      bucket: "paper:edit",
      identifier: workspaceId,
      limit: 120,
      windowSeconds: 60,
    },
  ]);

export const enforceQuestionRegenRateLimit = async (
  workspaceId: string,
  ip: string,
): Promise<LimitEvaluation> =>
  enforceLimits([
    {
      bucket: "question:regen",
      identifier: workspaceId,
      limit: 10,
      windowSeconds: 60,
    },
    {
      bucket: "question:regen:daily",
      identifier: workspaceId,
      limit: 100,
      windowSeconds: 86_400,
    },
    {
      bucket: "question:regen:ip",
      identifier: ip,
      limit: 30,
      windowSeconds: 60,
    },
  ]);

export const applyRateLimitHeaders = (
  response: Response,
  headers: Record<string, string>,
): Response => {
  for (const [key, value] of Object.entries(headers)) {
    response.headers.set(key, value);
  }
  return response;
};

export const pingRateLimit = async (): Promise<{
  status: "ok" | "error" | "not_configured";
  latencyMs?: number;
}> => {
  const redis = getRedis();
  if (!redis) return { status: "not_configured" };

  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    await Promise.race([
      redis.ping(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("rate limit ping timeout")),
          2_000,
        );
      }),
    ]);
    return { status: "ok", latencyMs: Date.now() - started };
  } catch {
    return { status: "error", latencyMs: Date.now() - started };
  } finally {
    if (timer) clearTimeout(timer);
  }
};
