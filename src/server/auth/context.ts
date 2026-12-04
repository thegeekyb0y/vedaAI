import "server-only";
import { and, eq } from "drizzle-orm";
import { getAuth } from "@/lib/auth";
import { getDb } from "@/server/db/client";
import { memberships } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import {
  ensureActiveWorkspace,
  type SessionLike,
} from "@/server/auth/provision";

export interface AuthContext {
  userId: string;
  workspaceId: string;
  role: string;
  sessionId: string;
  user: {
    id: string;
    name: string;
    email: string;
    image?: string | null;
  };
}

export const resolveAuthContext = async (
  headers: Headers,
): Promise<AuthContext> => {
  const session = await getAuth().api.getSession({ headers });

  if (!session) {
    throw new AppError(401, "UNAUTHORIZED", "Sign in is required.");
  }

  const sessionLike = session as unknown as SessionLike;
  const workspaceId = await ensureActiveWorkspace(sessionLike);

  const [membership] = await getDb()
    .select()
    .from(memberships)
    .where(
      and(
        eq(memberships.organizationId, workspaceId),
        eq(memberships.userId, session.user.id),
      ),
    )
    .limit(1);

  if (!membership) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have access to this workspace.",
    );
  }

  return {
    userId: session.user.id,
    workspaceId,
    role: membership.role,
    sessionId: sessionLike.session.id,
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      image: session.user.image,
    },
  };
};

export const requireAuth = (request: Request): Promise<AuthContext> =>
  resolveAuthContext(request.headers);

export const requireWorkspaceRole = (
  auth: AuthContext,
  roles: string[],
): void => {
  if (!roles.includes(auth.role)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Your role does not allow this action.",
    );
  }
};
