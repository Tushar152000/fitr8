import { redirect } from "next/navigation";
import Link from "next/link";
import { LoginOptions } from "@/components/login/login-options";
import { LoginShowcase } from "@/components/login/login-showcase";
import { marketingFontVars } from "@/lib/fitr8-fonts";
import { currentUser } from "@/lib/server/api";
import { signInProviders } from "@/lib/server/providers";

export const metadata = { title: "Log in or sign up | FITR8" };

/**
 * The full-page way in (the nav's "Log in" opens the same thing as a popup, `LoginDialog`): the app's
 * login slides (2026-12-02, user: "use the app login images") beside the sign-in choices on desktop,
 * above them on a phone. Members and new people alike: `next` (default /home) sends members to their
 * plan, and /home sends anyone not onboarded yet to /onboarding. Still the target of API redirects
 * (`?error=`), "Log in to continue" links and signed-out app pages.
 */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const [me, available, sp] = await Promise.all([currentUser(), signInProviders(), searchParams]);
  // Where to land after sign-in. Same-site paths only: no "//" or "/\", which browsers resolve to another host.
  const next = typeof sp.next === "string" && /^\/(?![/\\])/.test(sp.next) ? sp.next : "/home";
  if (me) redirect(next);
  // The API sends users back here with a short, user-facing reason (e.g. "Sign-in was cancelled").
  const error = typeof sp.error === "string" ? sp.error.slice(0, 200) : null;

  return (
    <div
      className={`${marketingFontVars} min-h-dvh bg-white font-jakarta text-[#151724] antialiased md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]`}
    >
      <div className="relative md:sticky md:top-0 md:h-dvh">
        <LoginShowcase className="h-[54dvh] w-full md:h-full" />
        <Link
          href="/"
          className="absolute top-4 left-4 rounded-full bg-black/35 px-3.5 py-2 text-[13px] font-semibold text-white backdrop-blur transition-colors hover:bg-black/55"
        >
          ← fitr8.com
        </Link>
      </div>
      <main className="mx-auto flex w-full max-w-[460px] items-center px-6 py-10 md:min-h-dvh">
        <LoginOptions next={next} providers={available} error={error} heading="h1" />
      </main>
    </div>
  );
}
