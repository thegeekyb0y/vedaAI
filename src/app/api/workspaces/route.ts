import { z } from "zod";
import { requireAuth } from "@/server/auth/context";
import {
  createWorkspaceForUser,
  listWorkspaces,
} from "@/server/db/workspaces";
import { AppError } from "@/server/errors";
import { jsonError, parseJsonBody } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createWorkspaceSchema = z
  .object({
    name: z.string().trim().min(1, "Workspace name is required").max(80),
  })
  .strict();

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const workspaces = await listWorkspaces(auth.userId);

    return Response.json({
      workspaces,
      activeWorkspaceId: auth.workspaceId,
    });
  } catch (error) {
    return jsonError(error, request);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);

    const parsed = createWorkspaceSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid workspace payload", {
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const workspace = await createWorkspaceForUser({
      userId: auth.userId,
      sessionId: auth.sessionId,
      name: parsed.data.name,
    });

    return Response.json({ workspace }, { status: 201 });
  } catch (error) {
    return jsonError(error, request);
  }
}
