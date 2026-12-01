"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

const LIME = "#d4f54a";
/** Ring geometry (viewBox 100): radius and circumference. */
const R = 40;
const C = 2 * Math.PI * R;
/** Reps that fill the ring. */
const FULL = 10;

/**
 * The 404/500 code (2026-12-02). Each "0" is a progress ring you can tap: a rep fills it a bit
 * more; ten fill it. With `plate` (the 404, user image), the "0" is a fruit plate that spins once
 * per tap ("bites"). The digits never follow the cursor (user: "remove the cursor that moves the
 * 4 0 4"); only a soft round lime light glides after it over the page (`CursorGlow`, user: "need
 * that round bg which moves with the cursor").
 */
export function StatusArt({ code, plate }: { code: string; plate?: string }) {
  const [reps, setReps] = useState(0);

  const fill = Math.min(1, 0.55 + (reps / FULL) * 0.45);
  const done = reps >= FULL;

  return (
    <>
      <CursorGlow />
      <div className="flex items-center justify-center gap-[0.08em] text-[clamp(112px,30vw,248px)] leading-none font-semibold tracking-[-0.06em] select-none">
        {code.split("").map((ch, i) => {
          if (ch === "0" && plate)
            return (
              <button
                key={i}
                type="button"
                onClick={() => setReps((n) => n + 1)}
                aria-label={done ? `${reps} bites. Plate cleared` : `Tap the plate. ${reps} so far`}
                className="relative mx-[0.06em] inline-block size-[0.8em] shrink-0 cursor-pointer rounded-full outline-offset-8 focus-visible:outline-2 focus-visible:outline-[#d4f54a]"
              >
                {/* A full spin per tap (eased; instant under Reduced Motion). */}
                <span
                  className="absolute inset-0 block transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                  style={{ transform: `rotate(${reps * 360}deg)`, transformOrigin: "50% 50%" }}
                >
                  <span className="absolute inset-0 block">
                    {/* The plate's circle fills the button; skewers stick out past it. */}
                    <Image
                      src={plate}
                      alt=""
                      width={669}
                      height={720}
                      priority
                      sizes="260px"
                      draggable={false}
                      className="absolute top-[-0.129em] left-[-0.004em] h-[0.921em] w-[0.856em] max-w-none drop-shadow-[0_24px_40px_rgba(0,0,0,0.6)]"
                    />
                  </span>
                </span>
              </button>
            );
          return ch === "0" ? (
            <button
              key={i}
              type="button"
              onClick={() => setReps((n) => n + 1)}
              aria-label={done ? `${reps} reps. Ring full` : `Tap for a rep. ${reps} so far`}
              className="relative inline-grid size-[0.74em] cursor-pointer place-items-center rounded-full outline-offset-8 transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-[#d4f54a] active:scale-[0.94]"
            >
              <svg viewBox="0 0 100 100" className="absolute inset-0 size-full overflow-visible">
                <circle
                  cx="50"
                  cy="50"
                  r={R}
                  fill="none"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="13"
                />
                {/* Arc that ends at angle 0 (3 o'clock), turned so it starts at 12. */}
                <g style={{ transform: "rotate(-90deg)", transformOrigin: "50px 50px" }}>
                  <circle
                    cx="50"
                    cy="50"
                    r={R}
                    fill="none"
                    stroke={done ? LIME : `url(#status-ring-${i})`}
                    strokeWidth="13"
                    strokeLinecap="round"
                    strokeDasharray={`${(fill * C).toFixed(1)} ${C.toFixed(1)}`}
                    transform={`rotate(${(-fill * 360).toFixed(1)} 50 50)`}
                    style={{
                      transition:
                        "stroke-dasharray 400ms cubic-bezier(0.22,1,0.36,1), transform 400ms cubic-bezier(0.22,1,0.36,1)",
                    }}
                  />
                  {/* The "eye": a dot riding the arc's end. */}
                  <circle cx={50 + R} cy="50" r="4" fill="#0c0c0c" />
                </g>
                <defs>
                  <linearGradient id={`status-ring-${i}`} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor={LIME} />
                    <stop offset="100%" stopColor="#718b00" />
                  </linearGradient>
                </defs>
              </svg>
              <span
                aria-hidden
                className="text-[0.13em] font-semibold tracking-normal tabular-nums transition-colors"
                style={{ color: reps ? LIME : "rgba(255,255,255,0.35)" }}
              >
                {reps || ""}
              </span>
            </button>
          ) : (
            <span key={i} aria-hidden className="text-white">
              {ch}
            </span>
          );
        })}
      </div>

      <p aria-live="polite" className="mt-5 h-5 text-[14px] text-white/45">
        {plate
          ? reps === 0
            ? "psst… tap the plate"
            : done
              ? `${reps} bites. Balanced plate. Now let's get you home.`
              : `${reps} ${reps === 1 ? "bite" : "bites"}`
          : reps === 0
            ? "psst… tap the 0"
            : done
              ? `${reps} reps. Strong. Now let's get you home.`
              : `${reps} ${reps === 1 ? "rep" : "reps"}`}
      </p>
    </>
  );
}

/**
 * A round lime light that eases after the pointer (or a finger) across the whole section, behind
 * the content. Positioned against the section (`StatusPage`'s `relative isolate`); one rAF loop
 * that sleeps once it has caught up. Hidden under Reduced Motion and until the first move.
 */
function CursorGlow() {
  const glow = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = glow.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let tx = 0;
    let ty = 0;
    let x = 0;
    let y = 0;
    let seen = false;
    const tick = () => {
      raf = 0;
      x += (tx - x) * 0.14;
      y += (ty - y) * 0.14;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      if (Math.abs(tx - x) > 0.3 || Math.abs(ty - y) > 0.3) raf = requestAnimationFrame(tick);
    };
    const move = (e: PointerEvent) => {
      const box = el.parentElement!.getBoundingClientRect();
      tx = e.clientX - box.left;
      ty = e.clientY - box.top;
      if (!seen) {
        seen = true;
        x = tx;
        y = ty;
        el.style.opacity = "1";
      }
      if (!raf) raf = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", move);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div
        ref={glow}
        className="absolute top-0 left-0 opacity-0 transition-opacity duration-500 will-change-transform"
      >
        <div className="size-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(212,245,74,0.16),rgba(113,139,0,0.08)_40%,transparent_66%)]" />
      </div>
    </div>
  );
}
