"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";

/** A real screen recording of the app (dark mode, demo account): Home → Meals → Workout → Coach. */
const VIDEO = "/landing/hero-demo.mp4";
const POSTER = "/landing/hero-demo-poster.jpg";
/** How far down the page the scroll-driven turn plays out (px). */
const SCROLL_SPAN = 700;

/**
 * 2026-11-30 (user: "fit the app properly, a proper video"): the phone now plays a real screen
 * recording of the app (`public/landing/hero-demo.mp4`, H.264, muted, looping) under a status bar.
 *
 * The hero's phone as an app demo video (2026-11-30, user requests: "like mobile demo videos with
 * our app working", "more realistic", "move and rotate on scroll").
 * - A realistic phone: titanium-edged frame, side buttons, a thin bezel, dynamic island, glass glare.
 * - Inside it, the real app plays: each screen scrolls a little, a tap ripple lands, then it slides
 *   to the next (Home → Meals → Workout → Coach).
 * - Motion, from inside out: a slow cinematic camera move (`hero-camera` keyframes), a turn driven
 *   by page scroll (rotates, sinks and steps back as you scroll down), and a pointer parallax tilt.
 * Reduced motion: a still phone on the first screen.
 *
 * 2026-12-01 (user: "like a plain GIF, no video buttons"): the recording behaves like a GIF. No
 * controls, picture-in-picture, casting, fullscreen or tap target; it can't be focused and is
 * hidden from screen readers (the poster carries the description). The poster sits underneath and
 * the video only fades in once it is really playing, so where the browser won't autoplay (iOS
 * Low Power Mode, data saver) people see a still screen, never a play button.
 */
export function PhoneShowcase() {
  const reduced = useReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const tilt = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  // Autoplay can be refused (Low Power Mode); then the poster just stays.
  useEffect(() => {
    if (reduced) return;
    video.current?.play().catch(() => {});
  }, [reduced]);

  // Scroll: the phone turns away, tips and sinks as the page scrolls down (rAF-throttled).
  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const p = Math.min(1, Math.max(0, window.scrollY / SCROLL_SPAN));
      const el = scroller.current;
      if (!el) return;
      el.style.transform = `translateY(${p * 140}px) rotateY(${p * 38}deg) rotateZ(${p * -10}deg) rotateX(${p * 12}deg) scale(${1 - p * 0.12})`;
      el.style.opacity = String(1 - p * 0.35);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reduced]);

  // Pointer parallax: a gentle extra tilt toward the cursor.
  useEffect(() => {
    const el = stage.current;
    if (!el || reduced) return;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      tilt.current?.style.setProperty("--tilt-y", `${x * 14}deg`);
      tilt.current?.style.setProperty("--tilt-x", `${-y * 10}deg`);
    };
    const leave = () => {
      tilt.current?.style.setProperty("--tilt-y", "0deg");
      tilt.current?.style.setProperty("--tilt-x", "0deg");
    };
    window.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, [reduced]);

  return (
    <div ref={stage} className="relative mx-auto flex w-full justify-center [perspective:1400px]">
      {/* Soft olive light behind the phone. */}
      <div
        aria-hidden
        className="absolute top-1/2 left-1/2 size-[440px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(194,224,74,0.26),rgba(113,139,0,0.12)_45%,transparent_70%)] blur-2xl"
      />
      <div ref={scroller} className="will-change-transform [transform-style:preserve-3d]">
        <div
          ref={tilt}
          className="transition-transform duration-500 ease-out [transform-style:preserve-3d]"
          style={{ transform: "rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg))" }}
        >
          <div
            className={cn(
              "relative [transform-style:preserve-3d]",
              !reduced && "animate-[hero-camera_16s_ease-in-out_infinite]",
            )}
          >
            <Phone>
              <Image
                src={POSTER}
                alt="FITR8 app demo: Home, Meals, Workout and the AI coach"
                fill
                priority
                sizes="290px"
                className="object-cover object-top"
              />
              {!reduced && (
                <video
                  ref={video}
                  src={VIDEO}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="auto"
                  controls={false}
                  disablePictureInPicture
                  disableRemotePlayback
                  controlsList="nodownload nofullscreen noremoteplayback noplaybackrate"
                  x-webkit-airplay="deny"
                  tabIndex={-1}
                  aria-hidden
                  onPlaying={() => setPlaying(true)}
                  onContextMenu={(e) => e.preventDefault()}
                  className={cn(
                    "gif-video pointer-events-none absolute inset-0 size-full object-cover object-top transition-opacity duration-300 select-none",
                    playing ? "opacity-100" : "opacity-0",
                  )}
                />
              )}
            </Phone>
            {/* Its reflection on the floor. */}
            <div
              aria-hidden
              className="mx-auto mt-7 h-6 w-[70%] rounded-[50%] bg-[radial-gradient(ellipse,rgba(194,224,74,0.35),transparent_70%)] blur-md"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * A realistic phone: a titanium-edged frame (light catching the rim), side buttons, a thin black
 * bezel, rounded screen, dynamic island and a soft diagonal glass glare over the screen.
 */
function Phone({ children }: { children: React.ReactNode }) {
  return (
    // Sized from the screen height so it never crowds the nav or the bottom edge (2026-11-30):
    // ~2.2 × width tall plus the status bar and bezels, leaving room for the nav and margins.
    <div className="relative w-[clamp(200px,calc((100svh-340px)/2.2),284px)]">
      {/* Side buttons: action + volume on the left, power on the right. */}
      <span
        aria-hidden
        className="absolute top-[18%] -left-[3px] h-7 w-[4px] rounded-l-sm bg-gradient-to-b from-[#5a5a5e] to-[#2a2a2d]"
      />
      <span
        aria-hidden
        className="absolute top-[26%] -left-[3px] h-12 w-[4px] rounded-l-sm bg-gradient-to-b from-[#5a5a5e] to-[#2a2a2d]"
      />
      <span
        aria-hidden
        className="absolute top-[35%] -left-[3px] h-12 w-[4px] rounded-l-sm bg-gradient-to-b from-[#5a5a5e] to-[#2a2a2d]"
      />
      <span
        aria-hidden
        className="absolute top-[28%] -right-[3px] h-16 w-[4px] rounded-r-sm bg-gradient-to-b from-[#5a5a5e] to-[#2a2a2d]"
      />
      {/* Titanium frame. */}
      <div className="rounded-[50px] bg-[linear-gradient(145deg,#8a8a90_0%,#3a3a3e_18%,#1c1c1f_45%,#3d3d41_75%,#8f8f95_100%)] p-[3px] shadow-[0_50px_100px_-25px_rgba(0,0,0,0.95),0_0_60px_-10px_rgba(194,224,74,0.18)]">
        {/* Black bezel. */}
        <div className="rounded-[47px] bg-[#050505] p-[9px]">
          <div className="relative flex flex-col overflow-hidden rounded-[38px] bg-black">
            {/* Status bar: the recording starts below it, so the island never covers the app. */}
            <div className="flex h-[34px] shrink-0 items-center justify-between px-6 pt-1 text-[11px] font-semibold text-white">
              <span>9:41</span>
              <span className="flex items-center gap-1" aria-hidden>
                <span className="flex items-end gap-[1.5px]">
                  {[4, 6, 8, 10].map((h) => (
                    <span key={h} className="w-[2.5px] rounded-sm bg-white" style={{ height: h }} />
                  ))}
                </span>
                <span className="ml-1 h-[10px] w-[20px] rounded-[3px] border border-white/70 p-[1.5px]">
                  <span className="block h-full w-[75%] rounded-[1px] bg-white" />
                </span>
              </span>
            </div>
            <div className="relative aspect-[390/844]">{children}</div>
            {/* Dynamic island. */}
            <span
              aria-hidden
              className="absolute top-[11px] left-1/2 z-10 h-[24px] w-[82px] -translate-x-1/2 rounded-full bg-black"
            />
            {/* Glass glare. */}
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 z-10 bg-[linear-gradient(118deg,rgba(255,255,255,0.22)_0%,rgba(255,255,255,0.05)_26%,transparent_40%,transparent_72%,rgba(255,255,255,0.06)_100%)]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

const REDUCE = "(prefers-reduced-motion: reduce)";
/** The OS "reduce motion" setting, live (false while server rendering). */
function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (on) => {
      const mq = window.matchMedia(REDUCE);
      mq.addEventListener("change", on);
      return () => mq.removeEventListener("change", on);
    },
    () => window.matchMedia(REDUCE).matches,
    () => false,
  );
}
