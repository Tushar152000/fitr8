"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

const HEADLINE = "Creating a future where eating well and training smart is";
const ACCENT = "effortless.";
const WORDS = [...HEADLINE.split(" "), ACCENT];
/** Fanning lines behind the headline: count, and how far apart they land at the bottom. */
const LINES = 64;

/**
 * The mission section under the hero (new Figma, 2026-11-30): a big headline that fills in word by
 * word as you scroll (dim → white, the last word lime), a short line under it, over thin lines
 * fanning out from the top like a curtain. Reduced motion: the headline shows filled.
 */
export function Mission() {
  const ref = useRef<HTMLHeadingElement>(null);
  const [filled, setFilled] = useState(0);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      if (reduce) return setFilled(WORDS.length);
      // From the headline entering the lower part of the screen to it reaching the upper third.
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const p = Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (vh * 0.55)));
      setFilled(Math.round(p * WORDS.length));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section
      aria-labelledby="mission-heading"
      className="relative bg-black py-28 text-white sm:py-40 lg:py-28"
    >
      {/* One soft olive glow across the boundary with the hero (toned down 2026-12-01: at full strength its centre drew a bright band right on the seam). */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-[180px] left-1/2 h-[420px] w-[80%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(ellipse,rgba(130,160,20,0.2),rgba(113,139,0,0.07)_50%,transparent_75%)] blur-3xl"
      />
      {/* Full-width continuation of the hero floor's olive band: starts on the same colour the hero
          ends with at the seam (rgba(113,139,0,0.05)) and fades out, so the sides connect. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[320px] bg-[linear-gradient(to_bottom,rgba(113,139,0,0.05),transparent)]"
      />
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <FanLines />
      </div>
      <div className="relative mx-auto max-w-[1000px] px-6 text-center">
        <h2
          id="mission-heading"
          ref={ref}
          aria-label={`${HEADLINE} ${ACCENT}`}
          className="text-[40px] leading-[1.08] font-medium tracking-[-0.03em] text-balance sm:text-[64px] lg:text-[76px]"
        >
          {WORDS.map((w, i) => {
            const on = i < filled;
            const accent = w === ACCENT;
            return (
              <span
                key={i}
                aria-hidden
                className={cn(
                  "transition-colors duration-300",
                  on ? (accent ? "text-[#c6e04a]" : "text-white") : "text-white/15",
                  accent && "block",
                )}
              >
                {w}
                {i < WORDS.length - 1 ? " " : ""}
              </span>
            );
          })}
        </h2>
        <p className="mx-auto mt-8 max-w-[34em] text-[15px] leading-relaxed text-white/55 sm:text-[16px]">
          FITR8 combines the precision of a calorie tracker with the intuition of a coach, so the
          right next step is always one tap away.
        </p>
      </div>
    </section>
  );
}

/** Thin lines fanning out from a point above the section, fading toward the middle and the bottom. */
function FanLines() {
  const W = 1600;
  const H = 700;
  const paths = Array.from({ length: LINES }, (_, i) => {
    const t = i / (LINES - 1) - 0.5;
    const top = W / 2 + t * 160;
    const bottom = W / 2 + t * W * 1.35;
    return `M${top} -40 C ${top} ${H * 0.35}, ${bottom} ${H * 0.45}, ${bottom} ${H}`;
  });
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMin slice"
      className="pointer-events-none absolute inset-0 size-full [mask-image:linear-gradient(to_bottom,transparent_0px,black_90px),radial-gradient(ellipse_75%_70%_at_50%_0%,black_25%,transparent_75%)] [mask-composite:intersect]"
    >
      <defs>
        <linearGradient id="fan" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c6e04a" stopOpacity="0.55" />
          <stop offset="0.6" stopColor="#718b00" stopOpacity="0.18" />
          <stop offset="1" stopColor="#718b00" stopOpacity="0" />
        </linearGradient>
      </defs>
      {paths.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="url(#fan)" strokeWidth="1" />
      ))}
    </svg>
  );
}
