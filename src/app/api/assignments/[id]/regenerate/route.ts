import { and, eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { papers, generationRuns } from "@/server/db/schema";
import { getPaperById, toApiPaper } from "@/server/db/papers";
import { appendRunEvent, createRun } from "@/server/db/runs";
import { reserveCredits } from "@/server/db/credits";
import { withWorkspaceTx } from "@/server/db/workspace-tx";
import { buildSectionPlan } from "@/server/ai/schema";
import { regenerateSchema } from "@/server/validation/assignment";
import { requireAuth } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { getEnv } from "@/lib/env";
import { isUniqueViolation, jsonError } from "@/server/http";
import { getRequestId } from "@/server/observability/logger";
import {
  applyRateLimitHeaders,
  enforceCreateRateLimit,
} from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const idSchema = z.string().uuid("Invalid assignment id");

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  try {
    const auth = await requireAuth(request);

    const { id } = await context.params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid assignment id");
    }

    const limit = await enforceCreateRateLimit(auth.workspaceId);
    if (!limit.ok) return limit.response;

    let raw: unknown = {};
    try {
      raw = await request.json();
    } catch {
      raw = {};
    }

    const parsedBody = regenerateSchema.safeParse(raw ?? {});
    if (!parsedBody.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid regenerate payload");
    }

    const idempotencyKey = parsedBody.data.idempotencyKey ?? randomUUID();

    try {
      await withWorkspaceTx(auth.workspaceId, async (tx) => {
        const [paper] = await tx
          .select()
          .from(papers)
          .where(
            and(
              eq(papers.id, parsedId.data),
              eq(papers.workspaceId, auth.workspaceId),
            ),
          )
          .for("update");

        if (!paper || paper.deletedAt) {
          throw new AppError(404, "NOT_FOUND", "Assignment not found");
        }

        const [active] = await tx
          .select()
          .from(generationRuns)
          .where(
            and(
              eq(generationRuns.paperId, paper.id),
              eq(generationRuns.workspaceId, auth.workspaceId),
              inArray(generationRuns.status, ["queued", "running"]),
            ),
          )
          .for("update");

        if (active) {
          throw new AppError(
            409,
            "RUN_ACTIVE",
            "This assignment is already generating. Wait for it to finish.",
            { details: { runId: active.id } },
          );
        }

        const ledger = await reserveCredits(tx, auth.workspaceId, {
          amount: getEnv().CREDIT_COST,
          refId: paper.id,
          idempotencyKey: `reserve:regen:${paper.id}:${idempotencyKey}`,
          memo: `Regeneration credit for ${paper.title}`,
          requestId: getRequestId(request),
        });

        const plan = buildSectionPlan(paper.questionTypes);
        const run = await createRun(tx, {
          workspaceId: auth.workspaceId,
          paperId: paper.id,
          totalSections: plan.length,
          idempotencyKey: `run:regen:${paper.id}:${idempotencyKey}`,
          creditLedgerId: ledger.id,
        });

        await tx
          .update(papers)
          .set({
            status: "processing",
            activeRunId: run.id,
            errorCode: null,
            errorMessage: null,
            updatedAt: new Date(),
          })
          .where(eq(papers.id, paper.id));

        await appendRunEvent(tx, run.id, "queued", {
          paperId: paper.id,
          regeneration: true,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError(
          409,
          "RUN_ACTIVE",
          "This assignment is already generating. Wait for it to finish.",
        );
      }
      throw error;
    }

    const full = await withWorkspaceTx(auth.workspaceId, (tx) =>
      getPaperById(tx, auth.workspaceId, parsedId.data),
    );

    if (!full) {
      throw new AppError(404, "NOT_FOUND", "Assignment not found");
    }

    return applyRateLimitHeaders(
      Response.json(toApiPaper(full), { status: 202 }),
      limit.headers,
    );
  } catch (error) {
    return jsonError(error, request);
  }
}
