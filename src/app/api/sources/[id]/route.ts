import { requireAuth } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { jsonError } from "@/server/http";
import { withWorkspaceTx } from "@/server/db/workspace-tx";
import {
  deleteSource,
  getSourceById,
  toApiSource,
} from "@/server/db/sources";
import {
  applyRateLimitHeaders,
  enforceSourceWriteRateLimit,
  getClientIp,
} from "@/server/rate-limit";
import { sourceIdSchema } from "@/server/validation/source";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const parsedId = sourceIdSchema.safeParse({ id });

    if (!parsedId.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid source id");
    }

    const result = await withWorkspaceTx(auth.workspaceId, (tx) =>
      getSourceById(tx, auth.workspaceId, parsedId.data.id),
    );

    if (!result) {
      throw new AppError(404, "NOT_FOUND", "Source not found");
    }

    return Response.json({
      ...toApiSource(result.document),
      preview: result.preview.map((chunk) => ({
        chunkIndex: chunk.chunkIndex,
        pageStart: chunk.pageStart,
        pageEnd: chunk.pageEnd,
        heading: chunk.heading,
        content: chunk.content,
      })),
    });
  } catch (error) {
    return jsonError(error, request);
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const auth = await requireAuth(request);

    const limit = await enforceSourceWriteRateLimit(
      auth.workspaceId,
      getClientIp(request),
    );
    if (!limit.ok) return limit.response;

    const { id } = await context.params;
    const parsedId = sourceIdSchema.safeParse({ id });

    if (!parsedId.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid source id");
    }

    const deleted = await withWorkspaceTx(auth.workspaceId, (tx) =>
      deleteSource(tx, auth.workspaceId, parsedId.data.id),
    );

    if (!deleted) {
      throw new AppError(404, "NOT_FOUND", "Source not found");
    }

    return applyRateLimitHeaders(
      Response.json({ ok: true }),
      limit.headers,
    );
  } catch (error) {
    return jsonError(error, request);
  }
}
