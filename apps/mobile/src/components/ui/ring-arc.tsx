import { useEffect } from "react";
import Animated, { useAnimatedProps, useSharedValue, withTiming } from "react-native-reanimated";
import { Path } from "react-native-svg";
import { VALUE_MS } from "@/lib/motion";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * The arc from angle 0 (3 o'clock; the Svg is rotated -90° so it starts at 12) clockwise through
 * `f` of a full turn, as an SVG path. A full ring is two half arcs, so the round caps never overlap.
 */
export function arcPath(cx: number, cy: number, r: number, f: number): string {
  "worklet";
  // NaN would pass both checks below and reach the native parser, which crashes on Android.
  if (!(f > 0) || !Number.isFinite(r) || !Number.isFinite(cx) || !Number.isFinite(cy)) return "";
  if (f >= 0.9999) return `M ${cx + r} ${cy} A ${r} ${r} 0 1 1 ${cx - r} ${cy} A ${r} ${r} 0 1 1 ${cx + r} ${cy}`;
  const a = f * 2 * Math.PI;
  const x = cx + r * Math.cos(a);
  const y = cy + r * Math.sin(a);
  return `M ${cx + r} ${cy} A ${r} ${r} 0 ${a > Math.PI ? 1 : 0} 1 ${x.toFixed(3)} ${y.toFixed(3)}`;
}

/**
 * One progress arc of a ring (draw it inside an Svg rotated -90°). Glides to a new fraction when the
 * value changes (docs/DESIGN.md: rings animate value changes); jumps under Reduce Motion.
 * 2026-12-01 (user: the round end overlapped with a straight, square line): drawn as a real arc
 * path instead of a dashed circle. The dash trick left a sliver of the next dash (a flat, square
 * line) at the start on some renderers, and its round cap overlapped the start near 100 %.
 */
export function RingArc({
  centre,
  r,
  strokeWidth,
  fraction,
  color,
}: {
  centre: number;
  r: number;
  strokeWidth: number;
  /** 0..1; clamped. */
  fraction: number;
  color: string;
}) {
  const f = Math.min(1, Math.max(0, fraction));
  const value = useSharedValue(f);
  useEffect(() => {
    value.set(withTiming(f, { duration: VALUE_MS }));
  }, [f, value]);
  const props = useAnimatedProps(() => ({ d: arcPath(centre, centre, r, value.get()) }));
  return (
    <AnimatedPath
      fill="none"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      stroke={color}
      // A round cap still draws a dot at 0, so an empty arc is hidden instead.
      strokeOpacity={f > 0 ? 1 : 0}
      animatedProps={props}
    />
  );
}
