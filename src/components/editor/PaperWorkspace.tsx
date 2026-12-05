"use client";

import { useCallback, useState } from "react";
import toast from "react-hot-toast";
import { FileText } from "lucide-react";
import { PaperEditor } from "@/components/editor/PaperEditor";
import { PaperPreviewDrawer } from "@/components/editor/PaperPreviewDrawer";
import { QuestionBankDrawer } from "@/components/editor/QuestionBankDrawer";
import {
  regenerateSingleQuestion,
  savePaperContent,
} from "@/features/assignments/api";
import { saveQuestion } from "@/features/question-bank/api";
import { ApiError, getApiErrorMessage } from "@/lib/api";
import type {
  IAssignment,
  IQuestion,
  ISection,
} from "@/types/assignment.types";
import type { QuestionBankItem } from "@/types/question-bank.types";

interface PaperWorkspaceProps {
  assignment: IAssignment;
  applyAssignment: (next: IAssignment) => void;
  refresh: () => Promise<IAssignment | null>;
}

export const PaperWorkspace = ({
  assignment,
  applyAssignment,
  refresh,
}: PaperWorkspaceProps) => {
  const [draft, setDraft] = useState<ISection[]>(() =>
    structuredClone(assignment.result?.sections ?? []),
  );
  const [version, setVersion] = useState<number | undefined>(
    assignment.version,
  );
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);

  const closePreview = useCallback(() => setPreviewOpen(false), []);
  const closeBank = useCallback(() => setBankOpen(false), []);

  const savePaper = useCallback(
    async (
      sectionsToSave?: ISection[],
      options?: { silent?: boolean },
    ): Promise<boolean> => {
      const content = sectionsToSave ?? draft;
      if (!content) return false;

      setSaving(true);
      try {
        const updated = await savePaperContent(
          assignment._id,
          content,
          version,
        );
        applyAssignment(updated);
        setDraft(structuredClone(updated.result?.sections ?? content));
        setVersion(updated.version);
        setDirty(false);
        if (!options?.silent) toast.success("Paper saved");
        return true;
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Could not save the paper"));
        if (err instanceof ApiError && err.status === 409) {
          const latest = await refresh();
          if (latest) setVersion(latest.version);
        }
        return false;
      } finally {
        setSaving(false);
      }
    },
    [assignment._id, version, draft, applyAssignment, refresh],
  );

  const handleRegenerateQuestion = useCallback(
    async (questionId: string, hint: string) => {
      if (!draft) return;

      setRegeneratingId(questionId);
      try {
        const updated = await regenerateSingleQuestion(
          assignment._id,
          questionId,
          draft,
          hint,
          version,
        );
        applyAssignment(updated);
        setDraft(structuredClone(updated.result?.sections ?? draft));
        setVersion(updated.version);
        setDirty(false);
        toast.success("Question regenerated");
      } catch (err) {
        toast.error(
          getApiErrorMessage(err, "Could not regenerate the question"),
        );
        if (err instanceof ApiError && err.status === 409) {
          const latest = await refresh();
          if (latest) setVersion(latest.version);
        }
      } finally {
        setRegeneratingId(null);
      }
    },
    [assignment._id, draft, version, applyAssignment, refresh],
  );

  const handleSaveToBank = useCallback(
    async (question: IQuestion, section: ISection) => {
      try {
        await saveQuestion({
          subject: assignment.paperMeta?.subject || "General",
          topic: section.title,
          grade: assignment.paperMeta?.className || "",
          questionType: question.questionType ?? "Short Answer Questions",
          difficulty: question.difficulty,
          bloomLevel: question.bloomLevel,
          text: question.text,
          options: question.options,
          answer: question.answer,
          rubric: question.rubric ?? "",
          marks: question.marks,
          tags: [section.title].filter(Boolean),
          sourcePaperId: assignment._id,
        });
        toast.success("Saved to question bank");
      } catch (err) {
        toast.error(
          getApiErrorMessage(err, "Could not save the question to the bank"),
        );
      }
    },
    [assignment._id, assignment.paperMeta],
  );

  const handleAddBankQuestion = useCallback(
    async (item: QuestionBankItem, sectionIndex: number) => {
      const next = structuredClone(draft);
      const section = next[sectionIndex];
      if (!section) throw new Error("Target section not found");

      section.questions.push({
        id: crypto.randomUUID(),
        questionNumber: 0,
        questionType: item.questionType,
        text: item.text,
        options: item.options,
        difficulty: item.difficulty,
        bloomLevel: item.bloomLevel,
        marks: item.marks,
        answer: item.answer,
        rubric: item.rubric,
      });
      section.totalMarks = section.questions.reduce(
        (sum, question) => sum + question.marks,
        0,
      );

      const saved = await savePaper(next, { silent: true });
      if (!saved) throw new Error("Could not save the paper");
    },
    [draft, savePaper],
  );

  return (
    <>
      {assignment.sources?.length ? (
        <section className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[11px] text-emerald-900">
          <FileText size={14} />
          <span className="font-semibold">Grounded in</span>
          {assignment.sources.map((source) => (
            <span
              key={source.id}
              className="rounded-full bg-white/80 px-2.5 py-1 font-medium"
            >
              {source.title} · {source.pageCount}p
            </span>
          ))}
        </section>
      ) : null}
      <PaperEditor
        title={assignment.title}
        meta={assignment.paperMeta ?? null}
        sections={draft}
        dirty={dirty}
        saving={saving}
        regeneratingId={regeneratingId}
        onChange={(next) => {
          setDraft(next);
          setDirty(true);
        }}
        onSave={() => savePaper()}
        onDiscard={() => {
          setDraft(
            structuredClone(assignment.result?.sections ?? draft),
          );
          setVersion(assignment.version);
          setDirty(false);
          toast.success("Changes discarded");
        }}
        onPreview={() => setPreviewOpen(true)}
        onOpenBank={() => setBankOpen(true)}
        onRegenerateQuestion={handleRegenerateQuestion}
        onSaveToBank={handleSaveToBank}
      />

      <PaperPreviewDrawer
        open={previewOpen}
        onClose={closePreview}
        assignmentId={assignment._id}
        title={assignment.title}
        meta={assignment.paperMeta ?? null}
        sections={draft}
        dirty={dirty}
        onSave={() => savePaper()}
      />

      <QuestionBankDrawer
        open={bankOpen}
        onClose={closeBank}
        sections={draft}
        onAdd={handleAddBankQuestion}
      />
    </>
  );
};
