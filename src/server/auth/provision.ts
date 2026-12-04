import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import {
  memberships,
  organizations,
  sessions,
} from "@/server/db/schema";
import { ensureCreditAccount } from "@/server/db/credits";
import { setWorkspaceConfig } from "@/server/db/workspace-tx";

export interface AuthUserLike {
  id: string;
  name: string;
  email: string;
}

export interface SessionLike {
  user: { id: string; name: string; email: string };
  session: { id: string; activeOrganizationId?: string | null };
}

export const workspaceSlugBase = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "workspace";

/**
 * Creates the user's personal workspace, owner membership, and initial credit
 * account in one transaction. Idempotent under a per-user advisory lock so a
 * double signup hook / first request cannot create two workspaces.
 */
export const provisionPersonalWorkspace = async (
  user: AuthUserLike,
): Promise<string> => {
  const db = getDb();

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${user.id})::bigint)`,
    );

    const [existing] = await tx
      .select({ organizationId: memberships.organizationId })
      .from(memberships)
      .where(eq(memberships.userId, user.id))
      .orderBy(memberships.createdAt)
      .limit(1);

    if (existing) return existing.organizationId;

    const organizationId = randomUUID();
    const base = workspaceSlugBase(user.name || user.email.split("@")[0] || "");
    const slug = `${base}-${organizationId.slice(0, 8)}`;

    await tx.insert(organizations).values({
      id: organizationId,
      name: user.name ? `${user.name}'s Workspace` : "My Workspace",
      slug,
      createdAt: new Date(),
    });

    await tx.insert(memberships).values({
      id: randomUUID(),
      organizationId,
      userId: user.id,
      role: "owner",
      createdAt: new Date(),
    });

    // Credit tables are RLS-protected; scope the transaction before writing.
    await setWorkspaceConfig(tx, organizationId);
    await ensureCreditAccount(tx, organizationId);

    return organizationId;
  });
};

/**
 * Returns the session's active workspace, repairing it if the signup hook
 * failed or the user has no active organization yet.
 */
export const ensureActiveWorkspace = async (
  session: SessionLike,
): Promise<string> => {
  const db = getDb();
  const userId = session.user.id;
  const active = session.session.activeOrganizationId;

  if (active) {
    const [membership] = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(
        and(
          eq(memberships.organizationId, active),
          eq(memberships.userId, userId),
        ),
      )
      .limit(1);

    if (membership) return active;
  }

  const workspaceId = await provisionPersonalWorkspace(session.user);

  await db
    .update(sessions)
    .set({ activeOrganizationId: workspaceId, updatedAt: new Date() })
    .where(eq(sessions.id, session.session.id));

  return workspaceId;
};
