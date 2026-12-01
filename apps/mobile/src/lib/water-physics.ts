/**
 * Water in a box, for the Home hydration card (2026-12-01, user: "move like real water in a
 * container; the white wave line broke at full tilt"). Everything here runs on the UI thread
 * (worklets) once per frame; no native dependency, so it ships over the air.
 *
 * The surface is drawn straight across the card from x = 0 to x = width every frame, so no edge
 * can ever show (the old version rotated a wider water block, and its wave strip ended inside the
 * card on a narrow card at full tilt). It is the sum of:
 * - the tilt: the line that stays level with the ground as the phone rolls (`target`, px the right
 *   edge sits below the middle);
 * - the slosh: a damped spring (the tank's first sloshing mode, cosine shaped, so the water
 *   curves like a real wave rather than a ruler) that lags behind the tilt, overshoots and rocks
 *   back; quick sideways moves or a shake feed it through the accelerometer reading;
 * - the swell: the symmetric second mode (middle dips, edges rise), kicked when water is added;
 * - two small travelling ripples that grow while the water is moving.
 * Both modes have zero average, so the amount of water stays the same as it moves.
 */

export type Slosh = {
  /** Edge displacement of the tilt + first mode, px (right edge, down = +). */
  e: number;
  /** Its velocity, px/s. */
  ev: number;
  /** Second mode (swell) amplitude, px. */
  m: number;
  /** Its velocity, px/s. */
  mv: number;
  /** Smoothed tilt target, px. */
  t: number;
  /** Ripple clock, s. */
  clock: number;
};

export const SLOSH_REST: Slosh = { e: 0, ev: 0, m: 0, mv: 0, t: 0, clock: 0 };

/** First mode: about 1.3 sloshes a second, settling in roughly 3 s, like a glass. */
const W1 = 2 * Math.PI * 1.3;
const Z1 = 0.07;
/** Second mode: faster and calmer. */
const W2 = W1 * 1.7;
const Z2 = 0.12;

/** The surface's right-edge offset (px) that keeps it level for a roll of `deg` degrees. */
export function tiltEdge(deg: number, width: number) {
  "worklet";
  return Math.tan((deg * Math.PI) / 180) * (width / 2);
}

/**
 * Advances the water by `dt` seconds toward the tilt `target` (px, from `tiltEdge`). `limit` caps
 * the edge offset so the surface never leaves the card.
 */
export function stepSlosh(s: Slosh, target: number, dt: number, limit: number) {
  "worklet";
  // A bad input (no sensor value yet, a zero-size card) must never poison the state with NaN:
  // react-native-svg on Android throws on a NaN in a path and the app closes (2026-12-02).
  if (!(dt > 0) || !Number.isFinite(dt)) return;
  if (!Number.isFinite(target)) target = 0;
  if (!Number.isFinite(limit) || limit < 0) limit = 0;
  // Small fixed steps keep the spring stable on a dropped frame.
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = Math.min(dt, 0.05) / steps;
  for (let i = 0; i < steps; i++) {
    s.t += (target - s.t) * Math.min(1, h * 14);
    s.ev += (-W1 * W1 * (s.e - s.t) - 2 * Z1 * W1 * s.ev) * h;
    s.e += s.ev * h;
    if (s.e > limit || s.e < -limit) {
      // Water hitting the lid: stop there and bounce back softly.
      s.e = Math.max(-limit, Math.min(limit, s.e));
      s.ev *= -0.3;
    }
    s.mv += (-W2 * W2 * s.m - 2 * Z2 * W2 * s.mv) * h;
    s.m += s.mv * h;
  }
  s.clock += dt;
  if (![s.e, s.ev, s.m, s.mv, s.t, s.clock].every(Number.isFinite)) Object.assign(s, SLOSH_REST);
}

/** Height (px from the card top) of the surface at `x`, with the still level at `y0`. */
function surfaceY(s: Slosh, x: number, width: number, y0: number, layer: number) {
  "worklet";
  const u = x / width; // 0..1
  const tilt = s.t * (2 * u - 1);
  // First mode: cosine shaped, the same edges as the tilt line.
  const slosh = (s.e - s.t) * -Math.cos(Math.PI * u);
  const swell = s.m * Math.cos(2 * Math.PI * u);
  // Ripples grow while the water moves; the back layer drifts the other way.
  const busy = Math.min(5, Math.abs(s.ev) * 0.012 + Math.abs(s.mv) * 0.02);
  const amp = 2.2 + busy;
  const k = (2 * Math.PI) / Math.max(90, width / 1.8);
  const dir = layer === 0 ? 1 : -1;
  const ripple =
    amp * Math.sin(k * x - dir * s.clock * 2.4 + layer * 1.7) +
    amp * 0.45 * Math.sin(k * 2.3 * x + dir * s.clock * 3.1);
  return y0 + tilt + slosh + swell + ripple - layer * 4;
}

/**
 * The surface as an SVG path. `closed` fills down to the card bottom (the water); otherwise just
 * the line (the white tide line). `layer` 0 = front, 1 = back (a little higher, other ripple).
 */
export function surfacePath(s: Slosh, width: number, height: number, level: number, layer: number, closed: boolean) {
  "worklet";
  // Until the card has a size there is nothing to draw (width 0 made every x/width NaN, and
  // react-native-svg on Android crashes on "NaN" in a path: 2026-12-02 SM-M066B crash log).
  if (!(width > 0) || !(height > 0) || !Number.isFinite(width) || !Number.isFinite(height)) return "";
  const y0 = height - (Number.isFinite(level) ? level : 0);
  const n = Math.max(12, Math.round(width / 10));
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= n; i++) {
    const x = (width * i) / n;
    xs.push(x);
    // Never above the card top or below its bottom.
    const y = surfaceY(s, x, width, y0, layer);
    ys.push(Math.max(-2, Math.min(height + 2, Number.isFinite(y) ? y : y0)));
  }
  // Smooth curve through the points (quadratic segments to the midpoints).
  let d = `M0 ${ys[0]!.toFixed(2)}`;
  for (let i = 1; i < n; i++) {
    const mx = (xs[i]! + xs[i + 1]!) / 2;
    const my = (ys[i]! + ys[i + 1]!) / 2;
    d += ` Q${xs[i]!.toFixed(2)} ${ys[i]!.toFixed(2)} ${mx.toFixed(2)} ${my.toFixed(2)}`;
  }
  d += ` L${width.toFixed(2)} ${ys[n]!.toFixed(2)}`;
  if (closed) d += ` L${width.toFixed(2)} ${height + 2} L0 ${height + 2} Z`;
  return d;
}
