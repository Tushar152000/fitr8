"use client";

import { RotateCcw, SendHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { api, ApiError } from "@/lib/client/api";
import { cn } from "@/lib/cn";
import type { SupportChatReply } from "@fitr8/contracts";
import { whatsappSupportUrl } from "@/lib/contracts-lite";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { CONTACT_EMAIL } from "./contact";
import {
  SUGGESTIONS,
  WELCOME,
  cleanQuestion,
  linkify,
  loadChat,
  saveChat,
  toHistory,
  type ChatMessage,
} from "./support-chat-lib";

const chip =
  "rounded-full border border-fitr8/30 bg-transparent px-3 py-1.5 text-left text-[13px] font-medium text-fitr8 transition-[background-color,border-color,transform] duration-200 hover:border-fitr8/60 hover:bg-fitr8-lilac-soft active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-fitr8";
/** New bubbles and chip rows ease up into place (2026-12-01, user: "make it smoother"). */
const enter = "motion-safe:animate-[chat-in_360ms_cubic-bezier(0.22,1,0.36,1)_both]";
/** How long the panel takes to animate out before it unmounts. */
const CLOSE_MS = 200;

/**
 * "Ask FITR8": the help chat on every marketing page. A visitor asks, POST /api/support/chat
 * answers from the FAQ in one plain reply (no sign-in, nothing stored on the server). The chat is
 * kept in this tab's sessionStorage, so it survives page changes and refreshes. Each answer offers
 * follow-up questions as chips; when the bot has no answer, one tap sends the question to the team.
 */
export function SupportChat() {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  // The launcher arrives as just the orb, then its label slides open (smooth, once per load).
  const [unfolded, setUnfolded] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setUnfolded(true), 1200);
    return () => window.clearTimeout(t);
  }, []);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const loaded = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);

  // Restore this tab's chat once, then keep it saved.
  useEffect(() => {
    const saved = loadChat();
    setMessages(saved.messages);
    setOpen(saved.open);
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (loaded.current) saveChat({ messages, open });
  }, [messages, open]);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  // Jump to the end when the panel opens; glide there when a message arrives.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [open]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages, sending]);

  function close() {
    if (closing) return;
    setClosing(true);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(
      () => {
        setOpen(false);
        setClosing(false);
        // The launcher mounts again on the next render; focus it then.
        requestAnimationFrame(() => trigger.current?.focus());
      },
      reduce ? 0 : CLOSE_MS,
    );
  }

  // A click or tap anywhere outside the open panel closes it (2026-12-01, user request).
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (panel.current && !panel.current.contains(e.target as Node)) closeRef.current();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  async function ask(raw: string) {
    const question = cleanQuestion(raw);
    if (question.length < 2 || sending) return;
    const history = toHistory(messages);
    setMessages((m) => [...m, { role: "user", text: question }]);
    setDraft("");
    setSending(true);
    try {
      const res = await api<SupportChatReply>("/api/support/chat", {
        method: "POST",
        json: { message: question, history },
      });
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          text: res.reply,
          answered: res.answered,
          suggestions: res.suggestions,
        },
      ]);
    } catch (err) {
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          text:
            err instanceof ApiError && err.status !== 0
              ? err.message
              : `I couldn’t reach FITR8 just now. Please try again, or email us at ${CONTACT_EMAIL}.`,
          answered: false,
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  const last = messages.at(-1);

  return (
    <>
      {!open && (
        <button
          ref={trigger}
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-label="Ask FITR8"
          className="group fixed right-4 bottom-[calc(1.75rem+env(safe-area-inset-bottom)+var(--consent-offset,0px))] z-40 flex items-center rounded-full border border-white/12 bg-[rgba(18,18,18,0.72)] p-1.5 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9)] backdrop-blur-xl transition-[transform,border-color] duration-300 hover:-translate-y-0.5 hover:border-white/25 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fitr8 sm:right-6 sm:bottom-[calc(2.5rem+var(--consent-offset,0px))]"
        >
          {/* A frosted pill: the label, then a glowing lime orb with a slowly turning light ring
              and an online dot (2026-11-30 redesign for the dark site). */}
          <span
            aria-hidden
            className={cn(
              "hidden transition-[grid-template-columns,opacity,margin] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] sm:grid",
              unfolded ? "mr-3 ml-2.5 grid-cols-[1fr] opacity-100" : "grid-cols-[0fr] opacity-0",
            )}
          >
            <span className="flex min-w-0 flex-col items-start overflow-hidden leading-tight whitespace-nowrap">
              <span
                className={cn(
                  "text-[13px] font-semibold text-white transition-transform delay-150 duration-700",
                  unfolded ? "translate-x-0" : "translate-x-3",
                )}
              >
                Ask FITR8
              </span>
              <span
                className={cn(
                  "text-[11px] text-white/50 transition-transform delay-300 duration-700",
                  unfolded ? "translate-x-0" : "translate-x-3",
                )}
              >
                Answers in seconds
              </span>
            </span>
          </span>
          <span aria-hidden className="relative grid size-12 place-items-center">
            <span className="absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,transparent,rgba(212,245,74,0.85),transparent_40%)] motion-safe:animate-[spin_3.5s_linear_infinite]" />
            <span className="absolute inset-[2px] rounded-full bg-[radial-gradient(circle_at_32%_28%,#f2ffb0_0%,#d4f54a_38%,#7d9a12_100%)] shadow-[inset_0_-4px_10px_rgba(0,0,0,0.25),0_0_24px_rgba(212,245,74,0.45)] transition-transform duration-300 group-hover:scale-105" />
            <ChatSpark className="relative size-[22px] text-black" />
            <span className="absolute top-0.5 right-0.5 size-3 rounded-full border-2 border-[#121212] bg-[#22c55e]" />
          </span>
        </button>
      )}

      {open && (
        <section
          ref={panel}
          role="dialog"
          aria-labelledby={`${id}-title`}
          onKeyDown={(e) => e.key === "Escape" && close()}
          className={cn(
            "fixed right-4 bottom-[calc(1.75rem+env(safe-area-inset-bottom)+var(--consent-offset,0px))] z-40 flex h-[min(560px,calc(100dvh-3.5rem-var(--consent-offset,0px)))] w-[calc(100vw-2rem)] max-w-[380px] origin-bottom-right flex-col overflow-hidden rounded-[22px] bg-surface shadow-[0_30px_80px_-24px_rgba(0,0,0,0.85),0_12px_28px_-12px_rgba(0,0,0,0.6)] ring-1 ring-white/10 sm:right-6 sm:bottom-[calc(2.5rem+var(--consent-offset,0px))]",
            // Opens: grows out of the launcher's corner. Closes: sinks and fades, then unmounts.
            "transition-[opacity,transform] motion-reduce:transition-none",
            closing
              ? "translate-y-3 scale-[0.96] opacity-0 duration-200 ease-[cubic-bezier(0.4,0,1,1)]"
              : "translate-y-0 scale-100 opacity-100 duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] starting:translate-y-4 starting:scale-[0.92] starting:opacity-0",
          )}
        >
          {/* Glass header on the brand's black → olive gradient (2026-12-01, user request): a
              translucent gradient with backdrop blur, a light rim along the top and a soft sheen. */}
          <header className="relative flex items-center justify-between gap-3 overflow-hidden border-b border-white/10 bg-[linear-gradient(120deg,rgba(10,11,6,0.92)_0%,rgba(44,54,5,0.85)_55%,rgba(83,102,0,0.8)_100%)] px-4 py-3 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-xl backdrop-saturate-150">
            <span
              aria-hidden
              className="pointer-events-none absolute -top-10 -right-6 size-32 rounded-full bg-[radial-gradient(circle,rgba(212,245,74,0.35),transparent_70%)] blur-xl"
            />
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),transparent_55%)]"
            />
            <div className="relative flex items-center gap-3">
              <span aria-hidden className="relative grid size-9 shrink-0 place-items-center">
                <span className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_32%_28%,#f2ffb0_0%,#d4f54a_38%,#7d9a12_100%)] shadow-[0_0_16px_rgba(212,245,74,0.45)]" />
                <ChatSpark className="relative size-[17px] text-black" />
              </span>
              <div>
                <h2 id={`${id}-title`} className="text-base font-semibold">
                  Ask FITR8
                </h2>
                <p className="text-[12px] text-white/60">Quick answers about the app</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  aria-label="Start a new chat"
                  className="relative grid size-9 place-items-center rounded-full transition-colors duration-200 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
                >
                  <RotateCcw className="size-[18px]" aria-hidden />
                </button>
              )}
              <button
                type="button"
                onClick={close}
                aria-label="Close chat"
                className="relative grid size-9 place-items-center rounded-full transition-[background-color,transform] duration-200 hover:rotate-90 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
          </header>

          <div
            role="log"
            aria-live="polite"
            className="flex flex-1 flex-col gap-3 overflow-y-auto overscroll-contain scroll-smooth bg-fitr8-soft px-4 py-4 text-[15px]"
          >
            <Bubble role="assistant">{WELCOME}</Bubble>
            {messages.length === 0 && (
              <div className={cn("flex flex-wrap gap-2 [animation-delay:120ms]", enter)}>
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" onClick={() => ask(s)} className={chip}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={cn("flex flex-col gap-2", enter)}>
                <Bubble role={m.role}>{m.text}</Bubble>
                {m.answered === false && (
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={whatsappSupportUrl(
                        messages.slice(0, i).findLast((x) => x.role === "user")?.text,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full bg-fitr8 px-4 py-2 text-[13px] font-semibold text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fitr8"
                    >
                      <WhatsAppIcon className="size-4" />
                      Chat on WhatsApp
                    </a>
                  </div>
                )}
                {m === last && !sending && m.suggestions && m.suggestions.length > 0 && (
                  <div className={cn("flex flex-wrap gap-2 [animation-delay:180ms]", enter)}>
                    {m.suggestions.map((s) => (
                      <button key={s} type="button" onClick={() => ask(s)} className={chip}>
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {sending && (
              <div className={enter}>
                <Bubble role="assistant">
                  {/* Typing dots instead of a spinner. */}
                  <span className="flex h-5 items-center gap-1" aria-label="Looking that up">
                    {[0, 160, 320].map((d) => (
                      <span
                        key={d}
                        aria-hidden
                        className="size-1.5 rounded-full bg-ink-3 motion-safe:animate-[chat-dot_1.1s_ease-in-out_infinite]"
                        style={{ animationDelay: `${d}ms` }}
                      />
                    ))}
                  </span>
                </Bubble>
              </div>
            )}
            <div ref={end} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask(draft);
            }}
            className="border-t border-line bg-surface p-3"
          >
            <div className="flex items-end gap-2">
              <label htmlFor={`${id}-q`} className="sr-only">
                Your question
              </label>
              <textarea
                id={`${id}-q`}
                ref={input}
                rows={1}
                value={draft}
                maxLength={500}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void ask(draft);
                  }
                }}
                placeholder="Type your question"
                className="max-h-28 min-h-11 flex-1 resize-none rounded-2xl border border-line-strong bg-surface px-3.5 py-2.5 text-base transition-[border-color,box-shadow] duration-200 outline-none placeholder:text-ink-3/60 focus:border-fitr8/70 focus:shadow-[0_0_0_3px_rgba(212,245,74,0.15)]"
              />
              <button
                type="submit"
                disabled={sending || cleanQuestion(draft).length < 2}
                aria-label="Send"
                className="grid size-11 shrink-0 place-items-center rounded-full bg-fitr8 text-on-brand transition-[transform,opacity] duration-200 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fitr8 active:scale-95 disabled:scale-100 disabled:opacity-40"
              >
                <SendHorizontal className="size-5" aria-hidden />
              </button>
            </div>
            <p className="mt-2 text-[11px] text-ink-3">
              General help about FITR8, not medical advice. Don’t share passwords or health details.
            </p>
          </form>
        </section>
      )}
    </>
  );
}

const linkClass = "font-semibold text-fitr8 underline";

/** One chat bubble. The bot's words become links where they name a page, email or web address. */
function Bubble({ role, children }: { role: ChatMessage["role"]; children: React.ReactNode }) {
  const mine = role === "user";
  return (
    <div
      className={
        mine
          ? "max-w-[85%] self-end rounded-2xl rounded-br-md bg-fitr8 px-3.5 py-2.5 break-words text-on-brand"
          : "max-w-[90%] self-start rounded-2xl rounded-bl-md bg-sunken px-3.5 py-2.5 break-words whitespace-pre-line text-fitr8-ink shadow-sm"
      }
    >
      {!mine && typeof children === "string"
        ? linkify(children).map((s, i) =>
            !s.href ? (
              s.text
            ) : s.external ? (
              <a
                key={i}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
              >
                {s.text}
              </a>
            ) : (
              <Link key={i} href={s.href} className={linkClass}>
                {s.text}
              </Link>
            ),
          )
        : children}
    </div>
  );
}

/** Chat bubble with a small spark: the help bot's mark. */
function ChatSpark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path
        d="M4 11.5C4 7.36 7.58 4 12 4s8 3.36 8 7.5S16.42 19 12 19c-1.05 0-2.05-.19-2.97-.53L5 20l1.2-3.4A7.1 7.1 0 0 1 4 11.5Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M12 8.2l.85 2.2 2.2.85-2.2.85L12 14.3l-.85-2.2-2.2-.85 2.2-.85L12 8.2Z"
        fill="currentColor"
      />
    </svg>
  );
}
