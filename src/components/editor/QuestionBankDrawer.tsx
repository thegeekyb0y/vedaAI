"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Library, LoaderCircle, Plus, Search, X } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/Button";
import { getQuestionBank } from "@/features/question-bank/api";
import { BLOOM_LEVELS } from "@/features/assignments/bloom";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { getApiErrorMessage } from "@/lib/api";
import type { ISection } from "@/types/assignment.types";
import type { QuestionBankItem } from "@/types/question-bank.types";

interface QuestionBankDrawerProps {
  open: boolean;
  onClose: () => void;
  sections: ISection[];
  onAdd: (item: QuestionBankItem, sectionIndex: number) => Promise<void>;
}

export const QuestionBankDrawer = ({
  open,
  onClose,
  sections,
  onAdd,
}: QuestionBankDrawerProps) => {
  const [query, setQuery] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [bloomLevel, setBloomLevel] = useState("");
  const [items, setItems] = useState<QuestionBankItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [targetSection, setTargetSection] = useState(0);
  const [addingId, setAddingId] = useState<string | null>(null);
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

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const rows = await getQuestionBank({
          q: query.trim() || undefined,
          difficulty: difficulty || undefined,
          bloomLevel: bloomLevel || undefined,
          limit: 50,
        });
        if (!cancelled) {
          setItems(rows);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(getApiErrorMessage(err, "Could not load question bank"));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, difficulty, bloomLevel]);

  const targetLabel = useMemo(
    () => sections[targetSection]?.title ?? "section",
    [sections, targetSection],
  );

  if (!open) return null;

  const handleAdd = async (item: QuestionBankItem) => {
    setAddingId(item._id);
    try {
      await onAdd(item, targetSection);
      toast.success("Question added to the paper");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not add the question"));
    } finally {
      setAddingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label="Question bank"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="ml-auto flex h-[100dvh] w-full max-w-[560px] flex-col bg-[#f4f1ea]"
      >
        <header className="shrink-0 border-b border-border bg-white/95 px-4 py-3 backdrop-blur">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
                Workspace library
              </p>
              <h2 className="text-[15px] font-semibold text-primary">
                Question bank
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close question bank"
              className="flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-surface-subtle hover:text-primary"
            >
              <X size={18} />
            </button>
          </div>

          <div className="mt-3 space-y-2">
            <label className="relative block">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search questions"
                placeholder="Search questions, topics, answers"
                className="h-11 w-full rounded-xl border border-border bg-white pl-9 pr-3 text-[13px] text-primary outline-none focus:border-primary"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={difficulty}
                onChange={(event) => setDifficulty(event.target.value)}
                aria-label="Filter by difficulty"
                className="h-11 rounded-xl border border-border bg-white px-3 text-[12px] text-primary outline-none focus:border-primary"
              >
                <option value="">All difficulties</option>
                {["Easy", "Moderate", "Challenging"].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              <select
                value={bloomLevel}
                onChange={(event) => setBloomLevel(event.target.value)}
                aria-label="Filter by Bloom level"
                className="h-11 rounded-xl border border-border bg-white px-3 text-[12px] text-primary outline-none focus:border-primary"
              >
                <option value="">All Bloom levels</option>
                {BLOOM_LEVELS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
            {sections.length > 0 && (
              <label className="block">
                <span className="text-[11px] font-semibold text-secondary">
                  Insert into
                </span>
                <select
                  value={targetSection}
                  onChange={(event) =>
                    setTargetSection(Number(event.target.value))
                  }
                  aria-label="Insert into section"
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-white px-3 text-[12px] text-primary outline-none focus:border-primary"
                >
                  {sections.map((section, index) => (
                    <option key={`${section.title}-${index}`} value={index}>
                      {section.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </header>

        <div
          className="flex-1 overflow-y-auto p-3 sm:p-4"
          tabIndex={0}
          role="region"
          aria-label="Saved questions"
        >
          {loading ? (
            <div className="flex min-h-[40vh] items-center justify-center">
              <LoaderCircle size={22} className="animate-spin text-secondary" />
            </div>
          ) : error ? (
            <p className="rounded-xl border border-rose-200 bg-white p-4 text-[12px] text-danger">
              {error}
            </p>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-white/70 p-8 text-center">
              <Library size={22} className="mx-auto text-muted" />
              <p className="mt-3 text-[14px] font-semibold text-primary">
                No saved questions yet
              </p>
              <p className="mt-1 text-[12px] leading-5 text-secondary">
                Use “Save to bank” on any question in the editor to build this
                workspace library.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {items.map((item) => (
                <li
                  key={item._id}
                  className="rounded-2xl border border-border bg-white p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-secondary">
                        {item.marks} marks
                      </span>
                      <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-secondary">
                        {item.difficulty}
                      </span>
                      <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-secondary">
                        {item.bloomLevel}
                      </span>
                    </div>
                    <span className="text-[10px] text-muted">
                      {item.subject}
                      {item.grade ? ` · ${item.grade}` : ""}
                    </span>
                  </div>

                  <p className="mt-2 whitespace-pre-wrap text-[12px] leading-6 text-primary">
                    {item.text}
                  </p>

                  <p className="mt-2 line-clamp-2 text-[11px] leading-5 text-secondary">
                    <span className="font-semibold">Answer:</span> {item.answer}
                  </p>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="truncate text-[10px] text-muted">
                      {item.topic || item.questionType}
                    </span>
                    <Button
                      size="sm"
                      iconLeft={
                        addingId === item._id ? (
                          <LoaderCircle size={14} className="animate-spin" />
                        ) : (
                          <Plus size={14} />
                        )
                      }
                      disabled={addingId !== null}
                      onClick={() => void handleAdd(item)}
                      className="h-11"
                    >
                      Add to {targetLabel}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
