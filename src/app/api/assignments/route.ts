import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { papers } from "@/server/db/schema";
import {
  getPaperById,
  listPapers,
  toApiPaper,
  toApiSummary,
} from "@/server/db/papers";
import { appendRunEvent, createRun } from "@/server/db/runs";
import { reserveCredits } from "@/server/db/credits";
import { linkSourcesToPaper } from "@/server/db/sources";
import { withWorkspaceTx } from "@/server/db/workspace-tx";
import { buildSectionPlan } from "@/server/ai/schema";
import { createAssignmentSchema } from "@/server/validation/assignment";
import { requireAuth } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { getEnv } from "@/lib/env";
import { isUniqueViolation, jsonError, parseJsonBody } from "@/server/http";
import { getRequestId } from "@/server/observability/logger";
import {
  applyRateLimitHeaders,
  enforceCreateRateLimit,
} from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);

    const rows = await withWorkspaceTx(auth.workspaceId, (tx) =>
      listPapers(tx, auth.workspaceId),
    );

    return Response.json(rows.map(toApiSummary));
  } catch (error) {
    return jsonError(error, request);
  }
}

export async function POST(request: Request) {
  let workspaceId: string | null = null;
  let idempotencyKey: string | null = null;

  try {
    const auth = await requireAuth(request);
    workspaceId = auth.workspaceId;

    const limit = await enforceCreateRateLimit(auth.workspaceId);
    if (!limit.ok) return limit.response;

    const parsed = createAssignmentSchema.safeParse(
      await parseJsonBody(request),
    );
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid assignment payload", {
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const input = parsed.data;
    idempotencyKey = input.idempotencyKey ?? randomUUID();

    const result = await withWorkspaceTx(workspaceId, async (tx) => {
      const [existing] = await tx
        .select()
        .from(papers)
        .where(
          and(
            eq(papers.workspaceId, workspaceId!),
            eq(papers.idempotencyKey, idempotencyKey!),
          ),
        );

      if (existing) {
        const full = await getPaperById(tx, workspaceId!, existing.id);
        return { status: 200, body: full ? toApiPaper(full) : null };
      }

      const [paper] = await tx
        .insert(papers)
        .values({
          workspaceId: workspaceId!,
          title: input.title,
          dueDate: input.dueDate,
          questionTypes: input.questionTypes,
          additionalInstructions: input.additionalInstructions,
          syllabusText: input.syllabusText,
          paperMeta: input.paperMeta ?? null,
          status: "pending",
          idempotencyKey: idempotencyKey!,
        })
        .returning();

      if (!paper) {
        throw new AppError(500, "INTERNAL", "Could not create assignment");
      }

      await linkSourcesToPaper(tx, workspaceId!, paper.id, input.sourceIds);

      const ledger = await reserveCredits(tx, workspaceId!, {
        amount: getEnv().CREDIT_COST,
        refId: paper.id,
        idempotencyKey: `reserve:paper:${idempotencyKey}`,
        memo: `Generation credit for ${paper.title}`,
        requestId: getRequestId(request),
      });

      const plan = buildSectionPlan(input.questionTypes);
      const run = await createRun(tx, {
        workspaceId: workspaceId!,
        paperId: paper.id,
        totalSections: plan.length,
        idempotencyKey: `run:paper:${idempotencyKey}`,
        creditLedgerId: ledger.id,
      });

      await tx
        .update(papers)
        .set({ activeRunId: run.id, updatedAt: new Date() })
        .where(eq(papers.id, paper.id));

      await appendRunEvent(tx, run.id, "queued", { paperId: paper.id });

      const full = await getPaperById(tx, workspaceId!, paper.id);
      return { status: 201, body: full ? toApiPaper(full) : null };
    });

    return applyRateLimitHeaders(
      Response.json(result.body, { status: result.status }),
      limit.headers,
    );
  } catch (error) {
    if (isUniqueViolation(error) && workspaceId && idempotencyKey) {
      const duplicate = await withWorkspaceTx(workspaceId, async (tx) => {
        const [row] = await tx
          .select()
          .from(papers)
          .where(
            and(
              eq(papers.workspaceId, workspaceId!),
              eq(papers.idempotencyKey, idempotencyKey!),
            ),
          );
        if (!row) return null;
        return getPaperById(tx, workspaceId!, row.id);
      });

      if (duplicate) {
        return Response.json(toApiPaper(duplicate), { status: 200 });
      }
    }
    return jsonError(error, request);
  }
}
