import { Suspense } from "react";
import { APP_NAME } from "@greencity/shared";
import { Link } from "@/i18n/routing";
import { HeaderLoginLink } from "./header-login-link";
import { HeaderPointsPill } from "./header-points-pill";
import { LanguageSwitcher } from "./language-switcher";
import { SiteNav } from "./site-nav";

function LanguageSwitcherFallback() {
  return (
    <div
      aria-hidden="true"
      className="inline-flex h-9 w-[4.75rem] items-center rounded-lg border border-edge bg-paper-2 p-0.5 shadow-eco-sm"
    />
  );
}

/** Application header: eco identity left, navigation middle, language selection + auth right. */
export function SiteHeader() {
  return (
    <header className="site-header sticky top-0 z-50 border-b border-edge bg-card">
      <div className="mx-auto flex h-[var(--header-height,4rem)] w-full max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 min-[1400px]:has-[.header-admin]:max-w-7xl">
        <Link
          href="/"
          className="group inline-flex shrink-0 items-center gap-1.5 rounded-lg text-ink transition-transform hover:scale-[1.01]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" className="h-9 w-9 shrink-0" />
          <span className="site-wordmark font-display text-lg font-extrabold tracking-tight text-primary sm:text-xl">
            {APP_NAME}
          </span>
        </Link>

        <div className="flex min-w-0 items-center gap-2 sm:gap-3 xl:gap-4">
          <SiteNav />
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="hidden sm:block shrink-0">
              <Suspense fallback={<LanguageSwitcherFallback />}>
                <LanguageSwitcher />
              </Suspense>
            </div>
            <HeaderPointsPill />
            <HeaderLoginLink />
          </div>
        </div>
      </div>
    </header>
  );
}
