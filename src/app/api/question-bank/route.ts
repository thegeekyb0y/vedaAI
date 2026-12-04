import {
  createBankQuestion,
  listQuestionBank,
  toApiBankQuestion,
} from "@/server/db/question-bank";
import { getPaperById } from "@/server/db/papers";
import { withWorkspaceTx } from "@/server/db/workspace-tx";
import { requireAuth } from "@/server/auth/context";
import {
  questionBankInputSchema,
  questionBankQuerySchema,
} from "@/server/validation/question-bank";
import { AppError } from "@/server/errors";
import { jsonError, parseJsonBody } from "@/server/http";
import {
  applyRateLimitHeaders,
  enforceBankWriteRateLimit,
} from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const url = new URL(request.url);

    const parsed = questionBankQuerySchema.safeParse({
      q: url.searchParams.get("q") ?? undefined,
      subject: url.searchParams.get("subject") ?? undefined,
      difficulty: url.searchParams.get("difficulty") ?? undefined,
      bloomLevel: url.searchParams.get("bloomLevel") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
      offset: url.searchParams.get("offset") ?? undefined,
    });

    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid search filters");
    }

    const rows = await withWorkspaceTx(auth.workspaceId, (tx) =>
      listQuestionBank(tx, auth.workspaceId, parsed.data),
    );

    return Response.json({
      items: rows.map(toApiBankQuestion),
      limit: parsed.data.limit,
      offset: parsed.data.offset,
    });
  } catch (error) {
    return jsonError(error, request);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);

    const limit = await enforceBankWriteRateLimit(auth.workspaceId);
    if (!limit.ok) return limit.response;

    const parsed = questionBankInputSchema.safeParse(
      await parseJsonBody(request),
    );
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid bank question", {
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const created = await withWorkspaceTx(auth.workspaceId, async (tx) => {
      if (parsed.data.sourcePaperId) {
        const paper = await getPaperById(
          tx,
          auth.workspaceId,
          parsed.data.sourcePaperId,
        );
        if (!paper) {
          throw new AppError(404, "NOT_FOUND", "Source paper not found");
        }
      }

      return createBankQuestion(tx, {
        workspaceId: auth.workspaceId,
        userId: auth.userId,
        input: parsed.data,
      });
    });

    return applyRateLimitHeaders(
      Response.json(toApiBankQuestion(created), { status: 201 }),
      limit.headers,
    );
  } catch (error) {
    return jsonError(error, request);
  }
}
