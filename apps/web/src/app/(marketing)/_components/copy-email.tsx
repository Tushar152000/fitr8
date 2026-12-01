"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CONTACT_EMAIL } from "./contact";

type State = "idle" | "copied" | "selected";

/**
 * The contact address as a mailto link plus a Copy button.
 *
 * 2026-12-02 (user: "copy and copied button fix"): the button
 * is a small icon-only button, shows a tick when copied, restarts its timer on repeat
 * clicks, and copies on browsers without the async Clipboard API (plain http, older Safari) through
 * a hidden textarea; only if that fails too is the address selected for the visitor to copy.
 */
export function CopyEmail({ tone = "light" }: { tone?: "light" | "dark" }) {
  const dark = tone === "dark";
  const [state, setState] = useState<State>("idle");
  const addr = useRef<HTMLAnchorElement>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    const ok = (await clipboardWrite(CONTACT_EMAIL)) || legacyCopy(CONTACT_EMAIL);
    if (!ok && addr.current) {
      const range = document.createRange();
      range.selectNodeContents(addr.current);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    setState(ok ? "copied" : "selected");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), 1800);
  }

  const label = state === "copied" ? "Copied" : state === "selected" ? "Selected" : "Copy";
  const Icon = state === "copied" ? Check : Copy;

  return (
    <div className="flex items-center gap-2">
      <a
        ref={addr}
        href={`mailto:${CONTACT_EMAIL}`}
        className={
          dark
            ? "min-w-0 rounded-[10px] bg-white/[0.06] px-2.5 py-2 text-[15px] font-semibold break-all text-white select-all hover:underline sm:px-3 sm:text-base"
            : "min-w-0 rounded-[10px] bg-fitr8-soft px-3 py-2 font-semibold break-all select-all hover:underline"
        }
      >
        {CONTACT_EMAIL}
      </a>
      {/* Icon only, small (2026-12-02, user: "only icon, no text, keep it small"); a tick when copied. */}
      <button
        type="button"
        onClick={copy}
        aria-label={
          label === "Copy" ? "Copy email address" : `Email address ${label.toLowerCase()}`
        }
        title={label === "Copy" ? "Copy email address" : label}
        className={
          dark
            ? "grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.08] text-white ring-1 ring-white/10 transition-colors hover:bg-white/[0.14] data-[state=copied]:bg-[#d4f54a] data-[state=copied]:text-black"
            : "grid size-9 shrink-0 place-items-center rounded-full bg-fitr8-soft text-fitr8-ink transition-colors hover:bg-fitr8 hover:text-on-brand data-[state=copied]:bg-fitr8 data-[state=copied]:text-on-brand"
        }
        data-state={state}
      >
        <Icon className="size-4" aria-hidden />
        <span className="sr-only" aria-live="polite">
          {state === "idle" ? "" : label}
        </span>
      </button>
    </div>
  );
}

async function clipboardWrite(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** The pre-Clipboard-API way: copy from a hidden textarea. */
function legacyCopy(text: string): boolean {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}
