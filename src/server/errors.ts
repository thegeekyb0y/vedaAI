export type ErrorCode =
  | "VALIDATION_ERROR"
  | "PAYLOAD_TOO_LARGE"
  | "REQUEST_TIMEOUT"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RUN_ACTIVE"
  | "INSUFFICIENT_CREDITS"
  | "RATE_LIMITED"
  | "RATE_LIMIT_UNAVAILABLE"
  | "PROVIDER_ERROR"
  | "PROVIDER_TIMEOUT"
  | "PROVIDER_RATE_LIMITED"
  | "PROVIDER_QUOTA_EXHAUSTED"
  | "INVALID_JSON"
  | "SCHEMA_VALIDATION"
  | "TRUNCATED"
  | "LEASE_LOST"
  | "INTERNAL";

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly retryable: boolean;
  readonly details?: unknown;

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    options?: { retryable?: boolean; details?: unknown; cause?: unknown },
  ) {
    super(message, { cause: options?.cause });
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.retryable = options?.retryable ?? false;
    this.details = options?.details;
  }
}

export const isAppError = (error: unknown): error is AppError =>
  error instanceof AppError;

/** Map provider failures onto a stable, user-actionable taxonomy. */
export const classifyProviderError = (error: unknown): AppError => {
  if (isAppError(error)) return error;

  const status =
    typeof error === "object" && error !== null && "status" in error
      ? Number((error as { status?: unknown }).status)
      : undefined;

  if (status === 429) {
    return new AppError(
      429,
      "PROVIDER_RATE_LIMITED",
      "The AI provider is rate limiting requests. Please retry shortly.",
      { retryable: true, cause: error },
    );
  }
  if (status === 402 || status === 403) {
    return new AppError(
      402,
      "PROVIDER_QUOTA_EXHAUSTED",
      "The AI provider quota is exhausted. Add credits or try again later.",
      { cause: error },
    );
  }
  if (status && status >= 500) {
    return new AppError(
      502,
      "PROVIDER_ERROR",
      "The AI provider returned an error. Please retry.",
      { retryable: true, cause: error },
    );
  }
  if (
    error instanceof Error &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  ) {
    return new AppError(
      504,
      "PROVIDER_TIMEOUT",
      "Generation timed out. Please retry.",
      { retryable: true, cause: error },
    );
  }

  return new AppError(
    502,
    "PROVIDER_ERROR",
    "The AI provider request failed. Please retry.",
    { retryable: true, cause: error },
  );
};
