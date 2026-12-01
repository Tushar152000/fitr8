import { useIsFocused } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedProps,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { SLOSH_REST, stepSlosh, surfacePath, tiltEdge, type Slosh } from "@/lib/water-physics";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * Water filling a card from the bottom (Home hydration card). Redone 2026-12-01 (user: move like
 * real water in a container; the white line broke at full tilt): the surface is simulated every
 * frame (`lib/water-physics.ts`: tilt + a damped sloshing mode + a swell mode + ripples) and drawn
 * straight across the card, so it never shows an edge. The level springs to `level` (0..1 of
 * `height`), filling from empty on first render; `bump` (a counter) swells it when water is added;
 * `slosh` (a counter: a tap or a shake) rocks it; `deviceTilt` (degrees, raw from the
 * accelerometer) keeps it level with the ground, and quick moves make it slosh. Runs only while
 * the screen is focused. Reduce Motion: still, flat water at the level.
 */
export function WaterWave({
  width,
  height,
  level,
  bump,
  replay = 0,
  slosh = 0,
  deviceTilt,
  front,
  back,
}: {
  width: number;
  height: number;
  level: number;
  bump: number;
  /** Change it to fill again from empty. */
  replay?: number;
  /** Change it to make the water slosh (tap / shake). */
  slosh?: number;
  /** Degrees the water leans to stay level as the phone rolls (`useDeviceTilt`). */
  deviceTilt?: SharedValue<number>;
  /** Fill of the front water. */
  front: string;
  /** Fill of the back wave (shows only along the surface). */
  back: string;
}) {
  const reduce = useReducedMotion();
  const focused = useIsFocused();
  // Starts empty so the first render fills up to the level.
  const h = useSharedValue(reduce ? level * height : 0);
  const state = useSharedValue<Slosh>({ ...SLOSH_REST });
  // Bumped every frame so the paths redraw.
  const tick = useSharedValue(0);
  const w = useSharedValue(width);
  const ht = useSharedValue(height);

  useEffect(() => {
    w.set(width);
    ht.set(height);
  }, [width, height, w, ht]);

  useEffect(() => {
    h.set(reduce ? level * height : withSpring(level * height, { damping: 14, stiffness: 90 }));
  }, [level, height, reduce, h]);

  useEffect(() => {
    if (reduce || replay === 0) return;
    h.set(0);
    h.set(withSpring(level * height, { damping: 15, stiffness: 70 }));
    // Only on replay; the level effect above follows later changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay]);

  // A tap or shake pushes the water to one side; it rocks back and settles.
  useEffect(() => {
    if (reduce || slosh === 0) return;
    const dir = slosh % 2 === 0 ? 1 : -1;
    state.modify((s) => {
      "worklet";
      s.ev += dir * Math.min(260, w.get() * 1.4);
      s.mv -= 60;
      return s;
    });
  }, [slosh, reduce, state, w]);

  // Pouring water in dips the middle, then it swells back up.
  useEffect(() => {
    if (reduce || bump === 0) return;
    state.modify((s) => {
      "worklet";
      s.mv += 140;
      return s;
    });
  }, [bump, reduce, state]);

  const frame = useFrameCallback((info) => {
    const dt = (info.timeSincePreviousFrame ?? 16) / 1000;
    const width = w.get();
    if (width <= 0) return;
    const deg = deviceTilt ? deviceTilt.get() : 0;
    // How far an edge may rise or fall; past the card top/bottom the drawing clips it anyway.
    const limit = Math.min(ht.get() * 0.6, width * 0.5);
    state.modify((s) => {
      "worklet";
      stepSlosh(s, tiltEdge(deg, width), dt, limit);
      return s;
    });
    tick.set(tick.get() + 1);
  }, false);

  useEffect(() => {
    frame.setActive(!reduce && focused && width > 0);
  }, [frame, reduce, focused, width]);

  const frontProps = useAnimatedProps(() => {
    tick.get();
    return { d: surfacePath(state.get(), w.get(), ht.get(), h.get(), 0, true) };
  });
  const backProps = useAnimatedProps(() => {
    tick.get();
    return { d: surfacePath(state.get(), w.get(), ht.get(), h.get(), 1, true) };
  });
  const tideProps = useAnimatedProps(() => {
    tick.get();
    return { d: surfacePath(state.get(), w.get(), ht.get(), h.get(), 0, false) };
  });

  if (width <= 0) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height}>
        <AnimatedPath animatedProps={backProps} fill={back} />
        <AnimatedPath animatedProps={frontProps} fill={front} />
        <AnimatedPath
          animatedProps={tideProps}
          fill="none"
          stroke="rgba(255,255,255,0.75)"
          strokeWidth={1.6}
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}
