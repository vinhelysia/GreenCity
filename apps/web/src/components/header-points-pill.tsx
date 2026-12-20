"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useAuth } from "@/components/auth-provider";
import { IconPoints } from "@/components/eco-icons";
import { fetchMyPoints } from "@/lib/api";
import { formatNumber } from "@/lib/format";

/** Warm anchor in the header: reward points balance, shown only when signed in. */
export function HeaderPointsPill() {
  const { status: authStatus } = useAuth();
  const locale = useLocale();
  const tCommon = useTranslations("common");
  const [balance, setBalance] = useState<number | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const refresh = () => setRevision(n => n + 1);
    window.addEventListener("greencity:points", refresh);
    return () => window.removeEventListener("greencity:points", refresh);
  }, []);

  useEffect(() => {
    if (authStatus !== "authenticated") {
      setBalance(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      // The header needs only a balance, never a full ledger. Keep this compact
      // authenticated read bounded just like the account dashboard snapshots.
      const res = await fetchMyPoints({ limit: 1 });
      if (!cancelled && res.ok) setBalance(res.data.balance);
    })();
    return () => {
      cancelled = true;
    };
  }, [authStatus, revision]);

  if (authStatus !== "authenticated" || balance === null) return null;

  return (
    // ponytail: the authenticated header row (nav + language + admin link +
    // avatar + logout) is already tight at common desktop widths, so this
    // decorative pill only claims space once there's clearly room for it.
    <span className="hidden h-9 shrink-0 items-center gap-1.5 rounded-full border border-warm-100 bg-warm-100 px-3 text-[13px] font-bold text-warm-900 min-[1400px]:inline-flex">
      <IconPoints className="h-4 w-4 text-warm-600" />
      {tCommon("pointsVal", { count: formatNumber(balance, locale) })}
    </span>
  );
}
