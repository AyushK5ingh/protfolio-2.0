import { fetchWithProgress } from './fetch-progress';
import type { CarHandle } from './car3d';

/* =====================================================================
   Effects engine. Runs on every page load (including client-side
   navigations via Astro's ClientRouter) and cleans up before each swap.
   Everything visual is skipped when the user prefers reduced motion;
   functional pieces (theme, clock, copy, shortcuts, scrollspy) always run.
   ===================================================================== */

const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
const reduce = () => reduceMQ.matches;

let ac: AbortController | null = null;
let cleanups: Array<() => void> = [];
const onCleanup = (fn: () => void) => cleanups.push(fn);

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector<T>(sel as any) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  Array.from(root.querySelectorAll<T>(sel as any)) as T[];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const easeOutExpo = (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));

/* ---------------------------------------------------------------------
   1. Theme toggle with a circular reveal (View Transitions API)
   --------------------------------------------------------------------- */
function setTheme(next: 'light' | 'dark') {
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('theme', next);
  } catch {}
  $$('.theme-toggle').forEach((b) => b.setAttribute('aria-pressed', String(next === 'dark')));
}

function toggleTheme(origin?: { x: number; y: number }) {
  const root = document.documentElement;
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } };
  if (!doc.startViewTransition || reduce()) return setTheme(next);

  const x = origin?.x ?? innerWidth - 40;
  const y = origin?.y ?? 30;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.classList.add('theme-vt');
  const t = doc.startViewTransition(() => setTheme(next));
  t.ready.then(() => {
    root.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 650, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' },
    );
  });
  t.finished.finally(() => root.classList.remove('theme-vt'));
}

function initTheme(signal: AbortSignal) {
  // phones follow the system theme, live (the toggle is hidden there)
  if (matchMedia('(max-width: 760px)').matches) {
    const sys = matchMedia('(prefers-color-scheme: dark)');
    sys.addEventListener('change', (e) => (document.documentElement.dataset.theme = e.matches ? 'dark' : 'light'), { signal });
  }
  const btn = $<HTMLButtonElement>('.theme-toggle');
  if (!btn) return;
  btn.setAttribute('aria-pressed', String(document.documentElement.dataset.theme === 'dark'));
  btn.addEventListener(
    'click',
    (e) => {
      const r = btn.getBoundingClientRect();
      toggleTheme({ x: e.clientX || r.left + r.width / 2, y: e.clientY || r.top + r.height / 2 });
    },
    { signal },
  );
}

/* ---------------------------------------------------------------------
   2. Live Bengaluru clock with a blinking colon
   --------------------------------------------------------------------- */
let clockTimer: number | undefined;
function initClock() {
  const el = $<HTMLTimeElement>('#clock');
  if (!el) return;
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: el.dataset.tz, hour: '2-digit', minute: '2-digit', hour12: false });
  const tick = () => {
    const [h, m] = fmt.format(new Date()).split(':');
    el.innerHTML = `${h}<span class="colon">:</span>${m}`;
  };
  tick();
  clearInterval(clockTimer);
  clockTimer = window.setInterval(tick, 15_000);
}

/* ---------------------------------------------------------------------
   3. Scroll progress bar + back-to-top ring + hero parallax
   --------------------------------------------------------------------- */
const LAP_MS = 83_456; // the whole page = a 1:23.456 lap
const fmtLap = (ms: number) => {
  const m = Math.floor(ms / 60_000);
  const s = (ms % 60_000) / 1000;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
};
function initScroll(signal: AbortSignal) {
  const bar = $('.progress span');
  const lap = $('.lap');
  const lapT = $('.lap-t');
  const lapS = $('.lap-s');
  const top = $<HTMLButtonElement>('.to-top');
  const ring = $<SVGRectElement>('.to-top .fg'); // square outline that fills with scroll progress
  const hero = $('.hero h1');
  const heroIntro = $('.hero .intro');
  const circumference = 100; // the outline's pathLength
  if (ring) ring.style.strokeDasharray = String(circumference);

  let ticking = false;
  const update = () => {
    ticking = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? clamp(scrollY / max, 0, 1) : 0;
    if (bar) bar.style.transform = `scaleX(${p})`;
    if (lap && lapT && lapS) {
      lapT.textContent = fmtLap(Math.round(p * LAP_MS));
      lapS.textContent = `S${Math.min(3, Math.floor(p * 3) + 1)}`;
      lap.classList.toggle('is-on', scrollY > 40);
      lap.classList.toggle('is-best', p > 0.995);
    }
    if (ring) ring.style.strokeDashoffset = String(circumference * (1 - p));
    if (top) top.classList.toggle('is-visible', scrollY > 700);
    if (!reduce() && hero && scrollY < innerHeight * 1.2) {
      hero.style.transform = `translate3d(0, ${scrollY * 0.18}px, 0)`;
      hero.style.opacity = String(clamp(1 - scrollY / 900, 0.15, 1));
      if (heroIntro) heroIntro.style.transform = `translate3d(0, ${scrollY * 0.06}px, 0)`;
    }
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true, signal });
  addEventListener('resize', update, { passive: true, signal });
  update();

  top?.addEventListener('click', () => smoothScrollTo(0), { signal });
}

/* ---------------------------------------------------------------------
   4. Hero headline: split into words that rise in
   --------------------------------------------------------------------- */
function splitWords(el: HTMLElement) {
  if (el.dataset.split) return;
  el.dataset.split = 'words';
  let i = 0;
  const walk = (node: Node) => {
    Array.from(node.childNodes).forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const frag = document.createDocumentFragment();
        (child.textContent ?? '').split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) return frag.append(document.createTextNode(part));
          const outer = document.createElement('span');
          outer.className = 'w';
          const inner = document.createElement('span');
          inner.className = 'wi';
          inner.style.setProperty('--i', String(i++));
          inner.textContent = part;
          outer.append(inner);
          frag.append(outer);
        });
        child.replaceWith(frag);
      } else if (child.nodeType === Node.ELEMENT_NODE && !(child as Element).matches('svg, .no-split')) {
        walk(child);
      }
    });
  };
  walk(el);
}

function initHero() {
  const h = $('.hero h1');
  if (!h) return;
  // Word-by-word rise only on desktop. On phones the headline is
  // the largest paint, so it shows immediately (hiding it would delay LCP by seconds).
  if (!reduce() && matchMedia('(min-width: 1100px)').matches) splitWords(h);
  // start once the web fonts are in (max 700ms), so the words never re-flow mid-animation
  const fontsIn = Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 700))]);
  const reveal = () => void fontsIn.then(() => requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector('.hero')?.classList.add('is-in'))));
  // behind the version gate: rise as it lifts
  if (document.documentElement.classList.contains('gate-on')) addEventListener('intro:done', reveal, { once: true });
  else reveal();
}

/* ---------------------------------------------------------------------
   5. Scroll reveal (auto-tagged), section rules, stagger
   --------------------------------------------------------------------- */
const REVEAL_SELECTORS = [
  '.section .title',
  '.ledger .entry',
  '.ledger .metrics > div',
  '.ledger .points li',
  '.featured .feat',
  '.others .tile',
  '.also',
  '.lede',
  '.orgs .org',
  '.about > *',
  '.mail',
  '.socials li',
  '.cs-head > *',
  '.meta > div',
  '.figures > div',
  '.cover',
  '.prose > *',
  '.flow li',
  '.next',
  '.page-head > *',
  '.edu > *',
  '.plain li',
  '.tools > div',
  '.resume',
  '.ticker',
  '.nf > *',
  '.callout',
  '.finale-head > *',
  '.finale-foot > *',
];

function initReveal() {
  const els = $$(REVEAL_SELECTORS.join(','));
  els.forEach((el) => {
    if (el.hasAttribute('data-reveal')) return;
    el.setAttribute('data-reveal', '');
    // stagger among revealed siblings
    const sibs = el.parentElement ? Array.from(el.parentElement.children).filter((c) => c.matches(REVEAL_SELECTORS.join(','))) : [];
    const idx = Math.max(0, sibs.indexOf(el));
    el.style.setProperty('--d', `${Math.min(idx, 8) * 55}ms`);
  });

  if (reduce()) {
    els.forEach((el) => el.classList.add('is-in'));
    $$('.section').forEach((s) => s.classList.add('is-in'));
    return;
  }

  // Scroll speed (px per ms, smoothed): reveals keep up with fast scrolling instead of fading in
  // after you have already arrived.
  let speed = 0, lastY = scrollY, lastT = performance.now();
  const onScroll = () => {
    const now = performance.now();
    const dt = Math.max(1, now - lastT);
    speed = speed * 0.5 + (Math.abs(scrollY - lastY) / dt) * 0.5;
    lastY = scrollY;
    lastT = now;
  };
  addEventListener('scroll', onScroll, { passive: true });
  onCleanup(() => removeEventListener('scroll', onScroll));
  /** 1 at reading pace (up to ~600 px/s), down to 0.2 for a fast flick; ~instant for anything
      already scrolled past (e.g. after a jump from the nav) */
  const pace = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return 0.12;
    const v = performance.now() - lastT > 160 ? 0 : speed; // stopped scrolling: full animation
    return clamp(1 - (v - 0.6) / 3, 0.2, 1);
  };
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        (e.target as HTMLElement).style.setProperty('--rs', pace(e.target).toFixed(2));
        e.target.classList.add('is-in');
        io.unobserve(e.target);
      });
    },
    // start a little before the element is fully on screen, so fast scrolling never shows a late pop-in
    { rootMargin: '0px 0px -2% 0px', threshold: 0.04 },
  );
  [...els, ...$$('.section')].forEach((el) => io.observe(el));
  onCleanup(() => io.disconnect());
}

/* ---------------------------------------------------------------------
   6. Text scramble on mono labels
   --------------------------------------------------------------------- */
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#/_§<>';
function scramble(el: HTMLElement, duration = 700) {
  const final = el.dataset.text ?? el.textContent ?? '';
  el.dataset.text = final;
  const start = performance.now();
  const frame = (now: number) => {
    const t = clamp((now - start) / duration, 0, 1);
    const reveal = Math.floor(t * final.length);
    let out = '';
    for (let i = 0; i < final.length; i++) {
      const ch = final[i];
      out += i < reveal || ch === ' ' ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    }
    el.textContent = out;
    if (t < 1) requestAnimationFrame(frame);
    else el.textContent = final;
  };
  requestAnimationFrame(frame);
}

function initScramble(signal: AbortSignal) {
  const els = $$('[data-scramble]');
  if (reduce() || !els.length) return;
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        scramble(e.target as HTMLElement);
        io.unobserve(e.target);
      });
    },
    { threshold: 0.6 },
  );
  els.forEach((el) => io.observe(el));
  onCleanup(() => io.disconnect());
  // re-scramble on hover, for fun
  els.forEach((el) => el.closest('a, .label, p')?.addEventListener('mouseenter', () => scramble(el, 450), { signal }));
}

/* ---------------------------------------------------------------------
   7. Count-up numbers
   --------------------------------------------------------------------- */
function initCountUp() {
  const els = $$('[data-count]');
  if (!els.length) return;
  const parse = (s: string) => {
    const m = s.match(/^([^\d]*)([\d,]*\.?\d+)(.*)$/);
    if (!m) return null;
    const [, pre, num, post] = m;
    const decimals = num.includes('.') ? num.split('.')[1].length : 0;
    return { pre, post, value: parseFloat(num.replace(/,/g, '')), decimals, comma: num.includes(',') };
  };
  const fmt = (v: number, p: NonNullable<ReturnType<typeof parse>>) => {
    let s = v.toFixed(p.decimals);
    if (p.comma) s = Number(s).toLocaleString('en-US', { minimumFractionDigits: p.decimals, maximumFractionDigits: p.decimals });
    return p.pre + s + p.post;
  };
  if (reduce()) return;

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        const el = e.target as HTMLElement;
        io.unobserve(el);
        const final = el.dataset.final!;
        const p = parse(final);
        if (!p) return;
        const start = performance.now();
        const dur = 1500 + Math.random() * 400;
        const step = (now: number) => {
          const t = clamp((now - start) / dur, 0, 1);
          el.textContent = fmt(p.value * easeOutExpo(t), p);
          if (t < 1) requestAnimationFrame(step);
          else el.textContent = final;
        };
        requestAnimationFrame(step);
      });
    },
    { threshold: 0.5 },
  );
  els.forEach((el) => {
    el.dataset.final = el.dataset.final ?? el.textContent?.trim() ?? '';
    const p = parse(el.dataset.final);
    if (p) el.textContent = fmt(0, p);
    io.observe(el);
  });
  onCleanup(() => io.disconnect());
}

/* ---------------------------------------------------------------------
   8. Floating screenshot preview that follows the cursor
   --------------------------------------------------------------------- */
function initHoverPreview(signal: AbortSignal) {
  const box = $('.hover-preview');
  const img = $<HTMLImageElement>('.hover-preview img');
  const items = $$('[data-preview]');
  if (!box || !img || !items.length || !finePointer.matches || reduce()) return;

  // fetch and decode every preview up front (this runs at idle), so neither a first hover nor a
  // row passing under the pointer while scrolling has to load or decode an image mid-animation
  const warm = [...new Set(items.map((it) => it.dataset.preview).filter(Boolean))].map((src) => {
    const im = new Image();
    im.decoding = 'async';
    im.src = src!;
    im.decode().catch(() => {});
    return im;
  });
  onCleanup(() => warm.splice(0));

  let x = 0, y = 0, cx = 0, cy = 0, vx = 0, raf = 0, active = false;
  const loop = () => {
    const nx = lerp(cx, x, 0.14);
    vx = nx - cx;
    cx = nx;
    cy = lerp(cy, y, 0.14);
    box.style.transform = `translate3d(${cx}px, ${cy}px, 0) rotate(${clamp(vx * 0.6, -10, 10)}deg) scale(${active ? 1 : 0.6})`;
    if (active || Math.abs(vx) > 0.1) raf = requestAnimationFrame(loop);
  };
  addEventListener('pointermove', (e) => { x = e.clientX + 24; y = e.clientY - 90; }, { passive: true, signal });

  items.forEach((it) => {
    it.addEventListener('pointerenter', (e) => {
      img.src = it.dataset.preview!;
      img.alt = '';
      if (!active) { cx = x = e.clientX + 24; cy = y = e.clientY - 90; }
      active = true;
      box.classList.add('is-on');
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
    }, { signal });
    it.addEventListener('pointerleave', () => {
      active = false;
      box.classList.remove('is-on');
    }, { signal });
  });
  onCleanup(() => cancelAnimationFrame(raf));
}

/* ---------------------------------------------------------------------
   9. Magnetic buttons
   --------------------------------------------------------------------- */
function initMagnetic(signal: AbortSignal) {
  if (!finePointer.matches || reduce()) return;
  $$('[data-magnetic], .btn, .theme-toggle, .copy-btn, .to-top').forEach((el) => {
    const strength = Number(el.dataset.magnetic || 0.35);
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      el.style.transform = `translate(${dx * strength}px, ${dy * strength}px)`;
    }, { signal });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; }, { signal });
  });
}

/* ---------------------------------------------------------------------
   10. Email: letter wave + copy button with tick
   --------------------------------------------------------------------- */
function initContact(signal: AbortSignal) {
  const link = $<HTMLAnchorElement>('.mail a');
  if (link && !link.dataset.split) {
    link.dataset.split = 'chars';
    const text = link.textContent ?? '';
    link.setAttribute('aria-label', text);
    link.innerHTML = '';
    [...text].forEach((ch, i) => {
      const s = document.createElement('span');
      s.className = 'ch';
      s.setAttribute('aria-hidden', 'true');
      s.style.setProperty('--i', String(i));
      s.textContent = ch;
      link.append(s);
    });
  }

}

/* Footer contact block: copy email, reveal the phone number on request, live local time. */
function initReach(signal: AbortSignal) {
  const copy = $<HTMLButtonElement>('.fc-copy');
  copy?.addEventListener('click', () => copyEmail(copy, $('.fc-copy-status')), { signal });
  const phone = $<HTMLButtonElement>('.fc-phone');
  phone?.addEventListener(
    'click',
    () => {
      // stored reversed + base64 so it isn't sitting in the page for scrapers
      const num = atob(phone.dataset.p ?? '').split('').reverse().join('');
      if (!num) return;
      const pretty = num.replace(/^(\+91)(\d{5})(\d{5})$/, '$1 $2 $3');
      const a = document.createElement('a');
      a.className = 'reach-val';
      a.href = `tel:${num}`;
      a.textContent = pretty;
      phone.replaceWith(a);
      a.focus();
    },
    { signal, once: true },
  );
  const time = $<HTMLTimeElement>('.fc-time');
  if (time) {
    const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: time.dataset.tz, hour: '2-digit', minute: '2-digit', hour12: false });
    const tick = () => (time.textContent = fmt.format(new Date()));
    tick();
    const t = window.setInterval(tick, 30_000);
    onCleanup(() => clearInterval(t));
  }
}

/* Contact dock: email / phone open a small card with actions; tucks away while the footer's
   full contact block is on screen. */
function initDock(signal: AbortSignal) {
  const dock = $('.dock');
  if (!dock) return;
  const pop = dock.querySelector<HTMLElement>('.dock-pop')!;
  const label = pop.querySelector<HTMLElement>('.dock-pop-label')!;
  const val = pop.querySelector<HTMLElement>('.dock-pop-val')!;
  const open = pop.querySelector<HTMLAnchorElement>('[data-act="open"]')!;
  const copy = pop.querySelector<HTMLButtonElement>('[data-act="copy"]')!;
  let current: HTMLButtonElement | null = null;
  let copyText = '';
  const close = () => {
    pop.hidden = true;
    current?.setAttribute('aria-expanded', 'false');
    current = null;
  };
  const show = (btn: HTMLButtonElement) => {
    if (current === btn) return close();
    current?.setAttribute('aria-expanded', 'false');
    current = btn;
    btn.setAttribute('aria-expanded', 'true');
    if (btn.dataset.dock === 'email') {
      const email = btn.dataset.email ?? '';
      label.textContent = 'Email';
      val.textContent = email;
      open.textContent = 'Write';
      open.href = `mailto:${email}`;
      copyText = email;
    } else {
      // stored reversed + base64 so it isn't sitting in the page for scrapers
      const num = atob(btn.dataset.p ?? '').split('').reverse().join('');
      label.textContent = 'Phone';
      val.textContent = num.replace(/^(\+91)(\d{5})(\d{5})$/, '$1 $2 $3');
      open.textContent = 'Call';
      open.href = `tel:${num}`;
      copyText = num;
    }
    // desktop: card beside the button; phones: above the pill (CSS)
    pop.style.top = `${btn.offsetTop}px`;
    pop.hidden = false;
  };
  dock.querySelectorAll<HTMLButtonElement>('[data-dock]').forEach((b) => b.addEventListener('click', () => show(b), { signal }));
  copy.addEventListener(
    'click',
    async () => {
      try {
        await navigator.clipboard.writeText(copyText);
        toast(`Copied ${copyText}`);
      } catch {
        toast('Copy failed: select the text instead');
      }
    },
    { signal },
  );
  document.addEventListener('click', (e) => { if (current && !dock.contains(e.target as Node)) close(); }, { signal });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && current) close(); }, { signal });
  const reach = $('#reach');
  if (reach) {
    const io = new IntersectionObserver((es) => {
      const visible = es.some((e) => e.isIntersecting);
      dock.classList.toggle('is-tucked', visible);
      if (visible) close();
    }, { threshold: 0.15 });
    io.observe(reach);
    onCleanup(() => io.disconnect());
  }
}

async function copyEmail(btn = $<HTMLButtonElement>('.fc-copy'), status = $('.fc-copy-status')) {
  const email = btn?.dataset.copy ?? document.querySelector<HTMLElement>('[data-email]')?.dataset.email ?? '';
  try {
    await navigator.clipboard.writeText(email);
    btn?.classList.add('is-done');
    if (status) status.textContent = 'Copied to clipboard.';
    toast('Email copied');
  } catch {
    if (status) status.textContent = 'Couldn’t copy. Select the address above.';
  }
  setTimeout(() => {
    btn?.classList.remove('is-done');
    if (status) status.textContent = '';
  }, 2200);
}

/* ---------------------------------------------------------------------
   11. Scrollspy nav with a sliding indicator
   --------------------------------------------------------------------- */
function initScrollspy(signal: AbortSignal) {
  const nav = $('.site-header nav ul');
  const ind = $('.nav-indicator');
  if (!nav || !ind) return;
  const links = $$<HTMLAnchorElement>('a', nav);
  const move = (a: HTMLAnchorElement | null) => {
    if (!a) { ind.style.opacity = '0'; return; }
    const r = a.getBoundingClientRect();
    const nr = nav.getBoundingClientRect();
    ind.style.opacity = '1';
    ind.style.width = `${r.width}px`;
    ind.style.transform = `translateX(${r.left - nr.left}px)`;
  };
  const current = () => links.find((l) => l.classList.contains('is-active') || l.getAttribute('aria-current') === 'page') ?? null;

  if (location.pathname === '/') {
    const ids = links.map((l) => l.hash.slice(1)).filter(Boolean);
    const sections = ids.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        // leaving first, then entering, so a section change never ends with nothing lit;
        // scrolling back above the first section (the hero) clears the highlight
        [...entries].sort((a, b) => Number(a.isIntersecting) - Number(b.isIntersecting)).forEach((e) => {
          const link = links.find((l) => l.hash === `#${e.target.id}`);
          if (e.isIntersecting) links.forEach((l) => l.classList.toggle('is-active', l === link));
          else link?.classList.remove('is-active');
        });
        move(current());
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    sections.forEach((s) => io.observe(s));
    onCleanup(() => io.disconnect());
  }
  links.forEach((l) => {
    l.addEventListener('mouseenter', () => move(l), { signal });
    l.addEventListener('mouseleave', () => move(current()), { signal });
  });
  addEventListener('resize', () => move(current()), { signal, passive: true });
  move(current());
}

/* ---------------------------------------------------------------------
   12. Stack cross-highlight: hover a tech, see it everywhere
   --------------------------------------------------------------------- */
function initStackLinks(signal: AbortSignal) {
  const items = $$('.stack li');
  if (!items.length) return;
  const norm = (s: string) => s.toLowerCase().replace(/\s+v?\d[\d.]*$/, '').trim();
  items.forEach((li) => (li.dataset.tech = norm(li.textContent ?? '')));
  items.forEach((li) => {
    li.addEventListener('mouseenter', () => {
      const t = li.dataset.tech;
      document.body.classList.add('tech-focus');
      items.forEach((o) => o.classList.toggle('is-match', o.dataset.tech === t));
    }, { signal });
    li.addEventListener('mouseleave', () => {
      document.body.classList.remove('tech-focus');
      items.forEach((o) => o.classList.remove('is-match'));
    }, { signal });
  });
}

/* ---------------------------------------------------------------------
   13. 3D tilt on case study covers + spotlight on metric cells
   --------------------------------------------------------------------- */
function initTilt(signal: AbortSignal) {
  if (!finePointer.matches || reduce()) return;
  $$('.cover').forEach((el) => {
    const img = $('img', el);
    if (!img) return;
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      img.style.transform = `perspective(1400px) rotateY(${px * 6}deg) rotateX(${-py * 6}deg) scale(1.01)`;
      el.style.setProperty('--gx', `${(px + 0.5) * 100}%`);
      el.style.setProperty('--gy', `${(py + 0.5) * 100}%`);
    }, { signal });
    el.addEventListener('pointerleave', () => { img.style.transform = ''; }, { signal });
  });

  $$('.metrics > div, .figures > div, .socials li, .feat').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - r.left}px`);
      el.style.setProperty('--my', `${e.clientY - r.top}px`);
    }, { signal });
  });
}

/* ---------------------------------------------------------------------
   14. Ticker that speeds up with scroll velocity
   --------------------------------------------------------------------- */
function initTicker(signal: AbortSignal) {
  const track = $('.ticker-track');
  if (!track || reduce()) return;
  let last = scrollY, boost = 0, raf = 0;
  const anims = () => track.getAnimations();
  const loop = () => {
    boost = lerp(boost, 0, 0.06);
    anims().forEach((a) => (a.playbackRate = 1 + boost));
    if (Math.abs(boost) > 0.01) raf = requestAnimationFrame(loop);
    else anims().forEach((a) => (a.playbackRate = 1));
  };
  addEventListener('scroll', () => {
    const v = scrollY - last;
    last = scrollY;
    boost = clamp(boost + v * 0.04, -4, 6);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }, { passive: true, signal });
  onCleanup(() => cancelAnimationFrame(raf));
}

/* ---------------------------------------------------------------------
   15. Keyboard shortcuts + help dialog + toast
   --------------------------------------------------------------------- */
function toast(msg: string) {
  const el = $('.toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('is-on');
  clearTimeout((el as any)._t);
  (el as any)._t = setTimeout(() => el.classList.remove('is-on'), 1800);
}

function sectionTargets() {
  return $$('main section[id], main .section, main article').filter((s) => s.offsetParent !== null);
}

function initShortcuts(signal: AbortSignal) {
  const dlg = $<HTMLDialogElement>('#shortcuts');
  $$('[data-open-shortcuts]').forEach((b) => b.addEventListener('click', () => dlg?.showModal(), { signal }));
  dlg?.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }, { signal });

  let gPressed = 0;
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) return;
    const k = e.key;

    if (k === '?') { e.preventDefault(); dlg?.open ? dlg.close() : dlg?.showModal(); return; }
    if (dlg?.open) return;

    if (k === 't') { toggleTheme(); toast(`Theme: ${document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'}`); }
    else if (k === 'e') copyEmail();
    else if (k === 'j' || k === 'k') {
      const secs = sectionTargets();
      const y = scrollY + 90;
      const target = k === 'j'
        ? secs.find((s) => s.getBoundingClientRect().top + scrollY > y + 5)
        : [...secs].reverse().find((s) => s.getBoundingClientRect().top + scrollY < y - 5);
      if (target) smoothScrollTo(target.getBoundingClientRect().top + scrollY - 70);
      else if (k === 'k') smoothScrollTo(0);
    } else if (k === 'g') {
      gPressed = Date.now();
    } else if (gPressed && Date.now() - gPressed < 800) {
      const routes: Record<string, string> = { h: '/', a: '/#about', w: '/#work', p: '/#projects', o: '/#open-source', c: '/#reach' };
      gPressed = 0;
      if (routes[k]) location.href = routes[k];
    } else if (k === 'c') {
      const toggle = (window as unknown as { __nekoToggle?: () => boolean }).__nekoToggle;
      if (toggle) toast(toggle() ? 'Neko: napping elsewhere' : 'Neko: back on duty');
    }
  }, { signal });
}

/* ---------------------------------------------------------------------
   15b. Eased scrolling for in-page links (header nav, "All projects", etc.)
   Runs in the capture phase so it wins over ClientRouter's instant jump.
   --------------------------------------------------------------------- */
let scrollRaf = 0;
function smoothScrollTo(targetY: number) {
  cancelAnimationFrame(scrollRaf);
  if (reduce()) return scrollTo(0, targetY);
  const startY = scrollY;
  const dist = targetY - startY;
  const dur = clamp(Math.abs(dist) * 0.45, 450, 1100);
  const t0 = performance.now();
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const html = document.documentElement;
  const prev = html.style.scrollBehavior;
  html.style.scrollBehavior = 'auto'; // we animate ourselves
  const cancel = () => { cancelAnimationFrame(scrollRaf); html.style.scrollBehavior = prev; off(); };
  const off = () => { removeEventListener('wheel', cancel); removeEventListener('touchstart', cancel); };
  addEventListener('wheel', cancel, { passive: true, once: true });
  addEventListener('touchstart', cancel, { passive: true, once: true });
  const step = (now: number) => {
    const t = clamp((now - t0) / dur, 0, 1);
    scrollTo(0, startY + dist * ease(t));
    if (t < 1) scrollRaf = requestAnimationFrame(step);
    else { html.style.scrollBehavior = prev; off(); }
  };
  scrollRaf = requestAnimationFrame(step);
}

function initSmoothAnchors(signal: AbortSignal) {
  document.addEventListener(
    'click',
    (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.('a[href*="#"]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank') return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname !== location.pathname || !url.hash) return;
      const el = document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();
      const header = $('.site-header');
      const offset = (header?.offsetHeight ?? 60) + 12;
      smoothScrollTo(el.getBoundingClientRect().top + scrollY - offset);
      if (location.hash !== url.hash) history.pushState(history.state, '', url.hash);
    },
    { capture: true, signal },
  );
}

/* ---------------------------------------------------------------------
   16. Hero 3D race car (three.js), lazy-loaded after first paint
   --------------------------------------------------------------------- */
type ModelSpec = import('./car3d').ModelSpec & { bytes?: number; mobileUrl?: string; mobileBytes?: number };
async function loadModelList(): Promise<ModelSpec[]> {
  // the published car list ships with the site; PUBLIC_CAR_MODELS can point elsewhere for testing
  const list = (import.meta.env.PUBLIC_CAR_MODELS as string | undefined) ?? '/cars/models.json';
  const single = import.meta.env.PUBLIC_CAR_MODEL as string | undefined;
  if (list) {
    try {
      const res = await fetch(list, { cache: 'no-cache' });
      if (res.ok) {
        const data = (await res.json()) as unknown;
        if (Array.isArray(data)) return data.filter((m): m is ModelSpec => typeof m?.url === 'string');
      }
    } catch {}
  }
  return single ? [{ url: single, recolor: true }] : [];
}

/* Which model to show first. Data-saver / 2G: none (built-in car, zero download).
   Otherwise always the first car in models.json (the default car); "Next car" steps through the rest. */
function pickModel(models: ModelSpec[]): number {
  if (!models.length) return -1;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType ?? '')) return -1;
  return 0;
}

/* ---------- Version: optimised ('lite', network drawing) or full (3D cars) ---------- */
type Mode = 'lite' | 'full';
const root = document.documentElement;
const getMode = () => root.dataset.mode as Mode | undefined;
const setMode = (m: Mode) => {
  root.dataset.mode = m;
  try { sessionStorage.setItem('mode', m); } catch {}
};
/** Hooks for a car that waits off-stage and rolls in once loaded. */
type IntroHooks = { progress: (p: number, label: string, detail?: string) => void; ready: () => void; car: (c: CarHandle) => void };

function initStage(signal: AbortSignal) {
  if (!$('.hero')) return; // only the home page has a stage
  const gate = $('.gate');
  let rollIn = false;
  try {
    rollIn = sessionStorage.getItem('intro-next') === 'full';
    sessionStorage.removeItem('intro-next');
  } catch {}
  if (gate && !getMode()) {
    root.classList.add('gate-on');
    initGate(gate, signal);
    return;
  }
  root.classList.remove('gate-on');
  const pit = getMode() === 'full' && (root.classList.contains('pit-on') || wantsPit());
  // every arrival on the home page (reload, Lite/Full switch) gets the same entrance as after
  // the gate: header drops in, hero pieces rise in sequence, the drawing or car fades up
  // (behind the loading screen it plays when the screen lifts instead)
  if (!reduce() && !pit) {
    root.classList.add('intro-go');
    const t = setTimeout(() => root.classList.remove('intro-go'), 2600);
    onCleanup(() => { clearTimeout(t); root.classList.remove('intro-go'); });
  }
  if (getMode() === 'lite') initHeroNet(signal);
  else if (pit) bootWithPit(signal);
  else if (rollIn) bootCarRollIn(signal);
  else initHero3D(signal);
}

/** The Full version's loading screen: first Full load of the session, desktop, motion allowed. */
function wantsPit() {
  if (reduce() || innerWidth < 1100 || !$('.pit')) return false;
  try { return !sessionStorage.getItem('pit-seen'); } catch { return false; }
}

/** Loading screen: start lights fill with the real download, lights out, curtain up, car rolls in. */
function bootWithPit(signal: AbortSignal) {
  const pit = $('.pit');
  if (!pit) return bootCarRollIn(signal);
  root.classList.add('pit-on');
  try { sessionStorage.setItem('pit-seen', '1'); } catch {}
  const lamps = $$('.pit-lights > span', pit);
  const bar = $('.pit-bar span', pit);
  const stepEl = $('.pit-step', pit);
  const pctEl = $('.pit-pct', pit);
  const skip = $<HTMLButtonElement>('.pit-skip', pit);
  let target = 0.02, shown = 0, label = 'Starting engine', detail = '';
  let loaded = false, lifted = false, raf = 0;
  let car: CarHandle | null = null;
  const timers: number[] = [];
  const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms));

  const lift = () => {
    if (lifted) return;
    lifted = true;
    cancelAnimationFrame(raf);
    pit.classList.add('is-leaving');
    root.classList.add('intro-go');
    later(() => void car?.rollIn(), 250);
    later(() => { root.classList.remove('pit-on'); pit.classList.remove('is-leaving'); }, 780);
    later(() => root.classList.remove('intro-go'), 2800);
  };
  const lightsOut = () => {
    // all five red and loading done: every lamp turns green at once, and away
    later(() => {
      gantry?.classList.add('go');
      if (stepEl) stepEl.textContent = 'Green light';
      const h = $('.pit-h', pit);
      if (h) {
        const em = document.createElement('em');
        em.textContent = 'go.';
        h.replaceChildren('Away we ', em);
      }
      later(lift, 550);
    }, 0);
  };
  // the red pairs come on one column every 0.5 s (a CSS animation, so it keeps time even while
  // the car is being set up), then hold until the car is loaded
  const gantry = $('.pit-lights', pit);
  gantry?.classList.add('run');
  const SEQUENCE = lamps.length * 500; // last pair is on at this point
  const t0 = performance.now();
  const tick = () => {
    // the display catches up with the real progress at a readable pace (no instant 100%)
    // (once the car is ready the bar jumps to 100%, so green follows at once)
    shown = loaded ? 1 : Math.min(target, shown + clamp((target - shown) * 0.12, 0.004, 0.04));
    if (bar) bar.style.transform = `scaleX(${shown.toFixed(3)})`;
    if (pctEl) pctEl.textContent = `${Math.round(shown * 100)}%`;
    if (stepEl && !loaded) stepEl.textContent = detail ? `${label} · ${detail}` : label;
    // green only once the car is fully loaded (bar at 100%) and all five reds are on
    if (loaded && shown >= 0.999 && performance.now() - t0 >= SEQUENCE) return lightsOut();
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  // slow connection: offer a way in after a few seconds, and never hold the page forever
  later(() => { if (skip) skip.hidden = false; }, 4000);
  later(lift, 20000);
  skip?.addEventListener('click', lift, { signal });

  initHero3D(signal, {
    progress: (p, l, d) => { target = Math.max(target, p); label = l; detail = d ?? ''; },
    ready: () => { loaded = true; target = 1; },
    car: (c) => { car = c; if (lifted) void c.rollIn(); },
  });
  onCleanup(() => {
    cancelAnimationFrame(raf);
    timers.forEach(clearTimeout);
    root.classList.remove('pit-on');
    pit.classList.remove('is-leaving');
  });
}

/** Full version, just chosen: load the car at once, keep it off-stage, roll it in when ready. */
function bootCarRollIn(signal: AbortSignal) {
  initHero3D(signal, { progress: () => {}, ready: () => {}, car: (c) => void c.rollIn() });
}

function initModeSwitch(signal: AbortSignal) {
  const lite = getMode() === 'lite';
  const go = () => {
    if (lite) {
      // switching up: the car rolls in after the reload
      setMode('full');
      try { sessionStorage.setItem('intro-next', 'full'); } catch {}
    } else setMode('lite');
    if (location.pathname === '/') location.reload();
    else location.href = '/';
  };
  // footer link
  const link = $<HTMLButtonElement>('.mode-switch');
  if (link) {
    link.textContent = lite ? 'Switch to the full version' : 'Switch to the optimised version';
    link.hidden = !getMode();
    link.addEventListener('click', go, { signal });
  }
  // header Lite | Full switch (its look follows html[data-mode] in CSS)
  const sw = $<HTMLButtonElement>('.mode-toggle');
  if (sw) {
    sw.setAttribute('aria-checked', String(getMode() === 'full'));
    sw.addEventListener('click', go, { signal });
  }
}

/* While the version chooser is up, the Full version's first car (and its texture transcoder)
   is already downloading. Choosing Full picks the download up where it is; choosing Lite
   cancels it. */
type GatePrefetch = {
  ac: AbortController;
  url: Promise<string | null>; // which file is coming (null: nothing to prefetch)
  buffer: Promise<ArrayBuffer> | null;
  fraction: number;
  listen?: (f: number) => void;
};
let gatePrefetch: GatePrefetch | null = null;
function startGatePrefetch() {
  if (gatePrefetch) return;
  const ac = new AbortController();
  const pre: GatePrefetch = { ac, url: Promise.resolve(null), buffer: null, fraction: 0 };
  let resolveUrl!: (u: string | null) => void;
  pre.url = new Promise((r) => (resolveUrl = r));
  gatePrefetch = pre;
  void (async () => {
    const all = await loadModelList();
    const mobile = innerWidth < 1100;
    const models = mobile ? all.map((m) => (m.mobileUrl ? { ...m, url: m.mobileUrl } : m)) : all;
    const index = pickModel(models);
    if (ac.signal.aborted || index < 0) return resolveUrl(null);
    const size = mobile ? all[index].mobileBytes : all[index].bytes;
    pre.buffer = fetchWithProgress(models[index].url, (f) => { pre.fraction = f; pre.listen?.(f); }, size, ac.signal);
    pre.buffer.catch(() => {});
    for (const f of ['basis_transcoder.js', 'basis_transcoder.wasm']) fetch(`/basis/${f}`, { signal: ac.signal }).catch(() => {});
    resolveUrl(models[index].url);
  })().catch(() => resolveUrl(null));
}
function cancelGatePrefetch() {
  gatePrefetch?.ac.abort();
  gatePrefetch = null;
}
/** hand the gate's download to the car boot, if it is the file the boot wants */
async function takeGatePrefetch(url: string) {
  const pre = gatePrefetch;
  gatePrefetch = null;
  if (!pre) return null;
  if ((await pre.url) !== url || !pre.buffer) {
    pre.ac.abort();
    return null;
  }
  return pre;
}

function initGate(gate: HTMLElement, signal: AbortSignal) {
  startGatePrefetch();
  // leaving the page before choosing: stop the download
  signal.addEventListener('abort', () => { if (!chosen) cancelGatePrefetch(); });
  let chosen = false;
  const leave = (entrance = true) => {
    // the curtain lifts while the page animates in underneath
    gate.classList.add('is-leaving');
    if (entrance) root.classList.add('intro-go');
    dispatchEvent(new Event('intro:done'));
    setTimeout(() => {
      root.classList.remove('gate-on');
      gate.classList.remove('is-leaving');
    }, reduce() ? 0 : 760);
    setTimeout(() => root.classList.remove('intro-go'), 2600);
    initModeSwitch(signal);
  };
  const choose = (m: Mode) => {
    if (chosen) return;
    chosen = true;
    setMode(m);
    if (m === 'lite') {
      cancelGatePrefetch(); // no cars in Lite: stop the download that started behind the chooser
      initHeroNet(signal);
    }
    else if (wantsPit()) {
      // the loading screen takes over from the gate; the entrance plays when it lifts
      bootWithPit(signal);
      return leave(false);
    } else bootCarRollIn(signal);
    leave();
  };
  gate.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => choose(b.dataset.mode as Mode), { signal }),
  );
  addEventListener(
    'keydown',
    (e) => {
      if (chosen) return;
      if (e.key === '1') choose('lite');
      if (e.key === '2') choose('full');
    },
    { signal },
  );
  requestAnimationFrame(() => gate.querySelector<HTMLButtonElement>('.gate-opt-full')?.focus({ preventScroll: true }));
}

/* Optimised version: a signal rail down the left margin. A line with a node per section; an accent
   fill tracks reading progress and passed nodes light up; packets stream down the visible stretch.
   The packets and the node pulse are CSS transform/opacity animations (GPU, no main-thread work);
   the script only measures on resize and sets one transform per scrolled frame. */
function initRail(signal: AbortSignal) {
  const rail = $('.rail');
  const main = $('#main');
  if (!rail || !main || !matchMedia('(min-width: 1100px)').matches) return;
  const secs = $$<HTMLElement>('#main section.section');
  if (!secs.length) return;
  rail.innerHTML = '<span class="rail-line"></span><span class="rail-fill"></span><div class="rail-flow">' + '<i></i>'.repeat(7) + '</div>';
  const fill = rail.querySelector<HTMLElement>('.rail-fill')!;
  let docTop = 0;
  let height = 1;
  let nodes: { el: HTMLElement; y: number }[] = [];
  const layout = () => {
    const base = main.getBoundingClientRect().top + scrollY;
    const top = (secs[0].querySelector('.margin') ?? secs[0]).getBoundingClientRect().top + scrollY - base;
    // stop at the end of the last labelled section: the spec sheet after it is full-width
    const last = secs[secs.length - 1].getBoundingClientRect().bottom + scrollY - base;
    height = Math.max(1, last - top);
    docTop = base + top;
    rail.style.top = `${top}px`;
    rail.style.height = `${height}px`;
    nodes.forEach((n) => n.el.remove());
    nodes = secs.map((sec) => {
      const y = (sec.querySelector('.margin') ?? sec).getBoundingClientRect().top + scrollY - docTop;
      const el = document.createElement('span');
      el.className = 'rail-node';
      el.style.top = `${y}px`;
      rail.append(el);
      return { el, y };
    });
  };
  const update = () => {
    const p = clamp((scrollY + innerHeight * 0.45 - docTop) / height, 0, 1);
    fill.style.transform = `scaleY(${p.toFixed(4)})`;
    const reach = p * height;
    let current = -1;
    nodes.forEach((n, i) => {
      const on = n.y <= reach + 1;
      n.el.classList.toggle('on', on);
      if (on) current = i;
    });
    nodes.forEach((n, i) => n.el.classList.toggle('now', i === current));
  };
  let queued = false;
  const onScroll = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      update();
    });
  };
  layout();
  update();
  addEventListener('scroll', onScroll, { passive: true, signal });
  // sections change height as fonts and images settle: re-measure (debounced)
  let t = 0;
  const ro = new ResizeObserver(() => {
    clearTimeout(t);
    t = window.setTimeout(() => {
      layout();
      update();
    }, 150);
  });
  ro.observe(main);
  onCleanup(() => {
    ro.disconnect();
    clearTimeout(t);
    rail.innerHTML = '';
  });
}

/* Optimised version: a CNN diagram in SVG (no three.js, no models). */
function initHeroNet(signal: AbortSignal) {
  initRail(signal);
  const box = $('.hero-net');
  if (!box) return;
  const idle = (cb: () => void) =>
    'requestIdleCallback' in window ? (window as any).requestIdleCallback(cb, { timeout: 1200 }) : setTimeout(cb, 300);
  idle(async () => {
    if (signal.aborted) return;
    const { mountNetDiagram } = await import('./netdiagram');
    if (signal.aborted) return;
    onCleanup(mountNetDiagram(box, { reduce: reduce() }));
  });
}

function initHero3D(signal: AbortSignal, intro?: IntroHooks) {
  const box = $('.hero-3d');
  if (!box) return intro?.ready();
  // A car that should roll in loads at once. Otherwise, desktop:
  // start right after first paint; phones/tablets: only once the visitor scrolls to the car.
  if (intro || matchMedia('(min-width: 1100px)').matches) {
    requestAnimationFrame(() => requestAnimationFrame(() => void boot()));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        void boot();
      },
      { rootMargin: '0px' }, // only once it is actually on screen (it starts below the fold on phones)
    );
    io.observe(box);
    onCleanup(() => io.disconnect());
  }
  const boot = async () => {
    if (signal.aborted) return;
    intro?.progress(0.04, 'Starting engine');
    const engine = import('./car3d');
    const all = await loadModelList();
    if (signal.aborted) return;
    // phones/tablets get the lighter variant of each model when one exists
    const models = innerWidth < 1100 ? all.map((m) => (m.mobileUrl ? { ...m, url: m.mobileUrl } : m)) : all;
    const index = pickModel(models);
    let eng = 0;
    let dl = index >= 0 ? 0 : 1;
    const size = index >= 0 ? (innerWidth < 1100 ? all[index].mobileBytes : all[index].bytes) : undefined;
    const mb = (n: number) => (n / 1e6).toFixed(1);
    const report = () =>
      intro?.progress(
        0.04 + 0.12 * eng + 0.64 * dl,
        dl < 1 ? 'Fuelling up' : eng < 1 ? 'Starting engine' : 'Warming the tyres',
        dl < 1 && size ? `${mb(dl * size)} / ${mb(size)} MB` : undefined,
      );
    // the download may already be under way (started behind the version chooser)
    const pre = index >= 0 ? await takeGatePrefetch(models[index].url) : null;
    if (signal.aborted) return pre?.ac.abort();
    let buffer: Promise<ArrayBuffer> | undefined;
    if (pre?.buffer) {
      buffer = pre.buffer;
      dl = pre.fraction;
      pre.listen = (f) => { dl = f; report(); };
      report();
    } else if (index >= 0) {
      buffer = fetchWithProgress(models[index].url, (f) => { dl = f; report(); }, size);
      // the cars' texture transcoder: warm the HTTP cache now, alongside the model, so the 3D
      // engine finds it ready instead of starting its download after the car has arrived
      for (const f of ['basis_transcoder.js', 'basis_transcoder.wasm']) fetch(`/basis/${f}`).catch(() => {});
    }
    buffer?.catch(() => {}); // failures are handled where it is awaited (built-in car fallback)
    const { mountCar3D } = await engine;
    eng = 1;
    report();
    if (signal.aborted) return;
    const credit = $('.car-credit');
    const nextBtn = $<HTMLButtonElement>('.car-next');
    const car = mountCar3D(box, {
      reduce: reduce(),
      models: index >= 0 ? models : [],
      initial: index >= 0 && buffer ? { index, buffer } : undefined,
      holdOffstage: !!intro,
      onReady: () => intro?.ready(),
      onModel: ({ credit: text, count }) => {
        if (credit) {
          credit.textContent = text; // textContent: the credit comes from the model file
          credit.parentElement?.toggleAttribute('hidden', !text);
        }
        const chassis = $('.car-credit-mirror');
        const name = text.split(' · ')[0];
        if (chassis && name) chassis.textContent = `Chassis: ${name} · Driver: Ayush Kumar Singh`;
        if (nextBtn) nextBtn.hidden = count < 2;
      },
    });
    intro?.car(car);
    nextBtn?.addEventListener('click', () => car.next(), { signal });
    addEventListener(
      'keydown',
      (e) => {
        const tag = (e.target as HTMLElement)?.tagName;
        if (e.key === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey && tag !== 'INPUT' && tag !== 'TEXTAREA') car.next();
      },
      { signal },
    );
    onCleanup(car.dispose);
  };
}

/* Section numbers in F1 timing colours: yellow while you are in a section, green once you have
   been through it, purple for the one you went through quickest. Hover a number for its time. */
function initSectors(signal: AbortSignal) {
  const ids = ['work', 'projects', 'open-source', 'about', 'spec', 'reach'];
  const sectors = ids
    .map((id, i) => {
      const el = document.getElementById(id);
      const num = el?.querySelector<HTMLElement>('.label .num');
      return el && num ? { el, num, n: i + 1, spent: 0, since: 0, done: false } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  if (!sectors.length) return;
  let queued = false;
  const update = () => {
    queued = false;
    const mid = innerHeight * 0.5;
    const now = performance.now();
    for (const s of sectors) {
      const r = s.el.getBoundingClientRect();
      const live = r.top <= mid && r.bottom > mid;
      if (live && !s.since) s.since = now;
      if (!live && s.since) {
        s.spent += now - s.since;
        s.since = 0;
      }
      if (!live && r.bottom <= mid) s.done = true;
      s.num.classList.toggle('sec-live', live);
    }
    const done = sectors.filter((s) => s.done && !s.since);
    const best = done.reduce<(typeof sectors)[number] | null>((b, s) => (!b || s.spent < b.spent ? s : b), null);
    for (const s of sectors) {
      const finished = s.done && !s.since;
      s.num.classList.toggle('sec-done', finished && s !== best);
      s.num.classList.toggle('sec-best', finished && s === best);
      if (finished) s.num.title = `Sector ${s.n} · ${(s.spent / 1000).toFixed(1)}s${s === best ? ' · fastest' : ''}`;
    }
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true, signal });
  update();
  onCleanup(() => sectors.forEach((s) => { s.num.classList.remove('sec-live', 'sec-done', 'sec-best'); s.num.removeAttribute('title'); }));
}

/* ---------------------------------------------------------------------
   17. Console note for the curious
   --------------------------------------------------------------------- */
let greeted = false;
function greet() {
  if (greeted) return;
  greeted = true;
  console.log(
    '%cHi, you opened the console.%c\nThis site is Astro + hand-written CSS. Press ? on the page for keyboard shortcuts.\nSay hello:ayushks1602@gmail.com',
    'font: 600 14px Georgia, serif; color: #b5390b',
    'font: 12px ui-monospace, monospace',
  );
}

/* ---------------------------------------------------------------------
   Lifecycle
   --------------------------------------------------------------------- */
function init() {
  ac?.abort();
  cleanups.forEach((fn) => fn());
  cleanups = [];
  ac = new AbortController();
  const { signal } = ac;

  // needed for the first screen and for scrolling
  initTheme(signal);
  initClock();
  initHero();
  initReveal();
  initCountUp();
  initScroll(signal);
  initSectors(signal);
  initContact(signal);
  initScrollspy(signal);
  initSmoothAnchors(signal);
  initStage(signal);
  initModeSwitch(signal);
  initReach(signal);
  initDock(signal);
  // nice-to-haves: wait until the browser is idle so they don't compete with loading
  const later = () => {
    if (signal.aborted) return;
    initScramble(signal);
    initHoverPreview(signal);
    initMagnetic(signal);
    initStackLinks(signal);
    initTilt(signal);
    initTicker(signal);
    initShortcuts(signal);
    void import('./oneko').then(({ mountOneko }) => { if (!signal.aborted) onCleanup(mountOneko()); });
    greet();
  };
  if ('requestIdleCallback' in window) (window as any).requestIdleCallback(later, { timeout: 2000 });
  else setTimeout(later, 600);
}

document.addEventListener('astro:page-load', init);
document.addEventListener('astro:before-swap', () => {
  ac?.abort();
  cleanups.forEach((fn) => fn());
  cleanups = [];
});
