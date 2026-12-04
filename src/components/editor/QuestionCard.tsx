"use client";

import { useState } from "react";
import {
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  LoaderCircle,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { QUESTION_TYPE_OPTIONS } from "@/features/assignments/constants";
import { getQuestionOptions } from "@/features/assignments/mcq";
import { BLOOM_LEVELS } from "@/features/assignments/bloom";
import type {
  BloomLevel,
  IQuestion,
} from "@/types/assignment.types";

interface QuestionCardProps {
  question: IQuestion;
  index: number;
  total: number;
  regenerating: boolean;
  onUpdate: (patch: Partial<IQuestion>) => void;
  onMove: (direction: -1 | 1) => void;
  onDelete: () => void;
  onRegenerate: (hint: string) => Promise<void>;
  onSaveToBank: () => Promise<void>;
}

const QUICK_HINTS = [
  "Make it harder",
  "Focus on real-world application",
  "Simplify the language",
  "Add a case-study angle",
];

const selectClass =
  "h-11 min-w-0 rounded-xl border border-border bg-white px-3 text-[13px] text-primary outline-none focus:border-primary";
const textareaClass =
  "w-full resize-y rounded-xl border border-border bg-white px-3 py-2 text-[13px] leading-6 text-primary outline-none focus:border-primary";

export const QuestionCard = ({
  question,
  index,
  total,
  regenerating,
  onUpdate,
  onMove,
  onDelete,
  onRegenerate,
  onSaveToBank,
}: QuestionCardProps) => {
  const [hintOpen, setHintOpen] = useState(false);
  const [hint, setHint] = useState("");
  const [savingToBank, setSavingToBank] = useState(false);

  const mcq = getQuestionOptions(question);
  const isMcq =
    mcq !== null ||
    question.questionType === "Multiple Choice Questions" ||
    !question.questionType;

  const optionValues =
    question.options ??
    mcq?.options ??
    ["A", "B", "C", "D"].map((label) => ({ label, text: "" }));

  const setOptions = (options: NonNullable<IQuestion["options"]>) =>
    onUpdate({ options });

  const handleRegenerate = async () => {
    await onRegenerate(hint.trim());
    setHintOpen(false);
    setHint("");
  };

  const handleSaveToBank = async () => {
    setSavingToBank(true);
    try {
      await onSaveToBank();
    } finally {
      setSavingToBank(false);
    }
  };

  return (
    <article className="min-w-0 rounded-2xl border border-border bg-white p-4 sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-surface-subtle px-2 text-[12px] font-semibold text-primary">
            Q{index + 1}
          </span>
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted">
            {question.bloomLevel} · {question.difficulty}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onMove(-1)}
            disabled={index === 0}
            aria-label="Move question up"
            className="flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-surface-subtle disabled:opacity-30"
          >
            <ChevronUp size={17} />
          </button>
          <button
            type="button"
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            aria-label="Move question down"
            className="flex h-11 w-11 items-center justify-center rounded-full text-secondary hover:bg-surface-subtle disabled:opacity-30"
          >
            <ChevronDown size={17} />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete question"
            className="flex h-11 w-11 items-center justify-center rounded-full text-danger hover:bg-rose-50"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </header>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_120px_140px]">
        <label className="block min-w-0 space-y-1">
          <span className="text-[11px] font-semibold text-secondary">
            Question type
          </span>
          <select
            value={question.questionType ?? QUESTION_TYPE_OPTIONS[0]}
            onChange={(event) =>
              onUpdate({ questionType: event.target.value })
            }
            className={`${selectClass} w-full`}
          >
            {QUESTION_TYPE_OPTIONS.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </label>

        <label className="block min-w-0 space-y-1">
          <span className="text-[11px] font-semibold text-secondary">
            Marks
          </span>
          <input
            type="number"
            min={1}
            max={100}
            value={question.marks}
            onChange={(event) =>
              onUpdate({ marks: Number(event.target.value) || 1 })
            }
            className={`${selectClass} w-full`}
          />
        </label>

        <label className="block min-w-0 space-y-1">
          <span className="text-[11px] font-semibold text-secondary">
            Bloom level
          </span>
          <select
            value={question.bloomLevel}
            onChange={(event) =>
              onUpdate({ bloomLevel: event.target.value as BloomLevel })
            }
            className={`${selectClass} w-full`}
          >
            {BLOOM_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="mt-3 block space-y-1">
        <span className="text-[11px] font-semibold text-secondary">
          Question text
        </span>
        <textarea
          value={question.text}
          onChange={(event) => onUpdate({ text: event.target.value })}
          rows={3}
          className={textareaClass}
        />
      </label>

      <label className="mt-3 block space-y-1">
        <span className="text-[11px] font-semibold text-secondary">
          Difficulty
        </span>
        <select
          value={question.difficulty}
          onChange={(event) =>
            onUpdate({
              difficulty: event.target.value as IQuestion["difficulty"],
            })
          }
          className={`${selectClass} w-full sm:w-56`}
        >
          {["Easy", "Moderate", "Challenging"].map((difficulty) => (
            <option key={difficulty} value={difficulty}>
              {difficulty}
            </option>
          ))}
        </select>
      </label>

      {isMcq && (
        <fieldset className="mt-4 min-w-0">
          <legend className="text-[11px] font-semibold text-secondary">
            Options
          </legend>
          <div className="mt-2 space-y-2">
            {optionValues.map((option, optionIndex) => (
              <div key={option.label} className="flex min-w-0 items-center gap-2">
                <span className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-[12px] font-semibold">
                  {option.label.toUpperCase()}
                </span>
                <input
                  value={option.text}
                  onChange={(event) => {
                    const next = optionValues.map((item, itemIndex) =>
                      itemIndex === optionIndex
                        ? { ...item, text: event.target.value }
                        : item,
                    );
                    setOptions(next);
                  }}
                  placeholder={`Option ${option.label.toUpperCase()}`}
                  aria-label={`Option ${option.label.toUpperCase()}`}
                  className="h-11 w-full min-w-0 rounded-xl border border-border bg-white px-3 text-[13px] text-primary outline-none focus:border-primary"
                />
              </div>
            ))}
          </div>
        </fieldset>
      )}

      <details className="mt-4 rounded-xl border border-border bg-surface-subtle/40 px-3 py-2">
        <summary className="cursor-pointer text-[12px] font-semibold text-primary">
          Answer &amp; marking rubric
        </summary>
        <div className="mt-3 space-y-3">
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-secondary">
              Answer
            </span>
            <textarea
              value={question.answer}
              onChange={(event) => onUpdate({ answer: event.target.value })}
              rows={3}
              className={textareaClass}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-secondary">
              Marking scheme
            </span>
            <textarea
              value={question.rubric ?? ""}
              onChange={(event) => onUpdate({ rubric: event.target.value })}
              rows={2}
              placeholder="e.g. 1 mark for the formula, 1 mark for substitution, 1 mark for the result."
              className={textareaClass}
            />
          </label>
        </div>
      </details>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <Button
          variant="secondary"
          size="sm"
          iconLeft={<Sparkles size={15} />}
          loading={regenerating}
          onClick={() => setHintOpen((value) => !value)}
          className="h-11"
        >
          Regenerate
        </Button>
        <Button
          variant="secondary"
          size="sm"
          iconLeft={
            savingToBank ? (
              <LoaderCircle size={15} className="animate-spin" />
            ) : (
              <BookmarkPlus size={15} />
            )
          }
          disabled={savingToBank}
          onClick={() => void handleSaveToBank()}
          className="h-11"
        >
          Save to bank
        </Button>
        <span className="ml-auto text-[11px] font-medium text-muted">
          {question.marks} marks
        </span>
      </div>

      {hintOpen && (
        <div className="mt-3 rounded-xl border border-border bg-surface-subtle/50 p-3">
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-secondary">
              Optional hint
            </span>
            <textarea
              value={hint}
              onChange={(event) => setHint(event.target.value)}
              rows={2}
              placeholder="e.g. make it harder and connect it to a real-world scenario"
              className={textareaClass}
            />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {QUICK_HINTS.map((quickHint) => (
              <button
                key={quickHint}
                type="button"
                onClick={() => setHint(quickHint)}
                className="min-h-11 rounded-full border border-border bg-white px-3 py-1.5 text-[11px] font-medium text-secondary transition-colors hover:border-primary hover:text-primary"
              >
                {quickHint}
              </button>
            ))}
          </div>
          <div className="mt-3 flex justify-end">
            <Button
              size="sm"
              loading={regenerating}
              onClick={() => void handleRegenerate()}
              className="h-11"
            >
              Regenerate question
            </Button>
          </div>
        </div>
      )}
    </article>
  );
};
