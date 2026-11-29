"use client";

import { useEffect, useRef } from "react";

/**
 * Scroll parallax for landing blocks (2026-11-30, user: "as it comes from the bottom … make it
 * parallax"): while the block travels from the bottom of the screen up to `END` of the way, it
 * rises from `distance` px below its place and fades in. Siblings with different distances arrive
 * at different speeds, which reads as depth. rAF-throttled, transform/opacity only; reduced
 * motion leaves it in place.
 */
const END = 0.55;

export function Rise({
  distance = 120,
  className,
  children,
}: {
  distance?: number;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const apply = () => {
      raf = 0;
      // Measure where it sits without our own shift, so the progress doesn't feed back on itself.
      const top = el.getBoundingClientRect().top - currentShift(el);
      const vh = window.innerHeight;
      const p = Math.min(1, Math.max(0, (vh - top) / (vh * (1 - END) + 1)));
      const eased = 1 - (1 - p) ** 3;
      const y = (1 - eased) * distance;
      el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
      el.style.opacity = String(Math.min(1, 0.15 + eased * 1.1));
      el.dataset.shift = String(y);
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
  }, [distance]);

  return (
    <div ref={ref} className={className} style={{ willChange: "transform, opacity" }}>
      {children}
    </div>
  );
}

const currentShift = (el: HTMLElement) => Number(el.dataset.shift ?? 0);

/**
 * Depth parallax: the element drifts at `speed` × its distance from the screen centre (negative =
 * against the scroll), so it seems further away than the page. Optional `scaleX` mode draws a line
 * in (0 → 1) as the element rises to the middle of the screen. Reduced motion: still.
 */
export function Drift({
  speed = 0.25,
  mode = "drift",
  className,
  children,
}: {
  speed?: number;
  mode?: "drift" | "draw";
  className?: string;
  children?: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      if (mode === "draw") {
        const p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.5)));
        el.style.transform = `scaleX(${(1 - (1 - p) ** 3).toFixed(3)})`;
        return;
      }
      const shift = Number(el.dataset.shift ?? 0);
      const centre = r.top - shift + r.height / 2 - vh / 2;
      const y = centre * speed;
      el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
      el.dataset.shift = String(y);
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
  }, [speed, mode]);

  return (
    <div
      ref={ref}
      className={className}
      style={{ willChange: "transform", transformOrigin: mode === "draw" ? "left" : undefined }}
    >
      {children}
    </div>
  );
}
