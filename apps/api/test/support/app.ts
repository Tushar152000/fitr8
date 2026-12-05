import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { applyTestEnv } from "./env.js";
import { FakeApple } from "./fake-apple.js";
import { FakeGoogle } from "./fake-google.js";
import { FakeMailer } from "./fake-mailer.js";
import { FakeRazorpay } from "./fake-razorpay.js";
import { FakeAppleStore } from "./fake-app-store.js";
import { FakeGooglePlay } from "./fake-google-play.js";
import { FakePubSub } from "./fake-pubsub.js";

applyTestEnv();
const { AppModule } = await import("../../src/app.module.js");
const { responseCompression } = await import("../../src/common/http/compression.js");
const { PrismaService } = await import("../../src/infra/prisma/prisma.service.js");
const { GOOGLE_OIDC } = await import("../../src/modules/auth/google/oidc.js");
const { APPLE_ID, APPLE_WEB_ID } = await import("../../src/modules/auth/apple/apple-id.js");
const { APPLE_STORE } = await import("../../src/modules/billing/apple-store.js");
const { GOOGLE_PLAY } = await import("../../src/modules/billing/google-play.js");
const { PUBSUB_PUSH } = await import("../../src/modules/billing/pubsub-push.js");
const { RAZORPAY } = await import("../../src/modules/billing/razorpay.js");
const { MAILER } = await import("../../src/infra/mail/mailer.js");

export interface TestApp {
  app: INestApplication;
  prisma: InstanceType<typeof PrismaService>;
  http: () => ReturnType<typeof request>;
  /** A fresh cookie jar (a browser). */
  browser: () => ReturnType<typeof request.agent>;
  /** Google, as far as the API can tell. */
  google: FakeGoogle;
  /** Sign in with Apple, as far as the API can tell. */
  apple: FakeApple;
  /** The website's Sign in with Apple (Services ID client). */
  appleWeb: FakeApple;
  /** The App Store (signed data + App Store Server API), as far as the API can tell. Off unless `enabled`. */
  appStore: FakeAppleStore;
  /** The Google Play Developer API, as far as the API can tell. Off unless `enabled`. */
  googlePlay: FakeGooglePlay;
  /** Pub/Sub push signing for Google Play notifications (the real verifier, a local key). */
  pubsub: FakePubSub;
  /** Razorpay's REST API (website Premium), as far as the API can tell. Off unless `enabled`. */
  razorpay: FakeRazorpay;
  /** Outgoing email (the contact form), as far as the API can tell. */
  mail: FakeMailer;
  /** A fresh signed-in user. Requests made through the returned agent carry the session cookie. */
  signIn: (
    name?: string,
  ) => Promise<{ userId: string; token: string; agent: ReturnType<typeof request.agent> }>;
  /** Give a user FITR8 Premium (a lifetime entitlement), for tests of Premium features. */
  premium: (userId: string) => Promise<void>;
  close: () => Promise<void>;
}

export interface TestAppOptions {
  /** Environment overrides for this app only (e.g. a low AUTH_RATE_LIMIT). */
  env?: Record<string, string>;
  /** Every user from `signIn` gets FITR8 Premium (suites that test Premium features). */
  premium?: boolean;
}

/** Boots the real AppModule (same middleware as main.ts) against the test database, with a fake Google. */
export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  const google = new FakeGoogle();
  const apple = new FakeApple();
  const appleWeb = new FakeApple();
  const appStore = new FakeAppleStore();
  const googlePlay = new FakeGooglePlay();
  const pubsub = await FakePubSub.create();
  const razorpay = new FakeRazorpay();
  const mail = new FakeMailer();
  const saved = { ...process.env };
  Object.assign(process.env, options.env);
  let moduleRef;
  try {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GOOGLE_OIDC)
      .useValue(google)
      .overrideProvider(APPLE_ID)
      .useValue(apple)
      .overrideProvider(APPLE_WEB_ID)
      .useValue(appleWeb)
      .overrideProvider(APPLE_STORE)
      .useValue(appStore)
      .overrideProvider(GOOGLE_PLAY)
      .useValue(googlePlay)
      .overrideProvider(PUBSUB_PUSH)
      .useValue(pubsub.verifier)
      .overrideProvider(RAZORPAY)
      .useValue(razorpay)
      .overrideProvider(MAILER)
      .useValue(mail)
      .compile();
  } finally {
    process.env = saved;
  }
  const app = moduleRef.createNestApplication({ logger: false, rawBody: true });
  app.setGlobalPrefix("api");
  app.use(responseCompression());
  app.use(cookieParser());
  await app.init();
  const server = app.getHttpServer();
  const prisma = app.get(PrismaService);

  /** A lifetime entitlement: the user has FITR8 Premium. */
  const premium = async (userId: string) => {
    await prisma.entitlement.upsert({
      where: { userId_source: { userId, source: "TEST" } },
      create: { userId, source: "TEST", lifetime: true, store: "TEST", syncedAt: new Date() },
      update: { lifetime: true },
    });
  };

  return {
    app,
    prisma,
    http: () => request(server),
    browser: () => request.agent(server),
    google,
    apple,
    appleWeb,
    appStore,
    googlePlay,
    pubsub,
    razorpay,
    mail,
    async signIn(name = "Test User") {
      const agent = request.agent(server);
      const res = await agent
        .post("/api/auth/dev")
        .send({ email: `${randomUUID()}@test.fitlens`, name })
        .expect(200);
      const userId = res.body.userId as string;
      if (options.premium) await premium(userId);
      return { userId, token: res.body.token as string, agent };
    },
    premium,
    close: () => app.close(),
  };
}

/** A completed onboarding payload (vegetarian, fat loss, 3 training days). Override fields per test. */
export function onboardingPayload(overrides: Record<string, unknown> = {}) {
  const inMonths = (n: number) => {
    const d = new Date();
    d.setUTCMonth(d.getUTCMonth() + n);
    return d.toISOString().slice(0, 10);
  };
  return {
    sex: "MALE",
    birthDate: "1995-06-15",
    heightCm: 175,
    weightKg: 82,
    activityLevel: "LIGHT",
    dietType: "VEG",
    experience: "BEGINNER",
    equipment: "FULL_GYM",
    trainingDaysPerWeek: 3,
    sessionMinutes: 45,
    injuries: [],
    medicalFlag: false,
    timezone: "Asia/Kolkata",
    goal: { type: "FAT_LOSS", targetWeightKg: 76, targetDate: inMonths(6) },
    ...overrides,
  };
}

/** Completes onboarding through the API (the real flow), returning the plan summary. */
export async function onboard(
  agent: ReturnType<typeof request.agent>,
  overrides: Record<string, unknown> = {},
) {
  const res = await agent.post("/api/onboarding").send(onboardingPayload(overrides)).expect(201);
  return res.body as { target: { kcal: number }; plan: { feasible: boolean } };
}

/** A random, valid EAN-13 (the test database persists between runs, and barcodes are unique). */
export function randomEan13(): string {
  const body = Array.from({ length: 12 }, (_, i) =>
    i === 0 ? 2 : Math.floor(Math.random() * 10),
  ).join("");
  const sum = body
    .split("")
    .reverse()
    .reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 3 : 1), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}
