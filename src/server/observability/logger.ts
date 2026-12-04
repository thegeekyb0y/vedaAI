import "server-only";

type LogLevel = "info" | "warn" | "error";
type Fields = Record<string, unknown>;

const SENSITIVE_KEY =
  /secret|token|password|authorization|cookie|api[-_]?key|syllabus|prompt|raw|content/i;
const MAX_STRING_LENGTH = 600;

const redactValue = (
  value: unknown,
  key = "",
  depth = 0,
): unknown => {
  if (SENSITIVE_KEY.test(key)) return "[REDACTED]";
  if (depth > 4) return "[depth-limit]";

  if (typeof value === "string") {
    return value.length > MAX_STRING_LENGTH
      ? `${value.slice(0, MAX_STRING_LENGTH)}…`
      : value;
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message.slice(0, MAX_STRING_LENGTH),
    };
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, "", depth + 1));
  }

  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [field, fieldValue] of Object.entries(value)) {
      output[field] = redactValue(fieldValue, field, depth + 1);
    }
    return output;
  }

  return value;
};

/**
 * Structured, single-line JSON logs. Never log request bodies, prompts,
 * syllabus text, tokens, cookies, or provider payloads — keys matching
 * SENSITIVE_KEY are redacted even if a caller passes them by mistake.
 */
export const log = (
  level: LogLevel,
  event: string,
  fields: Fields = {},
): void => {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...(redactValue(fields) as Record<string, unknown>),
  };

  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
};

export const getRequestId = (request: Request): string =>
  request.headers.get("x-request-id")?.slice(0, 80) || "unknown";

export const safeErrorCode = (error: unknown): string => {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
  ) {
    return (error as { code: string }).code;
  }
  return "UNKNOWN";
};
