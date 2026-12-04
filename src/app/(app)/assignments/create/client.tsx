"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { createAssignment } from "@/features/assignments/api";
import { getApiErrorMessage } from "@/lib/api";
import { getBlueprint } from "@/features/blueprints/api";
import { AssignmentCreateFormValues } from "@/features/assignments/form-schema";
import { PaperMeta } from "@/types/assignment.types";
import type { Blueprint } from "@/types/blueprint.types";
import { StepOne } from "@/components/assignments/StepOne";
import { StepTwo } from "@/components/assignments/StepTwo";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";

const emptyMeta: PaperMeta = {
  schoolName: "",
  subject: "",
  className: "",
  section: "",
  timeAllowed: "",
  maxMarks: "",
  instructions: "All questions are compulsory unless stated otherwise.",
};

const metaFromBlueprint = (blueprint: Blueprint): PaperMeta => ({
  schoolName: blueprint.schoolName,
  subject: blueprint.subject,
  className: blueprint.grade,
  section: "",
  timeAllowed: `${blueprint.durationMinutes} minutes`,
  maxMarks: String(blueprint.totalMarks),
  instructions: blueprint.instructions,
});

export const CreateAssignmentClient = ({
  blueprintId,
}: {
  blueprintId?: string;
}) => {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [submitting, setSubmitting] = useState(false);
  const [stepOneData, setStepOneData] =
    useState<AssignmentCreateFormValues | null>(null);
  const [paperMeta, setPaperMeta] = useState<PaperMeta>(emptyMeta);
  const [blueprint, setBlueprint] = useState<Blueprint | null>(null);
  const [loadingBlueprint, setLoadingBlueprint] = useState(
    Boolean(blueprintId),
  );

  useEffect(() => {
    if (!blueprintId) return;

    let cancelled = false;

    getBlueprint(blueprintId)
      .then((loaded) => {
        if (cancelled) return;
        setBlueprint(loaded);
        setPaperMeta(metaFromBlueprint(loaded));
      })
      .catch((error) => {
        if (!cancelled) {
          toast.error(getApiErrorMessage(error, "Could not load blueprint"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingBlueprint(false);
      });

    return () => {
      cancelled = true;
    };
  }, [blueprintId]);

  const computedTotalMarks =
    stepOneData?.questionTypes.reduce(
      (sum, item) => sum + item.noOfQuestions * item.marks,
      0,
    ) ??
    blueprint?.totalMarks ??
    0;

  const stepOneInitialData: Partial<AssignmentCreateFormValues> | undefined =
    blueprint
      ? {
          title: blueprint.examTitle || blueprint.name,
          questionTypes: blueprint.sections.map((section) => ({
            type: section.questionType,
            noOfQuestions: section.questionCount,
            marks: section.marksPerQuestion,
            bloom: section.bloom,
          })),
          additionalInstructions: blueprint.instructions,
          syllabusText: "",
        }
      : undefined;

  const handleStepOneNext = (data: AssignmentCreateFormValues) => {
    setStepOneData(data);
    setStep(2);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleStepTwoSubmit = async (meta: PaperMeta) => {
    if (!stepOneData) {
      setStep(1);
      return;
    }

    setPaperMeta(meta);
    setSubmitting(true);

    try {
      const assignment = await createAssignment({
        ...stepOneData,
        title: blueprint?.examTitle
          ? `${blueprint.examTitle} — ${meta.subject || meta.className}`
          : `${meta.subject} — ${meta.className}`,
        paperMeta: meta,
      });
      toast.success("Assignment created — generating your paper");
      router.push(`/assignments/${assignment._id}`);
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Failed to create assignment"));
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingBlueprint) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <LoadingSpinner label="Loading blueprint" size="lg" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1320px] space-y-5">
      <div className="flex items-start gap-3 px-1">
        <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
        <div>
          <h1 className="text-xl font-semibold text-primary">
            Create Assignment
          </h1>
          <p className="mt-0.5 text-sm text-secondary">
            {blueprint
              ? `Using blueprint: ${blueprint.name}`
              : "Set up a new assignment for your students"}
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-4xl space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <div
            className={`h-1.5 rounded-full transition-colors ${step === 1 ? "bg-primary" : "bg-border"}`}
          />
          <div
            className={`h-1.5 rounded-full transition-colors ${step === 2 ? "bg-primary" : "bg-border"}`}
          />
        </div>

        {/* StepOne stays mounted so Back never discards the draft. */}
        <div className={step === 1 ? "block" : "hidden"}>
          <StepOne
            key={blueprint?._id ?? "blank"}
            initialData={stepOneInitialData}
            onNext={handleStepOneNext}
            onBack={() => router.push("/assignments")}
          />
        </div>

        {step === 2 && (
          <StepTwo
            value={paperMeta}
            computedTotalMarks={computedTotalMarks}
            submitting={submitting}
            onChange={setPaperMeta}
            onSubmit={handleStepTwoSubmit}
            onBack={() => setStep(1)}
          />
        )}
      </div>
    </div>
  );
};
