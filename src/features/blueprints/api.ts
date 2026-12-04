import { apiFetch } from "@/lib/api";
import type { Blueprint, BlueprintDraft } from "@/types/blueprint.types";

const toPayload = (draft: BlueprintDraft) => ({
  name: draft.name,
  schoolName: draft.schoolName,
  examTitle: draft.examTitle,
  subject: draft.subject,
  grade: draft.grade,
  durationMinutes: draft.durationMinutes,
  instructions: draft.instructions,
  sections: draft.sections.map((section) => ({
    title: section.title,
    questionType: section.questionType,
    questionCount: section.questionCount,
    marksPerQuestion: section.marksPerQuestion,
    bloom: section.bloom,
    instruction: section.instruction,
  })),
});

export const getBlueprints = async (): Promise<Blueprint[]> =>
  apiFetch<Blueprint[]>("/api/blueprints");

export const getBlueprint = async (id: string): Promise<Blueprint> =>
  apiFetch<Blueprint>(`/api/blueprints/${id}`);

export const createBlueprint = async (
  draft: BlueprintDraft,
): Promise<Blueprint> =>
  apiFetch<Blueprint>("/api/blueprints", {
    method: "POST",
    body: JSON.stringify(toPayload(draft)),
  });

export const updateBlueprint = async (
  id: string,
  draft: BlueprintDraft,
): Promise<Blueprint> =>
  apiFetch<Blueprint>(`/api/blueprints/${id}`, {
    method: "PATCH",
    body: JSON.stringify(toPayload(draft)),
  });

export const deleteBlueprint = async (id: string): Promise<void> =>
  apiFetch<void>(`/api/blueprints/${id}`, { method: "DELETE" });
