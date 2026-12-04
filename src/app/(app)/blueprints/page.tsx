"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Plus, Sparkles, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/Button";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import {
  deleteBlueprint,
  getBlueprints,
} from "@/features/blueprints/api";
import { BLUEPRINT_TEMPLATES } from "@/features/blueprints/templates";
import { formatAssignmentDate } from "@/features/assignments/utils";
import { getApiErrorMessage } from "@/lib/api";
import type { Blueprint } from "@/types/blueprint.types";

const cardClass =
  "rounded-[24px] border border-border bg-white p-5 transition-shadow hover:shadow-[var(--shadow-card)]";

export default function BlueprintsPage() {
  const router = useRouter();
  const [blueprints, setBlueprints] = useState<Blueprint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setBlueprints(await getBlueprints());
      setError(null);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load blueprints"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const loadInitial = async () => {
      try {
        const rows = await getBlueprints();
        if (!cancelled) {
          setBlueprints(rows);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(getApiErrorMessage(err, "Could not load blueprints"));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadInitial();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleDelete = async (blueprint: Blueprint) => {
    if (!window.confirm(`Delete “${blueprint.name}”?`)) return;
    setDeleting(blueprint._id);
    try {
      await deleteBlueprint(blueprint._id);
      setBlueprints((previous) =>
        previous.filter((item) => item._id !== blueprint._id),
      );
      toast.success("Blueprint deleted");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not delete blueprint"));
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1320px] space-y-6 pb-32 lg:pb-12">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">
            Workspace templates
          </p>
          <h1 className="mt-1 text-[26px] font-semibold text-primary">
            Exam blueprints
          </h1>
          <p className="mt-1 max-w-2xl text-[14px] leading-6 text-secondary">
            Reusable paper structures with sections, marks, and Bloom&apos;s
            distribution. Turn one into a generated paper in a single step.
          </p>
        </div>
        <Button
          iconLeft={<Plus size={16} />}
          className="h-11"
          onClick={() => router.push("/blueprints/new")}
        >
          New blueprint
        </Button>
      </header>

      <section>
        <div className="flex items-center gap-2">
          <Sparkles size={15} className="text-orange" />
          <h2 className="text-[14px] font-semibold text-primary">
            Starter templates
          </h2>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
          {BLUEPRINT_TEMPLATES.map((template) => {
            const totals = template.sections.reduce(
              (acc, section) => ({
                questions: acc.questions + section.questionCount,
                marks: acc.marks + section.questionCount * section.marksPerQuestion,
              }),
              { questions: 0, marks: 0 },
            );

            return (
              <article key={template.key} className={cardClass}>
                <p className="text-[15px] font-semibold text-primary">
                  {template.name}
                </p>
                <p className="mt-1 line-clamp-2 text-[12px] leading-5 text-secondary">
                  {template.description}
                </p>
                <p className="mt-3 text-[11px] font-medium uppercase tracking-wide text-muted">
                  {totals.questions} questions · {totals.marks} marks
                </p>
                <Link
                  href={`/blueprints/new?template=${template.key}`}
                  className="mt-4 inline-flex h-11 items-center gap-1.5 rounded-full border border-border bg-white px-4 text-[12px] font-semibold text-primary transition-colors hover:border-primary"
                >
                  Use template
                  <ArrowRight size={14} />
                </Link>
              </article>
            );
          })}
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-primary">
            Saved blueprints
          </h2>
          <span className="text-[12px] text-muted">
            {blueprints.length} total
          </span>
        </div>

        {loading ? (
          <div className="mt-4 flex min-h-[30vh] items-center justify-center">
            <LoadingSpinner label="Loading blueprints" />
          </div>
        ) : error ? (
          <div className="mt-4 rounded-2xl border border-rose-200 bg-white p-6 text-center">
            <p className="text-sm text-danger">{error}</p>
            <Button className="mt-4" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        ) : blueprints.length === 0 ? (
          <div className="mt-4 rounded-[24px] border border-dashed border-border bg-white/60 p-10 text-center">
            <p className="text-[15px] font-semibold text-primary">
              No saved blueprints yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-[13px] leading-6 text-secondary">
              Start from a starter template or build one from scratch. Blueprints
              are scoped to this workspace.
            </p>
            <Button
              iconLeft={<Plus size={16} />}
              className="mt-5"
              onClick={() => router.push("/blueprints/new")}
            >
              Create blueprint
            </Button>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {blueprints.map((blueprint) => (
              <article key={blueprint._id} className={cardClass}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-[15px] font-semibold text-primary">
                      {blueprint.name}
                    </h3>
                    <p className="mt-1 truncate text-[12px] text-secondary">
                      {[blueprint.subject, blueprint.grade, blueprint.examTitle]
                        .filter(Boolean)
                        .join(" · ") || "No exam metadata"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDelete(blueprint)}
                    disabled={deleting === blueprint._id}
                    aria-label={`Delete ${blueprint.name}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-danger transition-colors hover:bg-rose-50 disabled:opacity-40"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-medium text-secondary">
                  <span className="rounded-full bg-surface-subtle px-2.5 py-1">
                    {blueprint.sections.length} sections
                  </span>
                  <span className="rounded-full bg-surface-subtle px-2.5 py-1">
                    {blueprint.totalQuestions} questions
                  </span>
                  <span className="rounded-full bg-surface-subtle px-2.5 py-1">
                    {blueprint.totalMarks} marks
                  </span>
                  <span className="rounded-full bg-surface-subtle px-2.5 py-1">
                    {blueprint.durationMinutes} min
                  </span>
                </div>

                <p className="mt-3 text-[11px] text-muted">
                  Updated {formatAssignmentDate(blueprint.updatedAt)}
                </p>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    className="h-11"
                    onClick={() =>
                      router.push(
                        `/assignments/create?blueprint=${blueprint._id}`,
                      )
                    }
                  >
                    Create assignment
                  </Button>
                  <button
                    type="button"
                    onClick={() => router.push(`/blueprints/${blueprint._id}`)}
                    className="inline-flex h-11 items-center rounded-full border border-border bg-white px-4 text-[12px] font-semibold text-primary transition-colors hover:border-primary"
                  >
                    Edit
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
