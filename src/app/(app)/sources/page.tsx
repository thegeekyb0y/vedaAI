"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  ArrowRight,
  BookOpen,
  FileText,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { SourceUploader } from "@/components/sources/SourceUploader";
import {
  deleteSource,
  getSource,
  listSources,
} from "@/features/sources/api";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { getApiErrorMessage } from "@/lib/api";
import type { SourceDetail, SourceDocument } from "@/types/source.types";

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));

const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const StatusPill = ({ status }: { status: SourceDocument["status"] }) => (
  <span
    className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${
      status === "ready"
        ? "bg-emerald-50 text-emerald-700"
        : status === "failed"
          ? "bg-rose-50 text-rose-700"
          : "bg-amber-50 text-amber-700"
    }`}
  >
    {status}
  </span>
);

const SourceDetailDrawer = ({
  source,
  loading,
  onClose,
}: {
  source: SourceDetail | null;
  loading: boolean;
  onClose: () => void;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(Boolean(source) || loading, ref);

  useEffect(() => {
    if (!source && !loading) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [source, loading, onClose]);

  if (!source && !loading) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close source preview"
        className="absolute inset-0 bg-black/30 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Source preview"
        className="relative flex h-full w-full max-w-xl flex-col border-l border-border bg-white shadow-2xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
              Source preview
            </p>
            <h2 className="mt-1 truncate text-[18px] font-semibold text-primary">
              {source?.title ?? "Loading source"}
            </h2>
            {source && (
              <p className="mt-0.5 truncate text-[12px] text-secondary">
                {source.fileName}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close source preview"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary hover:bg-surface-subtle hover:text-primary"
          >
            <X size={18} />
          </button>
        </header>

        {loading || !source ? (
          <div className="flex flex-1 items-center justify-center">
            <LoadingSpinner label="Loading source" />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 border-b border-border px-5 py-4 sm:grid-cols-4">
              {[
                ["Pages", source.pageCount],
                ["Passages", source.chunkCount],
                ["Subject", source.subject || "—"],
                ["Class", source.grade || "—"],
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                    {label}
                  </p>
                  <p className="mt-1 text-[13px] font-semibold text-primary">
                    {value}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                Extracted text preview
              </p>
              <div className="mt-3 space-y-3">
                {source.preview.map((chunk) => (
                  <article
                    key={chunk.chunkIndex}
                    className="rounded-2xl border border-border bg-surface-raised p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold text-primary">
                        Page {chunk.pageStart}
                        {chunk.pageEnd > chunk.pageStart
                          ? `–${chunk.pageEnd}`
                          : ""}
                      </p>
                      <span className="text-[10px] font-medium uppercase tracking-wide text-muted">
                        Passage {chunk.chunkIndex + 1}
                      </span>
                    </div>
                    {chunk.heading && (
                      <p className="mt-1 text-[12px] font-medium text-secondary">
                        {chunk.heading}
                      </p>
                    )}
                    <p className="mt-2 whitespace-pre-wrap text-[12px] leading-6 text-primary">
                      {chunk.content}
                    </p>
                  </article>
                ))}
              </div>
            </div>

            <footer className="border-t border-border px-5 py-4">
              <Link
                href={`/assignments/create?source=${source.id}`}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#1d1d1d] text-[13px] font-semibold text-white transition-colors hover:bg-black"
              >
                Use this source in an assignment
                <ArrowRight size={15} />
              </Link>
            </footer>
          </>
        )}
      </div>
    </div>
  );
};

export default function SourcesPage() {
  const router = useRouter();
  const [sources, setSources] = useState<SourceDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<SourceDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    listSources()
      .then((rows) => {
        if (!cancelled) setSources(rows);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(getApiErrorMessage(loadError, "Could not load sources"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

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

  const totalPages = sources.reduce((sum, source) => sum + source.pageCount, 0);
  const totalPassages = sources.reduce(
    (sum, source) => sum + source.chunkCount,
    0,
  );

  const openSource = async (id: string) => {
    setDetailLoading(true);
    setSelected(null);
    try {
      setSelected(await getSource(id));
    } catch (openError) {
      toast.error(getApiErrorMessage(openError, "Could not load source"));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDelete = async (source: SourceDocument) => {
    if (
      !window.confirm(
        `Delete "${source.title}"? Assignments already generated keep their content, but future generations cannot use this source.`,
      )
    ) {
      return;
    }

    setDeletingId(source.id);
    try {
      await deleteSource(source.id);
      setSources((current) => current.filter((item) => item.id !== source.id));
      if (selected?.id === source.id) setSelected(null);
      toast.success("Source deleted");
    } catch (deleteError) {
      toast.error(getApiErrorMessage(deleteError, "Could not delete source"));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1320px] space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4 px-1">
        <div className="flex items-start gap-3">
          <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
          <div>
            <h1 className="text-xl font-semibold text-primary">Sources</h1>
            <p className="mt-0.5 max-w-2xl text-sm text-secondary">
              Upload syllabi, textbook chapters, and reference material. Papers
              retrieve the most relevant passages and show where they came from.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-white px-4 py-2.5 text-[12px] text-secondary">
          <BookOpen size={16} className="text-orange" />
          <span className="font-semibold text-primary">{sources.length}</span>{" "}
          sources
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-primary">{totalPages}</span> pages
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-primary">{totalPassages}</span>{" "}
          passages
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="rounded-[28px] border-2 border-white bg-white/50 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold text-primary">
                Your source library
              </h2>
              <p className="mt-0.5 text-[12px] text-secondary">
                Reuse these across any assignment in this workspace.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search
                size={15}
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search sources"
                aria-label="Search sources"
                className="h-11 w-full rounded-full border border-border bg-white pl-10 pr-4 text-[12px] text-primary outline-none focus:border-primary"
              />
            </div>
          </div>

          {error && (
            <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12px] text-rose-800">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex min-h-[280px] items-center justify-center">
              <LoadingSpinner label="Loading sources" size="lg" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-border bg-white px-5 py-12 text-center">
              <FileText size={26} className="mx-auto text-muted" />
              <p className="mt-3 text-[15px] font-semibold text-primary">
                {sources.length === 0
                  ? "No sources yet"
                  : "No matching sources"}
              </p>
              <p className="mx-auto mt-1 max-w-md text-[12px] leading-5 text-secondary">
                {sources.length === 0
                  ? "Upload a PDF, TXT, or Markdown file to start building your source library."
                  : "Try a different search term."}
              </p>
            </div>
          ) : (
            <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {filtered.map((source) => (
                <li key={source.id}>
                  <article className="flex h-full flex-col rounded-2xl border border-border bg-white p-4 transition-colors hover:border-border-strong">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-subtle">
                          <FileText size={18} className="text-primary" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="truncate text-[14px] font-semibold text-primary">
                            {source.title}
                          </h3>
                          <p className="mt-0.5 truncate text-[11px] text-secondary">
                            {source.fileName}
                          </p>
                        </div>
                      </div>
                      <StatusPill status={source.status} />
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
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
                      <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-secondary">
                        {source.pageCount} pages
                      </span>
                      <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-secondary">
                        {source.chunkCount} passages
                      </span>
                    </div>

                    <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                      <span className="text-[10px] text-muted">
                        {formatBytes(source.sizeBytes)} ·{" "}
                        {formatDate(source.createdAt)}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="h-11 px-4 text-[11px]"
                          onClick={() => void openSource(source.id)}
                        >
                          View
                        </Button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(source)}
                          disabled={deletingId === source.id}
                          aria-label={`Delete ${source.title}`}
                          className="flex h-11 w-11 items-center justify-center rounded-full text-danger transition-colors hover:bg-rose-50 disabled:opacity-40"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="space-y-4">
          <section className="rounded-[28px] border-2 border-white bg-white/50 p-5">
            <h2 className="text-[16px] font-semibold text-primary">
              Add a source
            </h2>
            <p className="mt-0.5 text-[12px] leading-5 text-secondary">
              Text is extracted in your browser. Only the extracted pages are
              indexed for retrieval.
            </p>
            <div className="mt-4">
              <SourceUploader
                onUploaded={(source) => {
                  setSources((current) => [source, ...current]);
                  toast.success("Source indexed");
                  router.refresh();
                }}
              />
            </div>
          </section>

          <section className="rounded-[28px] border border-border bg-[#f7f5f1] p-5">
            <h2 className="text-[13px] font-semibold text-primary">
              How sources are used
            </h2>
            <ul className="mt-3 space-y-2 text-[12px] leading-5 text-secondary">
              <li>Each section retrieves the most relevant passages.</li>
              <li>The editor shows the page references behind each section.</li>
              <li>Deleting a source never changes papers already generated.</li>
            </ul>
          </section>
        </aside>
      </div>

      <SourceDetailDrawer
        source={selected}
        loading={detailLoading}
        onClose={() => {
          setSelected(null);
          setDetailLoading(false);
        }}
      />
    </div>
  );
}
