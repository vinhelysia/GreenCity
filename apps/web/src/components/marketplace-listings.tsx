"use client";

import { AuthEntryLink } from "@/components/auth-entry-link";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MarketplaceListing } from "@greencity/shared";
import { useAuth } from "@/components/auth-provider";
import { useRouter } from "@/i18n/routing";
import {
  BuyerPassPanel,
  type SubscriptionLoad,
} from "@/components/buyer-pass-panel";
import { EcoBadge } from "@/components/eco-badge";
import { EmptyState } from "@/components/empty-state";
import {
  checkAuthExpiry,
  fetchMarketplaceListings,
  fetchSubscriptionState,
  marketplaceErrorMessage,
  reserveListing,
} from "@/lib/api";
import { formatCategoryName, formatNumber, formatVnd } from "@/lib/format";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: MarketplaceListing[]; nextCursor?: string };

export function MarketplaceListings() {
  const locale = useLocale();
  const tMkt = useTranslations("marketplace");
  const tCommon = useTranslations("common");
  const { status: authStatus, clearSessionAndRedirect } = useAuth();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [load, setLoad] = useState<SubscriptionLoad>({ kind: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const loadMorePending = useRef(false);
  const eligible: "unknown" | "error" | "eligible" | "not-eligible" =
    authStatus !== "authenticated"
      ? "unknown"
      : load.kind === "error"
        ? "error"
        : load.kind === "loading"
          ? "unknown"
          : load.state.eligible
            ? "eligible"
            : "not-eligible";

  const loadListings = useCallback(async () => {
    setState({ status: "loading" });
    setLoadMoreError(null);
    const result = await fetchMarketplaceListings();
    if (!result.ok) {
      setState({ status: "error", message: marketplaceErrorMessage(result.error, locale) });
      return;
    }
    setState({
      status: "ready",
      data: result.data.listings,
      nextCursor: result.data.nextCursor,
    });
  }, [locale]);

  useEffect(() => {
    void loadListings();
  }, [loadListings]);

  const loadMore = useCallback(async () => {
    if (
      loadMorePending.current ||
      state.status !== "ready" ||
      !state.nextCursor
    ) {
      return;
    }
    const cursor = state.nextCursor;
    loadMorePending.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);

    try {
      const result = await fetchMarketplaceListings({ cursor });
      if (!result.ok) {
        setLoadMoreError(tCommon("loadMoreError"));
        return;
      }
      setState((previous) => {
        if (previous.status !== "ready" || previous.nextCursor !== cursor) {
          return previous;
        }
        return {
          status: "ready",
          data: [...previous.data, ...result.data.listings],
          nextCursor: result.data.nextCursor,
        };
      });
    } finally {
      loadMorePending.current = false;
      setLoadingMore(false);
    }
  }, [state, tCommon]);

  const [subscriptionRun, setSubscriptionRun] = useState(0);
  const refreshSubscription = useCallback(() => {
    setSubscriptionRun((n) => n + 1);
  }, []);

  useEffect(() => {
    if (authStatus !== "authenticated") {
      setLoad({ kind: "loading" });
      return;
    }
    let cancelled = false;
    (async () => {
      setLoad({ kind: "loading" });
      const result = checkAuthExpiry(
        await fetchSubscriptionState(),
        clearSessionAndRedirect,
      );
      if (cancelled) return;
      setLoad(
        result.ok ? { kind: "ready", state: result.data } : { kind: "error" },
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [authStatus, clearSessionAndRedirect, subscriptionRun]);

  return (
    <div className="min-w-0 space-y-6">
      <BuyerPassPanel load={load} onSubscriptionChange={refreshSubscription} />

      <h2 className="font-display text-xl font-bold tracking-tight text-ink">
        {tMkt("lots")}
      </h2>
      <div className="min-w-0">
        {state.status === "loading" ? (
          <div role="status" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <span className="sr-only">{tCommon("loading")}</span>
            <div className="skeleton h-64 w-full" />
            <div className="skeleton h-64 w-full" />
            <div className="skeleton h-64 w-full" />
          </div>
        ) : state.status === "error" ? (
          <div>
            <p role="alert" className="text-sm leading-relaxed text-red-800">
              {state.message}
            </p>
            <button type="button" onClick={() => void loadListings()} className="mt-2 min-h-11 rounded-lg border border-edge bg-card px-4 text-sm font-semibold text-primary">
              {tCommon("retry")}
            </button>
          </div>
        ) : state.data.length === 0 ? (
          <EmptyState
            testId="cho-online-listings-empty"
            title={locale === "en" ? "No listings available" : "Chưa có tin đăng"}
            description={tMkt("noListings")}
          />
        ) : (
          <>
            <ul className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {state.data.map((listing) => (
                <ListingCard
                  key={listing.id}
                  listing={listing}
                  authStatus={authStatus}
                  eligible={eligible}
                  clearSessionAndRedirect={clearSessionAndRedirect}
                  onSubscriptionChange={refreshSubscription}
                />
              ))}
            </ul>
            {state.nextCursor ? (
              <div
                aria-busy={loadingMore}
                className="mt-5 flex flex-col items-start gap-2"
              >
                <button
                  type="button"
                  data-testid="marketplace-listings-load-more"
                  disabled={loadingMore}
                  onClick={() => void loadMore()}
                  className="inline-flex min-h-11 items-center justify-center rounded-md border border-edge bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-accent disabled:opacity-60"
                >
                  {loadingMore ? tCommon("loadingMore") : tCommon("loadMore")}
                </button>
                {loadMoreError ? (
                  <p
                    role="alert"
                    data-testid="marketplace-listings-load-more-error"
                    className="text-sm text-red-800"
                  >
                    {loadMoreError}
                  </p>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

function ListingCard({
  listing,
  authStatus,
  eligible,
  clearSessionAndRedirect,
  onSubscriptionChange,
}: {
  listing: MarketplaceListing;
  authStatus: "loading" | "authenticated" | "unauthenticated";
  eligible: "unknown" | "error" | "eligible" | "not-eligible";
  clearSessionAndRedirect: () => void;
  onSubscriptionChange: () => void;
}) {
  const locale = useLocale();
  const tMkt = useTranslations("marketplace");
  const tStatus = useTranslations("status");
  const router = useRouter();
  const [unavailable, setUnavailable] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [reserving, setReserving] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);

  async function onReserve() {
    if (reserving || unavailable) return;
    setReserving(true);
    setRowError(null);
    const result = checkAuthExpiry(
      await reserveListing(listing.id),
      clearSessionAndRedirect,
    );
    if (!result.ok) {
      setReserving(false);
      // Keep the failed lot in place. Reloading page one would erase the
      // explanation and all the pages the buyer has already opened.
      if (result.error.code === "LISTING_NOT_AVAILABLE") {
        setUnavailable(true);
        setRowError(result.status === 409
          ? marketplaceErrorMessage(result.error, locale)
          : tMkt("unavailable"));
      } else if (result.error.code === "SUBSCRIPTION_REQUIRED") {
        onSubscriptionChange();
      } else {
        setRowError(marketplaceErrorMessage(result.error, locale));
      }
      return;
    }
    router.push({ pathname: "/tai-khoan", query: { reservation: result.data.reservationId } });
  }

  return (
    <li className="flex min-w-0 flex-col gap-4 rounded-2xl border border-edge bg-card p-4 [overflow-wrap:anywhere] sm:p-5">
      <div className="flex min-w-0 items-center gap-3">
        {!photoFailed && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/marketplace/listings/${listing.id}/photo`}
            alt={
              locale === "en"
                ? `Photo of ${formatCategoryName(listing.categoryName, locale)}`
                : `Ảnh ${formatCategoryName(listing.categoryName, locale)}`
            }
            loading="lazy"
            onError={() => setPhotoFailed(true)}
            className="h-20 w-20 shrink-0 rounded-lg bg-mint-surface object-cover lg:h-24 lg:w-24"
          />
        )}
        <div className="min-w-0">
          <h3 className="font-display text-xl font-bold leading-tight tracking-tight text-ink">
            {formatCategoryName(listing.categoryName, locale)}
          </h3>
          <p className="mt-1 text-sm font-medium tabular-nums text-primary">
            {formatNumber(listing.estimatedWeightKg, locale)} kg · {formatVnd(listing.buyerPricePerKgVnd, locale)}/kg
          </p>
        </div>
      </div>
      <div className="mt-auto border-t border-rule pt-3 tabular-nums">
        <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm text-muted">
          {tMkt("estimatedTotal")}
          <strong className="font-display text-xl font-extrabold text-ink">
            {formatVnd(listing.estimatedTotalVnd, locale)}
          </strong>
        </p>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          {tMkt("priceBand", {
            min: formatVnd(listing.priceBandMinVnd, locale),
            max: formatVnd(listing.priceBandMaxVnd, locale),
          })}
        </p>
      </div>
      <div className="flex min-h-11 flex-col items-start justify-center gap-2">
        {listing.isOwn ? (
          <EcoBadge variant="gray">{tMkt("own")}</EcoBadge>
        ) : unavailable || listing.status !== "AVAILABLE" ? (
          <EcoBadge variant="gray">{tStatus("reserved")}</EcoBadge>
        ) : authStatus === "unauthenticated" ? (
          <AuthEntryLink
            href="/dang-nhap"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-edge bg-mint-surface px-3 py-2 text-sm font-semibold text-primary hover:border-primary"
          >
            {tMkt("loginToReserve")}
          </AuthEntryLink>
        ) : eligible === "eligible" ? (
          <button
            type="button"
            disabled={reserving}
            onClick={() => void onReserve()}
            className="min-h-12 w-full rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-hover disabled:opacity-60"
          >
            {reserving ? tMkt("reserving") : tMkt("reserve")}
          </button>
        ) : eligible === "unknown" ? (
          <span className="text-sm text-muted">{tMkt("checking")}</span>
        ) : eligible === "error" ? (
          <button type="button" onClick={onSubscriptionChange} className="min-h-11 w-full rounded-lg border border-edge text-sm font-semibold text-primary hover:border-primary">
            {tMkt("checkPass")}
          </button>
        ) : (
          <a href="#buyer-pass-heading" className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-edge px-3 py-2 text-sm font-semibold text-primary hover:border-primary">
            {tMkt("viewPass")}
          </a>
        )}
        {rowError ? (
          <p role="alert" className="text-sm font-medium text-coral">
            {rowError}
          </p>
        ) : null}
      </div>
    </li>
  );
}
