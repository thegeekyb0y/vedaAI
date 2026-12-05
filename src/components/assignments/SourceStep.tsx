"use client";

import { ArrowLeft, ArrowRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SourcePicker } from "@/components/sources/SourcePicker";
import type { SourceDocument } from "@/types/source.types";

interface SourceStepProps {
  sources: SourceDocument[];
  loading: boolean;
  selectedIds: string[];
  error?: string | null;
  busy: boolean;
  onToggle: (id: string) => void;
  onUploaded: (source: SourceDocument) => void;
  onBusyChange: (busy: boolean) => void;
  onNext: () => void;
  onBack: () => void;
}

export const SourceStep = ({
  sources,
  loading,
  selectedIds,
  error,
  busy,
  onToggle,
  onUploaded,
  onBusyChange,
  onNext,
  onBack,
}: SourceStepProps) => (
  <section className="rounded-[28px] border-2 border-white bg-white/50 p-5 sm:p-8">
    <div className="flex items-start gap-3">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#1d1d1d] text-white">
        <Sparkles size={18} />
      </div>
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
          Step 1 of 3
        </p>
        <h2 className="mt-1 text-[22px] font-semibold leading-tight text-primary">
          Add your source material
        </h2>
        <p className="mt-1 max-w-2xl text-[13px] leading-6 text-secondary">
          Choose the syllabus, textbook chapter, or notes this paper should be
          grounded in. Each section retrieves the most relevant passages.
        </p>
      </div>
    </div>

    <div className="mt-6">
      <SourcePicker
        sources={sources}
        loading={loading}
        selectedIds={selectedIds}
        error={error}
        onToggle={onToggle}
        onUploaded={onUploaded}
        onBusyChange={onBusyChange}
      />
    </div>

    <div className="mt-6 flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
      <Button
        variant="secondary"
        className="h-12 rounded-full px-6 text-[13px]"
        onClick={onBack}
        type="button"
      >
        <ArrowLeft size={15} className="mr-1.5" />
        Back to assignments
      </Button>
      <div className="flex flex-col items-stretch gap-2 sm:items-end">
        {selectedIds.length === 0 && !busy && (
          <p className="text-[11px] text-secondary">
            No sources selected — the paper will use general curriculum
            knowledge.
          </p>
        )}
        <Button
          className="h-12 rounded-full bg-[#1d1d1d] px-7 text-[13px] hover:bg-[#1d1d1d]"
          onClick={onNext}
          disabled={busy}
          type="button"
        >
          {busy ? "Indexing sources…" : "Continue to question plan"}
          <ArrowRight size={15} className="ml-1.5" />
        </Button>
      </div>
    </div>
  </section>
);
