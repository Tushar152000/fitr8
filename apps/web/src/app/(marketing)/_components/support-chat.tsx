"use client";

import { Loader2, RotateCcw, SendHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { api, ApiError } from "@/lib/client/api";
import { cn } from "@/lib/cn";
import { whatsappSupportUrl, type SupportChatReply } from "@fitr8/contracts";
import { CONTACT_EMAIL } from "./contact";
import {
  SUGGESTIONS,
  WELCOME,
  cleanQuestion,
  contactHref,
  linkify,
  loadChat,
  saveChat,
  toHistory,
  type ChatMessage,
} from "./support-chat-lib";

const chip =
  "rounded-full border border-fitr8/30 bg-transparent px-3 py-1.5 text-left text-[13px] font-medium text-fitr8 hover:bg-fitr8-lilac-soft focus-visible:outline-2 focus-visible:outline-fitr8";

/**
 * "Ask FITR8": the help chat on every marketing page. A visitor asks, POST /api/support/chat
 * answers from the FAQ in one plain reply (no sign-in, nothing stored on the server). The chat is
 * kept in this tab's sessionStorage, so it survives page changes and refreshes. Each answer offers
 * follow-up questions as chips; when the bot has no answer, one tap sends the question to the team.
 */
export function SupportChat() {
  const id = useId();
  const [open, setOpen] = useState(false);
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

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, sending, open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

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
          className="group fixed right-4 bottom-4 z-40 flex items-center rounded-full border border-white/12 bg-[rgba(18,18,18,0.72)] p-1.5 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9)] backdrop-blur-xl transition-[transform,border-color] duration-300 hover:-translate-y-0.5 hover:border-white/25 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fitr8 sm:right-6 sm:bottom-6"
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
          role="dialog"
          aria-labelledby={`${id}-title`}
          onKeyDown={(e) => e.key === "Escape" && close()}
          className="fixed right-4 bottom-4 z-40 flex h-[min(560px,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-[380px] flex-col overflow-hidden rounded-[20px] bg-surface shadow-hard ring-1 ring-white/10 sm:right-6 sm:bottom-6"
        >
          <header className="flex items-center justify-between gap-3 bg-fitr8 px-4 py-3 text-on-brand">
            <div>
              <h2 id={`${id}-title`} className="text-base font-semibold">
                Ask FITR8
              </h2>
              <p className="text-[12px] text-on-brand opacity-70">Quick answers about the app</p>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  aria-label="Start a new chat"
                  className="grid size-9 place-items-center rounded-full hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-on-brand"
                >
                  <RotateCcw className="size-[18px]" aria-hidden />
                </button>
              )}
              <button
                type="button"
                onClick={close}
                aria-label="Close chat"
                className="grid size-9 place-items-center rounded-full hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-on-brand"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
          </header>

          <div
            role="log"
            aria-live="polite"
            className="flex flex-1 flex-col gap-3 overflow-y-auto bg-fitr8-soft px-4 py-4 text-[15px]"
          >
            <Bubble role="assistant">{WELCOME}</Bubble>
            {messages.length === 0 && (
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" onClick={() => ask(s)} className={chip}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className="flex flex-col gap-2">
                <Bubble role={m.role}>{m.text}</Bubble>
                {m.answered === false && (
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={whatsappSupportUrl(
                        messages.slice(0, i).findLast((x) => x.role === "user")?.text,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full bg-fitr8 px-4 py-2 text-[13px] font-semibold text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fitr8"
                    >
                      Chat on WhatsApp
                    </a>
                    <Link
                      href={contactHref(
                        messages.slice(0, i).findLast((x) => x.role === "user")?.text ?? "",
                      )}
                      className={chip}
                    >
                      Talk to the team
                    </Link>
                  </div>
                )}
                {m === last && !sending && m.suggestions && m.suggestions.length > 0 && (
                  <div className="flex flex-wrap gap-2">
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
              <Bubble role="assistant">
                <span className="inline-flex items-center gap-2 text-ink-3">
                  <Loader2 className="size-4 animate-spin" aria-hidden /> Looking that up…
                </span>
              </Bubble>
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
                className="max-h-28 min-h-11 flex-1 resize-none rounded-input border border-line-strong bg-surface px-3 py-2.5 text-base outline-none placeholder:text-ink-3/60 focus:border-ink"
              />
              <button
                type="submit"
                disabled={sending || cleanQuestion(draft).length < 2}
                aria-label="Send"
                className="grid size-11 shrink-0 place-items-center rounded-full bg-fitr8 text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fitr8 disabled:opacity-40"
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
