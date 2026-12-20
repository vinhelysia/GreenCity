import { AuthEntryLink } from "@/components/auth-entry-link";
import { useTranslations } from "next-intl";
import { APP_NAME } from "@greencity/shared";
import { Link } from "@/i18n/routing";
import { NAV_LINKS } from "./nav-links";

export function SiteFooter() {
  const tFooter = useTranslations("footer");
  const tNav = useTranslations("navigation");

  return (
    <footer className="mt-auto border-t border-edge bg-card text-ink">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-7 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="flex shrink-0 items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" className="h-8 w-8" />
          <span className="font-display text-xl font-bold tracking-tight text-primary">{APP_NAME}</span>
          <span className="text-xs text-muted">© {new Date().getFullYear()}</span>
        </div>
        <nav aria-label={tFooter("navigation")} className="min-w-0">
          <ul className="flex flex-wrap gap-x-5 md:justify-end">
            {NAV_LINKS.map(({ href, key, label }) => (
              <li key={href}>
                <Link
                  href={href}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-muted transition-colors hover:text-primary hover:underline"
                >
                  {tNav(key as any) || label}
                </Link>
              </li>
            ))}
            <li>
              <AuthEntryLink
                href="/dang-ky"
                className="inline-flex min-h-11 items-center text-sm font-medium text-muted transition-colors hover:text-primary hover:underline"
              >
                {tFooter("register")}
              </AuthEntryLink>
            </li>
            <li>
              <AuthEntryLink
                href="/dang-nhap"
                className="inline-flex min-h-11 items-center text-sm font-medium text-muted transition-colors hover:text-primary hover:underline"
              >
                {tFooter("login")}
              </AuthEntryLink>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
