"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type {
  HomeStats,
  MarketplaceListing,
  PublicCleanupReport,
} from "@greencity/shared";
import { CountUp } from "@/components/count-up";
import { IconDumpster, IconPackage, IconPoints, IconShieldCheck } from "./eco-icons";
import { EmptyState } from "@/components/empty-state";
import { Section } from "@/components/section";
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
    <section id="tac-dong" aria-label={t("impact")} className="impact-ribbon px-2 py-6 text-white sm:px-6">
      {state.status === "error" ? (
        <p role="alert" className="text-sm text-white">{state.message}</p>
      ) : (
        <dl className="grid grid-cols-2 gap-y-6 md:grid-cols-4" aria-busy={state.status === "loading"}>
          {([
            ["availableListings", "available", IconPackage],
            ["scrapWeightKg", "weight", IconDumpster],
            ["verifiedCleanupReports", "verified", IconShieldCheck],
            ["totalPointsAwarded", "points", IconPoints],
          ] as const).map(([field, label, Icon]) => (
            <div key={field} className="flex min-w-0 flex-col-reverse justify-end gap-1 border-white/20 px-2 text-center even:border-l md:[&:not(:first-child)]:border-l">
              <dt className="text-xs font-medium text-white/90 sm:text-sm">{t(label)}</dt>
              <dd className="flex items-center justify-center gap-2 font-display text-2xl font-bold tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-3xl">
                <Icon className="h-6 w-6 shrink-0 text-[#d0f38d]" />
                {state.status === "loading"
                  ? <span aria-hidden="true" className="skeleton mx-auto block h-9 w-20" />
                  : <CountUp value={state.data[field]} />}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export function HomeHighlights() {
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
    <div className="min-w-0">
      <Section
        id="tin-dang-noi-bat"
        title={locale === "en" ? "Available on Marketplace" : "Đang bán trên chợ"}
        tone="ruled"
        lede={tHome("prop3")}
      >
        <div role="status" aria-live="polite" className="min-w-0">
          {listingsState.status === "loading" ? (
            <div
              aria-hidden="true"
              className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-edge bg-rule sm:grid-cols-2"
            >
              <div className="skeleton h-28 w-full" />
              <div className="skeleton h-28 w-full" />
            </div>
          ) : listingsState.status === "error" ? (
            <EmptyState
              testId="featured-listings-error"
              title={listingsState.message}
              description={tHighlights("loadErrorDescription")}
            />
          ) : listingsState.data.length === 0 ? (
            <EmptyState
              testId="featured-listings-empty"
              title={locale === "en" ? "No listings available" : "Chưa có tin đăng nào"}
              description={tHighlights("noListings")}
            />
          ) : (
            <div className="min-w-0 space-y-5">
              <ul className="grid min-w-0 grid-cols-1 gap-px overflow-hidden rounded-md border border-edge bg-rule sm:grid-cols-2">
                {listingsState.data.slice(0, 4).map((listing) => (
                  <li
                    key={listing.id}
                    className="flex min-w-0 flex-col justify-between gap-3 bg-paper p-5"
                  >
                    <div className="min-w-0">
                      <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
                        {formatCategoryName(listing.categoryName, locale)}
                      </h3>
                      <p className="mt-1 text-sm tabular-nums text-muted">
                        {formatNumber(listing.estimatedWeightKg, locale)} kg ·{" "}
                        {formatVnd(listing.buyerPricePerKgVnd, locale)}
                        {tCommon("perKg")}
                      </p>
                    </div>
                    <p className="font-display text-xl font-bold tabular-nums text-warm-600">
                      {formatVnd(listing.estimatedTotalVnd, locale)}
                    </p>
                  </li>
                ))}
              </ul>
              <Link
                href="/cho-online"
                className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
              >
                {locale === "en" ? "View all on Marketplace →" : "Xem tất cả trên Chợ online →"}
              </Link>
            </div>
          )}
        </div>
      </Section>

      <Section
        id="diem-rac-da-don"
        title={locale === "en" ? "Verified Dumping Sites" : "Điểm rác đã được xác minh"}
        tone="ruled"
        lede={
          locale === "en"
            ? "Citizens submit photo evidence, which management verifies against local reports."
            : "Người dân gửi ảnh, ban quản lý đối chiếu và xác nhận là có thật. Việc thu gom do đơn vị vệ sinh của địa phương thực hiện, GreenCity chưa điều phối phần đó."
        }
        className="mt-12 sm:mt-16"
      >
        <div role="status" aria-live="polite" className="min-w-0">
          {cleanupState.status === "loading" ? (
            <div
              aria-hidden="true"
              className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
            >
              <div className="skeleton h-56 w-full" />
              <div className="skeleton h-56 w-full" />
              <div className="skeleton h-56 w-full" />
            </div>
          ) : cleanupState.status === "error" ? (
            <EmptyState
              testId="public-cleanup-reports-error"
              title={cleanupState.message}
              description={tHighlights("loadErrorDescription")}
            />
          ) : cleanupState.data.length === 0 ? (
            <EmptyState
              testId="public-cleanup-reports-empty"
              title={locale === "en" ? "No verified reports yet" : "Chưa có báo cáo nào được xác minh"}
              description={tHighlights("noReports")}
            />
          ) : (
            <ul className="grid min-w-0 grid-cols-1 gap-5 sm:grid-cols-2">
              {cleanupState.data.slice(0, 2).map((report) => {
                const place = [report.district, report.city]
                  .filter(Boolean)
                  .join(", ");
                return (
                  <li key={report.id} className="min-w-0">
                    <div className="aspect-[4/3] w-full overflow-hidden rounded-md border border-edge bg-paper-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api${report.photoPath}`}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <p className="mt-3 text-sm font-medium leading-relaxed text-ink">
                      {report.description}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {place ? `${place} · ` : ""}
                      {locale === "en" ? "verified " : "xác minh "}
                      {formatDate(report.verifiedAt, locale)}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Section>
    </div>
  );
}
