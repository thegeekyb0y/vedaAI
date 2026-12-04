import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getPaperById } from "@/server/db/papers";
import { claimRun, getRunById } from "@/server/db/runs";
import { withWorkspaceTx } from "@/server/db/workspace-tx";
import {
  failGeneration,
  runGeneration,
} from "@/server/generation/orchestrator";
import { createSseResponse } from "@/server/generation/sse";
import { requireAuth } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { jsonError } from "@/server/http";
import { getRequestId } from "@/server/observability/logger";
import {
  applyRateLimitHeaders,
  enforceGenerateRateLimit,
  getClientIp,
} from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const idSchema = z.string().uuid("Invalid assignment id");

type Context = { params: Promise<{ id: string }> };

const RUN_BUDGET_MS = 240_000;

export async function POST(request: Request, context: Context) {
  try {
    const auth = await requireAuth(request);

    const { id } = await context.params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid assignment id");
    }

    const limit = await enforceGenerateRateLimit(
      auth.workspaceId,
      getClientIp(request),
    );
    if (!limit.ok) return limit.response;

    const full = await withWorkspaceTx(auth.workspaceId, (tx) =>
      getPaperById(tx, auth.workspaceId, parsedId.data),
    );

    if (!full) {
      throw new AppError(404, "NOT_FOUND", "Assignment not found");
    }

    const runId = full.paper.activeRunId ?? full.activeRun?.id;
    if (!runId) {
      if (full.paper.latestVersionId) {
        throw new AppError(
          409,
          "CONFLICT",
          "This assignment already has a paper. Use regenerate to create a new version.",
        );
      }
      throw new AppError(404, "NOT_FOUND", "No generation run found");
    }

    const leaseToken = randomUUID();
    const claimed = await withWorkspaceTx(auth.workspaceId, (tx) =>
      claimRun(tx, auth.workspaceId, runId, leaseToken),
    );

    if (!claimed) {
      const active = await withWorkspaceTx(auth.workspaceId, (tx) =>
        getRunById(tx, auth.workspaceId, runId),
      );
      return applyRateLimitHeaders(
        Response.json(
          {
            error: {
              code: "RUN_ACTIVE",
              message:
                "Generation is already in progress. Reconnect to the live run.",
              retryable: false,
              runId: active?.id ?? runId,
            },
          },
          { status: 409 },
        ),
        limit.headers,
      );
    }

    if (claimed.paperId !== parsedId.data) {
      throw new AppError(404, "NOT_FOUND", "Generation run not found");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RUN_BUDGET_MS);
    const requestId = getRequestId(request);

    const response = createSseResponse(async (emit) => {
      try {
        await emit("meta", {
          runId,
          paperId: parsedId.data,
          workspaceId: auth.workspaceId,
          totalSections: claimed.totalSections,
          resumedFrom: claimed.nextSection,
        });

        await runGeneration({
          workspaceId: auth.workspaceId,
          paperId: parsedId.data,
          runId,
          leaseToken,
          requestId,
          signal: controller.signal,
          emit,
        });
      } catch (error) {
        const appError = await failGeneration({
          workspaceId: auth.workspaceId,
          paperId: parsedId.data,
          runId,
          requestId,
          error,
        });
        await emit("generation_error", {
          code: appError.code,
          message: appError.message,
          retryable: appError.retryable,
          details: appError.details,
        });
      } finally {
        clearTimeout(timer);
      }
    });

    return applyRateLimitHeaders(response, limit.headers);
  } catch (error) {
    return jsonError(error, request);
  }
}
