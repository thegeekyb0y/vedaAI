import {
  createBlueprint,
  listBlueprints,
  toApiBlueprint,
} from "@/server/db/blueprints";
import { withWorkspaceTx } from "@/server/db/workspace-tx";
import { requireAuth } from "@/server/auth/context";
import { blueprintInputSchema } from "@/server/validation/blueprint";
import { AppError } from "@/server/errors";
import { jsonError, parseJsonBody } from "@/server/http";
import {
  applyRateLimitHeaders,
  enforceBlueprintRateLimit,
} from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const rows = await withWorkspaceTx(auth.workspaceId, (tx) =>
      listBlueprints(tx, auth.workspaceId),
    );
    return Response.json(rows.map(toApiBlueprint));
  } catch (error) {
    return jsonError(error, request);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);

    const limit = await enforceBlueprintRateLimit(auth.workspaceId);
    if (!limit.ok) return limit.response;

    const parsed = blueprintInputSchema.safeParse(
      await parseJsonBody(request),
    );
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid blueprint", {
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const created = await withWorkspaceTx(auth.workspaceId, (tx) =>
      createBlueprint(tx, {
        workspaceId: auth.workspaceId,
        userId: auth.userId,
        input: parsed.data,
      }),
    );

    return applyRateLimitHeaders(
      Response.json(toApiBlueprint(created), { status: 201 }),
      limit.headers,
    );
  } catch (error) {
    return jsonError(error, request);
  }
}
