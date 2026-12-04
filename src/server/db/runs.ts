import "server-only";
import { and, asc, desc, eq, gt, lt, or, sql } from "drizzle-orm";
import { AppError } from "@/server/errors";
import type { DbExecutor } from "./client";
import {
  generationRuns,
  runEvents,
  type GenerationRunRow,
  type RunEventRow,
} from "./schema";
import type { StoredSection } from "./types";

/** Long enough to cover one section; refreshed after every persisted section. */
export const RUN_LEASE_MS = 180_000;

export const getRunById = async (
  exec: DbExecutor,
  workspaceId: string,
  runId: string,
): Promise<GenerationRunRow | null> => {
  const [row] = await exec
    .select()
    .from(generationRuns)
    .where(
      and(
        eq(generationRuns.id, runId),
        eq(generationRuns.workspaceId, workspaceId),
      ),
    );
  return row ?? null;
};

export const getActiveRunForPaper = async (
  exec: DbExecutor,
  workspaceId: string,
  paperId: string,
) => {
  const [row] = await exec
    .select()
    .from(generationRuns)
    .where(
      and(
        eq(generationRuns.paperId, paperId),
        eq(generationRuns.workspaceId, workspaceId),
        or(
          eq(generationRuns.status, "queued"),
          eq(generationRuns.status, "running"),
        ),
      ),
    )
    .orderBy(desc(generationRuns.createdAt))
    .limit(1);
  return row ?? null;
};

export interface CreateRunArgs {
  workspaceId: string;
  paperId: string;
  totalSections: number;
  idempotencyKey: string;
  creditLedgerId: string;
}

export const createRun = async (
  exec: DbExecutor,
  args: CreateRunArgs,
): Promise<GenerationRunRow> => {
  const [row] = await exec
    .insert(generationRuns)
    .values({
      workspaceId: args.workspaceId,
      paperId: args.paperId,
      totalSections: args.totalSections,
      idempotencyKey: args.idempotencyKey,
      creditLedgerId: args.creditLedgerId,
    })
    .returning();

  if (!row) {
    throw new AppError(500, "INTERNAL", "Could not create generation run");
  }
  return row;
};

/**
 * Single-statement compare-and-set. Exactly one caller can claim a queued run
 * or reclaim one whose lease expired. A live lease returns null.
 */
export const claimRun = async (
  exec: DbExecutor,
  workspaceId: string,
  runId: string,
  leaseToken: string,
): Promise<GenerationRunRow | null> => {
  const now = new Date();
  const [row] = await exec
    .update(generationRuns)
    .set({
      status: "running",
      leaseToken,
      leaseExpiresAt: new Date(now.getTime() + RUN_LEASE_MS),
      startedAt: sql`coalesce(${generationRuns.startedAt}, now())`,
      updatedAt: now,
    })
    .where(
      and(
        eq(generationRuns.id, runId),
        eq(generationRuns.workspaceId, workspaceId),
        or(
          eq(generationRuns.status, "queued"),
          and(
            eq(generationRuns.status, "running"),
            lt(generationRuns.leaseExpiresAt, now),
          ),
        ),
      ),
    )
    .returning();

  return row ?? null;
};

/** Persist a complete, validated section. Fenced by the lease token. */
export const persistSection = async (
  exec: DbExecutor,
  args: {
    runId: string;
    leaseToken: string;
    index: number;
    section: StoredSection;
  },
): Promise<GenerationRunRow> => {
  const [row] = await exec
    .update(generationRuns)
    .set({
      sections: sql`${generationRuns.sections} || ${JSON.stringify([
        args.section,
      ])}::jsonb`,
      nextSection: sql`greatest(${generationRuns.nextSection}, ${args.index + 1})`,
      leaseExpiresAt: new Date(Date.now() + RUN_LEASE_MS),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(generationRuns.id, args.runId),
        eq(generationRuns.leaseToken, args.leaseToken),
      ),
    )
    .returning();

  if (!row) {
    throw new AppError(
      409,
      "LEASE_LOST",
      "This generation run was taken over by another request.",
      { retryable: true },
    );
  }
  return row;
};

export const appendRunEvent = async (
  exec: DbExecutor,
  runId: string,
  type: string,
  payload: unknown,
): Promise<number> => {
  const [row] = await exec
    .update(generationRuns)
    .set({ eventSeq: sql`${generationRuns.eventSeq} + 1` })
    .where(eq(generationRuns.id, runId))
    .returning({ seq: generationRuns.eventSeq });

  if (!row) return 0;

  await exec.insert(runEvents).values({
    runId,
    seq: row.seq,
    type,
    payload,
  });

  return row.seq;
};

export const getRunEvents = async (
  exec: DbExecutor,
  runId: string,
  afterSeq: number,
): Promise<RunEventRow[]> =>
  exec
    .select()
    .from(runEvents)
    .where(and(eq(runEvents.runId, runId), gt(runEvents.seq, afterSeq)))
    .orderBy(asc(runEvents.seq))
    .limit(200);
