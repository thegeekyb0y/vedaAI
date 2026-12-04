"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Image from "next/image";
import {
  Bell,
  ChevronDown,
  ArrowLeft,
  LayoutGrid,
  LogOut,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { CreditBadge } from "./CreditBadge";
import { WorkspaceSwitcher } from "./WorkspaceSwitcher";

const getTitle = (pathname: string): string => {
  if (pathname === "/assignments") return "Assignments";
  if (pathname === "/assignments/create") return "Create Assignment";
  if (pathname === "/blueprints") return "Blueprints";
  if (pathname === "/blueprints/new") return "New Blueprint";
  if (pathname.startsWith("/blueprints/")) return "Edit Blueprint";
  if (
    pathname.startsWith("/assignments/") &&
    pathname !== "/assignments/create"
  )
    return "Generated Paper";
  return "Workspace";
};

export interface TopbarWorkspace {
  id: string;
  name: string;
  slug: string;
  role: string;
}

interface TopbarProps {
  user: { name: string; email: string };
  workspaces: TopbarWorkspace[];
  activeWorkspaceId: string;
  credits: number;
}

export const Topbar = ({
  user,
  workspaces,
  activeWorkspaceId,
  credits,
}: TopbarProps) => {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const showBack = pathname !== "/assignments" && pathname !== "/";

  const handleSignOut = async () => {
    setMenuOpen(false);
    try {
      await authClient.signOut();
    } finally {
      router.replace("/sign-in");
      router.refresh();
    }
  };

  return (
    <header className="print-hidden fixed left-0 right-0 top-0 z-30 lg:left-[calc(var(--sidebar-width)+var(--shell-gap)+(var(--shell-pad)*2))] lg:right-[var(--shell-pad)] lg:top-[var(--shell-pad)]">
      {/* â”€â”€ Mobile: brand bar â”€â”€ */}
      <div className="relative mx-3 mt-3 flex h-14 items-center justify-between rounded-2xl bg-white px-4 shadow-[0_4px_24px_rgba(0,0,0,0.10)] lg:hidden">
        <div className="flex items-center gap-2">
          <Image
            src="/logo.avif"
            alt="VedaAI"
            width={32}
            height={32}
            priority
            className="h-8 w-8 object-contain"
          />
          <span className="text-[20px] font-bold tracking-tighter text-primary">
            VedaAI
          </span>
        </div>
        <div className="flex items-center gap-2">
          <CreditBadge initial={credits} />
          <button
            onClick={() => setMenuOpen((value) => !value)}
            className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full"
            aria-label={`Account menu for ${user.name}`}
            aria-expanded={menuOpen}
          >
            <Image
              src="/Avatar.png"
              alt={user.name}
              width={36}
              height={36}
              className="h-full w-full rounded-full object-cover"
            />
          </button>
        </div>

        {menuOpen && (
          <div className="absolute right-3 top-16 z-50 w-64 rounded-2xl border border-border bg-white p-2 shadow-lg">
            <div className="px-3 py-2">
              <p className="truncate text-sm font-semibold text-primary">
                {user.name}
              </p>
              <p className="truncate text-xs text-secondary">{user.email}</p>
            </div>
            <button
              onClick={() => void handleSignOut()}
              className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-danger transition-colors hover:bg-rose-50"
            >
              <LogOut size={15} />
              Sign out
            </button>
          </div>
        )}
      </div>

      <div className="mx-3 mt-2 flex h-11 items-center rounded-2xl px-3 shadow-[0_4px_24px_rgba(0,0,0,0.07)] lg:hidden">
        <button
          onClick={() => router.back()}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#f2f2f2] text-primary"
          aria-label="Go back"
        >
          <ArrowLeft size={15} strokeWidth={2.5} />
        </button>
        <p
          className="flex-1 truncate text-center text-[15px] font-semibold text-primary"
          style={{ marginRight: "2rem" }}
        >
          {getTitle(pathname)}
        </p>
      </div>

      {/* â”€â”€ Desktop â”€â”€ */}
      <div className="mx-auto hidden h-[var(--topbar-height)] items-center justify-between gap-4 rounded-2xl border border-white/60 bg-white/92 px-6 backdrop-blur lg:flex">
        <div className="flex min-w-0 items-center gap-3">
          {showBack && (
            <button
              onClick={() => router.back()}
              className="flex h-10 w-10 items-center justify-center rounded-full text-secondary transition-colors hover:text-primary"
              aria-label="Go back"
            >
              <ArrowLeft size={16} strokeWidth={2} />
            </button>
          )}
          <div className="flex min-w-0 items-center gap-3">
            <div className="hidden h-9 w-9 items-center justify-center text-muted sm:flex">
              <LayoutGrid size={16} strokeWidth={1.8} />
            </div>
            <p className="truncate text-[16px] font-semibold text-secondary">
              {getTitle(pathname)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <WorkspaceSwitcher
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
          />
          <CreditBadge initial={credits} />

          <button
            className="relative flex h-10 w-10 items-center justify-center rounded-full text-secondary transition-colors hover:text-primary"
            aria-label="Notifications"
          >
            <Bell size={19} strokeWidth={2.2} />
          </button>

          <div className="relative">
            <button
              onClick={() => setMenuOpen((value) => !value)}
              className="flex items-center gap-2 rounded-full bg-white py-1 pl-1 pr-2"
              aria-label={`Account menu for ${user.name}`}
              aria-expanded={menuOpen}
            >
              <Image
                src="/Avatar.png"
                alt={user.name}
                width={36}
                height={36}
                className="h-8 w-8 rounded-full object-cover"
              />
              <span className="hidden max-w-[10rem] truncate text-[13px] font-semibold text-primary sm:block">
                {user.name}
              </span>
              <ChevronDown size={16} strokeWidth={3} className="text-secondary" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-12 z-50 w-64 rounded-2xl border border-border bg-white p-2 shadow-lg">
                <div className="px-3 py-2">
                  <p className="truncate text-sm font-semibold text-primary">
                    {user.name}
                  </p>
                  <p className="truncate text-xs text-secondary">{user.email}</p>
                </div>
                <button
                  onClick={() => void handleSignOut()}
                  className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-danger transition-colors hover:bg-rose-50"
                >
                  <LogOut size={15} />
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

