import { and, eq, or } from "drizzle-orm";
import { z } from "zod";
import { generationRuns, paperVersions, papers } from "@/server/db/schema";
import { getPaperById, toApiPaper } from "@/server/db/papers";
import { withWorkspaceTx } from "@/server/db/workspace-tx";
import { generateSingleQuestion } from "@/server/ai/generate-question";
import { retrievePassages } from "@/server/sources/retrieve";
import {
  editableSectionSchema,
  normalizeEditablePaper,
} from "@/server/paper/content";
import { requireAuth } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { jsonError, parseJsonBody } from "@/server/http";
import {
  applyRateLimitHeaders,
  enforceQuestionRegenRateLimit,
  getClientIp,
} from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const idSchema = z.string().uuid("Invalid assignment id");

const bodySchema = z
  .object({
    sections: z.array(editableSectionSchema).min(1).max(10),
    hint: z.string().trim().max(500).optional().default(""),
    expectedVersion: z.number().int().min(1).optional(),
  })
  .strict();

type Context = { params: Promise<{ id: string; questionId: string }> };

export async function POST(request: Request, context: Context) {
  try {
    const auth = await requireAuth(request);
    const { id, questionId } = await context.params;

    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid assignment id");
    }

    const limit = await enforceQuestionRegenRateLimit(
      auth.workspaceId,
      getClientIp(request),
    );
    if (!limit.ok) return limit.response;

    const parsed = bodySchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid paper content", {
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const draft = normalizeEditablePaper({ sections: parsed.data.sections });

    let sectionIndex = -1;
    let questionIndex = -1;

    for (const [sIndex, section] of draft.content.sections.entries()) {
      const qIndex = section.questions.findIndex(
        (question) =>
          question.id === questionId ||
          String(question.questionNumber) === questionId,
      );
      if (qIndex !== -1) {
        sectionIndex = sIndex;
        questionIndex = qIndex;
        break;
      }
    }

    if (sectionIndex === -1 || questionIndex === -1) {
      throw new AppError(404, "NOT_FOUND", "Question not found in this paper");
    }

    const target = draft.content.sections[sectionIndex]?.questions[questionIndex];
    if (!target) {
      throw new AppError(404, "NOT_FOUND", "Question not found in this paper");
    }

    const loaded = await withWorkspaceTx(auth.workspaceId, async (tx) => {
      const paper = await getPaperById(tx, auth.workspaceId, parsedId.data);
      if (!paper?.version) {
        throw new AppError(404, "NOT_FOUND", "Assignment not found");
      }

      const [activeRun] = await tx
        .select()
        .from(generationRuns)
        .where(
          and(
            eq(generationRuns.paperId, paper.paper.id),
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
          "Wait for generation to finish before regenerating a question.",
          { details: { runId: activeRun.id } },
        );
      }

      if (
        parsed.data.expectedVersion !== undefined &&
        paper.version.version !== parsed.data.expectedVersion
      ) {
        throw new AppError(
          409,
          "CONFLICT",
          "This paper was updated in another tab. Reload before regenerating.",
          { details: { currentVersion: paper.version.version } },
        );
      }
      return paper;
    });

    if (!loaded.version) {
      throw new AppError(404, "NOT_FOUND", "Assignment not found");
    }
    const loadedVersion = loaded.version.version;

    const questionType =
      target.questionType ??
      loaded.paper.questionTypes[sectionIndex]?.type ??
      "Short Answer Questions";
    const sectionTitle =
      draft.content.sections[sectionIndex]?.title ?? "Section";
    const retrievalQuery = [
      loaded.paper.paperMeta?.subject,
      loaded.paper.paperMeta?.className
        ? `class ${loaded.paper.paperMeta.className}`
        : "",
      sectionTitle,
      questionType,
      parsed.data.hint,
    ]
      .filter(Boolean)
      .join(" ");

    let sourcePassages: Awaited<ReturnType<typeof retrievePassages>> = [];
    try {
      sourcePassages = await withWorkspaceTx(auth.workspaceId, (tx) =>
        retrievePassages(tx, {
          workspaceId: auth.workspaceId,
          paperId: parsedId.data,
          query: retrievalQuery,
          limit: 4,
        }),
      );
    } catch {
      sourcePassages = [];
    }

    const generated = await generateSingleQuestion({
      paper: {
        title: loaded.paper.title,
        paperMeta: loaded.paper.paperMeta,
        additionalInstructions: loaded.paper.additionalInstructions,
        syllabusText: loaded.paper.syllabusText,
      },
      sectionTitle,
      questionType,
      question: target,
      hint: parsed.data.hint,
      sourcePassages,
      signal: AbortSignal.timeout(25_000),
    });

    const updated = await withWorkspaceTx(auth.workspaceId, async (tx) => {
      const [lockedPaper] = await tx
        .select()
        .from(papers)
        .where(
          and(
            eq(papers.id, parsedId.data),
            eq(papers.workspaceId, auth.workspaceId),
          ),
        )
        .for("update");

      if (!lockedPaper) {
        throw new AppError(404, "NOT_FOUND", "Assignment not found");
      }

      const paper = await getPaperById(tx, auth.workspaceId, parsedId.data);
      if (!paper?.version) {
        throw new AppError(404, "NOT_FOUND", "Assignment not found");
      }

      const [activeRun] = await tx
        .select()
        .from(generationRuns)
        .where(
          and(
            eq(generationRuns.paperId, paper.paper.id),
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
          "Wait for generation to finish before regenerating a question.",
          { details: { runId: activeRun.id } },
        );
      }

      if (paper.version.version !== loadedVersion) {
        throw new AppError(
          409,
          "CONFLICT",
          "The paper changed while the question was regenerating. Reload and retry.",
        );
      }

      const next = structuredClone(draft.content);
      const section = next.sections[sectionIndex];
      if (!section) {
        throw new AppError(404, "NOT_FOUND", "Section not found");
      }

      section.questions[questionIndex] = {
        ...generated,
        id: target.id,
        questionNumber: target.questionNumber,
        questionType,
        marks: target.marks,
      };
      section.totalMarks = section.questions.reduce(
        (sum, question) => sum + question.marks,
        0,
      );

      if (sourcePassages.length > 0) {
        const refs = [
          ...(section.sourceRefs ?? []),
          ...sourcePassages.map((passage) => ({
            documentId: passage.documentId,
            documentTitle: passage.documentTitle,
            pageStart: passage.pageStart,
            pageEnd: passage.pageEnd,
            heading: passage.heading,
          })),
        ];
        const seen = new Set<string>();

        section.sourceRefs = refs
          .filter((ref) => {
            const key = `${ref.documentId}:${ref.pageStart}:${ref.heading}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .slice(0, 12);
      }

      const totalMarks = next.sections.reduce(
        (sum, item) => sum + item.totalMarks,
        0,
      );
      const questionCount = next.sections.reduce(
        (sum, item) => sum + item.questions.length,
        0,
      );

      const [inserted] = await tx
        .insert(paperVersions)
        .values({
          workspaceId: auth.workspaceId,
          paperId: paper.paper.id,
          version: paper.version.version + 1,
          content: next,
          totalMarks,
          questionCount,
          generationRunId: null,
        })
        .returning();

      if (!inserted) {
        throw new AppError(500, "INTERNAL", "Could not save the question");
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
        .where(eq(papers.id, paper.paper.id));

      const full = await getPaperById(tx, auth.workspaceId, paper.paper.id);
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
