import { z } from "zod";

/** Deployment templates often leave a variable as "" — treat that as unset. */
const emptyAsUndefined = (v: unknown) => (v === "" ? undefined : v);
const optional = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));
const flag = z
  .string()
  .optional()
  .transform((v) => v === "true" || v === "1");
/** A flag whose default depends on the environment: undefined when unset. */
const optionalFlag = z
  .string()
  .optional()
  .transform((v) => (v ? v === "true" || v === "1" : undefined));

/**
 * Where this process runs — separate from NODE_ENV, which is *how* it runs (Docker images are always
 * NODE_ENV=production, including the local compose stack).
 *
 * - `local`: a developer machine. Works with no external accounts: dev sign-in, mock AI, MinIO.
 * - `test`: automated tests.
 * - `staging`, `production`: deployed. Strict: Google sign-in, https, no dev shortcuts.
 */
export const APP_ENVS = ["local", "test", "staging", "production"] as const;
export type AppEnv = (typeof APP_ENVS)[number];

/** APP_ENV if set; otherwise inferred from NODE_ENV, failing safe (production → production). */
export function resolveAppEnv(source: { APP_ENV?: string; NODE_ENV?: string }): AppEnv {
  const explicit = source.APP_ENV as AppEnv | undefined;
  if (explicit && APP_ENVS.includes(explicit)) return explicit;
  if (source.NODE_ENV === "production") return "production";
  if (source.NODE_ENV === "test") return "test";
  return "local";
}

/** Staging and production: real users, real Google, nothing that only makes sense on a laptop. */
export const isDeployed = (env: { APP_ENV: AppEnv }) =>
  env.APP_ENV === "staging" || env.APP_ENV === "production";

/** Every setting the service reads. Parsed once at boot; the process refuses to start on bad config. */
export const EnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    /** See AppEnv. Set it explicitly in every deployment (APP_ENV=staging|production). */
    APP_ENV: z.enum(APP_ENVS).optional(),
    /** `api` serves HTTP, `worker` runs queue consumers, `all` does both (local dev, single-box deploys). */
    APP_ROLE: z.enum(["api", "worker", "all"]).default("all"),
    PORT: z.coerce.number().int().positive().default(4000),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),

    /** The web app's public origin: where sign-in returns users, and a trusted browser origin (CORS, CSRF). */
    PUBLIC_URL: z.string().url().default("http://localhost:3000"),
    /** This API's own public origin, e.g. https://api.fitr8.com. Builds OAuth redirect URIs. Defaults to PUBLIC_URL. */
    API_PUBLIC_URL: z.preprocess(emptyAsUndefined, z.string().url().optional()),
    /**
     * Domain for the session cookie when the web and the API are different hosts of one site, e.g.
     * `.fitr8.com` for www + api. Unset: a host-only cookie on the API's host (same host, or localhost
     * on different ports — cookies ignore the port).
     */
    AUTH_COOKIE_DOMAIN: z.preprocess(
      emptyAsUndefined,
      z
        .string()
        .regex(/^\.?[a-z0-9-]+(\.[a-z0-9-]+)+$/i, "a domain like .fitr8.com")
        .optional(),
    ),
    /** Extra browser origins allowed to call the API directly (comma separated), e.g. Expo web on :8081. */
    CORS_ORIGINS: z
      .string()
      .default("")
      .transform((v) =>
        v
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ),

    DATABASE_URL: z.string().url(),
    DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
    REDIS_URL: optional,

    /** Root secret for sealed sign-in state (per-purpose keys are derived from it). `openssl rand -base64 33` */
    AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
    AUTH_GOOGLE_ID: optional,
    AUTH_GOOGLE_SECRET: optional,
    /** Sign in with Apple: the iOS bundle id (e.g. com.fitr8.app), the identity token's audience. */
    APPLE_CLIENT_ID: optional,
    /**
     * Sign in with Apple on the website (2026-12-02, so iPhone users who signed up with Apple can
     * log in at fitr8.com/premium): the Services ID (e.g. com.fitr8.web), grouped with the app's
     * App ID so the same Apple user is the same FITR8 account. Uses the same team id and key.
     */
    APPLE_SERVICES_ID: optional,
    /** Apple Developer team id, and a "Sign in with Apple" key (id + .p8 contents): used to sign the
     *  client secret for exchanging and revoking tokens. Required when deployed with Apple on. */
    APPLE_TEAM_ID: optional,
    APPLE_KEY_ID: optional,
    APPLE_PRIVATE_KEY: optional,
    /** Email-only sign-in without Google (POST /api/auth/dev). Default: on locally and in tests; refused when deployed. */
    AUTH_DEV_LOGIN: optionalFlag,
    /** Web session idle lifetime: signed out after this many days without use. */
    SESSION_DAYS: z.coerce.number().int().positive().default(30),
    /** App session idle lifetime. */
    MOBILE_SESSION_DAYS: z.coerce.number().int().positive().default(90),
    /** Hard cap on any session, however active: sign in again after this. */
    SESSION_MAX_DAYS: z.coerce.number().int().positive().default(365),
    /** Requests per minute per IP to each sign-in route. */
    AUTH_RATE_LIMIT: z.coerce.number().int().positive().default(20),

    S3_ENDPOINT: optional,
    S3_REGION: z.string().default("us-east-1"),
    S3_BUCKET: z.string().default("fitlens-meals"),
    S3_ACCESS_KEY_ID: optional,
    S3_SECRET_ACCESS_KEY: optional,
    S3_FORCE_PATH_STYLE: flag,

    /** `mock` returns canned detections and a scripted coach so the whole app runs without an API key. */
    AI_PROVIDER: z.enum(["mock", "anthropic", "openai"]).default("mock"),
    ANTHROPIC_API_KEY: optional,
    OPENAI_API_KEY: optional,
    // Models are chosen in code (modules/ai/models.ts), never from env (the one exception: SUPPORT_GEMINI_MODEL).
    /**
     * Google Gemini key (https://aistudio.google.com/apikey), independent of AI_PROVIDER. Set, meal
     * photos and typed meals go to Gemini (models.ts; AI_PROVIDER answers when it fails). With
     * SUPPORT_GEMINI_MODEL too, the website help bot runs on Gemini; else on OpenAI (AI_PROVIDER=openai) or the keyword mock
     * (docs/CHATBOT.md).
     */
    GEMINI_API_KEY: optional,
    /** The help bot's Gemini model ID from AI Studio. Env, not code, because Google renames and retires them often. */
    SUPPORT_GEMINI_MODEL: optional,
    /** Premium coach messages per user per local day. */
    COACH_DAILY_LIMIT: z.coerce.number().int().positive().default(40),

    /** Website support bot questions per IP per day (in memory, per process; docs/CHATBOT-FAQ.md). */
    SUPPORT_DAILY_LIMIT: z.coerce.number().int().positive().default(30),

    /** Premium photo scans (meals and labels) per user per local day: fair use (docs/PREMIUM.md). */
    AI_PRO_DAILY_LIMIT: z.coerce.number().int().positive().default(10),
    /**
     * In-app Premium through the App Store (docs/STORE.md, 2026-12-06). The In-App Purchase key
     * (App Store Connect → Users and Access → Integrations → In-App Purchase) turns it on: key id,
     * issuer id and the .p8 contents (`\n` escapes accepted). APPLE_APP_APPLE_ID (App Information →
     * Apple ID, a number) is needed to verify production data.
     */
    APPLE_BUNDLE_ID: z.string().default("com.fitr8.app"),
    APPLE_APP_APPLE_ID: z.preprocess(
      emptyAsUndefined,
      z.coerce.number().int().positive().optional(),
    ),
    APPLE_IAP_KEY_ID: optional,
    APPLE_IAP_ISSUER_ID: optional,
    APPLE_IAP_PRIVATE_KEY: optional,
    /**
     * In-app Premium through Google Play. GOOGLE_PLAY_CREDENTIALS turns it on: a service account JSON
     * key with Play Console access, or `metadata` to use the Cloud Run service's own account (invited
     * in Play Console → Users and permissions).
     */
    GOOGLE_PLAY_PACKAGE: z.string().default("com.fitr8.app"),
    GOOGLE_PLAY_CREDENTIALS: optional,
    /**
     * Google Play real-time notifications arrive by Pub/Sub push with a Google-signed token: the
     * audience set on the push subscription and the service account it signs as. Both unset = the
     * endpoint answers 503 (purchases are then kept current by re-reads only).
     */
    GOOGLE_RTDN_AUDIENCE: optional,
    GOOGLE_RTDN_SERVICE_ACCOUNT: optional,

    /**
     * Website Premium (Razorpay subscriptions, docs/PREMIUM.md). Key id + secret (Dashboard →
     * Account & Settings → API keys; rzp_live_… in production) turn it on; the key id is public
     * (Checkout needs it), the secret never leaves the API. Plans are created by the API itself.
     */
    RAZORPAY_KEY_ID: optional,
    RAZORPAY_KEY_SECRET: optional,
    /** The secret typed when adding the webhook (Dashboard → Webhooks); unset = webhook off (503). */
    RAZORPAY_WEBHOOK_SECRET: optional,
    /**
     * Accounts that pay ₹1 for any plan (the team, testing real payments). Matched against the
     * account's verified sign-in email only. Commas, semicolons or spaces.
     */
    BILLING_TEAM_EMAILS: z
      .string()
      .default(
        "divyam070707@gmail.com;aman123ktr@gmail.com;chauhantushar538@gmail.com;mukund102.ms@gmail.com",
      )
      .transform((v) =>
        v
          .split(/[,;\s]+/)
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      ),

    /**
     * FITR8 admin (/admin): Google accounts (comma, semicolon or space separated) that are always
     * ADMIN staff. In production it comes from the GitHub repo variable ADMIN_EMAILS. They add
     * the rest of the team (editors, authors) in /admin/team.
     */
    ADMIN_EMAILS: z
      .string()
      .default("")
      // Commas, semicolons or spaces: the deploy workflow passes it with ";" because commas
      // separate gcloud's --update-env-vars list.
      .transform((v) =>
        v
          .split(/[,;\s]+/)
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      ),

    OFF_CONTACT: optional,

    /**
     * SMTP for the website's contact form (POST /api/contact). Gmail: host smtp.gmail.com, port
     * 465, the Gmail address as user and an app password (Google account → Security → App
     * passwords). All three of host/user/pass, or none: unset turns the form off (it answers 503 with
     * the CONTACT_TO address; never a false "sent").
     */
    SMTP_HOST: optional,
    /** 465 = TLS from the start (Gmail); 587 = STARTTLS. */
    SMTP_PORT: z.coerce.number().int().positive().default(465),
    SMTP_USER: optional,
    SMTP_PASS: optional,
    /** Sender address; defaults to SMTP_USER (Gmail rewrites any other From to the account anyway). */
    SMTP_FROM: optional,
    /** Where contact-form messages go. */
    CONTACT_TO: z.string().email().default("askfitr8@gmail.com"),
    /** Contact-form messages per IP per hour, on top of the per-minute sign-in rate limit. */
    CONTACT_HOURLY_LIMIT: z.coerce.number().int().positive().default(5),
    /**
     * Extra barcode sources, tried alongside Open Food Facts when a product isn't in our database.
     * Each is off until its key is set (docs/DEPLOY.md "Barcode sources").
     */
    /** USDA FoodData Central (free key, api.data.gov): US branded foods by GTIN/UPC. */
    USDA_FDC_API_KEY: optional,
    /** FatSecret Platform OAuth2 client (Premier, or Premier Free with attribution): barcode scope. */
    FATSECRET_CLIENT_ID: optional,
    FATSECRET_CLIENT_SECRET: optional,
    /** Edamam Food Database API: UPC/EAN lookup. */
    EDAMAM_APP_ID: optional,
    EDAMAM_APP_KEY: optional,
    /**
     * UPCitemdb free trial (no key, ~100 lookups/day): product name and photo only, no nutrition.
     * On by default; set "false" to turn it off (e.g. if its quota or data become a problem).
     */
    UPCITEMDB_ENABLED: z
      .string()
      .optional()
      .transform((v) => (v ? v === "true" || v === "1" : true)),
  })
  // Resolve environment-dependent defaults, then validate the result.
  .transform((env) => {
    const APP_ENV = env.APP_ENV ?? resolveAppEnv(env);
    return {
      ...env,
      APP_ENV,
      AUTH_DEV_LOGIN: env.AUTH_DEV_LOGIN ?? (APP_ENV === "local" || APP_ENV === "test"),
      API_PUBLIC_URL: env.API_PUBLIC_URL ?? env.PUBLIC_URL,
    };
  })
  .superRefine((env, ctx) => {
    if (env.AI_PROVIDER === "anthropic" && !env.ANTHROPIC_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["ANTHROPIC_API_KEY"],
        message: "required when AI_PROVIDER=anthropic",
      });
    }
    if (env.SUPPORT_GEMINI_MODEL && !env.GEMINI_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["GEMINI_API_KEY"],
        message: "required when SUPPORT_GEMINI_MODEL is set",
      });
    }
    if (env.AI_PROVIDER === "openai" && !env.OPENAI_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["OPENAI_API_KEY"],
        message: "required when AI_PROVIDER=openai",
      });
    }
    if (Boolean(env.RAZORPAY_KEY_ID) !== Boolean(env.RAZORPAY_KEY_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["RAZORPAY_KEY_SECRET"],
        message: "set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET together (or none)",
      });
    }
    if (env.APP_ENV === "production" && env.RAZORPAY_KEY_ID?.startsWith("rzp_test_")) {
      ctx.addIssue({
        code: "custom",
        path: ["RAZORPAY_KEY_ID"],
        message: "production takes live Razorpay keys (rzp_live_…), not test keys",
      });
    }
    const appleIap = [env.APPLE_IAP_KEY_ID, env.APPLE_IAP_ISSUER_ID, env.APPLE_IAP_PRIVATE_KEY];
    if (appleIap.some(Boolean) && !appleIap.every(Boolean)) {
      ctx.addIssue({
        code: "custom",
        path: ["APPLE_IAP_PRIVATE_KEY"],
        message:
          "set APPLE_IAP_KEY_ID, APPLE_IAP_ISSUER_ID and APPLE_IAP_PRIVATE_KEY together (or none)",
      });
    }
    if (appleIap.every(Boolean) && isDeployed(env) && !env.APPLE_APP_APPLE_ID) {
      ctx.addIssue({
        code: "custom",
        path: ["APPLE_APP_APPLE_ID"],
        message:
          "required with App Store purchases on: production App Store data is checked against it",
      });
    }
    if (Boolean(env.GOOGLE_RTDN_AUDIENCE) !== Boolean(env.GOOGLE_RTDN_SERVICE_ACCOUNT)) {
      ctx.addIssue({
        code: "custom",
        path: ["GOOGLE_RTDN_SERVICE_ACCOUNT"],
        message: "set GOOGLE_RTDN_AUDIENCE and GOOGLE_RTDN_SERVICE_ACCOUNT together (or none)",
      });
    }
    const smtp = [env.SMTP_HOST, env.SMTP_USER, env.SMTP_PASS];
    if (smtp.some(Boolean) && !smtp.every(Boolean)) {
      ctx.addIssue({
        code: "custom",
        path: ["SMTP_HOST"],
        message: "set SMTP_HOST, SMTP_USER and SMTP_PASS together (or none)",
      });
    }
    if (isDeployed(env)) {
      const where = `in ${env.APP_ENV}`;
      if (env.AUTH_DEV_LOGIN) {
        ctx.addIssue({ code: "custom", path: ["AUTH_DEV_LOGIN"], message: `must be off ${where}` });
      }
      if (!env.AUTH_GOOGLE_ID || !env.AUTH_GOOGLE_SECRET) {
        ctx.addIssue({
          code: "custom",
          path: ["AUTH_GOOGLE_ID"],
          message: `required ${where}, where Google is the only sign-in: set AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET`,
        });
      }
      if (
        (env.APPLE_CLIENT_ID || env.APPLE_SERVICES_ID) &&
        !(env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["APPLE_PRIVATE_KEY"],
          message: `required ${where} with Sign in with Apple on (account deletion must revoke it): set APPLE_TEAM_ID, APPLE_KEY_ID and APPLE_PRIVATE_KEY`,
        });
      }
      for (const key of ["PUBLIC_URL", "API_PUBLIC_URL"] as const) {
        if (!env[key].startsWith("https://")) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `must be https ${where} (session cookies are Secure)`,
          });
        }
      }
    }
    const webHost = new URL(env.PUBLIC_URL).hostname;
    const apiHost = new URL(env.API_PUBLIC_URL).hostname;
    if (env.AUTH_COOKIE_DOMAIN) {
      const domain = env.AUTH_COOKIE_DOMAIN.replace(/^\./, "").toLowerCase();
      const covers = (host: string) => host === domain || host.endsWith(`.${domain}`);
      if (!covers(webHost) || !covers(apiHost)) {
        ctx.addIssue({
          code: "custom",
          path: ["AUTH_COOKIE_DOMAIN"],
          message: `must cover both ${webHost} (PUBLIC_URL) and ${apiHost} (API_PUBLIC_URL)`,
        });
      }
    } else if (webHost !== apiHost) {
      ctx.addIssue({
        code: "custom",
        path: ["AUTH_COOKIE_DOMAIN"],
        message: `required when the web (${webHost}) and the API (${apiHost}) are different hosts, so the web can read the session`,
      });
    }
    if (env.SESSION_DAYS > env.SESSION_MAX_DAYS || env.MOBILE_SESSION_DAYS > env.SESSION_MAX_DAYS) {
      ctx.addIssue({
        code: "custom",
        path: ["SESSION_MAX_DAYS"],
        message: "must be at least SESSION_DAYS and MOBILE_SESSION_DAYS",
      });
    }
  });

export type Env = z.infer<typeof EnvSchema>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    const hint =
      resolveAppEnv(source) === "local"
        ? "\nLocal setup: run `pnpm bootstrap` (creates and repairs .env)."
        : "";
    throw new Error(
      `Invalid environment variables (APP_ENV=${resolveAppEnv(source)}):\n${issues}${hint}`,
    );
  }
  return parsed.data;
}
