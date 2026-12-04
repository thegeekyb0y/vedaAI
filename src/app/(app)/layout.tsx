import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { ensureActiveWorkspace, type SessionLike } from "@/server/auth/provision";
import { listWorkspaces } from "@/server/db/workspaces";
import { getCreditBalance } from "@/server/db/credits";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/TopBar";
import { AuthWatcher } from "@/components/auth/AuthWatcher";

export const dynamic = "force-dynamic";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getAuth().api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect("/sign-in");
  }

  const workspaceId = await ensureActiveWorkspace(
    session as unknown as SessionLike,
  );

  const [workspaces, credits] = await Promise.all([
    listWorkspaces(session.user.id),
    getCreditBalance(workspaceId),
  ]);

  const active = workspaces.find(
    (workspace) => workspace.id === workspaceId,
  );

  const shellWorkspaces = workspaces.map((workspace) => ({
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    role: workspace.role,
  }));

  return (
    <>
      <AuthWatcher />
      <Sidebar
        workspaceName={active?.name ?? "Workspace"}
        workspaceRole={active?.role ?? "member"}
        userName={session.user.name}
      />
      <div className="min-h-screen lg:pl-[calc(var(--sidebar-width)+var(--shell-gap)+(var(--shell-pad)*2))]">
        <Topbar
          user={{ name: session.user.name, email: session.user.email }}
          workspaces={shellWorkspaces}
          activeWorkspaceId={workspaceId}
          credits={credits.balance}
        />
        <main className="min-h-screen px-3 pb-28 pt-32 sm:px-4 lg:px-[var(--shell-pad)] lg:pb-10 lg:pr-[var(--shell-pad)] lg:pt-[calc(var(--topbar-height)+var(--shell-gap)+var(--shell-pad))]">
          {children}
        </main>
      </div>
    </>
  );
}
