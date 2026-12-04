import { z } from "zod";
import {
  getRunById,
  getRunEvents,
} from "@/server/db/runs";
import { withWorkspaceTx } from "@/server/db/workspace-tx";
import { createSseResponse } from "@/server/generation/sse";
import { requireAuth } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { jsonError, sleep } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const idSchema = z.string().uuid("Invalid run id");
const TERMINAL = new Set(["succeeded", "failed", "cancelled"]);

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const auth = await requireAuth(request);

    const { id } = await context.params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid run id");
    }

    const run = await withWorkspaceTx(auth.workspaceId, (tx) =>
      getRunById(tx, auth.workspaceId, parsedId.data),
    );

    if (!run) {
      throw new AppError(404, "NOT_FOUND", "Generation run not found");
    }

    const url = new URL(request.url);
    const headerId = request.headers.get("last-event-id");
    const rawAfter = Number(headerId ?? url.searchParams.get("after") ?? 0);
    let after = Number.isFinite(rawAfter) && rawAfter > 0 ? rawAfter : 0;

    const abort = request.signal;

    return createSseResponse(async (emit) => {
      await emit("snapshot", {
        runId: run.id,
        paperId: run.paperId,
        status: run.status,
        nextSection: run.nextSection,
        totalSections: run.totalSections,
        sections: run.sections ?? [],
        error: run.errorCode
          ? { code: run.errorCode, message: run.errorMessage ?? "" }
          : undefined,
      });

      let lastHeartbeat = Date.now();

      while (!abort.aborted) {
        const events = await withWorkspaceTx(auth.workspaceId, (tx) =>
          getRunEvents(tx, run.id, after),
        );

        for (const event of events) {
          after = event.seq;
          await emit(event.type, event.payload, event.seq);
        }

        const current = await withWorkspaceTx(auth.workspaceId, (tx) =>
          getRunById(tx, auth.workspaceId, run.id),
        );

        if (!current) {
          await emit("generation_error", {
            code: "NOT_FOUND",
            message: "Generation run no longer exists.",
            retryable: false,
          });
          return;
        }

        if (TERMINAL.has(current.status)) {
          await emit("end", { status: current.status });
          return;
        }

        if (Date.now() - lastHeartbeat > 15_000) {
          await emit("ping", { at: Date.now() });
          lastHeartbeat = Date.now();
        }

        await sleep(1_000);
      }
    });
  } catch (error) {
    return jsonError(error, request);
  }
}
