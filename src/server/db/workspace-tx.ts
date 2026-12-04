import "server-only";
import { sql } from "drizzle-orm";
import { getDb, type Tx } from "./client";

/**
 * RLS is enforced with `current_setting('app.workspace_id')`. The setting is
 * transaction-local so it can never leak to another request over a pooled
 * connection.
 */
export const setWorkspaceConfig = async (
  tx: Tx,
  workspaceId: string,
): Promise<void> => {
  await tx.execute(
    sql`select set_config('app.workspace_id', ${workspaceId}, true)`,
  );
};

export const withWorkspaceTx = async <T>(
  workspaceId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> => {
  return getDb().transaction(async (tx) => {
    await setWorkspaceConfig(tx, workspaceId);
    return fn(tx);
  });
};
