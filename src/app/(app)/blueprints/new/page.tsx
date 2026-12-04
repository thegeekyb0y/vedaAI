import { BlueprintBuilder } from "@/components/blueprints/BlueprintBuilder";

export const dynamic = "force-dynamic";

export default async function NewBlueprintPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string }>;
}) {
  const { template } = await searchParams;
  return <BlueprintBuilder templateKey={template} />;
}
