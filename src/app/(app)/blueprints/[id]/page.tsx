import { BlueprintBuilder } from "@/components/blueprints/BlueprintBuilder";

export const dynamic = "force-dynamic";

export default async function EditBlueprintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <BlueprintBuilder blueprintId={id} />;
}
