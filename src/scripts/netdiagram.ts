/* Optimised-version hero: a small convolutional network drawn as an SVG diagram.
   A 10×10 handwritten digit, a 3×3 kernel sweeping it (projection lines into the conv feature
   map, which fills in as it goes), a pooling stack, two dense layers and a 0–9 softmax. When the
   sweep finishes, a forward pass runs through the dense layers and the probability bars fill in;
   then the next digit is fed in. The scores come from how much the digit looks like each of the
   ten templates, so the near-misses are believable (a 7 leaves a little on 1, a 3 on 8).
   Click to skip ahead. Pauses off screen; reduced motion shows one finished pass, still.
   Colours come from CSS (.nd-* classes), so it follows the theme. No three.js. */

type Opts = { reduce: boolean };
type Pt = [number, number];

const NS = 'http://www.w3.org/2000/svg';
const W = 560;
const H = 380;

const N = 10; // input size
const K = 3; // kernel size
const F = N - K + 1; // conv map size (8)
const P = F / 2; // pooled size (4)

// 10×10 digits, 0–9 (recentred and softened below)
const RAW = [
  ['..........', '...####...', '..##..##..', '.##....##.', '.##....##.', '.##....##.', '.##....##.', '..##..##..', '...####...', '..........'],
  ['..........', '....##....', '...###....', '..####....', '....##....', '....##....', '....##....', '....##....', '..######..', '..........'],
  ['..........', '..#####...', '.##...##..', '......##..', '.....##...', '....##....', '...##.....', '..##......', '.#######..', '..........'],
  ['..........', '..#####...', '.##...##..', '......##..', '...####...', '......##..', '......##..', '.##...##..', '..#####...', '..........'],
  ['..........', '.....##...', '....###...', '...#.##...', '..#..##...', '.#######..', '.....##...', '.....##...', '.....##...', '..........'],
  ['..........', '.######...', '.##.......', '.##.......', '.#####....', '.....##...', '.....##...', '.##..##...', '..####....', '..........'],
  ['..........', '...###....', '..##......', '.##.......', '.#####....', '.##..##...', '.##..##...', '.##..##...', '..####....', '..........'],
  ['..........', '.#######..', '......##..', '.....##...', '....##....', '....##....', '...##.....', '...##.....', '...##.....', '..........'],
  ['..........', '..####....', '.##..##...', '.##..##...', '..####....', '.##..##...', '.##..##...', '.##..##...', '..####....', '..........'],
  ['..........', '..####....', '.##..##...', '.##..##...', '..#####...', '.....##...', '.....##...', '....##....', '..###.....', '..........'],
];
/** centre the ink horizontally, then soften the edges so it reads like a scanned digit */
const DIGITS: number[][][] = RAW.map((rows) => {
  const bin = rows.map((r) => r.split('').map((c) => (c === '#' ? 1 : 0)));
  const cols = bin[0].map((_, x) => bin.some((r) => r[x]));
  const l = cols.indexOf(true), r = cols.lastIndexOf(true);
  const shift = Math.round((N - 1 - r - l) / 2);
  const s = bin.map((row) => row.map((_, x) => row[x - shift] ?? 0));
  return s.map((row, y) =>
    row.map((v, x) => {
      let n = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) n += s[y + dy]?.[x + dx] ?? 0;
      return Math.min(1, v * 0.85 + n * 0.07);
    }),
  );
});
const ORDER = [2, 7, 3, 5, 0, 8, 4, 9, 6, 1];

/** class scores: cosine similarity to each template, through a softmax */
const probsFor = (d: number) => {
  const flat = (m: number[][]) => m.flat();
  const a = flat(DIGITS[d]);
  const sims = DIGITS.map((t) => {
    const b = flat(t);
    let ab = 0, aa = 0, bb = 0;
    a.forEach((v, i) => { ab += v * b[i]; aa += v * v; bb += b[i] * b[i]; });
    return ab / Math.sqrt(aa * bb);
  });
  const ex = sims.map((s) => Math.exp((s - 1) / 0.08));
  const sum = ex.reduce((x, y) => x + y, 0);
  return ex.map((e) => e / sum);
};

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
  const svg = el('svg', {
    viewBox: `0 0 ${W} ${H}`,
    class: 'nd',
    role: 'img',
    'aria-label': 'Diagram of a small convolutional neural network reading handwritten digits and scoring each class from 0 to 9',
  });
  const g = (cls: string) => el('g', { class: cls }, svg);

  /* ---------- layout ---------- */
  const input = plane(14, 142, 86, 48, 140);
  const convStack = [0, 1, 2, 3].map((i) => plane(136 + i * 9, 150, 60, 33, 110));
  const poolStack = [0, 1, 2, 3, 4].map((i) => plane(252 + i * 7, 168, 38, 21, 74));
  const conv = convStack[convStack.length - 1];
  const pool = poolStack[poolStack.length - 1];
  const col = (x: number, n: number, gap: number, cy = 188): Pt[] => Array.from({ length: n }, (_, i) => [x, cy + (i - (n - 1) / 2) * gap]);
  const dense1 = col(354, 8, 30);
  const dense2 = col(402, 6, 36);
  const out = col(448, 10, 25);
  const BAR = 56; // bar track length

  /* ---------- static drawing ---------- */
  const edges = g('nd-edges');
  const poolRight: Pt = at(pool, 1, 0.5);
  for (const n of dense1) el('line', { x1: poolRight[0], y1: poolRight[1], x2: n[0], y2: n[1], class: 'nd-edge' }, edges);
  for (const a of dense1) for (const b of dense2) el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'nd-edge' }, edges);
  for (const a of dense2) for (const b of out) el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'nd-edge' }, edges);

  const planes = g('nd-planes');
  el('polygon', { points: quad(input, 0, 0, 1, 1), class: 'nd-plane nd-front' }, planes);
  const px: SVGPolygonElement[] = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) px.push(el('polygon', { points: quad(input, i / N, j / N, (i + 1) / N, (j + 1) / N), class: 'nd-px' }, planes));
  for (let i = 1; i < N; i++) {
    const [p0, p1] = [at(input, i / N, 0), at(input, i / N, 1)];
    const [q0, q1] = [at(input, 0, i / N), at(input, 1, i / N)];
    el('line', { x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1], class: 'nd-grid' }, planes);
    el('line', { x1: q0[0], y1: q0[1], x2: q1[0], y2: q1[1], class: 'nd-grid' }, planes);
  }
  convStack.forEach((p, i) => el('polygon', { points: quad(p, 0, 0, 1, 1), class: `nd-plane${i === convStack.length - 1 ? ' nd-front' : ''}` }, planes));
  poolStack.forEach((p, i) => el('polygon', { points: quad(p, 0, 0, 1, 1), class: `nd-plane${i === poolStack.length - 1 ? ' nd-front' : ''}` }, planes));
  const convCells: SVGPolygonElement[] = [];
  for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) convCells.push(el('polygon', { points: quad(conv, i / F, j / F, (i + 1) / F, (j + 1) / F), class: 'nd-act' }, planes));
  const poolCells: SVGPolygonElement[] = [];
  for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) poolCells.push(el('polygon', { points: quad(pool, i / P, j / P, (i + 1) / P, (j + 1) / P), class: 'nd-act' }, planes));

  const kernel = el('polygon', { class: 'nd-kernel' }, svg);
  const proj = [0, 1].map(() => el('line', { class: 'nd-proj' }, svg));

  const nodes = g('nd-nodes');
  const node = (p: Pt, r: number) => el('circle', { cx: p[0], cy: p[1], r, class: 'nd-node' }, nodes);
  const d1 = dense1.map((p) => node(p, 5));
  const d2 = dense2.map((p) => node(p, 5));
  const o = out.map((p) => node(p, 4));
  // softmax read-out: digit, probability bar, percentage
  const bars: SVGRectElement[] = [];
  const pcts: SVGTextElement[] = [];
  const digitTx: SVGTextElement[] = [];
  out.forEach(([x, y], k) => {
    const t = el('text', { x: x + 10, y: y + 3.5, class: 'nd-out' }, nodes);
    t.textContent = String(k);
    digitTx.push(t);
    el('rect', { x: x + 22, y: y - 1.5, width: BAR, height: 3, class: 'nd-track' }, nodes);
    bars.push(el('rect', { x: x + 22, y: y - 1.5, width: BAR, height: 3, class: 'nd-bar' }, nodes));
    pcts.push(el('text', { x: x + 26 + BAR, y: y + 3, class: 'nd-pct' }, nodes));
  });

  const labels = g('nd-labels');
  ([
    [57, 'input', '10×10'],
    [184, 'conv 3×3', '8×8×4'],
    [292, 'pool', '4×4×4'],
    [378, 'dense', 'relu'],
    [500, 'softmax', '0–9'],
  ] as const).forEach(([x, t, dim]) => {
    el('text', { x, y: 338, class: 'nd-label', 'text-anchor': 'middle' }, labels).textContent = t;
    el('text', { x, y: 352, class: 'nd-dim', 'text-anchor': 'middle' }, labels).textContent = dim;
  });
  const pulses = g('nd-pulses');

  container.appendChild(svg);

  /* ---------- the current digit ---------- */
  let turn = 0;
  let digit = ORDER[0];
  let img = DIGITS[digit];
  const showDigit = () => {
    px.forEach((p, k) => (p.style.fillOpacity = String(img[Math.floor(k / N)][k % N] * 0.88)));
  };

  /* ---------- the convolution ---------- */
  // activation of each conv cell = share of "ink" under the 3×3 window (a toy blob detector)
  const actOf = (i: number, j: number) => {
    let s = 0;
    for (let y = 0; y < K; y++) for (let x = 0; x < K; x++) s += img[j + y][i + x];
    return Math.min(1, (s / (K * K)) * 1.4);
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
    c.style.opacity = String(0.1 + actOf(i, j) * 0.85);
    // a pool cell is ready once its 2×2 block is done (bottom-right cell just filled)
    if (i % 2 === 1 && j % 2 === 1) {
      const m = Math.max(actOf(i - 1, j - 1), actOf(i, j - 1), actOf(i - 1, j), actOf(i, j));
      poolCells[((j - 1) / 2) * P + (i - 1) / 2].style.opacity = String(0.12 + m * 0.85);
    }
  };
  const clearOutput = () => {
    [...d1, ...d2, ...o].forEach((n) => n.classList.remove('hot', 'win'));
    bars.forEach((b) => { b.style.transform = 'scaleX(0)'; b.classList.remove('win'); });
    pcts.forEach((t) => { t.textContent = ''; t.classList.remove('win'); });
    digitTx.forEach((t) => t.classList.remove('win'));
  };
  const resetMaps = () => {
    [...convCells, ...poolCells].forEach((c) => (c.style.opacity = ''));
    clearOutput();
  };
  const showProbs = () => {
    const pr = probsFor(digit);
    const rank = pr.map((p, k) => [p, k] as const).sort((a, b) => b[0] - a[0]);
    pr.forEach((p, k) => (bars[k].style.transform = `scaleX(${Math.max(p, 0.015).toFixed(3)})`));
    const win = rank[0][1];
    o[win].classList.add('hot', 'win');
    bars[win].classList.add('win');
    digitTx[win].classList.add('win');
    // the winner and the runner-up get a number
    rank.slice(0, 2).forEach(([p, k]) => { if (p >= 0.01) pcts[k].textContent = `${Math.round(p * 100)}%`; });
    pcts[win].classList.add('win');
  };

  /* ---------- forward pass: pulses along the edges ---------- */
  type Pulse = { from: Pt; to: Pt; t0: number; dur: number; dot: SVGCircleElement; done: () => void };
  let active: Pulse[] = [];
  const pulse = (from: Pt, to: Pt, delay: number, dur: number, done: () => void) => {
    const dot = el('circle', { r: 2.4, class: 'nd-pulse', cx: from[0], cy: from[1] }, pulses);
    dot.style.opacity = '0';
    active.push({ from, to, t0: performance.now() + delay, dur, dot, done });
  };
  const pick = (n: number, count: number, seed: number) => {
    const all = Array.from({ length: n }, (_, i) => i);
    all.sort((a, b) => ((a * 7 + seed * 13) % 11) - ((b * 7 + seed * 13) % 11));
    return all.slice(0, count).sort((a, b) => a - b);
  };
  const forwardPass = () => {
    const hop = 380;
    const win = probsFor(digit).indexOf(Math.max(...probsFor(digit)));
    dense1.forEach((n, i) => pulse(poolRight, n, i * 35, hop, () => d1[i].classList.add('hot')));
    // the strongest units carry the signal on (a different set for each digit)
    const strong1 = pick(dense1.length, 4, digit);
    const strong2 = pick(dense2.length, 3, digit + 3);
    strong1.forEach((a, k) => strong2.forEach((b, m) => pulse(dense1[a], dense2[b], hop + 260 + k * 45 + m * 25, hop, () => d2[b].classList.add('hot'))));
    let left = strong2.length;
    strong2.forEach((b, m) => pulse(dense2[b], out[win], hop * 2 + 560 + m * 55, hop, () => { if (--left === 0) showProbs(); }));
  };

  /* ---------- loop ---------- */
  const STEP = 60; // ms per kernel position
  let step = 0;
  let phase: 'sweep' | 'pass' | 'hold' | 'swap' = 'sweep';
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
  const nextDigit = () => {
    active.forEach((p) => p.dot.remove());
    active = [];
    resetMaps();
    turn = (turn + 1) % ORDER.length;
    digit = ORDER[turn];
    img = DIGITS[digit];
    showDigit();
    step = 0;
    setKernel(0, 0);
    phase = 'swap';
    phaseAt = performance.now();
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
    } else if (phase === 'hold' && now - phaseAt > 2200) {
      nextDigit();
    } else if (phase === 'swap' && now - phaseAt > 450) {
      kernel.classList.remove('off');
      proj.forEach((l) => l.classList.remove('off'));
      phase = 'sweep';
    }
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

  // click: finish the sweep now, or (once the answer is up) feed in the next digit
  const onClick = () => {
    if (reduce) return;
    if (phase === 'sweep') finishSweep();
    else if (phase === 'hold') nextDigit();
  };
  svg.addEventListener('click', onClick);

  showDigit();
  clearOutput();
  if (reduce) {
    for (let s = 0; s < F * F; s++) fillConv(s % F, Math.floor(s / F));
    kernel.classList.add('off');
    proj.forEach((l) => l.classList.add('off'));
    [...d1, ...d2].forEach((n, i) => i % 2 === 0 && n.classList.add('hot'));
    showProbs();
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
