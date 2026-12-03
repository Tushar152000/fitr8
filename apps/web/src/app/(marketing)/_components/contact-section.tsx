"use client";

import { CONTACT_MESSAGE_MAX, whatsappSupportUrl } from "@/lib/contracts-lite";
import { ArrowRight, CircleCheck, Loader2, Mail, ShieldCheck } from "lucide-react";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { FieldError } from "@/components/ui/field-error";
import { api, ApiError } from "@/lib/client/api";
import { CONTACT_EMAIL, type ContactErrors, type ContactFields, validateContact } from "./contact";
import { CopyEmail } from "./copy-email";

const LIME = "#d4f54a";
const input =
  "w-full rounded-[12px] border border-white/10 bg-white/[0.04] px-4 text-base text-white outline-none transition-[border-color,background-color] duration-200 placeholder:text-white/30 hover:border-white/20 focus:border-[#d4f54a] focus:bg-white/[0.06] aria-invalid:border-caution";

/**
 * The /contact page body: the email on the left, a short form on the right. With `prefill` (on
 * /contact), `?message=…` fills the message box; it is read in the browser so /contact stays a
 * static page (2026-12-04).
 * Send posts to POST /api/contact, which emails the team (Reply-To = the visitor); on success the
 * form is replaced by a thank-you card.
 */
export function ContactSection({
  prefill = false,
  heading = "h1",
}: {
  /** Fill the message box from this page's `?message=`. */
  prefill?: boolean;
  /** "h1" on /contact; "h2" where the form sits under the landing FAQ. */
  heading?: "h1" | "h2";
}) {
  const Heading = heading;
  const id = useId();
  const [fields, setFields] = useState<ContactFields>({
    name: "",
    email: "",
    message: "",
  });
  const [errors, setErrors] = useState<ContactErrors>({});
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [failure, setFailure] = useState<string | null>(null);
  const honeypot = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!prefill) return;
    const message = new URLSearchParams(window.location.search).get("message");
    if (!message) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL is only known in the browser
    setFields((f) => (f.message ? f : { ...f, message: message.slice(0, CONTACT_MESSAGE_MAX) }));
  }, [prefill]);

  const set =
    (k: keyof ContactFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setFields((f) => ({ ...f, [k]: e.target.value }));
      if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }));
    };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (status === "sending") return;
    const found = validateContact(fields);
    setErrors(found);
    const first = (Object.keys(found) as (keyof ContactFields)[])[0];
    if (first) {
      document.getElementById(`${id}-${first}`)?.focus();
      return;
    }
    setStatus("sending");
    setFailure(null);
    try {
      await api("/api/contact", {
        method: "POST",
        json: { ...fields, website: honeypot.current?.value || undefined },
      });
      setStatus("sent");
    } catch (err) {
      setStatus("idle");
      setFailure(
        err instanceof ApiError
          ? err.message
          : `We couldn’t send your message. Please try again, or email us at ${CONTACT_EMAIL}.`,
      );
    }
  }

  function reset() {
    setFields({ name: "", email: "", message: "" });
    setStatus("idle");
  }

  const field = (k: keyof ContactFields) => ({
    id: `${id}-${k}`,
    name: k,
    value: fields[k],
    onChange: set(k),
    "aria-invalid": errors[k] ? true : undefined,
    "aria-describedby": errors[k] ? `${id}-${k}-error` : undefined,
  });

  return (
    <section
      id="contact"
      aria-labelledby={`${id}-heading`}
      className="scroll-mt-24 bg-black py-20 text-white sm:py-28 lg:py-20"
    >
      <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
        <div className="flex items-center gap-6">
          <Heading
            id={`${id}-heading`}
            className="shrink-0 text-[30px] leading-tight font-light tracking-[-0.02em] sm:text-[44px]"
          >
            Contact Us
          </Heading>
          <span aria-hidden className="hidden h-px flex-1 bg-white/25 sm:block" />
        </div>

        <div className="mt-10 grid gap-10 sm:mt-14 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-14">
          <div>
            <p className="text-[22px] leading-snug font-medium tracking-[-0.01em]">
              Questions? <span style={{ color: LIME }}>Write to us.</span>
            </p>
            <p className="mt-3 max-w-[30em] text-[15px] leading-relaxed text-white/65">
              Feedback, a problem with your account, or something you’d like FITR8 to do. Send us a
              message and we’ll get back to you as soon as we can.
            </p>

            <div className="mt-8 flex flex-col gap-6">
              {/* Icon centred on its two lines, glyph the same optical size as the other rows'
                  icons (2026-12-02, user: "contact us alignment in WhatsApp icon"). */}
              <div className="flex items-center gap-4">
                <a
                  href={whatsappSupportUrl("Hi FITR8, I have a question about")}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Chat with us on WhatsApp"
                  className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/[0.06] ring-1 ring-white/10 transition-colors hover:bg-white/[0.12]"
                >
                  <WhatsAppIcon className="size-[22px]" />
                </a>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="font-semibold">Chat with us on WhatsApp</p>
                  <p className="text-[15px] text-white/65">
                    Tap the WhatsApp icon to start a chat.
                  </p>
                </div>
              </div>
              <div className="flex gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-[#d4f54a] ring-1 ring-white/10">
                  <Mail className="size-5" aria-hidden />
                </span>
                <div className="flex flex-col gap-2">
                  <p className="font-semibold">Email us directly</p>
                  <CopyEmail tone="dark" />
                </div>
              </div>
              <div className="flex gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-[#d4f54a] ring-1 ring-white/10">
                  <ShieldCheck className="size-5" aria-hidden />
                </span>
                <div className="flex flex-col gap-2">
                  <p className="font-semibold">Privacy requests and complaints</p>
                  <p className="max-w-[30em] text-[15px] leading-relaxed text-white/65">
                    For a copy of your data, a correction, deletion or a privacy complaint, email us
                    with “Privacy” in the subject, from the email on your FITR8 account. We resolve
                    requests within 30 days.{" "}
                    <Link
                      href="/privacy#your-rights"
                      className="text-white underline underline-offset-4 hover:text-[#d4f54a]"
                    >
                      Your rights
                    </Link>
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Error lines (FieldError) are ink on light pages; white here. */}
          <div className="[&_p.text-ink]:text-white/85">
            {status === "sent" ? (
              <div
                role="status"
                className="flex flex-col items-start gap-4 rounded-[20px] bg-[#1c1c1c] p-6 ring-1 ring-white/[0.06] sm:p-9"
              >
                <span
                  className="grid size-12 place-items-center rounded-xl text-black"
                  style={{ background: LIME }}
                >
                  <CircleCheck className="size-6" aria-hidden />
                </span>
                <h3 className="text-[24px] leading-tight font-semibold tracking-[-0.02em]">
                  Thanks, {fields.name.trim().split(/\s+/)[0]}. Your message is on its way.
                </h3>
                <p className="max-w-[30em] text-[15px] text-white/65">
                  We’ll reply to {fields.email.trim()} as soon as we can.
                </p>
                <button
                  type="button"
                  onClick={reset}
                  className="mt-2 inline-flex h-11 items-center rounded-full border border-white/15 px-5 text-[15px] font-semibold transition-colors hover:border-white/40"
                >
                  Send another message
                </button>
              </div>
            ) : (
              <form
                noValidate
                onSubmit={submit}
                className="relative flex flex-col gap-5 rounded-[20px] bg-[#1c1c1c] p-6 ring-1 ring-white/[0.06] sm:p-8"
              >
                <div className="grid gap-5 sm:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <label htmlFor={`${id}-name`} className="text-[14px] font-medium text-white/80">
                      Your name
                    </label>
                    <input
                      {...field("name")}
                      autoComplete="name"
                      placeholder="Aarav Sharma"
                      className={`${input} h-[52px]`}
                    />
                    {errors.name && <FieldError id={`${id}-name-error`}>{errors.name}</FieldError>}
                  </div>
                  <div className="flex flex-col gap-2">
                    <label
                      htmlFor={`${id}-email`}
                      className="text-[14px] font-medium text-white/80"
                    >
                      Your email
                    </label>
                    <input
                      {...field("email")}
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      placeholder="you@example.com"
                      className={`${input} h-[52px]`}
                    />
                    {errors.email && (
                      <FieldError id={`${id}-email-error`}>{errors.email}</FieldError>
                    )}
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <label
                      htmlFor={`${id}-message`}
                      className="text-[14px] font-medium text-white/80"
                    >
                      Message
                    </label>
                    <span className="text-[12px] text-white/40 tabular-nums" aria-hidden>
                      {fields.message.length}/{CONTACT_MESSAGE_MAX}
                    </span>
                  </div>
                  <textarea
                    {...field("message")}
                    rows={6}
                    maxLength={CONTACT_MESSAGE_MAX}
                    placeholder="How can we help?"
                    className={`${input} resize-y py-3`}
                  />
                  {errors.message && (
                    <FieldError id={`${id}-message-error`}>{errors.message}</FieldError>
                  )}
                </div>
                {/* Honeypot: hidden from people and screen readers; bots that fill it are dropped server-side. */}
                <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
                  <label htmlFor={`${id}-website`}>Website</label>
                  <input
                    ref={honeypot}
                    id={`${id}-website`}
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                  />
                </div>
                {failure && <FieldError>{failure}</FieldError>}
                <button
                  type="submit"
                  disabled={status === "sending"}
                  className="group inline-flex h-12 items-center gap-2 self-start rounded-full px-6 text-[15px] font-semibold text-black transition-[transform,filter] duration-200 hover:-translate-y-px hover:brightness-105 disabled:pointer-events-none disabled:opacity-80"
                  style={{ background: LIME }}
                >
                  {status === "sending" ? (
                    <>
                      Sending…
                      <Loader2 className="size-5 animate-spin" aria-hidden />
                    </>
                  ) : (
                    <>
                      Send message
                      <ArrowRight
                        className="size-5 transition-transform duration-300 group-hover:translate-x-1"
                        aria-hidden
                      />
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
