"use client";

import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Eye,
  FileText,
  Library,
  Save,
  Settings2,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { QuestionCard } from "@/components/editor/QuestionCard";
import { BLOOM_TONE } from "@/features/assignments/bloom";
import type { IQuestion, ISection, PaperMeta } from "@/types/assignment.types";

interface PaperEditorProps {
  title: string;
  meta: PaperMeta | null;
  sections: ISection[];
  dirty: boolean;
  saving: boolean;
  regeneratingId: string | null;
  onChange: (sections: ISection[]) => void;
  onSave: () => Promise<boolean>;
  onDiscard: () => void;
  onPreview: () => void;
  onOpenBank: () => void;
  onRegenerateQuestion: (questionId: string, hint: string) => Promise<void>;
  onSaveToBank: (question: IQuestion, section: ISection) => Promise<void>;
}

const sectionTotal = (section: ISection) =>
  section.questions.reduce((sum, question) => sum + question.marks, 0);

export const PaperEditor = ({
  title,
  meta,
  sections,
  dirty,
  saving,
  regeneratingId,
  onChange,
  onSave,
  onDiscard,
  onPreview,
  onOpenBank,
  onRegenerateQuestion,
  onSaveToBank,
}: PaperEditorProps) => {
  const [mobileInspector, setMobileInspector] = useState(false);

  const totals = useMemo(
    () =>
      sections.reduce(
        (acc, section) => ({
          questions: acc.questions + section.questions.length,
          marks: acc.marks + sectionTotal(section),
        }),
        { questions: 0, marks: 0 },
      ),
    [sections],
  );

  const updateSection = (sectionIndex: number, patch: Partial<ISection>) =>
    onChange(
      sections.map((section, index) =>
        index === sectionIndex ? { ...section, ...patch } : section,
      ),
    );

  const updateQuestion = (
    sectionIndex: number,
    questionIndex: number,
    patch: Partial<IQuestion>,
  ) =>
    onChange(
      sections.map((section, index) => {
        if (index !== sectionIndex) return section;
        const questions = section.questions.map((question, qIndex) =>
          qIndex === questionIndex ? { ...question, ...patch } : question,
        );
        return { ...section, questions, totalMarks: questions.reduce((sum, question) => sum + question.marks, 0) };
      }),
    );

  const moveQuestion = (
    sectionIndex: number,
    questionIndex: number,
    direction: -1 | 1,
  ) => {
    const section = sections[sectionIndex];
    if (!section) return;
    const target = questionIndex + direction;
    if (target < 0 || target >= section.questions.length) return;

    const questions = [...section.questions];
    const [moved] = questions.splice(questionIndex, 1);
    if (!moved) return;
    questions.splice(target, 0, moved);

    updateSection(sectionIndex, {
      questions,
      totalMarks: questions.reduce((sum, question) => sum + question.marks, 0),
    });
  };

  const deleteQuestion = (sectionIndex: number, questionIndex: number) => {
    const section = sections[sectionIndex];
    if (!section || section.questions.length <= 1) return;
    const questions = section.questions.filter(
      (_, index) => index !== questionIndex,
    );
    updateSection(sectionIndex, {
      questions,
      totalMarks: questions.reduce((sum, question) => sum + question.marks, 0),
    });
  };

  const moveSection = (sectionIndex: number, direction: -1 | 1) => {
    const target = sectionIndex + direction;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    const [moved] = next.splice(sectionIndex, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    onChange(next);
  };

  const inspector = (
    <div className="space-y-4">
      <section className="rounded-2xl border border-border bg-white p-4">
        <h2 className="text-[13px] font-semibold text-primary">Paper details</h2>
        <dl className="mt-3 space-y-2 text-[12px]">
          <div className="flex justify-between gap-3">
            <dt className="text-secondary">School</dt>
            <dd className="truncate font-medium text-primary">
              {meta?.schoolName || "—"}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-secondary">Subject</dt>
            <dd className="truncate font-medium text-primary">
              {meta?.subject || "—"}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-secondary">Class</dt>
            <dd className="font-medium text-primary">{meta?.className || "—"}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-secondary">Duration</dt>
            <dd className="font-medium text-primary">
              {meta?.timeAllowed || "—"}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-secondary">Total marks</dt>
            <dd className="font-semibold text-primary">{totals.marks}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-secondary">Questions</dt>
            <dd className="font-semibold text-primary">{totals.questions}</dd>
          </div>
        </dl>

        {meta?.instructions && (
          <p className="mt-3 rounded-xl bg-surface-subtle p-2.5 text-[11px] leading-5 text-secondary">
            {meta.instructions}
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-white p-4">
        <h2 className="text-[13px] font-semibold text-primary">Sections</h2>
        <ul className="mt-3 space-y-1.5">
          {sections.map((section, index) => (
            <li key={`${section.title}-${index}`} className="flex items-center gap-2">
              <a
                href={`#section-${index}`}
                className="flex min-h-11 min-w-0 flex-1 items-center truncate rounded-lg px-2 text-[12px] font-medium text-secondary hover:bg-surface-subtle hover:text-primary"
              >
                {section.title}
              </a>
              <span className="text-[11px] text-muted">
                {section.questions.length}Q
              </span>
              <button
                type="button"
                onClick={() => moveSection(index, -1)}
                disabled={index === 0}
                aria-label={`Move ${section.title} up`}
                className="flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-surface-subtle disabled:opacity-30"
              >
                <ChevronUp size={14} />
              </button>
              <button
                type="button"
                onClick={() => moveSection(index, 1)}
                disabled={index === sections.length - 1}
                aria-label={`Move ${section.title} down`}
                className="flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-surface-subtle disabled:opacity-30"
              >
                <ChevronDown size={14} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-border bg-white p-4">
        <h2 className="text-[13px] font-semibold text-primary">
          Bloom&apos;s coverage
        </h2>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {(["Remember", "Understand", "Apply", "Analyze"] as const).map(
            (level) => {
              const count = sections.reduce(
                (sum, section) =>
                  sum +
                  section.questions.filter(
                    (question) => question.bloomLevel === level,
                  ).length,
                0,
              );
              return (
                <span
                  key={level}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${BLOOM_TONE[level]}`}
                >
                  {level} {count}
                </span>
              );
            },
          )}
        </div>
      </section>

      <Button
        variant="secondary"
        fullWidth
        iconLeft={<Library size={15} />}
        onClick={onOpenBank}
        className="h-11"
      >
        Insert from question bank
      </Button>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-4 pb-32 lg:pb-10">
      <header className="rounded-[24px] border border-border bg-white px-4 py-4 sm:px-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[18px] font-semibold text-primary sm:text-[20px]">
                {title}
              </h1>
              {dirty && (
                <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
                  Unsaved
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[12px] text-secondary">
              {sections.length} sections · {totals.questions} questions ·{" "}
              {totals.marks} marks
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              iconLeft={<Library size={15} />}
              onClick={onOpenBank}
              className="h-11"
            >
              <span className="hidden sm:inline">Question bank</span>
              <span className="sm:hidden">Bank</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              iconLeft={<Eye size={15} />}
              onClick={onPreview}
              className="h-11"
            >
              Preview
            </Button>
            {dirty && (
              <Button
                variant="ghost"
                size="sm"
                iconLeft={<Undo2 size={15} />}
                onClick={onDiscard}
                className="h-11"
              >
                <span className="hidden sm:inline">Discard</span>
              </Button>
            )}
            <Button
              size="sm"
              iconLeft={<Save size={15} />}
              loading={saving}
              disabled={!dirty}
              onClick={() => void onSave()}
              className="h-11"
            >
              Save changes
            </Button>
          </div>
        </div>
      </header>

      <button
        type="button"
        onClick={() => setMobileInspector((value) => !value)}
        className="flex h-11 w-full items-center justify-between rounded-2xl border border-border bg-white px-4 text-[13px] font-semibold text-primary lg:hidden"
        aria-expanded={mobileInspector}
      >
        <span className="flex items-center gap-2">
          <Settings2 size={15} />
          Paper settings &amp; sections
        </span>
        <ChevronDown
          size={16}
          className={`transition-transform ${mobileInspector ? "rotate-180" : ""}`}
        />
      </button>

      {mobileInspector && <div className="lg:hidden">{inspector}</div>}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          {sections.map((section, sectionIndex) => (
            <section
              key={`${section.title}-${sectionIndex}`}
              id={`section-${sectionIndex}`}
              className="min-w-0 scroll-mt-28 rounded-[24px] border border-border bg-surface-subtle/40 p-3 sm:p-4"
            >
              <div className="rounded-2xl bg-white px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
                      Section {String.fromCharCode(65 + sectionIndex)}
                    </p>
                    <input
                      value={section.title}
                      onChange={(event) =>
                        updateSection(sectionIndex, {
                          title: event.target.value,
                        })
                      }
                      className="mt-0.5 h-11 w-full rounded-lg border border-transparent bg-transparent px-0 text-[15px] font-semibold text-primary outline-none focus:border-border focus:px-2"
                      aria-label="Section title"
                    />
                    <input
                      value={section.instruction}
                      onChange={(event) =>
                        updateSection(sectionIndex, {
                          instruction: event.target.value,
                        })
                      }
                      className="mt-0.5 h-11 w-full rounded-lg border border-transparent bg-transparent px-0 text-[11px] text-secondary outline-none focus:border-border focus:px-2"
                      aria-label="Section instruction"
                      placeholder="Section instructions"
                    />
                    {section.sourceRefs?.length ? (
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {section.sourceRefs.map((ref, refIndex) => (
                          <span
                            key={`${ref.documentId}-${ref.pageStart}-${refIndex}`}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-medium text-emerald-800"
                            title={`Grounded in ${ref.documentTitle}`}
                          >
                            <FileText size={10} />
                            {ref.documentTitle} · p.{ref.pageStart}
                            {ref.pageEnd > ref.pageStart
                              ? `–${ref.pageEnd}`
                              : ""}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="mr-1 text-[11px] font-semibold text-secondary">
                      {section.questions.length}Q · {sectionTotal(section)}M
                    </span>
                    <button
                      type="button"
                      onClick={() => moveSection(sectionIndex, -1)}
                      disabled={sectionIndex === 0}
                      aria-label="Move section up"
                      className="flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-surface-subtle disabled:opacity-30"
                    >
                      <ChevronUp size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSection(sectionIndex, 1)}
                      disabled={sectionIndex === sections.length - 1}
                      aria-label="Move section down"
                      className="flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-surface-subtle disabled:opacity-30"
                    >
                      <ChevronDown size={16} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-3 space-y-3">
                {section.questions.map((question, questionIndex) => (
                  <QuestionCard
                    key={question.id}
                    question={question}
                    index={questionIndex}
                    total={section.questions.length}
                    regenerating={regeneratingId === question.id}
                    onUpdate={(patch) =>
                      updateQuestion(sectionIndex, questionIndex, patch)
                    }
                    onMove={(direction) =>
                      moveQuestion(sectionIndex, questionIndex, direction)
                    }
                    onDelete={() =>
                      deleteQuestion(sectionIndex, questionIndex)
                    }
                    onRegenerate={(hint) =>
                      onRegenerateQuestion(question.id, hint)
                    }
                    onSaveToBank={() => onSaveToBank(question, section)}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={onOpenBank}
                className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-white text-[12px] font-semibold text-secondary transition-colors hover:border-primary hover:text-primary"
              >
                <Library size={14} />
                Insert from question bank
              </button>
            </section>
          ))}
        </div>

        <aside className="hidden lg:sticky lg:top-24 lg:block">
          {inspector}
        </aside>
      </div>

      {dirty && (
        <div className="fixed bottom-[88px] left-3 right-3 z-30 lg:hidden">
          <Button
            fullWidth
            iconLeft={<Save size={16} />}
            loading={saving}
            onClick={() => void onSave()}
            className="h-12 shadow-[0_12px_30px_rgba(17,17,17,0.2)]"
          >
            Save changes
          </Button>
        </div>
      )}
    </div>
  );
};
