"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/client/api";
import { safeNext } from "@/lib/safe-next";

type AppleAuth = {
  auth: {
    init: (config: Record<string, unknown>) => void;
    signIn: () => Promise<{
      authorization: { id_token: string; code?: string };
      user?: { name?: { firstName?: string; lastName?: string } };
    }>;
  };
};

const SCRIPT =
  "https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js";
let loading: Promise<AppleAuth> | null = null;

function loadApple(): Promise<AppleAuth> {
  const w = window as unknown as { AppleID?: AppleAuth };
  if (w.AppleID) return Promise.resolve(w.AppleID);
  loading ??= new Promise<AppleAuth>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (w.AppleID ? resolve(w.AppleID) : reject(new Error("no AppleID")));
    s.onerror = () => reject(new Error("Apple sign-in didn't load"));
    document.head.appendChild(s);
  }).catch((err) => {
    loading = null;
    throw err;
  });
  return loading;
}

const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * "Continue with Apple" on the website (2026-12-02): Apple's popup → POST /api/auth/apple/web,
 * which sets the session cookie → `next`. For people who signed up on iPhone with Apple, so they
 * can log in here (Premium is bought on the website). Nonce: random raw value; Apple gets its
 * SHA-256 and the API checks the token carries exactly that.
 */
export function AppleButton({
  clientId,
  next,
  className,
}: {
  clientId: string;
  next: string;
  className: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setBusy(true);
    setError(null);
    try {
      const raw = hex(crypto.getRandomValues(new Uint8Array(32)));
      const hashed = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw)));
      const AppleID = await loadApple();
      AppleID.auth.init({
        clientId,
        scope: "name email",
        redirectURI: `${window.location.origin}/login`,
        state: hex(crypto.getRandomValues(new Uint8Array(16))),
        nonce: hashed,
        usePopup: true,
      });
      const res = await AppleID.auth.signIn();
      const name = res.user?.name;
      await api<void>("/api/auth/apple/web", {
        method: "POST",
        json: {
          identityToken: res.authorization.id_token,
          authorizationCode: res.authorization.code,
          nonce: raw,
          fullName: name
            ? { givenName: name.firstName ?? null, familyName: name.lastName ?? null }
            : undefined,
        },
        signInPath: "/login",
      });
      window.location.assign(safeNext(next));
    } catch (err) {
      const code = (err as { error?: string } | null)?.error;
      if (code === "popup_closed_by_user" || code === "user_cancelled_authorize") {
        setBusy(false);
        return;
      }
      setError(err instanceof ApiError ? err.message : "Apple sign-in didn't work. Try again.");
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => void signIn()} disabled={busy} className={className}>
        <svg viewBox="0 0 17 20" aria-hidden className="size-[18px]" fill="currentColor">
          <path d="M14.1 10.6c0-2.4 2-3.6 2.1-3.7-1.1-1.7-2.9-1.9-3.5-1.9-1.5-.2-2.9.9-3.7.9-.8 0-1.9-.9-3.2-.8C4.2 5.1 2.6 6.1 1.8 7.6c-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8s1.9.8 3.2.8c1.3 0 2.1-1.2 2.9-2.4.9-1.3 1.3-2.7 1.3-2.7s-2.5-1-2.4-4.1ZM11.7 3.5c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1.1.1 2.1-.6 2.8-1.4Z" />
        </svg>
        {busy ? "Signing in…" : "Continue with Apple"}
      </button>
      {error && (
        <p role="alert" className="text-center text-[13px] font-semibold text-caution-text">
          {error}
        </p>
      )}
    </>
  );
}
