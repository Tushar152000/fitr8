/**
 * The footer's pieces (new Figma, 2026-11-30): black fading into olive at the bottom, the FITR8
 * wordmark and line, "Who are we" links, Legal links and contact split by a hairline, then
 * copyright and Site map. Only live links (no social icons until FITR8 has profiles, per
 * docs/WEBSITE.md). `SiteFooter` adds the scroll parallax; `StaticFooter` is the still version.
 */
import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { whatsappSupportUrl } from "@/lib/contracts-lite";
import { Mail } from "lucide-react";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { CONTACT_EMAIL } from "./contact";

const COMPANY_LINKS = [
  { label: "Blog", href: "/blog" },
  { label: "About us", href: "/about" },
  { label: "Contact us", href: "/contact" },
];
/** The legal pages (text shared with the app: @fitr8/contracts `legal.ts`). */
const LEGAL_LINKS = [
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Terms & Conditions", href: "/terms" },
  { label: "Community Guidelines", href: "/community-guidelines" },
];

/** The footer's olive light (behind the content). */
export function FooterGlow() {
  return (
    <>
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,#000_0%,#0d1002_28%,#2c3606_58%,#4d5f0b_82%,#5f7510_100%)]" />
      <div className="absolute -bottom-40 left-1/2 h-[320px] w-[80%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(ellipse,rgba(190,225,60,0.35),transparent_70%)] blur-2xl" />
    </>
  );
}

/** The footer's links and fine print. */
export function FooterBody() {
  return (
    <div className="mx-auto max-w-[1100px] px-5 pt-16 pb-8 sm:px-8 sm:pt-20">
      <div className="grid gap-10 sm:grid-cols-2 md:grid-cols-[minmax(0,1.5fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_max-content]">
        <div>
          <Link href="/" aria-label="FITR8 home" className="inline-block text-white">
            <Wordmark className="h-[18px] w-auto" />
          </Link>
          <p className="mt-4 max-w-[24em] leading-relaxed text-white/70">
            Helping you eat smarter, train better and see real progress, all in one app.
          </p>
        </div>
        <div>
          <h2 className="mb-4 text-[12px] font-semibold tracking-[0.08em] text-white uppercase">
            Who are we
          </h2>
          <ul className="flex flex-col gap-2.5">
            {COMPANY_LINKS.map((l) => (
              <li key={l.label}>
                <Link href={l.href} className="transition-colors hover:text-white">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="mb-4 text-[12px] font-semibold tracking-[0.08em] text-white uppercase">
            Legal
          </h2>
          <ul className="flex flex-col gap-2.5">
            {LEGAL_LINKS.map((l) => (
              <li key={l.label}>
                <Link href={l.href} className="transition-colors hover:text-white">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="md:border-l md:border-white/15 md:pl-8">
          <h2 className="mb-4 text-[12px] font-semibold tracking-[0.08em] text-white uppercase">
            Contact us
          </h2>
          {/* Two matching rows, icon tile + label, centred on one line each (2026-12-02, user:
              "align the WhatsApp icon perfectly"). The number is never shown, only the icon. */}
          <ul className="flex flex-col gap-3">
            <li>
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="group inline-flex items-center gap-3 transition-colors hover:text-white"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 transition-colors group-hover:bg-white/20">
                  <Mail className="size-[18px] text-white" aria-hidden />
                </span>
                <span className="whitespace-nowrap">{CONTACT_EMAIL}</span>
              </a>
            </li>
            <li>
              <a
                href={whatsappSupportUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex items-center gap-3 transition-colors hover:text-white"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 transition-colors group-hover:bg-white/20">
                  <WhatsAppIcon className="size-5" />
                </span>
                <span className="whitespace-nowrap">Chat on WhatsApp</span>
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="mt-14 flex flex-wrap justify-between gap-3 border-t border-white/15 pt-6 text-[12px] text-white/55">
        <p>© 2026 FITR8. All rights reserved.</p>
        <p className="flex gap-5">
          <span>General fitness guidance, not medical advice.</span>
          <a href="/sitemap.xml" className="transition-colors hover:text-white">
            Site map
          </a>
        </p>
      </div>
    </div>
  );
}

/**
 * Footer without the scroll parallax (2026-12-04): for the 404/error pages, which load on every
 * route's error path and should stay light. Same look as `SiteFooter` once it has settled.
 */
export function StaticFooter() {
  return (
    <footer className="bg-black text-[14px] text-white/75">
      <div className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <FooterGlow />
        </div>
        <div className="relative">
          <FooterBody />
        </div>
      </div>
    </footer>
  );
}
