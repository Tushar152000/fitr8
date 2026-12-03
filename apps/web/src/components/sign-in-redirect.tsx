"use client";

import { useEffect } from "react";
import { safeNext } from "@/lib/safe-next";

/** /login with this page as `?next=`, so signing in comes back here. */
function signInHref() {
  const { pathname, search, hash } = window.location;
  return `/login?next=${encodeURIComponent(safeNext(`${pathname}${search}${hash}`))}`;
}

/**
 * Rendered by the (app) layout for a signed-out visitor (2026-12-04): server layouts can't see the
 * URL, so this sends them to /login from the browser with the page they asked for as `?next`.
 */
export function SignInRedirect() {
  useEffect(() => {
    window.location.replace(signInHref());
  }, []);
  return (
    <main className="grid min-h-dvh place-items-center bg-ground p-6 text-center text-ink-2">
      <p>
        Taking you to sign in…{" "}
        <a href="/login" className="font-semibold text-brand underline">
          Log in
        </a>
      </p>
    </main>
  );
}
