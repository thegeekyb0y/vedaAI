import { z } from "zod";
import { requireAuth } from "@/server/auth/context";
import {
  getMembership,
  setActiveWorkspace,
} from "@/server/db/workspaces";
import { AppError } from "@/server/errors";
import { jsonError, parseJsonBody } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const switchSchema = z
  .object({
    workspaceId: z.string().uuid("Invalid workspace id"),
  })
  .strict();

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);

    const parsed = switchSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid workspace payload");
    }

    const membership = await getMembership(parsed.data.workspaceId, auth.userId);
    if (!membership) {
      throw new AppError(404, "NOT_FOUND", "Workspace not found");
    }

    await setActiveWorkspace(auth.sessionId, parsed.data.workspaceId);

    return Response.json({
      ok: true,
      workspaceId: parsed.data.workspaceId,
      role: membership.role,
    });
  } catch (error) {
    return jsonError(error, request);
  }
}
