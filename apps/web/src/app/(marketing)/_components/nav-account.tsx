"use client";

import type { MeDto } from "@fitr8/contracts";
import { Crown, LogOut, UserRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { openLogin } from "@/components/login/login-dialog";
import { apiUrl } from "@/lib/api-url";

/**
 * The nav's account spot (2026-12-02, user: "the website has no log in / log out"). Signed out:
 * "Log in", which opens the login popup. Signed in: their initial (or photo) and first name, with a
 * menu: My plan (/home), Premium (/premium), Log out (POST /api/auth/signout, then this page again,
 * signed out). The session is read in the browser (GET /api/me) so the marketing pages stay static.
 */
export function NavAccount() {
  // undefined: still checking; null: signed out.
  const [me, setMe] = useState<MeDto | null | undefined>(undefined);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    fetch(apiUrl("/api/me"), { credentials: "include" })
      .then((r) => (r.ok ? (r.json() as Promise<MeDto>) : null))
      .catch(() => null)
      .then((m) => live && setMe(m));
    return () => {
      live = false;
    };
  }, []);

  // Close the menu on a click elsewhere or Esc.
  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setMenu(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  async function logOut() {
    setBusy(true);
    try {
      await fetch(apiUrl("/api/auth/signout"), { method: "POST", credentials: "include" });
    } finally {
      window.location.reload();
    }
  }

  // Keeps the nav from shifting while the session is checked.
  if (me === undefined) return <span aria-hidden className="h-10 w-[76px]" />;

  if (!me) {
    return (
      <button
        type="button"
        onClick={() => openLogin()}
        className="inline-flex h-10 shrink-0 items-center rounded-full border border-white/20 px-4 text-[14px] font-semibold whitespace-nowrap text-white/90 transition-colors hover:border-white/40 hover:text-white"
      >
        Log in
      </button>
    );
  }

  const first = (me.name ?? me.email ?? "You").trim().split(/\s+/)[0];
  return (
    <div ref={box} className="sm:relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={menu}
        aria-label={`Account: ${first}`}
        onClick={() => setMenu((m) => !m)}
        className="inline-flex h-10 items-center gap-2 rounded-full border border-white/20 py-1 pr-3.5 pl-1 text-[14px] font-semibold text-white/90 transition-colors hover:border-white/40 hover:text-white"
      >
        {me.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- a signed URL from the API, any host
          <img src={me.image} alt="" className="size-8 rounded-full object-cover" />
        ) : (
          <span className="grid size-8 place-items-center rounded-full bg-[#d4f54a] text-[14px] font-bold text-black">
            {first.charAt(0).toUpperCase()}
          </span>
        )}
        <span className="hidden max-w-[9em] truncate sm:inline">{first}</span>
      </button>
      {menu && (
        <div
          role="menu"
          className="absolute top-[calc(100%+8px)] right-0 z-10 w-56 overflow-hidden rounded-2xl border border-white/10 bg-[rgba(20,20,20,0.96)] p-1.5 text-[14px] text-white shadow-[0_20px_50px_-10px_rgba(0,0,0,0.8)] backdrop-blur-xl"
        >
          {me.email && (
            <p className="truncate px-3 pt-2 pb-2.5 text-[12px] text-white/55">{me.email}</p>
          )}
          <Link
            role="menuitem"
            href="/home"
            className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 hover:bg-white/10"
          >
            <UserRound className="size-4" aria-hidden />
            My plan
          </Link>
          <Link
            role="menuitem"
            href="/premium"
            className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 hover:bg-white/10"
          >
            <Crown className="size-4" aria-hidden />
            Premium
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={logOut}
            disabled={busy}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-white/10 disabled:opacity-60"
          >
            <LogOut className="size-4" aria-hidden />
            {busy ? "Logging out…" : "Log out"}
          </button>
        </div>
      )}
    </div>
  );
}
