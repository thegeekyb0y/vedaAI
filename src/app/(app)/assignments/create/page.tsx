import { CreateAssignmentClient } from "./client";

export const dynamic = "force-dynamic";

export default async function CreateAssignmentPage({
  searchParams,
}: {
  searchParams: Promise<{ blueprint?: string }>;
}) {
  const { blueprint } = await searchParams;
  return <CreateAssignmentClient blueprintId={blueprint} />;
}
