"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getAssignmentById,
  openRunEvents,
  regenerateAssignment,
  startGenerationStream,
} from "@/features/assignments/api";
import { isAssignmentActive } from "@/features/assignments/utils";
import { ApiError, getApiErrorMessage } from "@/lib/api";
import type { SseMessage } from "@/lib/sse";
import type { IAssignment, ISection } from "@/types/assignment.types";

interface StreamState {
  assignment: IAssignment | null;
  sections: ISection[];
  totalSections: number;
  activeSection: { index: number; title: string } | null;
  liveDraft: string;
  loading: boolean;
  streaming: boolean;
  error: string | null;
}

const initialState: StreamState = {
  assignment: null,
  sections: [],
  totalSections: 0,
  activeSection: null,
  liveDraft: "",
  loading: true,
  streaming: false,
  error: null,
};

const mergeSection = (
  sections: ISection[],
  index: number,
  section: ISection,
): ISection[] => {
  const next = [...sections];
  next[index] = section;
  return next.filter(Boolean);
};

const notifyCreditsChanged = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("credits:refresh"));
  }
};

export const useAssignmentStream = (assignmentId: string) => {
  const [state, setState] = useState<StreamState>(initialState);
  const abortRef = useRef<AbortController | null>(null);
  const eventsRef = useRef<EventSource | null>(null);
  const mountedRef = useRef(true);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    eventsRef.current?.close();
    eventsRef.current = null;
  }, []);

  const refresh = useCallback(async (): Promise<IAssignment | null> => {
    const data = await getAssignmentById(assignmentId);
    if (!mountedRef.current) return data;

    setState((previous) => ({
      ...previous,
      assignment: data,
      sections: data.result?.sections ?? previous.sections,
      totalSections:
        data.activeRun?.totalSections ||
        previous.totalSections ||
        data.questionTypes.length,
      streaming: isAssignmentActive(data.status),
      activeSection: isAssignmentActive(data.status)
        ? previous.activeSection
        : null,
      error: data.error?.message ?? null,
    }));

    return data;
  }, [assignmentId]);

  const handleEvent = useCallback(
    (message: SseMessage) => {
      const data = message.data as Record<string, unknown>;

      switch (message.event) {
        case "meta":
        case "snapshot": {
          const sections = data.sections as ISection[] | undefined;
          setState((previous) => ({
            ...previous,
            totalSections:
              (data.totalSections as number | undefined) ??
              previous.totalSections,
            sections: sections ?? previous.sections,
            streaming: true,
          }));
          break;
        }
        case "section_start": {
          setState((previous) => ({
            ...previous,
            activeSection: {
              index: Number(data.index ?? 0),
              title: String(data.title ?? ""),
            },
            liveDraft: "",
          }));
          break;
        }
        case "delta": {
          setState((previous) => ({
            ...previous,
            liveDraft: previous.liveDraft + String(data.text ?? ""),
          }));
          break;
        }
        case "section": {
          const index = Number(data.index ?? 0);
          const section = data.section as ISection | undefined;
          if (!section) break;
          setState((previous) => ({
            ...previous,
            sections: mergeSection(previous.sections, index, section),
            activeSection: null,
            liveDraft: "",
          }));
          break;
        }
        case "done": {
          eventsRef.current?.close();
          notifyCreditsChanged();
          void refresh();
          break;
        }
        case "end": {
          eventsRef.current?.close();
          notifyCreditsChanged();
          void refresh();
          break;
        }
        case "generation_error": {
          eventsRef.current?.close();
          notifyCreditsChanged();
          setState((previous) => ({
            ...previous,
            streaming: false,
            error: String(data.message ?? "Generation failed"),
          }));
          void refresh();
          break;
        }
        default:
          break;
      }
    },
    [refresh],
  );

  const attachRun = useCallback(
    (runId: string) => {
      eventsRef.current?.close();
      const source = openRunEvents(runId);
      eventsRef.current = source;

      const names = [
        "snapshot",
        "section_start",
        "section",
        "done",
        "generation_error",
        "end",
      ];

      for (const name of names) {
        source.addEventListener(name, (event) => {
          if (!(event instanceof MessageEvent)) return;
          let parsed: unknown;
          try {
            parsed = JSON.parse(event.data);
          } catch {
            return;
          }
          handleEvent({
            event: name,
            data: parsed,
            id: Number(event.lastEventId) || undefined,
          });
        });
      }

      source.onerror = () => {
        setState((previous) => ({ ...previous, streaming: false }));
      };
    },
    [handleEvent],
  );

  const start = useCallback(async () => {
    stop();
    const controller = new AbortController();
    abortRef.current = controller;

    setState((previous) => ({
      ...previous,
      streaming: true,
      error: null,
      liveDraft: "",
      activeSection: null,
    }));

    try {
      await startGenerationStream({
        id: assignmentId,
        signal: controller.signal,
        onEvent: handleEvent,
      });
    } catch (error) {
      if (controller.signal.aborted) return;

      if (error instanceof ApiError && error.status === 409) {
        const details = error.details as { runId?: string } | undefined;
        if (details?.runId) {
          attachRun(details.runId);
          setState((previous) => ({ ...previous, streaming: true }));
          return;
        }
      }

      setState((previous) => ({
        ...previous,
        streaming: false,
        error: getApiErrorMessage(error, "Generation failed"),
      }));
      void refresh();
    }
  }, [assignmentId, attachRun, handleEvent, refresh, stop]);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;

    const boot = async () => {
      try {
        const data = await getAssignmentById(assignmentId);
        if (cancelled) return;

        setState({
          assignment: data,
          sections: data.activeRun?.sections ?? data.result?.sections ?? [],
          totalSections:
            data.activeRun?.totalSections || data.questionTypes.length,
          activeSection: null,
          liveDraft: "",
          loading: false,
          streaming: isAssignmentActive(data.status),
          error: data.error?.message ?? null,
        });

        if (isAssignmentActive(data.status)) {
          await start();
        }
      } catch (error) {
        if (cancelled) return;
        setState((previous) => ({
          ...previous,
          loading: false,
          error: getApiErrorMessage(error, "Failed to load assignment"),
        }));
      }
    };

    void boot();

    return () => {
      cancelled = true;
      mountedRef.current = false;
      stop();
    };
  }, [assignmentId, start, stop]);

  const applyAssignment = useCallback((next: IAssignment) => {
    setState((previous) => ({
      ...previous,
      assignment: next,
      sections: next.result?.sections ?? previous.sections,
      totalSections:
        next.activeRun?.totalSections ||
        previous.totalSections ||
        next.questionTypes.length,
      streaming: isAssignmentActive(next.status),
      activeSection: isAssignmentActive(next.status)
        ? previous.activeSection
        : null,
      error: next.error?.message ?? null,
    }));
  }, []);

  const regenerate = useCallback(async () => {
    try {
      await regenerateAssignment(assignmentId);
      await start();
    } catch (error) {
      setState((previous) => ({
        ...previous,
        error: getApiErrorMessage(error, "Failed to regenerate assignment"),
      }));
    }
  }, [assignmentId, start]);

  return {
    ...state,
    refresh,
    applyAssignment,
    regenerate,
    retry: start,
  };
};
