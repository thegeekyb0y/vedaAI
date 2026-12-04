import { getCreditBalance } from "@/server/db/credits";
import { requireAuth } from "@/server/auth/context";
import { jsonError } from "@/server/http";
import { getEnv } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const account = await getCreditBalance(auth.workspaceId);

    return Response.json({
      balance: account.balance,
      reserved: account.reserved,
      costPerGeneration: getEnv().CREDIT_COST,
      workspaceId: auth.workspaceId,
    });
  } catch (error) {
    return jsonError(error, request);
  }
}
