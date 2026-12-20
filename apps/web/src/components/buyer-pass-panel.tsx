"use client";

import { AuthEntryLink } from "@/components/auth-entry-link";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SubscriptionState } from "@greencity/shared";
import { useAuth } from "@/components/auth-provider";
import { EcoBadge } from "@/components/eco-badge";
import { IconShieldCheck, IconSparkles } from "@/components/eco-icons";
import {
  checkAuthExpiry,
  createSubscriptionPayment,
  fetchSubscriptionPaymentStatus,
} from "@/lib/api";
import { formatDate, formatVnd } from "@/lib/format";

const PENDING_PAYMENT_KEY = "greencity.pendingSubscriptionPaymentId";
const PENDING_PAYMENT_OWNER_KEY = "greencity.pendingSubscriptionPaymentOwner";
const PENDING_CHECKOUT_KEY = "greencity.pendingSubscriptionCheckoutKey";

const POLL_INTERVAL_MS = 2_000;
const MAX_POLL_ATTEMPTS = 30;

function paymentErrorKey(code: string) {
  switch (code) {
    case "PAYMENT_NOT_CONFIGURED":
      return "paymentErrors.notConfigured";
    case "PAYMENT_PROVIDER_UNAVAILABLE":
      return "paymentErrors.providerUnavailable";
    case "PAYMENT_PROVIDER_REJECTED":
      return "paymentErrors.providerRejected";
    case "PAYMENT_NOT_FOUND":
      return "paymentErrors.notFound";
    case "PAYMENT_CHECKOUT_IN_PROGRESS":
      return "paymentErrors.inProgress";
    case "NETWORK_ERROR":
      return "paymentErrors.network";
    default:
      return "paymentErrors.generic";
  }
}

type PollState =
  | { kind: "checking" }
  | { kind: "idle" }
  | { kind: "polling" }
  | { kind: "paid" }
  | { kind: "failed"; message: string }
  | { kind: "unconfirmed" };

export type SubscriptionLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; state: SubscriptionState };

function readPendingPaymentId(): string | null {
  try {
    return window.sessionStorage.getItem(PENDING_PAYMENT_KEY);
  } catch {
    return null;
  }
}

function readPendingPaymentOwner(): string | null {
  try {
    return window.sessionStorage.getItem(PENDING_PAYMENT_OWNER_KEY);
  } catch {
    return null;
  }
}

function clearPendingPaymentId(): void {
  try {
    window.sessionStorage.removeItem(PENDING_PAYMENT_KEY);
    window.sessionStorage.removeItem(PENDING_PAYMENT_OWNER_KEY);
  } catch {
    /* storage unavailable */
  }
}

function readOrCreateCheckoutKey(userId: string): string {
  const storageKey = `${PENDING_CHECKOUT_KEY}:${userId}`;
  const key = crypto.randomUUID();
  try {
    const existing = window.sessionStorage.getItem(storageKey);
    if (existing) return existing;
    window.sessionStorage.setItem(storageKey, key);
  } catch {
    /* the component ref still keeps this attempt stable until navigation */
  }
  return key;
}

function clearPendingCheckoutKey(userId: string): void {
  try {
    window.sessionStorage.removeItem(`${PENDING_CHECKOUT_KEY}:${userId}`);
  } catch {
    /* nothing to clean up if storage was never writable */
  }
}

export function BuyerPassPanel({
  load,
  onSubscriptionChange,
}: {
  load: SubscriptionLoad;
  onSubscriptionChange: () => void;
}) {
  const locale = useLocale();
  const tMkt = useTranslations("marketplace");
  const tSub = useTranslations("subscription");
  const tCommon = useTranslations("common");
  const { status: authStatus, user, clearSessionAndRedirect } = useAuth();
  const [starting, setStarting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [poll, setPoll] = useState<PollState>({ kind: "checking" });
  const checkoutKeyRef = useRef<string | null>(null);
  const [pollRun, setPollRun] = useState(0);

  useEffect(() => {
    checkoutKeyRef.current = null;
  }, [user?.id]);
  const priceLabel = formatVnd(50000, locale);

  useEffect(() => {
    if (authStatus !== "authenticated") return;
    const paymentId = readPendingPaymentId();
    if (!paymentId) {
      setPoll({ kind: "idle" });
      return;
    }
    const paymentOwner = readPendingPaymentOwner();
    if (paymentOwner !== null && paymentOwner !== user?.id) {
      clearPendingPaymentId();
      setPoll({ kind: "idle" });
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    setPoll({ kind: "polling" });

    const tick = async (): Promise<void> => {
      attempts += 1;
      const result = checkAuthExpiry(
        await fetchSubscriptionPaymentStatus(paymentId),
        clearSessionAndRedirect,
      );
      if (cancelled) return;

      if (!result.ok) {
        if (result.status === 404) {
          clearPendingPaymentId();
          setPoll({
            kind: "failed",
            message: tSub(paymentErrorKey(result.error.code)),
          });
          return;
        }
        if (result.status === 401) return;
        if (attempts >= MAX_POLL_ATTEMPTS) {
          setPoll({ kind: "unconfirmed" });
          return;
        }
        timer = setTimeout(() => void tick(), POLL_INTERVAL_MS);
        return;
      }

      if (result.data.status === "PAID") {
        setPoll({ kind: "paid" });
        onSubscriptionChange();
        return;
      }
      if (result.data.status === "FAILED") {
        clearPendingPaymentId();
        setPoll({
          kind: "failed",
          message: tSub("paymentErrors.failed"),
        });
        return;
      }

      if (attempts >= MAX_POLL_ATTEMPTS) {
        setPoll({ kind: "unconfirmed" });
        return;
      }
      timer = setTimeout(() => void tick(), POLL_INTERVAL_MS);
    };

    void tick();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    authStatus,
    user?.id,
    clearSessionAndRedirect,
    onSubscriptionChange,
    pollRun,
    locale,
    tSub,
  ]);

  const onCheckout = useCallback(async () => {
    if (starting || !user) return;
    setStarting(true);
    setCheckoutError(null);

    const idempotencyKey =
      checkoutKeyRef.current ?? readOrCreateCheckoutKey(user.id);
    checkoutKeyRef.current = idempotencyKey;
    const result = checkAuthExpiry(
      await createSubscriptionPayment(idempotencyKey),
      clearSessionAndRedirect,
    );
    if (!result.ok) {
      setCheckoutError(tSub(paymentErrorKey(result.error.code)));
      setStarting(false);
      if (
        result.status === 400 ||
        result.error.code === "PAYMENT_PROVIDER_REJECTED"
      ) {
        clearPendingCheckoutKey(user.id);
        checkoutKeyRef.current = null;
      }
      return;
    }

    let targetUrl: URL | null = null;
    try {
      const parsed = new URL(result.data.payUrl);
      if (
        parsed.protocol === "https:" ||
        parsed.origin === window.location.origin
      ) {
        targetUrl = parsed;
      }
    } catch {
      targetUrl = null;
    }
    if (!targetUrl) {
      setCheckoutError(tSub("paymentErrors.generic"));
      setStarting(false);
      return;
    }

    try {
      window.sessionStorage.setItem(PENDING_PAYMENT_KEY, result.data.paymentId);
      window.sessionStorage.setItem(PENDING_PAYMENT_OWNER_KEY, user.id);
    } catch {
      /* storage unavailable */
    }
    clearPendingCheckoutKey(user.id);
    checkoutKeyRef.current = null;
    window.location.assign(targetUrl.toString());
  }, [starting, user, clearSessionAndRedirect, tSub]);

  const active = load.kind === "ready" && load.state.eligible;
  const expiresAt =
    load.kind === "ready" ? load.state.subscription?.expiresAt : undefined;

  // Keep the payment recoverable across a reload until the pass is confirmed.
  useEffect(() => {
    if (poll.kind === "paid" && active) clearPendingPaymentId();
  }, [poll.kind, active]);

  function signedInBody() {
    if (poll.kind === "checking") {
      return <div aria-hidden="true" className="skeleton mt-3 h-12 w-full rounded-xl" />;
    }

    if (poll.kind === "polling") {
      return (
        <p
          role="status"
          data-testid="payment-polling"
          className="mt-3 text-sm font-medium text-primary"
        >
          {locale === "en" ? "Confirming payment with bank..." : "Đang xác nhận giao dịch với ngân hàng…"}
        </p>
      );
    }

    if (poll.kind === "unconfirmed") {
      return (
        <div
          role="status"
          data-testid="payment-unconfirmed"
          className="mt-3 rounded-xl bg-yellow/10 p-4 text-sm text-ink border border-yellow/30"
        >
          <p>
            {locale === "en"
              ? "Payment unconfirmed. Please check your bank history or retry in a few moments."
              : "Chưa xác nhận được giao dịch. Chúng tôi chưa biết ngân hàng đã ghi nhận hay chưa, nên bạn đừng thanh toán lại. Hãy kiểm tra lại sau ít phút, hoặc mở ứng dụng ngân hàng để xem lịch sử giao dịch."}
          </p>
          <button
            type="button"
            data-testid="payment-recheck"
            onClick={() => setPollRun((n) => n + 1)}
            className="mt-3 inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-xl border border-edge bg-card px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-primary/40"
          >
            {tCommon("retry")}
          </button>
        </div>
      );
    }

    if (poll.kind === "paid" && !active && load.kind !== "error") {
      return (
        <div data-testid="payment-applying" className="mt-3 text-sm font-semibold text-primary">
          <p role="status">{tSub("paymentApplying")}</p>
          <button type="button" className="min-h-11 underline underline-offset-4" onClick={onSubscriptionChange}>
            {tMkt("checkPass")}
          </button>
        </div>
      );
    }

    return (
      <>
        {poll.kind === "paid" && active ? (
          <p
            role="status"
            data-testid="payment-success"
            className="mt-3 text-sm font-semibold text-primary"
          >
            {locale === "en" ? "Payment successful. Your Buyer Pass is now active." : "Thanh toán thành công. Gói người mua của bạn đã được kích hoạt."}
          </p>
        ) : null}

        {poll.kind === "failed" ? (
          <p
            role="alert"
            data-testid="payment-failed"
            className="mt-3 text-sm font-medium text-coral"
          >
            {poll.message}
          </p>
        ) : null}

        {active ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <EcoBadge variant="primary" icon={<IconShieldCheck className="h-4 w-4" />}>
              {tMkt("passActive")}
            </EcoBadge>
            {expiresAt ? (
              <span className="text-sm text-muted">
                {tMkt("passExpires", { date: formatDate(expiresAt, locale) })}
              </span>
            ) : null}
          </div>
        ) : load.kind === "error" ? (
          <div
            role="alert"
            data-testid="subscription-error"
            className="mt-3 text-sm text-coral"
          >
            <p>
              {poll.kind === "paid" ? tSub("paymentRecorded") : tSub("passCheckFailed")}
            </p>
            <button
              type="button"
              data-testid="subscription-retry"
              onClick={onSubscriptionChange}
              className="mt-3 inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-xl border border-edge bg-card px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-primary/40"
            >
              {tCommon("retry")}
            </button>
          </div>
        ) : load.kind === "ready" && load.state.checkoutAvailable ? (
          <>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              <span className="font-semibold text-ink">
                {tMkt("passPrice")}
              </span>
              {locale === "en" ? " · one-time VietQR transfer · no auto-renewal" : " · chuyển khoản VietQR một lần · không tự động gia hạn"}
            </p>
            <button
              type="button"
              data-testid="buyer-pass-checkout"
              disabled={starting}
              onClick={() => void onCheckout()}
              className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary px-3 sm:w-auto sm:px-6 py-3 text-sm font-semibold text-white shadow-eco transition-colors hover:bg-primary-hover disabled:opacity-60"
            >
              <IconSparkles className="h-4 w-4" />
              <span>
                {starting
                  ? tSub("processing")
                  : (locale === "en" ? `Pay ${priceLabel} via VietQR` : `Chuyển khoản ${priceLabel} qua VietQR`)}
              </span>
            </button>
            {checkoutError ? (
              <p
                role="alert"
                data-testid="checkout-error"
                className="mt-2 text-sm text-coral"
              >
                {checkoutError}
              </p>
            ) : null}
          </>
        ) : (
          <p
            data-testid="checkout-unavailable"
            className="mt-3 max-w-prose text-sm leading-relaxed text-muted"
          >
            {locale === "en" ? "VietQR checkout unavailable in this environment." : "Thanh toán VietQR chưa được mở trên môi trường này, nên tạm thời chưa mua gói người mua được."}
          </p>
        )}
      </>
    );
  }

  function body() {
    if (authStatus === "unauthenticated") {
      return (
        <>
          <p className="text-sm leading-relaxed text-muted md:flex-1">
            {tSub("desc")}
          </p>
          <AuthEntryLink
            href="/dang-nhap"
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline"
          >
            {tMkt("loginToBuyPass")} &rarr;
          </AuthEntryLink>
        </>
      );
    }
    if (authStatus === "loading" || load.kind === "loading") {
      return <div aria-hidden="true" className="skeleton mt-3 h-12 w-full rounded-xl" />;
    }
    return signedInBody();
  }

  return (
    <section
      aria-labelledby="buyer-pass-heading"
      className={`min-w-0 border-y border-rule py-3 ${authStatus === "unauthenticated" ? "md:flex md:items-center md:gap-5" : ""}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2
          id="buyer-pass-heading"
          tabIndex={-1}
          className="font-display text-lg font-bold tracking-tight text-ink"
        >
          {tSub("title")}
        </h2>
        {!active && (
          <span className="text-sm font-semibold text-primary">
            {authStatus === "unauthenticated" ? tMkt("passPrice") : tSub("duration")}
          </span>
        )}
      </div>
      {body()}
    </section>
  );
}
