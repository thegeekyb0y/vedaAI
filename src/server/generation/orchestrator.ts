import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import {
  generationRuns,
  paperVersions,
  papers,
} from "@/server/db/schema";
import { appendRunEvent, persistSection } from "@/server/db/runs";
import {
  completeReservation,
  refundReservation,
} from "@/server/db/credits";
import { withWorkspaceTx } from "@/server/db/workspace-tx";
import { generateSection } from "@/server/ai/generate-section";
import {
  buildSectionPlan,
  validatePaperAgainstPlan,
} from "@/server/ai/schema";
import { AppError, isAppError } from "@/server/errors";
import { log } from "@/server/observability/logger";
import type { SourceRef, StoredSection } from "@/server/db/types";
import {
  retrievePassages,
  type RetrievedPassage,
} from "@/server/sources/retrieve";

export type EmitEvent = (type: string, payload: unknown) => Promise<void>;

export interface RunGenerationArgs {
  workspaceId: string;
  paperId: string;
  runId: string;
  leaseToken: string;
  requestId: string;
  signal: AbortSignal;
  emit: EmitEvent;
}

/**
 * Generates section-by-section, persisting each validated section before
 * moving on. A crash therefore resumes at `nextSection` instead of restarting,
 * and the paper only becomes visible after the whole document validates.
 */
export const runGeneration = async (
  args: RunGenerationArgs,
): Promise<void> => {
  const { paper, run } = await withWorkspaceTx(
    args.workspaceId,
    async (tx) => {
      const [paperRow] = await tx
        .select()
        .from(papers)
        .where(
          and(
            eq(papers.id, args.paperId),
            eq(papers.workspaceId, args.workspaceId),
            isNull(papers.deletedAt),
          ),
        );

      const [runRow] = await tx
        .select()
        .from(generationRuns)
        .where(
          and(
            eq(generationRuns.id, args.runId),
            eq(generationRuns.workspaceId, args.workspaceId),
          ),
        );

      return { paper: paperRow, run: runRow };
    },
  );

  if (!paper || !run) {
    throw new AppError(404, "NOT_FOUND", "Assignment not found");
  }

  const plan = buildSectionPlan(paper.questionTypes);

  log("info", "generation_started", {
    requestId: args.requestId,
    workspaceId: args.workspaceId,
    paperId: args.paperId,
    runId: args.runId,
    resumedFrom: run.nextSection,
    totalSections: plan.length,
  });

  const sections: StoredSection[] = [...(run.sections ?? [])];
  let questionCounter = sections.reduce(
    (sum, section) => sum + section.questions.length,
    0,
  );

  for (let index = run.nextSection; index < plan.length; index += 1) {
    const step = plan[index];
    if (!step) break;

    if (args.signal.aborted) {
      throw new AppError(
        504,
        "PROVIDER_TIMEOUT",
        "Generation exceeded its time budget.",
        { retryable: true },
      );
    }

    await args.emit("section_start", {
      index,
      title: step.title,
      type: step.type,
      totalSections: plan.length,
    });

    const retrievalQuery = [
      paper.paperMeta?.subject,
      paper.paperMeta?.className
        ? `class ${paper.paperMeta.className}`
        : "",
      step.title,
      step.type,
      paper.additionalInstructions,
    ]
      .filter(Boolean)
      .join(" ");

    let sourcePassages: RetrievedPassage[] = [];
    try {
      sourcePassages = await withWorkspaceTx(args.workspaceId, (tx) =>
        retrievePassages(tx, {
          workspaceId: args.workspaceId,
          paperId: args.paperId,
          query: retrievalQuery,
          limit: 6,
        }),
      );
    } catch (error) {
      log("warn", "source_retrieval_failed", {
        requestId: args.requestId,
        workspaceId: args.workspaceId,
        paperId: args.paperId,
        runId: args.runId,
        sectionIndex: index,
        message: error instanceof Error ? error.message : "unknown",
      });
    }

    const sourceRefs: SourceRef[] = sourcePassages.map((passage) => ({
      documentId: passage.documentId,
      documentTitle: passage.documentTitle,
      pageStart: passage.pageStart,
      pageEnd: passage.pageEnd,
      heading: passage.heading,
    }));

    if (sourcePassages.length > 0) {
      log("info", "source_passages_retrieved", {
        requestId: args.requestId,
        runId: args.runId,
        sectionIndex: index,
        count: sourcePassages.length,
      });
    }

    const generated = await generateSection({
      paper: {
        title: paper.title,
        paperMeta: paper.paperMeta,
        additionalInstructions: paper.additionalInstructions,
        syllabusText: paper.syllabusText,
        sourcePassages,
      },
      plan: step,
      totalSections: plan.length,
      signal: args.signal,
      onDelta: (text) => {
        void args.emit("delta", { index, text });
      },
    });

    const section: StoredSection = {
      ...generated,
      sourceRefs: sourceRefs.length > 0 ? sourceRefs : undefined,
      questions: generated.questions.map((question) => ({
        ...question,
        questionNumber: (questionCounter += 1),
      })),
    };

    await withWorkspaceTx(args.workspaceId, async (tx) => {
      await persistSection(tx, {
        runId: args.runId,
        leaseToken: args.leaseToken,
        index,
        section,
      });
      await appendRunEvent(tx, args.runId, "section", { index, section });
    });

    sections.push(section);
    await args.emit("section", { index, section });

    log("info", "generation_section_complete", {
      requestId: args.requestId,
      runId: args.runId,
      sectionIndex: index,
      questionCount: section.questions.length,
      marks: section.totalMarks,
    });
  }

  const content = { sections };
  validatePaperAgainstPlan(content, plan);

  const totalMarks = sections.reduce(
    (sum, section) => sum + section.totalMarks,
    0,
  );
  const questionCount = sections.reduce(
    (sum, section) => sum + section.questions.length,
    0,
  );

  const versionId = await withWorkspaceTx(
    args.workspaceId,
    async (tx) => {
      const [lockedRun] = await tx
        .select()
        .from(generationRuns)
        .where(eq(generationRuns.id, args.runId))
        .for("update");

      if (
        !lockedRun ||
        lockedRun.leaseToken !== args.leaseToken ||
        lockedRun.status !== "running"
      ) {
        throw new AppError(
          409,
          "LEASE_LOST",
          "This generation run was taken over by another request.",
          { retryable: true },
        );
      }

      const [currentPaper] = await tx
        .select()
        .from(papers)
        .where(eq(papers.id, args.paperId))
        .for("update");

      if (!currentPaper || currentPaper.deletedAt) {
        throw new AppError(409, "CONFLICT", "Assignment was deleted");
      }

      const [latest] = await tx
        .select({ version: paperVersions.version })
        .from(paperVersions)
        .where(eq(paperVersions.paperId, args.paperId))
        .orderBy(desc(paperVersions.version))
        .limit(1);

      const nextVersion = (latest?.version ?? 0) + 1;

      const [inserted] = await tx
        .insert(paperVersions)
        .values({
          workspaceId: args.workspaceId,
          paperId: args.paperId,
          version: nextVersion,
          content,
          totalMarks,
          questionCount,
          generationRunId: args.runId,
        })
        .returning();

      if (!inserted) {
        throw new AppError(500, "INTERNAL", "Could not save the paper version");
      }

      await tx
        .update(papers)
        .set({
          status: "done",
          latestVersionId: inserted.id,
          activeRunId: null,
          errorCode: null,
          errorMessage: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(papers.id, args.paperId),
            eq(papers.workspaceId, args.workspaceId),
          ),
        );

      await tx
        .update(generationRuns)
        .set({
          status: "succeeded",
          leaseToken: null,
          leaseExpiresAt: null,
          finishedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(generationRuns.id, args.runId));

      if (lockedRun.creditLedgerId) {
        await completeReservation(
          tx,
          lockedRun.creditLedgerId,
          args.requestId,
        );
      }

      await appendRunEvent(tx, args.runId, "done", {
        versionId: inserted.id,
        totalMarks,
        questionCount,
      });

      return inserted.id;
    },
  );

  await args.emit("done", { versionId, totalMarks, questionCount });

  log("info", "generation_completed", {
    requestId: args.requestId,
    workspaceId: args.workspaceId,
    paperId: args.paperId,
    runId: args.runId,
    versionId,
    totalMarks,
    questionCount,
  });
};

/**
 * Terminal failure: refund the reservation, keep the previous paper visible,
 * and persist an actionable error. Never overwrites a newer run.
 */
export const failGeneration = async (args: {
  workspaceId: string;
  paperId: string;
  runId: string;
  requestId: string;
  error: unknown;
}): Promise<AppError> => {
  const appError = isAppError(args.error)
    ? args.error
    : new AppError(
        500,
        "INTERNAL",
        "Generation failed unexpectedly. Please retry.",
        { cause: args.error },
      );

  log("error", "generation_failed", {
    requestId: args.requestId,
    workspaceId: args.workspaceId,
    paperId: args.paperId,
    runId: args.runId,
    code: appError.code,
    message: appError.message,
    retryable: appError.retryable,
  });

  if (appError.code === "LEASE_LOST") return appError;

  await withWorkspaceTx(args.workspaceId, async (tx) => {
    const [run] = await tx
      .select()
      .from(generationRuns)
      .where(eq(generationRuns.id, args.runId))
      .for("update");

    if (
      !run ||
      run.status === "succeeded" ||
      run.status === "failed" ||
      run.status === "cancelled"
    ) {
      return;
    }

    if (run.creditLedgerId) {
      await refundReservation(tx, run.creditLedgerId, args.requestId);
    }

    const [paper] = await tx
      .select()
      .from(papers)
      .where(eq(papers.id, args.paperId));

    const hasPreviousPaper = Boolean(paper?.latestVersionId);

    if (paper && !paper.deletedAt) {
      await tx
        .update(papers)
        .set({
          status: hasPreviousPaper ? "done" : "failed",
          errorCode: appError.code,
          errorMessage: appError.message.slice(0, 2000),
          activeRunId: null,
          updatedAt: new Date(),
        })
        .where(eq(papers.id, args.paperId));
    }

    await tx
      .update(generationRuns)
      .set({
        status: "failed",
        errorCode: appError.code,
        errorMessage: appError.message.slice(0, 2000),
        leaseToken: null,
        leaseExpiresAt: null,
        finishedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(generationRuns.id, args.runId));

    await appendRunEvent(tx, args.runId, "generation_error", {
      code: appError.code,
      message: appError.message,
      retryable: appError.retryable,
    });
  });

  return appError;
};
