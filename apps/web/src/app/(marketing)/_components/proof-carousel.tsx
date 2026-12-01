"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export type Story = {
  quote: string;
  name: string;
  photo: string;
  /** CSS object-position for the photo crop (portrait slot and wide card). */
  focus?: string;
};

/** Slot geometry (px, stage at full size): the open card, then each step out. */
const CARD = { w: 640, h: 400 };
const SIDE = [
  { w: 104, h: 280 },
  { w: 66, h: 184 },
];
const GAP = 30;
/** The open card's quote column: 46% of its inner width (640 − 2 × 24 padding), fixed in px. */
const QUOTE_W = Math.round((CARD.w - 48) * 0.46);
/** The open card's photo (inner size minus the quote column and the 24 px gap); fixed in px. */
const PHOTO = { w: CARD.w - 48 - QUOTE_W - 24, h: CARD.h - 48 };
/** How far a trackpad has to swipe sideways (summed deltaX) to move one story, and the pause after. */
const SWIPE = 70;
const LOCK_MS = 480;

/** Centre x of the slot `k` steps out (k ≥ 1), from the stage centre. */
function slotX(k: number) {
  let x = CARD.w / 2;
  for (let i = 0; i < k; i++) x += GAP + (i === k - 1 ? SIDE[i]!.w / 2 : SIDE[i]!.w);
  return x;
}

/**
 * The member-stories carousel (new Figma, 2026-11-30): one open white card (quote + photo) with
 * smaller photo frames either side, two each way, joined by short bars like links of a chain.
 * Moves with a sideways trackpad swipe or mouse wheel with shift, a drag / touch swipe, the arrow
 * keys, or a click on a side frame. Loops. Reduced motion: no slide animation.
 */
export function ProofCarousel({ stories }: { stories: Story[] }) {
  const n = stories.length;
  const [index, setIndex] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const go = useCallback((step: number) => setIndex((i) => (i + step + n) % n), [n]);

  // Trackpad: sideways swipes step through the stories (vertical scrolling still scrolls the page).
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    let acc = 0;
    let lockedUntil = 0;
    const onWheel = (e: WheelEvent) => {
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
      if (Math.abs(dx) <= Math.abs(e.shiftKey ? 0 : e.deltaY)) return;
      e.preventDefault();
      const now = performance.now();
      if (now < lockedUntil) return;
      acc += dx;
      if (Math.abs(acc) >= SWIPE) {
        go(acc > 0 ? 1 : -1);
        acc = 0;
        lockedUntil = now + LOCK_MS;
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [go]);

  // Drag / touch swipe.
  const start = useRef<number | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    start.current = e.clientX;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (start.current === null) return;
    const dx = e.clientX - start.current;
    start.current = null;
    if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
  };

  const current = stories[index]!;
  return (
    <div className="relative">
      {/* Scales the fixed-size stage down on smaller screens. */}
      <div className="h-[230px] sm:h-[330px] lg:h-[420px]">
        <div
          ref={stage}
          role="region"
          aria-roledescription="carousel"
          aria-label="Member stories (swipe sideways or use the arrow keys)"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") go(1);
            if (e.key === "ArrowLeft") go(-1);
          }}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (start.current = null)}
          className="relative left-1/2 h-[420px] w-[1200px] origin-top -translate-x-1/2 scale-[0.52] touch-pan-y outline-none select-none focus-visible:ring-2 focus-visible:ring-white/40 sm:scale-[0.76] lg:scale-100"
        >
          {stories.map((s, i) => {
            // Signed distance from the open story, the short way round the loop.
            let off = i - index;
            if (off > n / 2) off -= n;
            if (off < -n / 2) off += n;
            const k = Math.abs(off);
            const open = k === 0;
            const hidden = k > SIDE.length;
            const size = open
              ? CARD
              : (SIDE[Math.min(k, SIDE.length) - 1] ?? SIDE[SIDE.length - 1]!);
            const x = open ? 0 : Math.sign(off) * (hidden ? slotX(SIDE.length) + 80 : slotX(k));
            return (
              <div
                key={s.name}
                aria-hidden={!open}
                onClick={() => !open && !hidden && go(off)}
                className={cn(
                  "absolute top-1/2 left-1/2 rounded-[22px] bg-white shadow-[0_30px_60px_-25px_rgba(0,0,0,0.8)] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                  open ? "z-10 p-6" : "cursor-pointer p-[9px] hover:brightness-110",
                  hidden && "pointer-events-none opacity-0",
                )}
                style={{
                  width: size.w,
                  height: size.h,
                  transform: `translate(calc(-50% + ${x}px), -50%)`,
                }}
              >
                {/* The link bar joining this frame to its neighbour toward the centre. */}
                {!open && !hidden && (
                  <span
                    aria-hidden
                    className="absolute top-1/2 h-2.5 -translate-y-1/2 bg-white"
                    style={{
                      width: GAP + 4,
                      [off < 0 ? "left" : "right"]: "100%",
                      [off < 0 ? "marginLeft" : "marginRight"]: -2,
                    }}
                  />
                )}
                <div className={cn("flex h-full", open ? "gap-6" : "gap-0")}>
                  {/* The quote column grows as the card opens, but the text inside keeps its final
                      width (`QUOTE_W`) and is only revealed, so it never re-wraps or "resizes"
                      mid-slide (user request 2026-12-01); never smaller than the frame, so no grey shows mid-slide. */}
                  <figure
                    className={cn(
                      "shrink-0 overflow-hidden transition-[width,opacity] duration-500",
                      open ? "opacity-100" : "w-0 opacity-0",
                    )}
                    style={open ? { width: QUOTE_W } : undefined}
                  >
                    <div
                      className="flex h-full flex-col justify-between"
                      style={{ width: QUOTE_W }}
                    >
                      <blockquote className="font-serif text-[22px] leading-[1.35] text-black italic">
                        &ldquo;{s.quote}&rdquo;
                      </blockquote>
                      <figcaption className="text-right text-[12px] text-black/55">
                        &ndash;{s.name}
                      </figcaption>
                    </div>
                  </figure>
                  {/* The frame is a window onto a photo of one fixed size (the open card's), centred,
                      so the picture never zooms or re-crops while frames grow and shrink mid-swipe
                      (user request 2026-12-01). */}
                  <div className="relative min-w-0 flex-1 overflow-hidden rounded-[14px] bg-neutral-200">
                    <div
                      className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
                      style={{
                        width: `max(${PHOTO.w}px, 100%)`,
                        height: `max(${PHOTO.h}px, 100%)`,
                      }}
                    >
                      <Image
                        src={s.photo}
                        alt={open ? `${s.name}` : ""}
                        fill
                        sizes="(min-width: 1024px) 330px, 200px"
                        className="object-cover"
                        style={{ objectPosition: s.focus ?? "50% 30%" }}
                        draggable={false}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Position dots (also buttons). */}
      <div className="mt-6 flex justify-center gap-2">
        {stories.map((s, i) => (
          <button
            key={s.name}
            type="button"
            aria-label={`Story ${i + 1} of ${n}: ${s.name}`}
            aria-current={i === index}
            onClick={() => setIndex(i)}
            className={cn(
              "h-1.5 rounded-full transition-all duration-300",
              i === index ? "w-6 bg-[#d4f54a]" : "w-1.5 bg-white/25 hover:bg-white/50",
            )}
          />
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        {current.name}: {current.quote}
      </p>
    </div>
  );
}
