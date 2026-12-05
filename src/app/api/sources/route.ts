import { requireAuth } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { jsonError, parseJsonBody } from "@/server/http";
import { withWorkspaceTx } from "@/server/db/workspace-tx";
import {
  createSourceRecord,
  listSources,
  toApiSource,
} from "@/server/db/sources";
import {
  applyRateLimitHeaders,
  enforceSourceWriteRateLimit,
  getClientIp,
} from "@/server/rate-limit";
import { chunkPages } from "@/server/sources/chunk";
import {
  createSourceSchema,
  listSourcesQuerySchema,
} from "@/server/validation/source";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const url = new URL(request.url);

    const parsed = listSourcesQuerySchema.safeParse({
      q: url.searchParams.get("q") ?? undefined,
    });

    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid source search");
    }

    const rows = await withWorkspaceTx(auth.workspaceId, (tx) =>
      listSources(tx, auth.workspaceId, parsed.data.q),
    );

    return Response.json(rows.map(toApiSource));
  } catch (error) {
    return jsonError(error, request);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);

    const limit = await enforceSourceWriteRateLimit(
      auth.workspaceId,
      getClientIp(request),
    );
    if (!limit.ok) return limit.response;

    const parsed = createSourceSchema.safeParse(
      await parseJsonBody(request, 4_000_000),
    );

    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid source payload", {
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const input = parsed.data;
    const chunks = chunkPages(input.pages);
    const charCount = input.pages.reduce(
      (sum, page) => sum + page.text.length,
      0,
    );

    const row = await withWorkspaceTx(auth.workspaceId, (tx) =>
      createSourceRecord(tx, {
        workspaceId: auth.workspaceId,
        createdBy: auth.userId,
        title: input.title,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        subject: input.subject,
        grade: input.grade,
        pageCount: input.pages.length,
        charCount,
        chunks,
      }),
    );

    return applyRateLimitHeaders(
      Response.json(toApiSource(row), { status: 201 }),
      limit.headers,
    );
  } catch (error) {
    return jsonError(error, request);
  }
}
