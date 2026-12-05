"use client";

import { Crown, LogOut, Trash2 } from "lucide-react";
import { ACCOUNT_DELETE_GRACE_DAYS } from "@fitr8/contracts";
import { useRef, useState } from "react";
import { Button, Switch } from "@/components/ui";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/cn";

const SUPPORT_EMAIL = "askfitr8@gmail.com";

/** Design 13 reminder switches, saved as you toggle. */
export function Reminders({ lunch, dinner }: { lunch: boolean; dinner: boolean }) {
  const [state, setState] = useState({ lunch, dinner });
  const [error, setError] = useState<string | null>(null);

  async function toggle(key: "lunch" | "dinner", value: boolean) {
    setState((s) => ({ ...s, [key]: value }));
    setError(null);
    try {
      await api("/api/profile/reminders", { method: "PATCH", json: { [key]: value } });
    } catch {
      setState((s) => ({ ...s, [key]: !value }));
      setError("Couldn't save. Try again.");
    }
  }

  return (
    <>
      {(
        [
          ["lunch", "Lunch reminder", "2 pm, if lunch isn't logged"],
          ["dinner", "Dinner reminder", "9 pm, if dinner isn't logged"],
        ] as const
      ).map(([key, label, sub]) => (
        <div key={key} className="flex min-h-14 items-center justify-between gap-4 px-4 py-2.5">
          <span className="flex flex-col">
            <span id={`remind-${key}`} className="font-semibold">
              {label}
            </span>
            <span className="text-[13px] text-ink-3">{sub}</span>
          </span>
          <Switch
            checked={state[key]}
            onChange={(v) => toggle(key, v)}
            labelledBy={`remind-${key}`}
          />
        </div>
      ))}
      {error && (
        <p role="alert" className="px-4 py-2 text-[13px] font-semibold text-brand">
          {error}
        </p>
      )}
    </>
  );
}

/** Plan card: free scans left today + Go Pro. */
export function PlanCard({ usage }: { usage: { used: number; limit: number; left: number } }) {
  const [note, setNote] = useState(false);
  const pips = Math.min(usage.limit, 10);
  const usedPips = Math.min(pips, Math.round((usage.used / usage.limit) * pips));
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-4" aria-label="Your plan">
      <div className="flex items-center justify-between">
        <p className="font-semibold">Free plan</p>
        <p className="text-[13px] font-semibold text-ink-3 tabular-nums">
          {usage.left} of {usage.limit} photo scans left today
        </p>
      </div>
      <div className="flex gap-1.5" aria-hidden>
        {Array.from({ length: pips }, (_, i) => (
          <span
            key={i}
            className={cn("h-2 flex-1 rounded-full", i < usedPips ? "bg-brand" : "bg-track")}
          />
        ))}
      </div>
      <p className="text-[13px] text-ink-3">Typing meals and relogging usuals are always free.</p>
      <Button variant="strong" onClick={() => setNote(true)}>
        <Crown className="size-5 text-brand-glow" aria-hidden />
        Go Pro
      </Button>
      {note && (
        <p role="status" className="text-center text-[13px] text-ink-3">
          Pro isn&apos;t available yet.
        </p>
      )}
    </section>
  );
}

/**
 * Delete account (danger text). 30-day deletion (2026-12-01, user): a dialog first says what
 * happens next (signed out now, erased for good after 30 days, email us to recover before then),
 * then typing DELETE confirms.
 */
export function DangerZone() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set when the dialog opens (render stays pure).
  const [eraseOn, setEraseOn] = useState("");

  function open() {
    setEraseOn(
      new Date(Date.now() + ACCOUNT_DELETE_GRACE_DAYS * 86_400_000).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    );
    dialog.current?.showModal();
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/account", { method: "DELETE" });
      window.location.assign(new URL("/login", window.location.origin).href);
    } catch {
      setError("Couldn't delete your account. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        onClick={open}
        disabled={busy}
        className="flex min-h-11 items-center gap-1.5 px-3 text-[15px] font-semibold text-brand hover:text-brand-hover"
      >
        <Trash2 className="size-4" aria-hidden />
        {busy ? "Deleting…" : "Delete account"}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="delete-title"
        className="m-auto w-[min(92vw,440px)] rounded-[20px] bg-surface p-6 text-ink backdrop:bg-black/50"
        onClose={() => setTyped("")}
      >
        <h2 id="delete-title" className="text-[20px] font-semibold">
          Delete your account?
        </h2>
        <div className="mt-4 rounded-2xl bg-caution-soft p-4 text-[14px] leading-relaxed text-caution-text">
          <p className="font-semibold">What happens next</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              You&apos;re signed out on every device now, and you can&apos;t sign in to this
              account.
            </li>
            <li>
              On {eraseOn}, {ACCOUNT_DELETE_GRACE_DAYS} days from now, your account and all its data
              are completely removed from our servers. This can&apos;t be undone.
            </li>
            <li>
              Changed your mind? Email <b>{SUPPORT_EMAIL}</b> from your account&apos;s email before
              then and we&apos;ll restore it.
            </li>
          </ul>
        </div>
        <label className="mt-4 block text-[14px] text-ink-2">
          Type DELETE to confirm
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            className="mt-1.5 block w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 font-semibold tracking-[0.15em] uppercase"
          />
        </label>
        {error && (
          <p role="alert" className="mt-2 text-[13px] font-semibold text-brand">
            {error}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            disabled={busy}
            className="min-h-11 rounded-full px-4 text-[15px] font-semibold text-ink-2 hover:text-ink"
          >
            Keep my account
          </button>
          <button
            type="button"
            onClick={() => void remove()}
            disabled={busy || typed.trim().toUpperCase() !== "DELETE"}
            className="min-h-11 rounded-full bg-ink px-5 text-[15px] font-semibold text-surface disabled:opacity-40"
          >
            {busy ? "Deleting…" : "Delete my account"}
          </button>
        </div>
      </dialog>
    </div>
  );
}

/** Ends the web session (POST /api/auth/signout clears the cookie), then back to sign-in. */
export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signOut() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/signout", { method: "POST" });
      window.location.assign(new URL("/login", window.location.origin).href);
    } catch {
      setError("Couldn't sign you out. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button variant="secondary" onClick={signOut} disabled={busy}>
        <LogOut className="size-5" aria-hidden />
        {busy ? "Signing out…" : "Sign out"}
      </Button>
      {error && (
        <p role="alert" className="text-center text-[13px] font-semibold text-brand">
          {error}
        </p>
      )}
    </div>
  );
}
