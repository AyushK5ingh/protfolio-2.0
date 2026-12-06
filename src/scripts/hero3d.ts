/* =====================================================================
   Hero 3D: "a forward pass". A small layered network drawn in ink on
   paper. Signals (accent) travel input → output along random edges and
   make nodes flash when they arrive. Drag to rotate, click to fire a
   fresh batch from the input layer. Colours follow the site theme.
   Lazy-loaded from effects.ts, so three.js never blocks first paint.
   ===================================================================== */
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Fog,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Quaternion,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';

type Opts = { reduce: boolean };

const LAYERS = [
  { count: 7, radius: 1.5 },
  { count: 13, radius: 2.5 },
  { count: 18, radius: 3.0 },
  { count: 13, radius: 2.5 },
  { count: 5, radius: 1.3 },
];
const LAYER_GAP = 2.6;
const FANOUT = 3;
const PULSES = 46;

export function mountHero3D(container: HTMLElement, { reduce }: Opts): () => void {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  container.append(canvas);

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch {
    container.classList.add('no-webgl');
    canvas.remove();
    return () => {};
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0.4, 20);
  scene.fog = new Fog(0xffffff, 15, 29);

  const world = new Group();
  world.rotation.set(0.2, -0.3, 0);
  scene.add(world);
  const net = new Group();
  world.add(net);

  /* ---------- nodes ---------- */
  type Node = { pos: Vector3; layer: number; out: number[]; flash: number };
  const nodes: Node[] = [];
  const x0 = -((LAYERS.length - 1) * LAYER_GAP) / 2;
  LAYERS.forEach((L, li) => {
    for (let i = 0; i < L.count; i++) {
      const a = (i / L.count) * Math.PI * 2 + li * 0.35;
      nodes.push({
        pos: new Vector3(x0 + li * LAYER_GAP, Math.cos(a) * L.radius, Math.sin(a) * L.radius),
        layer: li,
        out: [],
        flash: 0,
      });
    }
  });
  const byLayer = LAYERS.map((_, li) => nodes.map((n, idx) => (n.layer === li ? idx : -1)).filter((i) => i >= 0));

  // deterministic pseudo-random so the shape is the same on every visit
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  nodes.forEach((n) => {
    const next = byLayer[n.layer + 1];
    if (!next) return;
    const picks = new Set<number>();
    while (picks.size < Math.min(FANOUT, next.length)) picks.add(next[Math.floor(rand() * next.length)]);
    n.out = [...picks];
  });

  /* ---------- edges ---------- */
  const edgePos: number[] = [];
  nodes.forEach((n) => n.out.forEach((j) => edgePos.push(n.pos.x, n.pos.y, n.pos.z, nodes[j].pos.x, nodes[j].pos.y, nodes[j].pos.z)));
  const edgeGeo = new BufferGeometry();
  edgeGeo.setAttribute('position', new Float32BufferAttribute(edgePos, 3));
  const edgeMat = new LineBasicMaterial({ transparent: true, opacity: 0.5 });
  net.add(new LineSegments(edgeGeo, edgeMat));

  // ring outlines per layer, like a technical drawing
  const ringPos: number[] = [];
  LAYERS.forEach((L, li) => {
    const segs = 64;
    for (let s = 0; s < segs; s++) {
      const a1 = (s / segs) * Math.PI * 2;
      const a2 = ((s + 1) / segs) * Math.PI * 2;
      const x = x0 + li * LAYER_GAP;
      ringPos.push(x, Math.cos(a1) * L.radius, Math.sin(a1) * L.radius, x, Math.cos(a2) * L.radius, Math.sin(a2) * L.radius);
    }
  });
  const ringGeo = new BufferGeometry();
  ringGeo.setAttribute('position', new Float32BufferAttribute(ringPos, 3));
  const ringMat = new LineBasicMaterial({ transparent: true, opacity: 0.22 });
  net.add(new LineSegments(ringGeo, ringMat));

  // outer wire shell for depth
  const shellGeo = new IcosahedronGeometry(5.4, 1);
  const shellMat = new MeshBasicMaterial({ wireframe: true, transparent: true, opacity: 0.06 });
  const shell = new Mesh(shellGeo, shellMat);
  world.add(shell);

  /* ---------- node meshes ---------- */
  const nodeGeo = new SphereGeometry(0.075, 12, 12);
  const nodeMat = new MeshBasicMaterial();
  const nodeMesh = new InstancedMesh(nodeGeo, nodeMat, nodes.length);
  net.add(nodeMesh);
  const outIdx = byLayer[byLayer.length - 1];
  const outMat = new MeshBasicMaterial();
  const outMesh = new InstancedMesh(new SphereGeometry(0.13, 16, 16), outMat, outIdx.length);
  net.add(outMesh);

  /* ---------- pulses ---------- */
  type Pulse = { from: number; to: number; t: number; speed: number; delay: number };
  const pulses: Pulse[] = [];
  const spawn = (p?: Pulse, delay = 0): Pulse => {
    const start = byLayer[0][Math.floor(Math.random() * byLayer[0].length)];
    const n = nodes[start];
    const q: Pulse = p ?? { from: 0, to: 0, t: 0, speed: 0, delay: 0 };
    q.from = start;
    q.to = n.out[Math.floor(Math.random() * n.out.length)];
    q.t = 0;
    q.speed = 0.55 + Math.random() * 0.5;
    q.delay = delay;
    return q;
  };
  for (let i = 0; i < PULSES; i++) pulses.push(spawn(undefined, Math.random() * 4));
  const pulseMat = new MeshBasicMaterial();
  const pulseMesh = new InstancedMesh(new SphereGeometry(0.06, 10, 10), pulseMat, PULSES);
  net.add(pulseMesh);

  /* ---------- theme colours ---------- */
  const readColors = () => {
    const cs = getComputedStyle(document.documentElement);
    const c = (v: string) => new Color(cs.getPropertyValue(v).trim() || '#000');
    const ink = c('--ink');
    const accent = c('--accent');
    const paper = c('--paper');
    const muted = c('--muted');
    edgeMat.color.copy(muted);
    ringMat.color.copy(ink);
    shellMat.color.copy(ink);
    nodeMat.color.copy(ink);
    outMat.color.copy(accent);
    pulseMat.color.copy(accent);
    (scene.fog as Fog).color.copy(paper);
  };
  readColors();
  const themeObs = new MutationObserver(() => { readColors(); if (reduce) render(); });
  themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  /* ---------- interaction ---------- */
  let targetRX = 0.2, targetRY = -0.3, velY = 0, clock = 0, dragging = false, lastX = 0, lastY = 0, hover = false;
  let pointerX = 0, pointerY = 0;
  const onPointerMove = (e: PointerEvent) => {
    pointerX = e.clientX / innerWidth - 0.5;
    pointerY = e.clientY / innerHeight - 0.5;
    if (dragging) {
      velY = (e.clientX - lastX) * 0.006;
      targetRY += velY;
      targetRX = Math.max(-0.9, Math.min(0.9, targetRX + (e.clientY - lastY) * 0.004));
      lastX = e.clientX;
      lastY = e.clientY;
      if (reduce) { world.rotation.set(targetRX, targetRY, 0); render(); }
    }
  };
  let downAt = 0;
  const onDown = (e: PointerEvent) => {
    dragging = true;
    downAt = performance.now();
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    container.classList.add('is-dragging');
  };
  const onUp = (e: PointerEvent) => {
    dragging = false;
    container.classList.remove('is-dragging');
    if (performance.now() - downAt < 200) fire();
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  };
  const fire = () => {
    pulses.forEach((p, i) => spawn(p, i * 0.025));
    byLayer[0].forEach((i) => (nodes[i].flash = 1));
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointerenter', () => (hover = true));
  canvas.addEventListener('pointerleave', () => (hover = false));
  addEventListener('pointermove', onPointerMove, { passive: true });

  /* ---------- sizing ---------- */
  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = w < 520 ? 24 : 20;
    camera.updateProjectionMatrix();
    if (reduce) render();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  /* ---------- frame ---------- */
  const m = new Matrix4();
  const q = new Quaternion();
  const s = new Vector3();
  const p = new Vector3();

  const updateInstances = (dt: number) => {
    nodes.forEach((n, i) => {
      n.flash = Math.min(1, Math.max(0, n.flash - dt * 2.2));
      s.setScalar(1 + n.flash * 1.8);
      m.compose(n.pos, q, s);
      nodeMesh.setMatrixAt(i, m);
    });
    outIdx.forEach((ni, k) => {
      s.setScalar(1 + nodes[ni].flash * 1.4);
      m.compose(nodes[ni].pos, q, s);
      outMesh.setMatrixAt(k, m);
    });
    nodeMesh.instanceMatrix.needsUpdate = true;
    outMesh.instanceMatrix.needsUpdate = true;

    const speedMul = hover ? 2.4 : 1;
    pulses.forEach((pl, i) => {
      if (pl.delay > 0) {
        pl.delay -= dt;
        s.setScalar(0);
      } else {
        pl.t += dt * pl.speed * speedMul;
        if (pl.t >= 1) {
          const arrived = nodes[pl.to];
          arrived.flash = 1;
          if (arrived.out.length) {
            pl.from = pl.to;
            pl.to = arrived.out[Math.floor(Math.random() * arrived.out.length)];
            pl.t = 0;
          } else {
            spawn(pl, 0.4 + Math.random() * 1.6);
          }
        }
        s.setScalar(pl.delay > 0 ? 0 : 1);
      }
      p.lerpVectors(nodes[pl.from].pos, nodes[pl.to].pos, Math.min(pl.t, 1));
      m.compose(p, q, s);
      pulseMesh.setMatrixAt(i, m);
    });
    pulseMesh.instanceMatrix.needsUpdate = true;
  };

  // hoisted: resize() and the theme observer call this before this line runs
  function render() {
    renderer.render(scene, camera);
  }

  let raf = 0, last = performance.now(), running = false, visible = true;
  const loop = (now: number) => {
    // rAF timestamps can trail performance.now(): never let dt go negative
    if (last < 0) last = now;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    clock += dt;
    if (!dragging) {
      velY *= 0.94;
      targetRY += velY;
      // ease back toward a three-quarter view so neither end swings into the camera
      targetRY += (-0.3 - targetRY) * 0.008;
    }
    const sway = Math.sin(clock * 0.22) * 0.32;
    const scrollTilt = Math.min(scrollY, 900) * 0.0009;
    world.rotation.x += (targetRX + pointerY * 0.2 + scrollTilt - world.rotation.x) * 0.06;
    world.rotation.y += (targetRY + sway + pointerX * 0.3 - world.rotation.y) * 0.06;
    net.rotation.x += dt * 0.12; // rings spin around the layer axis
    shell.rotation.y -= dt * 0.03;
    updateInstances(dt);
    render();
    raf = requestAnimationFrame(loop);
  };
  const start = () => {
    if (running || reduce || !visible || document.hidden) return;
    running = true;
    last = -1;
    raf = requestAnimationFrame(loop);
  };
  const stop = () => {
    running = false;
    cancelAnimationFrame(raf);
  };

  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : stop(); });
  io.observe(container);
  const onVis = () => (document.hidden ? stop() : start());
  document.addEventListener('visibilitychange', onVis);

  // first frame: a few simulated steps so signals are already in flight
  for (let i = 0; i < 90; i++) updateInstances(1 / 30);
  render();
  container.classList.add('is-ready');
  start();

  return () => {
    stop();
    io.disconnect();
    ro.disconnect();
    themeObs.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    removeEventListener('pointermove', onPointerMove);
    [edgeGeo, ringGeo, shellGeo, nodeGeo, outMesh.geometry, pulseMesh.geometry].forEach((g) => g.dispose());
    [edgeMat, ringMat, shellMat, nodeMat, outMat, pulseMat].forEach((mt) => mt.dispose());
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
}
