"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi, ApiError } from "@/lib/admin/api";

/**
 * An account waiting to be deleted (30-day window, 2026-12-01): when it will be erased, and
 * "Restore account" for when the person emailed support to keep it. They can sign in again after.
 */
export function RestoreAccount({ userId, deleteAfter }: { userId: string; deleteAfter: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const when = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(deleteAfter));

  async function restore() {
    if (!window.confirm("Restore this account? The person can sign in again.")) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi(`/users/${encodeURIComponent(userId)}/restore`, { method: "POST" });
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't restore. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-caution bg-caution-soft px-4 py-3 text-caution-text"
    >
      <p className="text-[14px]">
        <span className="font-semibold">Deletion requested.</span> Signed out and blocked; erased
        for good on {when}.
      </p>
      <div className="flex items-center gap-3">
        {error && <span className="text-[13px] font-semibold">{error}</span>}
        <button
          type="button"
          onClick={restore}
          disabled={busy}
          className="rounded-full bg-ink px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Restoring…" : "Restore account"}
        </button>
      </div>
    </div>
  );
}
