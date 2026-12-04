import { sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { pingRateLimit } from "@/server/rate-limit";
import { getRequestId, log } from "@/server/observability/logger";
import { jsonError } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const timeout = <T>(
  promise: Promise<T>,
  ms: number,
  message: string,
): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });

  return Promise.race([promise, deadline]).finally(() => {
    if (timer) clearTimeout(timer);
  });
};

const checkDatabase = async () => {
  const started = Date.now();
  try {
    await timeout(getDb().execute(sql`select 1`), 2_500, "database timeout");
    return { status: "ok" as const, latencyMs: Date.now() - started };
  } catch {
    return { status: "error" as const, latencyMs: Date.now() - started };
  }
};

export async function GET(request: Request) {
  const requestId = getRequestId(request);

  try {
    const database = await checkDatabase();
    const rateLimit = await pingRateLimit();

    const deployedProduction =
      process.env.VERCEL === "1" && process.env.NODE_ENV === "production";
    const rateLimitHealthy =
      rateLimit.status === "ok" ||
      (rateLimit.status === "not_configured" && !deployedProduction);

    const healthy = database.status === "ok" && rateLimitHealthy;
    const status = healthy ? "ok" : "degraded";

    log(healthy ? "info" : "warn", "health_check", {
      requestId,
      status,
      database: database.status,
      databaseLatencyMs: database.latencyMs,
      rateLimit: rateLimit.status,
      rateLimitLatencyMs: rateLimit.latencyMs,
    });

    return Response.json(
      {
        status,
        checks: {
          database: {
            status: database.status,
            latencyMs: database.latencyMs,
          },
          rateLimit: {
            status: rateLimit.status,
            ...(rateLimit.latencyMs !== undefined
              ? { latencyMs: rateLimit.latencyMs }
              : {}),
          },
        },
        timestamp: new Date().toISOString(),
        requestId,
      },
      {
        status: healthy ? 200 : 503,
        headers: {
          "Cache-Control": "no-store, max-age=0",
          "x-request-id": requestId,
        },
      },
    );
  } catch (error) {
    return jsonError(error, request);
  }
}
