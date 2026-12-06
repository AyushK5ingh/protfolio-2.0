/* A small cat that runs after the cursor (original SVG drawing, ~1 KB).
   Lightweight on purpose: the rAF loop only runs while the cat is moving and stops once it
   catches up; leg cycle, breathing and the sleeping "z" are CSS. Fixed position, moved with
   transforms, pointer-events: none, so it never blocks a click. Mouse/trackpad devices only;
   skipped for reduced motion. Press "c" to send it away / call it back (remembered). */

const SVG = `<svg viewBox="0 0 40 28" width="50" height="35" aria-hidden="true">
  <path class="pet-tail" d="M7 15 C 3 13, 2 9, 4 5" />
  <g class="pet-body">
    <ellipse cx="17" cy="16" rx="11" ry="5.6" />
    <circle cx="30" cy="11" r="5.8" />
    <path d="M25.6 7.6 L26.8 1.6 L29.6 5.4 Z M30.8 5.2 L33.8 1.6 L34.4 7.8 Z" />
    <path class="pet-collar" d="M26.2 15.6 Q 28.4 16.9 30.8 16.4" />
    <circle class="pet-eye" cx="32.2" cy="10.2" r="0.95" />
    <path class="pet-eye-shut" d="M31 10.4 Q 32.2 11.4 33.4 10.4" />
  </g>
  <g class="pet-legs pet-legs-a"><path d="M10 20 L7.5 26 M13 20 L15 26 M22 20 L20 26 M25 20 L27.5 26" /></g>
  <g class="pet-legs pet-legs-b"><path d="M10 20 L12.5 26 M13 20 L10.5 26 M22 20 L24.5 26 M25 20 L22.5 26" /></g>
  <g class="pet-legs pet-legs-c"><path d="M11 20 L11 26 M14 20 L14 26 M22 20 L22 26 M25 20 L25 26" /></g>
</svg><span class="pet-z"><i>z</i></span>`;

// position survives client-side page swaps (the module stays loaded)
let pos = { x: -1, y: -1 };

export function mountPet(): () => void {
  if (!matchMedia('(pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  let away = false;
  try {
    away = localStorage.getItem('pet') === 'off';
  } catch {}

  const el = document.createElement('div');
  el.className = 'pet sit';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = SVG;
  document.body.append(el);

  let x = pos.x >= 0 ? pos.x : innerWidth - 90;
  let y = pos.y >= 0 ? pos.y : innerHeight - 70;
  let tx = x;
  let ty = y;
  let face = -1; // starts bottom-right, looking left at the page
  let raf = 0;
  let last = 0;
  let sleepT = 0;
  let state = '';

  const place = () => {
    el.style.transform = `translate3d(${(x - 25).toFixed(1)}px, ${(y - 33).toFixed(1)}px, 0) scaleX(${face})`;
    el.classList.toggle('left', face < 0);
  };
  const set = (s: 'run' | 'sit' | 'sleep') => {
    if (s === state) return;
    state = s;
    el.className = `pet ${s}${away ? ' away' : ''}${face < 0 ? ' left' : ''}`;
  };
  const rest = () => {
    raf = 0;
    set('sit');
    clearTimeout(sleepT);
    sleepT = window.setTimeout(() => set('sleep'), 5000);
  };
  const step = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    const dx = tx - x;
    const dy = ty - y;
    const d = Math.hypot(dx, dy);
    if (d < 3) return rest();
    const v = Math.min(d * 5, 560); // px/s: sprints when far, eases in as it arrives
    const s = Math.min(d, v * dt);
    x += (dx / d) * s;
    y += (dy / d) * s;
    if (Math.abs(dx) > 3) face = dx > 0 ? 1 : -1;
    pos = { x, y };
    set('run');
    place();
    raf = requestAnimationFrame(step);
  };
  const onMove = (e: PointerEvent) => {
    if (away || e.pointerType !== 'mouse') return;
    // trail behind the cursor: stop short on the side it is coming from, a little lower
    const a = Math.atan2(e.clientY - y, e.clientX - x);
    tx = Math.min(innerWidth - 22, Math.max(22, e.clientX - Math.cos(a) * 36));
    ty = Math.min(innerHeight - 4, Math.max(30, e.clientY - Math.sin(a) * 36 + 16));
    clearTimeout(sleepT);
    if (!raf && Math.hypot(tx - x, ty - y) > 3) {
      last = performance.now();
      raf = requestAnimationFrame(step);
    }
  };
  const toggle = () => {
    away = !away;
    try {
      localStorage.setItem('pet', away ? 'off' : 'on');
    } catch {}
    el.classList.toggle('away', away);
    if (away) {
      cancelAnimationFrame(raf);
      rest();
    }
    return away;
  };

  place();
  rest();
  if (away) el.classList.add('away');
  addEventListener('pointermove', onMove, { passive: true });
  (window as unknown as { __petToggle?: () => boolean }).__petToggle = toggle;

  return () => {
    cancelAnimationFrame(raf);
    clearTimeout(sleepT);
    removeEventListener('pointermove', onMove);
    delete (window as unknown as { __petToggle?: () => boolean }).__petToggle;
    el.remove();
  };
}
