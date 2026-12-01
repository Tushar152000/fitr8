import type { Colors } from "./palette";

/**
 * The colour of a recovery score (0–100), by value (2026-12-01, user): red below 30, orange 30–49,
 * yellow 50–69, green 70 and up. Used for the Home gauge, its dot and label, and the health tile.
 */
export type RecoveryBand = "red" | "orange" | "yellow" | "green";

export function recoveryBand(score: number): RecoveryBand {
  if (score >= 70) return "green";
  if (score >= 50) return "yellow";
  if (score >= 30) return "orange";
  return "red";
}

export function recoveryColor(score: number, c: Colors): string {
  const band = recoveryBand(score);
  return band === "green"
    ? c.recoveryGreen
    : band === "yellow"
      ? c.recoveryYellow
      : band === "orange"
        ? c.recoveryOrange
        : c.recoveryRed;
}
