import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { AppError } from "@/server/errors";
import { getEnv } from "@/lib/env";
import { log } from "@/server/observability/logger";
import type { DbExecutor } from "./client";
import { creditAccounts, creditLedger, type CreditLedgerRow } from "./schema";
import { withWorkspaceTx } from "./workspace-tx";

const grantKey = (workspaceId: string) => `grant:${workspaceId}`;

export const ensureCreditAccount = async (
  exec: DbExecutor,
  workspaceId: string,
) => {
  const env = getEnv();

  await exec
    .insert(creditAccounts)
    .values({
      workspaceId,
      balance: env.INITIAL_CREDITS,
      reserved: 0,
    })
    .onConflictDoNothing();

  if (env.INITIAL_CREDITS > 0) {
    await exec
      .insert(creditLedger)
      .values({
        workspaceId,
        delta: env.INITIAL_CREDITS,
        balanceAfter: env.INITIAL_CREDITS,
        kind: "grant",
        status: "completed",
        idempotencyKey: grantKey(workspaceId),
        memo: "Initial workspace credits",
      })
      .onConflictDoNothing();
  }

  const [account] = await exec
    .select()
    .from(creditAccounts)
    .where(eq(creditAccounts.workspaceId, workspaceId));

  if (!account) {
    throw new AppError(500, "INTERNAL", "Could not initialize credit account");
  }

  return account;
};

export interface ReserveArgs {
  amount: number;
  refId: string;
  idempotencyKey: string;
  memo?: string;
  requestId?: string;
}

/**
 * Atomically moves `amount` from balance to reserved. The ledger row is the
 * idempotency anchor: replaying the same key returns the same reservation.
 */
export const reserveCredits = async (
  exec: DbExecutor,
  workspaceId: string,
  args: ReserveArgs,
): Promise<CreditLedgerRow> => {
  const [existing] = await exec
    .select()
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.workspaceId, workspaceId),
        eq(creditLedger.idempotencyKey, args.idempotencyKey),
      ),
    );

  if (existing) {
    if (existing.status === "refunded") {
      throw new AppError(
        409,
        "CONFLICT",
        "This credit reservation was already refunded. Start a new run.",
      );
    }
    return existing;
  }

  await ensureCreditAccount(exec, workspaceId);

  const [account] = await exec
    .select()
    .from(creditAccounts)
    .where(eq(creditAccounts.workspaceId, workspaceId))
    .for("update");

  if (!account || account.balance < args.amount) {
    log("warn", "credit_insufficient", {
      requestId: args.requestId,
      workspaceId,
      required: args.amount,
      available: account?.balance ?? 0,
    });
    throw new AppError(
      402,
      "INSUFFICIENT_CREDITS",
      "Not enough generation credits. Add credits to continue.",
    );
  }

  const balanceAfter = account.balance - args.amount;

  await exec
    .update(creditAccounts)
    .set({
      balance: balanceAfter,
      reserved: account.reserved + args.amount,
      updatedAt: new Date(),
    })
    .where(eq(creditAccounts.workspaceId, workspaceId));

  const [ledger] = await exec
    .insert(creditLedger)
    .values({
      workspaceId,
      delta: -args.amount,
      balanceAfter,
      kind: "reservation",
      status: "pending",
      refType: "paper",
      refId: args.refId,
      idempotencyKey: args.idempotencyKey,
      memo: args.memo ?? "Reserved for paper generation",
    })
    .returning();

  if (!ledger) {
    throw new AppError(500, "INTERNAL", "Could not reserve credits");
  }

  log("info", "credit_reserved", {
    requestId: args.requestId,
    workspaceId,
    ledgerId: ledger.id,
    amount: args.amount,
    refId: args.refId,
  });

  return ledger;
};

/** Reservation succeeded: move it out of `reserved`, balance already debited. */
export const completeReservation = async (
  exec: DbExecutor,
  ledgerId: string,
  requestId?: string,
): Promise<void> => {
  const [ledger] = await exec
    .select()
    .from(creditLedger)
    .where(eq(creditLedger.id, ledgerId));

  if (!ledger || ledger.status !== "pending") return;

  const amount = Math.abs(ledger.delta);

  await exec
    .update(creditAccounts)
    .set({
      reserved: sql`greatest(${creditAccounts.reserved} - ${amount}, 0)`,
      updatedAt: new Date(),
    })
    .where(eq(creditAccounts.workspaceId, ledger.workspaceId));

  await exec
    .update(creditLedger)
    .set({ status: "completed" })
    .where(eq(creditLedger.id, ledgerId));

  log("info", "credit_completed", {
    requestId,
    workspaceId: ledger.workspaceId,
    ledgerId,
    amount,
  });
};

/** Generation failed or output was rejected: restore the reserved credits. */
export const refundReservation = async (
  exec: DbExecutor,
  ledgerId: string,
  requestId?: string,
): Promise<void> => {
  const [ledger] = await exec
    .select()
    .from(creditLedger)
    .where(eq(creditLedger.id, ledgerId));

  if (!ledger || ledger.status !== "pending") return;

  const amount = Math.abs(ledger.delta);

  await exec
    .update(creditAccounts)
    .set({
      balance: sql`${creditAccounts.balance} + ${amount}`,
      reserved: sql`greatest(${creditAccounts.reserved} - ${amount}, 0)`,
      updatedAt: new Date(),
    })
    .where(eq(creditAccounts.workspaceId, ledger.workspaceId));

  await exec
    .update(creditLedger)
    .set({ status: "refunded" })
    .where(eq(creditLedger.id, ledgerId));

  log("warn", "credit_refunded", {
    requestId,
    workspaceId: ledger.workspaceId,
    ledgerId,
    amount,
  });
};

export const getCreditBalance = async (workspaceId: string) =>
  withWorkspaceTx(workspaceId, (tx) => ensureCreditAccount(tx, workspaceId));
