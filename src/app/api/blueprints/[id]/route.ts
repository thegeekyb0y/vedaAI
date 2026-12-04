import { z } from "zod";
import {
  getBlueprintById,
  softDeleteBlueprint,
  toApiBlueprint,
  updateBlueprint,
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

const idSchema = z.string().uuid("Invalid blueprint id");

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid blueprint id");
    }

    const blueprint = await withWorkspaceTx(auth.workspaceId, (tx) =>
      getBlueprintById(tx, auth.workspaceId, parsedId.data),
    );

    if (!blueprint) {
      throw new AppError(404, "NOT_FOUND", "Blueprint not found");
    }

    return Response.json(toApiBlueprint(blueprint));
  } catch (error) {
    return jsonError(error, request);
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid blueprint id");
    }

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

    const updated = await withWorkspaceTx(auth.workspaceId, (tx) =>
      updateBlueprint(tx, {
        workspaceId: auth.workspaceId,
        blueprintId: parsedId.data,
        input: parsed.data,
      }),
    );

    if (!updated) {
      throw new AppError(404, "NOT_FOUND", "Blueprint not found");
    }

    return applyRateLimitHeaders(
      Response.json(toApiBlueprint(updated)),
      limit.headers,
    );
  } catch (error) {
    return jsonError(error, request);
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid blueprint id");
    }

    const deleted = await withWorkspaceTx(auth.workspaceId, (tx) =>
      softDeleteBlueprint(tx, auth.workspaceId, parsedId.data),
    );

    if (!deleted) {
      throw new AppError(404, "NOT_FOUND", "Blueprint not found");
    }

    return new Response(null, { status: 204 });
  } catch (error) {
    return jsonError(error, request);
  }
}
