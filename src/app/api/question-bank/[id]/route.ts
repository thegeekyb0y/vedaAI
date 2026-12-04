import { z } from "zod";
import { softDeleteBankQuestion } from "@/server/db/question-bank";
import { withWorkspaceTx } from "@/server/db/workspace-tx";
import { requireAuth } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { jsonError } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const idSchema = z.string().uuid("Invalid question id");

type Context = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, context: Context) {
  try {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid question id");
    }

    const deleted = await withWorkspaceTx(auth.workspaceId, (tx) =>
      softDeleteBankQuestion(tx, auth.workspaceId, parsedId.data),
    );

    if (!deleted) {
      throw new AppError(404, "NOT_FOUND", "Question not found");
    }

    return new Response(null, { status: 204 });
  } catch (error) {
    return jsonError(error, request);
  }
}
