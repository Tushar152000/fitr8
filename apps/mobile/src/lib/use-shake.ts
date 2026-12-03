import { useIsFocused } from "expo-router";
import { Accelerometer } from "expo-sensors";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { listenAccelerometer } from "./accelerometer";

/** A jolt this far from resting gravity (in g) counts as a shake. */
const THRESHOLD = 1.1;
/** At most one shake per this many ms. */
const COOLDOWN_MS = 900;

/**
 * Calls `onShake` when the phone is shaken (2026-11-28: shake to make the hydration water move).
 * Listens to the accelerometer only while the screen is focused and the app is in the foreground,
 * at 10 Hz or faster (shared sensor); no permission needed. Does nothing where there's no accelerometer (web preview,
 * simulator) or when `enabled` is false (Reduce Motion).
 */
export function useShake(onShake: () => void, enabled = true) {
  const focused = useIsFocused();
  const latest = useRef(onShake);
  useEffect(() => {
    latest.current = onShake;
  });

  useEffect(() => {
    if (!enabled || !focused) return;
    let stopReading: (() => void) | null = null;
    let last = 0;
    let live = true;

    const start = () => {
      if (stopReading || !live) return;
      // Shared with useDeviceTilt: the sensor runs at the faster of the two rates.
      try {
        stopReading = listenAccelerometer(100, ({ x, y, z }) => {
          const jolt = Math.abs(Math.sqrt(x * x + y * y + z * z) - 1);
          const now = Date.now();
          if (jolt > THRESHOLD && now - last > COOLDOWN_MS) {
            last = now;
            latest.current();
          }
        });
      } catch {
        stopReading = null;
      }
    };
    const stop = () => {
      stopReading?.();
      stopReading = null;
    };

    void Accelerometer.isAvailableAsync()
      .then((ok) => {
        if (ok && live && AppState.currentState === "active") start();
      })
      .catch(() => {});
    const app = AppState.addEventListener("change", (s) => (s === "active" ? start() : stop()));
    return () => {
      live = false;
      app.remove();
      stop();
    };
  }, [enabled, focused]);
}
