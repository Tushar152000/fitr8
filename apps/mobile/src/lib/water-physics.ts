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

// ── The water as a body in the card, at any angle (2026-12-04) ─────────────────────────────────
//
// User: "water doesn't go upside down when the phone is upside down; make it like a container".
// The card is a closed box: gravity can point any way across the screen (`useDeviceTilt`, full
// 360°), the water sits on whichever side is down, and its surface stays perpendicular to gravity.
// Its height is solved so the AREA of water stays `fill` of the card at every angle (on its side
// the same water makes a shallow layer along the long edge). The slosh state above rides on top in
// the surface's own frame.

type Pt = { x: number; y: number };

/** Area of the w×h card (centred on 0,0; y down) on the side of the line p·u = s where p·u ≤ s. */
function areaBelow(w: number, h: number, ux: number, uy: number, s: number) {
  "worklet";
  const hw = w / 2;
  const hh = h / 2;
  const box: Pt[] = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ];
  // Sutherland–Hodgman against one half-plane.
  const out: Pt[] = [];
  for (let i = 0; i < 4; i++) {
    const a = box[i]!;
    const b = box[(i + 1) % 4]!;
    const da = a.x * ux + a.y * uy - s;
    const db = b.x * ux + b.y * uy - s;
    if (da <= 0) out.push(a);
    if (da <= 0 !== db <= 0) {
      const t = da / (da - db);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  let area = 0;
  for (let i = 0; i < out.length; i++) {
    const a = out[i]!;
    const b = out[(i + 1) % out.length]!;
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

/**
 * Where the still surface sits, as its height above the card centre along "up" (`ux`,`uy`), so
 * the water covers `fill` (0..1) of the card.
 */
export function surfaceHeight(w: number, h: number, fill: number, ux: number, uy: number) {
  "worklet";
  const f = Math.max(0, Math.min(1, Number.isFinite(fill) ? fill : 0));
  const reach = Math.abs(ux) * (w / 2) + Math.abs(uy) * (h / 2);
  let lo = -reach;
  let hi = reach;
  const want = f * w * h;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (areaBelow(w, h, ux, uy, mid) < want) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * The water as an SVG path at gravity angle `deg` (0 = down; positive drops the right edge, as
 * `useDeviceTilt` reports it), filling `fill` (0..1) of the w×h card, with the slosh state's
 * waves along its surface. Drawn larger than the card; the card clips it. `layer` 0 = front,
 * 1 = back (a little higher, other ripple).
 */
export function bodyPath(s: Slosh, width: number, height: number, fill: number, deg: number, layer: number) {
  "worklet";
  if (!(width > 0) || !(height > 0) || !Number.isFinite(width) || !Number.isFinite(height)) return "";
  if (!(fill > 0.001)) return "";
  const a = ((Number.isFinite(deg) ? deg : 0) * Math.PI) / 180;
  // Along the surface (screen right when upright) and "up" (against gravity), screen y down.
  const rx = Math.cos(a);
  const ry = Math.sin(a);
  const ux = Math.sin(a);
  const uy = -Math.cos(a);
  const cx = width / 2;
  const cy = height / 2;
  const level = surfaceHeight(width, height, fill, ux, uy);
  // The surface spans the whole card at any angle (half its diagonal each way, plus a margin).
  const half = Math.hypot(width, height) / 2 + 8;
  const span = half * 2;
  const n = Math.max(16, Math.round(span / 10));
  const pts: string[] = [];
  for (let i = 0; i <= n; i++) {
    const t = -half + (span * i) / n;
    // surfaceY's offset from its still level (down = +) along this span.
    const drop = surfaceY(s, t + half, span, 0, layer);
    const up = level - (Number.isFinite(drop) ? drop : 0);
    const x = cx + t * rx + up * ux;
    const y = cy + t * ry + up * uy;
    pts.push(`${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  // Close the body far below the surface (toward gravity); the card clips it.
  const deep = level - span;
  const bx1 = cx + half * rx + deep * ux;
  const by1 = cy + half * ry + deep * uy;
  const bx0 = cx - half * rx + deep * ux;
  const by0 = cy - half * ry + deep * uy;
  return `M${pts.join(" L")} L${bx1.toFixed(2)} ${by1.toFixed(2)} L${bx0.toFixed(2)} ${by0.toFixed(2)} Z`;
}
