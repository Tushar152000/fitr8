import { useIsFocused } from "expo-router";
import { Accelerometer } from "expo-sensors";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { useSharedValue, type SharedValue } from "react-native-reanimated";
import { listenAccelerometer } from "./accelerometer";

/**
 * Below this share of gravity in the screen plane (g) the phone is lying nearly flat and the
 * in-plane direction is just noise: keep the last angle instead of spinning the water.
 */
const FLAT_G = 0.3;

/**
 * Which way gravity points across the screen, as degrees from "straight down" (−180..180): 0
 * upright, ±90 on its side, 180 upside down (2026-12-04, user: the water must fall like water in a
 * real container, also upside down; before this it leaned at most 28° and stuck to the top when the
 * phone was turned over). Positive = gravity swings toward the screen's left, which drops the right
 * edge of the water. Reads the accelerometer at ~30 Hz only while the screen is focused and the app
 * is active; raw (not sprung), so quick moves make the water slosh through `WaterWave`'s physics.
 * 0 when disabled (Reduce Motion) or without an accelerometer.
 *
 * Axes: expo-sensors passes Android's raw values (upright: y ≈ +1) and iOS's (upright: y ≈ −1,
 * every axis the other sign), so iOS readings are flipped to the Android convention first.
 */
export function useDeviceTilt(enabled = true): SharedValue<number> {
  const tilt = useSharedValue(0);
  const focused = useIsFocused();

  useEffect(() => {
    // No accelerometer on the web preview: `addListener` throws there ("_nativeModule.addListener
    // is not a function", 2026-12-02), so the water just stays level.
    if (!enabled || !focused || Platform.OS === "web") {
      tilt.set(0);
      return;
    }
    let stopReading: (() => void) | null = null;
    let live = true;
    /** Only true once the sensor said it exists; coming back to the app never starts it before that. */
    let available = false;
    const start = () => {
      if (stopReading || !available || !live) return;
      try {
        // Shared with useShake (one sensor, one rate: the fastest asked for).
        stopReading = listenAccelerometer(33, ({ x, y, z }) => {
          const flip = Platform.OS === "ios" ? -1 : 1;
          const gx = x * flip;
          const gy = y * flip;
          void z;
          // Lying flat: no meaningful direction across the screen, keep the last one.
          if (Math.hypot(gx, gy) < FLAT_G) return;
          tilt.set((-Math.atan2(gx, gy) * 180) / Math.PI);
        });
      } catch {
        stopReading = null; // No sensor after all: keep the water level.
      }
    };
    const stop = () => {
      stopReading?.();
      stopReading = null;
      tilt.set(0);
    };
    void Accelerometer.isAvailableAsync()
      .then((ok) => {
        available = ok;
        if (AppState.currentState === "active") start();
      })
      .catch(() => {});
    const app = AppState.addEventListener("change", (s) => (s === "active" ? start() : stop()));
    return () => {
      live = false;
      app.remove();
      stop();
    };
  }, [enabled, focused, tilt]);

  return tilt;
}
