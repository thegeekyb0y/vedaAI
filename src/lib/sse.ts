export interface SseMessage {
  event: string;
  data: unknown;
  id?: number;
}

/**
 * Minimal SSE reader for `fetch`-based POST streams. `EventSource` cannot send
 * a POST, so the generate route is consumed here while GET resume uses the
 * native EventSource.
 */
export const readSseStream = async (
  response: Response,
  onMessage: (message: SseMessage) => void,
): Promise<void> => {
  if (!response.body) {
    throw new Error("Streaming is not supported in this browser");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const raw = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf("\n\n");

      if (raw.startsWith(":")) continue;

      let event = "message";
      let data = "";
      let id: number | undefined;

      for (const line of raw.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
        else if (line.startsWith("id:")) {
          const parsed = Number(line.slice(3).trim());
          if (Number.isFinite(parsed)) id = parsed;
        }
      }

      if (!data) continue;

      let parsed: unknown = data;
      try {
        parsed = JSON.parse(data);
      } catch {
        // keep raw text
      }

      onMessage({ event, data: parsed, id });
    }
  }
};
