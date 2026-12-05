import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { DbExecutor } from "./client";
import {
  generationRuns,
  paperVersions,
  papers,
  type GenerationRunRow,
  type PaperRow,
  type PaperVersionRow,
  type SourceDocumentRow,
} from "./schema";
import type { StoredPaper } from "./types";
import { normalizeStoredPaper } from "@/server/paper/content";
import { getSourcesForPaper } from "./sources";

export interface PaperWithResult {
  paper: PaperRow;
  version: PaperVersionRow | null;
  activeRun: GenerationRunRow | null;
  sources: SourceDocumentRow[];
}

export const listPapers = async (exec: DbExecutor, workspaceId: string) =>
  exec
    .select()
    .from(papers)
    .where(and(eq(papers.workspaceId, workspaceId), isNull(papers.deletedAt)))
    .orderBy(desc(papers.createdAt))
    .limit(100);

export const getPaperById = async (
  exec: DbExecutor,
  workspaceId: string,
  paperId: string,
): Promise<PaperWithResult | null> => {
  const [paper] = await exec
    .select()
    .from(papers)
    .where(
      and(
        eq(papers.id, paperId),
        eq(papers.workspaceId, workspaceId),
        isNull(papers.deletedAt),
      ),
    );

  if (!paper) return null;

  let version: PaperVersionRow | null = null;
  if (paper.latestVersionId) {
    const [row] = await exec
      .select()
      .from(paperVersions)
      .where(
        and(
          eq(paperVersions.id, paper.latestVersionId),
          eq(paperVersions.workspaceId, workspaceId),
        ),
      );
    version = row ?? null;
  }

  const [activeRun] = await exec
    .select()
    .from(generationRuns)
    .where(
      and(
        eq(generationRuns.paperId, paper.id),
        eq(generationRuns.workspaceId, workspaceId),
      ),
    )
    .orderBy(desc(generationRuns.createdAt))
    .limit(1);

  const sources = await getSourcesForPaper(exec, workspaceId, paper.id);

  return {
    paper,
    version,
    sources,
    activeRun:
      activeRun &&
      (activeRun.status === "queued" || activeRun.status === "running")
        ? activeRun
        : null,
  };
};

export const getLatestVersion = async (
  exec: DbExecutor,
  workspaceId: string,
  paperId: string,
) => {
  const [row] = await exec
    .select()
    .from(paperVersions)
    .where(
      and(
        eq(paperVersions.paperId, paperId),
        eq(paperVersions.workspaceId, workspaceId),
      ),
    )
    .orderBy(desc(paperVersions.version))
    .limit(1);
  return row ?? null;
};

export const toApiPaper = (row: PaperWithResult) => {
  const normalized = row.version?.content
    ? normalizeStoredPaper(row.version.content as StoredPaper)
    : null;
  const content = normalized?.content;
  if (content) {
    content.sections = content.sections.map((section, index) => ({
      ...section,
      questions: section.questions.map((question) => ({
        ...question,
        questionType:
          question.questionType ?? row.paper.questionTypes[index]?.type,
      })),
    }));
  }
  const run = row.activeRun;

  return {
    _id: row.paper.id,
    title: row.paper.title,
    dueDate: row.paper.dueDate.toISOString(),
    questionTypes: row.paper.questionTypes,
    additionalInstructions: row.paper.additionalInstructions,
    syllabusText: row.paper.syllabusText,
    paperMeta: row.paper.paperMeta,
    sources: row.sources.map((source) => ({
      id: source.id,
      title: source.title,
      fileName: source.fileName,
      mimeType: source.mimeType,
      sizeBytes: source.sizeBytes,
      subject: source.subject,
      grade: source.grade,
      pageCount: source.pageCount,
      charCount: source.charCount,
      chunkCount: source.chunkCount,
      status: source.status,
      errorMessage: source.errorMessage,
      createdAt: source.createdAt.toISOString(),
      updatedAt: source.updatedAt.toISOString(),
    })),
    status: row.paper.status,
    result: content ?? undefined,
    version: row.version?.version,
    versionId: row.version?.id,
    totalMarks: normalized?.totalMarks ?? row.version?.totalMarks,
    questionCount: normalized?.questionCount ?? row.version?.questionCount,
    error: row.paper.errorCode
      ? {
          code: row.paper.errorCode,
          message: row.paper.errorMessage ?? "Generation failed",
        }
      : undefined,
    activeRun: run
      ? {
          id: run.id,
          status: run.status,
          nextSection: run.nextSection,
          totalSections: run.totalSections,
          sections: run.sections ?? [],
        }
      : undefined,
    createdAt: row.paper.createdAt.toISOString(),
    updatedAt: row.paper.updatedAt.toISOString(),
  };
};

export const toApiSummary = (row: PaperRow) => ({
  _id: row.id,
  title: row.title,
  dueDate: row.dueDate.toISOString(),
  questionTypes: row.questionTypes,
  paperMeta: row.paperMeta,
  status: row.status,
  error: row.errorCode
    ? { code: row.errorCode, message: row.errorMessage ?? "Generation failed" }
    : undefined,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});
