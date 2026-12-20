"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { PickupUpdates } from "@greencity/shared";
import { AuthProvider, useAuth } from "@/components/auth-provider";
import { fetchPickupUpdates } from "@/lib/api";
import { usePathname } from "@/i18n/routing";

type Pickup = PickupUpdates["updates"][number];
type Feed = {
  updates: (Pickup & { unread: boolean })[];
  failed: boolean;
  markRead: (reservationId?: string) => void;
  retry: () => void;
};
const PickupContext = createContext<Feed | null>(null);

export function usePickupUpdates() {
  const feed = useContext(PickupContext);
  if (!feed) throw new Error("Missing pickup provider");
  return feed;
}

function version(update: Pickup) {
  return `${update.reservationId}:${update.updatedAt}:${update.status}`;
}

function readVersions(key: string): string[] {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(values) ? values.filter((value) => typeof value === "string") : [];
  } catch {
    return [];
  }
}

function PickupProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const owner = user?.id;
  const pathname = usePathname();
  const [run, setRun] = useState(0);
  const [snapshot, setSnapshot] = useState<PickupUpdates>();
  const [failed, setFailed] = useState(false);
  const [seen, setSeen] = useState<string[]>([]);
  const key = `greencity.readPickups:${owner}`;

  useEffect(() => {
    if (!owner) return;
    setSeen(readVersions(key));
    function sync(event: StorageEvent) {
      if (event.key === key) setSeen(readVersions(key));
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key, owner]);

  useEffect(() => {
    if (!owner) {
      setSnapshot(undefined);
      setFailed(false);
      return;
    }
    let cancelled = false;
    let pending = false;
    const refresh = async () => {
      if (document.hidden || pending) return;
      pending = true;
      const result = await fetchPickupUpdates();
      pending = false;
      if (cancelled) return;
      // Another tab can change the session cookie while this tab is open.
      if (result.ok && result.data.userId === owner) {
        setSnapshot(result.data);
        setFailed(false);
      } else {
        if (result.ok || result.status === 401) setSnapshot(undefined);
        setFailed(true);
      }
    };
    void refresh();
    const interval = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [owner, pathname, run]);

  const rows = snapshot && snapshot.userId === owner ? snapshot.updates : [];
  const updates = rows.map((row) => ({ ...row, unread: !seen.includes(version(row)) }));

  function markRead(reservationId?: string) {
    // Persist only opaque version identifiers, never the pickup details.
    const next = updates
      .filter((row) => !reservationId || !row.unread || row.reservationId === reservationId)
      .map(version);
    setSeen(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // The current tab still reflects the action with storage disabled.
    }
  }

  return (
    <PickupContext.Provider value={{ updates, failed, markRead, retry: () => setRun((n) => n + 1) }}>
      {children}
    </PickupContext.Provider>
  );
}

/** Client providers tree for the App Router layout. */
export function Providers({ children }: { children: ReactNode }) {
  return <AuthProvider><PickupProvider>{children}</PickupProvider></AuthProvider>;
}
