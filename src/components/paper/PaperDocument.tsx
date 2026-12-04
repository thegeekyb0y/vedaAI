import { getQuestionOptions } from "@/features/assignments/mcq";
import type { ISection, PaperMeta } from "@/types/assignment.types";

export type PaperVariant = "student" | "answer-key";

interface PaperDocumentProps {
  title: string;
  meta: PaperMeta | null;
  sections: ISection[];
  variant: PaperVariant;
  className?: string;
}

export const PaperDocument = ({
  title,
  meta,
  sections,
  variant,
  className = "",
}: PaperDocumentProps) => {
  const totalMarks = sections.reduce(
    (sum, section) =>
      sum +
      section.questions.reduce(
        (questionSum, question) => questionSum + question.marks,
        0,
      ),
    0,
  );

  const allQuestions = sections.flatMap((section) => section.questions);

  return (
    <article
      className={`mx-auto w-full max-w-[860px] rounded-[18px] bg-white px-5 py-8 text-primary shadow-[0_12px_40px_rgba(17,17,17,0.08)] sm:px-10 sm:py-10 print:max-w-none print:rounded-none print:px-0 print:py-0 print:shadow-none ${className}`}
    >
      <header className="text-center">
        {meta?.schoolName && (
          <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-secondary">
            {meta.schoolName}
          </p>
        )}
        <h2 className="mt-1 break-words text-[22px] font-semibold leading-tight sm:text-[26px]">
          {title}
        </h2>
        <p className="mt-1 text-[13px] text-secondary">
          Subject: {meta?.subject || "—"} · Class: {meta?.className || "—"}
          {meta?.section ? ` · Section ${meta.section}` : ""}
        </p>
      </header>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-y border-border py-3 text-[12px] font-semibold sm:text-[13px]">
        <span>Time Allowed: {meta?.timeAllowed || "—"}</span>
        <span>Maximum Marks: {meta?.maxMarks || totalMarks}</span>
      </div>

      {meta?.instructions && (
        <div className="mt-4 rounded-xl border border-border bg-surface-subtle px-4 py-3 text-[12px] leading-6 text-secondary">
          {meta.instructions}
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-2 text-[12px] text-secondary sm:grid-cols-2">
        <p>Name: ________________________</p>
        <p>Roll No: ______________________</p>
      </div>

      <div className="mt-8 space-y-8">
        {sections.map((section, sectionIndex) => (
          <section key={`${section.title}-${sectionIndex}`}>
            <header>
              <h3 className="text-[15px] font-semibold sm:text-[16px]">
                {section.title}
              </h3>
              {section.instruction && (
                <p className="mt-1 text-[12px] italic leading-5 text-secondary">
                  {section.instruction}
                </p>
              )}
            </header>

            <ol className="mt-4 space-y-5">
              {section.questions.map((question, questionIndex) => {
                const mcq = getQuestionOptions(question);
                const number = question.questionNumber || questionIndex + 1;

                return (
                  <li
                    key={question.id}
                    className="min-w-0 text-[12px] leading-6 sm:text-[13px]"
                  >
                    <div className="flex items-start gap-2">
                      <span className="shrink-0 font-semibold">{number}.</span>
                      <div className="min-w-0 flex-1">
                        <p className="whitespace-pre-wrap break-words">
                          {mcq?.stem ?? question.text}
                        </p>
                        {mcq && (
                          <div className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
                            {mcq.options.map((option) => (
                              <p key={option.label} className="break-words">
                                <span className="font-medium">
                                  ({option.label})
                                </span>{" "}
                                {option.text}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                      <span className="shrink-0 text-[11px] font-medium text-secondary">
                        [{question.marks}]
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>

      <p className="mt-10 text-center text-[12px] font-medium text-secondary">
        — End of Question Paper —
      </p>

      {variant === "answer-key" && (
        <section className="mt-10 border-t border-dashed border-border pt-6">
          <h3 className="text-[16px] font-semibold">
            Answer Key &amp; Marking Scheme
          </h3>
          <ol className="mt-4 space-y-4">
            {allQuestions.map((question, index) => (
              <li
                key={`answer-${question.id}`}
                className="min-w-0 text-[12px] leading-6"
              >
                <p className="whitespace-pre-wrap break-words">
                  <span className="font-semibold">Q{index + 1}.</span>{" "}
                  {question.answer}
                </p>
                {question.rubric && (
                  <p className="mt-1 text-secondary">
                    <span className="font-semibold">Marking scheme:</span>{" "}
                    {question.rubric}
                  </p>
                )}
                <p className="mt-1 text-[10px] uppercase tracking-wide text-muted">
                  Bloom: {question.bloomLevel} · {question.difficulty} ·{" "}
                  {question.marks} marks
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
};
