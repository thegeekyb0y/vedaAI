"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { createAssignment } from "@/features/assignments/api";
import { getApiErrorMessage } from "@/lib/api";
import { getBlueprint } from "@/features/blueprints/api";
import { listSources } from "@/features/sources/api";
import { AssignmentCreateFormValues } from "@/features/assignments/form-schema";
import { PaperMeta } from "@/types/assignment.types";
import type { Blueprint } from "@/types/blueprint.types";
import type { SourceDocument } from "@/types/source.types";
import { StepOne } from "@/components/assignments/StepOne";
import { StepTwo } from "@/components/assignments/StepTwo";
import { SourceStep } from "@/components/assignments/SourceStep";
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
  initialSourceId,
}: {
  blueprintId?: string;
  initialSourceId?: string;
}) => {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);
  const [stepOneData, setStepOneData] =
    useState<AssignmentCreateFormValues | null>(null);
  const [paperMeta, setPaperMeta] = useState<PaperMeta>(emptyMeta);
  const [blueprint, setBlueprint] = useState<Blueprint | null>(null);
  const [loadingBlueprint, setLoadingBlueprint] = useState(
    Boolean(blueprintId),
  );
  const [sources, setSources] = useState<SourceDocument[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(true);
  const [sourcesError, setSourcesError] = useState<string | null>(null);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [sourceBusy, setSourceBusy] = useState(false);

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

  useEffect(() => {
    let cancelled = false;

    listSources()
      .then((rows) => {
        if (cancelled) return;
        setSources(rows);
        setSelectedSourceIds((current) => {
          const available = current.filter((id) =>
            rows.some((row) => row.id === id && row.status === "ready"),
          );

          if (
            initialSourceId &&
            rows.some(
              (row) =>
                row.id === initialSourceId && row.status === "ready",
            ) &&
            !available.includes(initialSourceId)
          ) {
            return [...available, initialSourceId];
          }

          return available;
        });
      })
      .catch((error) => {
        if (!cancelled) {
          setSourcesError(
            getApiErrorMessage(error, "Could not load your source library"),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setSourcesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initialSourceId]);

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

  const goTo = (next: 1 | 2 | 3) => {
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSourceUploaded = (source: SourceDocument) => {
    setSources((current) => [
      source,
      ...current.filter((item) => item.id !== source.id),
    ]);
    setSelectedSourceIds((current) =>
      current.includes(source.id) ? current : [...current, source.id],
    );
    setSourcesError(null);
  };

  const handleStepOneNext = (data: AssignmentCreateFormValues) => {
    setStepOneData(data);
    goTo(3);
  };

  const handleStepTwoSubmit = async (meta: PaperMeta) => {
    if (!stepOneData) {
      goTo(2);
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
        sourceIds: selectedSourceIds,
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
              : "Sources first, then the paper plan, then generate"}
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-4xl space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3].map((index) => (
            <div
              key={index}
              className={`h-1.5 rounded-full transition-colors ${
                step >= index ? "bg-primary" : "bg-border"
              }`}
            />
          ))}
        </div>
        <div className="flex items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-[0.14em]">
          <span className={step >= 1 ? "text-primary" : "text-muted"}>
            Sources
          </span>
          <span className={step >= 2 ? "text-primary" : "text-muted"}>
            Question plan
          </span>
          <span className={step >= 3 ? "text-primary" : "text-muted"}>
            Paper details
          </span>
        </div>

        {step === 1 && (
          <SourceStep
            sources={sources}
            loading={sourcesLoading}
            selectedIds={selectedSourceIds}
            error={sourcesError}
            busy={sourceBusy}
            onToggle={(id) =>
              setSelectedSourceIds((current) =>
                current.includes(id)
                  ? current.filter((item) => item !== id)
                  : [...current, id],
              )
            }
            onUploaded={handleSourceUploaded}
            onBusyChange={setSourceBusy}
            onNext={() => goTo(2)}
            onBack={() => router.push("/assignments")}
          />
        )}

        {/* StepOne stays mounted so Back never discards the draft. */}
        <div className={step === 2 ? "block" : "hidden"}>
          <StepOne
            key={blueprint?._id ?? "blank"}
            initialData={stepOneInitialData}
            onNext={handleStepOneNext}
            onBack={() => goTo(1)}
          />
        </div>

        {step === 3 && (
          <StepTwo
            value={paperMeta}
            computedTotalMarks={computedTotalMarks}
            submitting={submitting}
            onChange={setPaperMeta}
            onSubmit={handleStepTwoSubmit}
            onBack={() => goTo(2)}
          />
        )}
      </div>
    </div>
  );
};
