"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/Button";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import {
  createBlueprint,
  deleteBlueprint,
  getBlueprint,
  updateBlueprint,
} from "@/features/blueprints/api";
import { BLUEPRINT_TEMPLATES } from "@/features/blueprints/templates";
import { QUESTION_TYPE_OPTIONS } from "@/features/assignments/constants";
import { getApiErrorMessage } from "@/lib/api";
import { EMPTY_BLOOM } from "@/types/assignment.types";
import type {
  BlueprintDraft,
  BlueprintSection,
  BlueprintTemplate,
} from "@/types/blueprint.types";

const inputClass =
  "h-11 w-full rounded-2xl border border-border bg-white px-4 text-sm text-primary outline-none transition-colors focus:border-primary";

const BLOOM_KEYS = [
  ["remember", "Remember"],
  ["understand", "Understand"],
  ["apply", "Apply"],
  ["analyze", "Analyze"],
] as const;

const blankSection = (index: number): BlueprintSection => ({
  title: `Section ${String.fromCharCode(65 + index)}`,
  questionType: QUESTION_TYPE_OPTIONS[0],
  questionCount: 5,
  marksPerQuestion: 2,
  bloom: { ...EMPTY_BLOOM },
  instruction: "",
});

const blankDraft = (): BlueprintDraft => ({
  name: "",
  schoolName: "",
  examTitle: "",
  subject: "",
  grade: "",
  durationMinutes: 60,
  instructions:
    "All questions are compulsory unless stated otherwise. Marks are indicated against each question.",
  sections: [blankSection(0)],
});

const fromTemplate = (template: BlueprintTemplate): BlueprintDraft => ({
  name: template.name,
  schoolName: template.schoolName,
  examTitle: template.examTitle,
  subject: template.subject,
  grade: template.grade,
  durationMinutes: template.durationMinutes,
  instructions: template.instructions,
  sections: template.sections.map((section) => ({
    ...section,
    bloom: { ...section.bloom },
  })),
});

const Field = ({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) => (
  <label className="block min-w-0 space-y-1.5">
    <span className="text-[13px] font-semibold text-primary">{label}</span>
    {children}
    {hint && <span className="block text-[11px] leading-5 text-muted">{hint}</span>}
  </label>
);

const bloomTotal = (bloom: BlueprintSection["bloom"]) =>
  bloom.remember + bloom.understand + bloom.apply + bloom.analyze;

const sectionMarks = (section: BlueprintSection) =>
  section.questionCount * section.marksPerQuestion;

export const BlueprintBuilder = ({
  blueprintId,
  templateKey,
}: {
  blueprintId?: string;
  templateKey?: string;
}) => {
  const router = useRouter();
  const initialTemplate = templateKey
    ? BLUEPRINT_TEMPLATES.find((template) => template.key === templateKey)
    : undefined;

  const [draft, setDraft] = useState<BlueprintDraft | null>(
    blueprintId ? null : initialTemplate ? fromTemplate(initialTemplate) : blankDraft(),
  );
  const [loading, setLoading] = useState(Boolean(blueprintId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!blueprintId) return;
    let cancelled = false;

    getBlueprint(blueprintId)
      .then((blueprint) => {
        if (cancelled) return;
        setDraft({
          name: blueprint.name,
          schoolName: blueprint.schoolName,
          examTitle: blueprint.examTitle,
          subject: blueprint.subject,
          grade: blueprint.grade,
          durationMinutes: blueprint.durationMinutes,
          instructions: blueprint.instructions,
          sections: blueprint.sections.map((section) => ({
            title: section.title,
            questionType: section.questionType,
            questionCount: section.questionCount,
            marksPerQuestion: section.marksPerQuestion,
            bloom: { ...section.bloom },
            instruction: section.instruction,
          })),
        });
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(getApiErrorMessage(err, "Could not load blueprint"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [blueprintId]);

  const totals = useMemo(() => {
    if (!draft) return { questions: 0, marks: 0 };
    return draft.sections.reduce(
      (acc, section) => ({
        questions: acc.questions + section.questionCount,
        marks: acc.marks + sectionMarks(section),
      }),
      { questions: 0, marks: 0 },
    );
  }, [draft]);

  const sectionIssues = useMemo(() => {
    if (!draft) return [];
    return draft.sections.map((section) => {
      const issues: string[] = [];
      if (!section.title.trim()) issues.push("Section title is required");
      if (section.questionCount < 1) issues.push("Add at least one question");
      if (section.marksPerQuestion < 1) issues.push("Marks must be at least 1");
      if (bloomTotal(section.bloom) !== 100) issues.push("Bloom's must total 100%");
      return issues;
    });
  }, [draft]);

  const valid =
    Boolean(draft) &&
    Boolean(draft?.name.trim()) &&
    (draft?.sections.length ?? 0) > 0 &&
    totals.questions > 0 &&
    totals.marks > 0 &&
    totals.marks <= 500 &&
    sectionIssues.every((issues) => issues.length === 0);

  const update = (patch: Partial<BlueprintDraft>) =>
    setDraft((previous) => (previous ? { ...previous, ...patch } : previous));

  const updateSection = (index: number, patch: Partial<BlueprintSection>) =>
    setDraft((previous) => {
      if (!previous) return previous;
      const sections = previous.sections.map((section, sectionIndex) =>
        sectionIndex === index ? { ...section, ...patch } : section,
      );
      return { ...previous, sections };
    });

  const addSection = () =>
    setDraft((previous) =>
      previous
        ? { ...previous, sections: [...previous.sections, blankSection(previous.sections.length)] }
        : previous,
    );

  const removeSection = (index: number) =>
    setDraft((previous) =>
      previous && previous.sections.length > 1
        ? {
            ...previous,
            sections: previous.sections.filter((_, sectionIndex) => sectionIndex !== index),
          }
        : previous,
    );

  const moveSection = (index: number, direction: -1 | 1) =>
    setDraft((previous) => {
      if (!previous) return previous;
      const target = index + direction;
      if (target < 0 || target >= previous.sections.length) return previous;
      const sections = [...previous.sections];
      const [moved] = sections.splice(index, 1);
      if (!moved) return previous;
      sections.splice(target, 0, moved);
      return { ...previous, sections };
    });

  const applyTemplate = (template: BlueprintTemplate) => {
    if (
      draft &&
      (draft.name || totals.questions > 0) &&
      !window.confirm("Replace the current draft with this template?")
    ) {
      return;
    }
    setDraft(fromTemplate(template));
    toast.success(`${template.name} applied`);
  };

  const handleSave = async () => {
    if (!draft) return;
    if (!valid) {
      toast.error("Fix the highlighted fields before saving");
      return;
    }

    setSaving(true);
    try {
      if (blueprintId) {
        await updateBlueprint(blueprintId, draft);
      } else {
        await createBlueprint(draft);
      }
      toast.success("Blueprint saved");
      router.push("/blueprints");
      router.refresh();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not save blueprint"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!blueprintId) return;
    if (!window.confirm("Delete this blueprint? This cannot be undone.")) return;

    try {
      await deleteBlueprint(blueprintId);
      toast.success("Blueprint deleted");
      router.push("/blueprints");
      router.refresh();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not delete blueprint"));
    }
  };

  if (loading || !draft) {
    if (error) {
      return (
        <div className="rounded-[28px] border border-rose-200 bg-white p-8 text-center">
          <p className="text-sm text-danger">{error}</p>
          <Button className="mt-4" onClick={() => router.push("/blueprints")}>
            Back to Blueprints
          </Button>
        </div>
      );
    }
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <LoadingSpinner label="Loading blueprint" size="lg" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1320px] space-y-5 pb-28 lg:pb-10">
      <header className="flex flex-col gap-4 rounded-[28px] bg-white px-5 py-4 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => router.push("/blueprints")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary transition-colors hover:bg-surface-subtle hover:text-primary"
            aria-label="Back to blueprints"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-[20px] font-semibold text-primary">
              {blueprintId ? "Edit blueprint" : "New blueprint"}
            </h1>
            <p className="text-[13px] text-secondary">
              {totals.questions} questions · {totals.marks} marks
            </p>
          </div>
        </div>
        <Button
          iconLeft={<Save size={16} />}
          loading={saving}
          disabled={!valid}
          onClick={() => void handleSave()}
          className="h-11 min-w-[140px]"
        >
          Save blueprint
        </Button>
      </header>

      {!blueprintId && (
        <section className="rounded-[28px] border border-border bg-white p-5">
          <h2 className="text-[15px] font-semibold text-primary">
            Start from a template
          </h2>
          <p className="mt-1 text-[13px] text-secondary">
            Apply a ready-made structure, then tailor the sections.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            {BLUEPRINT_TEMPLATES.map((template) => {
              const templateTotals = template.sections.reduce(
                (acc, section) => ({
                  questions: acc.questions + section.questionCount,
                  marks: acc.marks + sectionMarks(section),
                }),
                { questions: 0, marks: 0 },
              );
              return (
                <button
                  key={template.key}
                  type="button"
                  onClick={() => applyTemplate(template)}
                  className="rounded-2xl border border-border bg-surface-subtle/60 p-4 text-left transition-colors hover:border-primary hover:bg-white"
                >
                  <p className="text-[14px] font-semibold text-primary">
                    {template.name}
                  </p>
                  <p className="mt-1 line-clamp-2 text-[12px] leading-5 text-secondary">
                    {template.description}
                  </p>
                  <p className="mt-3 text-[11px] font-medium uppercase tracking-wide text-muted">
                    {template.level} · {templateTotals.questions} Q /{" "}
                    {templateTotals.marks} marks
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          <section className="rounded-[28px] border border-border bg-white p-5 sm:p-6">
            <h2 className="text-[16px] font-semibold text-primary">
              Exam details
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Blueprint name">
                <input
                  value={draft.name}
                  onChange={(event) => update({ name: event.target.value })}
                  placeholder="e.g. Grade 10 Biology — Term 1"
                  className={inputClass}
                />
              </Field>
              <Field label="Institution / School">
                <input
                  value={draft.schoolName}
                  onChange={(event) => update({ schoolName: event.target.value })}
                  placeholder="e.g. Delhi Public School"
                  className={inputClass}
                />
              </Field>
              <Field label="Exam title">
                <input
                  value={draft.examTitle}
                  onChange={(event) => update({ examTitle: event.target.value })}
                  placeholder="e.g. Mid-Term Examination"
                  className={inputClass}
                />
              </Field>
              <Field label="Subject">
                <input
                  value={draft.subject}
                  onChange={(event) => update({ subject: event.target.value })}
                  placeholder="e.g. Biology"
                  className={inputClass}
                />
              </Field>
              <Field label="Grade / Course">
                <input
                  value={draft.grade}
                  onChange={(event) => update({ grade: event.target.value })}
                  placeholder="e.g. Grade 10"
                  className={inputClass}
                />
              </Field>
              <Field label="Duration (minutes)">
                <input
                  type="number"
                  min={5}
                  max={600}
                  value={draft.durationMinutes}
                  onChange={(event) =>
                    update({ durationMinutes: Number(event.target.value) || 5 })
                  }
                  className={inputClass}
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="General instructions">
                  <textarea
                    value={draft.instructions}
                    onChange={(event) => update({ instructions: event.target.value })}
                    rows={3}
                    className="w-full resize-none rounded-2xl border border-border bg-white px-4 py-3 text-sm leading-6 text-primary outline-none transition-colors focus:border-primary"
                  />
                </Field>
              </div>
            </div>
          </section>

          <div className="space-y-4">
            {draft.sections.map((section, index) => {
              const total = bloomTotal(section.bloom);
              const issues = sectionIssues[index] ?? [];

              return (
                <section
                  key={index}
                  className="rounded-[28px] border border-border bg-white p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">
                        Section {String.fromCharCode(65 + index)}
                      </p>
                      <input
                        value={section.title}
                        onChange={(event) =>
                          updateSection(index, { title: event.target.value })
                        }
                        aria-label={`Section ${String.fromCharCode(65 + index)} title`}
                        placeholder="Section title"
                        className="mt-1 h-11 w-full rounded-2xl border border-transparent bg-transparent px-0 text-[18px] font-semibold text-primary outline-none focus:border-border focus:px-3"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveSection(index, -1)}
                        disabled={index === 0}
                        aria-label="Move section up"
                        className="flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-surface-subtle disabled:opacity-30"
                      >
                        <ChevronUp size={18} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSection(index, 1)}
                        disabled={index === draft.sections.length - 1}
                        aria-label="Move section down"
                        className="flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-surface-subtle disabled:opacity-30"
                      >
                        <ChevronDown size={18} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSection(index)}
                        disabled={draft.sections.length === 1}
                        aria-label="Remove section"
                        className="flex h-11 w-11 items-center justify-center rounded-full text-danger hover:bg-rose-50 disabled:opacity-30"
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Field label="Question type">
                      <select
                        value={section.questionType}
                        onChange={(event) =>
                          updateSection(index, { questionType: event.target.value })
                        }
                        className={inputClass}
                      >
                        {QUESTION_TYPE_OPTIONS.map((type) => (
                          <option key={type} value={type}>
                            {type}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Question count">
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={section.questionCount}
                        onChange={(event) =>
                          updateSection(index, {
                            questionCount: Number(event.target.value) || 1,
                          })
                        }
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Marks per question">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={section.marksPerQuestion}
                        onChange={(event) =>
                          updateSection(index, {
                            marksPerQuestion: Number(event.target.value) || 1,
                          })
                        }
                        className={inputClass}
                      />
                    </Field>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-[13px] font-semibold text-primary">
                        Bloom&apos;s distribution
                      </p>
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                          total === 100
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-danger"
                        }`}
                      >
                        {total}% / 100%
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {BLOOM_KEYS.map(([key, label]) => (
                        <label key={key} className="block space-y-1">
                          <span className="text-[11px] font-medium text-secondary">
                            {label}
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={section.bloom[key]}
                            onChange={(event) =>
                              updateSection(index, {
                                bloom: {
                                  ...section.bloom,
                                  [key]: Number(event.target.value) || 0,
                                },
                              })
                            }
                            className="h-11 w-full rounded-xl border border-border bg-white px-3 text-sm text-primary outline-none focus:border-primary"
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4">
                    <Field label="Section instructions">
                      <input
                        value={section.instruction}
                        onChange={(event) =>
                          updateSection(index, { instruction: event.target.value })
                        }
                        placeholder="e.g. Attempt all questions. Each carries 2 marks."
                        className={inputClass}
                      />
                    </Field>
                  </div>

                  <div className="mt-4 flex items-center justify-between text-[12px] text-secondary">
                    <span>
                      {section.questionCount} questions · {sectionMarks(section)} marks
                    </span>
                    {issues.length > 0 && (
                      <span className="text-danger">{issues[0]}</span>
                    )}
                  </div>
                </section>
              );
            })}
          </div>

          <button
            type="button"
            onClick={addSection}
            disabled={draft.sections.length >= 10}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-white text-[14px] font-semibold text-primary transition-colors hover:border-primary disabled:opacity-40"
          >
            <Plus size={16} />
            Add section
          </button>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <section className="rounded-[28px] border border-border bg-white p-5">
            <h2 className="text-[15px] font-semibold text-primary">Summary</h2>
            <dl className="mt-4 space-y-3">
              <div className="flex items-center justify-between text-[13px]">
                <dt className="text-secondary">Sections</dt>
                <dd className="font-semibold text-primary">{draft.sections.length}</dd>
              </div>
              <div className="flex items-center justify-between text-[13px]">
                <dt className="text-secondary">Questions</dt>
                <dd className="font-semibold text-primary">{totals.questions}</dd>
              </div>
              <div className="flex items-center justify-between text-[13px]">
                <dt className="text-secondary">Total marks</dt>
                <dd
                  className={`font-semibold ${
                    totals.marks > 500 ? "text-danger" : "text-primary"
                  }`}
                >
                  {totals.marks} / 500
                </dd>
              </div>
            </dl>

            <div className="mt-5 space-y-2">
              <Button
                fullWidth
                iconLeft={<Save size={16} />}
                loading={saving}
                disabled={!valid}
                onClick={() => void handleSave()}
              >
                Save blueprint
              </Button>
              {blueprintId && (
                <Button
                  fullWidth
                  variant="ghost"
                  iconLeft={<Trash2 size={15} />}
                  onClick={() => void handleDelete()}
                  className="text-danger hover:bg-rose-50"
                >
                  Delete blueprint
                </Button>
              )}
            </div>

            {!valid && (
              <p className="mt-3 text-[11px] leading-5 text-danger">
                Add a name, at least one section, valid counts/marks, and make every
                Bloom distribution total 100%.
              </p>
            )}
          </section>
        </aside>
      </div>

      <div className="fixed bottom-[88px] left-3 right-3 z-30 lg:hidden">
        <Button
          fullWidth
          iconLeft={<Save size={16} />}
          loading={saving}
          disabled={!valid}
          onClick={() => void handleSave()}
          className="h-12 shadow-[0_12px_30px_rgba(17,17,17,0.2)]"
        >
          Save blueprint
        </Button>
      </div>
    </div>
  );
};
