"use client";

import { useState } from "react";
import { Building2, ChevronDown } from "lucide-react";

interface WorkspaceOption {
  id: string;
  name: string;
  role: string;
}

export const WorkspaceSwitcher = ({
  workspaces,
  activeWorkspaceId,
}: {
  workspaces: WorkspaceOption[];
  activeWorkspaceId: string;
}) => {
  const [value, setValue] = useState(activeWorkspaceId);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  const change = async (next: string) => {
    setValue(next);
    setPending(true);
    setFailed(false);

    try {
      const response = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: next }),
      });

      if (!response.ok) throw new Error("Could not switch workspace");

      window.location.reload();
    } catch {
      setValue(activeWorkspaceId);
      setFailed(true);
      setPending(false);
    }
  };

  const active = workspaces.find((workspace) => workspace.id === value);

  if (workspaces.length <= 1) {
    return (
      <span className="hidden items-center gap-2 rounded-full border border-border bg-white px-3 py-2 text-[13px] font-semibold text-primary sm:inline-flex">
        <Building2 size={15} className="text-secondary" />
        <span className="max-w-[14rem] truncate">
          {active?.name ?? "Workspace"}
        </span>
      </span>
    );
  }

  return (
    <div className="relative hidden sm:block">
      <Building2
        size={15}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-secondary"
      />
      <select
        aria-label="Switch workspace"
        value={value}
        disabled={pending}
        onChange={(event) => void change(event.target.value)}
        className="h-9 max-w-[16rem] appearance-none rounded-full border border-border bg-white pl-9 pr-8 text-[13px] font-semibold text-primary outline-none transition-colors focus:border-primary disabled:opacity-60"
      >
        {workspaces.map((workspace) => (
          <option key={workspace.id} value={workspace.id}>
            {workspace.name}
          </option>
        ))}
      </select>
      <ChevronDown
        size={14}
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-secondary"
      />
      {failed && (
        <span className="absolute left-0 top-11 whitespace-nowrap text-[11px] text-danger">
          Could not switch workspace
        </span>
      )}
    </div>
  );
};
