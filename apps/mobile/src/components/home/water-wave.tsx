import { useIsFocused } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedProps,
  useAnimatedReaction,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { bodyPath, SLOSH_REST, stepSlosh, tiltEdge, type Slosh } from "@/lib/water-physics";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * Water filling a card from the bottom (Home hydration card). Redone 2026-12-01 (user: move like
 * real water in a container; the white line broke at full tilt): the surface is simulated every
 * frame (`lib/water-physics.ts`: tilt + a damped sloshing mode + a swell mode + ripples) and drawn
 * straight across the card, so it never shows an edge. The level springs to `level` (0..1 of
 * `height`), filling from empty on first render; `bump` (a counter) swells it when water is added;
 * `slosh` (a counter: a tap or a shake) rocks it; `deviceTilt` (degrees, raw from the
 * accelerometer) keeps it level with the ground, and quick moves make it slosh. Runs only while
 * the screen is focused. Reduce Motion: still, flat water at the level. No white line on the
 * surface any more (2026-12-02, user: "remove the white wave"): the two water layers alone.
 * 2026-12-04 (perf audit): the frame loop sleeps once the water has settled for a moment (the
 * level spring still draws), wakes on a tap, shake, glass, refill or a real change of tilt, and
 * doesn't run at all while `active` is false (Home showing another day).
 * 2026-12-04 (user: "water doesn't go upside down when the phone is upside down, make it complete
 * like a container"): the card is a closed box. `deviceTilt` is the full gravity angle (360°); the
 * drawn body turns toward it (`angle`, smoothed so a quick flip pours across rather than snapping)
 * and always rests on the side that's down, holding the same amount of water at any angle
 * (`bodyPath`). What the turn hasn't caught up with yet tilts the surface and feeds the slosh.
 */
/** How fast (1/s) the water's body turns toward gravity. */
const TURN_RATE = 5;
/** The surface may lean at most this far (degrees) while the body catches up. */
const MAX_LAG_DEG = 55;
/** −180..180 */
function wrapDeg(d: number) {
  "worklet";
  return ((((d + 180) % 360) + 360) % 360) - 180;
}
/** Settled this long (s) → the frame loop sleeps. */
const SLEEP_AFTER_S = 1.5;
/** A roll change this big (degrees) wakes it. */
const WAKE_DEG = 1;
/** Wake the frame loop (a tap, shake, glass, refill or tilt) when it's allowed to run. */
function wakeLoop(
  frame: { setActive: (on: boolean) => void },
  asleep: SharedValue<boolean>,
  quiet: SharedValue<number>,
  allowed: SharedValue<boolean>,
) {
  asleep.set(false);
  quiet.set(0);
  if (allowed.get()) frame.setActive(true);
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
  /** False while the card isn't on screen (Home showing another day): no frame loop. */
  active?: boolean;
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

  // The frame loop: runs while the water moves, sleeps once it has settled (see SLEEP_AFTER_S).
  const quiet = useSharedValue(0);
  // The angle the water's body is drawn at (degrees, follows deviceTilt with some inertia).
  const angle = useSharedValue(0);
  const asleep = useSharedValue(false);
  const restDeg = useSharedValue(0);
  const running = !reduce && focused && active && width > 0;
  // Whether the loop may run at all (focused, on screen, motion allowed), for wake-ups.
  const allowed = useSharedValue(running);
  const frame = useFrameCallback((info) => {
    const dt = (info.timeSincePreviousFrame ?? 16) / 1000;
    const width = w.get();
    if (width <= 0) return;
    const deg = deviceTilt ? deviceTilt.get() : 0;
    // The body turns toward gravity the short way round; the rest of the way is surface tilt.
    const behind = wrapDeg(deg - angle.get());
    angle.set(wrapDeg(angle.get() + behind * Math.min(1, dt * TURN_RATE)));
    const lag = Math.max(-MAX_LAG_DEG, Math.min(MAX_LAG_DEG, wrapDeg(deg - angle.get())));
    // The surface spans the card's diagonal at any angle (see bodyPath).
    const span = Math.hypot(width, ht.get()) + 16;
    // How far an edge may rise or fall; past the card the drawing is clipped anyway.
    const limit = Math.min(ht.get(), width) * 0.5;
    const target = tiltEdge(lag, span);
    state.modify((s) => {
      "worklet";
      stepSlosh(s, target, dt, limit);
      return s;
    });
    tick.set(tick.get() + 1);
    const s = state.get();
    const calm =
      Math.abs(s.ev) < 1 &&
      Math.abs(s.mv) < 1 &&
      Math.abs(s.e - s.t) < 0.5 &&
      Math.abs(s.m) < 0.5 &&
      Math.abs(target - s.t) < 0.5 &&
      Math.abs(behind) < 0.5;
    quiet.set(calm ? quiet.get() + dt : 0);
    if (quiet.get() > SLEEP_AFTER_S && !asleep.get()) {
      restDeg.set(deg);
      asleep.set(true); // the reaction below stops the loop
    }
  }, false);

  // Still asleep when this lands (a tap may have woken it meanwhile).
  const sleep = () => {
    if (asleep.get()) frame.setActive(false);
  };
  const wake = () => wakeLoop(frame, asleep, quiet, allowed);

  // Settled: stop the loop (from the JS side; the frame worklet only flags it).
  useAnimatedReaction(
    () => asleep.get(),
    (now, before) => {
      if (now && !before) scheduleOnRN(sleep);
    },
  );

  useEffect(() => {
    allowed.set(running);
    asleep.set(false);
    quiet.set(0);
    frame.setActive(running);
  }, [frame, running, allowed, asleep, quiet]);

  // Asleep: a real change of roll (not sensor noise) wakes the water.
  useAnimatedReaction(
    () => (deviceTilt ? deviceTilt.get() : 0),
    (deg) => {
      if (asleep.get() && Math.abs(wrapDeg(deg - restDeg.get())) > WAKE_DEG) {
        asleep.set(false);
        quiet.set(0);
        scheduleOnRN(wake);
      }
    },
  );

  useEffect(() => {
    if (reduce || replay === 0) return;
    wakeLoop(frame, asleep, quiet, allowed);
    h.set(0);
    h.set(withSpring(level * height, { damping: 15, stiffness: 70 }));
    // Only on replay; the level effect above follows later changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay]);

  // A tap or shake pushes the water to one side; it rocks back and settles.
  useEffect(() => {
    if (reduce || slosh === 0) return;
    const dir = slosh % 2 === 0 ? 1 : -1;
    wakeLoop(frame, asleep, quiet, allowed);
    state.modify((s) => {
      "worklet";
      s.ev += dir * Math.min(260, w.get() * 1.4);
      s.mv -= 60;
      return s;
    });
  }, [slosh, reduce, state, w, frame, asleep, quiet, allowed]);

  // Pouring water in dips the middle, then it swells back up.
  useEffect(() => {
    if (reduce || bump === 0) return;
    wakeLoop(frame, asleep, quiet, allowed);
    state.modify((s) => {
      "worklet";
      s.mv += 140;
      return s;
    });
  }, [bump, reduce, state, frame, asleep, quiet, allowed]);

  const frontProps = useAnimatedProps(() => {
    tick.get();
    const height = ht.get();
    return { d: bodyPath(state.get(), w.get(), height, height > 0 ? h.get() / height : 0, angle.get(), 0) };
  });
  const backProps = useAnimatedProps(() => {
    tick.get();
    const height = ht.get();
    return { d: bodyPath(state.get(), w.get(), height, height > 0 ? h.get() / height : 0, angle.get(), 1) };
  });

  if (width <= 0) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} pointerEvents="none">
      <Svg width={width} height={height}>
        <AnimatedPath animatedProps={backProps} fill={back} />
        <AnimatedPath animatedProps={frontProps} fill={front} />
      </Svg>
    </View>
  );
}
