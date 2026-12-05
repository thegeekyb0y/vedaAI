"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { FileText, RefreshCcw } from "lucide-react";
import type { SourceDocument } from "@/types/source.types";
import { PaperDocument } from "@/components/paper/PaperDocument";
import { PaperWorkspace } from "@/components/editor/PaperWorkspace";
import { Button } from "@/components/ui/Button";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { isAssignmentActive } from "@/features/assignments/utils";
import { useAssignmentStream } from "@/hooks/useAssignmentStream";

const SourceBar = ({ sources }: { sources?: SourceDocument[] }) => {
  if (!sources?.length) return null;

  return (
    <section className="flex flex-wrap items-center gap-2 rounded-[20px] border border-emerald-200 bg-emerald-50 px-4 py-3 text-[11px] text-emerald-900">
      <FileText size={14} />
      <span className="font-semibold">Grounded in</span>
      {sources.map((source) => (
        <span
          key={source.id}
          className="rounded-full bg-white/80 px-2.5 py-1 font-medium"
        >
          {source.title} · {source.pageCount}p
        </span>
      ))}
    </section>
  );
};

export default function AssignmentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const assignmentId = params.id;

  const {
    assignment,
    sections: liveSections,
    totalSections,
    activeSection,
    liveDraft,
    loading,
    streaming,
    error,
    applyAssignment,
    refresh,
    regenerate,
  } = useAssignmentStream(assignmentId);

  const [regeneratingPaper, setRegeneratingPaper] = useState(false);

  const handleRegeneratePaper = async () => {
    if (
      !window.confirm(
        "Regenerate the entire paper? Your current version stays available until the new one passes validation.",
      )
    ) {
      return;
    }
    setRegeneratingPaper(true);
    try {
      await regenerate();
    } finally {
      setRegeneratingPaper(false);
    }
  };

  if (loading && !assignment) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <LoadingSpinner label="Loading assignment" size="lg" />
      </div>
    );
  }

  if (!assignment) {
    return (
      <section className="mx-auto max-w-3xl rounded-[28px] border border-rose-200 bg-white p-8 text-center">
        <h1 className="text-2xl font-semibold text-primary">
          Assignment not available
        </h1>
        <p className="mt-4 text-sm leading-7 text-secondary">
          {error ?? "We could not find the requested assignment."}
        </p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Button
            variant="secondary"
            onClick={() => router.push("/assignments")}
          >
            Back to Assignments
          </Button>
          <Button onClick={() => void refresh()}>Try Again</Button>
        </div>
      </section>
    );
  }

  const isActive = isAssignmentActive(assignment.status);
  const progress =
    totalSections > 0
      ? Math.min(
          100,
          Math.round((liveSections.length / totalSections) * 100),
        )
      : 0;

  if (isActive && !assignment.result) {
    return (
      <div className="mx-auto max-w-[1100px] space-y-4 pb-10">
        <section className="rounded-[24px] border border-border bg-white p-5">
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500" />
            <div>
              <h1 className="text-[16px] font-semibold text-primary">
                {activeSection
                  ? `Writing ${activeSection.title}`
                  : "Preparing your paper"}
              </h1>
              <p className="text-[12px] text-secondary">
                {liveSections.length} of {totalSections} sections validated ·
                streamed live
              </p>
            </div>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-border">
            <div
              className="h-full rounded-full bg-primary transition-all duration-500"
              style={{ width: `${progress}%` }}
              role="progressbar"
              aria-label="Paper generation progress"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            />
          </div>
        </section>

        <SourceBar sources={assignment.sources} />

        {liveDraft && (
          <section className="rounded-[24px] border border-white/10 bg-[#1f1f1f] p-4 text-white">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/65">
              Live tokens
            </p>
            <pre
              aria-live="polite"
              className="mt-2 h-32 overflow-hidden whitespace-pre-wrap break-words font-mono text-[10px] leading-5 text-white/65"
            >
              {liveDraft.slice(-900)}
            </pre>
          </section>
        )}

        {liveSections.length > 0 ? (
          <PaperDocument
            title={assignment.title}
            meta={assignment.paperMeta ?? null}
            sections={liveSections}
            variant="student"
          />
        ) : (
          <div className="space-y-3 rounded-[24px] border border-border bg-white p-6">
            {[0, 1, 2].map((index) => (
              <div
                key={index}
                className="h-24 animate-pulse rounded-2xl bg-surface-subtle"
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (isActive && assignment.result) {
    return (
      <div className="mx-auto max-w-[1100px] space-y-4 pb-10">
        <section className="rounded-[24px] border border-amber-200 bg-amber-50 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-500" />
            <p className="text-[13px] font-medium text-amber-900">
              Regenerating the paper. Your current version stays available and
              is only replaced after the new one passes validation.
            </p>
          </div>
        </section>
        <SourceBar sources={assignment.sources} />
        <PaperDocument
          title={assignment.title}
          meta={assignment.paperMeta ?? null}
          sections={assignment.result.sections}
          variant="student"
        />
      </div>
    );
  }

  if (!assignment.result) {
    return (
      <section className="mx-auto max-w-3xl rounded-[28px] border border-rose-200 bg-white p-8 text-center">
        <h2 className="text-2xl font-semibold text-primary">
          {assignment.status === "failed"
            ? "Generation failed"
            : "Paper not ready"}
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-secondary">
          {error ??
            assignment.error?.message ??
            "This paper has not been generated yet."}
        </p>
        <div className="mt-6">
          <Button
            iconLeft={<RefreshCcw size={15} />}
            loading={regeneratingPaper || streaming}
            onClick={() => void handleRegeneratePaper()}
          >
            Try Again
          </Button>
        </div>
      </section>
    );
  }

  return (
    <PaperWorkspace
      assignment={assignment}
      applyAssignment={applyAssignment}
      refresh={refresh}
    />
  );
}
