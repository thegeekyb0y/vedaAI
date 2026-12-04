import "server-only";

export const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
} as const;

export const encodeSse = (
  event: string,
  payload: unknown,
  id?: number,
): string =>
  `${id !== undefined ? `id: ${id}\n` : ""}event: ${event}\ndata: ${JSON.stringify(
    payload,
  )}\n\n`;

export type SseEmit = (
  event: string,
  payload: unknown,
  id?: number,
) => Promise<void>;

/**
 * Wraps a producer in an SSE response. Enqueue failures (client disconnect)
 * are swallowed so the generation promise can finish and persist its result.
 */
export const createSseResponse = (
  producer: (emit: SseEmit) => Promise<void>,
): Response => {
  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit: SseEmit = async (event, payload, id) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(encodeSse(event, payload, id)));
        } catch {
          closed = true;
        }
      };

      try {
        await producer(emit);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unexpected stream error";
        await emit("generation_error", { code: "INTERNAL", message });
      } finally {
        if (!closed) {
          try {
            controller.close();
          } catch {
            // already closed by the consumer
          }
          closed = true;
        }
      }
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
};
