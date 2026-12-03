"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { createPhoneStage } from "./phone-scene";

/**
 * The Three.js phone (`phone-scene.ts`) in a canvas. Loaded only in the browser by `HeroPhone`; it
 * fades in once the screen has its first frame. If WebGL fails to start it calls `onFail` and the
 * hero shows the CSS phone instead.
 */
export default function Phone3D({ reduced, onFail }: { reduced: boolean; onFail: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let stage: ReturnType<typeof createPhoneStage> | null = null;
    try {
      stage = createPhoneStage(el, {
        reduced,
        video: "/landing/hero-demo.mp4",
        poster: "/landing/hero-demo-poster.jpg",
        onReady: () => setReady(true),
      });
    } catch {
      onFail();
    }
    return () => stage?.dispose();
  }, [reduced, onFail]);

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label="FITR8 app demo on a phone: Home, Meals, Workout and the AI coach"
      className={cn(
        "pointer-events-none absolute inset-0 size-full transition-opacity duration-700",
        ready ? "opacity-100" : "opacity-0",
      )}
    />
  );
}
