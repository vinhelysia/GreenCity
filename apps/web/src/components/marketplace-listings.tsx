"use client";

import { AuthEntryLink } from "@/components/auth-entry-link";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { MarketplaceQuerySchema, type MarketplaceListing, type MarketplaceQuery } from "@greencity/shared";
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

type Eligibility = "unknown" | "error" | "eligible" | "not-eligible";
type Filters = Omit<MarketplaceQuery, "limit" | "cursor">;
type ResultsProps = { eligible: Eligibility; refreshSubscription: () => void };
const filterSchema = MarketplaceQuerySchema.omit({ limit: true, cursor: true });
const filterNames = ["q", "minWeightKg", "maxPricePerKgVnd"] as const;

function readFilters(params: Pick<URLSearchParams, "get"> | FormData) {
  return filterSchema.safeParse(Object.fromEntries(filterNames.map((key) =>
    [key, String(params.get(key) ?? "").trim() || undefined],
  )));
}

function SearchableLots(props: ResultsProps) {
  const t = useTranslations("marketplace");
  const params = useSearchParams();
  const parsed = useMemo(() => readFilters(params), [params]);
  const [invalid, setInvalid] = useState(false);
  const searchKey = params.toString();
  const inputClass = "mt-1.5 block min-h-11 w-full min-w-0 rounded-lg border border-edge bg-card px-3 text-base font-normal text-ink";

  function apply(filters: Filters) {
    setInvalid(false);
    const url = new URL(window.location.href);
    for (const name of filterNames) {
      const value = filters[name];
      if (value === undefined) url.searchParams.delete(name);
      else url.searchParams.set(name, String(value));
    }
    url.searchParams.delete("cursor");
    if (url.href !== window.location.href) window.history.pushState(null, "", url);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = readFilters(new FormData(event.currentTarget));
    if (!result.success) {
      setInvalid(true);
      const bad = event.currentTarget.elements.namedItem(String(result.error.issues[0]?.path[0]));
      if (bad instanceof HTMLElement) bad.focus();
      return;
    }
    apply(result.data);
  }

  return (
    <>
      <form key={`filters:${searchKey}`} role="search" aria-label={t("lots")} onSubmit={submit}
        onReset={() => apply({})}
        className="gc-panel gc-search grid min-w-0 grid-cols-2 items-end gap-3 text-sm font-semibold sm:grid-cols-[2fr_1fr_1fr] lg:grid-cols-[2fr_1fr_1fr_auto]">
        <label className="col-span-2 min-w-0 sm:col-span-1">
          {t("searchLabel")}
          <input className={inputClass} name="q" type="search" maxLength={80}
            placeholder={t("searchHint")} defaultValue={params.get("q") ?? ""} />
        </label>
        <label className="min-w-0">
          {t("minWeight")}
          <input name="minWeightKg" inputMode="decimal" className={inputClass}
            defaultValue={params.get("minWeightKg") ?? ""} />
        </label>
        <label className="min-w-0">
          {t("maxPrice")}
          <input name="maxPricePerKgVnd" inputMode="numeric" className={inputClass}
            defaultValue={params.get("maxPricePerKgVnd") ?? ""} />
        </label>
        <div className="col-span-full flex gap-2 lg:col-span-1">
          <button type="submit" className="min-h-11 flex-1 rounded-lg bg-primary px-5 text-white hover:bg-primary-hover lg:flex-none">{t("search")}</button>
          <button type="reset" className="min-h-11 rounded-lg border border-edge bg-card px-4 text-primary hover:border-primary">{t("clear")}</button>
        </div>
        {invalid || !parsed.success ? (
          <p role="alert" className="col-span-full text-sm font-medium text-red-800">{t("filterError")}</p>
        ) : null}
      </form>
      {/* A new search owns its cursor and pending requests. Late responses
          from the last search cannot replace or append to these results. */}
      {parsed.success && <ListingResults key={`results:${searchKey}`} filters={parsed.data} {...props} />}
    </>
  );
}

export function MarketplaceListings() {
  const { status: authStatus, clearSessionAndRedirect } = useAuth();
  const [load, setLoad] = useState<SubscriptionLoad>({ kind: "loading" });
  const eligible: Eligibility =
    authStatus !== "authenticated"
      ? "unknown"
      : load.kind === "error"
        ? "error"
        : load.kind === "loading"
          ? "unknown"
          : load.state.eligible
            ? "eligible"
            : "not-eligible";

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
      const response = await fetchSubscriptionState();
      if (cancelled) return;
      const result = checkAuthExpiry(response, clearSessionAndRedirect);
      setLoad(result.ok ? { kind: "ready", state: result.data } : { kind: "error" });
    })();
    return () => { cancelled = true; };
  }, [authStatus, clearSessionAndRedirect, subscriptionRun]);

  return (
    <div className="min-w-0 space-y-6">
      <BuyerPassPanel load={load} onSubscriptionChange={refreshSubscription} />
      <Suspense fallback={<div className="skeleton h-24" />}>
        <SearchableLots eligible={eligible} refreshSubscription={refreshSubscription} />
      </Suspense>
    </div>
  );
}

function ListingResults({ filters, eligible, refreshSubscription }: ResultsProps & { filters: Filters }) {
  const locale = useLocale();
  const tMkt = useTranslations("marketplace");
  const tCommon = useTranslations("common");
  const { status: authStatus, clearSessionAndRedirect } = useAuth();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const loadMorePending = useRef(false);
  const filtered = filterNames.some((key) => filters[key] !== undefined);

  const loadListings = useCallback(async () => {
    setState({ status: "loading" });
    setLoadMoreError(null);
    const result = await fetchMarketplaceListings(filters);
    if (!result.ok) {
      setState({ status: "error", message: marketplaceErrorMessage(result.error, locale) });
      return;
    }
    setState({
      status: "ready",
      data: result.data.listings,
      nextCursor: result.data.nextCursor,
    });
  }, [filters, locale]);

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
      const result = await fetchMarketplaceListings({ ...filters, cursor });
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
  }, [filters, state, tCommon]);

  return (
    <div className="min-w-0 space-y-4">
      <h2 aria-live="polite" className="font-display text-xl font-bold tracking-tight text-ink">
        {tMkt("lots")}
        {state.status === "ready" && (
          <span className="ml-2 text-sm font-medium text-muted">
            {state.data.length}{state.nextCursor ? "+" : ""}
          </span>
        )}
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
            title={filtered ? tMkt("noMatches") : tMkt("lots")}
            description={filtered ? tMkt("broadenSearch") : tMkt("noListings")}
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
  eligible: Eligibility;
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
    <li className="gc-lift gc-reveal flex min-w-0 flex-col gap-4 rounded-2xl border border-edge bg-card p-4 [overflow-wrap:anywhere] sm:p-5">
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
        <div className="mt-1 flex items-center justify-between gap-2">
          <p className="text-xs leading-relaxed text-muted">
            {tMkt("priceBand", {
              min: formatVnd(listing.priceBandMinVnd, locale),
              max: formatVnd(listing.priceBandMaxVnd, locale),
            })}
          </p>
          {!unavailable && listing.status === "AVAILABLE" && (
            <SaveLot id={listing.id} name={formatCategoryName(listing.categoryName, locale)} />
          )}
        </div>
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

function SaveLot({ id, name }: { id: string; name: string }) {
  const { user } = useAuth();
  const en = useLocale() === "en";
  const key = "greencity.savedLots:" + (user?.id ?? "guest");
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const sync = () => {
      try { setSaved((localStorage.getItem(key) ?? "").split(",").includes(id)); }
      catch { setSaved(false); }
    };
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key, id]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 2100);
    return () => clearTimeout(timer);
  }, [notice]);
  function toggle() {
    try {
      const next = (localStorage.getItem(key) ?? "").split(",").filter(value => value && value !== id);
      if (!saved) next.push(id);
      localStorage.setItem(key, next.slice(-200).join(","));
      setSaved(!saved);
      setNotice(saved ? (en ? "Removed" : "Đã bỏ lưu") : (en ? "Saved on this device" : "Đã lưu trên máy này"));
    } catch { setNotice(en ? "Storage unavailable" : "Không lưu được trên máy này"); }
  }
  return <div className="relative shrink-0">
    <button type="button" className="gc-heart" aria-pressed={saved} aria-label={(en ? "Save lot " : "Lưu lô ") + name} onClick={toggle}>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8">
        <path d="M12 21C8 18 2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-6 10-10 13Z"/>
      </svg>
    </button>
    <span role="status">{notice && <span className="gc-toast" key={notice}>{notice}</span>}</span>
  </div>;
}
