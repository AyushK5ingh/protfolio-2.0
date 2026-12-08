/* =====================================================================
   "AKS16": a procedurally modelled open-wheel race car that drives the
   home page. No external model files: every part is built from three.js
   primitives below, so the livery follows the site theme.

   Desktop (>= 1100px): the canvas is fixed behind the page and the car's
   position, size and heading are keyframed to scroll. It starts big in
   the hero, spins into the left margin, zooms close and back out between
   sections, and comes back large at Contact.
   Smaller screens: it lives in the hero and spins as you scroll.
   Reduced motion: one static frame.

   Optional .glb models (see README): one is picked at random per visit
   and can be swapped live. Each keeps its own materials/livery unless
   told to recolour. Lighting is a studio rig built in code (no HDRI
   downloads), with real soft shadows and neutral tone mapping.
   ===================================================================== */
import {
  BackSide,
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  ShadowMaterial,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { fetchWithProgress } from './fetch-progress';

// Decode meshopt-compressed geometry in Web Workers instead of on the main thread.
(MeshoptDecoder as unknown as { useWorkers?: (n: number) => void }).useWorkers?.(Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)));
/** give the main thread back to the browser between heavy steps (keeps input and scrolling responsive) */
const yieldToMain = () =>
  new Promise<void>((r) => {
    const sched = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
    if (sched?.yield) sched.yield().then(r);
    else setTimeout(r, 0);
  });

export type ModelSpec = {
  url: string;
  /** recolour materials named "paint" to the site theme (default: keep the model's livery) */
  recolor?: boolean;
  /** extra heading correction in degrees if auto-orientation picks the wrong end */
  yaw?: number;
  /** regex (string) of extra material/mesh names to hide, e.g. sponsor decals */
  hide?: string;
  /** override the credit line read from the file */
  credit?: string;
  /** brightness for this model (tone-mapping exposure), default 1 */
  exposure?: number;
  /** fixed body colour (e.g. "#16171a") for models whose paint did not survive export */
  paint?: string;
  /**
   * Per-material fixes, keyed by a regex on the material name, e.g. game-ripped cars whose body
   * colour was set at runtime and exported as pure black: { "Coloured": { color: "#1d2026" } }
   */
  tune?: Record<string, { color?: string; metalness?: number; roughness?: number; lift?: number; env?: number }>;
  /** ground-shadow strength for this model (multiplier), default 1 */
  shadow?: number;
};
type Opts = {
  reduce: boolean;
  models?: ModelSpec[];
  onModel?: (info: { credit: string; index: number; count: number }) => void;
  /** first model to show, with its download already in flight (started before three.js loaded) */
  initial?: { index: number; buffer: Promise<ArrayBuffer> };
  /** download progress of the first model, 0–1 */
  onProgress?: (fraction: number) => void;
  /** called once the first car (model or built-in fallback) is on screen */
  onReady?: () => void;
  /** keep the first car off-stage once it is ready; it enters when rollIn() is called */
  holdOffstage?: boolean;
};
export type CarHandle = { dispose: () => void; next: () => void; rollIn: () => Promise<void> };
type Pose = { x: number; y: number; size: number; yaw: number; pitch: number; kerb: number };

const CAR_LENGTH = 5.4; // world units, used to size the car on screen
const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

export function mountCar3D(container: HTMLElement, { reduce, models = [], onModel, initial, onProgress, onReady, holdOffstage }: Opts): CarHandle {
  let disposed = false;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  container.append(canvas);

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    container.classList.add('no-webgl');
    canvas.remove();
    return { dispose: () => {}, next: () => {}, rollIn: async () => {} };
  }
  // GPU-compressed (KTX2 / Basis) textures: transcoded in a worker to whatever the GPU supports.
  // Its transcoder is fetched right away, before the (slow) scene setup below, so it downloads
  // alongside the first car instead of after it.
  const ktx2Loader = new KTX2Loader().setTranscoderPath('/basis/').detectSupport(renderer);
  if (models.length) void ktx2Loader.init().catch(() => {});
  // Sharp on high-density desktop screens; phones stay at 1.5. Adaptive quality drops to 1 if slow.
  renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth >= 1100 ? 2 : 1.5));
  // Khronos PBR Neutral: keeps reds red (ACES pushes them orange), reads like a product shot
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  // Shader error checks force synchronous compile/link (blocking the main thread for 100s of ms).
  // Keep them while developing; production lets the driver compile in parallel.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);

  /* Studio lighting rig, rendered once into an environment map: a big
     overhead softbox, long side strips (the classic car-render reflections),
     a key panel and a rim panel. Dark theme swaps in warm sunset panels. */
  let envTex: { dispose: () => void } | null = null;
  const buildStudio = (dark: boolean) => {
    const studio = new Scene();
    const geos: BufferGeometry[] = [];
    const mats: Material[] = [];
    const room = new BoxGeometry(40, 18, 40);
    geos.push(room);
    const roomMat = new MeshBasicMaterial({ color: dark ? 0x1c0c09 : 0x77777b, side: BackSide });
    mats.push(roomMat);
    const roomMesh = new Mesh(room, roomMat);
    roomMesh.position.y = 6;
    studio.add(roomMesh);
    const panel = (w: number, h: number, color: number, power: number, pos: [number, number, number], rot: [number, number, number]) => {
      const g = new PlaneGeometry(w, h);
      const m = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide });
      geos.push(g);
      mats.push(m);
      const p = new Mesh(g, m);
      p.position.set(...pos);
      p.rotation.set(...rot);
      studio.add(p);
    };
    const warm = dark ? 0xff6a3d : 0xffffff;
    panel(16, 5, 0xffffff, dark ? 1.4 : 4.2, [0, 13, 0], [Math.PI / 2, 0, 0]); // overhead softbox
    panel(22, 1.1, 0xffffff, dark ? 1.0 : 3.2, [0, 5, -12], [0, 0, 0]); // side strip
    panel(22, 1.1, 0xffffff, dark ? 1.0 : 3.2, [0, 5, 12], [0, Math.PI, 0]); // side strip
    panel(6, 6, warm, dark ? 7 : 3.4, [12, 6, 7], [0, -Math.PI / 3, 0]); // key
    panel(8, 3, dark ? 0xe8243c : 0xfff3ea, dark ? 7 : 1.4, [-13, 3, -7], [0, Math.PI / 3, 0]); // rim
    panel(30, 30, dark ? 0x1a0805 : 0x9a9a9a, dark ? 0.35 : 0.6, [0, -0.2, 0], [-Math.PI / 2, 0, 0]); // floor bounce
    panel(18, 6, 0xffffff, dark ? 0.9 : 1.6, [0, 4, 16], [0, Math.PI, 0]); // front fill (toward the camera)
    const tex = pmrem.fromScene(studio, 0.02).texture;
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    envTex?.dispose();
    envTex = tex;
    scene.environment = tex;
  };

  const camera = new PerspectiveCamera(30, 1, 0.1, 200);
  const CAM_D = 22;
  camera.position.set(0, 0, CAM_D);

  const hemi = new HemisphereLight(0xffffff, 0x222222, 0.6);
  const key = new DirectionalLight(0xffffff, 2.2);
  key.castShadow = true;
  key.shadow.mapSize.set(innerWidth < 900 ? 1024 : 2048, innerWidth < 900 ? 1024 : 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 4;
  const rim = new DirectionalLight(0xff6a3d, 0);
  rim.position.set(-6, 3, -6);
  scene.add(hemi, key, key.target, rim);

  /* ---------------------------------------------------------------
     Scene graph: stage (screen position + scale) → tilt (pitch) →
     yawG (heading) → car (+ kerb + shadow)
     --------------------------------------------------------------- */
  const stage = new Group();
  const tilt = new Group();
  const yawG = new Group();
  stage.add(tilt);
  tilt.add(yawG);
  scene.add(stage);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x);

  /* ---------- materials ---------- */
  const paint = track(new MeshPhysicalMaterial({ color: 0xd2232a, roughness: 0.42, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 }));
  const white = track(new MeshPhysicalMaterial({ color: 0xf3f0ec, roughness: 0.35, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.1 }));
  const carbon = track(new MeshStandardMaterial({ color: 0x141414, roughness: 0.45, metalness: 0.35 }));
  const rubber = track(new MeshStandardMaterial({ color: 0x111111, roughness: 0.92, metalness: 0 }));
  const rimMat = track(new MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.25, metalness: 0.9 }));
  const visor = track(new MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.1, metalness: 0.6 }));
  const glow = track(new MeshBasicMaterial({ color: 0xff3030 }));

  const car = new Group();
  car.position.x = -0.35; // centre the model's length on the origin
  yawG.add(car);
  const driveG = new Group(); // loaded models live here; animated during car swaps
  yawG.add(driveG);

  const add = (geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0, parent: Object3D = car) => {
    track(geo);
    const m = new Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const box = (sx: number, sy: number, sz: number, mat: Material, x: number, y: number, z: number, rz = 0) => {
    const m = add(new BoxGeometry(sx, sy, sz), mat, x, y, z);
    m.rotation.z = rz;
    return m;
  };
  const rod = (a: Vector3, b: Vector3, r: number, mat: Material) => {
    const len = a.distanceTo(b);
    const m = add(new CylinderGeometry(r, r, len, 8), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize());
    return m;
  };
  const profile = (pts: [number, number][]) => {
    const s = new Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    pts.slice(1).forEach(([x, y]) => s.lineTo(x, y));
    s.closePath();
    return s;
  };

  /* ---------- monocoque + nose (side profile, extruded, then tapered) ---------- */
  const bodyShape = profile([
    [-2.05, 0.18], [-2.05, 0.42], [-1.4, 0.56], [-0.9, 0.8], [-0.45, 0.99], [-0.22, 0.99],
    [-0.08, 0.72], [0.55, 0.67], [0.78, 0.63], [1.6, 0.48], [2.45, 0.3], [2.62, 0.24], [2.56, 0.17], [1.2, 0.2],
  ]);
  const bodyGeo = new ExtrudeGeometry(bodyShape, { depth: 0.56, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 4, curveSegments: 8 });
  bodyGeo.translate(0, 0, -0.28);
  {
    const p = bodyGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const t = x > 0.6 ? lerp(1, 0.42, clamp((x - 0.6) / 2.0, 0, 1)) : x < -1.2 ? lerp(1, 0.68, clamp((-1.2 - x) / 0.85, 0, 1)) : 1;
      p.setZ(i, p.getZ(i) * t);
    }
    bodyGeo.computeVertexNormals();
  }
  add(bodyGeo, paint);

  // cockpit opening, driver
  const cockpit = add(new SphereGeometry(1, 24, 12), carbon, 0.25, 0.69, 0);
  cockpit.scale.set(0.38, 0.06, 0.24);
  add(new SphereGeometry(0.15, 24, 16), white, 0.12, 0.8, 0);
  const visorM = add(new SphereGeometry(0.152, 24, 16, -0.9, 1.8, 1.2, 0.5), visor, 0.12, 0.8, 0);
  visorM.rotation.y = Math.PI / 2;
  // airbox intake
  box(0.04, 0.17, 0.2, carbon, -0.2, 0.9, 0);

  /* ---------- sidepods (white) ---------- */
  const podShape = profile([[-1.5, 0.18], [-1.5, 0.34], [-0.6, 0.54], [0.5, 0.58], [0.7, 0.5], [0.7, 0.2]]);
  for (const side of [-1, 1]) {
    const g = new ExtrudeGeometry(podShape, { depth: 0.32, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3 });
    g.translate(0, 0, side > 0 ? 0.3 : -0.62);
    add(g, white);
    box(0.05, 0.26, 0.3, carbon, 0.73, 0.38, side * 0.47); // intake mouth
    box(0.12, 0.05, 0.05, carbon, 0.55, 0.77, side * 0.42); // mirror
  }

  /* ---------- floor ---------- */
  box(4.1, 0.04, 1.5, carbon, -0.25, 0.14, 0);

  /* ---------- front wing ---------- */
  box(0.6, 0.035, 1.95, carbon, 2.58, 0.1, 0);
  box(0.38, 0.03, 1.75, paint, 2.42, 0.19, 0, 0.28);
  for (const side of [-1, 1]) {
    box(0.7, 0.26, 0.03, carbon, 2.55, 0.18, side * 0.98);
    box(0.05, 0.16, 0.04, carbon, 2.35, 0.22, side * 0.12);
  }

  /* ---------- rear wing ---------- */
  box(0.5, 0.04, 1.08, carbon, -2.0, 0.98, 0);
  box(0.34, 0.035, 1.08, paint, -1.84, 1.1, 0, -0.38);
  box(0.36, 0.03, 0.9, carbon, -2.05, 0.46, 0);
  box(0.24, 0.48, 0.05, carbon, -2.0, 0.72, 0);
  for (const side of [-1, 1]) box(0.78, 0.66, 0.035, carbon, -1.95, 0.82, side * 0.55);
  // shark fin
  box(1.2, 0.2, 0.02, paint, -1.25, 0.9, 0, -0.14);
  // rain light
  add(new BoxGeometry(0.04, 0.08, 0.16), glow, -2.08, 0.52, 0);

  /* ---------- halo ---------- */
  const haloCurve = new CatmullRomCurve3([
    new Vector3(-0.12, 0.72, -0.26), new Vector3(-0.05, 0.94, -0.27), new Vector3(0.25, 0.99, -0.22),
    new Vector3(0.46, 0.97, 0), new Vector3(0.25, 0.99, 0.22), new Vector3(-0.05, 0.94, 0.27), new Vector3(-0.12, 0.72, 0.26),
  ]);
  add(new TubeGeometry(haloCurve, 48, 0.032, 10, false), carbon);
  rod(new Vector3(0.46, 0.97, 0), new Vector3(0.64, 0.67, 0), 0.03, carbon);

  /* ---------- race number decals ---------- */
  const decalCanvas = document.createElement('canvas');
  decalCanvas.width = 512;
  decalCanvas.height = 192;
  const decalTex = track(new CanvasTexture(decalCanvas));
  decalTex.colorSpace = SRGBColorSpace;
  const decalMat = track(new MeshBasicMaterial({ map: decalTex, transparent: true, side: DoubleSide, depthWrite: false }));
  const drawDecal = () => {
    const c = decalCanvas.getContext('2d')!;
    c.clearRect(0, 0, 512, 192);
    c.fillStyle = '#ffffff';
    c.font = 'italic 700 120px Georgia, "Times New Roman", serif';
    c.textBaseline = 'middle';
    c.fillText('aks', 24, 92);
    c.font = '600 54px ui-monospace, Consolas, monospace';
    c.fillText('26', 330, 100);
    decalTex.needsUpdate = true;
  };
  drawDecal();
  for (const side of [-1, 1]) {
    const d = add(new PlaneGeometry(0.9, 0.34), decalMat, -0.95, 0.62, side * 0.345);
    d.rotation.y = side > 0 ? 0 : Math.PI;
  }
  // number on the nose, following its downward slope
  const noseMount = new Group();
  noseMount.position.set(1.95, 0.485, 0);
  noseMount.rotation.z = -0.21;
  car.add(noseMount);
  const noseNum = add(new PlaneGeometry(0.6, 0.22), decalMat, 0, 0, 0, noseMount);
  noseNum.rotation.x = -Math.PI / 2;

  /* ---------- wheels ---------- */
  type Wheel = { steer: Group; spin: Group; front: boolean };
  const wheels: Wheel[] = [];
  let activeWheels: Wheel[] = wheels;
  const modelPaint: MeshStandardMaterial[] = [];
  const makeWheel = (x: number, z: number, w: number, r: number, front: boolean) => {
    const steer = new Group();
    steer.position.set(x, r, z);
    car.add(steer);
    const spin = new Group();
    steer.add(spin);
    const tyre = add(new CylinderGeometry(r, r, w, 40), rubber, 0, 0, 0, spin);
    tyre.rotation.x = Math.PI / 2;
    const rimM = add(new CylinderGeometry(r * 0.66, r * 0.66, w + 0.012, 28), rimMat, 0, 0, 0, spin);
    rimM.rotation.x = Math.PI / 2;
    const out = Math.sign(z) * (w / 2 + 0.008);
    const band = add(new TorusGeometry(r * 0.8, 0.014, 8, 48), paint, 0, 0, out, spin);
    band.rotation.y = 0;
    for (let k = 0; k < 5; k++) {
      const spoke = add(new BoxGeometry(r * 1.15, 0.04, 0.02), carbon, 0, 0, out * 1.02, spin);
      spoke.rotation.z = (k / 5) * Math.PI;
    }
    const nut = add(new CylinderGeometry(0.05, 0.05, 0.05, 12), paint, 0, 0, out * 1.04, spin);
    nut.rotation.x = Math.PI / 2;
    // suspension
    const hub = new Vector3(x, r, z * 0.82);
    rod(new Vector3(x + (front ? -0.25 : 0.25), 0.32, Math.sign(z) * 0.28), hub, 0.018, carbon);
    rod(new Vector3(x + (front ? 0.2 : -0.2), 0.46, Math.sign(z) * 0.26), hub.clone().setY(r + 0.08), 0.018, carbon);
    wheels.push({ steer, spin, front });
  };
  makeWheel(1.85, 0.86, 0.3, 0.34, true);
  makeWheel(1.85, -0.86, 0.3, 0.34, true);
  makeWheel(-1.55, 0.84, 0.4, 0.36, false);
  makeWheel(-1.55, -0.84, 0.4, 0.36, false);

  /* ---------- kerb + contact shadow ---------- */
  const kerbCanvas = document.createElement('canvas');
  kerbCanvas.width = 256;
  kerbCanvas.height = 32;
  {
    const c = kerbCanvas.getContext('2d')!;
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? '#f3f0ec' : '#d2232a';
      c.fillRect(i * 32, 0, 32, 32);
    }
  }
  const kerbTex = track(new CanvasTexture(kerbCanvas));
  kerbTex.colorSpace = SRGBColorSpace;
  kerbTex.wrapS = RepeatWrapping;
  kerbTex.repeat.set(4.2, 1);
  const fadeCanvas = document.createElement('canvas');
  fadeCanvas.width = 256;
  fadeCanvas.height = 1;
  {
    const c = fadeCanvas.getContext('2d')!;
    const g = c.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, '#000');
    g.addColorStop(0.35, '#fff');
    g.addColorStop(0.65, '#fff');
    g.addColorStop(1, '#000');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 1);
  }
  const fadeTex = track(new CanvasTexture(fadeCanvas));
  const kerbMat = track(new MeshBasicMaterial({ map: kerbTex, alphaMap: fadeTex, transparent: true, depthWrite: false }));
  for (const side of [-1, 1]) {
    const k = add(new PlaneGeometry(9.5, 0.3), kerbMat, 0, 0.002, side * 1.35, yawG);
    k.rotation.x = -Math.PI / 2;
  }
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 128;
  {
    const c = shadowCanvas.getContext('2d')!;
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  }
  const shadowTex = track(new CanvasTexture(shadowCanvas));
  const shadowMat = track(new MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  const shadow = add(new PlaneGeometry(6.6, 2.8), shadowMat, 0, 0.001, 0, yawG);
  shadow.rotation.x = -Math.PI / 2;
  // real cast shadow from the key light, on an invisible ground that only shows shadow
  const groundMat = track(new ShadowMaterial({ opacity: 0.32, depthWrite: false }));
  const ground = add(new PlaneGeometry(16, 9), groundMat, 0, 0.003, 0, yawG);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  car.traverse((o) => { if ((o as Mesh).isMesh) (o as Mesh).castShadow = true; });

  /* ---------- theme ---------- */
  let shadowBoost = 1; // per-model ground-shadow strength
  const readTheme = () => {
    const cs = getComputedStyle(document.documentElement);
    const accent = new Color(cs.getPropertyValue('--accent').trim() || '#d2232a');
    const dark = document.documentElement.dataset.theme === 'dark';
    paint.color.copy(dark ? new Color('#e8243c') : accent);
    modelPaint.forEach((m) => m.color.copy(paint.color));
    rim.intensity = dark ? 3 : 0;
    key.intensity = dark ? 2.2 : 2.6;
    key.color.set(dark ? 0xffb38a : 0xffffff);
    hemi.intensity = dark ? 0.25 : 0.35;
    scene.environmentIntensity = dark ? 1.1 : 1;
    glow.color.set(dark ? 0xff5a36 : 0xff2a2a);
    shadowMat.opacity = Math.min(1, (dark ? 0.85 : 0.55) * shadowBoost);
    if (key.castShadow) groundMat.opacity = Math.min(0.9, (dark ? 0.5 : 0.3) * shadowBoost);
    if (dark !== studioDark) {
      studioDark = dark;
      buildStudio(dark);
    }
  };
  let studioDark: boolean | null = null;
  readTheme();
  const themeObs = new MutationObserver(() => { readTheme(); dirty = true; if (reduce) render(); });
  themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  // a spec callout finished typing (Finale.astro): redraw so its leader line appears
  const onCalloutDone = () => { dirty = true; };
  addEventListener('callout:done', onCalloutDone);

  /* ---------------------------------------------------------------
     Scroll choreography
     --------------------------------------------------------------- */
  const desktopMQ = matchMedia('(min-width: 1100px)');
  const isFixed = () => desktopMQ.matches && !reduce;
  if (reduce) container.classList.add('is-static');

  const docTop = (sel: string) => {
    const el = document.querySelector(sel);
    return el ? el.getBoundingClientRect().top + scrollY : null;
  };
  const marginInfo = () => {
    const m = document.querySelector('.section .margin');
    if (!m) return { x: 0.16, size: 0.2 };
    const r = m.getBoundingClientRect();
    return { x: (r.left + r.width / 2) / innerWidth, size: (r.width * 1.05) / innerWidth };
  };

  const heroPose: Pose = { x: 0.69, y: 0.47, size: 0.5, yaw: -0.62, pitch: 0.3, kerb: 1 };
  let keys: Array<{ at: number; pose: Pose }> = [];
  const buildKeys = () => {
    const vh = innerHeight;
    const max = Math.max(1, document.documentElement.scrollHeight - vh);
    const m = marginInfo();
    const sec = (id: string) => docTop(`#${id}`);
    const k: Array<{ at: number; pose: Pose }> = [{ at: 0, pose: heroPose }];
    const push = (at: number | null, pose: Partial<Pose>) => {
      if (at == null) return;
      const prev = k[k.length - 1].pose;
      k.push({ at: clamp(at, k[k.length - 1].at + 1, max), pose: { ...prev, ...pose } });
    };
    const work = sec('work'), projects = sec('projects'), oss = sec('open-source'), about = sec('about'), contact = sec('contact');
    // full spin while shrinking into the margin
    push(work != null ? work - vh * 0.25 : null, { x: m.x, y: 0.58, size: m.size, yaw: heroPose.yaw + TAU, pitch: 0.42, kerb: 0 });
    // close-up, then back out, at each section change
    if (work != null && projects != null) push((work + projects) / 2, { size: m.size * 1.45, yaw: heroPose.yaw + TAU + Math.PI * 0.75, pitch: 0.28, x: m.x - 0.02 });
    push(projects != null ? projects - vh * 0.2 : null, { size: m.size, yaw: heroPose.yaw + TAU * 1.5, pitch: 0.5, x: m.x, y: 0.55 });
    if (projects != null && oss != null) push((projects + oss) / 2, { size: m.size * 1.5, yaw: heroPose.yaw + TAU * 2, pitch: 0.22, x: m.x - 0.02, y: 0.5 });
    push(oss != null ? oss - vh * 0.2 : null, { size: m.size, yaw: heroPose.yaw + TAU * 2.5, pitch: 0.55, x: m.x, y: 0.6 });
    push(about != null ? about - vh * 0.2 : null, { size: m.size * 1.35, yaw: heroPose.yaw + TAU * 3, pitch: 0.3, x: m.x - 0.01, y: 0.5 });
    // park in Contact's empty margin, nose pointing right, kerbs back
    push(contact != null ? contact - vh * 0.45 : null, { x: m.x, y: 0.6, size: m.size * 1.35, yaw: TAU * 4, pitch: 0.26, kerb: 1 });
    // finale: the spec sheet pins full-screen; the car takes centre stage and does a slow
    // showroom turn across the pinned scroll distance
    const spec = sec('spec');
    if (spec != null) {
      const specEnd = spec + (document.getElementById('spec')?.offsetHeight ?? vh * 2.6) - vh;
      push(spec - vh * 0.1, { x: 0.5, y: 0.56, size: 0.5, yaw: TAU * 4 + 0.6, pitch: 0.24, kerb: 0 });
      push(spec + vh * 0.25, { x: 0.5, y: 0.57, size: 0.52, yaw: TAU * 4 + 1.4, pitch: 0.26, kerb: 0 });
      push(specEnd, { x: 0.5, y: 0.57, size: 0.52, yaw: TAU * 5 + 0.6, pitch: 0.32, kerb: 0 });
      // after the stage un-pins the car follows it up the page (see stageFollow in the loop)
      push(max, { x: 0.5, y: 0.57, size: 0.52, yaw: TAU * 5 + 0.75, pitch: 0.32, kerb: 0 });
    } else {
      push(max, { x: 0.93, y: 0.95, size: 0.09, yaw: TAU * 4 + 0.15, pitch: 0.2, kerb: 0.6 });
    }
    keys = k;
  };

  const poseAt = (y: number): Pose => {
    if (!keys.length) return heroPose;
    if (y <= keys[0].at) return keys[0].pose;
    for (let i = 1; i < keys.length; i++) {
      if (y <= keys[i].at) {
        const a = keys[i - 1], b = keys[i];
        const t = smooth(clamp((y - a.at) / (b.at - a.at), 0, 1));
        const p = {} as Pose;
        (Object.keys(a.pose) as (keyof Pose)[]).forEach((k) => (p[k] = lerp(a.pose[k], b.pose[k], t)));
        return p;
      }
    }
    return keys[keys.length - 1].pose;
  };

  const mobilePose = (): Pose => {
    const r = container.getBoundingClientRect();
    const progress = clamp((innerHeight - r.top) / (innerHeight + r.height), 0, 1);
    return { x: 0.5, y: 0.52, size: 0.86, yaw: heroPose.yaw + progress * TAU * 1.25, pitch: 0.34 + progress * 0.15, kerb: 1 };
  };

  /* ---------- sizing ---------- */
  let vw = 1, vh = 1;
  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    vw = w;
    vh = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
    buildKeys();
    if (reduce) applyPose(isFixed() ? heroPose : mobilePose(), 1), render();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  ro.observe(document.body);

  /* ---------- per-frame ---------- */
  const cur: Pose = { ...heroPose };
  let dirty = true;
  const poseDelta = (t: Pose) => Math.max(...(Object.keys(cur) as (keyof Pose)[]).map((k) => Math.abs(cur[k] - t[k])));
  const lightOffset = new Vector3();
  const visH = () => 2 * CAM_D * Math.tan((camera.fov * Math.PI) / 360);
  function applyPose(target: Pose, k: number) {
    (Object.keys(cur) as (keyof Pose)[]).forEach((key) => (cur[key] = lerp(cur[key], target[key], k)));
    const H = visH();
    const W = H * camera.aspect;
    // in fixed mode sizes/positions are fractions of the viewport; otherwise of the container
    stage.position.set((cur.x - 0.5) * W, -(cur.y - 0.5) * H, 0);
    stage.scale.setScalar((cur.size * W) / CAR_LENGTH);
    tilt.rotation.x = cur.pitch;
    yawG.rotation.y = cur.yaw;
    // light sits above-front-right of the car in the ground's frame, so shadows stay plausible
    stage.updateMatrixWorld(true);
    yawG.getWorldPosition(key.target.position);
    key.position.copy(tilt.localToWorld(lightOffset.set(3.5, 9, 5)));
    const sc = stage.scale.x;
    const cam = key.shadow.camera;
    cam.left = cam.bottom = -4.5 * sc;
    cam.right = cam.top = 4.5 * sc;
    cam.near = 0.5 * sc;
    cam.far = 30 * sc;
    cam.updateProjectionMatrix();
    kerbMat.opacity = cur.kerb * cur.kerb * cur.kerb; // fade out fast once the car leaves the hero
  }
  function render() {
    renderer.render(scene, camera);
  }

  /* Adaptive quality: if frames are slow for ~2s, lower the pixel ratio;
     if still slow, fall back from the heavy model to the built-in car. */
  let slowTime = 0, sampleTime = 0, quality = 2;
  let modelShownAt = 0; // when the current model appeared (its first seconds include GPU uploads)
  const adapt = (dt: number) => {
    if (!dt) return;
    // loading, swapping and the first seconds of a new car hitch by design: not a slow device
    if (loading || swapping || performance.now() - modelShownAt < 4000) {
      sampleTime = slowTime = 0;
      return;
    }
    sampleTime += dt;
    if (dt > 1 / 28) slowTime += dt;
    if (sampleTime < 2) return;
    const slow = slowTime / sampleTime > 0.5;
    sampleTime = slowTime = 0;
    if (!slow || quality === 0) return;
    quality--;
    if (quality === 1) {
      renderer.setPixelRatio(1);
      key.castShadow = false;
      groundMat.opacity = 0;
      resize();
    } else {
      // last step: render at a lower resolution. The real car always stays (the built-in car is
      // only a fallback for a model that fails to load).
      renderer.setPixelRatio(0.75);
      resize();
    }
  };

  /* Spec-sheet anchors: points on the current car (in yawG space) that the finale's
     leader lines point at. Recomputed whenever the car changes. */
  const anchors: Record<string, Vector3> = {};
  const computeAnchors = (obj: Object3D) => {
    // Measure in the car's own frame: put the stage in a neutral pose (a world-space box
    // around a yawed/tilted car is much bigger than the car), then restore it.
    const saved = { p: stage.position.clone(), s: stage.scale.clone(), tx: tilt.rotation.x, yy: yawG.rotation.y, dx: driveG.position.x };
    driveG.position.x = 0;
    stage.position.set(0, 0, 0);
    stage.scale.setScalar(1);
    tilt.rotation.x = 0;
    yawG.rotation.y = 0;
    stage.updateMatrixWorld(true);
    const b = new Box3();
    // geometry bounds come from the file's accessor min/max, so this is cheap (no per-vertex walk)
    obj.traverse((o) => { if ((o as Mesh).isMesh && o.visible) b.expandByObject(o, false); });
    const L = b.max.x - b.min.x, H = b.max.y - b.min.y, W = b.max.z - b.min.z;
    const cx = (b.max.x + b.min.x) / 2;
    anchors.nose = new Vector3(b.max.x - L * 0.04, b.min.y + H * 0.22, 0);
    anchors.cockpit = new Vector3(cx + L * 0.02, b.min.y + H * 0.9, 0);
    anchors.rear = new Vector3(b.min.x + L * 0.05, b.min.y + H * 0.75, 0);
    anchors.side = new Vector3(cx - L * 0.08, b.min.y + H * 0.45, b.max.z - W * 0.08);
    const tmp = new Vector3();
    const wheelPos = (front: boolean) => {
      const w = activeWheels.filter((x) => x.front === front).sort((a, c) => yawG.worldToLocal(c.steer.getWorldPosition(tmp)).z - yawG.worldToLocal(a.steer.getWorldPosition(tmp)).z)[0];
      return w ? yawG.worldToLocal(w.steer.getWorldPosition(new Vector3())) : null;
    };
    anchors.frontWheel = wheelPos(true) ?? new Vector3(b.max.x - L * 0.22, b.min.y + H * 0.3, b.max.z - W * 0.1);
    anchors.rearWheel = wheelPos(false) ?? new Vector3(b.min.x + L * 0.2, b.min.y + H * 0.3, b.max.z - W * 0.1);
    // nudge wheel anchors to the outer sidewall so the dot sits on the tyre
    anchors.frontWheel.z = Math.max(anchors.frontWheel.z, b.max.z - W * 0.05);
    anchors.rearWheel.z = Math.max(anchors.rearWheel.z, b.max.z - W * 0.05);
    stage.position.copy(saved.p);
    stage.scale.copy(saved.s);
    tilt.rotation.x = saved.tx;
    yawG.rotation.y = saved.yy;
    driveG.position.x = saved.dx;
    stage.updateMatrixWorld(true);
  };

  const finale = document.querySelector<HTMLElement>('.finale');
  const lineSvg = finale?.querySelector<SVGSVGElement>('.finale-lines') ?? null;
  const callouts = finale ? Array.from(finale.querySelectorAll<HTMLElement>('.callout[data-anchor]')) : [];
  const NS = 'http://www.w3.org/2000/svg';
  const lineEls = callouts.map(() => {
    const path = document.createElementNS(NS, 'path');
    const pulse = document.createElementNS(NS, 'circle');
    const dot = document.createElementNS(NS, 'circle');
    pulse.setAttribute('r', '4');
    pulse.setAttribute('class', 'pulse');
    dot.setAttribute('r', '4');
    lineSvg?.append(path, pulse, dot);
    return { path, pulse, dot };
  });
  const proj = new Vector3();
  const lineEnds: Array<{ x: number; y: number } | undefined> = [];
  const camLocal = new Vector3();
  const mirrored = new Vector3();
  const finaleStage = finale?.querySelector<HTMLElement>('.finale-stage') ?? null;
  // contact block at the end of the page: the car parks beside its headline
  const reachHead = document.querySelector<HTMLElement>('#reach .reach-head');
  /** Corner pose in the footer: the widest free space right of the headline or of the line under it. */
  const cornerPose = (): { pose: Pose; u: number } | null => {
    if (!reachHead) return null;
    const r = reachHead.getBoundingClientRect();
    const u = clamp((innerHeight - r.top) / (innerHeight * 0.55), 0, 1);
    if (u <= 0) return null;
    const wrapRight = (reachHead.parentElement ?? reachHead).getBoundingClientRect().right;
    const rows = [reachHead.querySelector('h2 em'), reachHead.querySelector('.reach-sub')]
      .filter((e): e is Element => !!e)
      .map((e) => { const b = e.getBoundingClientRect(); return { free: wrapRight - b.right, mid: b.top + b.height / 2 }; });
    const best = rows.sort((a, b) => b.free - a.free)[0];
    if (!best || best.free < 140) return null; // too tight: leave it where it is
    const W = innerWidth;
    // three-quarter view reads wider than the car is long: leave a clear gap to the text
    const size = clamp((best.free * 0.66) / W, 0.13, 0.28);
    return {
      u,
      pose: { x: (wrapRight - size * W * 0.5) / W, y: best.mid / innerHeight, size, yaw: TAU * 5 + heroPose.yaw + TAU, pitch: 0.3, kerb: 0 },
    };
  };
  // which way each anchor "faces" (car-local), used to fade lines to parts turned away from you
  const facing: Record<string, Vector3> = {
    nose: new Vector3(1, 0.2, 0),
    rear: new Vector3(-1, 0.3, 0),
    cockpit: new Vector3(0, 1, 0),
    side: new Vector3(0, 0, 1),
    frontWheel: new Vector3(0, 0, 1),
    rearWheel: new Vector3(0, 0, 1),
  };
  const drawLines = () => {
    if (!finale || !lineSvg || !callouts.length) return;
    // Lines only make sense while the stage is pinned full-screen; fade them out as it un-pins
    // (otherwise they stretch from scrolling callouts to the fixed car across the whole page).
    const st = (finaleStage ?? finale).getBoundingClientRect();
    const pin = isFixed() ? clamp(1 - Math.max(Math.abs(st.top), Math.max(0, innerHeight - st.bottom)) / 140, 0, 1) : 0;
    lineSvg.style.opacity = pin.toFixed(3);
    lineSvg.style.visibility = pin > 0.01 ? 'visible' : 'hidden';
    if (pin <= 0.01) return;
    const sr = lineSvg.getBoundingClientRect();
    camLocal.copy(camera.position);
    yawG.worldToLocal(camLocal);

    // Screen position + visibility of every anchor on the car this frame.
    type Pt = { key: string; x: number; y: number; front: boolean };
    const pts: Pt[] = [];
    for (const key of Object.keys(anchors)) {
      let a = anchors[key];
      // wheels and sidepod: use the side that faces the camera
      if ((key === 'side' || key === 'frontWheel' || key === 'rearWheel') && camLocal.z < 0) a = mirrored.set(a.x, a.y, -a.z);
      const n = facing[key];
      const toward = n ? (camLocal.x - a.x) * n.x + (camLocal.y - a.y) * n.y + Math.abs(camLocal.z - a.z) * Math.abs(n.z) : 1;
      proj.copy(a).applyMatrix4(yawG.matrixWorld).project(camera);
      pts.push({
        key,
        x: (proj.x * 0.5 + 0.5) * innerWidth - sr.left,
        y: (-proj.y * 0.5 + 0.5) * innerHeight - sr.top,
        front: toward > 0,
      });
    }

    // Left column takes the parts currently on the left of the screen, right column the parts on
    // the right; within a column they are matched top-to-bottom. No line crosses the car.
    const cols = callouts.map((c, i) => ({ c, i, r: c.getBoundingClientRect() }));
    const left = cols.filter((o) => o.r.left + o.r.width / 2 < innerWidth / 2).sort((a, b) => a.r.top - b.r.top);
    const right = cols.filter((o) => o.r.left + o.r.width / 2 >= innerWidth / 2).sort((a, b) => a.r.top - b.r.top);
    const byX = [...pts].sort((a, b) => a.x - b.x);
    const leftPts = byX.slice(0, left.length).sort((a, b) => a.y - b.y);
    const rightPts = byX.slice(byX.length - right.length).sort((a, b) => a.y - b.y);

    let settling = false;
    const draw = (o: (typeof cols)[number], pt: Pt | undefined, isLeft: boolean) => {
      const el = lineEls[o.i];
      // revealed, and (when the callouts type themselves out) only once this one has finished
      const typing = !!o.c.closest<HTMLElement>('[data-typed]') && !o.c.classList.contains('is-done');
      const shown = (o.c.classList.contains('is-in') || !o.c.hasAttribute('data-reveal')) && !typing;
      if (!pt || !shown) {
        el.path.setAttribute('d', '');
        el.dot.setAttribute('r', '0');
        el.pulse.setAttribute('r', '0');
        return;
      }
      // glide the end point when a line hands over to a different part
      const end = lineEnds[o.i] ?? (lineEnds[o.i] = { x: pt.x, y: pt.y });
      end.x += (pt.x - end.x) * 0.25;
      end.y += (pt.y - end.y) * 0.25;
      if (Math.abs(pt.x - end.x) + Math.abs(pt.y - end.y) > 0.5) settling = true;
      // start exactly where the callout's top rule ends, so the rule bends into the leader line
      const sx = (isLeft ? o.r.right : o.r.left) - sr.left;
      const sy = o.r.top + 0.5 - sr.top;
      const ex = sx + (isLeft ? 28 : -28);
      el.path.setAttribute('d', `M${sx.toFixed(1)} ${sy.toFixed(1)} H${ex.toFixed(1)} L${end.x.toFixed(1)} ${end.y.toFixed(1)}`);
      const op = pt.front ? '1' : '0.3';
      el.path.style.opacity = op;
      for (const d of [el.dot, el.pulse]) {
        d.setAttribute('cx', end.x.toFixed(1));
        d.setAttribute('cy', end.y.toFixed(1));
        d.setAttribute('r', '4');
        d.style.opacity = op;
      }
    };
    left.forEach((o, k) => draw(o, leftPts[k], true));
    right.forEach((o, k) => draw(o, rightPts[k], false));
    if (settling) dirty = true; // keep rendering until every line has arrived
  };

  let lastScroll = scrollY, scrollVel = 0, speed = 0, kerbOffset = 0, lastMove = performance.now();
  let swapBoost = 0; // 0..1 while a car drives out / in
  // While the first model downloads the canvas is invisible: render nothing, so the built-in
  // car's shaders are never compiled unless it is actually needed (no models / load failure).
  let awaitingModel = models.length > 0;
  let raf = 0, last = -1, running = false, visible = true;
  const loop = (now: number) => {
    if (last < 0) last = now;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;

    // Scroll arrives in bursts (one jump per wheel notch, nothing in between), so per-frame deltas
    // are spiky. Smooth them as a velocity in px/s, with time-based easing so the wheels behave
    // the same at 60, 120 or 30 fps.
    const delta = scrollY - lastScroll;
    lastScroll = scrollY;
    if (delta !== 0) lastMove = now;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    if (dt > 0) scrollVel = lerp(scrollVel, delta / dt, ease(5));
    const parked = now - lastMove > 2500;
    const want = swapBoost > 0 ? 3 + swapBoost * 10 : parked ? 0 : 3 + Math.min(Math.abs(scrollVel) * 0.004, 6);
    speed = lerp(speed, want, ease(parked && !swapBoost ? 1.8 : 3));

    const target = isFixed() ? poseAt(scrollY) : mobilePose();
    // once the finale stage has un-pinned and is scrolling away, move the car with it exactly
    if (isFixed() && finaleStage) {
      const top = finaleStage.getBoundingClientRect().top;
      if (top < 0) target.y += top / innerHeight;
    }
    // …then, as the contact block arrives, ease into the space beside its headline and ride along
    const corner = isFixed() ? cornerPose() : null;
    if (corner) {
      const e = corner.u * corner.u * (3 - 2 * corner.u);
      (Object.keys(target) as (keyof Pose)[]).forEach((k) => (target[k] = lerp(target[k], corner.pose[k], e)));
    }
    if (awaitingModel || (!dirty && parked && speed < 0.02 && poseDelta(target) < 1e-4)) {
      // nothing on screen would change: skip all GPU work this frame
      raf = requestAnimationFrame(loop);
      return;
    }
    dirty = false;
    applyPose(target, 0.12);
    activeWheels.forEach((w) => {
      // capped well below the speed where spokes start to strobe
      w.spin.rotation.z = (w.spin.rotation.z - Math.min(speed * 1.6, 9) * dt) % TAU;
    });
    kerbOffset += speed * dt * 0.35;
    kerbTex.offset.x = kerbOffset;
    render();
    drawLines();
    adapt(dt);
    raf = requestAnimationFrame(loop);
  };
  const start = () => {
    if (running || reduce || document.hidden || (!isFixed() && !visible)) return;
    running = true;
    last = -1;
    raf = requestAnimationFrame(loop);
  };
  const stop = () => {
    running = false;
    cancelAnimationFrame(raf);
  };
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (isFixed()) return start();
    visible ? start() : stop();
  });
  io.observe(container);
  const onVis = () => (document.hidden ? stop() : start());
  document.addEventListener('visibilitychange', onVis);
  const onMQ = () => { stop(); resize(); start(); };
  desktopMQ.addEventListener('change', onMQ);
  if (document.fonts?.ready) document.fonts.ready.then(() => buildKeys());
  addEventListener('load', buildKeys, { once: true });

  /* ---------------------------------------------------------------
     Optional external models (.glb). The hand-built car above stays as
     the fallback: with no models configured, or if one fails to load,
     the procedural car is shown.
     --------------------------------------------------------------- */
  let modelRoot: Group | null = null;
  let modelIndex = -1;
  let loading = false;
  const markReady = () => container.classList.add('is-ready');
  const ktx2 = () => ktx2Loader;
  const centerOf = (o: Object3D) => new Box3().setFromObject(o).getCenter(new Vector3());
  const matNames = (mesh: Mesh) => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => m.name).join(' ');
  const GENERIC = /^(object|mesh|node|group|primitive)?[\s_.\-\d]*$/i;
  const WRAPPER = /sketchfab|gltf_scene|^root$|^scene$|rootnode/i;
  /** names of the mesh and up to 3 meaningful ancestors (skips generic and wrapper names) */
  const nearNames = (o: Object3D) => {
    const names: string[] = [];
    for (let p: Object3D | null = o; p && names.length < 3; p = p.parent) {
      if (WRAPPER.test(p.name)) break;
      // a node holding lots of children is a category/container (e.g. the car root), not a part name
      if (p !== o && p.children.length > 12) continue;
      if (p.name && !GENERIC.test(p.name)) names.push(p.name);
    }
    return names;
  };
  /** is this mesh part of a wheel? Trust part names; use material names only when parts are unnamed. */
  const isWheelPart = (mesh: Mesh) => {
    const near = nearNames(mesh).join(' ');
    if (/steering/i.test(near)) return false;
    if (near) return /tire|tyre|wheel|rim/i.test(near);
    return /tire|tyre|wheel|rim|rubber|sidewall|tread|brake.?disc|discs?/i.test(matNames(mesh));
  };
  const pathNames = (o: Object3D) => {
    const names: string[] = [];
    for (let p: Object3D | null = o; p; p = p.parent) names.push(p.name);
    return names.join(' ');
  };

  const disposeTree = (root: Object3D) =>
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => {
        Object.values(m).forEach((v) => (v as { isTexture?: boolean })?.isTexture && (v as { dispose: () => void }).dispose());
        m.dispose();
      });
    });

  const creditFrom = (spec: ModelSpec, extras?: Record<string, string>) => {
    if (spec.credit) return spec.credit;
    if (!extras) return '';
    const strip = (v = '') => v.replace(/\s*\(.*?\)\s*/g, '').trim();
    const lic = strip(extras.license).replace(/^CC-/, 'CC ').replace(/-(\d)/, ' $1');
    const title = (extras.title || '').split('|')[0].trim();
    return [title, extras.author ? 'by ' + strip(extras.author) : '', lic].filter(Boolean).join(' · ');
  };

  /* Procedural hexagonal grille texture, for grilles whose pattern was a Blender shader (lost in export). */
  let hexTex: CanvasTexture | null = null;
  const hexTexture = () => {
    if (hexTex) return hexTex;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#050505';
    g.fillRect(0, 0, 128, 128);
    const r = 15, h = Math.sqrt(3) * r; // flat-topped hexes tiling a 128px square (approx.)
    const hex = (cx: number, cy: number) => {
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        g.lineTo(cx + (r - 2.2) * Math.cos(a), cy + (r - 2.2) * Math.sin(a));
      }
      g.closePath();
      const grad = g.createLinearGradient(cx, cy - r, cx, cy + r);
      grad.addColorStop(0, '#3b3b3e');
      grad.addColorStop(1, '#141416');
      g.fillStyle = grad;
      g.fill();
    };
    for (let x = -r; x < 128 + r; x += r * 1.5) {
      const col = Math.round((x + r) / (r * 1.5));
      for (let y = -h; y < 128 + h; y += h) hex(x, y + (col % 2 ? h / 2 : 0));
    }
    hexTex = track(new CanvasTexture(c));
    hexTex.colorSpace = SRGBColorSpace;
    hexTex.wrapS = hexTex.wrapT = RepeatWrapping;
    hexTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return hexTex;
  };
  const applyHexGrille = (mesh: Mesh, mat: MeshStandardMaterial) => {
    const geo = mesh.geometry;
    if (!geo.attributes.uv) {
      // planar UVs on the grille's two largest axes, ~2.5 cm cells in model units (metres for most exports)
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      const size = bb.getSize(new Vector3());
      const axes = (['x', 'y', 'z'] as const).slice().sort((a, b) => size[b] - size[a]).slice(0, 2);
      const scale = mesh.matrixWorld.getMaxScaleOnAxis() || 1;
      const pos = geo.attributes.position;
      const uv = new Float32Array(pos.count * 2);
      const getters = { x: (i: number) => pos.getX(i), y: (i: number) => pos.getY(i), z: (i: number) => pos.getZ(i) };
      for (let i = 0; i < pos.count; i++) {
        uv[i * 2] = (getters[axes[0]](i) * scale) / 0.025;
        uv[i * 2 + 1] = (getters[axes[1]](i) * scale) / 0.025;
      }
      geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    }
    mat.map = hexTexture();
    mat.color.set(0xffffff);
    mat.metalness = 0.85;
    mat.roughness = 0.35;
    mat.needsUpdate = true;
  };

  const buildModel = async (spec: ModelSpec, buffer?: ArrayBuffer, progress?: (f: number) => void) => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.setKTX2Loader(ktx2());
    const data = buffer ?? (await fetchWithProgress(spec.url, progress));
    const gltf = await loader.parseAsync(data, spec.url.slice(0, spec.url.lastIndexOf('/') + 1));
    await yieldToMain();
    const root = new Group();
    const orient = new Group();
    root.add(orient);
    orient.add(gltf.scene);
    root.updateMatrixWorld(true);

    const find = (re: RegExp) => {
      let hit: Object3D | undefined;
      gltf.scene.traverse((o) => { if (!hit && re.test(o.name)) hit = o; });
      return hit;
    };

    // Hide baked "shadow planes": nearly flat meshes at the bottom of the model that cover most
    // of the car's footprint. Many Sketchfab models ship one, and it clashes with real shadows.
    {
      const all = new Box3().setFromObject(gltf.scene);
      const A = all.getSize(new Vector3());
      const up = A.y <= Math.min(A.x, A.z) ? 'y' : A.z <= A.x ? 'z' : 'x';
      const floorBox = new Box3();
      gltf.scene.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        floorBox.setFromObject(mesh);
        const S = floorBox.getSize(new Vector3());
        const axes = (['x', 'y', 'z'] as const).filter((k) => k !== up);
        const flat = S[up] < Math.max(A.x, A.y, A.z) * 0.01;
        const wide = axes.every((k) => S[k] > A[k] * 0.6);
        const atBottom = Math.abs(floorBox.min[up] - all.min[up]) < Math.max(A.x, A.y, A.z) * 0.02;
        if (flat && wide && atBottom) mesh.visible = false;
      });
    }

    // Orientation: nose to +x. Prefer headlights → rear lights; otherwise put the
    // longest horizontal axis along x. spec.yaw corrects anything left over.
    const head = find(/head ?light/i), tail = find(/(rear|tail) ?light/i);
    const frontW = find(/front.?(wheel|tire|tyre)|(wheel|tire|tyre).?(lf|rf|fl|fr)(_|$|\d)/i);
    const rearW = find(/(back|rear).?(wheel|tire|tyre)|(wheel|tire|tyre).?(lr|rr|rl|bl|br)(_|$|\d)/i);
    const pair = head && tail ? [head, tail] : frontW && rearW ? [frontW, rearW] : null;
    if (pair) {
      const f = centerOf(pair[0]).sub(centerOf(pair[1]));
      orient.rotation.y = Math.atan2(f.z, f.x);
    } else {
      const sz = new Box3().setFromObject(gltf.scene).getSize(new Vector3());
      if (sz.z > sz.x) orient.rotation.y = Math.PI / 2;
    }
    // Sanity checks (names can lie, e.g. mislabelled wheel groups):
    // 1. a car is longer than it is wide; 2. headlights (or tail lights) must end up at the front (or back).
    {
      const visBox = () => {
        root.updateMatrixWorld(true);
        const bx = new Box3();
        orient.traverse((o) => { if ((o as Mesh).isMesh && o.visible) bx.expandByObject(o); });
        return bx;
      };
      let bx = visBox();
      let sz = bx.getSize(new Vector3());
      if (sz.z > sz.x * 1.05) {
        orient.rotation.y += Math.PI / 2;
        bx = visBox();
      }
      const mid = bx.getCenter(new Vector3()).x;
      if (head && centerOf(head).x < mid) orient.rotation.y += Math.PI;
      else if (!head && tail && centerOf(tail).x > mid) orient.rotation.y += Math.PI;
    }
    orient.rotation.y += ((spec.yaw ?? 0) * Math.PI) / 180;
    root.updateMatrixWorld(true);

    await yieldToMain();
    // Fit length, sit on the ground, centre on the origin (visible parts only).
    const box = new Box3();
    orient.traverse((o) => { if ((o as Mesh).isMesh && o.visible) box.expandByObject(o); });
    const size = box.getSize(new Vector3());
    const c = box.getCenter(new Vector3());
    orient.position.set(-c.x, -box.min.y, -c.z);
    root.scale.setScalar((CAR_LENGTH - 0.4) / Math.max(size.x, 0.001));
    root.updateMatrixWorld(true);

    const fullSize = new Box3().setFromObject(root).getSize(new Vector3());
    const shadowMinRadius = Math.max(fullSize.x, fullSize.z) * 0.04;

    // Material clean-up. Many converted models (Sketchfab/FBX → glTF) mark paint, rubber and
    // carbon as metallic (missing metallicFactor defaults to 1), which renders them almost black
    // unless the environment is bright. Real metal parts and authored metalness maps are left alone.
    const metalLike = /rim|chrome|metal|steel|alu|disc|exhaust|mirror|brake|bolt|nut/i;
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const fixed = new Set<MeshStandardMaterial>();
    gltf.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => {
        const sm = m as MeshStandardMaterial & { clearcoat?: number; clearcoatRoughness?: number; isMeshPhysicalMaterial?: boolean };
        if (!sm.isMeshStandardMaterial || fixed.has(sm)) return;
        fixed.add(sm);
        const name = sm.name || '';
        const authored = !!sm.metalnessMap;
        const phys = sm as MeshStandardMaterial & { transmission?: number };
        // Real-glass "transmission" needs an extra full-scene render every frame and reads poorly at this
        // size: use plain transparency instead (tinted lenses keep their colour over the lamps behind).
        if ((phys.transmission ?? 0) > 0) {
          phys.transmission = 0;
          sm.transparent = true;
          sm.opacity = Math.min(sm.opacity, 0.45);
          sm.depthWrite = false;
        }
        // Glass that exported as an opaque default material (no colour, metallic=1) hides everything
        // behind it, e.g. headlight internals: make it clear glass.
        if (/glass|lens/i.test(name) && !sm.transparent && !sm.map) {
          sm.transparent = true;
          sm.opacity = 0.12;
          sm.metalness = 0;
          sm.roughness = 0.04;
          sm.color.set(0xffffff);
          sm.depthWrite = false;
        }
        // Lamps: make sure they glow
        if (/light|lamp|drl|ghost|led/i.test(name) && sm.emissive && sm.emissive.getHex() !== 0) {
          sm.emissiveIntensity = Math.max(sm.emissiveIntensity, 2.5);
        }
        if (/paint|body|livery/i.test(name)) {
          if (!authored) sm.metalness = Math.min(sm.metalness, 0.3);
          // a grey multiplier on a painted texture just dims the livery
          if (sm.map && sm.color.r === sm.color.g && sm.color.g === sm.color.b && sm.color.r < 0.85) sm.color.setScalar(1);
          if (sm.isMeshPhysicalMaterial) {
            sm.clearcoat = Math.max(sm.clearcoat ?? 0, 0.8);
            sm.clearcoatRoughness = Math.min(sm.clearcoatRoughness ?? 0.1, 0.06);
          }
          sm.roughness = Math.min(sm.roughness, 0.4);
        } else if (/tyre|tire|rubber/i.test(name) && !authored) {
          sm.metalness = 0;
          sm.roughness = Math.max(sm.roughness, 0.8);
        } else if (!authored && sm.metalness > 0.5 && !metalLike.test(name)) {
          sm.metalness = 0.15;
        }
        // crisp textures at grazing angles (decals, badges, tyre lettering)
        for (const v of Object.values(sm)) {
          const t = v as { isTexture?: boolean; anisotropy?: number };
          if (t?.isTexture) t.anisotropy = maxAniso;
        }
        sm.needsUpdate = true;
      });
    });

    // Materials: keep the livery, optionally recolour paint, hide badges/decals, cast shadows.
    // pathNames includes the scene root names, so keep the defaults specific
    const hideRe = new RegExp(['\\blogos?\\b', 'badge', 'emblem', spec.hide].filter(Boolean).join('|'), 'i');
    const paints: MeshStandardMaterial[] = [];
    gltf.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      // tiny parts (bolts, decals, badges) add a shadow-pass draw call each but no visible shadow
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      const r = (mesh.geometry.boundingSphere?.radius ?? 0) * mesh.matrixWorld.getMaxScaleOnAxis();
      const mat0 = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as MeshStandardMaterial & { transmission?: number };
      if (/hex|grill|grille/i.test(mat0.name) && !mat0.map) applyHexGrille(mesh, mat0);
      // invisible helper geometry (opacity 0) would still cast a solid shadow: drop it entirely
      if (mat0.transparent && mat0.opacity < 0.02) mesh.visible = false;
      // glass and other see-through parts don't throw solid shadows
      const seeThrough = (mat0.transparent && mat0.opacity < 0.6) || (mat0.transmission ?? 0) > 0.3;
      mesh.castShadow = r > shadowMinRadius && !seeThrough;
      if (hideRe.test(matNames(mesh)) || hideRe.test(pathNames(mesh))) mesh.visible = false;
      if (spec.tune) {
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => {
          const sm = m as MeshStandardMaterial;
          for (const [re, t] of Object.entries(spec.tune!)) {
            if (!new RegExp(re, 'i').test(sm.name) || sm.userData.tuned) continue;
            if (t.color) sm.color.set(t.color);
            if (t.metalness != null) sm.metalness = t.metalness;
            if (t.roughness != null) sm.roughness = t.roughness;
            if (t.lift) sm.color.multiplyScalar(t.lift); // brightens a dark texture too (colour × map)
            if (t.env != null) sm.envMapIntensity = t.env;
            sm.userData.tuned = true;
            sm.needsUpdate = true;
          }
        });
      }
      if (spec.recolor || spec.paint) {
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => {
          const sm = m as MeshStandardMaterial;
          if (/paint|body/i.test(sm.name) && !paints.includes(sm)) {
            sm.map = null;
            sm.metalness = 0.45;
            sm.roughness = 0.35;
            if (spec.paint) sm.color.set(spec.paint); // fixed colour: not themed
            else paints.push(sm); // themed: follows the site accent
            sm.needsUpdate = true;
          }
        });
      }
    });

    await yieldToMain();
    // Some models keep several wheels in ONE mesh (all four tyres, or both wheels of an axle). Such a
    // mesh can't spin as one wheel, so split its triangles by corner (front/rear × left/right) into
    // separate meshes that share the original vertex buffers.
    const carBox = new Box3();
    gltf.scene.traverse((o) => { if ((o as Mesh).isMesh && o.visible) carBox.expandByObject(o); });
    const carMid = root.worldToLocal(carBox.getCenter(new Vector3()));
    const carSize = carBox.getSize(new Vector3());
    const splitAcrossCorners = (mesh: Mesh): Mesh[] => {
      const mb = new Box3().setFromObject(mesh).getSize(new Vector3());
      const multi = mb.x > carSize.x * 0.35 || mb.z > carSize.z * 0.5;
      const geo = mesh.geometry as BufferGeometry;
      const pos = geo.attributes.position;
      if (!multi || !pos || !mesh.parent) return [mesh];
      mesh.updateWorldMatrix(true, false);
      const toRoot = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
      const v = new Vector3();
      const keyOf = new Uint8Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
        keyOf[i] = (v.x > carMid.x ? 0 : 2) + (v.z > carMid.z ? 0 : 1);
      }
      const idx = geo.index ? geo.index.array : null;
      const triCount = idx ? idx.length / 3 : pos.count / 3;
      const buckets: number[][] = [[], [], [], []];
      for (let t = 0; t < triCount; t++) {
        const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
        buckets[keyOf[a]].push(a, b, c);
      }
      const used = buckets.filter((bk) => bk.length);
      if (used.length <= 1) return [mesh];
      const out: Mesh[] = [];
      for (const bk of used) {
        // compact copy: only the vertices this corner uses (so bounds and pivot are this wheel's own)
        const usedV = Array.from(new Set(bk));
        const remap = new Map<number, number>();
        usedV.forEach((vi, i) => remap.set(vi, i));
        const g = new BufferGeometry();
        const getters = ['getX', 'getY', 'getZ', 'getW'] as const;
        const setters = ['setX', 'setY', 'setZ', 'setW'] as const;
        for (const [name, attr] of Object.entries(geo.attributes)) {
          const A = attr as BufferAttribute;
          const src = (A as unknown as { array?: ArrayLike<number>; data?: { array: ArrayLike<number> } });
          const Ctor = ((src.array ?? src.data?.array) as unknown as { constructor: new (n: number) => ArrayLike<number> }).constructor;
          const na = new BufferAttribute(new Ctor(usedV.length * A.itemSize) as unknown as Float32Array, A.itemSize, A.normalized);
          for (let i = 0; i < usedV.length; i++) {
            for (let c = 0; c < A.itemSize; c++) na[setters[c]](i, A[getters[c]](usedV[i]));
          }
          g.setAttribute(name, na);
        }
        g.setIndex(bk.map((vi) => remap.get(vi)!));
        g.computeBoundingBox();
        g.computeBoundingSphere();
        const m = new Mesh(g, mesh.material);
        m.name = mesh.name;
        m.position.copy(mesh.position);
        m.quaternion.copy(mesh.quaternion);
        m.scale.copy(mesh.scale);
        m.castShadow = mesh.castShadow;
        m.receiveShadow = mesh.receiveShadow;
        mesh.parent.add(m);
        out.push(m);
      }
      mesh.parent.remove(mesh);
      return out;
    };

    // Wheels. Strategy 1: hub nodes named Tire*/Wheel* (non-mesh) own their parts.
    // Strategy 2: cluster wheel-ish meshes into four corners around the car.
    const fixedRe = /brake(?!.?disc)|caliper|brembo|steering|suspension/i;
    type Part = { mesh: Mesh; fixed: boolean; tyre: boolean };
    const groups: Part[][] = [];
    const hubs: Object3D[] = [];
    gltf.scene.traverse((o) => {
      if (!(o as Mesh).isMesh && /^(tire|tyre|wheel)[ ._-]?\d*/i.test(o.name) && !/steering/i.test(o.name)) hubs.push(o);
    });
    if (hubs.length >= 4) {
      for (const hub of hubs) {
        const parts: Part[] = [];
        hub.traverse((o) => {
          const mesh = o as Mesh;
          if (!mesh.isMesh || !mesh.visible) return;
          const n = matNames(mesh);
          parts.push({ mesh, fixed: /^(brakes?|brembo)$/i.test(n) || /caliper/i.test(n), tyre: /tire|tyre|rubber/i.test(n) });
        });
        if (parts.length) groups.push(parts);
      }
    } else {
      const corners = new Map<string, Part[]>();
      const carWidth = new Box3().setFromObject(root).getSize(new Vector3()).z;
      // collect first (the tree is modified when meshes get split), then split multi-corner meshes
      const cands: Mesh[] = [];
      gltf.scene.traverse((o) => {
        const mesh = o as Mesh;
        if (mesh.isMesh && mesh.visible && isWheelPart(mesh)) cands.push(mesh);
      });
      const pieces = cands.flatMap(splitAcrossCorners);
      pieces.forEach((mesh) => {
        const label = nearNames(mesh).join(' ') + ' ' + matNames(mesh);
        const mb = new Box3().setFromObject(mesh);
        const p = root.worldToLocal(mb.getCenter(new Vector3()));
        const span = mb.getSize(new Vector3()).z; // world units, same as carWidth
        const widthLocal = carWidth / Math.max(root.scale.x, 1e-6);
        if (Math.abs(p.z) < widthLocal * 0.15) {
          // a single mesh holding both wheels of an axle spins as one unit
          if (span > carWidth * 0.5 && !fixedRe.test(label)) {
            const k = p.x > 0 ? 'FA' : 'RA';
            if (!corners.has(k)) corners.set(k, []);
            corners.get(k)!.push({ mesh, fixed: false, tyre: true });
          }
          return; // other centre-line parts are not wheels
        }
        const k = (p.x > 0 ? 'F' : 'R') + (p.z > 0 ? 'L' : 'R');
        if (!corners.has(k)) corners.set(k, []);
        corners.get(k)!.push({ mesh, fixed: fixedRe.test(label), tyre: /tire|tyre|rubber|rim|sidewall|tread/i.test(label) });
      });
      corners.forEach((parts) => groups.push(parts));
    }
    // Strategy 3 (no usable names or materials): find wheels by shape. Wheels are round in side view
    // (height ≈ length), wheel-sized, and sit low on the car. A mesh spanning most of the width is a
    // whole axle (both wheels in one mesh).
    if (!groups.some((g) => g.length)) {
      const car = new Box3();
      gltf.scene.traverse((o) => { if ((o as Mesh).isMesh && o.visible) car.expandByObject(o); });
      const C = car.getSize(new Vector3());
      const found: Part[] = [];
      gltf.scene.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh || !mesh.visible) return;
        const b = new Box3().setFromObject(mesh);
        const S = b.getSize(new Vector3());
        const c = b.getCenter(new Vector3());
        const dia = Math.max(S.x, S.y);
        const round = Math.abs(S.x - S.y) < dia * 0.12;
        const wheelSized = dia > C.x * 0.11 && dia < C.x * 0.22;
        const low = c.y - car.min.y < C.y * 0.42;
        if (round && wheelSized && low) found.push({ mesh, fixed: false, tyre: true });
      });
      const split = found.flatMap((pt) => splitAcrossCorners(pt.mesh).map((mesh) => ({ mesh, fixed: false, tyre: true })));
      if (split.length) groups.push(split);
    }

    // Merge per corner: some models split a wheel into many pieces (tread, sidewall, rim cover,
    // nuts…). One group per corner, pivoting on its biggest tyre piece, keeps every piece on the
    // axle. Pieces spanning the centre line (a whole axle in one mesh) spin as an axle unit.
    {
      const widthLocal = new Box3().setFromObject(root).getSize(new Vector3()).z / Math.max(root.scale.x, 1e-6);
      const merged = new Map<string, Part[]>();
      for (const parts of groups) {
        for (const part of parts) {
          const c = root.worldToLocal(centerOf(part.mesh));
          const k = Math.abs(c.z) < widthLocal * 0.15 ? (c.x > 0 ? 'FA' : 'RA') : (c.x > 0 ? 'F' : 'R') + (c.z > 0 ? 'L' : 'R');
          if (!merged.has(k)) merged.set(k, []);
          merged.get(k)!.push(part);
        }
      }
      // an axle unit only makes sense if that axle has no separate corner wheels
      for (const [axle, corners] of [['FA', ['FL', 'FR']], ['RA', ['RL', 'RR']]] as const) {
        if (merged.has(axle) && corners.some((c) => merged.has(c))) {
          merged.get(axle)!.forEach((pt) => (pt.fixed = true));
        }
      }
      groups.length = 0;
      merged.forEach((parts) => groups.push(parts));
    }
    const sizeOf = (m: Mesh) => new Box3().setFromObject(m).getSize(new Vector3()).length();

    const newWheels: Wheel[] = [];
    for (const parts of groups) {
      const spinning = parts.filter((p) => !p.fixed);
      if (!spinning.length) continue;
      // Pivot: the biggest rim piece if there is one (rims only exist on wheels), else the biggest
      // tyre piece, else the biggest piece. Tyre and rim share the axle, so either is right.
      const label = (pt: Part) => nearNames(pt.mesh).join(' ') + ' ' + matNames(pt.mesh);
      const rims = spinning.filter((pt) => /rims?|rim[_ .-]/i.test(label(pt)) && !/logo/i.test(label(pt)));
      const tyres = spinning.filter((pt) => pt.tyre);
      const pool = rims.length ? rims : tyres.length ? tyres : spinning;
      const ref = pool.reduce((a, c) => (sizeOf(c.mesh) > sizeOf(a.mesh) ? c : a)).mesh;
      // Safety net: anything far from the pivot is not part of this wheel (e.g. door seals that
      // share a "Rubber" material with the tyres); leave it on the body.
      const pivotW = centerOf(ref);
      const reach = sizeOf(ref) * 0.75;
      const near = (pt: Part) => centerOf(pt.mesh).distanceTo(pivotW) < reach;
      for (let i = parts.length - 1; i >= 0; i--) if (!near(parts[i])) parts.splice(i, 1);
      spinning.splice(0, spinning.length, ...spinning.filter(near));
      if (!spinning.length) continue;
      const steer = new Group();
      steer.position.copy(root.worldToLocal(centerOf(ref)));
      root.add(steer);
      const spin = new Group();
      steer.add(spin);
      root.updateMatrixWorld(true);
      spinning.forEach((p) => spin.attach(p.mesh));
      parts.filter((p) => p.fixed).forEach((p) => steer.attach(p.mesh));
      newWheels.push({ steer, spin, front: steer.position.x > 0 });
    }

    await yieldToMain();
    const extras = (gltf.asset as { extras?: Record<string, string> })?.extras;
    return { root, wheels: newWheels, paints, credit: creditFrom(spec, extras) };
  };

  type Built = Awaited<ReturnType<typeof buildModel>>;
  let holdMain = false; // true while the current car drives out: no heavy main-thread work then
  const whenFree = async () => { while (holdMain && !disposed) await new Promise((r) => setTimeout(r, 50)); };
  /** download + build + compile shaders, without showing it */
  const prepare = async (index: number, buffer?: ArrayBuffer, progress?: (f: number) => void): Promise<Built> => {
    const built = await buildModel(models[index], buffer, progress);
    try {
      await renderer.compileAsync(built.root, camera, scene); // KHR_parallel_shader_compile, uses scene lights/env
    } catch {}
    // Upload textures to the GPU now, one per task, instead of all at once in the first frame the
    // car is drawn (that single frame used to stall for 150–300 ms right at the swap).
    const texs = new Set<Texture>();
    built.root.traverse((o) => {
      const m = (o as Mesh).material;
      if (!m) return;
      (Array.isArray(m) ? m : [m]).forEach((mat) => {
        for (const v of Object.values(mat)) if ((v as Texture | null)?.isTexture) texs.add(v as Texture);
      });
    });
    for (const t of texs) {
      // each upload blocks for 30–60 ms: never while a car is driving across the screen
      await whenFree();
      if (disposed) break;
      renderer.initTexture(t);
      await yieldToMain();
    }
    return built;
  };
  // One car prepared ahead (desktop only), so "Next car" swaps instantly.
  let preload: { index: number; built: Promise<Built>; downloaded: Promise<unknown>; start: () => void } | null = null;
  const saveData = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const dropPreload = () => {
    if (!preload) return;
    preload.built.then((b) => disposeTree(b.root)).catch(() => {});
    preload = null;
  };
  let preloadTimer = 0;
  const downloads = new Map<number, Promise<ArrayBuffer>>();
  const download = (i: number) => {
    let p = downloads.get(i);
    if (!p) {
      p = fetchWithProgress(models[i].url);
      p.catch(() => downloads.delete(i)); // a failed download can be retried later
      downloads.set(i, p);
    }
    return p;
  };
  // One car ahead: once a car is on screen, the next one in the list downloads in the background
  // and is built when the visitor is idle, so "Next car" swaps at once. Skipped with Data Saver.
  let aheadTimer = 0;
  const queueAhead = (delay = 0) => {
    clearTimeout(aheadTimer);
    if (saveData || models.length < 2) return;
    aheadTimer = window.setTimeout(() => {
      if (disposed || swapping || loading || modelIndex < 0) return;
      const t = (modelIndex + 1) % models.length;
      if (preload?.index !== t) preloadTarget(t);
    }, delay);
  };
  const preloadTarget = (target: number) => {
    dropPreload();
    // download now (network only, no main-thread work)…
    const buf = download(target);
    buf.catch(() => {});
    // …but parse/build only when the visitor is idle, or immediately if the car is requested
    let started = false;
    let resolveB!: (b: Built) => void, rejectB!: (e: unknown) => void;
    const built = new Promise<Built>((res, rej) => { resolveB = res; rejectB = rej; });
    built.catch(() => { if (preload?.index === target) preload = null; });
    const start = () => {
      if (started) return;
      started = true;
      clearTimeout(preloadTimer);
      buf.then(async (b) => { await whenFree(); return prepare(target, b); }).then(resolveB, rejectB);
    };
    preload = { index: target, built, downloaded: buf, start };
    const tryNow = () => {
      if (disposed || started) return;
      if (performance.now() - lastMove < 2500 || loading) {
        preloadTimer = window.setTimeout(tryNow, 1000);
        return;
      }
      if ('requestIdleCallback' in window) (window as unknown as { requestIdleCallback: (cb: () => void, o?: object) => void }).requestIdleCallback(start, { timeout: 3000 });
      else start();
    };
    preloadTimer = window.setTimeout(tryNow, 1200);
  };

  const warmUp = (obj: Object3D) => {
    const culled: Object3D[] = [];
    obj.traverse((o) => {
      if ((o as Mesh).isMesh && o.frustumCulled) {
        o.frustumCulled = false;
        culled.push(o);
      }
    });
    render();
    culled.forEach((o) => (o.frustumCulled = true));
  };

  const showModel = async (index: number, buffer?: Promise<ArrayBuffer>, progress?: (f: number) => void) => {
    if (loading || !models.length) return;
    loading = true;
    const ready = preload?.index === index;
    if (!ready) container.classList.add('is-swapping');
    try {
      let built: Built;
      if (ready && preload) {
        preload.start(); // no-op if it is already built
        built = await preload.built; // downloaded (and usually built + compiled) ahead of time
        preload = null;
      } else {
        built = await prepare(index, buffer ? await buffer : undefined, progress);
      }
      if (disposed) return disposeTree(built.root);

      if (modelRoot) {
        driveG.remove(modelRoot);
        disposeTree(modelRoot);
      }
      modelPaint.length = 0;
      modelPaint.push(...built.paints);
      car.visible = false;
      driveG.add(built.root);
      modelRoot = built.root;
      modelIndex = index;
      modelShownAt = performance.now();
      try { localStorage.setItem('car:last', String(index)); } catch {} // next visit continues the sequence
      renderer.toneMappingExposure = models[index].exposure ?? 1;
      shadowBoost = models[index].shadow ?? 1;
      readTheme();
      activeWheels = built.wheels.length ? built.wheels : wheels;
      container.dataset.wheels = String(built.wheels.length); // handy when tuning a new model
      if (location.search.includes('cardebug')) Object.assign(window, { __carRoot: built.root, __carWheels: built.wheels });
      computeAnchors(built.root);
      dirty = true;
      lastMove = performance.now(); // let the new car roll for a moment
      readTheme();
      onModel?.({ credit: built.credit, index, count: models.length });
    } catch (err) {
      console.warn('[car3d] model failed, keeping current car:', err);
    } finally {
      loading = false;
      container.classList.remove('is-swapping');
      if (!disposed && reduce) render();
    }
  };

  // "Next car" goes through the list in order (models.json order) and wraps around
  const tween = (from: number, to: number, ms: number, ease: (t: number) => number, onStep: (v: number, t: number) => void) =>
    new Promise<void>((done) => {
      const t0 = performance.now();
      const step = (now: number) => {
        const t = clamp((now - t0) / ms, 0, 1);
        onStep(lerp(from, to, ease(t)), t);
        dirty = true;
        lastMove = now; // keep the render loop awake
        if (t < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
  const easeInQuad = (t: number) => t * t;
  const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
  let swapping = false;
  const next = async () => {
    if (models.length < 2 || swapping || loading) return;
    swapping = true;
    const target = (modelIndex + 1) % models.length;
    const away = CAR_LENGTH * 2.4; // far enough to leave the frame at any size
    try {
      if (preload?.index !== target) preloadTarget(target);
      const pl = preload!;
      let isReady = false;
      let downloaded = false;
      pl.built.then(() => (isReady = true), () => {});
      pl.downloaded.then(() => (downloaded = true), () => {});
      await Promise.resolve(); // let already-settled promises flip the flags
      // Heavy main-thread work (parse, build, GPU uploads) waits until the outgoing car has left.
      holdMain = true;
      pl.start();
      try {
        // 1. On a slow connection the next car may still be downloading: wait with the current car
        //    parked (network only, nothing stutters) and the spinner on the button, instead of
        //    leaving an empty stage.
        if (!downloaded && !isReady) {
          container.classList.add('is-loading-next');
          try {
            await pl.downloaded;
          } finally {
            container.classList.remove('is-loading-next');
          }
        }
        // 2. Drive out smoothly (nothing heavy runs while a car is moving).
        if (!reduce) await tween(0, away, 900, easeInQuad, (v, t) => { driveG.position.x = v; swapBoost = t; });
      } finally {
        holdMain = false;
      }
      // 3. Build off-stage (spinner if it takes a moment), swap, warm the GPU, then drive in.
      if (!isReady) container.classList.add('is-loading-next');
      try {
        await pl.built;
      } finally {
        container.classList.remove('is-loading-next');
      }
      await showModel(target);
      if (!reduce) {
        driveG.position.x = -away;
        if (modelRoot) warmUp(modelRoot);
        await tween(-away, 0, 750, easeOutCubic, (v, t) => { driveG.position.x = v; swapBoost = 1 - t; });
      }
    } catch (err) {
      console.warn('[car3d] next car failed:', err);
    } finally {
      driveG.position.x = 0;
      swapBoost = 0;
      swapping = false;
    }
    queueAhead(1500); // and fetch the one after it
  };

  resize();
  readTheme();
  applyPose(isFixed() ? poseAt(scrollY) : mobilePose(), 1);
  computeAnchors(car);
  // With a model on the way the canvas stays hidden until it is ready, so don't pay to compile
  // the built-in car's shaders now; the first visible frame is the model's.
  if (!models.length) render();
  // Intro: the first car waits off-stage (left of the frame) until rollIn()
  const OFFSTAGE = -CAR_LENGTH * 2.4;
  let firstReady!: () => void;
  const ready = new Promise<void>((r) => (firstReady = r));
  if (holdOffstage && !reduce) driveG.position.x = OFFSTAGE;
  const rollIn = async () => {
    await ready;
    if (disposed || driveG.position.x === 0) return;
    swapping = true; // no car swap mid-entry
    try {
      await tween(OFFSTAGE, 0, 1500, easeOutCubic, (v, t) => { driveG.position.x = v; swapBoost = 1 - t; });
    } finally {
      driveG.position.x = 0;
      swapBoost = 0;
      swapping = false;
    }
  };
  if (models.length) {
    const first = initial && initial.index < models.length ? initial.index : 0;
    if (initial?.buffer) downloads.set(first, initial.buffer); // the first car is already downloading
    const fallback = setTimeout(markReady, 9000);
    void showModel(first, initial?.buffer, onProgress).finally(() => {
      clearTimeout(fallback);
      awaitingModel = false;
      dirty = true;
      if (!disposed) {
        markReady();
        firstReady();
        onReady?.();
        queueAhead(3500); // after the entrance has settled
      }
    });
  } else {
    driveG.position.x = 0; // the built-in car is not in driveG; nothing to roll in
    markReady();
    firstReady();
    onReady?.();
  }
  start();

  const dispose = () => {
    disposed = true;
    clearTimeout(preloadTimer);
    clearTimeout(aheadTimer);
    dropPreload();
    lineEls.forEach((l) => { l.path.remove(); l.pulse.remove(); l.dot.remove(); });
    if (modelRoot) disposeTree(modelRoot);
    stop();
    io.disconnect();
    ro.disconnect();
    themeObs.disconnect();
    removeEventListener('callout:done', onCalloutDone);
    document.removeEventListener('visibilitychange', onVis);
    desktopMQ.removeEventListener('change', onMQ);
    disposables.forEach((d) => d.dispose());
    envTex?.dispose();
    ktx2Loader?.dispose();
    pmrem.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
  return { dispose, next, rollIn };
}
