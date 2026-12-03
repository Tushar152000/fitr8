"use client";

import type { ProvidersDto } from "@fitr8/contracts";
import dynamic from "next/dynamic";
import Link from "next/link";
import { AppleButton } from "@/app/login/apple-button";
import { GoogleMark } from "@/components/google-mark";
import { apiUrl } from "@/lib/api-url";

/** Local development only, so its code loads only when the API offers it (`providers.dev`). */
const DevLogin = dynamic(() => import("@/components/dev-login").then((m) => m.DevLogin));

/**
 * The sign-in choices, shared by /login and the login popup: Google, Apple (when the API offers it on
 * the web), the local dev login, and the terms line. One account for the app and the website: new
 * people go on to set up their plan, members to theirs (`next`). Always light (the app's login is),
 * so the colours are fixed rather than the site's dark-theme tokens.
 */
export function LoginOptions({
  next,
  providers,
  error,
  heading: Heading = "h2",
  titleId,
}: {
  next: string;
  /** Null while loading: Google is shown (it's always offered), the rest once known. */
  providers: ProvidersDto | null;
  error?: string | null;
  heading?: "h1" | "h2";
  titleId?: string;
}) {
  const google = providers?.google ?? true;
  return (
    <div className="flex w-full flex-col text-[#151724]">
      <Heading
        id={titleId}
        className="text-[28px] leading-[1.15] font-semibold tracking-[-0.02em] sm:text-[32px]"
      >
        Log in or sign up
      </Heading>
      <p className="mt-2 text-[15px] text-[#5b5e6b]">
        One FITR8 account for the app and the website. New here? We&apos;ll build your free plan in
        3 quick steps.
      </p>

      <div className="mt-7 flex flex-col gap-3">
        {error && (
          <p
            role="alert"
            className="rounded-2xl bg-[#fff4e5] px-4 py-3 text-[13px] font-semibold text-[#8a4b00]"
          >
            {error}
          </p>
        )}
        {google && (
          <a
            href={apiUrl(`/api/auth/google?returnTo=${encodeURIComponent(next)}`)}
            className="inline-flex h-12 w-full items-center justify-center gap-3 rounded-full border border-[#d9d9e0] bg-white text-[15px] font-semibold text-[#151724] transition-colors hover:bg-[#f5f5f7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#718b00]"
          >
            <GoogleMark />
            Continue with Google
          </a>
        )}
        {providers?.appleWeb && (
          <AppleButton
            clientId={providers.appleWeb}
            next={next}
            className="inline-flex h-12 w-full items-center justify-center gap-3 rounded-full bg-black text-[15px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
          />
        )}
        {providers?.dev && <DevLogin next={next} />}
        <p className="mt-3 text-center text-[11px] leading-relaxed text-[#8a8c96]">
          By continuing you agree to our{" "}
          <Link href="/terms" className="font-semibold text-[#5c7100] hover:underline">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="font-semibold text-[#5c7100] hover:underline">
            Privacy Policy
          </Link>
          . FITR8 gives general fitness guidance and is not medical advice.
        </p>
      </div>
    </div>
  );
}
