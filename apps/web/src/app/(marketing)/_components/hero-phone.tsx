"use client";

import dynamic from "next/dynamic";
import { useCallback, useState, useSyncExternalStore } from "react";
import { PhoneShowcase } from "./phone-showcase";

/** Three.js is only downloaded in the browser, after the page has rendered. */
const Phone3D = dynamic(() => import("./phone-3d"), { ssr: false });

/**
 * The hero's phone (2026-12-03): a real 3D model (`phone-3d.tsx`, Three.js) where WebGL works;
 * otherwise the CSS phone (`PhoneShowcase`). The box keeps the CSS phone's footprint in the grid;
 * the canvas is larger than that (negative margins) so the phone has room to turn and sink without
 * being clipped, and it ignores the pointer so the QR card and badges beside it stay hoverable.
 *
 * `--pw` (the phone's width unit) differs by screen (2026-12-04, user: the phone was too big on a
 * phone): below lg it is capped by the screen's width as well as its height, and the canvas's empty
 * top and bottom are pulled in with negative margins, so the phone fits and the store badges show.
 */
export function HeroPhone() {
  const webgl = useSyncExternalStore(noop, hasWebGL, () => true);
  const reduced = useSyncExternalStore(onReduceChange, prefersReduced, () => false);
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);

  if (!webgl || failed) return <PhoneShowcase />;

  return (
    <div className="relative mx-auto my-[calc(-0.23*var(--pw))] h-[calc(var(--pw)*2.75)] w-[calc(var(--pw)*1.7)] max-w-full [--pw:clamp(160px,min(calc((100svh-360px)/2.6),calc((100vw-32px)/1.9)),240px)] lg:mx-[calc(-0.35*var(--pw))] lg:max-w-none lg:[--pw:clamp(210px,calc((100svh-300px)/2.2),310px)]">
      {/* Soft olive light behind the phone; flares up as the phone lands. */}
      <div
        aria-hidden
        className="absolute top-1/2 left-1/2 size-[440px] rounded-full bg-[radial-gradient(circle,rgba(194,224,74,0.26),rgba(113,139,0,0.12)_45%,transparent_70%)] blur-2xl motion-safe:animate-[hero-flare_1.8s_cubic-bezier(0.16,1,0.3,1)_both]"
        style={{ transform: "translate(-50%, -50%)" }}
      />
      {/* Its light on the floor. */}
      <div
        aria-hidden
        className="absolute bottom-[5%] left-1/2 h-6 w-[48%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(ellipse,rgba(194,224,74,0.35),transparent_70%)] blur-md"
      />
      <Phone3D reduced={reduced} onFail={fail} />
    </div>
  );
}

const noop = () => () => {};

let webglSupport: boolean | undefined;
function hasWebGL(): boolean {
  if (webglSupport === undefined) {
    try {
      const c = document.createElement("canvas");
      webglSupport = !!(c.getContext("webgl2") ?? c.getContext("webgl"));
    } catch {
      webglSupport = false;
    }
  }
  return webglSupport;
}

const REDUCE = "(prefers-reduced-motion: reduce)";
function onReduceChange(on: () => void) {
  const mq = window.matchMedia(REDUCE);
  mq.addEventListener("change", on);
  return () => mq.removeEventListener("change", on);
}
function prefersReduced() {
  return window.matchMedia(REDUCE).matches;
}
