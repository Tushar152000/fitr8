"use client";

import { useEffect, useRef } from "react";
import { onScrollFrame } from "@/lib/client/scroll-frame";

/**
 * The footer's scroll parallax (2026-11-30): as the footer comes into view its content slides down
 * from `lift` px above into place (as if uncovered from under the page) while the olive light at
 * its bottom brightens. Progress runs from the footer's top entering the screen to the page end,
 * so it always completes. Reduced motion: content in place, full light.
 */
export function FooterReveal({
  glow,
  children,
  lift = 90,
}: {
  glow: React.ReactNode;
  children: React.ReactNode;
  lift?: number;
}) {
  const root = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let eased = 1;
    // In the page's shared scroll frame (reads, then writes).
    return onScrollFrame({
      read: () => {
        const r = el.getBoundingClientRect();
        const vh = window.innerHeight;
        // 0 when the top edge reaches the bottom of the screen; 1 when the whole footer is in view
        // (or the page can't scroll further).
        const travel = Math.max(1, r.height);
        const p = Math.min(1, Math.max(0, (vh - r.top) / travel));
        eased = 1 - (1 - p) ** 3;
      },
      write: () => {
        if (content.current) {
          content.current.style.transform = `translate3d(0, ${((eased - 1) * lift).toFixed(1)}px, 0)`;
          content.current.style.opacity = String(0.2 + eased * 0.8);
        }
        if (light.current) light.current.style.opacity = String(0.35 + eased * 0.65);
      },
    });
  }, [lift]);

  return (
    <div ref={root} className="relative overflow-hidden">
      <div ref={light} aria-hidden className="pointer-events-none absolute inset-0">
        {glow}
      </div>
      <div ref={content} className="relative will-change-transform">
        {children}
      </div>
    </div>
  );
}
