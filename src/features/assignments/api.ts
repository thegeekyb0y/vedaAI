import { ApiError, apiFetch } from "@/lib/api";
import { readSseStream, type SseMessage } from "@/lib/sse";
import type {
  Credits,
  IAssignment,
  IQuestionTypeInput,
  ISection,
  PaperMeta,
} from "@/types/assignment.types";

export interface CreateAssignmentPayload {
  title: string;
  dueDate: string;
  questionTypes: IQuestionTypeInput[];
  additionalInstructions?: string;
  syllabusText?: string;
  sourceIds?: string[];
  paperMeta?: PaperMeta;
  idempotencyKey?: string;
}

export const createAssignment = async (
  payload: CreateAssignmentPayload,
): Promise<IAssignment> =>
  apiFetch<IAssignment>("/api/assignments", {
    method: "POST",
    body: JSON.stringify({
      ...payload,
      idempotencyKey: payload.idempotencyKey ?? crypto.randomUUID(),
    }),
  });

export const getAssignments = async (): Promise<IAssignment[]> =>
  apiFetch<IAssignment[]>("/api/assignments");

export const getAssignmentById = async (id: string): Promise<IAssignment> =>
  apiFetch<IAssignment>(`/api/assignments/${id}`);

export const deleteAssignment = async (id: string): Promise<void> =>
  apiFetch<void>(`/api/assignments/${id}`, { method: "DELETE" });

export const regenerateAssignment = async (
  id: string,
): Promise<IAssignment> =>
  apiFetch<IAssignment>(`/api/assignments/${id}/regenerate`, {
    method: "POST",
    body: JSON.stringify({ idempotencyKey: crypto.randomUUID() }),
  });

export const getCredits = async (): Promise<Credits> =>
  apiFetch<Credits>("/api/credits");

export const savePaperContent = async (
  id: string,
  sections: ISection[],
  expectedVersion?: number,
): Promise<IAssignment> =>
  apiFetch<IAssignment>(`/api/assignments/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ sections, expectedVersion }),
  });

export const regenerateSingleQuestion = async (
  id: string,
  questionId: string,
  sections: ISection[],
  hint: string,
  expectedVersion?: number,
): Promise<IAssignment> =>
  apiFetch<IAssignment>(
    `/api/assignments/${id}/questions/${encodeURIComponent(questionId)}/regenerate`,
    {
      method: "POST",
      body: JSON.stringify({ sections, hint, expectedVersion }),
    },
  );

/**
 * Starts (or resumes) generation over a POST SSE stream. A 409 means another
 * request already holds a live lease; the caller should attach to
 * `/api/runs/:id/events` using the returned `runId`.
 */
export const startGenerationStream = async (args: {
  id: string;
  signal: AbortSignal;
  onEvent: (message: SseMessage) => void;
}): Promise<void> => {
  const response = await fetch(`/api/assignments/${args.id}/generate`, {
    method: "POST",
    signal: args.signal,
    headers: { Accept: "text/event-stream" },
  });

  if (!response.ok) {
    type GenerationErrorPayload = {
      error?: {
        code?: string;
        message?: string;
        runId?: string;
        retryable?: boolean;
      };
    };

    let payload: GenerationErrorPayload | null = null;
    try {
      payload = (await response.json()) as GenerationErrorPayload;
    } catch {
      payload = null;
    }

    throw new ApiError(
      payload?.error?.message ?? "Could not start generation",
      response.status,
      payload?.error?.code,
      payload?.error,
      payload?.error?.retryable,
    );
  }

  await readSseStream(response, args.onEvent);
};

export const openRunEvents = (runId: string): EventSource =>
  new EventSource(`/api/runs/${runId}/events`);
