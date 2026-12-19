"use client";

import {
  ChangeEvent,
  FormEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ALLOWED_IMAGE_MIME,
  CreateScrapRequestSchema,
  MEDIA_MAX_BYTES,
  type ScrapCategory,
  type ScrapRequestDto,
  type ScrapRequestStatus,
} from "@greencity/shared";
import { useAuth } from "@/components/auth-provider";
import { EcoBadge } from "@/components/eco-badge";
import { EmptyState } from "@/components/empty-state";
import { AuthEntryLink } from "@/components/auth-entry-link";
import {
  acceptScrapRequestQuote,
  checkAuthExpiry,
  fetchMyScrapRequests,
  fetchScrapCategories,
  firstFieldErrors,
  marketplaceErrorMessage,
  mediaUrl,
  postScrapRequest,
  rejectScrapRequestQuote,
  uploadMedia,
} from "@/lib/api";
import { formatCategoryName, formatVnd } from "@/lib/format";

type LoadState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: T; nextCursor?: string };

const STATUS_VARIANT: Record<ScrapRequestStatus, "mint" | "yellow" | "primary" | "coral"> = {
  SUBMITTED: "mint",
  QUOTED: "yellow",
  ACCEPTED: "primary",
  REJECTED: "coral",
};

function StatusBadge({ status }: { status: ScrapRequestStatus }) {
  const tStatus = useTranslations("status");
  const labels: Record<ScrapRequestStatus, string> = {
    SUBMITTED: tStatus("pending") || "Đã gửi",
    QUOTED: tStatus("quoted") || "Đã báo giá",
    ACCEPTED: tStatus("accepted") || "Đã chấp nhận",
    REJECTED: tStatus("rejected") || "Đã từ chối",
  };

  return (
    <EcoBadge variant={STATUS_VARIANT[status]} className="text-xs uppercase tracking-wider">
      {labels[status]}
    </EcoBadge>
  );
}

function PriceBandTable({ categories }: { categories: ScrapCategory[] }) {
  const locale = useLocale();
  const t = useTranslations("sellScrap");
  const tCommon = useTranslations("common");

  return (
    <div className="min-w-0 overflow-x-auto rounded-xl border border-edge bg-card">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-edge bg-paper-2">
            <th scope="col" className="px-3 py-2.5 font-medium text-ink">
              {t("category")}
            </th>
            <th scope="col" className="px-3 py-2.5 font-medium text-ink">
              {t("publishedRange")}
            </th>
          </tr>
        </thead>
        <tbody>
          {categories.map((category) => (
            <tr key={category.id} className="border-b border-rule last:border-0">
              <td className="px-3 py-2.5 text-ink">{formatCategoryName(category.name, locale)}</td>
              <td className="px-3 py-2.5 text-muted tabular-nums">
                {tCommon("priceRange", {
                  min: formatVnd(category.minPricePerKgVnd, locale),
                  max: formatVnd(category.maxPricePerKgVnd, locale),
                })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SellScrapView() {
  const locale = useLocale();
  const t = useTranslations("sellScrap");
  const tCommon = useTranslations("common");
  const { status: authStatus, clearSessionAndRedirect } = useAuth();
  const [categoryState, setCategoryState] = useState<
    LoadState<ScrapCategory[]>
  >({ status: "loading" });
  const [refreshCounter, setRefreshCounter] = useState(0);

  const [categoryRun, setCategoryRun] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await fetchScrapCategories();
      if (cancelled) return;
      setCategoryState(result.ok
        ? { status: "ready", data: result.data.categories.filter((category) => category.active) }
        : { status: "error", message: marketplaceErrorMessage(result.error, locale) });
    })();
    return () => {
      cancelled = true;
    };
  }, [locale, categoryRun]);

  return (
    <div className="min-w-0 space-y-8">
      {categoryState.status === "loading" || authStatus === "loading" ? (
        <p role="status" className="text-sm text-muted">{tCommon("loading")}</p>
      ) : categoryState.status === "error" ? (
        <div>
          <p role="alert" className="text-sm text-red-800">{categoryState.message}</p>
          <button
            type="button"
            className="mt-2 min-h-11 rounded-lg border border-edge bg-card px-4 text-sm font-semibold text-primary"
            onClick={() => {
              setCategoryState({ status: "loading" });
              setCategoryRun((n) => n + 1);
            }}
          >
            {tCommon("retry")}
          </button>
        </div>
      ) : categoryState.data.length === 0 ? (
        <EmptyState testId="scrap-categories-empty" title={t("priceTableTitle")} description={t("priceTableDesc")} />
      ) : (
        <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[1.2fr_1fr] lg:gap-10">
          <SubmitScrapRequestForm
            key={authStatus}
            authenticated={authStatus === "authenticated"}
            categories={categoryState.data}
            clearSessionAndRedirect={clearSessionAndRedirect}
            onSubmitted={() => setRefreshCounter((n) => n + 1)}
          />
          <section aria-labelledby="scrap-price-heading" className="min-w-0">
            <h2 id="scrap-price-heading" className="mb-4 font-display text-xl font-bold tracking-tight text-ink">
              {t("priceTableTitle")}
            </h2>
            <PriceBandTable categories={categoryState.data} />
          </section>
        </div>
      )}
      {authStatus === "authenticated" && (
        <MyScrapRequests refreshKey={refreshCounter} clearSessionAndRedirect={clearSessionAndRedirect} />
      )}
    </div>
  );
}

// Mobile decimal keyboards may emit either separator, regardless of UI language.
function parseWeight(text: string) {
  const normalized = text.trim().replace(",", ".");
  return /^(?:\d+\.?\d*|\.\d+)$/.test(normalized) ? Number(normalized) : NaN;
}

const ESTIMATE_KEY = "greencity.scrapEstimate";

function SubmitScrapRequestForm({
  authenticated,
  categories,
  clearSessionAndRedirect,
  onSubmitted,
}: {
  authenticated: boolean;
  categories: ScrapCategory[];
  clearSessionAndRedirect: () => void;
  onSubmitted: () => void;
}) {
  const locale = useLocale();
  const t = useTranslations("sellScrap");
  const tVal = useTranslations("validation");
  const tCommon = useTranslations("common");
  const tAuth = useTranslations("auth");
  const [selectedId, setSelectedId] = useState("");
  const [weightText, setWeightText] = useState("");

  // Carry only the two public calculator inputs across sign-in. The quote
  // range always comes from the current price table, never from storage.
  function rememberEstimate() {
    try {
      sessionStorage.setItem(ESTIMATE_KEY, JSON.stringify({ selectedId, weightText }));
    } catch {
      // Storage can be disabled. Keep the sign-in links usable.
    }
  }

  useEffect(() => {
    if (!authenticated) return;
    try {
      const saved = sessionStorage.getItem(ESTIMATE_KEY);
      if (!saved) return;
      sessionStorage.removeItem(ESTIMATE_KEY);
      const estimate = JSON.parse(saved);
      if (categories.some((item) => item.id === estimate?.selectedId)) {
        setSelectedId(estimate.selectedId);
      }
      if (typeof estimate?.weightText === "string") setWeightText(estimate.weightText);
    } catch {
      // A missing or malformed estimate should leave an empty form.
    }
  }, [authenticated, categories]);

  const category = categories.find((item) => item.id === selectedId);
  const weight = parseWeight(weightText);
  const validWeight = CreateScrapRequestSchema.shape.estimatedWeightKg.safeParse(weight).success;
  const weightMessage = !weightText.trim()
    ? tVal("required")
    : !Number.isFinite(weight)
      ? tVal("invalidNumber")
      : weight <= 0
        ? tVal("weightMin")
        : tVal("numberMax", { max: 1000 });

  const categoryId = useId();
  const weightId = useId();
  const photoId = useId();
  const noteId = useId();
  const statusId = useId();

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitState, setSubmitState] = useState<
    "idle" | "submitting" | "success"
  >("idle");

  const [photoState, setPhotoState] = useState<
    | { status: "idle" }
    | { status: "uploading" }
    | { status: "done"; mediaAssetId: string; previewUrl: string }
    | { status: "error"; message: string }
  >({ status: "idle" });
  const previewUrlRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  const photoHelp = t("photoHelp", { size: MEDIA_MAX_BYTES / (1024 * 1024) });

  async function onPhotoChange(event: ChangeEvent<HTMLInputElement>) {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    const input = event.currentTarget;
    const file = input.files?.[0];
    setFieldErrors((errors) => ({ ...errors, mediaAssetId: "" }));
    if (!file) {
      setPhotoState({ status: "idle" });
      return;
    }
    const invalidType = file.type && !ALLOWED_IMAGE_MIME.some((mime) => mime === file.type);
    if (invalidType || file.size > MEDIA_MAX_BYTES) {
      input.value = "";
      setPhotoState({
        status: "error",
        message: marketplaceErrorMessage({
          code: invalidType ? "INVALID_IMAGE_TYPE" : "FILE_TOO_LARGE",
          message: photoHelp,
        }, locale),
      });
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    previewUrlRef.current = previewUrl;
    setPhotoState({ status: "uploading" });
    const result = checkAuthExpiry(
      await uploadMedia(file),
      clearSessionAndRedirect,
    );
    if (!mountedRef.current || previewUrlRef.current !== previewUrl) {
      URL.revokeObjectURL(previewUrl);
      return;
    }
    if (!result.ok) {
      // Let a retry of the same file fire another change event.
      input.value = "";
      URL.revokeObjectURL(previewUrl);
      previewUrlRef.current = null;
      setPhotoState({
        status: "error",
        message: marketplaceErrorMessage(result.error, locale),
      });
      return;
    }
    setPhotoState({ status: "done", mediaAssetId: result.data.id, previewUrl });
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authenticated || submitState === "submitting" || photoState.status === "uploading") return;
    setServerError(null);
    setFieldErrors({});

    const form = event.currentTarget;
    const fd = new FormData(form);
    const noteRaw = String(fd.get("note") ?? "").trim();
    const raw = {
      categoryId: selectedId,
      estimatedWeightKg: weight,
      mediaAssetId: photoState.status === "done" ? photoState.mediaAssetId : "",
      ...(noteRaw ? { note: noteRaw } : {}),
    };

    const parsed = CreateScrapRequestSchema.safeParse(raw);
    if (!parsed.success) {
      const flat = firstFieldErrors(parsed.error.flatten().fieldErrors);
      const localized: Record<string, string> = {};
      for (const [key, msg] of Object.entries(flat)) {
        if (key === "categoryId") localized[key] = tVal("selectCategory");
        else if (key === "estimatedWeightKg")
          localized[key] = weightMessage;
        else if (key === "mediaAssetId")
          localized[key] = tVal("required");
        else if (key === "note") localized[key] = tVal("maxLength", { max: 500 });
        else localized[key] = msg;
      }
      setFieldErrors(localized);
      const firstInvalid = form.elements.namedItem(Object.keys(localized)[0] ?? "");
      if (firstInvalid instanceof HTMLElement) firstInvalid.focus();
      return;
    }

    setSubmitState("submitting");
    const result = checkAuthExpiry(
      await postScrapRequest(parsed.data),
      clearSessionAndRedirect,
    );
    if (!result.ok) {
      setServerError(marketplaceErrorMessage(result.error, locale));
      setSubmitState("idle");
      return;
    }

    setSubmitState("success");
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPhotoState({ status: "idle" });
    setSelectedId("");
    setWeightText("");
    form.reset();
    onSubmitted();
  }

  const categoryError = fieldErrors.categoryId;
  const weightError = fieldErrors.estimatedWeightKg || (weightText && !validWeight ? weightMessage : "");
  const photoError = photoState.status === "error" ? photoState.message : fieldErrors.mediaAssetId;
  const noteError = fieldErrors.note;

  return (
    <section aria-labelledby="sell-form-heading" className="min-w-0 rounded-2xl border border-edge bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 id="sell-form-heading" className="font-display text-xl font-bold tracking-tight text-ink">
          {authenticated ? t("submitFormTitle") : t("estimateLabel")}
        </h2>
        {authenticated && (
          <a href="#my-requests-heading" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline">
            {t("viewHistory")}
          </a>
        )}
      </div>
      <form
        className="mt-4 flex min-w-0 flex-col gap-4"
        onSubmit={onSubmit}
        onChange={() => {
          if (submitState === "success") setSubmitState("idle");
          setServerError(null);
        }}
        noValidate
        aria-describedby={authenticated ? statusId : undefined}
      >
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor={categoryId} className="block text-sm font-medium text-ink">
              {t("categoryLabel")}
            </label>
            <select
              id={categoryId}
              name="categoryId"
              required
              disabled={submitState === "submitting"}
              value={selectedId}
              onChange={(event) => {
                setSelectedId(event.target.value);
                setFieldErrors((errors) => ({ ...errors, categoryId: "" }));
              }}
              aria-invalid={categoryError ? true : undefined}
              aria-describedby={categoryError ? `${categoryId}-error` : undefined}
              className="mt-1.5 min-h-11 w-full rounded-md border border-edge bg-paper px-3 py-2 text-base text-ink"
            >
              <option value="" disabled>
                {t("selectCategory")}
              </option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {formatCategoryName(category.name, locale)}
                </option>
              ))}
            </select>
            {categoryError ? (
              <p id={`${categoryId}-error`} className="mt-1.5 text-sm text-red-800" role="alert">
                {categoryError}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor={weightId} className="block text-sm font-medium text-ink">
              {t("weightLabel")}
            </label>
            <input
              id={weightId}
              name="estimatedWeightKg"
              type="text"
              inputMode="decimal"
              value={weightText}
              onChange={(event) => {
                setWeightText(event.target.value);
                setFieldErrors((errors) => ({ ...errors, estimatedWeightKg: "" }));
              }}
              required
              disabled={submitState === "submitting"}
              aria-invalid={weightError ? true : undefined}
              aria-describedby={weightError ? `${weightId}-error` : undefined}
              placeholder={t("weightPlaceholder")}
              className="mt-1.5 min-h-11 w-full rounded-md border border-edge bg-paper px-3 py-2 text-base text-ink"
            />
            {weightError ? (
              <p id={`${weightId}-error`} className="mt-1.5 text-sm text-red-800" role="alert">
                {weightError}
              </p>
            ) : null}
          </div>

        </div>
        <div aria-live="polite" aria-atomic="true" className="empty:hidden">
          {category && (
            <div className="rounded-lg bg-mint-surface p-3 text-sm text-muted">
              <p>{tCommon("priceRange", {
                min: formatVnd(category.minPricePerKgVnd, locale),
                max: formatVnd(category.maxPricePerKgVnd, locale),
              })}</p>
              {validWeight && (
                <>
                  <p className="mt-1 font-medium text-primary">{t("estimateLabel")}</p>
                  <output className="block font-display text-xl font-bold tabular-nums text-primary">
                    {formatVnd(Math.round(category.minPricePerKgVnd * weight), locale)}
                    {" – "}
                    {formatVnd(Math.round(category.maxPricePerKgVnd * weight), locale)}
                  </output>
                  <p className="mt-1 text-xs leading-relaxed">{t("estimateHint")}</p>
                </>
              )}
            </div>
          )}
        </div>
        {!authenticated ? (
          <div data-testid="sell-scrap-login-required" className="flex flex-col items-center gap-1">
            <AuthEntryLink
              href="/dang-nhap"
              onClick={rememberEstimate}
              className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-primary px-3 py-3 text-center text-sm font-semibold text-white hover:bg-primary-hover"
            >
              {t("signInForQuote")}
            </AuthEntryLink>
            <AuthEntryLink
              href="/dang-ky"
              onClick={rememberEstimate}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline"
            >
              {tAuth("createNewAccount")}
            </AuthEntryLink>
          </div>
        ) : (
          <>
            <div>
              <label htmlFor={photoId} className="block text-sm font-medium text-ink">
                {t("photoLabel")}
              </label>
              <input
                id={photoId}
                name="mediaAssetId"
                type="file"
                accept={ALLOWED_IMAGE_MIME.join(",")}
                aria-invalid={photoError ? true : undefined}
                aria-describedby={`${photoId}-help${photoError ? ` ${photoId}-error` : ""}`}
                required
                disabled={submitState === "submitting" || photoState.status === "uploading"}
                onChange={(event) => void onPhotoChange(event)}
                className="mt-1.5 block w-full min-w-0 text-sm text-ink file:mr-3 file:min-h-11 file:rounded-md file:border file:border-edge file:bg-paper file:px-3 file:py-2 file:text-sm file:font-medium file:text-ink"
              />
              <p id={`${photoId}-help`} className="mt-1.5 text-xs text-muted">{photoHelp}</p>
              <div role="status" className="mt-2 text-sm text-muted">
                {photoState.status === "uploading" ? t("uploading") : null}
                {photoState.status === "done" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photoState.previewUrl}
                    alt={t("selectedPhotoAlt")}
                    className="mt-1 h-24 w-24 rounded-md border border-edge object-cover"
                  />
                ) : null}
              </div>
              {photoError ? (
                <p id={`${photoId}-error`} className="mt-1.5 text-sm text-red-800" role="alert">
                  {photoError}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor={noteId} className="block text-sm font-medium text-ink">
                {t("notesLabel")}
              </label>
              <textarea
                id={noteId}
                name="note"
                maxLength={500}
                rows={2}
                disabled={submitState === "submitting"}
                aria-invalid={noteError ? true : undefined}
                aria-describedby={noteError ? `${noteId}-error` : undefined}
                placeholder={t("notesPlaceholder")}
                className="mt-1.5 w-full min-w-0 rounded-md border border-edge bg-paper px-3 py-2 text-base text-ink"
              />
              {noteError ? (
                <p id={`${noteId}-error`} className="mt-1.5 text-sm text-red-800" role="alert">
                  {noteError}
                </p>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={submitState === "submitting" || photoState.status === "uploading"}
              className="min-h-12 w-full rounded-lg bg-primary px-4 py-2.5 text-base font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
            >
              {submitState === "submitting" ? t("submitting") : t("submitButton")}
            </button>

            {serverError ? (
              <p role="alert" className="text-sm leading-relaxed text-red-800">
                {serverError}
              </p>
            ) : null}

            <p id={statusId} role="status" className="text-sm font-medium leading-relaxed text-primary empty:hidden">
              {submitState === "success" ? t("submitted") : null}
            </p>
          </>
        )}
      </form>
    </section>
  );
}

function MyScrapRequests({
  refreshKey,
  clearSessionAndRedirect,
}: {
  refreshKey: number;
  clearSessionAndRedirect: () => void;
}) {
  const locale = useLocale();
  const t = useTranslations("sellScrap");
  const tCommon = useTranslations("common");
  const [state, setState] = useState<LoadState<ScrapRequestDto[]>>({
    status: "loading",
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const loadMorePending = useRef(false);
  const [rowAction, setRowAction] = useState<
    Record<string, "accepting" | "rejecting" | undefined>
  >({});
  const [rowError, setRowError] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setState({ status: "loading" });
    setLoadMoreError(null);
    const result = checkAuthExpiry(
      await fetchMyScrapRequests(),
      clearSessionAndRedirect,
    );
    if (!result.ok) {
      setState({ status: "error", message: marketplaceErrorMessage(result.error, locale) });
      return;
    }
    setState({
      status: "ready",
      data: result.data.requests,
      nextCursor: result.data.nextCursor,
    });
  }, [clearSessionAndRedirect, locale]);

  useEffect(() => {
    void load();
  }, [refreshKey, load]);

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
      const result = checkAuthExpiry(
        await fetchMyScrapRequests({ cursor }),
        clearSessionAndRedirect,
      );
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
          data: [...previous.data, ...result.data.requests],
          nextCursor: result.data.nextCursor,
        };
      });
    } finally {
      loadMorePending.current = false;
      setLoadingMore(false);
    }
  }, [clearSessionAndRedirect, state, tCommon]);

  async function onReject(id: string) {
    setRowAction((s) => ({ ...s, [id]: "rejecting" }));
    setRowError((s) => ({ ...s, [id]: "" }));
    try {
      const result = checkAuthExpiry(
        await rejectScrapRequestQuote(id),
        clearSessionAndRedirect,
      );
      if (!result.ok) {
        setRowError((s) => ({ ...s, [id]: marketplaceErrorMessage(result.error, locale) }));
        return;
      }
      await load();
    } finally {
      setRowAction((s) => ({ ...s, [id]: undefined }));
    }
  }

  async function onAccept(id: string, pricePerKgVnd: number) {
    const confirmed = window.confirm(
      t("confirmAccept", { price: formatVnd(pricePerKgVnd, locale) }),
    );
    if (!confirmed) return;
    setRowAction((s) => ({ ...s, [id]: "accepting" }));
    setRowError((s) => ({ ...s, [id]: "" }));
    try {
      const result = checkAuthExpiry(
        await acceptScrapRequestQuote(id),
        clearSessionAndRedirect,
      );
      if (!result.ok) {
        setRowError((s) => ({ ...s, [id]: marketplaceErrorMessage(result.error, locale) }));
        return;
      }
      await load();
    } finally {
      setRowAction((s) => ({ ...s, [id]: undefined }));
    }
  }

  return (
    <section aria-labelledby="my-requests-heading" className="min-w-0">
      <h2
        id="my-requests-heading"
        tabIndex={-1}
        className="font-display text-xl font-semibold tracking-tight text-ink"
      >
        {t("myRequestsTitle")}
      </h2>
      <div className="mt-4" role="status" aria-live="polite">
        {state.status === "loading" ? (
          <div aria-hidden="true" className="flex flex-col gap-3">
            <div className="skeleton h-24 w-full" />
            <div className="skeleton h-24 w-full" />
          </div>
        ) : state.status === "error" ? (
          <p role="alert" className="text-sm leading-relaxed text-red-800">
            {state.message}
          </p>
        ) : state.data.length === 0 ? (
          <EmptyState
            testId="my-scrap-requests-empty"
            title={locale === "en" ? "No requests yet" : "Chưa có yêu cầu nào"}
            description={t("noRequests")}
          />
        ) : (
          <>
            <ul className="flex min-w-0 flex-col gap-4">
            {state.data.map((request) => (
              <li
                key={request.id}
                className="min-w-0 rounded-md border border-edge bg-paper p-4"
              >
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={mediaUrl(request.media.downloadPath)}
                      alt=""
                      className="h-16 w-16 shrink-0 rounded-md border border-edge object-cover"
                    />
                    <div className="min-w-0">
                      <p className="font-medium text-ink">{formatCategoryName(request.category.name, locale)}</p>
                      <p className="text-sm text-muted">
                        {request.estimatedWeightKg}kg
                      </p>
                      {request.note ? (
                        <p className="mt-1 text-sm text-muted [overflow-wrap:anywhere]">{request.note}</p>
                      ) : null}
                    </div>
                  </div>
                  <StatusBadge status={request.status} />
                </div>

                {request.activeQuote && request.activeQuote.status === "PENDING" ? (
                  <div className="mt-3 min-w-0 border-t border-rule pt-3">
                    <p className="text-sm text-ink">
                      {locale === "en" ? "Quoted price: " : "Giá báo: "}
                      <span className="font-medium">
                        {formatVnd(request.activeQuote.pricePerKgVnd, locale)}/kg
                      </span>
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={Boolean(rowAction[request.id])}
                        onClick={() =>
                          void onAccept(
                            request.id,
                            request.activeQuote!.pricePerKgVnd,
                          )
                        }
                        className="inline-flex min-h-11 items-center justify-center rounded-md bg-accent px-4 py-2 text-sm font-semibold text-paper transition-opacity duration-quick ease-out hover:opacity-90 disabled:opacity-60"
                      >
                        {rowAction[request.id] === "accepting"
                          ? t("accepting")
                          : t("acceptQuote")}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(rowAction[request.id])}
                        onClick={() => void onReject(request.id)}
                        className="inline-flex min-h-11 items-center justify-center rounded-md border border-edge bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors duration-quick ease-out hover:border-accent disabled:opacity-60"
                      >
                        {rowAction[request.id] === "rejecting"
                          ? (locale === "en" ? "Rejecting..." : "Đang xử lý…")
                          : (locale === "en" ? "Reject Quote" : "Từ chối")}
                      </button>
                    </div>
                    {rowError[request.id] ? (
                      <p role="alert" className="mt-2 text-sm text-red-800">
                        {rowError[request.id]}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
            </ul>
            {state.nextCursor ? (
              <div
                aria-busy={loadingMore}
                className="mt-5 flex flex-col items-start gap-2"
              >
                <button
                  type="button"
                  data-testid="my-scrap-requests-load-more"
                  disabled={loadingMore}
                  onClick={() => void loadMore()}
                  className="inline-flex min-h-11 items-center justify-center rounded-md border border-edge bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-accent disabled:opacity-60"
                >
                  {loadingMore ? tCommon("loadingMore") : tCommon("loadMore")}
                </button>
                {loadMoreError ? (
                  <p
                    role="alert"
                    data-testid="my-scrap-requests-load-more-error"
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
    </section>
  );
}
