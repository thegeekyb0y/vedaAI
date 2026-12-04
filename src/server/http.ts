import "server-only";
import { AppError, isAppError } from "./errors";
import { getRequestId, log } from "./observability/logger";

const DEFAULT_MAX_BODY_BYTES = 512 * 1024;
const BODY_TIMEOUT_MS = 15_000;

export const jsonError = (
  error: unknown,
  request?: Request,
): Response => {
  const requestId = request ? getRequestId(request) : undefined;
  const headers = requestId ? { "x-request-id": requestId } : undefined;

  if (isAppError(error)) {
    log("error", "api_error", {
      requestId,
      code: error.code,
      status: error.status,
      message: error.message,
      retryable: error.retryable,
      details: error.details,
    });

    return Response.json(
      {
        error: {
          code: error.code,
          message: error.message,
          retryable: error.retryable,
          details: error.details,
          requestId,
        },
      },
      { status: error.status, headers },
    );
  }

  log("error", "api_error", {
    requestId,
    code: "INTERNAL",
    status: 500,
    message:
      error instanceof Error ? error.message : "Unhandled server error",
  });

  return Response.json(
    {
      error: {
        code: "INTERNAL",
        message: "Internal server error",
        retryable: false,
        requestId,
      },
    },
    { status: 500, headers },
  );
};

const readWithDeadline = (
  reader: ReadableStreamDefaultReader<Uint8Array>,
  deadline: number,
): Promise<ReadableStreamReadResult<Uint8Array>> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new AppError(
            408,
            "REQUEST_TIMEOUT",
            "The request body took too long to read.",
          ),
        ),
      Math.max(1, deadline - Date.now()),
    );

    reader.read().then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

export const readJsonBody = async (
  request: Request,
  maxBytes = DEFAULT_MAX_BODY_BYTES,
): Promise<unknown> => {
  const declaredLength = Number(
    request.headers.get("content-length") ?? "0",
  );
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new AppError(
      413,
      "PAYLOAD_TOO_LARGE",
      `Request body exceeds ${Math.floor(maxBytes / 1024)} KB.`,
    );
  }

  if (!request.body) {
    return {};
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  const deadline = Date.now() + BODY_TIMEOUT_MS;
  let totalBytes = 0;
  let text = "";

  try {
    while (true) {
      const { done, value } = await readWithDeadline(reader, deadline);
      if (done) break;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new AppError(
          413,
          "PAYLOAD_TOO_LARGE",
          `Request body exceeds ${Math.floor(maxBytes / 1024)} KB.`,
        );
      }

      text += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  }

  text += decoder.decode();

  if (!text.trim()) return {};

  try {
    return JSON.parse(text);
  } catch {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid JSON body");
  }
};

export const parseJsonBody = async (
  request: Request,
  maxBytes = DEFAULT_MAX_BODY_BYTES,
): Promise<unknown> => readJsonBody(request, maxBytes);

export const isUniqueViolation = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  (error as { code?: unknown }).code === "23505";

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));
