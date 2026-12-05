import { useIsFocused } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedProps,
  useAnimatedReaction,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import {
  fluidCreate,
  fluidImpulse,
  fluidRender,
  fluidResize,
  fluidSeed,
  fluidStep,
  type Fluid,
} from "@/lib/water-fluid";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * Water in the Home hydration card. 2026-12-05 (user: "fix water hydration physics and particle
 * is not so real"): one continuous body of water with a smooth surface (`lib/water-fluid.ts`:
 * an exact-volume body that turns toward gravity plus shallow-water waves on its surface, fixed
 * timestep). It lies on whichever side gravity points to (`deviceTilt`, the full angle, so upside
 * down works), swings round as the phone turns and sloshes with a real period. The amount follows
 * `level` (0..1 of the card): it rises smoothly with a jet pouring in (also when it fills from
 * empty on first show) and falls smoothly when a glass is taken off. A tap or shake (`slosh`)
 * throws it toward a wall. Drawn as: `back` (the surface lifted a few px: a lighter rim), `front`
 * (the water), a thin shine line just under the surface, and the pour jet.
 *
 * Runs only while focused and `active` (Home showing today); the frame loop sleeps once the water
 * has been still for a moment and wakes on a tap, shake, level change or a real change of tilt.
 * Reduce Motion: still water at the level, lying flat, no loop.
 */
/** Still this long (s) → the frame loop sleeps. */
const SLEEP_AFTER_S = 1.2;
/** A tilt change this big (degrees) wakes it. */
const WAKE_DEG = 1;
/** The highlight line under the surface. */
const SHINE = "#ffffff";
const SHINE_OPACITY = 0.3;

/** −180..180 */
function wrapDeg(d: number) {
  "worklet";
  return ((((d + 180) % 360) + 360) % 360) - 180;
}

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
  active = true,
}: {
  width: number;
  height: number;
  level: number;
  /** Water was added (a counter); the pour comes from the level change itself. */
  bump: number;
  /** Change it to fill again from empty. */
  replay?: number;
  /** Change it to make the water splash (tap / shake). */
  slosh?: number;
  /** Which way gravity points across the screen, degrees (`useDeviceTilt`). */
  deviceTilt?: SharedValue<number>;
  /** Fill of the water. */
  front: string;
  /** Fill of the rim along the surface. */
  back: string;
  /** False while the card isn't on screen (Home showing another day): no frame loop. */
  active?: boolean;
}) {
  const reduce = useReducedMotion();
  const focused = useIsFocused();
  const fluid = useSharedValue<Fluid>(fluidCreate());
  const fill = useSharedValue(Math.max(0, Math.min(1, level)));
  // Bumped whenever the outline should be redrawn.
  const tick = useSharedValue(0);
  const asleep = useSharedValue(false);
  const restDeg = useSharedValue(0);
  const running = !reduce && focused && active && width > 0 && height > 0;
  const allowed = useSharedValue(running);

  const frame = useFrameCallback((info) => {
    const dt = (info.timeSincePreviousFrame ?? 16) / 1000;
    const deg = deviceTilt ? deviceTilt.get() : 0;
    // Mutated in place on the UI thread (no copies per frame); `tick` redraws.
    const f = fluid.get();
    if (!f.ready) return;
    f.target = fill.get();
    fluidStep(f, dt, deg);
    fluidRender(f);
    tick.set(tick.get() + 1);
    if (f.calm > SLEEP_AFTER_S && !asleep.get()) {
      restDeg.set(deg);
      asleep.set(true); // the reaction below stops the loop
    }
  }, false);

  const wake = () => {
    asleep.set(false);
    if (allowed.get()) frame.setActive(true);
  };
  // Still asleep when this lands (a tap may have woken it meanwhile).
  const sleep = () => {
    if (asleep.get()) frame.setActive(false);
  };
  useAnimatedReaction(
    () => asleep.get(),
    (now, before) => {
      if (now && !before) scheduleOnRN(sleep);
    },
  );

  // Size: (re)build the fluid. Reduce Motion fills it at once and draws it still.
  useEffect(() => {
    if (!(width > 0) || !(height > 0)) return;
    const still = reduce;
    const target = Math.max(0, Math.min(1, level));
    fluid.modify((f) => {
      "worklet";
      fluidResize(f, width, height);
      if (still) fluidSeed(f, target, 0);
      fluidRender(f);
      return f;
    });
    tick.set(tick.get() + 1);
    // Only the size and Reduce Motion rebuild; level changes pour (below).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, reduce]);

  // Level: pour in or drain (or, with Reduce Motion, just redraw at the new level).
  useEffect(() => {
    const target = Math.max(0, Math.min(1, level));
    fill.set(target);
    if (reduce) {
      fluid.modify((f) => {
        "worklet";
        if (f.ready) {
          fluidSeed(f, target, 0);
          fluidRender(f);
        }
        return f;
      });
      tick.set(tick.get() + 1);
      return;
    }
    wake();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, reduce]);

  useEffect(() => {
    allowed.set(running);
    asleep.set(false);
    frame.setActive(running);
  }, [frame, running, allowed, asleep]);

  // Asleep: a real change of tilt (not sensor noise) wakes the water.
  useAnimatedReaction(
    () => (deviceTilt ? deviceTilt.get() : 0),
    (deg) => {
      if (asleep.get() && Math.abs(wrapDeg(deg - restDeg.get())) > WAKE_DEG) {
        asleep.set(false);
        scheduleOnRN(wake);
      }
    },
  );

  // Fill again from empty.
  useEffect(() => {
    if (reduce || replay === 0) return;
    const deg = deviceTilt ? deviceTilt.get() : 0;
    fluid.modify((f) => {
      "worklet";
      fluidSeed(f, 0, deg);
      return f;
    });
    wake();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay]);

  // A tap or shake throws the water toward one wall (alternating) and heaves the middle up.
  useEffect(() => {
    if (reduce || slosh === 0) return;
    const dir = slosh % 2 === 0 ? 1 : -1;
    const side = Math.min(width, height);
    fluid.modify((f) => {
      "worklet";
      fluidImpulse(f, dir * side * 0.09, side * 0.05);
      return f;
    });
    wake();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slosh, reduce]);

  // Water added: the surface heaves a little at once, on top of the jet's ripples.
  useEffect(() => {
    if (reduce || bump === 0) return;
    const side = Math.min(width, height);
    fluid.modify((f) => {
      "worklet";
      fluidImpulse(f, 0, side * 0.03);
      return f;
    });
    wake();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bump, reduce]);

  const frontProps = useAnimatedProps(() => {
    tick.get();
    return { d: fluid.get().front };
  });
  const backProps = useAnimatedProps(() => {
    tick.get();
    return { d: fluid.get().rim };
  });
  const shineProps = useAnimatedProps(() => {
    tick.get();
    return { d: fluid.get().shine };
  });
  const jetProps = useAnimatedProps(() => {
    tick.get();
    return { d: fluid.get().jet };
  });

  if (width <= 0) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} pointerEvents="none">
      <Svg width={width} height={height}>
        <AnimatedPath animatedProps={backProps} fill={back} />
        <AnimatedPath animatedProps={frontProps} fill={front} />
        <AnimatedPath animatedProps={jetProps} fill={front} />
        <AnimatedPath
          animatedProps={shineProps}
          fill="none"
          stroke={SHINE}
          strokeOpacity={SHINE_OPACITY}
          strokeWidth={1.25}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}
