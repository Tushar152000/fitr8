/**
 * The water in the Home hydration card: one continuous body of liquid with a smooth, sloshing
 * surface (2026-12-05, user: "fix water hydration physics and particle is not so real").
 *
 * History: 2026-12-04 this was a particle fluid (Clavet 2005, ~340 particles traced with marching
 * squares). It read as a pile of balls: the surface was lumpy at rest (one bump per particle), the
 * relaxation squashed and clumped, it jittered while settling, and two marching-squares passes a
 * frame were heavy on the UI thread. Water in a glass is better modelled by what you actually see:
 *
 * 1. The body. The water is the part of the card on the "down" side of a straight line, sized so
 *    its area is exactly the fill (`levelFor`: bisection on the clipped area). Incompressible by
 *    construction, and it can never leave the card. The line's angle `psi` follows gravity (the
 *    phone's tilt, any angle, upside down included) through a critically damped spring, so when
 *    the phone turns the whole body swings round the card like real water pouring round.
 * 2. The surface. On that line sit `COLUMNS` columns of linearised shallow-water waves
 *    (staggered grid: heights `eta` at columns, velocities `u` at the faces between them; walls
 *    at both ends). Whatever part of gravity the line hasn't caught up with yet pushes along the
 *    surface, so a tilt makes it lean and then slosh back. The wave speed comes from the
 *    dispersion relation of the first sloshing mode of a real tank (ω² = g·k·tanh(k·depth), the
 *    card's long side ≈ a `TANK_M` tank), so it sloshes with a real period (~0.5 s) at any card
 *    size. Damping + a little viscosity let it settle calmly; volume is conserved exactly.
 * 3. Fixed timestep (`STEP`) with an accumulator: identical behaviour at 30, 60 or 120 fps.
 * 4. Drawing: the surface is sampled with cubic midpoints, a small meniscus is added at the walls,
 *    and the region under it is clipped to the card (Sutherland–Hodgman) → one SVG path. A rim
 *    (the surface lifted a few px) and a thin shine line under the surface give the highlight; a
 *    tapering jet shows water pouring in while the level rises.
 *
 * Everything runs on the UI thread (worklets); the state object is mutated in place. Helpers are
 * defined above the worklets that call them: the worklets compiler turns each worklet into a const
 * that captures its callees when this module loads ("Cannot access 'clampInside' before
 * initialization", 2026-12-05).
 */

/** Surface columns. Few are enough: the surface is drawn with cubic midpoints between them. */
const COLUMNS = 32;
/** Physics step (s). Fixed, so the water behaves the same at any frame rate. */
const STEP = 1 / 300;
/** The most a slow frame may advance (s): a hitch never turns into a jump. */
const MAX_DT = 1 / 30;
/** The card's long side stands for a tank this wide (m): sets gravity in px/s² for a real slosh period. */
const TANK_M = 0.14;
/** Courant number limit for the wave step (stable below 1). */
const CFL = 0.6;
/** Damping of surface motion (1/s), and the extra when it is nearly still (no long invisible tail). */
const DAMP = 2.2;
const SETTLE_DAMP = 7;
/** Viscosity: smooths the velocities each step, so short ripples die faster than the slosh (as in water). */
const VISC = 0.05;
/** Natural frequency (rad/s) of the critically damped spring that turns the body toward gravity. */
const TURN_W = 7;
/** Low-pass on the tilt sensor (s): removes its 30 Hz steps and noise, keeps real moves. */
const TILT_TAU = 0.05;
/** Level changes: exponential ease (s) with a top speed (share of the card per s). */
const VOL_TAU = 0.25;
const VOL_RATE = 0.8;
/** How deep the pour digs into the surface where it lands (× the card's short side per unit of fill). */
const POUR_DIP = 2.5;
/** Below/above this fill the card is drawn empty/full. */
const EMPTY = 0.002;
const FULL = 0.998;
/** Drawing: meniscus height (px) and reach (px), rim lift (px), shine depth under the surface (px). */
const MENISCUS = 2.5;
const MENISCUS_REACH = 5;
const RIM = 3;
const SHINE = 2.2;
/** Still when every surface point moves less than this (px). */
const CALM_PX = 0.35;

export type Fluid = {
  ready: boolean;
  /** Card size, px. */
  w: number;
  h: number;
  /** Gravity, px/s². */
  g: number;
  /** Surface height above the rest line at each column (px, up = +), and face velocities (px/s). */
  eta: number[];
  u: number[];
  /** Fill drawn now and the fill it is heading to (0..1 of the card). */
  vol: number;
  target: number;
  /** Angle of the body's "down" (rad, 0 = screen down) and its turn rate. */
  psi: number;
  psiV: number;
  /** Low-passed gravity angle (rad); `started` once it has a first reading. */
  tilt: number;
  started: boolean;
  /** Unsimulated time carried to the next frame (s). */
  acc: number;
  /** Pour jet strength (0..1). */
  stream: number;
  /** Seconds the water has been still (the card's frame loop sleeps after a while). */
  calm: number;
  /** This frame's geometry: down vector, rest line ends A→B, its length, mean depth, wave speed. */
  dX: number;
  dY: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  chord: number;
  depth: number;
  heff: number;
  wave: number;
  /** SVG paths for this frame: body, rim, shine line, pour jet. */
  front: string;
  rim: string;
  shine: string;
  jet: string;
};

function wrapAngle(a: number) {
  "worklet";
  const t = (a + Math.PI) % (Math.PI * 2);
  return (t < 0 ? t + Math.PI * 2 : t) - Math.PI;
}

/** Area of the card on the wet side of the line p·d = c (p·d ≥ c). */
function wetArea(w: number, h: number, dx: number, dy: number, c: number) {
  "worklet";
  const X = [0, w, w, 0];
  const Y = [0, 0, h, h];
  let area = 0;
  let fx = 0;
  let fy = 0;
  let lx = 0;
  let ly = 0;
  let have = false;
  const emit = (x: number, y: number) => {
    if (!have) {
      fx = x;
      fy = y;
      have = true;
    } else {
      area += lx * y - x * ly;
    }
    lx = x;
    ly = y;
  };
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const vi = X[i]! * dx + Y[i]! * dy - c;
    const vj = X[j]! * dx + Y[j]! * dy - c;
    if (vi >= 0) emit(X[i]!, Y[i]!);
    if (vi >= 0 !== vj >= 0) {
      const t = vi / (vi - vj);
      emit(X[i]! + (X[j]! - X[i]!) * t, Y[i]! + (Y[j]! - Y[i]!) * t);
    }
  }
  if (have) area += lx * fy - fx * ly;
  return Math.abs(area) / 2;
}

/** The line offset c whose wet side holds `vol` of the card (bisection; area falls as c grows). */
function levelFor(w: number, h: number, dx: number, dy: number, vol: number) {
  "worklet";
  const p = [0, w * dx, w * dx + h * dy, h * dy];
  let lo = Math.min(p[0]!, p[1]!, p[2]!, p[3]!);
  let hi = Math.max(p[0]!, p[1]!, p[2]!, p[3]!);
  const want = vol * w * h;
  for (let k = 0; k < 32; k++) {
    const mid = (lo + hi) / 2;
    if (wetArea(w, h, dx, dy, mid) > want) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Recomputes the rest line (ends A→B along the surface tangent), depth and wave speed. */
function fluidGeometry(f: Fluid) {
  "worklet";
  const dx = -Math.sin(f.psi);
  const dy = Math.cos(f.psi);
  f.dX = dx;
  f.dY = dy;
  f.chord = 0;
  if (f.vol <= EMPTY || f.vol >= FULL) return;
  const c = levelFor(f.w, f.h, dx, dy, f.vol);
  // Where the line crosses the card's edges, ordered along the surface tangent t = (cos psi, sin psi).
  const tx = dy;
  const ty = -dx;
  const X = [0, f.w, f.w, 0];
  const Y = [0, 0, f.h, f.h];
  let n = 0;
  let p0x = 0;
  let p0y = 0;
  let p1x = 0;
  let p1y = 0;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const vi = X[i]! * dx + Y[i]! * dy - c;
    const vj = X[j]! * dx + Y[j]! * dy - c;
    if (vi >= 0 !== vj >= 0) {
      const t = vi / (vi - vj);
      const x = X[i]! + (X[j]! - X[i]!) * t;
      const y = Y[i]! + (Y[j]! - Y[i]!) * t;
      if (n === 0) {
        p0x = x;
        p0y = y;
      } else {
        p1x = x;
        p1y = y;
      }
      n++;
    }
  }
  if (n < 2) return;
  const swap = p0x * tx + p0y * ty > p1x * tx + p1y * ty;
  f.ax = swap ? p1x : p0x;
  f.ay = swap ? p1y : p0y;
  f.bx = swap ? p0x : p1x;
  f.by = swap ? p0y : p1y;
  f.chord = Math.hypot(f.bx - f.ax, f.by - f.ay);
  if (f.chord < 1) {
    f.chord = 0;
    return;
  }
  f.depth = Math.max(0.5, wetArea(f.w, f.h, dx, dy, c) / f.chord);
  // First sloshing mode of a tank this wide and deep: ω² = g k tanh(k·depth), c = ω / k.
  const k = Math.PI / f.chord;
  f.heff = Math.tanh(k * f.depth) / k;
  f.wave = Math.sqrt(f.g * f.heff);
}

/** Clips a polygon to the card (Sutherland–Hodgman; the card is convex, the polygon may not be). */
function clipToCard(xs: number[], ys: number[], w: number, h: number): [number[], number[]] {
  "worklet";
  let X = xs;
  let Y = ys;
  for (let edge = 0; edge < 4; edge++) {
    const m = X.length;
    if (m === 0) break;
    const nx: number[] = [];
    const ny: number[] = [];
    const side = (x: number, y: number) => (edge === 0 ? x : edge === 1 ? w - x : edge === 2 ? y : h - y);
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      const vi = side(X[i]!, Y[i]!);
      const vj = side(X[j]!, Y[j]!);
      if (vi >= 0) {
        nx.push(X[i]!);
        ny.push(Y[i]!);
      }
      if (vi >= 0 !== vj >= 0) {
        const t = vi / (vi - vj);
        nx.push(X[i]! + (X[j]! - X[i]!) * t);
        ny.push(Y[i]! + (Y[j]! - Y[i]!) * t);
      }
    }
    X = nx;
    Y = ny;
  }
  return [X, Y];
}

function pathOf(X: number[], Y: number[], close: boolean) {
  "worklet";
  if (X.length < 2) return "";
  let d = `M${X[0]!.toFixed(1)} ${Y[0]!.toFixed(1)}`;
  for (let i = 1; i < X.length; i++) d += `L${X[i]!.toFixed(1)} ${Y[i]!.toFixed(1)}`;
  if (close) d += "Z";
  // react-native-svg on Android closes the app on a NaN in a path (2026-12-02 crash): never draw one (or Infinity).
  return /[NI]/.test(d) ? "" : d;
}

/**
 * The surface from A to B: every column plus a cubic midpoint between neighbours, with the
 * meniscus at the walls, raised by `lift` px (negative = below the surface).
 */
function surfacePoints(f: Fluid, lift: number): [number[], number[]] {
  "worklet";
  const N = COLUMNS;
  const e = f.eta;
  const S: number[] = [0];
  const H: number[] = [e[0]!];
  for (let i = 0; i < N; i++) {
    S.push((i + 0.5) / N);
    H.push(e[i]!);
    if (i < N - 1) {
      const a = e[Math.max(0, i - 1)]!;
      const d = e[Math.min(N - 1, i + 2)]!;
      S.push((i + 1) / N);
      H.push((-a + 9 * e[i]! + 9 * e[i + 1]! - d) / 16);
    }
  }
  S.push(1);
  H.push(e[N - 1]!);
  const X: number[] = [];
  const Y: number[] = [];
  const reach = MENISCUS_REACH / f.chord;
  for (let k = 0; k < S.length; k++) {
    const s = S[k]!;
    const men = MENISCUS * (Math.exp(-s / reach) + Math.exp(-(1 - s) / reach));
    const up = H[k]! + men + lift;
    X.push(f.ax + (f.bx - f.ax) * s - f.dX * up);
    Y.push(f.ay + (f.by - f.ay) * s - f.dY * up);
  }
  return [X, Y];
}

/** The water under a surface (extended past the walls, then clipped to the card), as a path. */
function bodyPath(f: Fluid, lift: number) {
  "worklet";
  const [X, Y] = surfacePoints(f, lift);
  const far = f.w + f.h;
  const tx = (f.bx - f.ax) / f.chord;
  const ty = (f.by - f.ay) / f.chord;
  const last = X.length - 1;
  const xs = [X[0]! - tx * far, ...X, X[last]! + tx * far];
  const ys = [Y[0]! - ty * far, ...Y, Y[last]! + ty * far];
  xs.push(xs[xs.length - 1]! + f.dX * far, xs[0]! + f.dX * far);
  ys.push(ys[ys.length - 1]! + f.dY * far, ys[0]! + f.dY * far);
  const [cx, cy] = clipToCard(xs, ys, f.w, f.h);
  return pathOf(cx, cy, true);
}

export function fluidCreate(): Fluid {
  "worklet";
  return {
    ready: false,
    w: 0,
    h: 0,
    g: 9000,
    eta: new Array(COLUMNS).fill(0),
    u: new Array(COLUMNS + 1).fill(0),
    vol: 0,
    target: 0,
    psi: 0,
    psiV: 0,
    tilt: 0,
    started: false,
    acc: 0,
    stream: 0,
    calm: 0,
    dX: 0,
    dY: 1,
    ax: 0,
    ay: 0,
    bx: 0,
    by: 0,
    chord: 0,
    depth: 1,
    heff: 1,
    wave: 1,
    front: "",
    rim: "",
    shine: "",
    jet: "",
  };
}

/** Sets the card size (and gravity in px/s² for it). The water already there is kept. */
export function fluidResize(f: Fluid, w: number, h: number) {
  "worklet";
  if (!(w > 0) || !(h > 0)) return;
  f.w = w;
  f.h = h;
  f.g = (9.81 * Math.max(w, h)) / TANK_M;
  f.ready = true;
  f.calm = 0;
  fluidGeometry(f);
}

/** Still water at `fill` (0..1), lying toward `deg` (the `useDeviceTilt` angle). */
export function fluidSeed(f: Fluid, fill: number, deg = 0) {
  "worklet";
  const v = Math.max(0, Math.min(1, Number.isFinite(fill) ? fill : 0));
  const a = ((Number.isFinite(deg) ? deg : 0) * Math.PI) / 180;
  f.vol = v;
  f.target = v;
  f.psi = a;
  f.tilt = a;
  f.psiV = 0;
  f.started = true;
  f.eta.fill(0);
  f.u.fill(0);
  f.stream = 0;
  f.acc = 0;
  f.calm = 0;
  fluidGeometry(f);
}

/**
 * A push on the water (a tap, a shake, a glass added): `side` throws it toward one wall (signed,
 * px of wave it makes there), `heave` lifts the middle and drops the sides (px).
 */
export function fluidImpulse(f: Fluid, side: number, heave: number) {
  "worklet";
  if (!f.ready || f.chord <= 0) return;
  const N = COLUMNS;
  const kick = (side * f.wave) / Math.max(1, f.heff);
  for (let i = 1; i < N; i++) f.u[i] = f.u[i]! + kick;
  for (let i = 0; i < N; i++) f.eta[i] = f.eta[i]! - heave * Math.cos((2 * Math.PI * (i + 0.5)) / N);
  f.calm = 0;
}

/**
 * Advances the water by `dt` seconds toward its target fill, with gravity at `deg` (the
 * `useDeviceTilt` angle). Fixed substeps; a long frame is capped.
 */
export function fluidStep(f: Fluid, dt: number, deg: number) {
  "worklet";
  if (!f.ready) return;
  const frame = Math.min(dt > 0 && Number.isFinite(dt) ? dt : 1 / 60, MAX_DT);
  const a = ((Number.isFinite(deg) ? deg : 0) * Math.PI) / 180;
  if (!f.started) {
    f.tilt = a;
    f.psi = a;
    f.started = true;
  }
  f.tilt = wrapAngle(f.tilt + wrapAngle(a - f.tilt) * (1 - Math.exp(-frame / TILT_TAU)));
  f.acc = Math.min(f.acc + frame, MAX_DT + STEP);
  const steps = Math.floor(f.acc / STEP);
  f.acc -= steps * STEP;

  const N = COLUMNS;
  const eta = f.eta;
  const u = f.u;
  const g = f.g;
  fluidGeometry(f);
  const minSide = Math.min(f.w, f.h);
  let peak = 0;
  for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(eta[i]!));
  const settling = peak < 1.5 && Math.abs(wrapAngle(f.tilt - f.psi)) < 0.01 && f.vol === f.target;
  const damp = Math.exp(-(settling ? SETTLE_DAMP : DAMP) * STEP);

  for (let s = 0; s < steps; s++) {
    // The body turns toward gravity (critically damped: no overshoot; the surface does the sloshing).
    const e = wrapAngle(f.tilt - f.psi);
    f.psiV += (TURN_W * TURN_W * e - 2 * TURN_W * f.psiV) * STEP;
    f.psi = wrapAngle(f.psi + f.psiV * STEP);

    // Level: eased, with a top speed.
    const gap = f.target - f.vol;
    let dv = gap;
    if (Math.abs(gap) > 5e-4) {
      const lim = VOL_RATE * STEP;
      dv = Math.max(-lim, Math.min(lim, gap * (1 - Math.exp(-STEP / VOL_TAU))));
    }
    f.vol = Math.max(0, Math.min(1, f.vol + dv));
    const jet = dv > 0 ? Math.min(1, dv / STEP / 0.4) : 0;
    f.stream += (jet - f.stream) * (1 - Math.exp(-STEP / 0.06));

    if (f.chord <= 0) continue;
    // Gravity in the body's frame: across the surface (gn) and along it (gt, what is left to catch up).
    const gn = g * Math.max(0.35, Math.cos(e));
    const gt = Math.max(-0.6 * g, Math.min(0.6 * g, -g * Math.sin(e)));
    const dx = f.chord / N;
    const cMax = (CFL * dx) / STEP;
    const c2 = Math.min(gn * f.heff, cMax * cMax);
    const depth = c2 / gn;
    for (let i = 1; i < N; i++) {
      u[i] = (u[i]! + STEP * (gt - (gn * (eta[i]! - eta[i - 1]!)) / dx)) * damp;
    }
    for (let i = 1; i < N; i++) u[i] = u[i]! + VISC * (u[i + 1]! - 2 * u[i]! + u[i - 1]!);
    u[0] = 0;
    u[N] = 0;
    for (let i = 0; i < N; i++) eta[i] = eta[i]! - (STEP * depth * (u[i + 1]! - u[i]!)) / dx;
    // Water poured in lands mid-card and pushes the surface down there (ripples run outward).
    if (dv !== 0) {
      const dip = POUR_DIP * minSide * Math.abs(dv) * (dv > 0 ? 1 : 0.3);
      let mean = 0;
      for (let i = 0; i < N; i++) {
        const z = ((i + 0.5) / N - 0.5) / 0.07;
        eta[i] = eta[i]! - dip * Math.exp(-z * z);
        mean += eta[i]!;
      }
      mean /= N;
      for (let i = 0; i < N; i++) eta[i] = eta[i]! - mean;
    }
  }

  // Keep the surface inside the water (a trough never cuts through the floor), volume kept.
  fluidGeometry(f);
  if (f.chord <= 0) {
    // Empty or full: no surface to move.
    eta.fill(0);
    u.fill(0);
  }
  const cap = Math.max(1, Math.min(0.3 * minSide, 0.9 * f.depth));
  let mean = 0;
  let still = 0;
  for (let i = 0; i < N; i++) {
    const v = eta[i]!;
    const knee = cap * 0.6;
    // Soft limit past the knee (no flat-topped kinks), never beyond `cap`.
    if (!Number.isFinite(v)) eta[i] = 0;
    else if (Math.abs(v) > knee)
      eta[i] = Math.sign(v) * (knee + (cap - knee) * Math.tanh((Math.abs(v) - knee) / (cap - knee)));
    mean += eta[i]!;
  }
  mean /= N;
  let fastest = 0;
  for (let i = 0; i < N; i++) {
    eta[i] = eta[i]! - mean;
    still = Math.max(still, Math.abs(eta[i]!));
    if (!Number.isFinite(u[i]!)) u[i] = 0;
    fastest = Math.max(fastest, Math.abs(u[i]!));
  }
  // Velocity as the surface height it can still raise.
  const moving = f.chord > 0 ? (fastest * f.heff) / Math.max(1, f.wave) : 0;
  const quiet =
    still < CALM_PX &&
    moving < CALM_PX &&
    Math.abs(wrapAngle(f.tilt - f.psi)) < 0.004 &&
    Math.abs(f.psiV) < 0.02 &&
    f.vol === f.target &&
    f.stream < 0.01;
  f.calm = quiet ? f.calm + frame : 0;
  if (f.calm > 0.3) {
    // Below a third of a pixel: settle exactly, so the picture the loop sleeps on is flat.
    eta.fill(0);
    u.fill(0);
    f.stream = 0;
  }
}

/** Builds this frame's paths (`front`, `rim`, `shine`, `jet`) from the state. */
export function fluidRender(f: Fluid) {
  "worklet";
  f.front = "";
  f.rim = "";
  f.shine = "";
  f.jet = "";
  if (!f.ready || f.vol <= EMPTY) return;
  if (f.vol >= FULL || f.chord <= 0) {
    f.front = pathOf([0, f.w, f.w, 0], [0, 0, f.h, f.h], true);
    f.rim = f.front;
    return;
  }
  f.front = bodyPath(f, 0);
  f.rim = bodyPath(f, RIM);
  const [sx, sy] = surfacePoints(f, -SHINE);
  f.shine = pathOf(sx, sy, false);
  if (f.stream > 0.02) {
    // A jet from the card's far edge (against gravity) to where it lands mid-surface, narrowing as it falls.
    const mid = (sx.length - 1) / 2;
    const lx = sx[Math.floor(mid)]! - f.dX * SHINE;
    const ly = sy[Math.floor(mid)]! - f.dY * SHINE;
    let reach = Infinity;
    if (f.dX > 1e-6) reach = Math.min(reach, lx / f.dX);
    if (f.dX < -1e-6) reach = Math.min(reach, (lx - f.w) / f.dX);
    if (f.dY > 1e-6) reach = Math.min(reach, ly / f.dY);
    if (f.dY < -1e-6) reach = Math.min(reach, (ly - f.h) / f.dY);
    if (Number.isFinite(reach) && reach > 2) {
      const top = 1.5 + 3.5 * f.stream;
      const bot = top * 0.6;
      const tx = f.dY;
      const ty = -f.dX;
      const ux = lx - f.dX * reach;
      const uy = ly - f.dY * reach;
      f.jet = pathOf(
        [ux - tx * top, ux + tx * top, lx + tx * bot, lx - tx * bot],
        [uy - ty * top, uy + ty * top, ly + ty * bot, ly - ty * bot],
        true,
      );
    }
  }
}
