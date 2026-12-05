import { CreateAssignmentClient } from "./client";

export const dynamic = "force-dynamic";

export default async function CreateAssignmentPage({
  searchParams,
}: {
  searchParams: Promise<{ blueprint?: string; source?: string }>;
}) {
  const { blueprint, source } = await searchParams;
  return (
    <CreateAssignmentClient
      blueprintId={blueprint}
      initialSourceId={source}
    />
  );
}
