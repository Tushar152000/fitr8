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
  fluidField,
  fluidImpulse,
  fluidPath,
  fluidResize,
  fluidSeed,
  fluidStep,
  fluidTowards,
  type Fluid,
} from "@/lib/water-fluid";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * Water in the Home hydration card. 2026-12-04 (user: "the water must be like the wavespeed.ai
 * water simulator"): a real 2D liquid, a few hundred particles simulated every frame
 * (`lib/water-fluid.ts`, Clavet's viscoelastic fluid). It lies on whichever side gravity points to
 * (`deviceTilt`, the full angle, so upside down works), pours round as the phone turns, splashes
 * off the walls and throws droplets. The amount follows `level` (0..1 of the card): water pours in
 * from the top when it rises (a glass, or filling from empty on first show) and leaves from the
 * surface when it falls. A tap or shake (`slosh`) throws it up. Drawn as two outlines traced from
 * the particles: `back` a little fatter (a lighter rim along the surface), `front` on top.
 *
 * Runs only while focused and `active` (Home showing today); the frame loop sleeps once the water
 * has been still for a moment and wakes on a tap, shake, level change or a real change of tilt.
 * Reduce Motion: still water at the level, lying flat, no loop.
 */
/** Still this long (s) → the frame loop sleeps. */
const SLEEP_AFTER_S = 1.2;
/** A tilt change this big (degrees) wakes it. */
const WAKE_DEG = 1;
/** Outline thresholds (share of the field deep inside the water): front, and the fatter back rim. */
const FRONT_LEVEL = 0.45;
const BACK_LEVEL = 0.3;

/** −180..180 */
function wrapDeg(d: number) {
  "worklet";
  return ((((d + 180) % 360) + 360) % 360) - 180;
}

/** Gravity across the screen for a tilt angle (`useDeviceTilt`: 0 = down, + drops the right edge). */
function gravityOf(deg: number): [number, number] {
  "worklet";
  const a = ((Number.isFinite(deg) ? deg : 0) * Math.PI) / 180;
  return [-Math.sin(a), Math.cos(a)];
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
    const [gx, gy] = gravityOf(deg);
    // Mutated in place on the UI thread (hundreds of particles: no copies per frame); `tick` redraws.
    const f = fluid.get();
    if (!f.ready) return;
    const pouring = fluidTowards(f, fill.get(), gx, gy, 4);
    fluidStep(f, dt, gx, gy);
    fluidField(f);
    tick.set(tick.get() + 1);
    if (!pouring && f.calm > SLEEP_AFTER_S && !asleep.get()) {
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
      if (still) {
        fluidSeed(f, target, 0, 1);
        fluidField(f);
      }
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
          fluidSeed(f, target, 0, 1);
          fluidField(f);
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
    fluid.modify((f) => {
      "worklet";
      fluidSeed(f, 0, 0, 1);
      return f;
    });
    wake();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay]);

  // A tap or shake throws the water up (against gravity) and a little sideways.
  useEffect(() => {
    if (reduce || slosh === 0) return;
    const dir = slosh % 2 === 0 ? 1 : -1;
    const deg = deviceTilt ? deviceTilt.get() : 0;
    fluid.modify((f) => {
      "worklet";
      const [gx, gy] = gravityOf(deg);
      fluidImpulse(f, -gx * 650 + gy * dir * 260, -gy * 650 - gx * dir * 260);
      return f;
    });
    wake();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slosh, reduce]);

  // Water added: a small kick on top of the pour, so the surface reacts at once.
  useEffect(() => {
    if (reduce || bump === 0) return;
    const deg = deviceTilt ? deviceTilt.get() : 0;
    fluid.modify((f) => {
      "worklet";
      const [gx, gy] = gravityOf(deg);
      fluidImpulse(f, gx * 120, gy * 120);
      return f;
    });
    wake();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bump, reduce]);

  const frontProps = useAnimatedProps(() => {
    tick.get();
    return { d: fluidPath(fluid.get(), FRONT_LEVEL) };
  });
  const backProps = useAnimatedProps(() => {
    tick.get();
    return { d: fluidPath(fluid.get(), BACK_LEVEL) };
  });

  if (width <= 0) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} pointerEvents="none">
      <Svg width={width} height={height}>
        <AnimatedPath animatedProps={backProps} fill={back} fillRule="evenodd" />
        <AnimatedPath animatedProps={frontProps} fill={front} fillRule="evenodd" />
      </Svg>
    </View>
  );
}
