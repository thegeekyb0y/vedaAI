import "server-only";
import { and, desc, eq, ilike, inArray, or } from "drizzle-orm";
import type { DbExecutor } from "./client";
import {
  assignmentSources,
  sourceChunks,
  sourceDocuments,
  type SourceChunkRow,
  type SourceDocumentRow,
} from "./schema";
import type { SourceChunkInput } from "@/server/sources/chunk";
import { AppError } from "@/server/errors";

export const toApiSource = (row: SourceDocumentRow) => ({
  id: row.id,
  title: row.title,
  fileName: row.fileName,
  mimeType: row.mimeType,
  sizeBytes: row.sizeBytes,
  subject: row.subject,
  grade: row.grade,
  pageCount: row.pageCount,
  charCount: row.charCount,
  chunkCount: row.chunkCount,
  status: row.status,
  errorMessage: row.errorMessage,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

export interface CreateSourceRecordArgs {
  workspaceId: string;
  createdBy: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  subject: string;
  grade: string;
  pageCount: number;
  charCount: number;
  chunks: SourceChunkInput[];
}

export const listSources = async (
  exec: DbExecutor,
  workspaceId: string,
  query?: string,
): Promise<SourceDocumentRow[]> => {
  const term = query?.trim();
  const search = term
    ? or(
        ilike(sourceDocuments.title, `%${term}%`),
        ilike(sourceDocuments.fileName, `%${term}%`),
        ilike(sourceDocuments.subject, `%${term}%`),
        ilike(sourceDocuments.grade, `%${term}%`),
      )
    : undefined;

  return exec
    .select()
    .from(sourceDocuments)
    .where(
      search
        ? and(eq(sourceDocuments.workspaceId, workspaceId), search)
        : eq(sourceDocuments.workspaceId, workspaceId),
    )
    .orderBy(desc(sourceDocuments.createdAt))
    .limit(100);
};

export const getSourceById = async (
  exec: DbExecutor,
  workspaceId: string,
  sourceId: string,
): Promise<{ document: SourceDocumentRow; preview: SourceChunkRow[] } | null> => {
  const [document] = await exec
    .select()
    .from(sourceDocuments)
    .where(
      and(
        eq(sourceDocuments.id, sourceId),
        eq(sourceDocuments.workspaceId, workspaceId),
      ),
    );

  if (!document) return null;

  const preview = await exec
    .select()
    .from(sourceChunks)
    .where(
      and(
        eq(sourceChunks.documentId, sourceId),
        eq(sourceChunks.workspaceId, workspaceId),
      ),
    )
    .orderBy(sourceChunks.chunkIndex)
    .limit(12);

  return { document, preview };
};

export const createSourceRecord = async (
  exec: DbExecutor,
  args: CreateSourceRecordArgs,
): Promise<SourceDocumentRow> => {
  if (args.chunks.length === 0) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "No usable text could be indexed from this source.",
    );
  }

  const [document] = await exec
    .insert(sourceDocuments)
    .values({
      workspaceId: args.workspaceId,
      title: args.title,
      fileName: args.fileName,
      mimeType: args.mimeType,
      sizeBytes: args.sizeBytes,
      subject: args.subject,
      grade: args.grade,
      pageCount: args.pageCount,
      charCount: args.charCount,
      chunkCount: args.chunks.length,
      status: "processing",
      createdBy: args.createdBy,
    })
    .returning();

  if (!document) {
    throw new AppError(500, "INTERNAL", "Could not create source");
  }

  const batchSize = 100;
  for (let index = 0; index < args.chunks.length; index += batchSize) {
    const batch = args.chunks.slice(index, index + batchSize);
    await exec.insert(sourceChunks).values(
      batch.map((chunk) => ({
        workspaceId: args.workspaceId,
        documentId: document.id,
        chunkIndex: chunk.chunkIndex,
        pageStart: chunk.pageStart,
        pageEnd: chunk.pageEnd,
        heading: chunk.heading,
        content: chunk.content,
        charCount: chunk.charCount,
      })),
    );
  }

  const [ready] = await exec
    .update(sourceDocuments)
    .set({
      status: "ready",
      pageCount: args.pageCount,
      charCount: args.charCount,
      chunkCount: args.chunks.length,
      updatedAt: new Date(),
    })
    .where(eq(sourceDocuments.id, document.id))
    .returning();

  return ready ?? document;
};

export const deleteSource = async (
  exec: DbExecutor,
  workspaceId: string,
  sourceId: string,
): Promise<boolean> => {
  const [deleted] = await exec
    .delete(sourceDocuments)
    .where(
      and(
        eq(sourceDocuments.id, sourceId),
        eq(sourceDocuments.workspaceId, workspaceId),
      ),
    )
    .returning({ id: sourceDocuments.id });

  return Boolean(deleted);
};

export const linkSourcesToPaper = async (
  exec: DbExecutor,
  workspaceId: string,
  paperId: string,
  sourceIds: string[],
): Promise<SourceDocumentRow[]> => {
  const unique = [...new Set(sourceIds)];
  if (unique.length === 0) return [];

  const documents = await exec
    .select()
    .from(sourceDocuments)
    .where(
      and(
        eq(sourceDocuments.workspaceId, workspaceId),
        inArray(sourceDocuments.id, unique),
        eq(sourceDocuments.status, "ready"),
      ),
    );

  if (documents.length !== unique.length) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "One or more selected sources are unavailable. Refresh and try again.",
    );
  }

  await exec.insert(assignmentSources).values(
    unique.map((documentId) => ({
      workspaceId,
      paperId,
      documentId,
    })),
  );

  return unique.map(
    (documentId) => documents.find((doc) => doc.id === documentId)!,
  );
};

export const getSourcesForPaper = async (
  exec: DbExecutor,
  workspaceId: string,
  paperId: string,
): Promise<SourceDocumentRow[]> => {
  const rows = await exec
    .select({ document: sourceDocuments })
    .from(assignmentSources)
    .innerJoin(
      sourceDocuments,
      eq(sourceDocuments.id, assignmentSources.documentId),
    )
    .where(
      and(
        eq(assignmentSources.workspaceId, workspaceId),
        eq(assignmentSources.paperId, paperId),
      ),
    )
    .orderBy(assignmentSources.createdAt);

  return rows.map((row) => row.document);
};
