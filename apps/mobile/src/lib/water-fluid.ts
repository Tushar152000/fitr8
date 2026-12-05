/**
 * A 2D particle fluid for the Home hydration card (2026-12-04, user: "water must be like the
 * wavespeed.ai water simulator": a real liquid in a box that splashes, breaks into blobs and
 * droplets and pours round as the phone turns, upside down included).
 *
 * Method: "Particle-based viscoelastic fluid simulation" (Clavet, Beaudoin & Poulin 2005), the
 * double-density relaxation most 2D liquid toys use: a few hundred particles keep their spacing
 * (incompressible-looking), a near-pressure term gives surface tension, so the water forms a
 * surface, splashes and droplets. Gravity comes from the phone (`useDeviceTilt`, any angle).
 * Drawn as ONE outline: the particles are splatted into a density grid and traced with marching
 * squares (`fluidPath`), so the card still renders a single SVG path per layer (OTA-safe, no new
 * native module). Everything runs on the UI thread (worklets); arrays are mutated in place.
 */

export type Fluid = {
  /** Particles in use. */
  n: number;
  x: number[];
  y: number[];
  px: number[];
  py: number[];
  vx: number[];
  vy: number[];
  /** Card size, px. */
  w: number;
  h: number;
  /** Rest spacing between particles, px. */
  s: number;
  /** Interaction radius, px. */
  r: number;
  /** Rest density (computed for this spacing). */
  rho0: number;
  /** Density-grid cell, splat radius and the field value inside the water. */
  cell: number;
  splat: number;
  inner: number;
  /** Seconds the water has been nearly still (the card's frame loop sleeps after a while). */
  calm: number;
  ready: boolean;
  /** The last density grid (`fluidField`), shared by both outlines of a frame. */
  field: number[];
  fnx: number;
  fny: number;
};

/** Particles in a full card. More looks finer but costs more per frame (UI thread). */
export const FLUID_CAPACITY = 340;
/** px/s² of gravity in the card (a 190 px card ≈ a 4 cm glass: brisk, not floaty). */
const GRAVITY = 2400;
/** Relaxation stiffness (pressure) and near-pressure (surface tension, keeps droplets round). */
const K = 0.55;
const K_NEAR = 2.2;
/** Simulation substeps per frame, and the most a slow frame may advance. */
const SUBSTEPS = 2;
const MAX_DT = 1 / 30;
/** Light viscosity: damps jitter so the water settles like water, not sand. */
const VISCOSITY = 0.08;
/** Velocity kept when bouncing off a wall (normal) and along it. */
const WALL_BOUNCE = 0.2;
const WALL_FRICTION = 0.995;
/** Under this speed (px/s) everywhere the water counts as still. */
const CALM_SPEED = 30;
/** Below this speed the water is settling: bleed off the last jitter so it comes to rest. */
const SETTLE_SPEED = 45;

// Helpers first: the worklets compiler turns each worklet into a const that captures the worklets it
// calls when this module loads, so a worklet must be defined above every worklet that calls it.

function add(f: Fluid, x: number, y: number, vx: number, vy: number) {
  "worklet";
  f.x.push(x);
  f.y.push(y);
  f.px.push(x);
  f.py.push(y);
  f.vx.push(vx);
  f.vy.push(vy);
  f.n = f.x.length;
}

function removeAt(f: Fluid, i: number) {
  "worklet";
  const last = f.n - 1;
  f.x[i] = f.x[last]!;
  f.y[i] = f.y[last]!;
  f.px[i] = f.px[last]!;
  f.py[i] = f.py[last]!;
  f.vx[i] = f.vx[last]!;
  f.vy[i] = f.vy[last]!;
  f.x.pop();
  f.y.pop();
  f.px.pop();
  f.py.pop();
  f.vx.pop();
  f.vy.pop();
  f.n = f.x.length;
}

function clampInside(f: Fluid, i: number) {
  "worklet";
  const m = f.s * 0.5;
  if (f.x[i]! < m) f.x[i] = m;
  else if (f.x[i]! > f.w - m) f.x[i] = f.w - m;
  if (f.y[i]! < m) f.y[i] = m;
  else if (f.y[i]! > f.h - m) f.y[i] = f.h - m;
}

export function fluidCreate(): Fluid {
  "worklet";
  return {
    n: 0,
    x: [],
    y: [],
    px: [],
    py: [],
    vx: [],
    vy: [],
    w: 0,
    h: 0,
    s: 10,
    r: 20,
    rho0: 1,
    cell: 8,
    splat: 15,
    inner: 1,
    calm: 0,
    ready: false,
    field: [],
    fnx: 0,
    fny: 0,
  };
}

/** Sets the card size and everything derived from it. Particles already there are kept in the box. */
export function fluidResize(f: Fluid, w: number, h: number) {
  "worklet";
  if (!(w > 0) || !(h > 0)) return;
  f.w = w;
  f.h = h;
  f.s = Math.sqrt((w * h) / FLUID_CAPACITY);
  f.r = f.s * 2;
  // Rest density = what a particle sees inside a square lattice of the rest spacing.
  let rho = 0;
  for (let i = -3; i <= 3; i++) {
    for (let j = -3; j <= 3; j++) {
      if (i === 0 && j === 0) continue;
      const q = Math.hypot(i, j) * (f.s / f.r);
      if (q < 1) rho += (1 - q) * (1 - q);
    }
  }
  f.rho0 = rho;
  f.cell = f.s * 0.7;
  f.splat = f.s * 1.6;
  // The splatted field deep inside the water (same lattice), for the outline threshold.
  let inner = 0;
  for (let i = -4; i <= 4; i++) {
    for (let j = -4; j <= 4; j++) {
      const d2 = (i * i + j * j) * f.s * f.s;
      const t = 1 - d2 / (f.splat * f.splat);
      if (t > 0) inner += t * t;
    }
  }
  f.inner = inner;
  for (let i = 0; i < f.n; i++) clampInside(f, i);
  f.ready = true;
}

/** Fills the card to `fill` (0..1) at rest, lying on the side gravity (gx, gy) points to. */
export function fluidSeed(f: Fluid, fill: number, gx: number, gy: number) {
  "worklet";
  if (!f.ready) return;
  const target = Math.round(Math.max(0, Math.min(1, fill)) * FLUID_CAPACITY);
  // A lattice over the card, lowest (along gravity) first.
  const pts: { x: number; y: number; d: number }[] = [];
  const s = f.s;
  for (let row = 0, y = s / 2; y < f.h; row++, y += s * 0.92) {
    for (let x = s / 2 + (row % 2) * (s / 2); x < f.w; x += s) {
      pts.push({ x, y, d: x * gx + y * gy });
    }
  }
  pts.sort((a, b) => b.d - a.d);
  f.n = 0;
  f.x = [];
  f.y = [];
  f.px = [];
  f.py = [];
  f.vx = [];
  f.vy = [];
  for (let i = 0; i < Math.min(target, pts.length); i++) {
    const p = pts[i]!;
    add(f, p.x + (Math.random() - 0.5) * 0.4, p.y + (Math.random() - 0.5) * 0.4, 0, 0);
  }
  f.calm = 0;
}

/**
 * Moves toward `fill` a few particles a frame: new water pours in from the top (against gravity),
 * removed water leaves from the surface. Returns true while it is still changing.
 */
export function fluidTowards(f: Fluid, fill: number, gx: number, gy: number, perFrame = 5): boolean {
  "worklet";
  if (!f.ready) return false;
  const target = Math.round(Math.max(0, Math.min(1, fill)) * FLUID_CAPACITY);
  if (f.n === target) return false;
  const len = Math.hypot(gx, gy) || 1;
  const dx = gx / len;
  const dy = gy / len;
  if (f.n < target) {
    // A stream from the middle of the "top" wall, falling with gravity.
    const cx = f.w / 2 - dx * (f.w / 2 - f.s);
    const cy = f.h / 2 - dy * (f.h / 2 - f.s);
    for (let k = 0; k < perFrame && f.n < target; k++) {
      const jitter = (Math.random() - 0.5) * f.s * 2;
      add(f, cx - dy * jitter, cy + dx * jitter, dx * 260, dy * 260);
    }
  } else {
    for (let k = 0; k < perFrame && f.n > target; k++) {
      let top = 0;
      let best = Infinity;
      for (let i = 0; i < f.n; i++) {
        const d = f.x[i]! * dx + f.y[i]! * dy;
        if (d < best) {
          best = d;
          top = i;
        }
      }
      removeAt(f, top);
    }
  }
  f.calm = 0;
  return true;
}

/** A push on every particle (a tap or a shake): `ix, iy` px/s, with a little spread. */
export function fluidImpulse(f: Fluid, ix: number, iy: number) {
  "worklet";
  for (let i = 0; i < f.n; i++) {
    const k = 0.7 + Math.random() * 0.6;
    f.vx[i] = f.vx[i]! + ix * k;
    f.vy[i] = f.vy[i]! + iy * k;
  }
  f.calm = 0;
}

/**
 * Advances the fluid by `dt` seconds with gravity along (gx, gy) (a unit-ish vector; its length
 * scales gravity). Returns the fastest particle speed (px/s) for sleep decisions.
 */
export function fluidStep(f: Fluid, dt: number, gx: number, gy: number): number {
  "worklet";
  if (!f.ready || f.n === 0) return 0;
  if (!(dt > 0) || !Number.isFinite(dt)) return 0;
  const frame = Math.min(dt, MAX_DT);
  const h = frame / SUBSTEPS;
  const ax = (Number.isFinite(gx) ? gx : 0) * GRAVITY;
  const ay = (Number.isFinite(gy) ? gy : 1) * GRAVITY;
  const n = f.n;
  const { x, y, px, py, vx, vy } = f;
  const r = f.r;
  const r2 = r * r;
  const m = f.s * 0.5;
  // Neighbour grid (cell = interaction radius).
  const cols = Math.max(1, Math.ceil(f.w / r));
  const rows = Math.max(1, Math.ceil(f.h / r));
  let fastest = 0;

  for (let step = 0; step < SUBSTEPS; step++) {
    // Gravity, then predict.
    for (let i = 0; i < n; i++) {
      vx[i] = vx[i]! + ax * h;
      vy[i] = vy[i]! + ay * h;
    }
    // Viscosity (Clavet's radial impulses, linear term only).
    const head: number[] = new Array(cols * rows).fill(-1);
    const next: number[] = new Array(n).fill(-1);
    const cellOf = (i: number) => {
      const c = Math.min(cols - 1, Math.max(0, Math.floor(x[i]! / r)));
      const rr = Math.min(rows - 1, Math.max(0, Math.floor(y[i]! / r)));
      return rr * cols + c;
    };
    for (let i = 0; i < n; i++) {
      const c = cellOf(i);
      next[i] = head[c]!;
      head[c] = i;
    }
    for (let i = 0; i < n; i++) {
      const ci = Math.min(cols - 1, Math.max(0, Math.floor(x[i]! / r)));
      const ri = Math.min(rows - 1, Math.max(0, Math.floor(y[i]! / r)));
      for (let oy = -1; oy <= 1; oy++) {
        const rr = ri + oy;
        if (rr < 0 || rr >= rows) continue;
        for (let ox = -1; ox <= 1; ox++) {
          const cc = ci + ox;
          if (cc < 0 || cc >= cols) continue;
          for (let j = head[rr * cols + cc]!; j !== -1; j = next[j]!) {
            if (j <= i) continue;
            const dx = x[j]! - x[i]!;
            const dy = y[j]! - y[i]!;
            const d2 = dx * dx + dy * dy;
            if (d2 >= r2 || d2 < 1e-6) continue;
            const d = Math.sqrt(d2);
            const ux = dx / d;
            const uy = dy / d;
            const u = (vx[i]! - vx[j]!) * ux + (vy[i]! - vy[j]!) * uy;
            if (u <= 0) continue;
            const q = d / r;
            const imp = (1 - q) * VISCOSITY * u * 0.5;
            vx[i] = vx[i]! - imp * ux;
            vy[i] = vy[i]! - imp * uy;
            vx[j] = vx[j]! + imp * ux;
            vy[j] = vy[j]! + imp * uy;
          }
        }
      }
    }
    for (let i = 0; i < n; i++) {
      px[i] = x[i]!;
      py[i] = y[i]!;
      x[i] = x[i]! + vx[i]! * h;
      y[i] = y[i]! + vy[i]! * h;
      clampInside(f, i);
    }

    // Double-density relaxation (positions), with a fresh grid.
    head.fill(-1);
    for (let i = 0; i < n; i++) {
      const c = cellOf(i);
      next[i] = head[c]!;
      head[c] = i;
    }
    for (let i = 0; i < n; i++) {
      const ci = Math.min(cols - 1, Math.max(0, Math.floor(x[i]! / r)));
      const ri = Math.min(rows - 1, Math.max(0, Math.floor(y[i]! / r)));
      let rho = 0;
      let rhoNear = 0;
      // Walls count as water just outside, so the water near a wall isn't sucked into it.
      const wallQ = (dist: number) => (dist < r ? 1 - dist / r : 0);
      const wl = wallQ(x[i]! + m);
      const wr = wallQ(f.w + m - x[i]!);
      const wt = wallQ(y[i]! + m);
      const wb = wallQ(f.h + m - y[i]!);
      rho += (wl * wl + wr * wr + wt * wt + wb * wb) * 0.5;
      rhoNear += (wl * wl * wl + wr * wr * wr + wt * wt * wt + wb * wb * wb) * 0.5;
      for (let oy = -1; oy <= 1; oy++) {
        const rr = ri + oy;
        if (rr < 0 || rr >= rows) continue;
        for (let ox = -1; ox <= 1; ox++) {
          const cc = ci + ox;
          if (cc < 0 || cc >= cols) continue;
          for (let j = head[rr * cols + cc]!; j !== -1; j = next[j]!) {
            if (j === i) continue;
            const dx = x[j]! - x[i]!;
            const dy = y[j]! - y[i]!;
            const d2 = dx * dx + dy * dy;
            if (d2 >= r2) continue;
            const q = 1 - Math.sqrt(d2) / r;
            rho += q * q;
            rhoNear += q * q * q;
          }
        }
      }
      const P = K * (rho - f.rho0);
      const Pn = K_NEAR * rhoNear;
      let mx = 0;
      let my = 0;
      for (let oy = -1; oy <= 1; oy++) {
        const rr = ri + oy;
        if (rr < 0 || rr >= rows) continue;
        for (let ox = -1; ox <= 1; ox++) {
          const cc = ci + ox;
          if (cc < 0 || cc >= cols) continue;
          for (let j = head[rr * cols + cc]!; j !== -1; j = next[j]!) {
            if (j === i) continue;
            let dx = x[j]! - x[i]!;
            let dy = y[j]! - y[i]!;
            let d2 = dx * dx + dy * dy;
            if (d2 >= r2) continue;
            if (d2 < 1e-6) {
              // Two particles on the same spot: nudge them apart in a random direction.
              const a = Math.random() * Math.PI * 2;
              dx = Math.cos(a) * 0.01;
              dy = Math.sin(a) * 0.01;
              d2 = 1e-4;
            }
            const d = Math.sqrt(d2);
            const q = 1 - d / r;
            // Displacement in px: the pressures act over a fraction of the spacing.
            const D = (P * q + Pn * q * q) * f.s * 0.5;
            const ux = (dx / d) * D;
            const uy = (dy / d) * D;
            x[j] = x[j]! + ux * 0.5;
            y[j] = y[j]! + uy * 0.5;
            mx -= ux * 0.5;
            my -= uy * 0.5;
          }
        }
      }
      x[i] = x[i]! + mx;
      y[i] = y[i]! + my;
    }

    // Walls, then velocities from the move.
    for (let i = 0; i < n; i++) {
      const bx = x[i]!;
      const by = y[i]!;
      clampInside(f, i);
      let nvx = (x[i]! - px[i]!) / h;
      let nvy = (y[i]! - py[i]!) / h;
      if (bx !== x[i]!) {
        nvx = -nvx * WALL_BOUNCE;
        nvy *= WALL_FRICTION;
      }
      if (by !== y[i]!) {
        nvy = -nvy * WALL_BOUNCE;
        nvx *= WALL_FRICTION;
      }
      if (!Number.isFinite(nvx) || !Number.isFinite(nvy) || !Number.isFinite(x[i]!) || !Number.isFinite(y[i]!)) {
        x[i] = f.w / 2;
        y[i] = f.h / 2;
        nvx = 0;
        nvy = 0;
      }
      vx[i] = nvx;
      vy[i] = nvy;
    }
  }
  for (let i = 0; i < n; i++) {
    const sp = Math.hypot(vx[i]!, vy[i]!);
    if (sp > fastest) fastest = sp;
  }
  if (fastest < SETTLE_SPEED) {
    for (let i = 0; i < n; i++) {
      vx[i] = vx[i]! * 0.85;
      vy[i] = vy[i]! * 0.85;
    }
  }
  f.calm = fastest < CALM_SPEED ? f.calm + frame : 0;
  return fastest;
}

/**
 * The water's outline as an SVG path (even-odd fill): the density grid from `fluidField` traced at
 * `level` (0..1 of the field inside the water; lower = fatter). Walls mirror the
 * particles so the water meets them flush; the card clips what lies beyond.
 */
const PAD = 3;

/** Splats the particles into the density grid once per frame (call before `fluidPath`). */
export function fluidField(f: Fluid) {
  "worklet";
  if (!f.ready) return;
  const c = f.cell;
  const pad = PAD;
  const nx = Math.ceil(f.w / c) + 1 + pad * 2;
  const ny = Math.ceil(f.h / c) + 1 + pad * 2;
  const ox = -pad * c;
  const oy = -pad * c;
  const field: number[] = new Array(nx * ny).fill(0);
  const R = f.splat;
  const R2 = R * R;
  const reach = Math.ceil(R / c);
  const splat = (sx: number, sy: number) => {
    const gi = Math.round((sx - ox) / c);
    const gj = Math.round((sy - oy) / c);
    for (let j = gj - reach; j <= gj + reach; j++) {
      if (j < 1 || j >= ny - 1) continue;
      const yy = oy + j * c - sy;
      for (let i = gi - reach; i <= gi + reach; i++) {
        if (i < 1 || i >= nx - 1) continue;
        const xx = ox + i * c - sx;
        const t = 1 - (xx * xx + yy * yy) / R2;
        if (t > 0) field[j * nx + i] = field[j * nx + i]! + t * t;
      }
    }
  };
  for (let p = 0; p < f.n; p++) {
    const px = f.x[p]!;
    const py = f.y[p]!;
    splat(px, py);
    // Mirror across nearby walls (and corners) so the water reaches them.
    const nearL = px < R;
    const nearR = px > f.w - R;
    const nearT = py < R;
    const nearB = py > f.h - R;
    if (nearL) splat(-px, py);
    if (nearR) splat(2 * f.w - px, py);
    if (nearT) splat(px, -py);
    if (nearB) splat(px, 2 * f.h - py);
    if (nearL && nearT) splat(-px, -py);
    if (nearR && nearT) splat(2 * f.w - px, -py);
    if (nearL && nearB) splat(-px, 2 * f.h - py);
    if (nearR && nearB) splat(2 * f.w - px, 2 * f.h - py);
  }
  f.field = field;
  f.fnx = nx;
  f.fny = ny;
}

export function fluidPath(f: Fluid, level: number): string {
  "worklet";
  if (!f.ready || f.n === 0 || f.field.length === 0) return "";
  const c = f.cell;
  const nx = f.fnx;
  const ny = f.fny;
  const ox = -PAD * c;
  const oy = -PAD * c;
  const field = f.field;
  const iso = f.inner * level;

  // Marching squares → segments between grid-edge crossings, keyed by edge id.
  const hCount = (nx - 1) * ny;
  const hid = (i: number, j: number) => j * (nx - 1) + i;
  const vid = (i: number, j: number) => hCount + j * nx + i;
  const ptX: Record<number, number> = {};
  const ptY: Record<number, number> = {};
  const lerp = (a: number, b: number) => (iso - a) / (b - a || 1e-9);
  const point = (e: number, i: number, j: number, horizontal: boolean) => {
    if (ptX[e] !== undefined) return;
    if (horizontal) {
      const a = field[j * nx + i]!;
      const b = field[j * nx + i + 1]!;
      ptX[e] = ox + (i + lerp(a, b)) * c;
      ptY[e] = oy + j * c;
    } else {
      const a = field[j * nx + i]!;
      const b = field[(j + 1) * nx + i]!;
      ptX[e] = ox + i * c;
      ptY[e] = oy + (j + lerp(a, b)) * c;
    }
  };
  const links: Record<number, number[]> = {};
  const link = (a: number, b: number) => {
    if (links[a] === undefined) links[a] = [];
    if (links[b] === undefined) links[b] = [];
    links[a]!.push(b);
    links[b]!.push(a);
  };
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const A = field[j * nx + i]! > iso ? 8 : 0;
      const B = field[j * nx + i + 1]! > iso ? 4 : 0;
      const C = field[(j + 1) * nx + i + 1]! > iso ? 2 : 0;
      const D = field[(j + 1) * nx + i]! > iso ? 1 : 0;
      const kase = A | B | C | D;
      if (kase === 0 || kase === 15) continue;
      const top = hid(i, j);
      const bottom = hid(i, j + 1);
      const left = vid(i, j);
      const right = vid(i + 1, j);
      const T = () => point(top, i, j, true);
      const Bo = () => point(bottom, i, j + 1, true);
      const L = () => point(left, i, j, false);
      const Ri = () => point(right, i + 1, j, false);
      const centre =
        (field[j * nx + i]! + field[j * nx + i + 1]! + field[(j + 1) * nx + i + 1]! + field[(j + 1) * nx + i]!) / 4 >
        iso;
      switch (kase) {
        case 1:
        case 14:
          L();
          Bo();
          link(left, bottom);
          break;
        case 2:
        case 13:
          Bo();
          Ri();
          link(bottom, right);
          break;
        case 3:
        case 12:
          L();
          Ri();
          link(left, right);
          break;
        case 4:
        case 11:
          T();
          Ri();
          link(top, right);
          break;
        case 6:
        case 9:
          T();
          Bo();
          link(top, bottom);
          break;
        case 7:
        case 8:
          T();
          L();
          link(top, left);
          break;
        case 5:
          T();
          Bo();
          L();
          Ri();
          if (centre) {
            link(left, top);
            link(right, bottom);
          } else {
            link(top, right);
            link(bottom, left);
          }
          break;
        case 10:
          T();
          Bo();
          L();
          Ri();
          if (centre) {
            link(top, right);
            link(bottom, left);
          } else {
            link(top, left);
            link(right, bottom);
          }
          break;
      }
    }
  }

  // Chain the segments into closed loops; draw each smoothly through its edge midpoints.
  const used: Record<number, boolean> = {};
  let d = "";
  for (const key in links) {
    const start = Number(key);
    if (used[start]) continue;
    const loop: number[] = [];
    let prev = -1;
    let cur = start;
    for (let guard = 0; guard < 100000; guard++) {
      used[cur] = true;
      loop.push(cur);
      const ns = links[cur]!;
      let nextE = -1;
      for (const e of ns) {
        if (e !== prev && !used[e]) {
          nextE = e;
          break;
        }
      }
      if (nextE === -1) break;
      prev = cur;
      cur = nextE;
    }
    if (loop.length < 3) continue;
    const k = loop.length;
    const X = (t: number) => ptX[loop[((t % k) + k) % k]!]!;
    const Y = (t: number) => ptY[loop[((t % k) + k) % k]!]!;
    d += `M${((X(k - 1) + X(0)) / 2).toFixed(1)} ${((Y(k - 1) + Y(0)) / 2).toFixed(1)}`;
    for (let t = 0; t < k; t++) {
      d += `Q${X(t).toFixed(1)} ${Y(t).toFixed(1)} ${((X(t) + X(t + 1)) / 2).toFixed(1)} ${((Y(t) + Y(t + 1)) / 2).toFixed(1)}`;
    }
    d += "Z";
  }
  // react-native-svg on Android closes the app on a NaN in a path (2026-12-02 crash): never draw one (or Infinity).
  return /[NI]/.test(d) ? "" : d;
}
