import { z } from "zod";
import { getPaperById } from "@/server/db/papers";
import { withWorkspaceTx } from "@/server/db/workspace-tx";
import {
  renderPaperPdf,
  safePdfFilename,
} from "@/server/pdf/render-paper";
import { pdfQuerySchema } from "@/server/validation/assignment";
import { requireAuth } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { jsonError } from "@/server/http";
import {
  applyRateLimitHeaders,
  enforcePdfRateLimit,
  getClientIp,
} from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const idSchema = z.string().uuid("Invalid assignment id");

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const auth = await requireAuth(request);

    const { id } = await context.params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid assignment id");
    }

    const limit = await enforcePdfRateLimit(
      auth.workspaceId,
      getClientIp(request),
    );
    if (!limit.ok) return limit.response;

    const url = new URL(request.url);
    const parsedQuery = pdfQuerySchema.safeParse({
      variant: url.searchParams.get("variant") ?? "student",
    });
    if (!parsedQuery.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "variant must be `student` or `answer-key`",
      );
    }

    const full = await withWorkspaceTx(auth.workspaceId, (tx) =>
      getPaperById(tx, auth.workspaceId, parsedId.data),
    );

    if (!full?.version) {
      throw new AppError(
        404,
        "NOT_FOUND",
        "Assignment not found or not yet generated",
      );
    }

    const buffer = await renderPaperPdf({
      title: full.paper.title,
      paperMeta: full.paper.paperMeta,
      paper: full.version.content,
      variant: parsedQuery.data.variant,
    });

    const response = new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${safePdfFilename(
          full.paper.title,
          parsedQuery.data.variant,
        )}"`,
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "private, no-store, max-age=0",
      },
    });

    return applyRateLimitHeaders(response, limit.headers);
  } catch (error) {
    return jsonError(error, request);
  }
}
