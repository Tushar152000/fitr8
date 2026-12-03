"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
import { onScrollFrame, requestScrollFrame } from "@/lib/client/scroll-frame";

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
 * - Motion (reworked 2026-12-01, user: "cinematic, like an action movie; not so much of the top and
 *   bottom"): a one-time fly-in with a spin (`hero-enter`) and a flare of the glow behind it, then
 *   a slow camera circling the phone (`hero-orbit`, rotateY only) with light gliding over the glass
 *   (`hero-glint`); scrolling turns it side-on and sinks it, with a little lag so scrolling back
 *   glides it home, where a light sweeps in from the left; a gentle pointer tilt. No rotateZ and
 *   rotateX stays within a few degrees, so the phone is never seen from above or below.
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
  const sweep = useRef<HTMLSpanElement>(null);
  const [playing, setPlaying] = useState(false);
  /** Autoplay was refused (iOS Low Power Mode, data saver): drop the video, keep the poster. */
  const [refused, setRefused] = useState(false);
  /** The recording (~1.4 MB) is only added once the page has loaded and gone idle (2026-12-04). */
  const [wantVideo, setWantVideo] = useState(false);

  // The poster is the LCP image; the recording must not compete with it (it used to download in
  // full at load). Once the page has loaded (poster included) and the browser is idle, the video
  // is added. On Save-Data or a 2G/3G connection it never loads: the poster stays.
  useEffect(() => {
    if (reduced || slowConnection()) return;
    let idle = 0;
    const start = () => {
      idle = window.requestIdleCallback
        ? window.requestIdleCallback(() => setWantVideo(true), { timeout: 2000 })
        : window.setTimeout(() => setWantVideo(true), 300);
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      window.removeEventListener("load", start);
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, [reduced]);

  // Autoplay can be refused; then the video element is removed altogether, because some browsers
  // (iOS Safari, Android Chrome) still paint their own play button over a paused video even when it
  // is transparent (2026-12-02, user: "control buttons show in the video").
  useEffect(() => {
    if (reduced || !wantVideo) return;
    video.current?.play().catch(() => setRefused(true));
  }, [reduced, wantVideo]);

  // Scroll: the camera pulls back as the page scrolls down: the phone turns side-on, sinks and
  // steps back (rAF-throttled). Only rotateY (2026-12-01): tipping on X or rolling on Z showed
  // the top and bottom of the phone and looked crooked.
  // The phone follows with a little lag (eased toward the scroll position each frame), so scrolling
  // back up glides it home to its main pose instead of snapping; when it gets home after being
  // turned away, a band of light sweeps across the glass from the left (user request 2026-12-01).
  // Runs in the page's shared scroll frame (all reads, then all writes; `requestScrollFrame` keeps
  // it easing after the scroll stops).
  useEffect(() => {
    if (reduced) return;
    let current = Math.min(1, Math.max(0, window.scrollY / SCROLL_SPAN));
    let target = current;
    let wentAway = current > 0.3;
    let first = true;
    return onScrollFrame({
      read: () => {
        target = Math.min(1, Math.max(0, window.scrollY / SCROLL_SPAN));
      },
      write: () => {
        const el = scroller.current;
        if (!el) return;
        // The first run (on mount) places the phone where the page already is, without easing.
        if (!first) current += (target - current) * 0.09;
        first = false;
        if (Math.abs(target - current) < 0.001) current = target;
        const e = current * current * (3 - 2 * current); // smoothstep, like a camera move
        el.style.transform = `translateY(${e * 110}px) rotateY(${e * 32}deg) scale(${1 - e * 0.1})`;
        if (current > 0.3) wentAway = true;
        if (wentAway && current < 0.02) {
          wentAway = false;
          sweep.current?.animate(
            [
              { transform: "translateX(-130%) skewX(-18deg)", opacity: 0 },
              { opacity: 1, offset: 0.25 },
              { transform: "translateX(230%) skewX(-18deg)", opacity: 0 },
            ],
            { duration: 1300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
          );
        }
        if (current !== target) requestScrollFrame();
      },
    });
  }, [reduced]);

  // Pointer parallax: a gentle extra tilt toward the cursor.
  useEffect(() => {
    const el = stage.current;
    if (!el || reduced) return;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      tilt.current?.style.setProperty("--tilt-y", `${x * 8}deg`);
      tilt.current?.style.setProperty("--tilt-x", `${-y * 3}deg`);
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
      {/* Soft olive light behind the phone; flares up as the phone lands. */}
      <div
        aria-hidden
        className="absolute top-1/2 left-1/2 size-[440px] rounded-full bg-[radial-gradient(circle,rgba(194,224,74,0.26),rgba(113,139,0,0.12)_45%,transparent_70%)] blur-2xl motion-safe:animate-[hero-flare_1.8s_cubic-bezier(0.16,1,0.3,1)_both]"
        style={{ transform: "translate(-50%, -50%)" }}
      />
      <div ref={scroller} className="will-change-transform transform-3d">
        {/* Entrance: flies in once and settles at the rest pose (rotateY -12deg). */}
        <div className="transform-[rotateY(-12deg)] transform-3d motion-safe:animate-[hero-enter_1.8s_cubic-bezier(0.16,1,0.3,1)_both]">
          <div
            ref={tilt}
            className="transition-transform duration-500 ease-out transform-3d"
            style={{ transform: "rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg))" }}
          >
            <div
              className={cn(
                "relative transform-3d",
                !reduced && "animate-[hero-orbit_14s_ease-in-out_1.8s_infinite]",
              )}
            >
              <Phone>
                <Image
                  src={POSTER}
                  alt="FITR8 app demo: Home, Meals, Workout and the AI coach"
                  fill
                  preload
                  sizes="290px"
                  className="object-cover object-top"
                />
                {!reduced && !refused && wantVideo && (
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
                    onPause={() => setPlaying(false)}
                    onContextMenu={(e) => e.preventDefault()}
                    className={cn(
                      "gif-video pointer-events-none absolute inset-0 size-full object-cover object-top transition-opacity duration-300 select-none",
                      // `invisible` (not just transparent) also hides native play overlays.
                      playing ? "visible opacity-100" : "invisible opacity-0",
                    )}
                  />
                )}
                {/* Light catching the glass as the camera circles (synced to hero-orbit). */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 left-0 z-10 w-1/2 -translate-x-[130%] bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.16),transparent)] motion-safe:animate-[hero-glint_14s_ease-in-out_1.8s_infinite]"
                />
                {/* The sweep from the left when the phone glides home (played from the scroll effect). */}
                <span
                  ref={sweep}
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 left-0 z-10 w-2/3 bg-[linear-gradient(90deg,transparent,rgba(214,240,110,0.22)_45%,rgba(255,255,255,0.3)_50%,transparent)] opacity-0"
                />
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
    </div>
  );
}

/** How thick the phone is (px) and how many slices draw its metal edge. */
const DEPTH = 16;
const SLICES = 12;
const BUTTON = "absolute w-[4px] bg-linear-to-b from-[#6a6a70] to-[#2a2a2d]";

/**
 * A realistic phone: a titanium-edged frame (light catching the rim), side buttons, a thin black
 * bezel, rounded screen, dynamic island and a soft diagonal glass glare over the screen.
 *
 * 2026-12-01 (user: "make the mobile more 3D"): it is now a solid object, not a flat card. Behind
 * the face sit `SLICES` rounded metal slices across `DEPTH` px (the classic CSS way to give a
 * rounded shape thickness) and a back plate with the camera bump, so as the phone turns you see its
 * titanium edge, the buttons standing out of the side and the back. Needs every ancestor up to the
 * stage to keep `transform-style: preserve-3d` (no opacity/filter/overflow on them while visible).
 */
function Phone({ children }: { children: React.ReactNode }) {
  return (
    // Sized from the screen height so it never crowds the nav or the bottom edge (2026-11-30):
    // ~2.2 × width tall plus the status bar and bezels, leaving room for the nav and margins.
    // Corners and the island scale with the phone (2026-12-02, user: "phone is too rounded", "notch
    // covers the status bar"): fixed px looked bubbly and the island ran into the app header on
    // small screens. `--pw` is the phone width; the screen is `--pw` minus 24 px of frame + bezel.
    <div
      className="relative w-(--pw) transform-3d"
      style={
        {
          "--pw": "clamp(200px, calc((100svh - 340px) / 2.2), 284px)",
          "--pr": "calc(var(--pw) * 0.135)",
        } as React.CSSProperties
      }
    >
      {/* Back plate (frosted dark glass) with the camera bump, facing away. */}
      <div
        aria-hidden
        className="absolute inset-0 rounded-(--pr) bg-[linear-gradient(160deg,#2b2d22,#121310_55%,#20221a)] [backface-visibility:hidden]"
        style={{ transform: `translateZ(${-DEPTH}px) rotateY(180deg)` }}
      >
        <span className="absolute top-5 left-5 size-[34%] rounded-[30%] bg-[#0c0c0b] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]" />
      </div>
      {/* The metal edge: slices stacked through the phone's thickness. */}
      {Array.from({ length: SLICES }, (_, i) => (
        <div
          key={i}
          aria-hidden
          className="absolute inset-0 rounded-(--pr) bg-[linear-gradient(90deg,#a3a3aa_0%,#4a4a4f_10%,#26262a_50%,#4a4a4f_90%,#a3a3aa_100%)]"
          style={{ transform: `translateZ(${-((i + 1) * DEPTH) / (SLICES + 1)}px)` }}
        />
      ))}
      {/* Side buttons, standing out of the middle of the edge: action + volume left, power right. */}
      <div
        className="absolute inset-0 transform-3d"
        style={{ transform: `translateZ(${-DEPTH / 2}px)` }}
      >
        <span aria-hidden className={`${BUTTON} top-[18%] -left-[3px] h-7 rounded-l-sm`} />
        <span aria-hidden className={`${BUTTON} top-[26%] -left-[3px] h-12 rounded-l-sm`} />
        <span aria-hidden className={`${BUTTON} top-[35%] -left-[3px] h-12 rounded-l-sm`} />
        <span aria-hidden className={`${BUTTON} top-[28%] -right-[3px] h-16 rounded-r-sm`} />
      </div>
      {/* Front: titanium frame (a hair in front of the slices so they never flicker through). */}
      <div
        className="relative rounded-(--pr) bg-[linear-gradient(145deg,#8a8a90_0%,#3a3a3e_18%,#1c1c1f_45%,#3d3d41_75%,#8f8f95_100%)] p-[3px] shadow-[0_50px_100px_-25px_rgba(0,0,0,0.95),0_0_60px_-10px_rgba(194,224,74,0.18)]"
        style={{ transform: "translateZ(0.5px)" }}
      >
        {/* Black bezel. */}
        <div className="rounded-[calc(var(--pr)-3px)] bg-[#050505] p-[9px]">
          <div className="relative flex flex-col overflow-hidden rounded-[calc(var(--pr)-12px)] bg-black">
            {/* The screen: the recording carries its own status bar (dark time and battery on the
                app's background, like a real phone; 2026-12-01), the island sits over it. */}
            <div className="relative aspect-[390/844]">{children}</div>
            {/* Dynamic island, sized from the screen width so it stays inside the recording's
                47/390 status bar, level with the time, at every phone size. */}
            <span
              aria-hidden
              className="absolute top-[calc((var(--pw)-24px)*0.028)] left-1/2 z-10 h-[calc((var(--pw)-24px)*0.077)] w-[calc((var(--pw)-24px)*0.27)] -translate-x-1/2 rounded-full bg-black"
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

/** Save-Data on, or a 2G/3G connection (Network Information API; Chromium only, else false). */
function slowConnection(): boolean {
  const c = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;
  return Boolean(c?.saveData) || /(^|-)(2g|3g)$/.test(c?.effectiveType ?? "");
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
