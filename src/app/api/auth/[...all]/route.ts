import { getAuth } from "@/lib/auth";
import { AppError } from "@/server/errors";
import { enforceAuthRateLimit } from "@/server/rate-limit";
import { jsonError } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handle = async (request: Request): Promise<Response> => {
  try {
    const limited = await enforceAuthRateLimit(request);
    if (limited) return limited;

    const declaredLength = Number(
      request.headers.get("content-length") ?? "0",
    );
    if (Number.isFinite(declaredLength) && declaredLength > 32 * 1024) {
      return jsonError(
        new AppError(
          413,
          "PAYLOAD_TOO_LARGE",
          "Authentication request body exceeds 32 KB.",
        ),
        request,
      );
    }

    return await getAuth().handler(request);
  } catch (error) {
    return jsonError(error, request);
  }
};

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
