"use client";

import { AuthEntryLink } from "@/components/auth-entry-link";

import { useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { usePickupUpdates } from "@/components/providers";
import { Link, usePathname } from "@/i18n/routing";

/**
 * Header auth control: login CTA when signed out, identity + logout when signed in.
 * Session presence comes only from AuthProvider (GET /api/auth/me) — never from cookies.
 */
export function HeaderLoginLink() {
  const pathname = usePathname();
  const { user, status, logout } = useAuth();
  const { updates } = usePickupUpdates();
  const unread = updates.filter((row) => row.unread).length;
  const tPickup = useTranslations("pickup");
  const tNav = useTranslations("navigation");
  const tAuth = useTranslations("auth");
  const tFooter = useTranslations("footer");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const logoutInFlight = useRef(false);

  const handleLogout = useCallback(async () => {
    if (logoutInFlight.current) return;

    logoutInFlight.current = true;
    setIsLoggingOut(true);
    setLogoutFailed(false);
    try {
      const result = await logout();
      setLogoutFailed(!result.ok);
    } catch {
      // Do not expose unexpected client or server details in the header.
      setLogoutFailed(true);
    } finally {
      logoutInFlight.current = false;
      setIsLoggingOut(false);
    }
  }, [logout]);

  const cleanPath = pathname?.replace(/^\/en(?=\/|$)/, "") || "/";
  const loginActive = cleanPath === "/dang-nhap";
  const registerActive = cleanPath === "/dang-ky";
  const accountActive = cleanPath === "/tai-khoan" || cleanPath === "/account";

  if (status === "loading") {
    return (
      <span
        className="inline-flex min-h-11 min-w-[5.5rem] shrink-0 items-center justify-center rounded-md border border-rule bg-paper-2 px-3 py-2 text-sm text-muted"
        aria-hidden="true"
      >
        …
      </span>
    );
  }

  if (status === "authenticated" && user) {
    const label = user.displayName?.trim() || user.email;
    // Array.from, not charAt: a name that starts with an astral character
    // (emoji, some CJK) would otherwise render half a surrogate pair.
    const initial = (Array.from(label)[0] ?? "?").toUpperCase();
    const isAdmin = user.roles.includes("ADMIN");
    return (
      <div className="relative flex min-w-0 items-center gap-2">
        {isAdmin ? (
          <Link
            href="/admin/giao-dich"
            data-testid="header-admin"
            aria-current={cleanPath.startsWith("/admin") ? "page" : undefined}
            className={[
              "header-admin inline-flex min-h-11 shrink-0 whitespace-nowrap items-center justify-center rounded-md px-2 py-2 text-sm font-medium transition-colors duration-quick ease-out xl:px-3",
              cleanPath.startsWith("/admin")
                ? "text-primary font-bold underline decoration-primary decoration-2 underline-offset-4"
                : "text-muted hover:text-ink",
            ].join(" ")}
          >
            {tNav("admin")}
          </Link>
        ) : null}
        <Link
          href="/tai-khoan"
          aria-current={accountActive ? "page" : undefined}
          className={[
            // A fixed avatar chip at every width. The name used to be the one
            // shrinkable item in the row, and with the admin link and points
            // pill beside it it was squeezed to its 44px floor at every desktop
            // width — a name cut to "D" or "Duy …" reads as a rendering bug.
            // The full name stays in the tooltip and the accessible name.
            "relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-sm font-bold transition-colors duration-quick ease-out",
            accountActive
              ? "border-primary bg-primary text-white"
              : "border-primary-soft bg-primary-soft text-primary hover:border-primary",
          ].join(" ")}
          title={label === user.email ? user.email : `${label} · ${user.email}`}
          data-testid="header-account"
        >
          <span aria-hidden="true">{initial}</span>
          <span className="sr-only">{tNav("account")}: </span>
          <span data-testid="header-user-label" className="sr-only">
            {label}
          </span>
          <span aria-live="polite" className="sr-only">
            {unread > 0 ? tPickup("unread", { count: unread }) : ""}
          </span>
          {unread > 0 && (
            <span data-testid="pickup-unread" aria-hidden="true" className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-warm-700 px-1 text-xs font-bold text-white ring-2 ring-card">
              {unread}
            </span>
          )}
        </Link>
        <button
          type="button"
          data-testid="header-logout"
          disabled={isLoggingOut}
          aria-busy={isLoggingOut}
          aria-describedby={logoutFailed ? "header-logout-error" : undefined}
          className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center justify-center min-w-11 rounded-lg border border-edge bg-card px-2 py-2 text-sm font-medium text-ink transition-colors duration-quick ease-out hover:border-primary hover:text-primary disabled:cursor-wait disabled:opacity-70 sm:px-3"
          onClick={() => {
            void handleLogout();
          }}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 sm:hidden lg:max-xl:block">
            <path d="M10 4H4v16h6M10 12h11m-5-5 5 5-5 5" />
          </svg>
          <span className="sr-only sm:not-sr-only lg:max-xl:sr-only">
            {isLoggingOut ? tAuth("signingOut") : tAuth("signOut")}
          </span>
        </button>
        {logoutFailed ? (
          <p
            id="header-logout-error"
            role="alert"
            className="absolute right-0 top-full z-10 mt-2 w-64 rounded-md border border-edge bg-paper p-3 text-sm leading-relaxed text-red-800 shadow-eco-sm"
          >
            {tAuth("logoutFailed")}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      <AuthEntryLink
        href="/dang-ky"
        aria-current={registerActive ? "page" : undefined}
        className={[
          "hidden min-h-11 shrink-0 whitespace-nowrap items-center justify-center rounded-xl px-3 py-2 text-sm font-semibold transition-colors duration-quick ease-out sm:inline-flex",
          registerActive
            ? "text-primary font-bold"
            : "text-muted hover:text-ink",
        ].join(" ")}
      >
        {tFooter("register")}
      </AuthEntryLink>
      <AuthEntryLink
        href="/dang-nhap"
        aria-current={loginActive ? "page" : undefined}
        data-testid="header-login"
        className={[
          "inline-flex min-h-11 shrink-0 whitespace-nowrap items-center justify-center rounded-lg px-2.5 py-2 text-sm font-semibold sm:px-4 transition-colors duration-quick ease-out shadow-eco-sm",
          loginActive
            ? "bg-primary-hover text-white"
            : "bg-primary text-white hover:bg-primary-hover",
        ].join(" ")}
      >
        {tFooter("login")}
      </AuthEntryLink>
    </div>
  );
}
