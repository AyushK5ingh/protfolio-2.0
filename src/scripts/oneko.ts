/* Neko, the cat that chases the mouse pointer. Behaviour and timings follow the Java port at
   github.com/glreno/oneko (Unlicense); the 32 sprite frames are the classic public-domain
   Neko images, packed into /oneko.png (8 × 4 grid of 32 px cells, frame n at index n - 1).

   Light on purpose: one short setTimeout chain (no per-frame loop), a single 3.4 KB image,
   moved with transforms, pointer-events: none. Mouse devices only; skipped for reduced motion;
   paused in background tabs. Press "c" to send it away / call it back (remembered). */

const CELL = 32;
// running frames (two per direction), from NekoController: up 1-2, up-right 3-4, right 5-6,
// down-right 7-8, down 9-10, down-left 11-12, left 13-14, up-left 15-16
const RUN: Array<[number, number]> = [
  [5, 6], // right
  [3, 4], // up-right
  [1, 2], // up
  [15, 16], // up-left
  [13, 14], // left
  [11, 12], // down-left
  [9, 10], // down
  [7, 8], // down-right
];
const F = { sit: 25, lick: 31, yawn: 26, scratchA: 27, scratchB: 28, sleepA: 29, sleepB: 30, surprised: 32 };
// timings (ms) from neko.properties: run 8 fps, sit 3 fps, scratch 10 fps, yawn 1.5 s, sleep 1.2 s, surprise 1 s
const T = { run: 125, sit: 333, scratch: 100, yawn: 1500, sleep: 1200, surprise: 1000 };
const STEP = 16; // px per running frame (runDistancePerFrame)
const CATCH = 40; // stop this far from the pointer so the cat never sits under it
const WAKE = 64; // pointer must move this far from a sleeping cat to wake it (triggerDistance)

// position survives client-side page swaps (the module stays loaded)
let pos = { x: -1, y: -1 };

export function mountOneko(): () => void {
  if (!matchMedia('(pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  let away = false;
  try {
    away = localStorage.getItem('neko') === 'off';
  } catch {}

  const el = document.createElement('div');
  el.className = 'oneko';
  el.setAttribute('aria-hidden', 'true');
  if (away) el.classList.add('away');
  document.body.append(el);

  let x = pos.x >= 0 ? pos.x : innerWidth - 56;
  let y = pos.y >= 0 ? pos.y : innerHeight - 48;
  let mx = x;
  let my = y;
  let frame = F.sit;
  let phase: 'chase' | 'idle' | 'surprised' = 'idle';
  let idleStep = 0; // position in the sit → lick → scratch → yawn → sleep sequence
  let timer = 0;

  const draw = () => {
    const i = frame - 1;
    el.style.backgroundPosition = `${-(i % 8) * CELL}px ${-Math.floor(i / 8) * CELL}px`;
    el.style.transform = `translate3d(${Math.round(x - CELL / 2)}px, ${Math.round(y - CELL / 2)}px, 0)`;
    pos = { x, y };
  };
  const schedule = (ms: number) => {
    clearTimeout(timer);
    if (!document.hidden && !away) timer = window.setTimeout(tick, ms);
  };
  const asleep = () => frame === F.sleepA || frame === F.sleepB || frame === F.yawn;

  // the idle sequence, one entry per tick: [frame, delay]
  const IDLE: Array<[number, number]> = [
    [F.sit, T.sit],
    ...Array.from({ length: 6 }, (_, k): [number, number] => [k % 2 ? F.sit : F.lick, T.sit]),
    ...Array.from({ length: 8 }, (_, k): [number, number] => [k % 2 ? F.scratchB : F.scratchA, T.scratch]),
    [F.yawn, T.yawn],
  ];

  function tick() {
    const dx = mx - x;
    const dy = my - y;
    const dist = Math.hypot(dx, dy);
    if (phase === 'surprised') {
      phase = 'chase';
    }
    if (phase === 'chase') {
      if (dist <= CATCH + 1) { // within a pixel counts as arrived (no endless micro-steps)
        phase = 'idle';
        idleStep = 0;
      } else {
        const s = Math.min(STEP, dist - CATCH);
        x += (dx / dist) * s;
        y += (dy / dist) * s;
        // direction from the cat to the pointer, y up (as in the original), in 8 sectors
        const theta = Math.atan2(-dy, dx);
        const sector = ((Math.round(theta / (Math.PI / 4)) % 8) + 8) % 8;
        const [a, b] = RUN[sector];
        frame = frame === a ? b : a;
        draw();
        return schedule(T.run);
      }
    }
    // idle: walk through the sequence, then sleep (two frames, forever)
    if (idleStep < IDLE.length) {
      const [f, ms] = IDLE[idleStep++];
      frame = f;
      draw();
      return schedule(ms);
    }
    frame = frame === F.sleepA ? F.sleepB : F.sleepA;
    draw();
    schedule(T.sleep);
  }

  const onMove = (e: PointerEvent) => {
    if (away || e.pointerType !== 'mouse') return;
    mx = Math.min(innerWidth - CELL / 2, Math.max(CELL / 2, e.clientX));
    my = Math.min(innerHeight - CELL / 2, Math.max(CELL / 2, e.clientY));
    const d = Math.hypot(mx - x, my - y);
    if (phase === 'chase' || phase === 'surprised') return;
    if (asleep()) {
      if (d < WAKE) return; // small twitches don't wake her
      phase = 'surprised';
      frame = F.surprised;
      draw();
      return schedule(T.surprise);
    }
    if (d > CATCH) {
      phase = 'chase';
      schedule(0);
    }
  };
  const onVis = () => (document.hidden ? clearTimeout(timer) : schedule(phase === 'chase' ? T.run : T.sit));
  const toggle = () => {
    away = !away;
    try {
      localStorage.setItem('neko', away ? 'off' : 'on');
    } catch {}
    el.classList.toggle('away', away);
    if (away) clearTimeout(timer);
    else {
      phase = 'idle';
      idleStep = 0;
      schedule(T.sit);
    }
    return away;
  };

  draw();
  schedule(T.sit);
  addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('visibilitychange', onVis);
  (window as unknown as { __nekoToggle?: () => boolean }).__nekoToggle = toggle;

  return () => {
    clearTimeout(timer);
    removeEventListener('pointermove', onMove);
    document.removeEventListener('visibilitychange', onVis);
    delete (window as unknown as { __nekoToggle?: () => boolean }).__nekoToggle;
    el.remove();
  };
}
