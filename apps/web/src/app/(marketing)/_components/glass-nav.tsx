import { ArrowDown } from "lucide-react";
import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { NavAccount } from "./nav-account";

const NAV = [
  { href: "/blog", label: "Blog" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact Us" },
];

/**
 * The landing's frosted-glass pill nav (new Figma, 2026-11-30), fixed to the top for the whole page
 * (user: "navbar fixed as the page scrolls"): wordmark with an olive glow, Blog / About / Contact
 * Us, the account spot (`NavAccount`: "Log in" → the login popup, or their name with My plan /
 * Premium / Log out; 2026-12-02) and a white Download button to the hero's download spot.
 */
export function GlassNav() {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 px-4 pt-4 sm:pt-6">
      <div className="pointer-events-auto">
        <nav
          aria-label="Main"
          className="relative mx-auto flex max-w-[1200px] items-center gap-3 rounded-full border border-white/10 bg-[rgba(14,14,14,0.62)] py-2.5 pr-2.5 pl-5 shadow-[0_10px_40px_-10px_rgba(0,0,0,0.8)] backdrop-blur-xl backdrop-saturate-150 sm:gap-6 sm:pl-7"
        >
          {/* The glow is clipped to the pill here, so the account menu can drop below it. */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
          >
            <span className="absolute -top-6 -left-6 h-20 w-52 rounded-full bg-[radial-gradient(ellipse,rgba(194,224,74,0.22),transparent_70%)] blur-xl" />
          </span>
          <Link href="/" className="relative shrink-0 text-white" aria-label="FITR8 home">
            <Wordmark className="h-[18px] w-auto" />
          </Link>
          <div className="ml-auto hidden items-center gap-8 text-[14px] font-medium text-white/80 md:flex">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="transition-colors hover:text-white">
                {n.label}
              </Link>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2 md:ml-0">
            <NavAccount />
            <Link
              href="/#download"
              className="group inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-white px-4 text-[14px] font-semibold whitespace-nowrap text-black transition-transform hover:-translate-y-px sm:px-5"
            >
              Download
              {/* On hover the arrow keeps dropping: it slides down out of its box as the next one
                slides in from the top (`nav-drop` keyframes; still under reduced motion). */}
              <span aria-hidden className="relative size-4 overflow-hidden">
                <ArrowDown className="absolute inset-0 size-4 motion-safe:group-hover:animate-[nav-drop_1.1s_cubic-bezier(0.65,0,0.35,1)_infinite]" />
                <ArrowDown className="absolute inset-0 size-4 -translate-y-full motion-safe:group-hover:animate-[nav-drop-in_1.1s_cubic-bezier(0.65,0,0.35,1)_infinite]" />
              </span>
            </Link>
          </div>
        </nav>
      </div>
    </div>
  );
}
