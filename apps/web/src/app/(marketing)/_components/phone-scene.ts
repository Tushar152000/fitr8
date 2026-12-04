import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MARK_LIME, MARK_SQUARE, MARK_STROKE } from "@/components/logo";

/**
 * The hero's phone as a real 3D model (Three.js, 2026-12-03, user: "make a three.js model for the
 * hero, use the iPhone Pro Max model"). Built from code, no model file: a 6.9-inch Pro Max-class
 * phone at its real proportions (77.6 × 163 × 8.25 mm; units here are centimetres) with a titanium
 * band, black glass front, the app recording playing on the screen, dynamic island, side buttons,
 * USB-C port, and on the back a frosted glass plate, the triple-camera plateau and the FITR8 mark.
 *
 * `createPhoneStage` renders it into a canvas with the same motion the CSS phone had
 * (`phone-showcase.tsx`): a fly-in with a short turn, a gentle sway, a pointer tilt, and on scroll
 * the phone turns a little and sinks (all small: see `REST_Y`). Reduced motion: a still phone showing
 * the poster frame.
 */

export const PHONE = { w: 7.76, h: 16.3, d: 0.825 } as const;
/** The rounded rim where the titanium band meets the glass. */
const EDGE = 0.1;
const CORNER = 1.12;
const BEZEL = 0.12;
const SCREEN = {
  w: PHONE.w - 2 * EDGE - 2 * BEZEL,
  h: PHONE.h - 2 * EDGE - 2 * BEZEL,
  r: CORNER - EDGE - BEZEL * 0.8,
} as const;
const FRONT_Z = PHONE.d / 2;
const BACK_Z = -PHONE.d / 2;

const deg = (d: number) => (d * Math.PI) / 180;

/**
 * A rounded rectangle centred on the origin. `k` sets how square the corners are: 0.5523 is a
 * circle; a bit more gives the "continuous" corners phones use.
 */
function roundedRect(w: number, h: number, r: number, k = 0.62): THREE.Shape {
  const [x0, x1, y0, y1] = [-w / 2, w / 2, -h / 2, h / 2];
  const c = r * k;
  const s = new THREE.Shape();
  s.moveTo(x0 + r, y0);
  s.lineTo(x1 - r, y0);
  s.bezierCurveTo(x1 - r + c, y0, x1, y0 + r - c, x1, y0 + r);
  s.lineTo(x1, y1 - r);
  s.bezierCurveTo(x1, y1 - r + c, x1 - r + c, y1, x1 - r, y1);
  s.lineTo(x0 + r, y1);
  s.bezierCurveTo(x0 + r - c, y1, x0, y1 - r + c, x0, y1 - r);
  s.lineTo(x0, y0 + r);
  s.bezierCurveTo(x0, y0 + r - c, x0 + r - c, y0, x0 + r, y0);
  return s;
}

/** A flat shape whose UVs span 0–1 across its box (ShapeGeometry's own UVs are raw coordinates). */
function flat(shape: THREE.Shape, w: number, h: number, segments = 24): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(shape, segments);
  const pos = g.getAttribute("position");
  const uv = g.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  return g;
}

/** A rounded slab with a bevelled edge and smooth normals (ExtrudeGeometry alone looks faceted). */
function slab(w: number, h: number, r: number, depth: number, bevel: number, curve = 28) {
  const g = new THREE.ExtrudeGeometry(roundedRect(w - 2 * bevel, h - 2 * bevel, r - bevel), {
    depth: Math.max(0.001, depth - 2 * bevel),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 6,
    curveSegments: curve,
  });
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  const merged = mergeVertices(g, 1e-4);
  g.dispose();
  merged.clearGroups();
  merged.computeVertexNormals();
  merged.translate(0, 0, -(depth - 2 * bevel) / 2); // centred on z
  return merged;
}

/** The FITR8 mark (white stroke, lime square) on a transparent square, for the back of the phone. */
function markTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const scale = (size * 0.92) / 718;
  ctx.translate((size - 718 * scale) / 2, (size - 711 * scale) / 2);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#d9d9de";
  ctx.fill(new Path2D(MARK_STROKE));
  ctx.fillStyle = MARK_LIME;
  ctx.fill(new Path2D(MARK_SQUARE));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

type PhoneModel = {
  group: THREE.Group;
  /** Shows a texture on the screen, cropped like `object-cover object-top`. */
  setScreen(tex: THREE.Texture, aspect: number): void;
  dispose(): void;
};

function buildPhone(): PhoneModel {
  const group = new THREE.Group();
  const textures: THREE.Texture[] = [];

  // Materials. Black titanium band, dark frosted glass back, glossy camera plateau.
  const titanium = new THREE.MeshPhysicalMaterial({
    color: 0x6b6a68,
    metalness: 1,
    roughness: 0.26,
    clearcoat: 0.4,
    clearcoatRoughness: 0.3,
  });
  const frontGlass = new THREE.MeshPhysicalMaterial({
    color: 0x030303,
    roughness: 0.08,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  });
  const backGlass = new THREE.MeshPhysicalMaterial({
    color: 0x232325,
    roughness: 0.5,
    clearcoat: 0.25,
    clearcoatRoughness: 0.6,
  });
  const plateauGlass = new THREE.MeshPhysicalMaterial({
    color: 0x1c1c1e,
    roughness: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  const lensGlass = new THREE.MeshPhysicalMaterial({
    color: 0x040508,
    roughness: 0.04,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
  });
  const lensCore = new THREE.MeshPhysicalMaterial({
    color: 0x0c1734,
    metalness: 0.6,
    roughness: 0.12,
    clearcoat: 1,
    iridescence: 0.6,
  });
  const black = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.6 });
  /** The island is a hole in the screen: pure black, never lit. */
  const island = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const sapphire = new THREE.MeshPhysicalMaterial({
    color: 0x1a1a1c,
    roughness: 0.05,
    clearcoat: 1,
  });
  const antenna = new THREE.MeshStandardMaterial({ color: 0x8d8a83, roughness: 0.7 });
  const flash = new THREE.MeshStandardMaterial({
    color: 0xe8e1c6,
    roughness: 0.35,
    emissive: 0x2a2618,
  });
  const screen = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  const markTex = markTexture();
  textures.push(markTex);
  const mark = new THREE.MeshStandardMaterial({
    map: markTex,
    transparent: true,
    alphaTest: 0.02,
    metalness: 0.7,
    roughness: 0.18,
  });

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, setup?: (m: THREE.Mesh) => void) => {
    const m = new THREE.Mesh(geo, mat);
    setup?.(m);
    group.add(m);
    return m;
  };

  // Body: the titanium band with rounded rims front and back.
  add(slab(PHONE.w, PHONE.h, CORNER, PHONE.d, EDGE), titanium);

  // Front: black glass, the screen inset by the bezel, the island.
  const glassW = PHONE.w - 2 * EDGE;
  const glassH = PHONE.h - 2 * EDGE;
  const glassShape = roundedRect(glassW, glassH, CORNER - EDGE);
  add(flat(glassShape, glassW, glassH, 32), frontGlass, (m) => (m.position.z = FRONT_Z + 0.002));
  const screenGeo = flat(roundedRect(SCREEN.w, SCREEN.h, SCREEN.r), SCREEN.w, SCREEN.h, 32);
  add(screenGeo, screen, (m) => (m.position.z = FRONT_Z + 0.004));
  const islandW = SCREEN.w * 0.27;
  const islandH = SCREEN.w * 0.077;
  add(flat(roundedRect(islandW, islandH, islandH / 2, 0.5523), islandW, islandH), island, (m) => {
    m.position.set(0, SCREEN.h / 2 - SCREEN.w * 0.028 - islandH / 2, FRONT_Z + 0.006);
  });

  // Back: frosted glass with the mark in the middle.
  add(flat(glassShape, glassW, glassH, 32), backGlass, (m) => {
    m.rotation.y = Math.PI;
    m.position.z = BACK_Z - 0.002;
  });
  add(new THREE.PlaneGeometry(1.7, 1.7), mark, (m) => {
    m.rotation.y = Math.PI;
    m.position.set(0, 0, BACK_Z - 0.004);
  });

  // Camera plateau, top-left as seen from the back (so +x in the phone's own frame).
  const P = 3.62;
  const PLATEAU_DEPTH = 0.12;
  const px = PHONE.w / 2 - EDGE - 0.26 - P / 2;
  const py = PHONE.h / 2 - EDGE - 0.26 - P / 2;
  add(slab(P, P, 0.9, PLATEAU_DEPTH, 0.04, 20), plateauGlass, (m) => {
    m.position.set(px, py, BACK_Z - PLATEAU_DEPTH / 2 + 0.01);
  });
  const plateauFace = BACK_Z - PLATEAU_DEPTH + 0.01;
  // `u` runs to the right as seen from the back, which is −x in the phone's frame.
  const onPlateau = (u: number, v: number, z: number) => new THREE.Vector3(px - u, py + v, z);

  const RING = 0.72;
  const RING_DEPTH = 0.17;
  const ringGeo = new THREE.CylinderGeometry(RING, RING, RING_DEPTH, 56, 1);
  ringGeo.rotateX(Math.PI / 2);
  const discGeo = new THREE.CircleGeometry(RING - 0.12, 56);
  discGeo.rotateY(Math.PI);
  const coreGeo = new THREE.CircleGeometry(0.3, 40);
  coreGeo.rotateY(Math.PI);
  for (const [u, v] of [
    [-0.82, 0.82],
    [-0.82, -0.82],
    [0.84, 0],
  ] as const) {
    const ringZ = plateauFace - RING_DEPTH / 2 + 0.005;
    const face = plateauFace - RING_DEPTH + 0.005;
    add(ringGeo, titanium, (m) => m.position.copy(onPlateau(u, v, ringZ)));
    add(discGeo, lensGlass, (m) => m.position.copy(onPlateau(u, v, face - 0.002)));
    add(coreGeo, lensCore, (m) => m.position.copy(onPlateau(u, v, face - 0.004)));
  }
  add(new THREE.CircleGeometry(0.21, 32).rotateY(Math.PI), flash, (m) => {
    m.position.copy(onPlateau(0.98, 1.06, plateauFace - 0.002));
  });
  add(new THREE.CircleGeometry(0.22, 32).rotateY(Math.PI), lensGlass, (m) => {
    m.position.copy(onPlateau(0.98, -1.06, plateauFace - 0.002));
  });
  add(new THREE.CircleGeometry(0.05, 16).rotateY(Math.PI), black, (m) => {
    m.position.copy(onPlateau(0.3, 1.25, plateauFace - 0.002));
  });

  // Side buttons: action + volume on the left, power and camera control on the right.
  const button = (x: number, y: number, len: number, out: number, mat: THREE.Material) => {
    const thick = 0.12;
    add(new RoundedBoxGeometry(thick, len, 0.3, 3, 0.05), mat, (m) => {
      m.position.set(x < 0 ? x - out + thick / 2 : x + out - thick / 2, y, 0);
    });
  };
  const L = -PHONE.w / 2;
  const R = PHONE.w / 2;
  button(L, 4.9, 0.75, 0.05, titanium);
  button(L, 3.55, 1.25, 0.05, titanium);
  button(L, 2.05, 1.25, 0.05, titanium);
  button(R, 3.1, 1.9, 0.05, titanium);
  button(R, -1.3, 1.45, 0.012, sapphire);

  // Antenna lines across the band, and the USB-C port.
  const bandDepth = PHONE.d - 2 * EDGE;
  for (const x of [L, R]) {
    for (const y of [PHONE.h / 2 - 1.5, -PHONE.h / 2 + 1.5]) {
      add(new THREE.BoxGeometry(0.02, 0.05, bandDepth), antenna, (m) => {
        m.position.set(x + (x < 0 ? 0.004 : -0.004), y, 0);
      });
    }
  }
  add(new RoundedBoxGeometry(0.9, 0.06, 0.26, 3, 0.025), black, (m) => {
    m.position.set(0, -PHONE.h / 2 + 0.024, 0);
  });

  let screenTex: THREE.Texture | null = null;
  return {
    group,
    setScreen(tex, aspect) {
      const target = SCREEN.w / SCREEN.h;
      tex.repeat.set(1, 1);
      tex.offset.set(0, 0);
      if (aspect > target) {
        tex.repeat.x = target / aspect;
        tex.offset.x = (1 - tex.repeat.x) / 2;
      } else {
        tex.repeat.y = aspect / target;
        tex.offset.y = 1 - tex.repeat.y; // keep the top (the status bar)
      }
      screen.map = tex;
      screen.color.set(0xffffff);
      screen.needsUpdate = true;
      if (screenTex && screenTex !== tex) screenTex.dispose();
      screenTex = tex;
    },
    dispose() {
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          geos.add(o.geometry);
          mats.add(o.material as THREE.Material);
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      screenTex?.dispose();
    },
  };
}

/**
 * Rotation is kept small (2026-12-04, user: "it rotates too much"): rests turned 8° away, sways
 * ±5° around that, spins only 40° on the way in, turns 30° on scroll (no flip to the back).
 */
const REST_Y = deg(-8);
const ENTER_TURN = deg(-40);
const SWAY = deg(5);
const ENTER_S = 1.8;
const ORBIT_S = 14;
/** How far down the page the scroll-driven turn plays out (px). */
const SCROLL_SPAN = 700;
/** On scroll the phone turns a little away as it sinks. */
const SCROLL_TURN = deg(30);
const FOV = 30;
/** World units of height the canvas shows: the phone fills ~81% of it (2026-12-03, user: "scale up the mobile"). */
const VIEW_H = PHONE.h / 0.81;

export type PhoneStage = { dispose(): void };

export function createPhoneStage(
  canvas: HTMLCanvasElement,
  opts: { reduced: boolean; video: string; poster: string; onReady: () => void },
): PhoneStage {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envMap = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
  scene.environment = envMap;
  scene.environmentIntensity = 0.85;

  // A white key light, and lime rim lights from behind so the titanium edge glows in brand colour.
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(6, 9, 12);
  const rimL = new THREE.DirectionalLight(0xc6e04a, 3.2);
  rimL.position.set(-10, 4, -6);
  const rimR = new THREE.DirectionalLight(0xc6e04a, 1.6);
  rimR.position.set(10, -3, -8);
  scene.add(key, rimL, rimR);

  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 200);
  camera.position.z = VIEW_H / 2 / Math.tan(deg(FOV / 2));

  const phone = buildPhone();
  scene.add(phone.group);
  phone.group.rotation.y = REST_Y;

  let disposed = false;
  let raf = 0;
  let visible = true;
  let start = 0;
  let last = 0;

  // Poster first (it's also the still frame for reduced motion), then the video once it plays.
  let posterReady = false;
  new THREE.TextureLoader().load(opts.poster, (tex) => {
    if (disposed) return tex.dispose();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const img = tex.image as HTMLImageElement;
    phone.setScreen(tex, img.width / img.height);
    posterReady = true;
    start = performance.now();
    opts.onReady();
    kick();
  });

  let video: HTMLVideoElement | null = null;
  if (!opts.reduced) {
    video = document.createElement("video");
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.preload = "auto";
    video.src = opts.video;
    video.addEventListener(
      "playing",
      () => {
        if (disposed || !video) return;
        const tex = new THREE.VideoTexture(video);
        tex.colorSpace = THREE.SRGBColorSpace;
        phone.setScreen(tex, video.videoWidth / video.videoHeight);
      },
      { once: true },
    );
    // Refused (Low Power Mode, data saver): the poster stays.
    video.play().catch(() => {});
  }

  // Scroll and pointer targets; the phone eases toward them each frame.
  let scrollTarget = 0;
  let scroll = Math.min(1, Math.max(0, window.scrollY / SCROLL_SPAN));
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  const onScroll = () => {
    scrollTarget = Math.min(1, Math.max(0, window.scrollY / SCROLL_SPAN));
    kick();
  };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const r = canvas.getBoundingClientRect();
    const x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2));
    const y = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2));
    tilt.ty = x * deg(5);
    tilt.tx = y * deg(2);
  };
  const onLeave = () => {
    tilt.tx = tilt.ty = 0;
  };
  scrollTarget = scroll;

  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    kick();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  const io = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    kick();
  });
  io.observe(canvas);

  function pose(now: number, dt: number) {
    const g = phone.group;
    if (opts.reduced) {
      g.rotation.set(0, REST_Y, 0);
      g.position.set(0, 0, 0);
      g.scale.setScalar(1);
      return;
    }
    const t = (now - start) / 1000;
    const p = Math.min(1, t / ENTER_S);
    const ease = 1 - Math.pow(1 - p, 4);
    const away = 1 - ease;

    const o = Math.max(0, t - ENTER_S);
    const phase = (o / ORBIT_S) * Math.PI * 2;
    const orbit = SWAY * Math.sin(phase);
    const float = Math.sin(phase * 2) * 0.12;

    scroll += (scrollTarget - scroll) * (1 - Math.exp(-dt * 5.5));
    if (Math.abs(scrollTarget - scroll) < 0.0005) scroll = scrollTarget;
    const e = scroll * scroll * (3 - 2 * scroll);

    const k = 1 - Math.exp(-dt * 6);
    tilt.x += (tilt.tx - tilt.x) * k;
    tilt.y += (tilt.ty - tilt.y) * k;

    const turn = REST_Y + away * ENTER_TURN + orbit + e * SCROLL_TURN + tilt.y;
    g.rotation.set(tilt.x + deg(1) * Math.cos(phase), turn, 0);
    g.position.set(0, away * -3 + float - e * 1.4, away * -30);
    g.scale.setScalar((0.7 + 0.3 * ease) * (1 - e * 0.1));
  }

  function frame(now: number) {
    raf = 0;
    if (disposed) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    pose(now, dt);
    renderer.render(scene, camera);
    // Keep drawing while it moves (always, with motion on: the orbit and the video never stop).
    if (!opts.reduced && visible && posterReady) raf = requestAnimationFrame(frame);
  }

  function kick() {
    if (disposed || raf) return;
    if (!visible && !opts.reduced) return;
    last = 0;
    raf = requestAnimationFrame(frame);
  }

  if (!opts.reduced) {
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointer);
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onLeave);
  }

  return {
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onLeave);
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      phone.dispose();
      envMap.dispose();
      renderer.dispose();
    },
  };
}
