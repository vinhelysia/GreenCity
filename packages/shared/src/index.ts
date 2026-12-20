import { z } from "zod";

/** Shared health response (API + clients). */
export const HealthStatusSchema = z.object({
  status: z.enum(["ok", "degraded", "error"]),
  service: z.string(),
  timestamp: z.string(),
  checks: z
    .object({
      database: z.enum(["up", "down"]).optional(),
      postgis: z.enum(["up", "down"]).optional(),
    })
    .optional(),
});

export type HealthStatus = z.infer<typeof HealthStatusSchema>;

/** Standard API error body. */
export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string().optional(),
  }),
});

export type ApiError = z.infer<typeof ApiErrorSchema>;

/** A cursor payload is server-issued and encoded before it reaches a client. */
export const PaginationCursorSchema = z
  .object({
    // The encoder always emits Date#toISOString(). Keeping the accepted shape
    // canonical avoids accepting a different date representation as a cursor.
    createdAt: z.string().datetime({ offset: true }).max(40),
    id: z.string().min(1).max(128),
  })
  .strict();
export type PaginationCursor = z.infer<typeof PaginationCursorSchema>;

/** Opaque, URL-safe encoding of PaginationCursorSchema. */
export const PaginationCursorTokenSchema = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[A-Za-z0-9_-]+$/);

/** Shared list-query contract for cursor-paginated endpoints. */
export const PaginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: PaginationCursorTokenSchema.optional(),
});
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

export const MarketplaceQuerySchema = PaginationQuerySchema.extend({
  q: z.string().trim().min(1).max(80).optional(),
  minWeightKg: z.union([z.number(), z.string().regex(/^\d+(?:[.,]\d+)?$/)])
    .transform((value) => Number(String(value).replace(",", ".")))
    .pipe(z.number().positive().max(1000)).optional(),
  maxPricePerKgVnd: z.union([z.number(), z.string().regex(/^\d+$/)])
    .transform(Number)
    .pipe(z.number().int().positive().max(2_147_483_647)).optional(),
});
export type MarketplaceQuery = z.infer<typeof MarketplaceQuerySchema>;

// The listing stores the Vietnamese name. Search and display share its aliases.
export const CATEGORY_TRANSLATIONS_EN: Readonly<Record<string, string>> = {
  "Chai nhựa PET": "PET Plastic Bottles",
  "Chai thủy tinh": "Glass Bottles",
  "Giấy carton": "Cardboard",
  "Lon nhôm": "Aluminum Cans",
  "Sắt vụn": "Scrap Iron",
};

/**
 * Optional bounded snapshot for an existing owner-only list. It intentionally
 * has no cursor: callers use it for a small "Recent" panel, while legacy full
 * history screens can keep their current no-query behaviour until they receive
 * a real paginated contract.
 */
export const RecentItemsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(10).optional(),
});
export type RecentItemsQuery = z.infer<typeof RecentItemsQuerySchema>;

export const APP_NAME = "GreenCity" as const;

/** Cookie name for opaque session token (HttpOnly). */
export const SESSION_COOKIE_NAME = "gc_session" as const;

// ─── Identity enums (mirror Prisma; clients must not set privileged roles) ───

export const UserRoleSchema = z.enum(["USER", "ADMIN", "CLEANUP_PARTNER"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const UserStatusSchema = z.enum(["ACTIVE", "DISABLED", "PENDING"]);
export type UserStatus = z.infer<typeof UserStatusSchema>;

export const USER_ROLES = UserRoleSchema.options;
export const PRIVILEGED_ROLES = ["ADMIN", "CLEANUP_PARTNER"] as const satisfies readonly UserRole[];

// ─── Auth contracts ──────────────────────────────────────────────────────────

export const RegisterRequestSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(8).max(128),
  displayName: z.string().trim().min(1).max(80).optional(),
  phone: z
    .string()
    .trim()
    .min(8)
    .max(32)
    .regex(/^\+?[0-9\s-]+$/)
    .optional(),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

// Exact same-origin destinations only, including next-intl's localized URLs.
export const GoogleOAuthStartSchema = z.object({
  returnTo: z.enum([
    "/", "/thung-rac", "/dich-vu", "/ban-phe-lieu", "/dong-gop", "/cho-online",
    "/diem-thuong", "/tai-khoan", "/admin/bao-gia", "/admin/dong-gop", "/admin/giao-dich",
    "/en", "/en/recycling-bins", "/en/services", "/en/sell-scrap", "/en/community-cleanup",
    "/en/marketplace", "/en/rewards", "/en/account", "/en/admin/quotes", "/en/admin/cleanup",
    "/en/admin/transactions",
  ]).default("/tai-khoan"),
});
export type GoogleOAuthStart = z.infer<typeof GoogleOAuthStartSchema>;
export const GoogleOAuthStatusSchema = z.object({ enabled: z.boolean(), linked: z.boolean() });
export const GoogleOAuthUrlSchema = z.object({
  url: z.string().url().regex(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/),
});

export const PublicUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  displayName: z.string().nullable(),
  phone: z.string().nullable(),
  roles: z.array(UserRoleSchema),
  status: UserStatusSchema,
  createdAt: z.string(),
});
export type PublicUser = z.infer<typeof PublicUserSchema>;

export const AuthMeResponseSchema = z.object({
  user: PublicUserSchema,
});
export type AuthMeResponse = z.infer<typeof AuthMeResponseSchema>;

export const AuthSessionResponseSchema = z.object({
  user: PublicUserSchema,
});
export type AuthSessionResponse = z.infer<typeof AuthSessionResponseSchema>;

// ─── Location contracts ──────────────────────────────────────────────────────

/** Exact location — owner/admin only; never serialize as public. */
export const LocationExactSchema = z.object({
  id: z.string(),
  ownerId: z.string(),
  label: z.string().nullable(),
  addressLine: z.string().nullable(),
  ward: z.string().nullable(),
  district: z.string().nullable(),
  city: z.string().nullable(),
  country: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type LocationExactDto = z.infer<typeof LocationExactSchema>;

/** Public/coarse location — no street address, no exact coordinates. */
export const LocationPublicSchema = z.object({
  id: z.string(),
  approxLatitude: z.number(),
  approxLongitude: z.number(),
  city: z.string().nullable(),
  district: z.string().nullable(),
  ward: z.string().nullable(),
  gridCell: z.string().nullable(),
});
export type LocationPublicDto = z.infer<typeof LocationPublicSchema>;

export const CreateLocationRequestSchema = z.object({
  label: z.string().trim().max(120).optional(),
  addressLine: z.string().trim().max(240).optional(),
  ward: z.string().trim().max(120).optional(),
  district: z.string().trim().max(120).optional(),
  city: z.string().trim().max(120).optional(),
  country: z.string().trim().max(2).default("VN"),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export type CreateLocationRequest = z.infer<typeof CreateLocationRequestSchema>;

// ─── Media contracts ─────────────────────────────────────────────────────────

export const MediaAssetPublicSchema = z.object({
  id: z.string(),
  ownerId: z.string(),
  contentType: z.string(),
  byteSize: z.number().int().nonnegative(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  createdAt: z.string(),
  /** Application download path only — never file:// or absolute FS paths. */
  downloadPath: z.string(),
});
export type MediaAssetPublic = z.infer<typeof MediaAssetPublicSchema>;

export const ALLOWED_IMAGE_MIME = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const MEDIA_MAX_BYTES = 5 * 1024 * 1024;
export const MEDIA_MAX_DIMENSION = 4096;

// ─── Marketplace: published price list ───────────────────────────────────────

/**
 * Public price band for one material. GreenCity publishes the range up front so
 * a seller knows roughly what they will be paid before submitting anything, and
 * an admin quote must land inside it (server-enforced —
 * QUOTE_OUT_OF_PUBLISHED_RANGE). That turns "transparent pricing" from a claim
 * into a constraint.
 *
 * Invariant: minPricePerKgVnd <= maxPricePerKgVnd.
 *
 * Everything in this slice is priced per kilogram, so there is deliberately no
 * `unit` field. Per-item pricing later is a real change that deserves its own
 * migration rather than a default that quietly means "kg".
 */
export const ScrapCategorySchema = z.object({
  id: z.string(),
  /** Display name, e.g. "Chai nhựa PET". */
  name: z.string(),
  minPricePerKgVnd: z.number().int().positive(),
  maxPricePerKgVnd: z.number().int().positive(),
  active: z.boolean(),
});
export type ScrapCategory = z.infer<typeof ScrapCategorySchema>;

// ─── Marketplace: scrap request ──────────────────────────────────────────────

export const ScrapRequestStatusSchema = z.enum([
  "SUBMITTED",
  "QUOTED",
  "ACCEPTED",
  "REJECTED",
]);
export type ScrapRequestStatus = z.infer<typeof ScrapRequestStatusSchema>;

/**
 * Seller submits scrap for quotation. Status is assigned by the server and is
 * never accepted from a client, in line with the role/status rule on register.
 */
export const CreateScrapRequestSchema = z.object({
  categoryId: z.string().min(1),
  estimatedWeightKg: z.number().positive().max(1000),
  /**
   * Exactly one photo, required. It must already belong to the submitting
   * seller — a foreign asset id is rejected as MEDIA_NOT_OWNED, reported as 404
   * so the response does not confirm that the asset exists.
   */
  mediaAssetId: z.string().min(1),
  note: z.string().trim().max(500).optional(),
});
export type CreateScrapRequest = z.infer<typeof CreateScrapRequestSchema>;

// ─── Marketplace: quote ──────────────────────────────────────────────────────

/**
 * SUPERSEDED marks a quote replaced by a newer one on the same request. Quotes
 * are kept rather than overwritten so the price history stays auditable.
 */
export const QuoteStatusSchema = z.enum([
  "PENDING",
  "ACCEPTED",
  "REJECTED",
  "SUPERSEDED",
]);
export type QuoteStatus = z.infer<typeof QuoteStatusSchema>;

export const QuoteSchema = z.object({
  id: z.string(),
  scrapRequestId: z.string(),
  /** What GreenCity pays the seller per kg. Must sit inside the category band. */
  pricePerKgVnd: z.number().int().positive(),
  status: QuoteStatusSchema,
  createdAt: z.string(),
  acceptedAt: z.string().nullable(),
});
export type Quote = z.infer<typeof QuoteSchema>;

/** ADMIN only. The scrap request is identified by the route, not the body. */
export const CreateQuoteRequestSchema = z.object({
  pricePerKgVnd: z.number().int().positive(),
});
export type CreateQuoteRequest = z.infer<typeof CreateQuoteRequestSchema>;

/** Seller's own view of a request, including the quote awaiting their decision. */
export const ScrapRequestSchema = z.object({
  id: z.string(),
  sellerId: z.string(),
  category: ScrapCategorySchema,
  estimatedWeightKg: z.number().positive(),
  media: MediaAssetPublicSchema,
  note: z.string().nullable(),
  status: ScrapRequestStatusSchema,
  createdAt: z.string(),
  /** Latest non-superseded quote, or null before the first quote. */
  activeQuote: QuoteSchema.nullable(),
});
export type ScrapRequestDto = z.infer<typeof ScrapRequestSchema>;

export const ScrapRequestListSchema = z.object({
  requests: z.array(ScrapRequestSchema),
  nextCursor: PaginationCursorTokenSchema.optional(),
});
export type ScrapRequestList = z.infer<typeof ScrapRequestListSchema>;

// ─── Marketplace: listing ────────────────────────────────────────────────────

export const ListingStatusSchema = z.enum([
  "AVAILABLE",
  "RESERVED",
  "COMPLETED",
  "CANCELLED",
]);
export type ListingStatus = z.infer<typeof ListingStatusSchema>;

/**
 * Buyer-facing listing.
 *
 * Deliberately omits sellerId, any seller contact detail, and any exact
 * location: a subscribed buyer browsing the market must not be able to identify
 * or contact the seller and settle off-platform. The row itself stores both the
 * seller-side and buyer-side price for accounting; only the buyer-side price is
 * ever serialized here.
 *
 * `isOwn` exists so the UI can hide the reserve action on a seller's own
 * listing. The server still rejects the attempt
 * (CANNOT_RESERVE_OWN_LISTING) — this only avoids offering an action that is
 * guaranteed to fail.
 */
export const MarketplaceListingSchema = z.object({
  id: z.string(),
  categoryName: z.string(),
  estimatedWeightKg: z.number().positive(),
  /** What the buyer pays per kg, snapshot taken when the listing was created. */
  buyerPricePerKgVnd: z.number().int().positive(),
  /** buyerPricePerKgVnd * estimatedWeightKg, rounded. Derived, never stored. */
  estimatedTotalVnd: z.number().int().nonnegative(),
  /** Public per-kg rate band for this listing's category (ScrapCategory.min/maxPricePerKgVnd). */
  priceBandMinVnd: z.number().int().positive(),
  priceBandMaxVnd: z.number().int().positive(),
  status: ListingStatusSchema,
  mediaDownloadPath: z.string(),
  isOwn: z.boolean(),
  createdAt: z.string(),
});
export type MarketplaceListing = z.infer<typeof MarketplaceListingSchema>;

export const MarketplaceListingListSchema = z.object({
  listings: z.array(MarketplaceListingSchema),
  nextCursor: PaginationCursorTokenSchema.optional(),
});
export type MarketplaceListingList = z.infer<typeof MarketplaceListingListSchema>;

// ─── Marketplace: reservation ────────────────────────────────────────────────

/**
 * At most one active reservation per listing, enforced by a partial unique
 * index and a conditional status update. Two buyers racing on
 * the same listing produce exactly one 201 and one 409 LISTING_NOT_AVAILABLE.
 */
export const ReservationSchema = z.object({
  id: z.string(),
  listingId: z.string(),
  buyerId: z.string(),
  createdAt: z.string(),
});
export type Reservation = z.infer<typeof ReservationSchema>;

export const ReserveListingResponseSchema = z.object({ ok: z.literal(true), reservationId: z.string().min(1) });
export type ReserveListingResponse = z.infer<typeof ReserveListingResponseSchema>;

export const ReservationStatusSchema = z.enum(["RESERVED", "COMPLETED", "CANCELLED"]);

export const PickupUpdatesSchema = z.object({
  userId: z.string().min(1),
  updates: z.array(z.object({
    reservationId: z.string().min(1),
    categoryName: z.string(),
    status: ReservationStatusSchema,
    scheduledAt: z.string().datetime().nullable(),
    updatedAt: z.string().datetime(),
  })).max(10),
});
export type PickupUpdates = z.infer<typeof PickupUpdatesSchema>;
export const ScheduleReservationSchema = z.object({
  scheduledAt: z.string().datetime({ offset: true }),
  pickupLocation: z.string().trim().min(3).max(240),
  coordinatorContact: z.string().trim().min(3).max(160),
});
export type ScheduleReservation = z.infer<typeof ScheduleReservationSchema>;

export const CompleteReservationSchema = z.object({
  actualWeightKg: z.number().finite().positive().max(1000),
  sellerReceivedAmountVnd: z.number().int().positive().max(2147483647),
  receiptNote: z.string().trim().min(3).max(500),
});
export type CompleteReservation = z.infer<typeof CompleteReservationSchema>;

export const CancelReservationSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});
export type CancelReservation = z.infer<typeof CancelReservationSchema>;

const ReservationContactSchema = z.object({
  displayName: z.string().nullable(),
  email: z.string(),
  phone: z.string().nullable(),
});

/** Private operational data: participant/admin access only, never public browse. */
export const ReservationDetailSchema = z.object({
  id: z.string(),
  listingId: z.string(),
  status: ReservationStatusSchema,
  categoryName: z.string(),
  estimatedWeightKg: z.number().positive(),
  estimatedTotalVnd: z.number().int().nonnegative(),
  createdAt: z.string(),
  scheduledAt: z.string().nullable(),
  pickupLocation: z.string().nullable(),
  coordinatorContact: z.string().nullable(),
  completedAt: z.string().nullable(),
  actualWeightKg: z.number().positive().nullable(),
  sellerReceivedAmountVnd: z.number().int().positive().nullable(),
  receiptNote: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  /** Existing account contact fields, available only to the coordinating admin. */
  contacts: z.object({ seller: ReservationContactSchema, buyer: ReservationContactSchema }).nullable(),
});
export type ReservationDetail = z.infer<typeof ReservationDetailSchema>;

export const AdminListingListSchema = z.object({
  listings: z.array(MarketplaceListingSchema.extend({ reservation: ReservationDetailSchema.nullable() })),
  nextCursor: PaginationCursorTokenSchema.optional(),
});
export type AdminListingList = z.infer<typeof AdminListingListSchema>;

// ─── Marketplace: subscription gate ──────────────────────────────────────────

export const SubscriptionStatusSchema = z.enum([
  "ACTIVE",
  "EXPIRED",
  "CANCELLED",
]);
export type SubscriptionStatus = z.infer<typeof SubscriptionStatusSchema>;

/**
 * Eligibility to reserve a listing. Buyer is NOT a role — roles stay
 * USER/ADMIN/CLEANUP_PARTNER and this entity gates the behaviour instead.
 *
 * Carries no billing concepts on purpose: no plan tier, price, invoice, renewal
 * date or provider reference — those live on SubscriptionPayment instead. Rows
 * come from either a seeded/admin-created demo row or a paid buyer pass.
 *
 * Eligible means status is ACTIVE and startsAt <= now < expiresAt. Several rows
 * per user are allowed so history survives, and overlapping active rows are
 * harmless because eligibility is a query rather than a stored flag.
 */
export const SubscriptionSchema = z.object({
  id: z.string(),
  userId: z.string(),
  status: SubscriptionStatusSchema,
  startsAt: z.string(),
  expiresAt: z.string(),
  /** Optional demo/admin labelling only — a paid pass leaves this null. */
  note: z.string().nullable(),
});
export type Subscription = z.infer<typeof SubscriptionSchema>;

/** Drives whether the UI offers the reserve action at all. */
export const SubscriptionStateSchema = z.object({
  eligible: z.boolean(),
  subscription: SubscriptionSchema.nullable(),
  checkoutAvailable: z.boolean().default(false),
});
export type SubscriptionState = z.infer<typeof SubscriptionStateSchema>;

/**
 * An admin handing someone a buyer pass without a payment — the
 * "admin-created" half of the sentence above. It exists because payOS is the
 * only other way to become eligible and payOS has never been exercised against
 * a real merchant account, so without this the pass is unobtainable.
 *
 * `note` is required, not optional: a pass granted for free with no recorded
 * reason is indistinguishable from one granted by mistake.
 */
export const GrantSubscriptionRequestSchema = z.object({
  email: z.string().email(),
  /** Capped at a year so a typo cannot mint a decade-long pass. */
  durationDays: z.number().int().positive().max(365).default(30),
  note: z.string().trim().min(1).max(500),
});
export type GrantSubscriptionRequest = z.infer<
  typeof GrantSubscriptionRequestSchema
>;

export const GrantSubscriptionResponseSchema = z.object({
  subscription: SubscriptionSchema,
  userEmail: z.string(),
});
export type GrantSubscriptionResponse = z.infer<
  typeof GrantSubscriptionResponseSchema
>;

// ─── Payment contracts ───────────────────────────────────────────────────────

export const SubscriptionPaymentStatusSchema = z.enum([
  "PENDING",
  "PAID",
  "FAILED",
]);
export type SubscriptionPaymentStatus = z.infer<
  typeof SubscriptionPaymentStatusSchema
>;

/** Safe display value only; provider IDs and checkout URLs never leave the API. */
export const SubscriptionPaymentProviderSchema = z.enum(["MOMO", "PAYOS"]);
export type SubscriptionPaymentProvider = z.infer<
  typeof SubscriptionPaymentProviderSchema
>;

export const CreateSubscriptionPaymentResponseSchema = z.object({
  paymentId: z.string(),
  payUrl: z.string().url(),
});
export type CreateSubscriptionPaymentResponse = z.infer<
  typeof CreateSubscriptionPaymentResponseSchema
>;

export const SubscriptionPaymentStatusResponseSchema = z.object({
  id: z.string(),
  status: SubscriptionPaymentStatusSchema,
  amountVnd: z.number().int(),
  paidAt: z.string().nullable(),
});
export type SubscriptionPaymentStatusResponse = z.infer<
  typeof SubscriptionPaymentStatusResponseSchema
>;

/** Always bounded: this endpoint is an account dashboard snapshot, not a ledger. */
export const AccountHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(10).default(5),
});
export type AccountHistoryQuery = z.infer<typeof AccountHistoryQuerySchema>;

/** A participant's own reservation, without counterpart identity or contact details. */
export const AccountReservationHistorySchema = z.object({
  id: z.string(),
  categoryName: z.string(),
  estimatedWeightKg: z.number().positive(),
  buyerPricePerKgVnd: z.number().int().positive(),
  estimatedTotalVnd: z.number().int().nonnegative(),
  status: ReservationStatusSchema,
  role: z.enum(["BUYER", "SELLER"]),
  createdAt: z.string().datetime({ offset: true }),
});
export type AccountReservationHistory = z.infer<
  typeof AccountReservationHistorySchema
>;

/** Account-owned Buyer Pass periods, including admin grants but no admin note. */
export const AccountSubscriptionHistorySchema = z.object({
  id: z.string(),
  status: SubscriptionStatusSchema,
  startsAt: z.string().datetime({ offset: true }),
  expiresAt: z.string().datetime({ offset: true }),
});
export type AccountSubscriptionHistory = z.infer<
  typeof AccountSubscriptionHistorySchema
>;

/** Safe payment status display; provider identifiers and checkout URLs stay private. */
export const AccountPaymentHistorySchema = z.object({
  id: z.string(),
  provider: SubscriptionPaymentProviderSchema,
  status: SubscriptionPaymentStatusSchema,
  amountVnd: z.number().int().positive(),
  createdAt: z.string().datetime({ offset: true }),
  paidAt: z.string().datetime({ offset: true }).nullable(),
});
export type AccountPaymentHistory = z.infer<typeof AccountPaymentHistorySchema>;

/**
 * The small account-only read model for data not already served by existing
 * owner endpoints. Each array is independently bounded by the same request
 * limit and has a deterministic order server-side.
 */
export const AccountHistorySchema = z.object({
  reservations: z.array(AccountReservationHistorySchema),
  subscriptions: z.array(AccountSubscriptionHistorySchema),
  payments: z.array(AccountPaymentHistorySchema),
});
export type AccountHistory = z.infer<typeof AccountHistorySchema>;

export const PAYMENT_ERROR_CODES = [
  "PAYMENT_NOT_CONFIGURED",
  "PAYMENT_PROVIDER_UNAVAILABLE",
  "PAYMENT_PROVIDER_REJECTED",
  "PAYMENT_NOT_FOUND",
  "PAYMENT_CHECKOUT_IN_PROGRESS",
] as const;
export type PaymentErrorCode = (typeof PAYMENT_ERROR_CODES)[number];

// ─── Marketplace: error codes ────────────────────────────────────────────────

/**
 * Returned in ApiErrorSchema.error.code. The frontend maps these to Vietnamese
 * messages; never branch on message text, which is free to change.
 */
export const MARKETPLACE_ERROR_CODES = [
  "CATEGORY_NOT_FOUND",
  "SCRAP_REQUEST_NOT_FOUND",
  "SCRAP_REQUEST_NOT_QUOTABLE",
  "MEDIA_NOT_OWNED",
  "QUOTE_NOT_PENDING",
  "QUOTE_OUT_OF_PUBLISHED_RANGE",
  "PENDING_QUOTE_EXISTS",
  "LISTING_NOT_AVAILABLE",
  "RESERVATION_NOT_FOUND",
  "RESERVATION_NOT_ACTIVE",
  "SUBSCRIPTION_REQUIRED",
  "CANNOT_RESERVE_OWN_LISTING",
  // A photo can back only one scrap request (MediaAsset.mediaAssetId is unique
  // at the DB level); resubmitting the same asset returns this.
  "MEDIA_ALREADY_USED",
] as const;
export type MarketplaceErrorCode = (typeof MARKETPLACE_ERROR_CODES)[number];

// ─── Cleanup reports ─────────────────────────────────────────────────────────

export const CleanupReportStatusSchema = z.enum([
  "SUBMITTED",
  "VERIFIED",
  "REJECTED",
]);
export type CleanupReportStatus = z.infer<typeof CleanupReportStatusSchema>;

/**
 * Coordinates are optional — a reporter may deny location access and type an
 * address instead — but never half-present: one without the other is a bug in
 * the client, not a partial location, and the same rule is a CHECK constraint
 * on the table.
 */
export const CreateCleanupReportSchema = z
  .object({
    description: z.string().trim().min(10).max(1000),
    mediaAssetId: z.string().min(1),
    addressLine: z.string().trim().max(240).optional(),
    ward: z.string().trim().max(120).optional(),
    district: z.string().trim().max(120).optional(),
    city: z.string().trim().max(120).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  })
  .refine(
    (v) =>
      (v.latitude === undefined) === (v.longitude === undefined),
    {
      message: 'latitude and longitude must be provided together',
      path: ['longitude'],
    },
  );
export type CreateCleanupReport = z.infer<typeof CreateCleanupReportSchema>;

/**
 * Reporter's own view, also what admins act on. Carries the EXACT coordinates:
 * a cleanup crew has to find the pile. Never serve this shape to an
 * unauthenticated audience — PublicCleanupReportSchema is that one, and it
 * deliberately has no coordinates at all.
 */
export const CleanupReportSchema = z.object({
  id: z.string(),
  reporterId: z.string(),
  description: z.string(),
  addressLine: z.string().nullable(),
  ward: z.string().nullable(),
  district: z.string().nullable(),
  city: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  media: MediaAssetPublicSchema,
  status: CleanupReportStatusSchema,
  createdAt: z.string(),
});
export type CleanupReportDto = z.infer<typeof CleanupReportSchema>;

export const CleanupReportListSchema = z.object({
  reports: z.array(CleanupReportSchema),
});
export type CleanupReportList = z.infer<typeof CleanupReportListSchema>;

// ─── Homepage: public read models ────────────────────────────────────────────

/**
 * A VERIFIED cleanup report shown publicly on the homepage. Deliberately
 * anonymized: NO reporterId, NO street address (addressLine), NO ward — only a
 * coarse city/district, the description, a public photo path, and when it was
 * verified. A public dump site is not private, but the reporter's identity and
 * precise location must never appear in a public feed.
 */
export const PublicCleanupReportSchema = z.object({
  id: z.string(),
  description: z.string(),
  city: z.string().nullable(),
  district: z.string().nullable(),
  /** Same-origin public photo path, e.g. /cleanup-reports/:id/photo. */
  photoPath: z.string(),
  verifiedAt: z.string(),
});
export type PublicCleanupReport = z.infer<typeof PublicCleanupReportSchema>;

export const PublicCleanupReportListSchema = z.object({
  reports: z.array(PublicCleanupReportSchema),
});
export type PublicCleanupReportList = z.infer<
  typeof PublicCleanupReportListSchema
>;

/**
 * Homepage impact numbers. Every field is a REAL aggregate count from the
 * database — never a fabricated or inflated figure. Small honest numbers on a
 * demo dataset are fine.
 */
export const HomeStatsSchema = z.object({
  availableListings: z.number().int().nonnegative(),
  verifiedCleanupReports: z.number().int().nonnegative(),
  /** Sum of estimatedWeightKg across all marketplace listings. */
  scrapWeightKg: z.number().nonnegative(),
  /** Sum of every positive ledger delta ever awarded, across all users. */
  totalPointsAwarded: z.number().int().nonnegative(),
});
export type HomeStats = z.infer<typeof HomeStatsSchema>;

export const CLEANUP_ERROR_CODES = [
  "CLEANUP_REPORT_NOT_FOUND",
  "CLEANUP_REPORT_NOT_PENDING",
] as const;
export type CleanupErrorCode = (typeof CLEANUP_ERROR_CODES)[number];

// ─── Service area ────────────────────────────────────────────────────────────

/**
 * Bounding box around Ho Chi Minh City, wide enough to include Củ Chi in the
 * north-west and Cần Giờ in the south-east.
 *
 * A box, not a real boundary: it over-covers at the corners. That is the right
 * trade for what it drives — a *warning* that GreenCity may not collect there
 * yet. It must never become a hard reject, because a genuine dumping site
 * outside the box is still worth reporting.
 */
export const HCMC_BOUNDS = {
  minLatitude: 10.35,
  maxLatitude: 11.2,
  minLongitude: 106.35,
  maxLongitude: 107.05,
} as const;

export function isWithinHcmc(latitude: number, longitude: number): boolean {
  return (
    latitude >= HCMC_BOUNDS.minLatitude &&
    latitude <= HCMC_BOUNDS.maxLatitude &&
    longitude >= HCMC_BOUNDS.minLongitude &&
    longitude <= HCMC_BOUNDS.maxLongitude
  );
}

/**
 * Reverse geocoding runs on the API, never in the browser. The provider is
 * OpenStreetMap Nominatim, whose policy requires an identifying User-Agent and
 * caps requests at 1/second per client — both of which are only enforceable
 * server-side, and neither of which survives being called from a browser.
 *
 * Every field is nullable — a point may resolve to a city but no ward, and an
 * unresolved component must read as "unknown", not as an empty string that
 * would overwrite something the reporter typed.
 */
export const ReverseGeocodeResultSchema = z.object({
  ward: z.string().nullable(),
  district: z.string().nullable(),
  city: z.string().nullable(),
  /** Provider's one-line formatted address, for the free-text address field. */
  addressLine: z.string().nullable(),
});
export type ReverseGeocodeResult = z.infer<typeof ReverseGeocodeResultSchema>;

export const GEOCODE_ERROR_CODES = ["GEOCODING_FAILED"] as const;

// ─── Chatwoot verified identity ──────────────────────────────────────────────

/**
 * Proof, issued by us, that the person in a support chat is who the widget
 * claims. Chatwoot trusts `identifierHash` because only a party holding the
 * inbox HMAC secret could have produced it for this identifier.
 *
 * `userId` is the stable internal id, never the email: an email is
 * user-editable, so keying identity on it would let a changed address inherit
 * another account's conversation history.
 *
 * The secret itself lives only on the API. It has no NEXT_PUBLIC_ twin, and a
 * browser must never be able to compute this hash for an arbitrary id —
 * otherwise anyone could impersonate anyone to a support agent.
 */
export const ChatwootIdentitySchema = z.object({
  userId: z.string().min(1),
  /** HMAC-SHA256(key = inbox HMAC secret, message = userId), hex encoded. */
  identifierHash: z.string().regex(/^[0-9a-f]{64}$/, "expected hex sha256"),
});
export type ChatwootIdentity = z.infer<typeof ChatwootIdentitySchema>;

export const CHATWOOT_ERROR_CODES = [
  "CHATWOOT_IDENTITY_NOT_CONFIGURED",
] as const;
export type ChatwootErrorCode = (typeof CHATWOOT_ERROR_CODES)[number];
export type GeocodeErrorCode = (typeof GEOCODE_ERROR_CODES)[number];

/**
 * Reward points. The ledger is append-only: a balance is always SUM(delta) over
 * a user's entries, never a stored column, so every point traces back to the
 * event that granted it. Points are internal to GreenCity — they are not money,
 * not a currency, and redemption is deliberately out of scope.
 */
export const PointReasonSchema = z.enum([
  "LISTING_COMPLETED",
  "CLEANUP_VERIFIED",
  "DIGITAL_REWARD",
]);
export type PointReason = z.infer<typeof PointReasonSchema>;

export const PointEntrySchema = z.object({
  id: z.string().min(1),
  /** Awards are positive. Digital gift redemptions are negative. */
  delta: z.number().int(),
  reason: PointReasonSchema,
  occurredAt: z.string().datetime(),
});
export type PointEntry = z.infer<typeof PointEntrySchema>;

export const PointsBalanceSchema = z.object({
  balance: z.number().int(),
  entries: z.array(PointEntrySchema),
});
export type PointsBalance = z.infer<typeof PointsBalanceSchema>;

/**
 * Illustrative reward catalog only — there is deliberately no redemption
 * endpoint. slug/merchant/offer copy exist so a card can be rendered; nothing
 * here is an inventory, a price paid to a partner, or a claim of affiliation
 * with the merchants named.
 *
 * No id, isActive, sortOrder or timestamp reaches the browser: what orders the
 * catalog and what hides a row are the server's business.
 */
export const RewardOfferSchema = z.object({
  slug: z.string().min(1),
  merchantNameVi: z.string().min(1),
  merchantNameEn: z.string().min(1),
  offerVi: z.string().min(1),
  offerEn: z.string().min(1),
  pointsCost: z.number().int().positive(),
  /** Literal, not boolean: the endpoint can only ever serve demo offers. */
  demoOnly: z.literal(true),
});
export type RewardOffer = z.infer<typeof RewardOfferSchema>;

/** The response body is the array itself — the catalog needs no envelope. */
export const RewardOffersSchema = z.array(RewardOfferSchema);
export type RewardOffers = z.infer<typeof RewardOffersSchema>;

export const CITY_ART_COST = 50;
export const ProjectShowcaseSchema = z.object({
  version: z.number().int().nonnegative().max(2147483646),
  images: z.array(z.object({
    id: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
    caption: z.string().trim().max(160),
  })).max(5),
  videos: z.array(z.object({
    title: z.string().trim().min(1).max(120),
    url: z.string().trim().max(2048).url().regex(/^https:\/\/[^\s/@\\?#]+(?:[/?#][^\s]*)?$/i),
    description: z.string().trim().max(240),
  })).max(5),
});
export type ProjectShowcase = z.infer<typeof ProjectShowcaseSchema>;

export const StatementSchema = z.array(z.object({
  id: z.string(),
  kind: z.enum(["SALE", "PURCHASE", "PASS"]),
  amount: z.number().int().positive(),
  points: z.number().int().nonnegative(),
  date: z.string().datetime(),
}));
export type Statement = z.infer<typeof StatementSchema>;
