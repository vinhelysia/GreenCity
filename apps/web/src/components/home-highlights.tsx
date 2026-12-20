"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";
import type {
  HomeStats,
  MarketplaceListing,
  PublicCleanupReport,
} from "@greencity/shared";
import { CountUp } from "@/components/count-up";
import { IconArrowRight, IconPackage } from "./eco-icons";
import { EmptyState } from "@/components/empty-state";
import { Link } from "@/i18n/routing";
import {
  fetchHomeStats,
  fetchMarketplaceListings,
  fetchPublicCleanupReports,
} from "@/lib/api";
import { formatCategoryName, formatDate, formatNumber, formatVnd } from "@/lib/format";

type LoadState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: T };

export function HomeImpact() {
  const t = useTranslations("home.highlights");
  const [state, setState] = useState<LoadState<HomeStats>>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    void fetchHomeStats().then((result) => {
      if (cancelled) return;
      setState(result.ok
        ? { status: "ready", data: result.data }
        : { status: "error", message: t("statsError") });
    });
    return () => {
      cancelled = true;
    };
  }, [t]);

  return (
    <section id="tac-dong" aria-label={t("impact")} className="border-t border-rule py-6">
      {state.status === "error" ? (
        <p role="alert" className="text-sm text-muted">{state.message}</p>
      ) : (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4" aria-busy={state.status === "loading"}>
          {([
            ["availableListings", "available"],
            ["scrapWeightKg", "weight"],
            ["verifiedCleanupReports", "verified"],
            ["totalPointsAwarded", "points"],
          ] as const).map(([field, label]) => (
            <div key={field} className="flex min-w-0 flex-col-reverse justify-end gap-1">
              <dt className="text-xs font-medium text-muted sm:text-sm">{t(label)}</dt>
              <dd className="text-primary font-display text-2xl font-bold tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-3xl">
                {state.status === "loading"
                  ? <span aria-hidden="true" className="skeleton block h-9 w-20" />
                  : <CountUp value={state.data[field]} />}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export function HomeHighlights({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const tHome = useTranslations("home");
  const tHighlights = useTranslations("home.highlights");
  const tCommon = useTranslations("common");

  const [listingsState, setListingsState] = useState<
    LoadState<MarketplaceListing[]>
  >({ status: "loading" });
  const [cleanupState, setCleanupState] = useState<
    LoadState<PublicCleanupReport[]>
  >({ status: "loading" });

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const res = await fetchMarketplaceListings({ limit: 4 });
      if (cancelled) return;
      if (!res.ok) {
        setListingsState({
          status: "error",
          message: tHighlights("listingsError"),
        });
      } else {
        setListingsState({ status: "ready", data: res.data.listings });
      }
    })();

    void (async () => {
      const res = await fetchPublicCleanupReports();
      if (cancelled) return;
      if (!res.ok) {
        setCleanupState({
          status: "error",
          message: tHighlights("reportsError"),
        });
      } else {
        setCleanupState({ status: "ready", data: res.data.reports });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [tHighlights]);

  return (
    <>
      <section id="tin-dang-noi-bat" aria-labelledby="lots-heading" className="py-8 sm:py-10">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4">
          <h2 id="lots-heading" className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            {tHighlights("verifiedListings")}
          </h2>
          <Link href="/cho-online" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary underline-offset-4 hover:underline">
            {tHome("exploreMarketplace")} <IconArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div role="status" aria-live="polite">
          {listingsState.status === "loading" ? (
            <div aria-hidden="true" className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-4">
              {[1, 2, 3, 4].map((item) => <div key={item} className="skeleton aspect-[5/3] mb-24" />)}
            </div>
          ) : listingsState.status === "error" ? (
            <EmptyState testId="featured-listings-error" title={listingsState.message}
              description={tHighlights("loadErrorDescription")} />
          ) : listingsState.data.length === 0 ? (
            <EmptyState testId="featured-listings-empty" title={tHighlights("noListings")}
              description={tHome("prop3")} />
          ) : (
            <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:gap-x-6 md:grid-cols-4">
              {listingsState.data.slice(0, 4).map((listing) => (
                <li key={listing.id} className="min-w-0">
                  <Link href={{ pathname: "/cho-online", query: { q: formatCategoryName(listing.categoryName, locale) } }}
                    className="group block [overflow-wrap:anywhere]">
                    <LotPhoto id={listing.id} />
                    <h3 className="mt-3 flex justify-between gap-1 font-display text-lg font-bold leading-tight tracking-tight text-ink group-hover:text-primary sm:text-xl">
                      {formatCategoryName(listing.categoryName, locale)}
                      <IconArrowRight className="mt-1 h-4 w-4 shrink-0 -rotate-45 text-primary" />
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed tabular-nums text-muted sm:text-sm">
                      {formatNumber(listing.estimatedWeightKg, locale)} kg ·{" "}
                      {formatVnd(listing.buyerPricePerKgVnd, locale)}{tCommon("perKg")}
                    </p>
                    <p className="mt-1 text-base font-bold tabular-nums text-primary">
                      <span className="sr-only">{tHighlights("estimate")} </span>
                      ≈ {formatVnd(listing.estimatedTotalVnd, locale)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <div className="grid gap-10 border-t border-rule py-10 lg:grid-cols-[1.3fr_1fr] lg:gap-16 lg:py-14">
        <section id="diem-rac-da-don" aria-labelledby="reports-heading" className="min-w-0">
          <h2 id="reports-heading" className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            {tHighlights("verifiedReports")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">{tHighlights("reportsNote")}</p>
          <div role="status" aria-live="polite" className="mt-5">
            {cleanupState.status === "loading" ? (
              <div aria-hidden="true" className="grid grid-cols-2 gap-5">
                <div className="skeleton aspect-[4/3]" />
                <div className="skeleton aspect-[4/3]" />
              </div>
            ) : cleanupState.status === "error" ? (
              <EmptyState testId="public-cleanup-reports-error" title={cleanupState.message}
                description={tHighlights("loadErrorDescription")} />
            ) : cleanupState.data.length === 0 ? (
              <EmptyState testId="public-cleanup-reports-empty" title={tHighlights("noReports")}
                description={tHome("communityDesc")} />
            ) : (
              <ul className="grid gap-5 sm:grid-cols-2">
                {cleanupState.data.slice(0, 2).map((report) => {
                  const place = [report.district, report.city].filter(Boolean).join(", ");
                  return (
                    <li key={report.id} className="min-w-0 [overflow-wrap:anywhere]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/api${report.photoPath}`} alt="" loading="lazy"
                        className="aspect-[4/3] w-full rounded-md bg-paper-3 object-cover" />
                      <p className="mt-3 text-sm font-medium leading-relaxed">{report.description}</p>
                      <p className="mt-1 text-xs text-muted">
                        {place ? `${place} · ` : ""}
                        {tHighlights("verifiedOn", { date: formatDate(report.verifiedAt, locale) })}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
        {children}
      </div>
    </>
  );
}

function LotPhoto({ id }: { id: string }) {
  const [unavailable, setUnavailable] = useState(false);
  return (
    <div className="grid aspect-[5/3] place-items-center overflow-hidden rounded-md bg-paper-2">
      {unavailable ? (
        <IconPackage className="h-9 w-9 text-primary" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/marketplace/listings/${id}/photo`} alt="" loading="lazy"
          onError={() => setUnavailable(true)}
          className="h-full min-h-0 w-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105" />
      )}
    </div>
  );
}
