"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Central handler for expired sessions. `apiFetch` dispatches this event
 * instead of hard-navigating, keeping router state consistent.
 */
export const AuthWatcher = () => {
  const router = useRouter();

  useEffect(() => {
    const onUnauthorized = () => {
      router.replace("/sign-in");
      router.refresh();
    };

    window.addEventListener("auth:unauthorized", onUnauthorized);
    return () =>
      window.removeEventListener("auth:unauthorized", onUnauthorized);
  }, [router]);

  return null;
};
