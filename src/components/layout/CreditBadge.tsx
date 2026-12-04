"use client";

import { useEffect, useState } from "react";
import { Coins } from "lucide-react";
import { getCredits } from "@/features/assignments/api";

export const CreditBadge = ({ initial }: { initial: number }) => {
  const [balance, setBalance] = useState(initial);

  useEffect(() => {
    let cancelled = false;

    const refresh = async () => {
      try {
        const data = await getCredits();
        if (!cancelled) setBalance(data.balance);
      } catch {
        // Keep the last known balance.
      }
    };

    const onRefresh = () => {
      void refresh();
    };

    window.addEventListener("credits:refresh", onRefresh);
    const interval = window.setInterval(() => void refresh(), 60_000);

    return () => {
      cancelled = true;
      window.removeEventListener("credits:refresh", onRefresh);
      window.clearInterval(interval);
    };
  }, []);

  return (
    <span className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-white px-3 text-[12px] font-semibold text-primary">
      <Coins size={14} className="text-orange" />
      <span>{balance}</span>
      <span className="hidden text-[11px] font-medium text-secondary sm:inline">
        credits
      </span>
    </span>
  );
};
