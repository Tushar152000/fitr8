"use client";

import { ClipboardCopy, Check, RotateCcw, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AdminSupportQuestionDto, SupportQuestionStatus } from "@fitr8/contracts";
import { adminApi } from "@/lib/admin/api";
import { faqStubs } from "@/lib/admin/support-stubs";
import { Empty, formatWhen, smallButton } from "./ui";

/**
 * The list on /admin/support: each question with how often it was asked, and the actions to mark it
 * answered or ignored (or open again). "Copy as FAQ stubs" puts the listed questions on the clipboard
 * as `## Question` headings to paste into a FAQ file (docs/CHATBOT.md §3).
 */
export function SupportQuestions({
  status,
  initial,
  canManage,
}: {
  status: SupportQuestionStatus;
  initial: AdminSupportQuestionDto[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function move(q: AdminSupportQuestionDto, next: SupportQuestionStatus) {
    setBusy(q.id);
    setError(null);
    try {
      await adminApi(`/support/questions/${q.id}`, { method: "PATCH", json: { status: next } });
      setItems((l) => l.filter((x) => x.id !== q.id));
      router.refresh(); // the counts in the tabs
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't update that question.");
    } finally {
      setBusy(null);
    }
  }

  async function copyStubs() {
    try {
      await navigator.clipboard.writeText(faqStubs(items));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy. Allow clipboard access and try again.");
    }
  }

  if (items.length === 0) {
    return (
      <Empty>
        {status === "OPEN"
          ? "Nothing to answer. Every question the bot couldn’t answer has been sorted."
          : "No questions here yet."}
      </Empty>
    );
  }

  return (
    <div>
      {error && (
        <p role="alert" className="mb-3 rounded-input bg-fat/8 px-3.5 py-2.5 text-[14px] text-fat">
          {error}
        </p>
      )}
      {status === "OPEN" && (
        <div className="mb-3 flex justify-end">
          <button type="button" onClick={copyStubs} className={smallButton}>
            {copied ? (
              <Check className="size-4" aria-hidden />
            ) : (
              <ClipboardCopy className="size-4" aria-hidden />
            )}
            {copied ? "Copied" : "Copy as FAQ stubs"}
          </button>
        </div>
      )}
      <ul className="flex flex-col gap-3">
        {items.map((q) => (
          <li
            key={q.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card border border-line bg-surface p-5"
          >
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-semibold break-words text-ink">{q.question}</p>
              <p className="mt-1 text-[13px] text-ink-3">
                Asked {q.count} {q.count === 1 ? "time" : "times"} · last{" "}
                {formatWhen(q.lastAskedAt)}
              </p>
            </div>
            {canManage && (
              <div className="flex gap-2">
                {status === "OPEN" ? (
                  <>
                    <button
                      type="button"
                      disabled={busy === q.id}
                      onClick={() => move(q, "ANSWERED")}
                      className={smallButton}
                    >
                      <Check className="size-4" aria-hidden />
                      Answered
                    </button>
                    <button
                      type="button"
                      disabled={busy === q.id}
                      onClick={() => move(q, "IGNORED")}
                      className={smallButton}
                    >
                      <X className="size-4" aria-hidden />
                      Ignore
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busy === q.id}
                    onClick={() => move(q, "OPEN")}
                    className={smallButton}
                  >
                    <RotateCcw className="size-4" aria-hidden />
                    Reopen
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
