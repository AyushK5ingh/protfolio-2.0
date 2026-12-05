/* =====================================================================
   "AKS-26": a procedurally modelled open-wheel race car that drives the
   home page. No external model files: every part is built from three.js
   primitives below, so the livery follows the site theme.

   Desktop (>= 1100px): the canvas is fixed behind the page and the car's
   position, size and heading are keyframed to scroll. It starts big in
   the hero, spins into the left margin, zooms close and back out between
   sections, and comes back large at Contact.
   Smaller screens: it lives in the hero and spins as you scroll.
   Reduced motion: one static frame.
   ===================================================================== */
import {
  ACESFilmicToneMapping,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

type Opts = { reduce: boolean; modelUrl?: string; onCredit?: (text: string) => void };
type Pose = { x: number; y: number; size: number; yaw: number; pitch: number; kerb: number };

const CAR_LENGTH = 5.4; // world units, used to size the car on screen
const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

export function mountCar3D(container: HTMLElement, { reduce, modelUrl, onCredit }: Opts): () => void {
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
    return () => {};
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.outputColorSpace = SRGBColorSpace;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const camera = new PerspectiveCamera(30, 1, 0.1, 200);
  const CAM_D = 22;
  camera.position.set(0, 0, CAM_D);

  const hemi = new HemisphereLight(0xffffff, 0x222222, 0.6);
  const key = new DirectionalLight(0xffffff, 2.2);
  key.position.set(5, 8, 6);
  const rim = new DirectionalLight(0xff6a3d, 0);
  rim.position.set(-6, 3, -6);
  scene.add(hemi, key, rim);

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

  /* ---------- theme ---------- */
  const readTheme = () => {
    const cs = getComputedStyle(document.documentElement);
    const accent = new Color(cs.getPropertyValue('--accent').trim() || '#d2232a');
    const dark = document.documentElement.dataset.theme === 'dark';
    paint.color.copy(dark ? new Color('#e8243c') : accent);
    modelPaint.forEach((m) => m.color.copy(paint.color));
    rim.intensity = dark ? 4 : 0;
    key.intensity = dark ? 2.4 : 2.2;
    hemi.intensity = dark ? 0.55 : 0.6;
    scene.environmentIntensity = dark ? 0.95 : 0.62;
    glow.color.set(dark ? 0xff5a36 : 0xff2a2a);
    shadowMat.opacity = dark ? 0.9 : 0.75;
  };
  readTheme();
  const themeObs = new MutationObserver(() => { readTheme(); if (reduce) render(); });
  themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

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
    // finale: park in Contact's empty margin, nose pointing right, kerbs back...
    push(contact != null ? contact - vh * 0.45 : null, { x: m.x, y: 0.6, size: m.size * 1.35, yaw: TAU * 4, pitch: 0.26, kerb: 1 });
    // ...then drive off into the distance at the very bottom
    push(max, { x: 0.93, y: 0.95, size: 0.09, yaw: TAU * 4 + 0.15, pitch: 0.2, kerb: 0.6 });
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
    buildKeys();
    if (reduce) applyPose(isFixed() ? heroPose : mobilePose(), 1), render();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  ro.observe(document.body);

  /* ---------- per-frame ---------- */
  const cur: Pose = { ...heroPose };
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
    kerbMat.opacity = cur.kerb * cur.kerb * cur.kerb; // fade out fast once the car leaves the hero
  }
  function render() {
    renderer.render(scene, camera);
  }

  /* Adaptive quality: if frames are slow for ~2s, lower the pixel ratio;
     if still slow, fall back from the heavy model to the built-in car. */
  let slowTime = 0, sampleTime = 0, quality = 2;
  const adapt = (dt: number) => {
    if (!dt) return;
    sampleTime += dt;
    if (dt > 1 / 28) slowTime += dt;
    if (sampleTime < 2) return;
    const slow = slowTime / sampleTime > 0.5;
    sampleTime = slowTime = 0;
    if (!slow || quality === 0) return;
    quality--;
    if (quality === 1) {
      renderer.setPixelRatio(1);
      resize();
    } else if (modelRoot) {
      modelRoot.visible = false;
      car.visible = true;
      activeWheels = wheels;
    }
  };

  let lastScroll = scrollY, speed = 0, steer = 0, kerbOffset = 0, clock = 0;
  let raf = 0, last = -1, running = false, visible = true;
  const loop = (now: number) => {
    if (last < 0) last = now;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    clock += dt;

    const vel = scrollY - lastScroll;
    lastScroll = scrollY;
    speed = lerp(speed, 3 + Math.abs(vel) * 0.9, 0.08);
    steer = lerp(steer, clamp(vel * 0.01, -0.35, 0.35), 0.1);

    applyPose(isFixed() ? poseAt(scrollY) : mobilePose(), 0.12);
    activeWheels.forEach((w) => {
      w.spin.rotation.z -= speed * dt * 2.2;
      if (w.front) w.steer.rotation.y = steer;
    });
    kerbOffset += speed * dt * 0.35;
    kerbTex.offset.x = kerbOffset;
    car.position.y = Math.sin(clock * 38) * 0.004 * Math.min(speed, 8); // engine shimmy
    render();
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

  /* ---------------------------------------------------------------
     Optional external model (.glb). The hand-built car above stays as
     the fallback: if no model is configured, or it fails to load, the
     procedural car is shown.
     --------------------------------------------------------------- */
  let modelRoot: Group | null = null;
  const markReady = () => container.classList.add('is-ready');
  const loadModel = async (url: string) => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(url);
    if (disposed) return;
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
    const centerOf = (o: Object3D) => new Box3().setFromObject(o).getCenter(new Vector3());

    // point the nose at +x: headlights minus rear lights gives the forward direction
    const head = find(/^Headlight/i), tail = find(/^Rear ?Light/i);
    if (head && tail) {
      const f = centerOf(head).sub(centerOf(tail));
      orient.rotation.y = Math.atan2(f.z, f.x);
      root.updateMatrixWorld(true);
    }
    // fit length, sit on the ground, centre on the origin
    const box = new Box3().setFromObject(orient);
    const size = box.getSize(new Vector3());
    const c = box.getCenter(new Vector3());
    orient.position.set(-c.x, -box.min.y, -c.z);
    root.scale.setScalar((CAR_LENGTH - 0.4) / Math.max(size.x, 0.001));
    root.updateMatrixWorld(true);

    // materials: theme-coloured paint, hide brand badges
    gltf.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as MeshStandardMaterial[];
      mats.forEach((m) => {
        if (/^paint/i.test(m.name) && !modelPaint.includes(m)) {
          m.map = null;
          m.metalness = 0.45;
          m.roughness = 0.35;
          m.needsUpdate = true;
          modelPaint.push(m);
        }
        if (/logo|badge|emblem/i.test(m.name)) mesh.visible = false;
      });
    });

    // wheels: each "Tire.00x" hub becomes steer → spin pivots; calipers steer but don't spin
    const hubs: Object3D[] = [];
    gltf.scene.traverse((o) => { if (/^Tire.?d*/i.test(o.name) && !(o as Mesh).isMesh) hubs.push(o); });
    const newWheels: Wheel[] = [];
    for (const hub of hubs) {
      const spinMeshes: Mesh[] = [];
      const fixedMeshes: Mesh[] = [];
      let tyre: Mesh | undefined;
      hub.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        const name = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material).name;
        if (/^(brake|brembo)$/i.test(name) || /caliper/i.test(name)) fixedMeshes.push(mesh);
        else spinMeshes.push(mesh);
        if (/tire|tyre/i.test(name)) tyre = mesh;
      });
      if (!tyre || !spinMeshes.length) continue;
      const steer = new Group();
      steer.position.copy(root.worldToLocal(centerOf(tyre)));
      root.add(steer);
      const spin = new Group();
      steer.add(spin);
      root.updateMatrixWorld(true);
      spinMeshes.forEach((m) => spin.attach(m));
      fixedMeshes.forEach((m) => steer.attach(m));
      newWheels.push({ steer, spin, front: steer.position.x > 0 });
    }

    car.visible = false;
    yawG.add(root);
    modelRoot = root;
    if (newWheels.length) activeWheels = newWheels;
    readTheme();

    const x = (gltf.asset as { extras?: Record<string, string> })?.extras;
    if (x && onCredit) {
      const lic = (x.license || '').replace(/\s*\(.*\)\s*/, '').replace(/^CC-/, 'CC ').replace(/-(\d)/, ' $1');
      const title = (x.title || '').split('|')[0].trim();
      onCredit([title, x.author ? `by ${x.author.replace(/\s*\(.*\)\s*/, '')}` : '', lic].filter(Boolean).join(' · '));
    }
  };

  resize();
  applyPose(isFixed() ? poseAt(scrollY) : mobilePose(), 1);
  render();
  if (modelUrl) {
    const fallback = setTimeout(markReady, 9000);
    loadModel(modelUrl)
      .catch((err) => console.warn('[car3d] model failed, using built-in car:', err))
      .finally(() => { clearTimeout(fallback); if (!disposed) { if (reduce) render(); markReady(); } });
  } else {
    markReady();
  }
  start();

  return () => {
    disposed = true;
    modelRoot?.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => {
        Object.values(m).forEach((v) => (v as { isTexture?: boolean })?.isTexture && (v as { dispose: () => void }).dispose());
        m.dispose();
      });
    });
    stop();
    io.disconnect();
    ro.disconnect();
    themeObs.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    desktopMQ.removeEventListener('change', onMQ);
    disposables.forEach((d) => d.dispose());
    envTex.dispose();
    pmrem.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
}

