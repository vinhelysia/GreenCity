import { z } from 'zod';

/**
 * A blank value in .env means "not configured". Without this, `KEY=` would be
 * an empty string and fail its own validator, so half-filled optional config
 * would block startup.
 */
const blankAsUnset = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

/**
 * Public base URL used to build callback/redirect links. Same parse-with-URL
 * approach as CORS_ORIGINS below; https only, because these are handed to a
 * third party — http stays allowed on loopback so local dev still works.
 */
const publicUrl = z.string().refine((v) => {
  try {
    const url = new URL(v);
    const schemeOk =
      url.protocol === 'https:' ||
      (url.protocol === 'http:' &&
        (url.hostname === 'localhost' || url.hostname === '127.0.0.1'));
    return (
      schemeOk &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}, 'must be a bare https:// origin without path, query, hash, or credentials (http:// allowed only for localhost / 127.0.0.1)');

/**
 * Process-env validation. Fails fast when DATABASE_URL is missing/invalid.
 * Does not embed real credentials — see .env.example for placeholders only.
 */
const EnvSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  API_PORT: z.coerce.number().int().positive().default(3001),
  PORT: z.coerce.number().int().positive().optional(),
  DATABASE_URL: z
    .string({
      error:
        'DATABASE_URL is required (set in repository-root .env; see .env.example placeholders)',
    })
    .min(1, 'DATABASE_URL is required')
    .refine(
      (v) => v.startsWith('postgresql://') || v.startsWith('postgres://'),
      'DATABASE_URL must be a PostgreSQL connection string (postgresql://...)',
    ),
  STORAGE_DRIVER: z.enum(['local', 's3', 'supabase']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('.local/storage'),
  S3_ENDPOINT: z.string().optional(),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().default('auto'),
  // Supabase Storage (STORAGE_DRIVER=supabase) — persistent images on a split deploy.
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_KEY: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default('greencity-media'),
  MAIL_DRIVER: z.enum(['console', 'file', 'smtp']).default('console'),
  MAIL_FILE_DIR: z.string().default('.local/mail'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  /** Comma-separated browser origins allowed for credentialed CORS + cookie CSRF Origin check. */
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .refine(
      (origins) =>
        origins.length > 0 &&
        origins.every((origin) => {
          try {
            const url = new URL(origin);
            return (
              (url.protocol === 'http:' || url.protocol === 'https:') &&
              url.origin === origin
            );
          } catch {
            return false;
          }
        }),
      'CORS_ORIGINS must contain only exact http(s) origins without paths, queries, or wildcards',
    ),
  SESSION_COOKIE_NAME: z.string().default('gc_session'),
  /** Session TTL in hours (default 14 days). */
  SESSION_TTL_HOURS: z.coerce.number().int().positive().default(24 * 14),
  /** Login rate limit: max attempts per IP per window. */
  AUTH_LOGIN_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  AUTH_LOGIN_RATE_TTL_SECONDS: z.coerce.number().int().positive().default(60),
  /**
   * Number of trusted reverse-proxy hops appending to X-Forwarded-For (0 = ignore proxy headers).
   * Resolved right-to-left in client-ip.ts after edge single-IP headers.
   */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  /**
   * payOS payment — every key is optional, so the API boots with none, some, or
   * all of them set. Completeness is the payment module's call, not startup's;
   * validation here must never hint at which credential is missing.
   *
   * payOS has no sandbox, so there is no environment switch: the only host is
   * the production one, and it is hard-coded in payos-config.ts rather than
   * read from here.
   */
  PAYOS_CLIENT_ID: z.string().optional(),
  PAYOS_API_KEY: z.string().optional(),
  PAYOS_CHECKSUM_KEY: z.string().optional(),
  /**
   * Public bases for the payOS return link (web) and for reporting the webhook
   * URL to register with payOS (api). The webhook address is configured once in
   * the payOS channel, not sent per request, so PUBLIC_API_URL is not part of
   * what makes checkout configured.
   */
  PUBLIC_API_URL: blankAsUnset(publicUrl),
  PUBLIC_WEB_URL: blankAsUnset(publicUrl),
  /** Google OAuth web client credentials: backend only, no NEXT_PUBLIC_ copies. */
  GOOGLE_CLIENT_ID: blankAsUnset(z.string().min(1).max(512)),
  GOOGLE_CLIENT_SECRET: blankAsUnset(z.string().min(1).max(512)),
  /**
   * Chatwoot website-inbox HMAC secret, from the inbox's identity-validation
   * setting. Optional: absent leaves support chat anonymous, which is a
   * deployment state and never a startup error.
   *
   * Server-side only, with no NEXT_PUBLIC_ twin ever. Publishing it would let
   * anyone mint proof of being any user to a support agent — the opposite of
   * what it exists for.
   */
  CHATWOOT_HMAC_TOKEN: z.string().optional(),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(raw: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    const lines = parsed.error.issues.map(
      (i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new Error(
      [
        'Invalid environment configuration.',
        'Load only the repository-root .env (see .env.example). Do not rely on parent-directory env files.',
        ...lines,
      ].join('\n'),
    );
  }
  return parsed.data;
}
