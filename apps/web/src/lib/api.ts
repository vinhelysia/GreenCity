import {
  ApiErrorSchema,
  type ApiError,
  type PublicUser,
  AuthMeResponseSchema,
  AuthSessionResponseSchema,
  ScrapCategorySchema,
  type ScrapCategory,
  type CreateScrapRequest,
  ScrapRequestListSchema,
  type ScrapRequestList,
  MarketplaceListingListSchema,
  type MarketplaceQuery,
  PickupUpdatesSchema,
  type PickupUpdates,
  AdminListingListSchema,
  ReservationDetailSchema,
  ReserveListingResponseSchema,
  type ReserveListingResponse,
  type AdminListingList,
  type ReservationDetail,
  type CompleteReservation,
  type ScheduleReservation,
  type CancelReservation,
  type MarketplaceListingList,
  SubscriptionStateSchema,
  type SubscriptionState,
  MediaAssetPublicSchema,
  type MediaAssetPublic,
  type CreateQuoteRequest,
  type CreateCleanupReport,
  CleanupReportListSchema,
  type CleanupReportList,
  HomeStatsSchema,
  type HomeStats,
  PublicCleanupReportListSchema,
  type PublicCleanupReportList,
  PointsBalanceSchema,
  type PointsBalance,
  RewardOffersSchema,
  type RewardOffers,
  GrantSubscriptionResponseSchema,
  type GrantSubscriptionRequest,
  type GrantSubscriptionResponse,
  CreateSubscriptionPaymentResponseSchema,
  type CreateSubscriptionPaymentResponse,
  SubscriptionPaymentStatusResponseSchema,
  type SubscriptionPaymentStatusResponse,
  AccountHistorySchema,
  type AccountHistory,
  ReverseGeocodeResultSchema,
  type ReverseGeocodeResult,
  ChatwootIdentitySchema,
  type ChatwootIdentity,
} from "@greencity/shared";

export type ParsedApiError = ApiError["error"];

export type ApiResult<T> =
  | { ok: true; data: T; status: number }
  | { ok: false; error: ParsedApiError; status: number };

export type PaginationOptions = {
  limit?: number;
  cursor?: string;
};

/** Bounded recent snapshots never accept a cursor. */
export type RecentItemsOptions = {
  limit?: number;
};

function buildPaginationQuery(options?: Partial<MarketplaceQuery>): string {
  if (!options) return "";
  const query = new URLSearchParams();
  if (options.limit !== undefined) query.set("limit", String(options.limit));
  if (options.cursor !== undefined) query.set("cursor", options.cursor);
  if (options.q) query.set("q", options.q);
  if (options.minWeightKg !== undefined) query.set("minWeightKg", String(options.minWeightKg));
  if (options.maxPricePerKgVnd !== undefined) query.set("maxPricePerKgVnd", String(options.maxPricePerKgVnd));
  const serialized = query.toString();
  return serialized ? `?${serialized}` : "";
}

function buildRecentItemsQuery(options?: RecentItemsOptions): string {
  if (options?.limit === undefined) return "";
  return `?limit=${encodeURIComponent(String(options.limit))}`;
}

/** Same-origin fetch with credentials. Never pass absolute hosts. */
export async function apiFetch<T>(
  path: `/${string}`,
  init?: RequestInit,
): Promise<ApiResult<T>> {
  // FormData (media upload) must keep the browser-generated multipart
  // boundary — only string bodies (JSON.stringify output) get the JSON header.
  const hasJsonBody = typeof init?.body === "string";
  let res: Response;
  let text: string;
  try {
    res = await fetch(path, {
      ...init,
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(hasJsonBody ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
    text = await res.text();
  } catch {
    // Fetch and body consumption can both fail when a connection drops.
    // rejection propagates to the caller, whose submit handler never clears its
    // pending state, so the form stays stuck on "đang gửi" with no way out.
    return {
      ok: false,
      status: 0,
      error: {
        code: "NETWORK_ERROR",
        message: "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.",
      },
    };
  }

  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = null;
    }
  }

  if (!res.ok) {
    const parsed = ApiErrorSchema.safeParse(body);
    return {
      ok: false,
      status: res.status,
      error: parsed.success
        ? parsed.data.error
        : {
            code: "UNKNOWN_ERROR",
            message: "Không thể hoàn tất yêu cầu. Vui lòng thử lại.",
          },
    };
  }

  return { ok: true, data: body as T, status: res.status };
}

export async function fetchMe(): Promise<ApiResult<{ user: PublicUser }>> {
  const result = await apiFetch<unknown>("/api/auth/me");
  if (!result.ok) return result;
  const parsed = AuthMeResponseSchema.safeParse(result.data);
  if (!parsed.success) {
    return {
      ok: false,
      status: result.status,
      error: {
        code: "INVALID_RESPONSE",
        message: "Phản hồi máy chủ không hợp lệ.",
      },
    };
  }
  return { ok: true, data: parsed.data, status: result.status };
}

export async function postLogin(body: {
  email: string;
  password: string;
}): Promise<ApiResult<{ user: PublicUser }>> {
  const result = await apiFetch<unknown>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!result.ok) return result;
  const parsed = AuthSessionResponseSchema.safeParse(result.data);
  if (!parsed.success) {
    return {
      ok: false,
      status: result.status,
      error: {
        code: "INVALID_RESPONSE",
        message: "Phản hồi máy chủ không hợp lệ.",
      },
    };
  }
  return { ok: true, data: parsed.data, status: result.status };
}

export async function postRegister(body: {
  email: string;
  password: string;
  displayName?: string;
  phone?: string;
}): Promise<ApiResult<{ user: PublicUser }>> {
  const result = await apiFetch<unknown>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!result.ok) return result;
  const parsed = AuthSessionResponseSchema.safeParse(result.data);
  if (!parsed.success) {
    return {
      ok: false,
      status: result.status,
      error: {
        code: "INVALID_RESPONSE",
        message: "Phản hồi máy chủ không hợp lệ.",
      },
    };
  }
  return { ok: true, data: parsed.data, status: result.status };
}

export async function postLogout(): Promise<ApiResult<{ ok: boolean }>> {
  return apiFetch("/api/auth/logout", { method: "POST" });
}

/** Map shared Zod flatten fieldErrors to first message per field. */
export function firstFieldErrors(
  fieldErrors: Record<string, string[] | undefined>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, messages] of Object.entries(fieldErrors)) {
    const msg = messages?.[0];
    if (msg) out[key] = msg;
  }
  return out;
}

// ─── Marketplace ──────────────────────────────────────────────────────────

function invalidResponse(status: number): ApiResult<never> {
  return {
    ok: false,
    status,
    error: {
      code: "INVALID_RESPONSE",
      message: "Phản hồi máy chủ không hợp lệ.",
    },
  };
}

/** Localized copy for MARKETPLACE_ERROR_CODES (@greencity/shared). */
const MARKETPLACE_ERROR_MESSAGES = {
  vi: {
    NETWORK_ERROR: "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.",
    UNKNOWN_ERROR: "Không thể hoàn tất yêu cầu. Vui lòng thử lại.",
    INVALID_RESPONSE: "Phản hồi máy chủ không hợp lệ.",
    SUBSCRIPTION_REQUIRED: "Bạn cần gói người mua để đặt giữ. Mua gói ở phần đầu trang.",
    LISTING_NOT_AVAILABLE: "Tin này vừa được người khác đặt giữ.",
    RESERVATION_NOT_FOUND: "Không tìm thấy đơn thu gom hoặc bạn không có quyền xem.",
    RESERVATION_NOT_ACTIVE: "Đơn đã hoàn tất hoặc đã hủy. Vui lòng tải lại dữ liệu.",
    CANNOT_RESERVE_OWN_LISTING: "Đây là tin đăng của bạn.",
    QUOTE_OUT_OF_PUBLISHED_RANGE: "Giá phải nằm trong khoảng đã công khai.",
    PENDING_QUOTE_EXISTS: "Yêu cầu này đã có báo giá đang chờ phản hồi.",
    SCRAP_REQUEST_NOT_QUOTABLE: "Yêu cầu này không còn ở trạng thái chờ báo giá.",
    QUOTE_NOT_PENDING: "Báo giá này không còn hiệu lực.",
    MEDIA_NOT_OWNED: "Không tìm thấy dữ liệu.",
    CATEGORY_NOT_FOUND: "Không tìm thấy dữ liệu.",
    SCRAP_REQUEST_NOT_FOUND: "Không tìm thấy dữ liệu.",
    MEDIA_ALREADY_USED: "Ảnh này đã dùng cho một yêu cầu khác. Hãy chọn ảnh khác.",
    CLEANUP_REPORT_NOT_FOUND: "Không tìm thấy dữ liệu báo cáo.",
    CLEANUP_REPORT_NOT_PENDING: "Báo cáo không còn ở trạng thái chờ duyệt.",
    USER_NOT_FOUND: "Không có tài khoản nào dùng email này.",
    SUBSCRIPTION_ALREADY_ACTIVE: "Tài khoản này đang còn gói người mua hiệu lực.",
    FILE_TOO_LARGE: "Ảnh quá lớn (tối đa 5 MB). Hãy chọn ảnh nhỏ hơn.",
    INVALID_IMAGE_TYPE: "Định dạng ảnh không được hỗ trợ. Chỉ chấp nhận JPG, PNG hoặc WebP.",
    MIME_MISMATCH: "Tệp tải lên không khớp định dạng ảnh hợp lệ (JPG, PNG hoặc WebP).",
    IMAGE_TOO_LARGE: "Kích thước ảnh quá lớn (tối đa 4096×4096 px).",
    ANIMATED_IMAGE_NOT_ALLOWED: "Không hỗ trợ ảnh động. Vui lòng chọn ảnh tĩnh.",
    INVALID_IMAGE: "Không thể đọc tệp ảnh này. Vui lòng chọn ảnh hợp lệ khác.",
    INVALID_UPLOAD: "Tệp tải lên không hợp lệ. Vui lòng thử lại.",
    MISSING_FILE: "Vui lòng chọn một tệp ảnh để tải lên.",
    VALIDATION_ERROR: "Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.",
    PHONE_TAKEN: "Số điện thoại này đã được đăng ký cho tài khoản khác.",
    FORBIDDEN: "Bạn không có quyền thực hiện thao tác này.",
    THROTTLER_EXCEPTION: "Quá nhiều yêu cầu. Vui lòng đợi một chút rồi thử lại.",
    TOO_MANY_REQUESTS: "Quá nhiều yêu cầu. Vui lòng đợi một chút rồi thử lại.",
    INVALID_JSON: "Dữ liệu gửi lên không hợp lệ. Vui lòng thử lại.",
  },
  en: {
    NETWORK_ERROR: "Unable to connect to the server. Check your network and try again.",
    UNKNOWN_ERROR: "Unable to complete the request. Please try again.",
    INVALID_RESPONSE: "The server returned an invalid response.",
    SUBSCRIPTION_REQUIRED: "A Buyer Pass is required to reserve a listing. Purchase one at the top of the page.",
    LISTING_NOT_AVAILABLE: "This listing was just reserved by someone else.",
    RESERVATION_NOT_FOUND: "Collection order not found or access is unavailable.",
    RESERVATION_NOT_ACTIVE: "This order was completed or cancelled. Please reload.",
    CANNOT_RESERVE_OWN_LISTING: "This is your listing.",
    QUOTE_OUT_OF_PUBLISHED_RANGE: "The price must be within the published range.",
    PENDING_QUOTE_EXISTS: "This request already has a quote awaiting a response.",
    SCRAP_REQUEST_NOT_QUOTABLE: "This request is no longer awaiting a quote.",
    QUOTE_NOT_PENDING: "This quote is no longer valid.",
    MEDIA_NOT_OWNED: "Data not found.",
    CATEGORY_NOT_FOUND: "Data not found.",
    SCRAP_REQUEST_NOT_FOUND: "Data not found.",
    MEDIA_ALREADY_USED: "This photo is already used by another request. Choose a different photo.",
    CLEANUP_REPORT_NOT_FOUND: "Report data not found.",
    CLEANUP_REPORT_NOT_PENDING: "This report is no longer awaiting review.",
    USER_NOT_FOUND: "No account uses that email address.",
    SUBSCRIPTION_ALREADY_ACTIVE: "That account already holds an active Buyer Pass.",
    FILE_TOO_LARGE: "Image file is too large (max 5 MB). Please choose a smaller file.",
    INVALID_IMAGE_TYPE: "Unsupported image format. Only JPG, PNG, or WebP images are allowed.",
    MIME_MISMATCH: "Uploaded file does not match a valid image format (JPG, PNG, or WebP).",
    IMAGE_TOO_LARGE: "Image dimensions are too large (max 4096×4096 px).",
    ANIMATED_IMAGE_NOT_ALLOWED: "Animated images are not allowed. Please choose a static image.",
    INVALID_IMAGE: "This image file could not be read. Please choose another valid image.",
    INVALID_UPLOAD: "Invalid file upload. Please try again.",
    MISSING_FILE: "Please select an image file to upload.",
    VALIDATION_ERROR: "Invalid input. Please check the form and try again.",
    PHONE_TAKEN: "This phone number is already registered to another account.",
    FORBIDDEN: "You do not have permission to perform this action.",
    THROTTLER_EXCEPTION: "Too many requests. Please wait a moment and try again.",
    TOO_MANY_REQUESTS: "Too many requests. Please wait a moment and try again.",
    INVALID_JSON: "Invalid request payload. Please try again.",
  },
} as const;

/** Localize a marketplace ApiError. Falls back to the server message. */
export function marketplaceErrorMessage(
  error: ParsedApiError,
  locale: string,
): string {
  const messages =
    locale === "en"
      ? MARKETPLACE_ERROR_MESSAGES.en
      : MARKETPLACE_ERROR_MESSAGES.vi;

  return (
    messages[error.code as keyof typeof messages] ??
    error.message ??
    (locale === "en"
      ? "Unable to complete the request. Please try again."
      : "Không thể hoàn tất yêu cầu. Vui lòng thử lại.")
  );
}

/** Build a same-origin <img> src from a MediaAssetPublic.downloadPath. */
export function mediaUrl(downloadPath: string): string {
  return `/api${downloadPath}`;
}

/**
 * Call after every authenticated marketplace fetch. A 401 mid-session means
 * the server-side session is gone (expired/revoked) — clear client auth state
 * and send the user back to /dang-nhap instead of leaving a stale UI up.
 */
export function checkAuthExpiry<T>(
  result: ApiResult<T>,
  clearSessionAndRedirect: () => void,
): ApiResult<T> {
  if (!result.ok && result.status === 401) clearSessionAndRedirect();
  return result;
}

const ScrapCategoryArraySchema = ScrapCategorySchema.array();

/** GET /api/scrap-categories — public price bands, no auth required. */
export async function fetchScrapCategories(): Promise<
  ApiResult<{ categories: ScrapCategory[] }>
> {
  const result = await apiFetch<unknown>("/api/scrap-categories");
  if (!result.ok) return result;
  const body = result.data as { categories?: unknown } | null;
  const parsed = ScrapCategoryArraySchema.safeParse(body?.categories);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: { categories: parsed.data }, status: result.status };
}

/** POST /api/media/upload — multipart, ONE file field named "file". */
export async function uploadMedia(
  file: File,
): Promise<ApiResult<MediaAssetPublic>> {
  const form = new FormData();
  form.append("file", file);
  const result = await apiFetch<unknown>("/api/media/upload", {
    method: "POST",
    body: form,
  });
  if (!result.ok) return result;
  const parsed = MediaAssetPublicSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

/**
 * POST /api/scrap-requests. Response shape beyond ok/error is not part of the
 * frozen contract table, so callers refetch /scrap-requests/mine (strictly
 * validated) to pick up the new row rather than trusting an assumed shape here.
 */
export async function postScrapRequest(
  body: CreateScrapRequest,
): Promise<ApiResult<unknown>> {
  return apiFetch<unknown>("/api/scrap-requests", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/** GET /api/scrap-requests/mine — seller's own requests + active quotes. */
export async function fetchMyScrapRequests(options?: PaginationOptions): Promise<
  ApiResult<ScrapRequestList>
> {
  const result = await apiFetch<unknown>(
    `/api/scrap-requests/mine${buildPaginationQuery(options)}`,
  );
  if (!result.ok) return result;
  const parsed = ScrapRequestListSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

/** POST /api/scrap-requests/:id/accept */
export async function acceptScrapRequestQuote(
  id: string,
): Promise<ApiResult<unknown>> {
  return apiFetch<unknown>(`/api/scrap-requests/${encodeURIComponent(id)}/accept`, {
    method: "POST",
  });
}

/** POST /api/scrap-requests/:id/reject */
export async function rejectScrapRequestQuote(
  id: string,
): Promise<ApiResult<unknown>> {
  return apiFetch<unknown>(`/api/scrap-requests/${encodeURIComponent(id)}/reject`, {
    method: "POST",
  });
}

/** GET /api/subscriptions/me — buyer reserve eligibility. */
export async function fetchSubscriptionState(): Promise<
  ApiResult<SubscriptionState>
> {
  const result = await apiFetch<unknown>("/api/subscriptions/me");
  if (!result.ok) return result;
  const parsed = SubscriptionStateSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

/**
 * POST /api/subscription-payments — starts a payOS VietQR checkout.
 *
 * The body is an empty object and must stay that way: the server refuses
 * anything else, because price and duration are its decision, not the client's.
 */
export async function createSubscriptionPayment(idempotencyKey: string): Promise<
  ApiResult<CreateSubscriptionPaymentResponse>
> {
  const result = await apiFetch<unknown>("/api/subscription-payments", {
    method: "POST",
    body: JSON.stringify({}),
    headers: { "Idempotency-Key": idempotencyKey },
  });
  if (!result.ok) return result;
  const parsed = CreateSubscriptionPaymentResponseSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

/**
 * GET /api/subscription-payments/:id — owner-only status.
 *
 * The id comes back out of sessionStorage, which anything running in the tab
 * can write, so it is encoded rather than interpolated raw into the path.
 */
export async function fetchSubscriptionPaymentStatus(
  paymentId: string,
): Promise<ApiResult<SubscriptionPaymentStatusResponse>> {
  const result = await apiFetch<unknown>(
    `/api/subscription-payments/${encodeURIComponent(paymentId)}`,
  );
  if (!result.ok) return result;
  const parsed = SubscriptionPaymentStatusResponseSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

/** GET /api/points/me — reward points balance and ledger entries. */
export async function fetchMyPoints(
  options?: RecentItemsOptions,
): Promise<ApiResult<PointsBalance>> {
  const result = await apiFetch<unknown>(
    `/api/points/me${buildRecentItemsQuery(options)}`,
  );
  if (!result.ok) return result;
  const parsed = PointsBalanceSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

/** GET /api/points/offers — demo-only partner coupon catalog. */
export async function fetchRewardOffers(): Promise<ApiResult<RewardOffers>> {
  const result = await apiFetch<unknown>("/api/points/offers");
  if (!result.ok) return result;
  const parsed = RewardOffersSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

/** GET /api/marketplace/listings — public. */
export async function fetchMarketplaceListings(options?: Partial<MarketplaceQuery>): Promise<
  ApiResult<MarketplaceListingList>
> {
  const result = await apiFetch<unknown>(
    `/api/marketplace/listings${buildPaginationQuery(options)}`,
  );
  if (!result.ok) return result;
  const parsed = MarketplaceListingListSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

/** Validate the reservation ID before navigating to the new private order. */
export async function reserveListing(
  id: string,
): Promise<ApiResult<ReserveListingResponse>> {
  const result = await apiFetch<unknown>(`/api/marketplace/listings/${encodeURIComponent(id)}/reserve`, {
    method: "POST",
  });
  if (!result.ok) return result;
  const parsed = ReserveListingResponseSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

/**
 * GET /api/admin/scrap-requests?status=SUBMITTED — ADMIN only. Reuses
 * ScrapRequestListSchema: the table gives no separate admin-view schema, and
 * every field the admin screen needs (category, weight, media, note) is
 * already on ScrapRequestSchema.
 */
export async function fetchAdminSubmittedScrapRequests(): Promise<
  ApiResult<ScrapRequestList>
> {
  const result = await apiFetch<unknown>(
    "/api/admin/scrap-requests?status=SUBMITTED",
  );
  if (!result.ok) return result;
  const parsed = ScrapRequestListSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

/** POST /api/admin/scrap-requests/:id/quote — ADMIN only. */
export async function postAdminQuote(
  id: string,
  body: CreateQuoteRequest,
): Promise<ApiResult<unknown>> {
  return apiFetch<unknown>(`/api/admin/scrap-requests/${encodeURIComponent(id)}/quote`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

// ─── Chatwoot ────────────────────────────────────────────────────────────────

/**
 * Verified identity for the signed-in user. Returns an error result for
 * anonymous visitors (401) and when identity validation is not switched on
 * (503) — both are ordinary states, and the widget stays anonymous in each.
 */
export async function fetchChatwootIdentity(): Promise<
  ApiResult<ChatwootIdentity>
> {
  const result = await apiFetch<unknown>("/api/chatwoot/identity");
  if (!result.ok) return result;
  const parsed = ChatwootIdentitySchema.safeParse(result.data);
  if (!parsed.success) {
    return {
      ok: false,
      status: result.status,
      error: {
        code: "INVALID_RESPONSE",
        message: "Phản hồi máy chủ không hợp lệ.",
      },
    };
  }
  return { ok: true, data: parsed.data, status: result.status };
}

// ─── Geocoding ───────────────────────────────────────────────────────────────

/**
 * Pin → address components, resolved by our API via Nominatim rather than
 * directly from the browser so the server can enforce the required User-Agent
 * and rate-limit policy.
 */
export async function reverseGeocode(
  latitude: number,
  longitude: number,
): Promise<ApiResult<ReverseGeocodeResult>> {
  const query = new URLSearchParams({
    lat: String(latitude),
    lng: String(longitude),
  });
  const result = await apiFetch<unknown>(
    `/api/locations/reverse-geocode?${query}`,
  );
  if (!result.ok) return result;
  const parsed = ReverseGeocodeResultSchema.safeParse(result.data);
  if (!parsed.success) {
    return {
      ok: false,
      status: result.status,
      error: {
        code: "INVALID_RESPONSE",
        message: "Phản hồi máy chủ không hợp lệ.",
      },
    };
  }
  return { ok: true, data: parsed.data, status: result.status };
}

// ─── Cleanup reports ─────────────────────────────────────────────────────────

export async function postCleanupReport(
  body: CreateCleanupReport,
): Promise<ApiResult<unknown>> {
  return apiFetch<unknown>("/api/cleanup-reports", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function fetchMyCleanupReports(
  options?: RecentItemsOptions,
): Promise<
  ApiResult<CleanupReportList>
> {
  const result = await apiFetch<unknown>(
    `/api/cleanup-reports/mine${buildRecentItemsQuery(options)}`,
  );
  if (!result.ok) return result;
  const parsed = CleanupReportListSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

export async function fetchPickupUpdates(): Promise<ApiResult<PickupUpdates>> {
  const result = await apiFetch<unknown>("/api/account/pickup-updates", { cache: "no-store" });
  if (!result.ok) return result;
  const parsed = PickupUpdatesSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

/** GET /api/account/history — authenticated, bounded account-only snapshots. */
export async function fetchAccountHistory(
  options?: RecentItemsOptions,
): Promise<ApiResult<AccountHistory>> {
  const result = await apiFetch<unknown>(
    `/api/account/history${buildRecentItemsQuery(options)}`,
  );
  if (!result.ok) return result;
  const parsed = AccountHistorySchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

export async function fetchAdminCleanupReports(): Promise<
  ApiResult<CleanupReportList>
> {
  const result = await apiFetch<unknown>(
    "/api/admin/cleanup-reports?status=SUBMITTED",
  );
  if (!result.ok) return result;
  const parsed = CleanupReportListSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

/** Reserved listings only: those are the ones an admin can still complete. */
export async function fetchAdminReservedListings(options?: PaginationOptions): Promise<
  ApiResult<AdminListingList>
> {
  const query = new URLSearchParams({ status: "RESERVED" });
  if (options?.limit !== undefined) query.set("limit", String(options.limit));
  if (options?.cursor !== undefined) query.set("cursor", options.cursor);
  const result = await apiFetch<unknown>(`/api/admin/listings?${query}`);
  if (!result.ok) return result;
  const parsed = AdminListingListSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

export async function fetchReservation(id: string): Promise<ApiResult<ReservationDetail>> {
  const result = await apiFetch<unknown>(`/api/marketplace/reservations/${encodeURIComponent(id)}`);
  if (!result.ok) return result;
  const parsed = ReservationDetailSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

export async function completeReservation(id: string, body: CompleteReservation): Promise<ApiResult<unknown>> {
  return apiFetch<unknown>(`/api/admin/reservations/${encodeURIComponent(id)}/complete`, {
    method: "POST", body: JSON.stringify(body),
  });
}

export async function scheduleReservation(id: string, body: ScheduleReservation): Promise<ApiResult<unknown>> {
  return apiFetch<unknown>(`/api/admin/reservations/${encodeURIComponent(id)}/schedule`, {
    method: "POST", body: JSON.stringify(body),
  });
}

export async function cancelReservation(id: string, body: CancelReservation): Promise<ApiResult<unknown>> {
  return apiFetch<unknown>(`/api/admin/reservations/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/** POST /api/admin/subscriptions — hand a buyer pass out without a payment. */
export async function grantSubscription(
  input: GrantSubscriptionRequest,
): Promise<ApiResult<GrantSubscriptionResponse>> {
  const result = await apiFetch<unknown>("/api/admin/subscriptions", {
    method: "POST",
    body: JSON.stringify(input),
  });
  if (!result.ok) return result;
  const parsed = GrantSubscriptionResponseSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

export async function verifyCleanupReport(
  id: string,
): Promise<ApiResult<unknown>> {
  return apiFetch<unknown>(`/api/admin/cleanup-reports/${encodeURIComponent(id)}/verify`, {
    method: "POST",
  });
}

export async function rejectCleanupReport(
  id: string,
): Promise<ApiResult<unknown>> {
  return apiFetch<unknown>(`/api/admin/cleanup-reports/${encodeURIComponent(id)}/reject`, {
    method: "POST",
  });
}

// ─── Homepage public stats & reports ─────────────────────────────────────────

export async function fetchHomeStats(): Promise<ApiResult<HomeStats>> {
  const result = await apiFetch<unknown>("/api/stats");
  if (!result.ok) return result;
  const parsed = HomeStatsSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}

export async function fetchPublicCleanupReports(): Promise<
  ApiResult<PublicCleanupReportList>
> {
  const result = await apiFetch<unknown>("/api/cleanup-reports/public");
  if (!result.ok) return result;
  const parsed = PublicCleanupReportListSchema.safeParse(result.data);
  if (!parsed.success) return invalidResponse(result.status);
  return { ok: true, data: parsed.data, status: result.status };
}
