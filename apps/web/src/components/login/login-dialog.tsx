"use client";

import type { ProvidersDto } from "@fitr8/contracts";
import { X } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { apiUrl } from "@/lib/api-url";
import { safeNext } from "@/lib/safe-next";

// The popup's insides load on first open (2026-12-04): every marketing page mounts the dialog, but
// few visitors open it, so the slides and sign-in buttons stay out of the page's first download.
const LoginOptions = dynamic(() => import("./login-options").then((m) => m.LoginOptions));
const LoginShowcase = dynamic(() => import("./login-showcase").then((m) => m.LoginShowcase));

/** Starts loading the popup's code early (pointer over / focus on a "Log in" button). */
export function preloadLogin() {
  void import("./login-options");
  void import("./login-showcase");
}

/**
 * The login popup on every website page (2026-12-02, user: "the website has no log in / log out"):
 * the app's login slides beside (desktop) or above (phone) the sign-in choices. Opened with
 * `openLogin(next?)` from the nav's "Log in" or any "Log in to continue"; rendered once in the
 * marketing layout. A native <dialog>: focus stays inside, Esc and a click outside close it. /login
 * stays as the full page (API redirects, `?error=`, links from emails).
 */

let state: { next: string } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Where to land after signing in from here: the landing page → their plan; anywhere else → back here. */
function hereOrHome() {
  const { pathname, search } = window.location;
  return pathname === "/" ? "/home" : `${pathname}${search}`;
}

export function openLogin(next?: string) {
  const to = next ? safeNext(next, hereOrHome()) : hereOrHome();
  // A page without the popup (e.g. the 404 page outside the marketing layout): the full page instead.
  if (listeners.size === 0) {
    window.location.assign(
      new URL(`/login?next=${encodeURIComponent(to)}`, window.location.origin).href,
    );
    return;
  }
  state = { next: to };
  emit();
}

function closeLogin() {
  state = null;
  emit();
}

let providersCache: Promise<ProvidersDto | null> | null = null;
function loadProviders() {
  providersCache ??= fetch(apiUrl("/api/auth/providers"))
    .then((r) => (r.ok ? (r.json() as Promise<ProvidersDto>) : null))
    .catch(() => {
      providersCache = null;
      return null;
    });
  return providersCache;
}

export function LoginDialog() {
  const open = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => null,
  );
  const ref = useRef<HTMLDialogElement>(null);
  const [providers, setProviders] = useState<ProvidersDto | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      let live = true;
      void loadProviders().then((p) => live && setProviders(p));
      return () => {
        live = false;
      };
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="login-title"
      onClose={closeLogin}
      // A click on the backdrop (the dialog element itself, outside the card) closes it.
      onClick={(e) => e.target === e.currentTarget && closeLogin()}
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 backdrop:bg-black/70 backdrop:backdrop-blur-sm md:m-auto md:h-[min(660px,92dvh)] md:max-w-[900px] md:rounded-[28px]"
    >
      {open && (
        <div className="relative flex h-full flex-col overflow-y-auto bg-white md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:overflow-hidden">
          <LoginShowcase className="h-[54dvh] w-full shrink-0 md:h-full" />
          <div className="flex flex-1 items-center px-6 py-8 sm:px-10 md:py-10">
            <LoginOptions next={open.next} providers={providers} titleId="login-title" />
          </div>
          <button
            type="button"
            onClick={closeLogin}
            aria-label="Close"
            className="absolute top-4 right-4 grid size-10 place-items-center rounded-full bg-black/35 text-white backdrop-blur transition-colors hover:bg-black/55 md:bg-black/5 md:text-[#151724] md:backdrop-blur-none md:hover:bg-black/10"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
      )}
    </dialog>
  );
}
