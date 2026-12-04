import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "./client";
import {
  memberships,
  organizations,
  sessions,
} from "./schema";
import { ensureCreditAccount } from "./credits";
import { setWorkspaceConfig } from "./workspace-tx";
import { AppError } from "@/server/errors";
import { workspaceSlugBase } from "@/server/auth/provision";

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: string;
  createdAt: Date;
}

const MAX_OWNED_WORKSPACES = 5;

export const listWorkspaces = async (
  userId: string,
): Promise<WorkspaceSummary[]> =>
  getDb()
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      role: memberships.role,
      createdAt: organizations.createdAt,
    })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .where(eq(memberships.userId, userId))
    .orderBy(asc(organizations.createdAt));

export const getMembership = async (
  workspaceId: string,
  userId: string,
) => {
  const [membership] = await getDb()
    .select()
    .from(memberships)
    .where(
      and(
        eq(memberships.organizationId, workspaceId),
        eq(memberships.userId, userId),
      ),
    )
    .limit(1);
  return membership ?? null;
};

export const setActiveWorkspace = async (
  sessionId: string,
  workspaceId: string,
): Promise<void> => {
  await getDb()
    .update(sessions)
    .set({ activeOrganizationId: workspaceId, updatedAt: new Date() })
    .where(eq(sessions.id, sessionId));
};

export const createWorkspaceForUser = async (args: {
  userId: string;
  sessionId: string;
  name: string;
}): Promise<WorkspaceSummary> => {
  const db = getDb();

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${args.userId})::bigint)`,
    );

    const [owned] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, args.userId),
          eq(memberships.role, "owner"),
        ),
      );

    if ((owned?.count ?? 0) >= MAX_OWNED_WORKSPACES) {
      throw new AppError(
        403,
        "FORBIDDEN",
        `You can own at most ${MAX_OWNED_WORKSPACES} workspaces.`,
      );
    }

    const organizationId = randomUUID();
    const slug = `${workspaceSlugBase(args.name)}-${organizationId.slice(0, 8)}`;
    const now = new Date();

    await tx.insert(organizations).values({
      id: organizationId,
      name: args.name,
      slug,
      createdAt: now,
    });

    await tx.insert(memberships).values({
      id: randomUUID(),
      organizationId,
      userId: args.userId,
      role: "owner",
      createdAt: now,
    });

    await setWorkspaceConfig(tx, organizationId);
    await ensureCreditAccount(tx, organizationId);

    await tx
      .update(sessions)
      .set({ activeOrganizationId: organizationId, updatedAt: now })
      .where(eq(sessions.id, args.sessionId));

    return {
      id: organizationId,
      name: args.name,
      slug,
      role: "owner",
      createdAt: now,
    };
  });
};
