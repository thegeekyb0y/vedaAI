"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PaperMeta } from "@/types/assignment.types";

interface Props {
  value: PaperMeta;
  computedTotalMarks: number;
  submitting: boolean;
  onChange: (next: PaperMeta) => void;
  onSubmit: (data: PaperMeta) => void;
  onBack: () => void;
}

interface FormErrors {
  subject?: string;
  className?: string;
  maxMarks?: string;
}

export const StepTwo = ({
  value,
  computedTotalMarks,
  submitting,
  onChange,
  onSubmit,
  onBack,
}: Props) => {
  const [errors, setErrors] = useState<FormErrors>({});

  const set = (key: keyof PaperMeta, nextValue: string) =>
    onChange({ ...value, [key]: nextValue });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();

    const nextErrors: FormErrors = {};

    if (!value.subject.trim()) {
      nextErrors.subject = "Subject is required";
    }
    if (!value.className.trim()) {
      nextErrors.className = "Class is required";
    }

    const maxMarks = value.maxMarks.trim() || String(computedTotalMarks);
    if (
      computedTotalMarks > 0 &&
      Number.isFinite(Number(maxMarks)) &&
      Number(maxMarks) < computedTotalMarks
    ) {
      nextErrors.maxMarks = `Must be at least ${computedTotalMarks} — the sum of your sections`;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    onSubmit({ ...value, maxMarks });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-0">
      <section className="rounded-[28px] border-2 border-white bg-white/50 p-6 sm:p-8">
        <div className="space-y-6">
          <div>
            <h2 className="text-lg font-semibold text-primary">
              Paper Details
            </h2>
            <p className="mt-0.5 text-sm text-secondary">
              This information will appear on the printed question paper
            </p>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="paper-school"
              className="text-sm font-semibold text-primary"
            >
              School Name
            </label>
            <input
              id="paper-school"
              type="text"
              value={value.schoolName}
              onChange={(event) => set("schoolName", event.target.value)}
              placeholder="e.g. Delhi Public School, Sector-4, Bokaro"
              className="h-12 w-full rounded-2xl border border-border bg-surface-raised px-4 text-sm text-primary outline-none transition-colors focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="paper-subject"
                className="text-sm font-semibold text-primary"
              >
                Subject
              </label>
              <input
                id="paper-subject"
                type="text"
                value={value.subject}
                onChange={(event) => set("subject", event.target.value)}
                placeholder="e.g. English"
                aria-invalid={Boolean(errors.subject)}
                aria-describedby={
                  errors.subject ? "paper-subject-error" : undefined
                }
                className="h-12 w-full rounded-2xl border border-border bg-surface-raised px-4 text-sm text-primary outline-none transition-colors focus:border-primary"
              />
              {errors.subject && (
                <p id="paper-subject-error" className="text-xs text-danger">
                  {errors.subject}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <label
                htmlFor="paper-class"
                className="text-sm font-semibold text-primary"
              >
                Class
              </label>
              <input
                id="paper-class"
                type="text"
                value={value.className}
                onChange={(event) => set("className", event.target.value)}
                placeholder="e.g. 5th"
                aria-invalid={Boolean(errors.className)}
                aria-describedby={
                  errors.className ? "paper-class-error" : undefined
                }
                className="h-12 w-full rounded-2xl border border-border bg-surface-raised px-4 text-sm text-primary outline-none transition-colors focus:border-primary"
              />
              {errors.className && (
                <p id="paper-class-error" className="text-xs text-danger">
                  {errors.className}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="paper-section"
                className="text-sm font-semibold text-primary"
              >
                Section
              </label>
              <input
                id="paper-section"
                type="text"
                value={value.section}
                onChange={(event) => set("section", event.target.value)}
                placeholder="e.g. A"
                className="h-12 w-full rounded-2xl border border-border bg-surface-raised px-4 text-sm text-primary outline-none transition-colors focus:border-primary"
              />
            </div>
            <div className="space-y-2">
              <label
                htmlFor="paper-time"
                className="text-sm font-semibold text-primary"
              >
                Time Allowed
              </label>
              <input
                id="paper-time"
                type="text"
                value={value.timeAllowed}
                onChange={(event) => set("timeAllowed", event.target.value)}
                placeholder="e.g. 45 minutes"
                className="h-12 w-full rounded-2xl border border-border bg-surface-raised px-4 text-sm text-primary outline-none transition-colors focus:border-primary"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="paper-max-marks"
              className="text-sm font-semibold text-primary"
            >
              Maximum Marks
            </label>
            <input
              id="paper-max-marks"
              type="number"
              min={computedTotalMarks || 1}
              value={value.maxMarks}
              onChange={(event) => set("maxMarks", event.target.value)}
              placeholder={String(computedTotalMarks || 20)}
              aria-invalid={Boolean(errors.maxMarks)}
              aria-describedby={
                errors.maxMarks ? "paper-max-marks-error" : undefined
              }
              className="h-12 w-full rounded-2xl border border-border bg-surface-raised px-4 text-sm text-primary outline-none transition-colors focus:border-primary"
            />
            <p className="text-xs text-secondary">
              Your sections total {computedTotalMarks} marks. Leave blank to use
              that total.
            </p>
            {errors.maxMarks && (
              <p id="paper-max-marks-error" className="text-xs text-danger">
                {errors.maxMarks}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label
              htmlFor="paper-instructions"
              className="text-sm font-semibold text-primary"
            >
              General Instructions
            </label>
            <textarea
              id="paper-instructions"
              value={value.instructions}
              onChange={(event) => set("instructions", event.target.value)}
              rows={3}
              placeholder="e.g. All questions are compulsory unless stated otherwise."
              className="w-full rounded-[20px] border border-dashed border-[#e5e5e5] bg-white px-5 py-4 text-sm leading-7 text-primary outline-none placeholder:text-secondary/80 resize-none"
            />
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <Button
          variant="secondary"
          iconLeft={<ArrowLeft size={16} />}
          className="h-14 rounded-full px-8 text-[18px] font-medium shadow-none"
          onClick={onBack}
          type="button"
        >
          Previous
        </Button>
        <Button
          type="submit"
          loading={submitting}
          iconRight={<ArrowRight size={16} />}
          className="h-14 rounded-full bg-[#1d1d1d] px-9 text-[18px] font-medium hover:bg-[#1d1d1d]"
        >
          Generate Assignment
        </Button>
      </div>
    </form>
  );
};
