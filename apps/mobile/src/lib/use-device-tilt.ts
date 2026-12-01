import { useIsFocused } from "expo-router";
import { Accelerometer } from "expo-sensors";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { useSharedValue, type SharedValue } from "react-native-reanimated";

/** The water never leans further than this (degrees). */
const MAX_DEG = 28;
/**
 * Which way the screen has to turn the water to keep it level. If on a device the water leans the
 * wrong way (sensor axes differ between platforms), flip this sign.
 */
const SIGN = -1;

/**
 * How far the phone is rolled left/right, as the angle that keeps on-screen water level with the
 * ground (2026-11-28: the hydration water follows the phone like water in a glass). Reads the
 * accelerometer at ~30 Hz only while the screen is focused and the app is active. 2026-12-01: the
 * raw reading, not sprung — it includes the phone's sideways jolts, which is what makes the water
 * slosh on a quick move or a shake; `WaterWave`'s physics gives it the inertia. 0 when disabled
 * (Reduce Motion) or without an accelerometer.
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
    let sub: { remove: () => void } | null = null;
    let live = true;
    /** Only true once the sensor said it exists; coming back to the app never starts it before that. */
    let available = false;
    const start = () => {
      if (sub || !available || !live) return;
      try {
        Accelerometer.setUpdateInterval(33);
        sub = Accelerometer.addListener(({ x, y, z }) => {
          // Roll: the gravity's sideways share against the rest (works upright or lying back).
          const roll = (Math.atan2(x, Math.sqrt(y * y + z * z)) * 180) / Math.PI;
          const target = Math.max(-MAX_DEG, Math.min(MAX_DEG, SIGN * roll));
          tilt.set(target);
        });
      } catch {
        sub = null; // No sensor after all: keep the water level.
      }
    };
    const stop = () => {
      sub?.remove();
      sub = null;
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
