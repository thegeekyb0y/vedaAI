import { apiFetch } from "@/lib/api";
import type {
  CreateSourcePayload,
  SourceDetail,
  SourceDocument,
} from "@/types/source.types";

export const listSources = async (query?: string): Promise<SourceDocument[]> => {
  const term = query?.trim();
  const path = term
    ? `/api/sources?q=${encodeURIComponent(term)}`
    : "/api/sources";
  return apiFetch<SourceDocument[]>(path);
};

export const getSource = (id: string): Promise<SourceDetail> =>
  apiFetch<SourceDetail>(`/api/sources/${id}`);

export const createSource = (
  payload: CreateSourcePayload,
): Promise<SourceDocument> =>
  apiFetch<SourceDocument>("/api/sources", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const deleteSource = (id: string): Promise<{ ok: boolean }> =>
  apiFetch<{ ok: boolean }>(`/api/sources/${id}`, { method: "DELETE" });
