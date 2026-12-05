"use client";

import { useMemo, useState } from "react";
import { FileText, Search } from "lucide-react";
import { SourceUploader } from "./SourceUploader";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import type { SourceDocument } from "@/types/source.types";

interface SourcePickerProps {
  sources: SourceDocument[];
  loading: boolean;
  selectedIds: string[];
  error?: string | null;
  onToggle: (id: string) => void;
  onUploaded: (source: SourceDocument) => void;
  onBusyChange?: (busy: boolean) => void;
}

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));

export const SourcePicker = ({
  sources,
  loading,
  selectedIds,
  error,
  onToggle,
  onUploaded,
  onBusyChange,
}: SourcePickerProps) => {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return sources;
    return sources.filter((source) =>
      [source.title, source.fileName, source.subject, source.grade]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [sources, query]);

  const selected = sources.filter((source) =>
    selectedIds.includes(source.id),
  );
  const selectedPages = selected.reduce(
    (sum, source) => sum + source.pageCount,
    0,
  );
  const selectedChunks = selected.reduce(
    (sum, source) => sum + source.chunkCount,
    0,
  );

  return (
    <div className="space-y-4">
      <SourceUploader
        compact
        onUploaded={onUploaded}
        onBusyChange={onBusyChange}
      />

      <div className="relative">
        <Search
          size={16}
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search your sources"
          aria-label="Search sources"
          className="h-12 w-full rounded-2xl border border-border bg-white pl-11 pr-4 text-sm text-primary outline-none transition-colors focus:border-primary"
        />
      </div>

      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[12px] font-medium text-emerald-900">
          <span className="font-semibold">
            {selected.length} source{selected.length === 1 ? "" : "s"} selected
          </span>
          <span aria-hidden="true">·</span>
          <span>{selectedPages} pages</span>
          <span aria-hidden="true">·</span>
          <span>{selectedChunks} indexed passages</span>
        </div>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}

      {loading ? (
        <div className="flex min-h-32 items-center justify-center">
          <LoadingSpinner label="Loading sources" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-white px-5 py-8 text-center">
          <FileText size={22} className="mx-auto text-muted" />
          <p className="mt-3 text-[14px] font-semibold text-primary">
            {sources.length === 0 ? "No sources yet" : "No matching sources"}
          </p>
          <p className="mt-1 text-[12px] text-secondary">
            {sources.length === 0
              ? "Upload a syllabus, textbook chapter, or reference document above."
              : "Try a different search term."}
          </p>
        </div>
      ) : (
        <ul className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
          {filtered.map((source) => {
            const checked = selectedIds.includes(source.id);
            const unavailable = source.status !== "ready";

            return (
              <li key={source.id}>
                <label
                  className={`flex min-h-[64px] cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 transition-colors ${
                    checked
                      ? "border-primary bg-white shadow-sm"
                      : "border-border bg-white hover:border-border-strong"
                  } ${unavailable ? "cursor-not-allowed opacity-60" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={unavailable}
                    onChange={() => onToggle(source.id)}
                    className="mt-1 h-5 w-5 shrink-0 accent-[#111111]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[14px] font-semibold text-primary">
                        {source.title}
                      </span>
                      {source.subject && (
                        <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-secondary">
                          {source.subject}
                        </span>
                      )}
                      {source.grade && (
                        <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-secondary">
                          Class {source.grade}
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block truncate text-[11px] text-secondary">
                      {source.fileName} · {source.pageCount} pages ·{" "}
                      {source.chunkCount} passages · {formatDate(source.createdAt)}
                    </span>
                  </span>
                  <span
                    className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      source.status === "ready"
                        ? "bg-emerald-50 text-emerald-700"
                        : source.status === "failed"
                          ? "bg-rose-50 text-rose-700"
                          : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {source.status}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
