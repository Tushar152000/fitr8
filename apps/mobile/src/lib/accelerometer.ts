import { Accelerometer, type AccelerometerMeasurement } from "expo-sensors";

/**
 * One shared accelerometer subscription. expo-sensors has a single update interval per sensor, so
 * two hooks setting their own (the water tilt at 33 ms, shake at 100 ms) kept overriding each
 * other. Every reader registers the rate it needs; the sensor runs at the fastest one while anyone
 * listens and stops when the last one leaves.
 */
type Reader = { intervalMs: number; onReading: (m: AccelerometerMeasurement) => void };

const readers = new Set<Reader>();
let sub: { remove: () => void } | null = null;
let interval: number | null = null;

function apply() {
  if (readers.size === 0) {
    sub?.remove();
    sub = null;
    interval = null;
    return;
  }
  const want = Math.min(...Array.from(readers, (r) => r.intervalMs));
  if (want !== interval) {
    Accelerometer.setUpdateInterval(want);
    interval = want;
  }
  sub ??= Accelerometer.addListener((m) => {
    for (const r of readers) r.onReading(m);
  });
}

/**
 * Start reading at (at least) every `intervalMs`; returns the stop function. Throws where there's
 * no sensor module (callers check `Accelerometer.isAvailableAsync()` first and catch).
 */
export function listenAccelerometer(intervalMs: number, onReading: (m: AccelerometerMeasurement) => void): () => void {
  const reader: Reader = { intervalMs, onReading };
  readers.add(reader);
  try {
    apply();
  } catch (e) {
    readers.delete(reader);
    throw e;
  }
  return () => {
    if (!readers.delete(reader)) return;
    try {
      apply();
    } catch {
      // Nothing more to stop.
    }
  };
}
