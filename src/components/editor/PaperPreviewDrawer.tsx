"use client";

import { useEffect, useRef, useState } from "react";
import { Download, LoaderCircle, X } from "lucide-react";
import toast from "react-hot-toast";
import { PaperDocument, type PaperVariant } from "@/components/paper/PaperDocument";
import { Button } from "@/components/ui/Button";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import type { ISection, PaperMeta } from "@/types/assignment.types";

interface PaperPreviewDrawerProps {
  open: boolean;
  onClose: () => void;
  assignmentId: string;
  title: string;
  meta: PaperMeta | null;
  sections: ISection[];
  dirty: boolean;
  onSave: () => Promise<boolean>;
}

export const PaperPreviewDrawer = ({
  open,
  onClose,
  assignmentId,
  title,
  meta,
  sections,
  dirty,
  onSave,
}: PaperPreviewDrawerProps) => {
  const [variant, setVariant] = useState<PaperVariant>("student");
  const [downloading, setDownloading] = useState<PaperVariant | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useFocusTrap(open, panelRef);

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const download = async (target: PaperVariant) => {
    if (dirty) {
      const saved = await onSave();
      if (!saved) return;
    }

    setDownloading(target);
    try {
      const response = await fetch(
        `/api/assignments/${assignmentId}/pdf?variant=${target}`,
      );
      if (!response.ok) {
        throw new Error("The PDF is not ready yet. Please retry.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${title.replace(/[^a-z0-9]+/gi, "-").slice(0, 60) || "paper"}-${target}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      toast.success(
        target === "student"
          ? "Student PDF downloaded"
          : "Answer key downloaded",
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not download the PDF",
      );
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label="Paper preview"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="ml-auto flex h-[100dvh] w-full max-w-[940px] flex-col bg-[#f4f1ea]"
      >
        <header className="shrink-0 border-b border-border bg-white/95 px-3 py-3 backdrop-blur sm:px-5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
                Print preview
              </p>
              <h2 className="truncate text-[15px] font-semibold text-primary">
                {title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-surface-subtle hover:text-primary"
            >
              <X size={18} />
            </button>
          </div>

          <div
            className="mt-3 grid grid-cols-2 gap-1 rounded-full bg-surface-subtle p-1"
            role="tablist"
            aria-label="PDF variant"
          >
            {(
              [
                ["student", "Student paper"],
                ["answer-key", "Answer key"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={variant === value}
                onClick={() => setVariant(value)}
                className={`h-11 rounded-full text-[12px] font-semibold transition-colors ${
                  variant === value
                    ? "bg-white text-primary shadow-sm"
                    : "text-secondary hover:text-primary"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </header>

        <div
          className="flex-1 overflow-y-auto px-2 py-3 sm:px-5 sm:py-5"
          tabIndex={0}
          role="region"
          aria-label="Paper preview"
        >
          <PaperDocument
            title={title}
            meta={meta}
            sections={sections}
            variant={variant}
          />
        </div>

        <footer className="shrink-0 border-t border-border bg-white px-3 py-3 sm:px-5">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              fullWidth
              iconLeft={
                downloading === "student" ? (
                  <LoaderCircle size={16} className="animate-spin" />
                ) : (
                  <Download size={16} />
                )
              }
              disabled={downloading !== null}
              onClick={() => void download("student")}
              className="h-11"
            >
              Download student PDF
            </Button>
            <Button
              fullWidth
              variant="secondary"
              iconLeft={
                downloading === "answer-key" ? (
                  <LoaderCircle size={16} className="animate-spin" />
                ) : (
                  <Download size={16} />
                )
              }
              disabled={downloading !== null}
              onClick={() => void download("answer-key")}
              className="h-11"
            >
              Download answer key
            </Button>
          </div>
          {dirty && (
            <p className="mt-2 text-center text-[11px] text-amber-800">
              Unsaved edits are saved automatically before exporting.
            </p>
          )}
        </footer>
      </div>
    </div>
  );
};
