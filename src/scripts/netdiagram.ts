/* Optimised-version hero: a small convolutional network drawn as an SVG diagram.
   An 8×8 input digit, a 3×3 kernel sweeping it (with projection lines into the conv feature map,
   which fills in as it goes), a pooling stack, two dense layers and three outputs. When the sweep
   finishes, a forward pass runs through the dense layers and the predicted class lights up.
   Click to fire a pass. Pauses off screen; reduced motion shows the finished state, still.
   Colours come from CSS (.nd-* classes), so it follows the theme. No three.js. */

type Opts = { reduce: boolean };
type Pt = [number, number];

const NS = 'http://www.w3.org/2000/svg';
const W = 560;
const H = 380;

// 8×8 bitmap of a handwritten "2"
const DIGIT = ['00111100', '01100110', '00000110', '00001100', '00011000', '00110000', '01100000', '01111110'].map((r) =>
  r.split('').map(Number),
);
const N = 8; // input size
const K = 3; // kernel size
const F = N - K + 1; // conv map size (6)
const P = F / 2; // pooled size (3)

/** a plane drawn as a parallelogram: A top-left, B top-right (raised), D bottom-left */
type Plane = { a: Pt; b: Pt; d: Pt };
const plane = (x: number, y: number, dx: number, dy: number, h: number): Plane => ({ a: [x, y], b: [x + dx, y - dy], d: [x, y + h] });
/** point at (u, v) in 0..1 across the plane */
const at = (p: Plane, u: number, v: number): Pt => [
  p.a[0] + (p.b[0] - p.a[0]) * u + (p.d[0] - p.a[0]) * v,
  p.a[1] + (p.b[1] - p.a[1]) * u + (p.d[1] - p.a[1]) * v,
];
const quad = (p: Plane, u0: number, v0: number, u1: number, v1: number) =>
  [at(p, u0, v0), at(p, u1, v0), at(p, u1, v1), at(p, u0, v1)].map((q) => q.map((n) => n.toFixed(1)).join(',')).join(' ');

const el = <T extends keyof SVGElementTagNameMap>(tag: T, attrs: Record<string, string | number>, parent?: Element) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.appendChild(e);
  return e;
};

export function mountNetDiagram(container: HTMLElement, { reduce }: Opts): () => void {
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'nd', role: 'img', 'aria-label': 'Diagram of a small convolutional neural network classifying a handwritten digit' });
  const g = (cls: string) => el('g', { class: cls }, svg);

  /* ---------- layout ---------- */
  const input = plane(20, 150, 70, 40, 120);
  const convStack = [0, 1, 2, 3].map((i) => plane(150 + i * 10, 152, 48, 28, 96));
  const poolStack = [0, 1, 2, 3, 4, 5].map((i) => plane(265 + i * 8, 168, 32, 19, 64));
  const conv = convStack[convStack.length - 1];
  const pool = poolStack[poolStack.length - 1];
  const col = (x: number, n: number, gap: number, cy = 190): Pt[] => Array.from({ length: n }, (_, i) => [x, cy + (i - (n - 1) / 2) * gap]);
  const dense1 = col(398, 7, 33);
  const dense2 = col(462, 5, 36);
  const out = col(522, 3, 40);
  const outLabels = ['1', '2', '7'];
  const WIN = 1; // the network is right: it's a 2

  /* ---------- static drawing ---------- */
  const edges = g('nd-edges');
  // flatten cone from the pooled map into the first dense layer
  const poolRight: Pt = at(pool, 1, 0.5);
  for (const n of dense1) el('line', { x1: poolRight[0], y1: poolRight[1], x2: n[0], y2: n[1], class: 'nd-edge' }, edges);
  for (const a of dense1) for (const b of dense2) el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'nd-edge' }, edges);
  for (const a of dense2) for (const b of out) el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'nd-edge' }, edges);

  const planes = g('nd-planes');
  // input image with its pixels and grid
  el('polygon', { points: quad(input, 0, 0, 1, 1), class: 'nd-plane nd-front' }, planes);
  DIGIT.forEach((row, j) => row.forEach((on, i) => { if (on) el('polygon', { points: quad(input, i / N, j / N, (i + 1) / N, (j + 1) / N), class: 'nd-px' }, planes); }));
  for (let i = 1; i < N; i++) {
    const [p0, p1] = [at(input, i / N, 0), at(input, i / N, 1)];
    const [q0, q1] = [at(input, 0, i / N), at(input, 1, i / N)];
    el('line', { x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1], class: 'nd-grid' }, planes);
    el('line', { x1: q0[0], y1: q0[1], x2: q1[0], y2: q1[1], class: 'nd-grid' }, planes);
  }
  // feature-map stacks (back planes fainter)
  convStack.forEach((p, i) => el('polygon', { points: quad(p, 0, 0, 1, 1), class: `nd-plane${i === convStack.length - 1 ? ' nd-front' : ''}` }, planes));
  poolStack.forEach((p, i) => el('polygon', { points: quad(p, 0, 0, 1, 1), class: `nd-plane${i === poolStack.length - 1 ? ' nd-front' : ''}` }, planes));
  // activation cells on the front conv and pool maps (filled in as the kernel sweeps)
  const convCells: SVGPolygonElement[] = [];
  for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) convCells.push(el('polygon', { points: quad(conv, i / F, j / F, (i + 1) / F, (j + 1) / F), class: 'nd-act' }, planes));
  const poolCells: SVGPolygonElement[] = [];
  for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) poolCells.push(el('polygon', { points: quad(pool, i / P, j / P, (i + 1) / P, (j + 1) / P), class: 'nd-act' }, planes));

  // kernel window + projection lines into the conv map
  const kernel = el('polygon', { class: 'nd-kernel' }, svg);
  const proj = [0, 1].map(() => el('line', { class: 'nd-proj' }, svg));

  const nodes = g('nd-nodes');
  const node = (p: Pt, r: number) => el('circle', { cx: p[0], cy: p[1], r, class: 'nd-node' }, nodes);
  const d1 = dense1.map((p) => node(p, 5.5));
  const d2 = dense2.map((p) => node(p, 5.5));
  const o = out.map((p) => node(p, 7));
  out.forEach((p, i) => { const t = el('text', { x: p[0] + 13, y: p[1] + 4, class: 'nd-out' }, nodes); t.textContent = outLabels[i]; });

  const labels = g('nd-labels');
  ([[55, 'input'], [200, 'conv 3×3'], [300, 'pool'], [430, 'dense'], [522, 'out']] as const).forEach(([x, t]) => {
    const e = el('text', { x, y: 350, class: 'nd-label', 'text-anchor': 'middle' }, labels);
    e.textContent = t;
  });
  const pulses = g('nd-pulses');

  container.appendChild(svg);

  /* ---------- the convolution ---------- */
  // activation of each conv cell = share of "ink" under the 3×3 window (a toy edge/blob detector)
  const actOf = (i: number, j: number) => {
    let s = 0;
    for (let y = 0; y < K; y++) for (let x = 0; x < K; x++) s += DIGIT[j + y][i + x];
    return s / (K * K);
  };
  const setKernel = (i: number, j: number) => {
    kernel.setAttribute('points', quad(input, i / N, j / N, (i + K) / N, (j + K) / N));
    const target = at(conv, (i + 0.5) / F, (j + 0.5) / F);
    const corners = [at(input, (i + K) / N, j / N), at(input, (i + K) / N, (j + K) / N)];
    proj.forEach((l, k) => {
      l.setAttribute('x1', corners[k][0].toFixed(1)); l.setAttribute('y1', corners[k][1].toFixed(1));
      l.setAttribute('x2', target[0].toFixed(1)); l.setAttribute('y2', target[1].toFixed(1));
    });
  };
  const fillConv = (i: number, j: number) => {
    const c = convCells[j * F + i];
    c.style.opacity = String(0.12 + actOf(i, j) * 0.8);
    c.classList.add('on');
    // a pool cell is ready once its 2×2 block is done (bottom-right cell just filled)
    if (i % 2 === 1 && j % 2 === 1) {
      const pi = (i - 1) / 2, pj = (j - 1) / 2;
      const m = Math.max(actOf(i - 1, j - 1), actOf(i, j - 1), actOf(i - 1, j), actOf(i, j));
      const pc = poolCells[pj * P + pi];
      pc.style.opacity = String(0.15 + m * 0.8);
      pc.classList.add('on');
    }
  };
  const resetMaps = () => {
    [...convCells, ...poolCells].forEach((c) => { c.classList.remove('on'); c.style.opacity = ''; });
    [...d1, ...d2, ...o].forEach((n) => n.classList.remove('hot', 'win'));
  };

  /* ---------- forward pass: pulses along the edges ---------- */
  type Pulse = { from: Pt; to: Pt; t0: number; dur: number; dot: SVGCircleElement; done: () => void };
  let active: Pulse[] = [];
  const pulse = (from: Pt, to: Pt, delay: number, dur: number, done: () => void) => {
    const dot = el('circle', { r: 2.6, class: 'nd-pulse', cx: from[0], cy: from[1] }, pulses);
    dot.style.opacity = '0';
    active.push({ from, to, t0: performance.now() + delay, dur, dot, done });
  };
  const forwardPass = () => {
    const hop = 420;
    dense1.forEach((n, i) => pulse(poolRight, n, i * 40, hop, () => d1[i].classList.add('hot')));
    // the strongest units carry the signal on
    const strong1 = [1, 3, 4, 6];
    const strong2 = [0, 2, 3];
    strong1.forEach((a, k) => strong2.forEach((b, m) => pulse(dense1[a], dense2[b], hop + 280 + k * 50 + m * 30, hop, () => d2[b].classList.add('hot'))));
    strong2.forEach((b, m) => pulse(dense2[b], out[WIN], hop * 2 + 620 + m * 60, hop, () => o[WIN].classList.add('hot', 'win')));
  };

  /* ---------- loop ---------- */
  const STEP = 110; // ms per kernel position
  let step = 0; // 0..F*F-1 sweeping, then pass, then hold
  let phase: 'sweep' | 'pass' | 'hold' = 'sweep';
  let phaseAt = performance.now();
  let lastStep = 0;
  let raf = 0;
  let running = false;

  const finishSweep = () => {
    for (let s = step; s < F * F; s++) fillConv(s % F, Math.floor(s / F));
    step = F * F;
    kernel.classList.add('off');
    proj.forEach((l) => l.classList.add('off'));
    phase = 'pass';
    phaseAt = performance.now();
    forwardPass();
  };
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (phase === 'sweep' && now - lastStep >= STEP) {
      lastStep = now;
      const i = step % F, j = Math.floor(step / F);
      setKernel(i, j);
      fillConv(i, j);
      step++;
      if (step >= F * F) finishSweep();
    } else if (phase === 'pass' && !active.length && now - phaseAt > 300) {
      phase = 'hold';
      phaseAt = now;
    } else if (phase === 'hold' && now - phaseAt > 1600) {
      resetMaps();
      step = 0;
      kernel.classList.remove('off');
      proj.forEach((l) => l.classList.remove('off'));
      phase = 'sweep';
    }
    // move pulses
    active = active.filter((p) => {
      const t = (now - p.t0) / p.dur;
      if (t < 0) return true;
      if (t >= 1) {
        p.dot.remove();
        p.done();
        return false;
      }
      const e = t * t * (3 - 2 * t);
      p.dot.setAttribute('cx', (p.from[0] + (p.to[0] - p.from[0]) * e).toFixed(1));
      p.dot.setAttribute('cy', (p.from[1] + (p.to[1] - p.from[1]) * e).toFixed(1));
      p.dot.style.opacity = String(Math.min(1, t * 6, (1 - t) * 6));
      return true;
    });
  };
  const start = () => {
    if (running || reduce) return;
    running = true;
    lastStep = 0;
    raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    running = false;
    cancelAnimationFrame(raf);
  };

  // click: skip the rest of the sweep and fire a pass now
  const onClick = () => {
    if (reduce) return;
    if (phase === 'sweep') finishSweep();
    else if (phase === 'hold') {
      [...d1, ...d2, ...o].forEach((n) => n.classList.remove('hot', 'win'));
      phase = 'pass';
      phaseAt = performance.now();
      forwardPass();
    }
  };
  svg.addEventListener('click', onClick);

  if (reduce) {
    // finished state, still
    for (let s = 0; s < F * F; s++) fillConv(s % F, Math.floor(s / F));
    kernel.classList.add('off');
    proj.forEach((l) => l.classList.add('off'));
    [...d1, ...d2].forEach((n, i) => i % 2 === 0 && n.classList.add('hot'));
    o[WIN].classList.add('hot', 'win');
  } else setKernel(0, 0);

  const io = new IntersectionObserver((es) => (es.some((e) => e.isIntersecting) && !document.hidden ? start() : stop()));
  io.observe(container);
  const onVis = () => (document.hidden ? stop() : start());
  document.addEventListener('visibilitychange', onVis);
  requestAnimationFrame(() => container.classList.add('is-ready'));

  return () => {
    stop();
    io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    svg.removeEventListener('click', onClick);
    svg.remove();
  };
}
