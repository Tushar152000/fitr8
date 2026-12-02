"use client";

import Image from "next/image";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Wordmark } from "@/components/wordmark";
import { cn } from "@/lib/cn";

/**
 * The app's login slides on the website (2026-12-02, user: "use the app login images in the login
 * popup"): the same photos, screenshots and headlines as apps/mobile `components/login/welcome-slides.tsx`
 * (images in public/login, WebP copies of apps/mobile/assets/login). Drawn in the app's Figma frame
 * (390 wide; 680 tall here: photo, phone, headline and dots) and scaled to fit the box, width or
 * height first, like the app's `s`. Auto-advances every 3.5 s (not under reduced motion); the dots
 * pick a slide.
 */
const SLIDES = [
  {
    photo: "/login/slide1-photo.webp",
    photoH: 541,
    app: "/login/slide1-app.webp",
    appW: 190,
    title: "Know what you're actually eating.",
  },
  {
    photo: "/login/slide2-photo.webp",
    photoH: 542,
    app: "/login/slide2-app.webp",
    appW: 191,
    title: "See how far you've come.",
  },
  {
    photo: "/login/slide3-photo.webp",
    photoH: 543,
    app: "/login/slide3-app.webp",
    appW: 191,
    title: "Your goals deserve a smarter coach",
  },
] as const;

const FRAME_W = 390;
const FRAME_H = 680;
const AUTO_MS = 3500;

/** A Figma length scaled to the box (container query units; the box is `container-type: size`). */
const u = (n: number) => `calc(${n} * min(100cqw / ${FRAME_W}, 100cqh / ${FRAME_H}))`;

const reducedMotion = {
  subscribe(cb: () => void) {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    mq.addEventListener("change", cb);
    return () => mq.removeEventListener("change", cb);
  },
  get: () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
};

export function LoginShowcase({ className }: { className?: string }) {
  const [current, setCurrent] = useState(0);
  const reduce = useSyncExternalStore(reducedMotion.subscribe, reducedMotion.get, () => true);

  // Restarts after every change, so a picked slide stays a full beat.
  useEffect(() => {
    if (reduce) return;
    const t = setTimeout(() => setCurrent((i) => (i + 1) % SLIDES.length), AUTO_MS);
    return () => clearTimeout(t);
  }, [current, reduce]);

  return (
    <div
      className={cn("[container-type:size] relative overflow-hidden bg-white", className)}
      aria-roledescription="carousel"
      aria-label="What FITR8 does"
    >
      {SLIDES.map((slide, i) => {
        const on = i === current;
        return (
          <div
            key={slide.photo}
            aria-hidden={!on}
            className="absolute inset-0 transition-[opacity,transform] duration-500 ease-in-out motion-reduce:transition-none"
            style={{
              opacity: on ? 1 : 0,
              transform: on ? "none" : `translateX(${i < current ? -4 : 4}%)`,
            }}
          >
            <div className="absolute inset-x-0 top-0" style={{ height: u(slide.photoH) }}>
              <Image
                src={slide.photo}
                alt=""
                fill
                sizes="(min-width: 768px) 440px, 100vw"
                priority={i === 0}
                className="object-cover"
              />
              <div className="absolute inset-0 bg-[rgba(39,48,0,0.6)]" />
            </div>
            {/* The app in a rounded "phone"; the screenshot's status bar is cropped (top 3.4 %), as in the app. */}
            <div
              className="absolute overflow-hidden bg-[#f4f3f9] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.55)]"
              style={{
                top: u(173),
                left: `calc(50% - ${u(slide.appW / 2)})`,
                width: u(slide.appW),
                height: u(420),
                borderRadius: u(16),
              }}
            >
              <div
                className="absolute inset-x-0"
                style={{ top: u(-0.034 * 420), height: u(1.034 * 420) }}
              >
                <Image
                  src={slide.app}
                  alt={`FITR8 app: ${slide.title}`}
                  fill
                  sizes="220px"
                  priority={i === 0}
                />
              </div>
            </div>
            <p
              className="absolute inset-x-0 px-4 text-center font-medium text-[#151724]"
              style={{ top: u(622), fontSize: u(20), lineHeight: u(24) }}
            >
              {slide.title}
            </p>
          </div>
        );
      })}

      {/* Same place as the app: 105 down, centred, 185 wide. */}
      <div
        className="pointer-events-none absolute text-white"
        style={{ top: u(105), left: `calc(50% - ${u(92.5)})`, width: u(185) }}
      >
        <Wordmark className="h-auto w-full" />
      </div>

      <div className="absolute inset-x-0 flex justify-center" style={{ top: u(656), gap: u(6) }}>
        {SLIDES.map((slide, i) => (
          <button
            key={slide.photo}
            type="button"
            aria-label={`Show slide ${i + 1}: ${slide.title}`}
            aria-current={i === current}
            onClick={() => setCurrent(i)}
            className="rounded-full bg-[#718b00] transition-opacity"
            style={{ width: u(10), height: u(10), opacity: i === current ? 1 : 0.2 }}
          />
        ))}
      </div>
    </div>
  );
}
