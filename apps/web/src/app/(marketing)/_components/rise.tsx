"use client";

import { useEffect, useRef } from "react";
import { onScrollFrame } from "@/lib/client/scroll-frame";

/**
 * Scroll parallax for landing blocks (2026-11-30, user: "as it comes from the bottom … make it
 * parallax"): while the block travels from the bottom of the screen up to `END` of the way, it
 * rises from `distance` px below its place and fades in. Siblings with different distances arrive
 * at different speeds, which reads as depth. Runs in the page's shared scroll frame
 * (`onScrollFrame`: all reads, then all writes), transform/opacity only; reduced motion leaves it
 * in place.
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
    let eased = 1;
    return onScrollFrame({
      read: () => {
        // Measure where it sits without our own shift, so the progress doesn't feed back on itself.
        const top = el.getBoundingClientRect().top - currentShift(el);
        const vh = window.innerHeight;
        const p = Math.min(1, Math.max(0, (vh - top) / (vh * (1 - END) + 1)));
        eased = 1 - (1 - p) ** 3;
      },
      write: () => {
        const y = (1 - eased) * distance;
        el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
        el.style.opacity = String(Math.min(1, 0.15 + eased * 1.1));
        el.dataset.shift = String(y);
      },
    });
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
    let transform = "";
    let shift: number | null = null;
    return onScrollFrame({
      read: () => {
        const r = el.getBoundingClientRect();
        const vh = window.innerHeight;
        if (mode === "draw") {
          const p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.5)));
          transform = `scaleX(${(1 - (1 - p) ** 3).toFixed(3)})`;
          return;
        }
        const centre = r.top - currentShift(el) + r.height / 2 - vh / 2;
        shift = centre * speed;
        transform = `translate3d(0, ${shift.toFixed(1)}px, 0)`;
      },
      write: () => {
        el.style.transform = transform;
        if (shift !== null) el.dataset.shift = String(shift);
      },
    });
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
