import { and, desc, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { generationRuns, paperVersions, papers } from "@/server/db/schema";
import { getPaperById, toApiPaper } from "@/server/db/papers";
import { refundReservation } from "@/server/db/credits";
import { withWorkspaceTx } from "@/server/db/workspace-tx";
import { requireAuth } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { jsonError, parseJsonBody } from "@/server/http";
import {
  editableSectionSchema,
  normalizeEditablePaper,
} from "@/server/paper/content";
import {
  applyRateLimitHeaders,
  enforceEditRateLimit,
} from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const idSchema = z.string().uuid("Invalid assignment id");

const patchPaperSchema = z
  .object({
    sections: z.array(editableSectionSchema).min(1).max(10),
    expectedVersion: z.number().int().min(1).optional(),
  })
  .strict();

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const parsed = idSchema.safeParse(id);
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid assignment id");
    }

    const full = await withWorkspaceTx(auth.workspaceId, (tx) =>
      getPaperById(tx, auth.workspaceId, parsed.data),
    );

    if (!full) {
      throw new AppError(404, "NOT_FOUND", "Assignment not found");
    }

    return Response.json(toApiPaper(full));
  } catch (error) {
    return jsonError(error, request);
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const auth = await requireAuth(request);    const { id } = await context.params;
    const parsed = idSchema.safeParse(id);
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid assignment id");
    }

    await withWorkspaceTx(auth.workspaceId, async (tx) => {
      const [paper] = await tx
        .select()
        .from(papers)
        .where(
          and(
            eq(papers.id, parsed.data),
            eq(papers.workspaceId, auth.workspaceId),
            isNull(papers.deletedAt),
          ),
        )
        .for("update");

      if (!paper) {
        throw new AppError(404, "NOT_FOUND", "Assignment not found");
      }

      const [active] = await tx
        .select()
        .from(generationRuns)
        .where(
          and(
            eq(generationRuns.paperId, paper.id),
            eq(generationRuns.workspaceId, auth.workspaceId),
            or(
              eq(generationRuns.status, "queued"),
              eq(generationRuns.status, "running"),
            ),
          ),
        )
        .for("update");

      if (active) {
        if (active.creditLedgerId) {
          await refundReservation(tx, active.creditLedgerId);
        }
        await tx
          .update(generationRuns)
          .set({
            status: "cancelled",
            leaseToken: null,
            leaseExpiresAt: null,
            finishedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(generationRuns.id, active.id));
      }

      await tx
        .update(papers)
        .set({
          deletedAt: new Date(),
          activeRunId: null,
          updatedAt: new Date(),
        })
        .where(eq(papers.id, paper.id));
    });

    return new Response(null, { status: 204 });
  } catch (error) {
    return jsonError(error, request);
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid assignment id");
    }

    const limit = await enforceEditRateLimit(auth.workspaceId);
    if (!limit.ok) return limit.response;

    const parsed = patchPaperSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid paper content", {
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const updated = await withWorkspaceTx(auth.workspaceId, async (tx) => {
      const [paper] = await tx
        .select()
        .from(papers)
        .where(
          and(
            eq(papers.id, parsedId.data),
            eq(papers.workspaceId, auth.workspaceId),
            isNull(papers.deletedAt),
          ),
        )
        .for("update");

      if (!paper) {
        throw new AppError(404, "NOT_FOUND", "Assignment not found");
      }

      const [activeRun] = await tx
        .select()
        .from(generationRuns)
        .where(
          and(
            eq(generationRuns.paperId, paper.id),
            eq(generationRuns.workspaceId, auth.workspaceId),
            or(
              eq(generationRuns.status, "queued"),
              eq(generationRuns.status, "running"),
            ),
          ),
        )
        .limit(1);

      if (activeRun) {
        throw new AppError(
          409,
          "RUN_ACTIVE",
          "Wait for generation to finish before editing this paper.",
          { details: { runId: activeRun.id } },
        );
      }

      const [latest] = await tx
        .select()
        .from(paperVersions)
        .where(
          and(
            eq(paperVersions.paperId, paper.id),
            eq(paperVersions.workspaceId, auth.workspaceId),
          ),
        )
        .orderBy(desc(paperVersions.version))
        .limit(1);

      if (!latest) {
        throw new AppError(
          404,
          "NOT_FOUND",
          "This assignment has no generated paper to edit yet.",
        );
      }

      if (
        parsed.data.expectedVersion !== undefined &&
        latest.version !== parsed.data.expectedVersion
      ) {
        throw new AppError(
          409,
          "CONFLICT",
          "This paper was updated in another tab. Reload before saving.",
          { details: { currentVersion: latest.version } },
        );
      }

      const normalized = normalizeEditablePaper({
        sections: parsed.data.sections,
      });

      normalized.content.sections.forEach((section, index) => {
        const fallbackType = paper.questionTypes[index]?.type;
        if (!fallbackType) return;
        section.questions.forEach((question) => {
          if (!question.questionType) {
            question.questionType = fallbackType;
          }
        });
      });

      if (normalized.totalMarks > 500) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "A paper cannot exceed 500 total marks.",
        );
      }

      const [inserted] = await tx
        .insert(paperVersions)
        .values({
          workspaceId: auth.workspaceId,
          paperId: paper.id,
          version: latest.version + 1,
          content: normalized.content,
          totalMarks: normalized.totalMarks,
          questionCount: normalized.questionCount,
          generationRunId: null,
        })
        .returning();

      if (!inserted) {
        throw new AppError(500, "INTERNAL", "Could not save the paper");
      }

      await tx
        .update(papers)
        .set({
          status: "done",
          latestVersionId: inserted.id,
          errorCode: null,
          errorMessage: null,
          updatedAt: new Date(),
        })
        .where(eq(papers.id, paper.id));

      const full = await getPaperById(tx, auth.workspaceId, paper.id);
      if (!full) {
        throw new AppError(404, "NOT_FOUND", "Assignment not found");
      }

      return toApiPaper(full);
    });

    return applyRateLimitHeaders(Response.json(updated), limit.headers);
  } catch (error) {
    return jsonError(error, request);
  }
}
